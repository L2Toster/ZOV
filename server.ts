import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import {
  buildPublicGamePushConfig,
  callGamePushGraphQL,
  DEFAULT_GAMEPUSH_API_URL,
  GamePushServerStore,
  sanitizePlayerName,
  sanitizeScoreSubmission,
  verifyGamePushWebhookSignature,
} from './src/server/gamepush.ts';
import {
  MultiplayerRoomManager,
  type ServerWeaponId,
} from './src/server/multiplayer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const store = new GamePushServerStore(path.join(__dirname, '.data', 'gamepush-store.json'));
const roomManager = new MultiplayerRoomManager();

function getServerEnv() {
  return {
    projectId: process.env.GAMEPUSH_PROJECT_ID?.trim() || '',
    publicToken: process.env.GAMEPUSH_PUBLIC_TOKEN?.trim() || '',
    apiSecret: process.env.GAMEPUSH_API_SECRET?.trim() || '',
    webhookSecret: process.env.GAMEPUSH_WEBHOOK_SECRET?.trim() || '',
    apiUrl: process.env.GAMEPUSH_API_URL?.trim() || DEFAULT_GAMEPUSH_API_URL,
  };
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Webhook route accepts raw text/plain or base64.signature payload BEFORE JSON parsing
  app.post(
    '/api/gamepush/webhook',
    express.text({ type: '*/*', limit: '64kb' }),
    (req, res) => {
      const rawBody = typeof req.body === 'string' ? req.body : '';
      const { webhookSecret } = getServerEnv();
      const verified = verifyGamePushWebhookSignature(rawBody, webhookSecret);

      if (!verified.ok) {
        return res.status(verified.status).json({ ok: false, error: verified.reason });
      }

      const eventRecord = store.recordWebhookEvent(verified.payload);
      return res.status(200).json({
        ok: true,
        event: eventRecord.event,
        id: eventRecord.id,
      });
    }
  );

  app.use(express.json({ limit: '64kb' }));

  // Public GamePush status & safe client SDK config (never exposes secrets)
  app.get('/api/gamepush/status', async (_req, res) => {
    const pub = buildPublicGamePushConfig(process.env);
    const { projectId, apiSecret, apiUrl } = getServerEnv();
    let onlinePlayers: number | null = null;

    if (pub.serverApiConfigured && projectId && apiSecret) {
      try {
        const data = await callGamePushGraphQL<{ FetchOnlineStats?: { online?: number } }>({
          apiUrl,
          projectId,
          apiSecret,
          query: `query FetchOnlineStats { FetchOnlineStats { online } }`,
          timeoutMs: 3500,
        });
        if (typeof data.FetchOnlineStats?.online === 'number') {
          onlinePlayers = data.FetchOnlineStats.online;
        }
      } catch {
        onlinePlayers = null;
      }
    }

    res.json({
      ...pub,
      onlinePlayers,
      leaderboardCount: store.getLeaderboard(50).length,
      recentWebhooks: store.getRecentWebhookEvents().slice(0, 5),
    });
  });

  // Leaderboard endpoint (merges GamePush Server API fetch when configured + server-verified runs)
  app.get('/api/gamepush/leaderboard', async (_req, res) => {
    const { projectId, apiSecret, apiUrl } = getServerEnv();
    let remoteSynced = false;

    if (projectId && apiSecret) {
      try {
        const data = await callGamePushGraphQL<{
          LeaderboardFetch?: {
            players?: Array<{ id?: number; name?: string; score?: number }>;
          };
        }>({
          apiUrl,
          projectId,
          apiSecret,
          query: `query FetchBoard($limit: Int!) {
            LeaderboardFetch(orderBy: ["score"], order: "DESC", limit: $limit) {
              players { id name score }
            }
          }`,
          variables: { limit: 15 },
          timeoutMs: 4000,
        });

        const remotePlayers = data.LeaderboardFetch?.players;
        if (Array.isArray(remotePlayers)) {
          remoteSynced = true;
          for (const rp of remotePlayers) {
            if (typeof rp?.score === 'number' && rp.score >= 0) {
              store.recordScore(
                {
                  playerName: sanitizePlayerName(rp.name),
                  score: Math.round(rp.score),
                  wave: 3,
                  kills: 0,
                  headshots: 0,
                  classId: 'assault',
                  victory: true,
                  gpPlayerId: typeof rp.id === 'number' && rp.id > 0 ? rp.id : null,
                },
                'gamepush'
              );
            }
          }
        }
      } catch {
        remoteSynced = false;
      }
    }

    res.json({
      ok: true,
      remoteSynced,
      entries: store.getLeaderboard(15),
    });
  });

  // Submit match result to GamePush server & local verified leaderboard
  app.post('/api/gamepush/score', async (req, res) => {
    const sanitized = sanitizeScoreSubmission(req.body);
    if (!sanitized) {
      return res.status(400).json({ ok: false, error: 'Invalid score payload' });
    }

    const saved = store.recordScore(sanitized, 'server');
    const { projectId, apiSecret, apiUrl } = getServerEnv();
    let forwardedToGamePush = false;

    if (projectId && apiSecret && sanitized.gpPlayerId) {
      try {
        await callGamePushGraphQL({
          apiUrl,
          projectId,
          apiSecret,
          query: `mutation SetPlayerScore($id: Int!, $fields: [PlayerFieldInput!]) {
            PlayerEdit(id: $id, fields: $fields) { id }
          }`,
          variables: {
            id: sanitized.gpPlayerId,
            fields: [
              { key: 'score', value: String(sanitized.score) },
              { key: 'kills', value: String(sanitized.kills) },
            ],
          },
          timeoutMs: 4000,
        });
        forwardedToGamePush = true;
      } catch {
        forwardedToGamePush = false;
      }
    }

    return res.status(200).json({
      ok: true,
      forwardedToGamePush,
      entry: saved,
      entries: store.getLeaderboard(15),
    });
  });

  // Player cloud profile sync
  app.post('/api/gamepush/player/sync', async (req, res) => {
    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return res.status(400).json({ ok: false, error: 'Invalid payload' });
    }

    const playerKey = typeof body.playerKey === 'string' ? body.playerKey : 'local';
    const bestScore = Number.isFinite(Number(body.bestScore)) ? Math.max(0, Math.round(Number(body.bestScore))) : 0;
    const playerName = sanitizePlayerName(body.playerName);

    const saved = store.syncPlayerSave(playerKey, {
      playerName,
      bestScore,
      classId: typeof body.classId === 'string' ? body.classId.slice(0, 20) : 'assault',
      perkId: typeof body.perkId === 'string' ? body.perkId.slice(0, 24) : 'fast_reload',
    });

    const { projectId, apiSecret, apiUrl } = getServerEnv();
    let syncedToGamePush = false;
    const gpPlayerId = Number(body.gpPlayerId);
    if (projectId && apiSecret && Number.isInteger(gpPlayerId) && gpPlayerId > 0) {
      try {
        await callGamePushGraphQL({
          apiUrl,
          projectId,
          apiSecret,
          query: `mutation SyncPlayer($id: Int!, $fields: [PlayerFieldInput!]) {
            PlayerEdit(id: $id, fields: $fields) { id }
          }`,
          variables: {
            id: gpPlayerId,
            fields: [{ key: 'score', value: String(bestScore) }],
          },
          timeoutMs: 4000,
        });
        syncedToGamePush = true;
      } catch {
        syncedToGamePush = false;
      }
    }

    return res.json({ ok: true, syncedToGamePush, profile: saved });
  });

  app.get('/api/multiplayer/rooms', (_req, res) => {
    res.json({
      ok: true,
      rooms: roomManager.listRooms(),
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws/multiplayer',
    maxPayload: 8192,
  });

  interface ClientMeta {
    playerId: string;
    roomId: string | null;
    isAlive: boolean;
  }

  const clients = new Map<WebSocket, ClientMeta>();

  function sendJson(ws: WebSocket, payload: unknown) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function broadcastToRoom(roomId: string, payload: unknown, exclude?: WebSocket) {
    const serialized = JSON.stringify(payload);
    for (const [sock, meta] of clients.entries()) {
      if (sock !== exclude && meta.roomId === roomId && sock.readyState === WebSocket.OPEN) {
        sock.send(serialized);
      }
    }
  }

  function broadcastCtfUpdates(
    roomId: string,
    ctf: unknown,
    ctfEvents: unknown[]
  ) {
    if (ctf) {
      broadcastToRoom(roomId, {
        type: 'ctf:state',
        roomId,
        ctf,
      });
    }
    for (const ev of ctfEvents) {
      broadcastToRoom(roomId, {
        type: 'ctf:event',
        roomId,
        event: ev,
      });
    }
  }

  function detachClientFromRoom(ws: WebSocket, meta: ClientMeta) {
    if (!meta.roomId) return;
    const prevRoomId = meta.roomId;
    meta.roomId = null;
    const res = roomManager.leaveRoom(prevRoomId, meta.playerId);
    for (const v of res.releasedVehicles) {
      broadcastToRoom(prevRoomId, {
        type: 'vehicle:state',
        roomId: prevRoomId,
        vehicle: v,
      });
    }
    if (res.ctfEvents.length > 0) {
      broadcastCtfUpdates(prevRoomId, res.ctf, res.ctfEvents);
    }
    if (res.removed) {
      broadcastToRoom(prevRoomId, {
        type: 'player:left',
        roomId: prevRoomId,
        playerId: meta.playerId,
      });
    }
  }

  wss.on('connection', (ws) => {
    const meta: ClientMeta = {
      playerId: crypto.randomUUID().slice(0, 12),
      roomId: null,
      isAlive: true,
    };
    clients.set(ws, meta);

    ws.on('pong', () => {
      meta.isAlive = true;
    });

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object') return;
        msg = parsed as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'ping') {
        sendJson(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (type === 'join') {
        detachClientFromRoom(ws, meta);
        const joined = roomManager.joinRoom({
          roomId: typeof msg.roomId === 'string' ? msg.roomId : 'arena-rubezh',
          roomName: typeof msg.roomName === 'string' ? msg.roomName : undefined,
          mode: msg.mode,
          mapId: msg.mapId,
          preferredTeam: msg.preferredTeam,
          playerId: meta.playerId,
          playerName: msg.playerName,
          classId: msg.classId,
          weaponId: msg.weaponId,
        });
        if (!joined.ok) {
          sendJson(ws, { type: 'error', error: joined.reason });
          return;
        }
        meta.roomId = joined.roomId;
        sendJson(ws, {
          type: 'welcome',
          playerId: meta.playerId,
          roomId: joined.roomId,
          roomName: joined.roomName,
          mode: joined.mode,
          mapId: joined.mapId,
          player: joined.player,
          players: joined.players,
          vehicles: joined.vehicles,
          ctf: joined.ctf,
          domination: joined.domination,
        });
        broadcastToRoom(
          joined.roomId,
          {
            type: 'player:joined',
            roomId: joined.roomId,
            player: joined.player,
          },
          ws
        );
        return;
      }

      if (type === 'leave') {
        detachClientFromRoom(ws, meta);
        return;
      }

      if (!meta.roomId) return;

      if (type === 'state') {
        const updated = roomManager.updatePlayerState(meta.roomId, meta.playerId, msg);
        if (updated) {
          broadcastToRoom(
            meta.roomId,
            {
              type: 'player:state',
              player: updated.player,
            },
            ws
          );
          if (updated.ctfChanged || updated.ctfEvents.length > 0) {
            if (updated.ctfEvents.length > 0) {
              sendJson(ws, { type: 'player:state', player: updated.player });
            }
            broadcastCtfUpdates(meta.roomId, updated.ctf, updated.ctfEvents);
          }
        }
        return;
      }

      if (type === 'vehicle:enter') {
        const res = roomManager.enterVehicle(meta.roomId, meta.playerId, msg.vehicleId);
        if (!res.ok) {
          const snap = roomManager.getRoomSnapshot(meta.roomId);
          if (snap) {
            for (const v of snap.vehicles) {
              sendJson(ws, { type: 'vehicle:state', roomId: meta.roomId, vehicle: v });
            }
          }
          return;
        }
        for (const v of res.vehicles) {
          broadcastToRoom(meta.roomId, {
            type: 'vehicle:state',
            roomId: meta.roomId,
            vehicle: v,
          });
        }
        broadcastToRoom(
          meta.roomId,
          {
            type: 'player:state',
            player: res.player,
          },
          ws
        );
        if (res.ctfEvents.length > 0) {
          broadcastCtfUpdates(meta.roomId, res.ctf, res.ctfEvents);
        }
        return;
      }

      if (type === 'vehicle:exit') {
        const res = roomManager.exitVehicle(meta.roomId, meta.playerId);
        for (const v of res.vehicles) {
          broadcastToRoom(meta.roomId, {
            type: 'vehicle:state',
            roomId: meta.roomId,
            vehicle: v,
          });
        }
        if (res.player) {
          broadcastToRoom(
            meta.roomId,
            {
              type: 'player:state',
              player: res.player,
            },
            ws
          );
        }
        return;
      }

      if (type === 'vehicle:state') {
        const updatedVeh = roomManager.updateVehicleState(meta.roomId, meta.playerId, msg);
        if (updatedVeh) {
          broadcastToRoom(
            meta.roomId,
            {
              type: 'vehicle:state',
              roomId: meta.roomId,
              vehicle: updatedVeh,
            },
            ws
          );
        }
        return;
      }

      if (type === 'vehicle:ram') {
        const targetId = typeof msg.targetPlayerId === 'string' ? msg.targetPlayerId : '';
        const res = roomManager.processVehicleRam(meta.roomId, meta.playerId, targetId);
        if (!res.accepted) return;
        for (const v of res.releasedVehicles) {
          broadcastToRoom(meta.roomId, { type: 'vehicle:state', roomId: meta.roomId, vehicle: v });
        }
        for (const ev of res.events) {
          broadcastToRoom(meta.roomId, {
            type: ev.killed ? 'player:killed' : 'player:damaged',
            roomId: meta.roomId,
            event: ev,
          });
        }
        if (res.ctfEvents.length > 0) {
          broadcastCtfUpdates(meta.roomId, res.ctf, res.ctfEvents);
        }
        return;
      }

      if (type === 'shot') {
        const res = roomManager.processShot(meta.roomId, meta.playerId, {
          weaponId: (typeof msg.weaponId === 'string' ? msg.weaponId : 'rifle') as ServerWeaponId,
          muzzle: msg.muzzle as { x: number; y: number; z: number } | undefined,
          end: msg.end as { x: number; y: number; z: number } | undefined,
          velocity: msg.velocity as { x: number; y: number; z: number } | undefined,
          yaw: typeof msg.yaw === 'number' ? msg.yaw : undefined,
          pitch: typeof msg.pitch === 'number' ? msg.pitch : undefined,
          hits: Array.isArray(msg.hits) ? (msg.hits as Array<{ targetPlayerId: string; isHead?: boolean }>) : undefined,
        });
        if (!res.accepted) return;

        broadcastToRoom(
          meta.roomId,
          {
            type: 'player:shot',
            shooterId: meta.playerId,
            weaponId: res.weaponId,
            muzzle: res.muzzle,
            end: res.end,
            velocity: res.velocity,
            yaw: res.yaw,
            pitch: res.pitch,
          },
          ws
        );

        for (const v of res.releasedVehicles) {
          broadcastToRoom(meta.roomId, { type: 'vehicle:state', roomId: meta.roomId, vehicle: v });
        }
        for (const ev of res.events) {
          broadcastToRoom(meta.roomId, {
            type: ev.killed ? 'player:killed' : 'player:damaged',
            roomId: meta.roomId,
            event: ev,
          });
        }
        if (res.ctfEvents.length > 0) {
          broadcastCtfUpdates(meta.roomId, res.ctf, res.ctfEvents);
        }
        return;
      }

      if (type === 'explosion') {
        const res = roomManager.processExplosion(
          meta.roomId,
          meta.playerId,
          (msg.origin as { x: number; y: number; z: number }) || { x: 0, y: 0.5, z: 0 }
        );
        if (!res.accepted) return;
        broadcastToRoom(
          meta.roomId,
          {
            type: 'player:explosion',
            roomId: meta.roomId,
            shooterId: meta.playerId,
            origin: res.origin,
          },
          ws
        );
        for (const v of res.releasedVehicles) {
          broadcastToRoom(meta.roomId, { type: 'vehicle:state', roomId: meta.roomId, vehicle: v });
        }
        for (const ev of res.events) {
          broadcastToRoom(meta.roomId, {
            type: ev.killed ? 'player:killed' : 'player:damaged',
            roomId: meta.roomId,
            event: ev,
          });
        }
        if (res.ctfEvents.length > 0) {
          broadcastCtfUpdates(meta.roomId, res.ctf, res.ctfEvents);
        }
      }
    });

    ws.on('close', () => {
      detachClientFromRoom(ws, meta);
      clients.delete(ws);
    });

    ws.on('error', () => {
      detachClientFromRoom(ws, meta);
      clients.delete(ws);
    });
  });

  const heartbeatInterval = setInterval(() => {
    for (const [sock, meta] of clients.entries()) {
      if (!meta.isAlive) {
        detachClientFromRoom(sock, meta);
        clients.delete(sock);
        sock.terminate();
        continue;
      }
      meta.isAlive = false;
      sock.ping();
    }
  }, 20_000);
  heartbeatInterval.unref();

  const respawnInterval = setInterval(() => {
    const now = Date.now();
    const respawned = roomManager.tickRespawns(now);
    for (const item of respawned) {
      broadcastToRoom(item.roomId, {
        type: 'player:respawned',
        roomId: item.roomId,
        player: item.player,
      });
    }
    const ctfTick = roomManager.tickCtf(now);
    for (const s of ctfTick.states) {
      broadcastToRoom(s.roomId, {
        type: 'ctf:state',
        roomId: s.roomId,
        ctf: s.ctf,
      });
    }
    for (const e of ctfTick.events) {
      broadcastToRoom(e.roomId, {
        type: 'ctf:event',
        roomId: e.roomId,
        event: e.event,
      });
    }
    const domTick = roomManager.tickDomination(now);
    for (const s of domTick.states) {
      broadcastToRoom(s.roomId, {
        type: 'domination:state',
        roomId: s.roomId,
        domination: s.domination,
      });
    }
    for (const e of domTick.events) {
      broadcastToRoom(e.roomId, {
        type: 'domination:event',
        roomId: e.roomId,
        event: e.event,
      });
    }
  }, 250);
  respawnInterval.unref();

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Sector Zarya server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
