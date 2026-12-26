import type {
  CtfEvent,
  CtfHudState,
  DominationEvent,
  DominationHudState,
  MapId,
  MultiplayerDamageEvent,
  MultiplayerPlayerState,
  MultiplayerRoomMode,
  MultiplayerRoomSummary,
  MultiplayerVehicleState,
  OperatorClassId,
  TeamId,
  Vec3,
  WeaponId,
} from './types';

export interface JoinRoomParams {
  roomId: string;
  roomName?: string;
  mode?: MultiplayerRoomMode;
  mapId?: MapId;
  preferredTeam?: TeamId;
  playerName: string;
  classId: OperatorClassId;
  weaponId: WeaponId;
}

export interface WelcomePayload {
  playerId: string;
  roomId: string;
  roomName: string;
  mode: MultiplayerRoomMode;
  mapId: MapId;
  player: MultiplayerPlayerState;
  players: MultiplayerPlayerState[];
  vehicles: MultiplayerVehicleState[];
  ctf: CtfHudState | null;
  domination: DominationHudState | null;
}

export interface MultiplayerClientHandlers {
  onWelcome?: (payload: WelcomePayload, isReconnect: boolean) => void;
  onPlayerJoined?: (player: MultiplayerPlayerState) => void;
  onPlayerLeft?: (playerId: string) => void;
  onPlayerState?: (player: MultiplayerPlayerState) => void;
  onPlayerShot?: (msg: { shooterId: string; weaponId: WeaponId; muzzle: Vec3; end: Vec3; velocity?: Vec3; yaw?: number; pitch?: number }) => void;
  onPlayerExplosion?: (msg: { shooterId: string; origin: Vec3 }) => void;
  onVehicleState?: (vehicle: MultiplayerVehicleState) => void;
  onPlayerDamaged?: (ev: MultiplayerDamageEvent) => void;
  onPlayerKilled?: (ev: MultiplayerDamageEvent) => void;
  onPlayerRespawned?: (player: MultiplayerPlayerState) => void;
  onCtfState?: (ctf: CtfHudState) => void;
  onCtfEvent?: (ev: CtfEvent) => void;
  onDominationState?: (domination: DominationHudState) => void;
  onDominationEvent?: (ev: DominationEvent) => void;
  onStatusChange?: (status: 'disconnected' | 'connecting' | 'connected') => void;
}

export async function fetchMultiplayerRooms(): Promise<MultiplayerRoomSummary[]> {
  try {
    const res = await fetch('/api/multiplayer/rooms', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = (await res.json()) as { ok?: boolean; rooms?: MultiplayerRoomSummary[] };
    return Array.isArray(data.rooms) ? data.rooms : [];
  } catch {
    return [];
  }
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private handlers: MultiplayerClientHandlers;
  private intentionalClose = false;
  private lastJoin: JoinRoomParams | null = null;
  private reconnectTimer = 0;
  private pingTimer = 0;
  private lastStateSentMs = 0;
  private lastVehicleSentMs = 0;
  private connectedOnce = false;

  constructor(handlers: MultiplayerClientHandlers) {
    this.handlers = handlers;
  }

  private getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws/multiplayer`;
  }

  connectAndJoin(params: JoinRoomParams): Promise<WelcomePayload> {
    this.disconnect();
    this.intentionalClose = false;
    this.lastJoin = { ...params };
    this.connectedOnce = false;
    this.handlers.onStatusChange?.('connecting');

    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(this.getWsUrl());
      this.ws = ws;

      const timeoutId = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Таймаут подключения к серверу'));
          this.disconnect();
        }
      }, 7000);

      ws.onopen = () => {
        if (this.ws !== ws) return;
        ws.send(
          JSON.stringify({
            type: 'join',
            roomId: params.roomId,
            roomName: params.roomName,
            mode: params.mode,
            mapId: params.mapId,
            preferredTeam: params.preferredTeam,
            playerName: params.playerName,
            classId: params.classId,
            weaponId: params.weaponId,
          })
        );
        this.startPingLoop();
      };

      ws.onmessage = (event) => {
        if (this.ws !== ws) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = typeof msg.type === 'string' ? msg.type : '';

        if (type === 'error' && !settled) {
          window.clearTimeout(timeoutId);
          settled = true;
          reject(new Error(typeof msg.error === 'string' ? msg.error : 'Не удалось войти в комнату'));
          this.disconnect();
          return;
        }

        if (type === 'welcome') {
          window.clearTimeout(timeoutId);
          const mode: MultiplayerRoomMode =
            msg.mode === 'domination' ? 'domination' : msg.mode === 'ffa' ? 'ffa' : 'ctf';
          const mapId: MapId = msg.mapId === 'rubezh' ? 'rubezh' : msg.mapId === 'zarya' ? 'zarya' : mode === 'domination' ? 'rubezh' : 'zarya';
          const payload: WelcomePayload = {
            playerId: String(msg.playerId),
            roomId: String(msg.roomId),
            roomName: String(msg.roomName),
            mode,
            mapId,
            player: msg.player as MultiplayerPlayerState,
            players: Array.isArray(msg.players) ? (msg.players as MultiplayerPlayerState[]) : [],
            vehicles: Array.isArray(msg.vehicles) ? (msg.vehicles as MultiplayerVehicleState[]) : [],
            ctf: (msg.ctf as CtfHudState | null) ?? null,
            domination: (msg.domination as DominationHudState | null) ?? null,
          };
          const isReconnect = this.connectedOnce;
          this.connectedOnce = true;
          this.handlers.onStatusChange?.('connected');
          this.handlers.onWelcome?.(payload, isReconnect);
          if (!settled) {
            settled = true;
            resolve(payload);
          }
          return;
        }

        this.dispatchMessage(type, msg);
      };

      ws.onerror = () => {
        if (!settled) {
          window.clearTimeout(timeoutId);
          settled = true;
          reject(new Error('Ошибка соединения WebSocket'));
        }
      };

      ws.onclose = () => {
        this.stopPingLoop();
        if (this.ws === ws) {
          this.ws = null;
          this.handlers.onStatusChange?.('disconnected');
        }
        if (!settled) {
          window.clearTimeout(timeoutId);
          settled = true;
          reject(new Error('Соединение закрыто сервером'));
        } else if (!this.intentionalClose && this.lastJoin) {
          this.scheduleReconnect();
        }
      };
    });
  }

  private scheduleReconnect() {
    if (this.reconnectTimer || this.intentionalClose || !this.lastJoin) return;
    this.handlers.onStatusChange?.('connecting');
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = 0;
      if (this.intentionalClose || !this.lastJoin) return;
      const params = this.lastJoin;
      const ws = new WebSocket(this.getWsUrl());
      this.ws = ws;
      ws.onopen = () => {
        if (this.ws !== ws) return;
        ws.send(
          JSON.stringify({
            type: 'join',
            roomId: params.roomId,
            roomName: params.roomName,
            mode: params.mode,
            mapId: params.mapId,
            preferredTeam: params.preferredTeam,
            playerName: params.playerName,
            classId: params.classId,
            weaponId: params.weaponId,
          })
        );
        this.startPingLoop();
      };
      ws.onmessage = (ev) => {
        if (this.ws !== ws) return;
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          const type = typeof msg.type === 'string' ? msg.type : '';
          if (type === 'welcome') {
            this.handlers.onStatusChange?.('connected');
            const mode: MultiplayerRoomMode =
              msg.mode === 'domination' ? 'domination' : msg.mode === 'ffa' ? 'ffa' : 'ctf';
            const mapId: MapId = msg.mapId === 'rubezh' ? 'rubezh' : msg.mapId === 'zarya' ? 'zarya' : mode === 'domination' ? 'rubezh' : 'zarya';
            this.handlers.onWelcome?.(
              {
                playerId: String(msg.playerId),
                roomId: String(msg.roomId),
                roomName: String(msg.roomName),
                mode,
                mapId,
                player: msg.player as MultiplayerPlayerState,
                players: Array.isArray(msg.players) ? (msg.players as MultiplayerPlayerState[]) : [],
                vehicles: Array.isArray(msg.vehicles) ? (msg.vehicles as MultiplayerVehicleState[]) : [],
                ctf: (msg.ctf as CtfHudState | null) ?? null,
                domination: (msg.domination as DominationHudState | null) ?? null,
              },
              true
            );
          } else {
            this.dispatchMessage(type, msg);
          }
        } catch {
          // ignore malformed messages
        }
      };
      ws.onclose = () => {
        this.stopPingLoop();
        if (this.ws === ws) this.ws = null;
        if (!this.intentionalClose && this.lastJoin) {
          this.scheduleReconnect();
        }
      };
    }, 1500);
  }

  private dispatchMessage(type: string, msg: Record<string, unknown>) {
    if (type === 'player:joined' && msg.player) {
      this.handlers.onPlayerJoined?.(msg.player as MultiplayerPlayerState);
    } else if (type === 'player:left' && typeof msg.playerId === 'string') {
      this.handlers.onPlayerLeft?.(msg.playerId);
    } else if (type === 'player:state' && msg.player) {
      this.handlers.onPlayerState?.(msg.player as MultiplayerPlayerState);
    } else if (type === 'player:shot') {
      this.handlers.onPlayerShot?.({
        shooterId: String(msg.shooterId),
        weaponId: (msg.weaponId as WeaponId) || 'rifle',
        muzzle: msg.muzzle as Vec3,
        end: msg.end as Vec3,
        velocity: msg.velocity as Vec3 | undefined,
        yaw: typeof msg.yaw === 'number' && Number.isFinite(msg.yaw) ? msg.yaw : undefined,
        pitch: typeof msg.pitch === 'number' && Number.isFinite(msg.pitch) ? msg.pitch : undefined,
      });
    } else if (type === 'player:explosion' && msg.origin) {
      this.handlers.onPlayerExplosion?.({
        shooterId: String(msg.shooterId),
        origin: msg.origin as Vec3,
      });
    } else if (type === 'vehicle:state' && msg.vehicle) {
      this.handlers.onVehicleState?.(msg.vehicle as MultiplayerVehicleState);
    } else if (type === 'player:damaged' && msg.event) {
      this.handlers.onPlayerDamaged?.(msg.event as MultiplayerDamageEvent);
    } else if (type === 'player:killed' && msg.event) {
      this.handlers.onPlayerKilled?.(msg.event as MultiplayerDamageEvent);
    } else if (type === 'player:respawned' && msg.player) {
      this.handlers.onPlayerRespawned?.(msg.player as MultiplayerPlayerState);
    } else if (type === 'ctf:state' && msg.ctf) {
      this.handlers.onCtfState?.(msg.ctf as CtfHudState);
    } else if (type === 'ctf:event' && msg.event) {
      this.handlers.onCtfEvent?.(msg.event as CtfEvent);
    } else if (type === 'domination:state' && msg.domination) {
      this.handlers.onDominationState?.(msg.domination as DominationHudState);
    } else if (type === 'domination:event' && msg.event) {
      this.handlers.onDominationEvent?.(msg.event as DominationEvent);
    }
  }

  sendState(
    state: {
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      crouching: boolean;
      sliding: boolean;
      sprinting: boolean;
      superSprinting: boolean;
      ads?: boolean;
      reloading?: boolean;
      lean?: number;
      weaponId: WeaponId;
    },
    force = false
  ) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (!force && now - this.lastStateSentMs < 30) return;
    this.lastStateSentMs = now;
    const normYaw = Math.atan2(Math.sin(state.yaw), Math.cos(state.yaw));
    this.ws.send(JSON.stringify({ type: 'state', ...state, yaw: normYaw }));
  }

  sendShot(payload: {
    weaponId: WeaponId;
    muzzle: Vec3;
    end: Vec3;
    velocity?: Vec3;
    yaw?: number;
    pitch?: number;
    hits: Array<{ targetPlayerId: string; isHead: boolean }>;
  }) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const normYaw =
      typeof payload.yaw === 'number' && Number.isFinite(payload.yaw)
        ? Math.atan2(Math.sin(payload.yaw), Math.cos(payload.yaw))
        : undefined;
    this.ws.send(JSON.stringify({ type: 'shot', ...payload, yaw: normYaw }));
  }

  sendExplosion(origin: Vec3) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'explosion', origin }));
  }

  sendVehicleEnter(vehicleId: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'vehicle:enter', vehicleId }));
  }

  sendVehicleExit() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'vehicle:exit' }));
  }

  sendVehicleState(
    vehicle: {
      id: string;
      x: number;
      z: number;
      yaw: number;
      speed: number;
      steerAngle: number;
    },
    force = false
  ) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (!force && now - this.lastVehicleSentMs < 30) return;
    this.lastVehicleSentMs = now;
    const normYaw = Math.atan2(Math.sin(vehicle.yaw), Math.cos(vehicle.yaw));
    this.ws.send(JSON.stringify({ type: 'vehicle:state', ...vehicle, yaw: normYaw }));
  }

  sendVehicleRam(targetPlayerId: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'vehicle:ram', targetPlayerId }));
  }

  private startPingLoop() {
    this.stopPingLoop();
    this.pingTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 15_000);
  }

  private stopPingLoop() {
    if (this.pingTimer) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = 0;
    }
  }

  disconnect() {
    this.intentionalClose = true;
    this.lastJoin = null;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = 0;
    }
    this.stopPingLoop();
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'leave' }));
        }
        this.ws.close();
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
    this.handlers.onStatusChange?.('disconnected');
  }
}
