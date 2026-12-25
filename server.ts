import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildPublicGamePushConfig,
  callGamePushGraphQL,
  DEFAULT_GAMEPUSH_API_URL,
  GamePushServerStore,
  sanitizePlayerName,
  sanitizeScoreSubmission,
  verifyGamePushWebhookSignature,
} from './src/server/gamepush.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const store = new GamePushServerStore(path.join(__dirname, '.data', 'gamepush-store.json'));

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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sector Zarya server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
