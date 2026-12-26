import { clampToMapBounds, groundHeightAtForMap, isExplosionBlocked, stepDominationPoints } from '../game/rules.ts';
import { MAP_COLLIDERS } from '../game/worldData.ts';
import {
  RUBEZH_COLLIDERS,
  RUBEZH_CONTROL_POINTS,
  RUBEZH_HALF_SIZE,
  RUBEZH_MAX_TICKETS,
  RUBEZH_TEAM_SPAWNS,
  RUBEZH_VEHICLE_DEFS,
} from '../game/largeMapData.ts';
import type { ControlPointState, DominationEvent, DominationHudState, MapId } from '../game/types';

export type ServerWeaponId = 'rifle' | 'shotgun' | 'sniper' | 'smg' | 'launcher';
export type ServerClassId = 'assault' | 'sniper' | 'engineer' | 'scout';
export type TeamId = 'alpha' | 'bravo';
export type MultiplayerRoomMode = 'ctf' | 'ffa' | 'domination';
export type FlagStatus = 'at_base' | 'carried' | 'dropped';

export interface ServerFlagState {
  team: TeamId;
  status: FlagStatus;
  x: number;
  y: number;
  z: number;
  carrierId: string | null;
  carrierName: string | null;
  droppedAt: number;
}

export interface CtfRoomSnapshot {
  scores: { alpha: number; bravo: number };
  targetCaptures: number;
  flags: Record<TeamId, ServerFlagState>;
  winnerTeam: TeamId | null;
  resetAt: number;
}

export interface CtfEvent {
  kind: 'pickup' | 'drop' | 'return' | 'capture' | 'victory';
  flagTeam: TeamId;
  actorId: string;
  actorName: string;
  actorTeam: TeamId;
  scores: { alpha: number; bravo: number };
  winnerTeam: TeamId | null;
}

export interface ServerPlayerState {
  id: string;
  name: string;
  team: TeamId;
  classId: ServerClassId;
  weaponId: ServerWeaponId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  sliding: boolean;
  sprinting: boolean;
  superSprinting: boolean;
  ads: boolean;
  reloading: boolean;
  lean: number;
  vehicleId: string | null;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnAt: number;
  kills: number;
  deaths: number;
  score: number;
}

export interface ServerVehicleState {
  id: string;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  steerAngle: number;
  driverId: string | null;
}

export interface MultiplayerRoomSummary {
  id: string;
  name: string;
  mode: MultiplayerRoomMode;
  mapId: MapId;
  areaLabel?: string;
  playerCount: number;
  maxPlayers: number;
  isDefault: boolean;
  scores?: { alpha: number; bravo: number };
}

export interface SpawnPointDef {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface ShotHitInput {
  targetPlayerId: string;
  isHead?: boolean;
}

export interface ProcessShotInput {
  weaponId: ServerWeaponId;
  muzzle?: { x: number; y: number; z: number };
  end?: { x: number; y: number; z: number };
  velocity?: { x: number; y: number; z: number };
  yaw?: number;
  pitch?: number;
  hits?: ShotHitInput[];
}

export interface DamageEvent {
  targetPlayerId: string;
  attackerId: string;
  damage: number;
  hp: number;
  maxHp: number;
  isHead: boolean;
  explosion: boolean;
  killed: boolean;
  killerName: string;
  victimName: string;
  killerKills: number;
  killerScore: number;
  victimDeaths: number;
  respawnAt: number;
}

export interface ProcessShotResult {
  accepted: boolean;
  reason?: string;
  weaponId: ServerWeaponId;
  muzzle: { x: number; y: number; z: number };
  end: { x: number; y: number; z: number };
  velocity?: { x: number; y: number; z: number };
  yaw?: number;
  pitch?: number;
  events: DamageEvent[];
  releasedVehicles: ServerVehicleState[];
  ctfEvents: CtfEvent[];
  ctf: CtfRoomSnapshot | null;
}

interface InternalRoom {
  id: string;
  name: string;
  mode: MultiplayerRoomMode;
  mapId: MapId;
  maxPlayers: number;
  isDefault: boolean;
  createdAt: number;
  players: Map<string, ServerPlayerState>;
  vehicles: Map<string, ServerVehicleState>;
  ctf: CtfRoomSnapshot;
  domination: DominationHudState;
  lastDominationTickAt: number;
  lastShotAt: Map<string, number>;
  lastExplosionAt: Map<string, number>;
  lastRamAt: Map<string, number>;
}

const INITIAL_VEHICLES: Omit<ServerVehicleState, 'speed' | 'steerAngle' | 'driverId'>[] = [
  { id: 'veh-suv', x: -7.2, z: 27.6, yaw: -0.18 },
  { id: 'veh-hatch', x: 10.5, z: -34.5, yaw: Math.PI - 0.16 },
];

export const FLAG_BASES: Record<TeamId, { x: number; y: number; z: number }> = {
  alpha: { x: 0, y: 0, z: 42 },
  bravo: { x: 0, y: 0, z: -42 },
};

export const TEAM_SPAWN_POINTS: Record<TeamId, SpawnPointDef[]> = {
  alpha: [
    { x: -5.5, y: 0, z: 38, yaw: 0 },
    { x: 5.5, y: 0, z: 38, yaw: 0 },
    { x: -16, y: 0, z: 34, yaw: -0.25 },
    { x: 18, y: 0, z: 34, yaw: 0.25 },
  ],
  bravo: [
    { x: -11.5, y: 0, z: -38, yaw: Math.PI },
    { x: 11.5, y: 0, z: -38, yaw: Math.PI },
    { x: -16, y: 0, z: -34, yaw: Math.PI + 0.25 },
    { x: 18, y: 0, z: -34, yaw: Math.PI - 0.25 },
  ],
};

const PLAYABLE_RADIUS = 86;
export const RESPAWN_DELAY_MS = 2500;
export const DEFAULT_MAX_PLAYERS = 8;
export const TARGET_CAPTURES = 3;
export const FLAG_AUTO_RETURN_MS = 20_000;
export const VICTORY_RESET_MS = 5_000;
const FLAG_PICKUP_RADIUS = 2.5;
const BASE_CAPTURE_RADIUS = 2.8;

const CLASS_MAX_HP: Record<ServerClassId, number> = {
  assault: 115,
  sniper: 100,
  engineer: 135,
  scout: 100,
};

interface ServerWeaponSpec {
  damage: number;
  pellets: number;
  fireIntervalMs: number;
  range: number;
  falloffStart: number;
  falloffEnd: number;
  splashRadius?: number;
}

const SERVER_WEAPONS: Record<ServerWeaponId, ServerWeaponSpec> = {
  rifle: {
    damage: 28,
    pellets: 1,
    fireIntervalMs: 105,
    range: 160,
    falloffStart: 42,
    falloffEnd: 115,
  },
  shotgun: {
    damage: 18,
    pellets: 8,
    fireIntervalMs: 780,
    range: 46,
    falloffStart: 11,
    falloffEnd: 38,
  },
  sniper: {
    damage: 118,
    pellets: 1,
    fireIntervalMs: 1050,
    range: 220,
    falloffStart: 110,
    falloffEnd: 190,
  },
  smg: {
    damage: 21,
    pellets: 1,
    fireIntervalMs: 68,
    range: 95,
    falloffStart: 20,
    falloffEnd: 65,
  },
  launcher: {
    damage: 145,
    pellets: 1,
    fireIntervalMs: 920,
    range: 140,
    falloffStart: 100,
    falloffEnd: 140,
    splashRadius: 7.4,
  },
};

export const MULTIPLAYER_SPAWN_POINTS: SpawnPointDef[] = [
  { x: 0, y: 0, z: 32, yaw: 0 },
  { x: 0, y: 0, z: -32, yaw: Math.PI },
  { x: -29, y: 0, z: -6, yaw: -Math.PI / 2 },
  { x: 31, y: 0, z: -6, yaw: Math.PI / 2 },
  { x: -21, y: 0, z: 26, yaw: -0.6 },
  { x: 24, y: 0, z: 26, yaw: 0.6 },
  { x: -26, y: 0, z: -26, yaw: -2.3 },
  { x: 26, y: 0, z: -26, yaw: 2.3 },
];

export function sanitizeRoomId(raw: unknown): string {
  if (typeof raw !== 'string') return 'arena-1';
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 24);
  return cleaned.length >= 2 ? cleaned : 'arena-1';
}

export function sanitizeRoomName(raw: unknown, fallbackId: string): string {
  if (typeof raw !== 'string') return `Комната ${fallbackId}`;
  const cleaned = raw
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, 32);
  return cleaned.length >= 2 ? cleaned : `Комната ${fallbackId}`;
}

export function sanitizeCallsign(raw: unknown): string {
  if (typeof raw !== 'string') return 'Оперативник';
  const cleaned = raw
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, 20);
  return cleaned || 'Оперативник';
}

export function normalizeClassId(raw: unknown): ServerClassId {
  if (raw === 'sniper' || raw === 'engineer' || raw === 'scout') return raw;
  return 'assault';
}

export function normalizeWeaponId(raw: unknown): ServerWeaponId {
  if (raw === 'shotgun' || raw === 'sniper' || raw === 'smg' || raw === 'launcher') return raw;
  return 'rifle';
}

export function normalizeRoomMode(raw: unknown): MultiplayerRoomMode {
  if (raw === 'ffa') return 'ffa';
  if (raw === 'domination') return 'domination';
  return 'ctf';
}

export function normalizeMapId(raw: unknown, mode: MultiplayerRoomMode): MapId {
  if (raw === 'rubezh') return 'rubezh';
  if (raw === 'zarya') return 'zarya';
  return mode === 'domination' ? 'rubezh' : 'zarya';
}

export function normalizeTeamId(raw: unknown): TeamId | null {
  if (raw === 'alpha' || raw === 'bravo') return raw;
  return null;
}

function createInitialCtfState(): CtfRoomSnapshot {
  return {
    scores: { alpha: 0, bravo: 0 },
    targetCaptures: TARGET_CAPTURES,
    flags: {
      alpha: {
        team: 'alpha',
        status: 'at_base',
        x: FLAG_BASES.alpha.x,
        y: FLAG_BASES.alpha.y,
        z: FLAG_BASES.alpha.z,
        carrierId: null,
        carrierName: null,
        droppedAt: 0,
      },
      bravo: {
        team: 'bravo',
        status: 'at_base',
        x: FLAG_BASES.bravo.x,
        y: FLAG_BASES.bravo.y,
        z: FLAG_BASES.bravo.z,
        carrierId: null,
        carrierName: null,
        droppedAt: 0,
      },
    },
    winnerTeam: null,
    resetAt: 0,
  };
}

function cloneCtfSnapshot(ctf: CtfRoomSnapshot): CtfRoomSnapshot {
  return {
    scores: { ...ctf.scores },
    targetCaptures: ctf.targetCaptures,
    flags: {
      alpha: { ...ctf.flags.alpha },
      bravo: { ...ctf.flags.bravo },
    },
    winnerTeam: ctf.winnerTeam,
    resetAt: ctf.resetAt,
  };
}

function createInitialDominationState(): DominationHudState {
  return {
    points: RUBEZH_CONTROL_POINTS.map((def): ControlPointState => ({
      ...def,
      owner: def.initialOwner,
      progress: def.initialOwner === 'alpha' ? 100 : def.initialOwner === 'bravo' ? -100 : 0,
      alphaCount: 0,
      bravoCount: 0,
      contested: false,
      capturingTeam: null,
    })),
    tickets: { alpha: RUBEZH_MAX_TICKETS, bravo: RUBEZH_MAX_TICKETS },
    maxTickets: RUBEZH_MAX_TICKETS,
    winnerTeam: null,
    resetAt: 0,
  };
}

function cloneDominationSnapshot(dom: DominationHudState): DominationHudState {
  return {
    points: dom.points.map((p) => ({ ...p })),
    tickets: {
      alpha: Math.ceil(dom.tickets.alpha),
      bravo: Math.ceil(dom.tickets.bravo),
    },
    maxTickets: dom.maxTickets,
    winnerTeam: dom.winnerTeam,
    resetAt: dom.resetAt,
  };
}

function clampCoord(val: unknown, fallback: number, min = -PLAYABLE_RADIUS, max = PLAYABLE_RADIUS): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeVec3(
  raw: unknown,
  fallback: { x: number; y: number; z: number },
  maxXZ = 120
): { x: number; y: number; z: number } {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const rec = raw as Record<string, unknown>;
  return {
    x: clampCoord(rec.x, fallback.x, -maxXZ, maxXZ),
    y: clampCoord(rec.y, fallback.y, -2, 85),
    z: clampCoord(rec.z, fallback.z, -maxXZ, maxXZ),
  };
}

export function computeServerHitDamage(
  baseDamage: number,
  isHeadshot: boolean,
  distance: number,
  falloffStart: number,
  falloffEnd: number
): number {
  let factor = 1;
  if (distance > falloffStart) {
    const span = Math.max(1, falloffEnd - falloffStart);
    const t = Math.min(1, (distance - falloffStart) / span);
    factor = 1 - t * 0.55;
  }
  const mult = isHeadshot ? 2.2 : 1;
  return Math.round(baseDamage * factor * mult);
}

export function computeServerExplosionDamage(
  distance: number,
  blastRadius: number,
  maxDamage: number
): number {
  if (distance >= blastRadius) return 0;
  const t = 1 - distance / blastRadius;
  return Math.round(maxDamage * (0.25 + 0.75 * t));
}

export function pickFarthestSpawn(existingPlayers: Iterable<ServerPlayerState>, seedIndex = 0): SpawnPointDef {
  const living: ServerPlayerState[] = [];
  for (const p of existingPlayers) {
    if (p.alive) living.push(p);
  }
  if (living.length === 0) {
    return MULTIPLAYER_SPAWN_POINTS[Math.abs(seedIndex) % MULTIPLAYER_SPAWN_POINTS.length];
  }

  let best = MULTIPLAYER_SPAWN_POINTS[0];
  let bestMinDist = -1;
  for (const sp of MULTIPLAYER_SPAWN_POINTS) {
    let minDist = Infinity;
    for (const p of living) {
      const d = Math.hypot(sp.x - p.x, sp.z - p.z);
      if (d < minDist) minDist = d;
    }
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      best = sp;
    }
  }
  return best;
}

export function pickTeamSpawn(
  existingPlayers: Iterable<ServerPlayerState>,
  team: TeamId,
  seedIndex = 0
): SpawnPointDef {
  const pool = TEAM_SPAWN_POINTS[team];
  const opponents: ServerPlayerState[] = [];
  for (const p of existingPlayers) {
    if (p.alive && p.team !== team) opponents.push(p);
  }
  if (opponents.length === 0) {
    return pool[Math.abs(seedIndex) % pool.length];
  }
  let best = pool[0];
  let bestMinDist = -1;
  for (const sp of pool) {
    let minDist = Infinity;
    for (const op of opponents) {
      const d = Math.hypot(sp.x - op.x, sp.z - op.z);
      if (d < minDist) minDist = d;
    }
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      best = sp;
    }
  }
  return best;
}

export function pickDominationSpawn(
  room: InternalRoom,
  team: TeamId,
  seedIndex = 0
): SpawnPointDef {
  const basePool: SpawnPointDef[] = RUBEZH_TEAM_SPAWNS[team].map((s) => ({
    x: s.x,
    y: groundHeightAtForMap(s.x, s.z, 'rubezh'),
    z: s.z,
    yaw: s.yaw,
  }));
  const opponents: ServerPlayerState[] = [];
  for (const p of room.players.values()) {
    if (p.alive && p.team !== team) opponents.push(p);
  }
  const pool: SpawnPointDef[] = [...basePool];
  for (const pt of room.domination.points) {
    if (pt.owner === team && !pt.contested) {
      const offsetZ = team === 'alpha' ? 11 : -11;
      const sx = pt.x + ((seedIndex % 3) - 1) * 6;
      const sz = pt.z + offsetZ;
      let nearestEnemy = Infinity;
      for (const op of opponents) {
        const d = Math.hypot(sx - op.x, sz - op.z);
        if (d < nearestEnemy) nearestEnemy = d;
      }
      if (nearestEnemy > 26) {
        pool.push({
          x: sx,
          y: groundHeightAtForMap(sx, sz, 'rubezh'),
          z: sz,
          yaw: team === 'alpha' ? 0 : Math.PI,
        });
      }
    }
  }
  if (opponents.length === 0) {
    return pool[Math.abs(seedIndex) % pool.length];
  }
  let best = pool[0];
  let bestScore = -1;
  for (const sp of pool) {
    let minDist = Infinity;
    for (const op of opponents) {
      const d = Math.hypot(sp.x - op.x, sp.z - op.z);
      if (d < minDist) minDist = d;
    }
    if (minDist > bestScore) {
      bestScore = minDist;
      best = sp;
    }
  }
  return best;
}

function pickBalancedTeam(room: InternalRoom, preferredRaw?: unknown): TeamId {
  let alphaCount = 0;
  let bravoCount = 0;
  for (const p of room.players.values()) {
    if (p.team === 'alpha') alphaCount += 1;
    else bravoCount += 1;
  }
  const preferred = normalizeTeamId(preferredRaw);
  if (preferred) {
    const chosenCount = preferred === 'alpha' ? alphaCount : bravoCount;
    const otherCount = preferred === 'alpha' ? bravoCount : alphaCount;
    if (chosenCount < Math.ceil(room.maxPlayers / 2) && chosenCount - otherCount < 2) {
      return preferred;
    }
  }
  return alphaCount <= bravoCount ? 'alpha' : 'bravo';
}

export class MultiplayerRoomManager {
  private rooms = new Map<string, InternalRoom>();
  private spawnCounter = 0;

  constructor() {
    this.createOrEnsureRoom('arena-rubezh', 'Полигон «Рубеж» · Захват точек', true, 'domination', 'rubezh');
    this.createOrEnsureRoom('arena-1', 'Сектор Заря · Захват флага', true, 'ctf', 'zarya');
    this.createOrEnsureRoom('arena-2', 'Полигон · Каждый за себя', true, 'ffa', 'zarya');
  }

  createOrEnsureRoom(
    rawId: string,
    rawName?: string,
    isDefault = false,
    rawMode: unknown = 'ctf',
    rawMapId?: unknown
  ): InternalRoom {
    const id = sanitizeRoomId(rawId);
    const existing = this.rooms.get(id);
    if (existing) return existing;

    const mode = normalizeRoomMode(rawMode);
    const mapId = normalizeMapId(rawMapId, mode);
    const vehSource = mapId === 'rubezh' ? RUBEZH_VEHICLE_DEFS : INITIAL_VEHICLES;

    const vehicles = new Map<string, ServerVehicleState>();
    for (const v of vehSource) {
      vehicles.set(v.id, {
        id: v.id,
        x: v.x,
        z: v.z,
        yaw: v.yaw,
        speed: 0,
        steerAngle: 0,
        driverId: null,
      });
    }

    const room: InternalRoom = {
      id,
      name: sanitizeRoomName(rawName, id),
      mode,
      mapId,
      maxPlayers: mapId === 'rubezh' ? 16 : DEFAULT_MAX_PLAYERS,
      isDefault,
      createdAt: Date.now(),
      players: new Map(),
      vehicles,
      ctf: createInitialCtfState(),
      domination: createInitialDominationState(),
      lastDominationTickAt: Date.now(),
      lastShotAt: new Map(),
      lastExplosionAt: new Map(),
      lastRamAt: new Map(),
    };
    this.rooms.set(id, room);
    return room;
  }

  private releasePlayerVehicles(room: InternalRoom, playerId: string): ServerVehicleState[] {
    const released: ServerVehicleState[] = [];
    for (const v of room.vehicles.values()) {
      if (v.driverId === playerId) {
        v.driverId = null;
        v.speed = 0;
        v.steerAngle = 0;
        released.push({ ...v });
      }
    }
    const p = room.players.get(playerId);
    if (p) p.vehicleId = null;
    return released;
  }

  private dropPlayerFlag(room: InternalRoom, player: ServerPlayerState, nowMs: number): CtfEvent | null {
    if (room.mode !== 'ctf') return null;
    for (const team of ['alpha', 'bravo'] as const) {
      const flag = room.ctf.flags[team];
      if (flag.status === 'carried' && flag.carrierId === player.id) {
        flag.status = 'dropped';
        flag.x = player.x;
        flag.y = Math.max(0, player.y);
        flag.z = player.z;
        flag.carrierId = null;
        flag.carrierName = null;
        flag.droppedAt = nowMs;
        return {
          kind: 'drop',
          flagTeam: team,
          actorId: player.id,
          actorName: player.name,
          actorTeam: player.team,
          scores: { ...room.ctf.scores },
          winnerTeam: room.ctf.winnerTeam,
        };
      }
    }
    return null;
  }

  private stepRoomCtf(room: InternalRoom, nowMs: number): { changed: boolean; events: CtfEvent[] } {
    if (room.mode !== 'ctf') return { changed: false, events: [] };
    const events: CtfEvent[] = [];
    let changed = false;

    if (room.ctf.winnerTeam) {
      if (nowMs >= room.ctf.resetAt) {
        room.ctf = createInitialCtfState();
        changed = true;
      }
      return { changed, events };
    }

    // Auto-return untouched dropped flags + sync carried flag coordinates
    for (const team of ['alpha', 'bravo'] as const) {
      const flag = room.ctf.flags[team];
      if (flag.status === 'dropped' && nowMs - flag.droppedAt >= FLAG_AUTO_RETURN_MS) {
        flag.status = 'at_base';
        flag.x = FLAG_BASES[team].x;
        flag.y = FLAG_BASES.alpha.y;
        flag.z = FLAG_BASES[team].z;
        flag.carrierId = null;
        flag.carrierName = null;
        flag.droppedAt = 0;
        changed = true;
        events.push({
          kind: 'return',
          flagTeam: team,
          actorId: 'system',
          actorName: team === 'alpha' ? 'АЛЬФА' : 'БРАВО',
          actorTeam: team,
          scores: { ...room.ctf.scores },
          winnerTeam: room.ctf.winnerTeam,
        });
      } else if (flag.status === 'carried' && flag.carrierId) {
        const carrier = room.players.get(flag.carrierId);
        if (!carrier || !carrier.alive || carrier.vehicleId) {
          flag.status = 'dropped';
          if (carrier) {
            flag.x = carrier.x;
            flag.y = Math.max(0, carrier.y);
            flag.z = carrier.z;
          }
          flag.carrierId = null;
          flag.carrierName = null;
          flag.droppedAt = nowMs;
          changed = true;
          events.push({
            kind: 'drop',
            flagTeam: team,
            actorId: carrier?.id ?? 'system',
            actorName: carrier?.name ?? '',
            actorTeam: carrier?.team ?? (team === 'alpha' ? 'bravo' : 'alpha'),
            scores: { ...room.ctf.scores },
            winnerTeam: room.ctf.winnerTeam,
          });
        } else if (flag.x !== carrier.x || flag.z !== carrier.z) {
          flag.x = carrier.x;
          flag.y = Math.max(0, carrier.y);
          flag.z = carrier.z;
        }
      }
    }

    // Check flag pickups, returns, and captures for alive on-foot players
    for (const player of room.players.values()) {
      if (!player.alive || player.vehicleId) continue;
      const ownTeam = player.team;
      const enemyTeam: TeamId = ownTeam === 'alpha' ? 'bravo' : 'alpha';

      // Return own dropped flag
      const ownFlag = room.ctf.flags[ownTeam];
      if (ownFlag.status === 'dropped' && Math.hypot(player.x - ownFlag.x, player.z - ownFlag.z) <= FLAG_PICKUP_RADIUS) {
        ownFlag.status = 'at_base';
        ownFlag.x = FLAG_BASES[ownTeam].x;
        ownFlag.y = FLAG_BASES[ownTeam].y;
        ownFlag.z = FLAG_BASES[ownTeam].z;
        ownFlag.carrierId = null;
        ownFlag.carrierName = null;
        ownFlag.droppedAt = 0;
        player.score += 50;
        changed = true;
        events.push({
          kind: 'return',
          flagTeam: ownTeam,
          actorId: player.id,
          actorName: player.name,
          actorTeam: ownTeam,
          scores: { ...room.ctf.scores },
          winnerTeam: room.ctf.winnerTeam,
        });
      }

      // Pick up enemy flag
      const enemyFlag = room.ctf.flags[enemyTeam];
      if (
        (enemyFlag.status === 'at_base' || enemyFlag.status === 'dropped') &&
        Math.hypot(player.x - enemyFlag.x, player.z - enemyFlag.z) <= FLAG_PICKUP_RADIUS
      ) {
        enemyFlag.status = 'carried';
        enemyFlag.carrierId = player.id;
        enemyFlag.carrierName = player.name;
        enemyFlag.x = player.x;
        enemyFlag.y = Math.max(0, player.y);
        enemyFlag.z = player.z;
        enemyFlag.droppedAt = 0;
        changed = true;
        events.push({
          kind: 'pickup',
          flagTeam: enemyTeam,
          actorId: player.id,
          actorName: player.name,
          actorTeam: ownTeam,
          scores: { ...room.ctf.scores },
          winnerTeam: room.ctf.winnerTeam,
        });
      }

      // Capture enemy flag at own base while own flag is safely at base
      if (
        enemyFlag.status === 'carried' &&
        enemyFlag.carrierId === player.id &&
        ownFlag.status === 'at_base' &&
        Math.hypot(player.x - FLAG_BASES[ownTeam].x, player.z - FLAG_BASES[ownTeam].z) <= BASE_CAPTURE_RADIUS
      ) {
        enemyFlag.status = 'at_base';
        enemyFlag.x = FLAG_BASES[enemyTeam].x;
        enemyFlag.y = FLAG_BASES[enemyTeam].y;
        enemyFlag.z = FLAG_BASES[enemyTeam].z;
        enemyFlag.carrierId = null;
        enemyFlag.carrierName = null;
        enemyFlag.droppedAt = 0;

        room.ctf.scores[ownTeam] += 1;
        player.score += 250;
        changed = true;

        if (room.ctf.scores[ownTeam] >= room.ctf.targetCaptures) {
          room.ctf.winnerTeam = ownTeam;
          room.ctf.resetAt = nowMs + VICTORY_RESET_MS;
          events.push({
            kind: 'victory',
            flagTeam: enemyTeam,
            actorId: player.id,
            actorName: player.name,
            actorTeam: ownTeam,
            scores: { ...room.ctf.scores },
            winnerTeam: ownTeam,
          });
        } else {
          events.push({
            kind: 'capture',
            flagTeam: enemyTeam,
            actorId: player.id,
            actorName: player.name,
            actorTeam: ownTeam,
            scores: { ...room.ctf.scores },
            winnerTeam: null,
          });
        }
      }
    }

    return { changed, events };
  }

  private stepRoomDomination(
    room: InternalRoom,
    nowMs: number
  ): { changed: boolean; events: DominationEvent[] } {
    if (room.mode !== 'domination') return { changed: false, events: [] };
    const dt = Math.max(0.05, Math.min(1.0, (nowMs - room.lastDominationTickAt) / 1000));
    room.lastDominationTickAt = nowMs;

    if (room.domination.winnerTeam) {
      if (nowMs >= room.domination.resetAt) {
        room.domination = createInitialDominationState();
        return { changed: true, events: [] };
      }
      return { changed: false, events: [] };
    }

    const occupants = Array.from(room.players.values()).map((p) => ({
      team: p.team,
      x: p.x,
      z: p.z,
      alive: p.alive,
    }));

    const res = stepDominationPoints(room.domination.points, room.domination.tickets, occupants, dt);
    const events: DominationEvent[] = [...res.events];

    if (res.capturedPointIds.length > 0) {
      for (const pid of res.capturedPointIds) {
        const pt = room.domination.points.find((x) => x.id === pid);
        if (!pt || !pt.owner) continue;
        for (const p of room.players.values()) {
          if (p.alive && p.team === pt.owner && Math.hypot(p.x - pt.x, p.z - pt.z) <= pt.radius + 2) {
            p.score += 150;
          }
        }
      }
    }

    if (room.domination.tickets.alpha <= 0 || room.domination.tickets.bravo <= 0) {
      const winnerTeam: TeamId = room.domination.tickets.alpha <= 0 ? 'bravo' : 'alpha';
      room.domination.winnerTeam = winnerTeam;
      room.domination.resetAt = nowMs + VICTORY_RESET_MS;
      events.push({
        kind: 'victory',
        pointId: 'match',
        pointLabel: winnerTeam === 'alpha' ? 'А' : 'Б',
        pointName: winnerTeam === 'alpha' ? 'ПОБЕДА АЛЬФА' : 'ПОБЕДА БРАВО',
        team: winnerTeam,
        tickets: {
          alpha: Math.ceil(room.domination.tickets.alpha),
          bravo: Math.ceil(room.domination.tickets.bravo),
        },
        winnerTeam,
      });
      return { changed: true, events };
    }

    return { changed: res.changed || events.length > 0, events };
  }

  listRooms(): MultiplayerRoomSummary[] {
    const list: MultiplayerRoomSummary[] = [];
    for (const r of this.rooms.values()) {
      list.push({
        id: r.id,
        name: r.name,
        mode: r.mode,
        mapId: r.mapId,
        areaLabel: r.mapId === 'rubezh' ? '417 867 м²' : '23 235 м²',
        playerCount: r.players.size,
        maxPlayers: r.maxPlayers,
        isDefault: r.isDefault,
        scores:
          r.mode === 'ctf'
            ? { ...r.ctf.scores }
            : r.mode === 'domination'
            ? { alpha: Math.ceil(r.domination.tickets.alpha), bravo: Math.ceil(r.domination.tickets.bravo) }
            : undefined,
      });
    }
    list.sort((a, b) => {
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      if (a.mode === 'domination' && b.mode !== 'domination') return -1;
      if (b.mode === 'domination' && a.mode !== 'domination') return 1;
      if (b.playerCount !== a.playerCount) return b.playerCount - a.playerCount;
      return a.id.localeCompare(b.id);
    });
    return list;
  }

  getRoomSnapshot(roomId: string): {
    roomId: string;
    roomName: string;
    mode: MultiplayerRoomMode;
    mapId: MapId;
    players: ServerPlayerState[];
    vehicles: ServerVehicleState[];
    ctf: CtfRoomSnapshot | null;
    domination: DominationHudState | null;
  } | null {
    const room = this.rooms.get(sanitizeRoomId(roomId));
    if (!room) return null;
    return {
      roomId: room.id,
      roomName: room.name,
      mode: room.mode,
      mapId: room.mapId,
      players: Array.from(room.players.values()).map((p) => ({ ...p })),
      vehicles: Array.from(room.vehicles.values()).map((v) => ({ ...v })),
      ctf: room.mode === 'ctf' ? cloneCtfSnapshot(room.ctf) : null,
      domination: room.mode === 'domination' ? cloneDominationSnapshot(room.domination) : null,
    };
  }

  joinRoom(opts: {
    roomId: string;
    roomName?: string;
    mode?: unknown;
    mapId?: unknown;
    preferredTeam?: unknown;
    playerId: string;
    playerName?: unknown;
    classId?: unknown;
    weaponId?: unknown;
  }):
    | {
        ok: true;
        roomId: string;
        roomName: string;
        mode: MultiplayerRoomMode;
        mapId: MapId;
        player: ServerPlayerState;
        players: ServerPlayerState[];
        vehicles: ServerVehicleState[];
        ctf: CtfRoomSnapshot | null;
        domination: DominationHudState | null;
      }
    | { ok: false; reason: string } {
    const roomId = sanitizeRoomId(opts.roomId);
    const room = this.createOrEnsureRoom(roomId, opts.roomName, false, opts.mode, opts.mapId);
    const existing = room.players.get(opts.playerId);
    if (existing) {
      return {
        ok: true,
        roomId: room.id,
        roomName: room.name,
        mode: room.mode,
        mapId: room.mapId,
        player: { ...existing },
        players: Array.from(room.players.values()).map((p) => ({ ...p })),
        vehicles: Array.from(room.vehicles.values()).map((v) => ({ ...v })),
        ctf: room.mode === 'ctf' ? cloneCtfSnapshot(room.ctf) : null,
        domination: room.mode === 'domination' ? cloneDominationSnapshot(room.domination) : null,
      };
    }

    if (room.players.size >= room.maxPlayers) {
      return { ok: false, reason: `Комната заполнена (макс. ${room.maxPlayers} игроков)` };
    }

    const classId = normalizeClassId(opts.classId);
    const weaponId = normalizeWeaponId(opts.weaponId);
    const maxHp = CLASS_MAX_HP[classId];
    const team = pickBalancedTeam(room, opts.preferredTeam);
    const spawn =
      room.mode === 'domination'
        ? pickDominationSpawn(room, team, this.spawnCounter++)
        : room.mode === 'ctf'
        ? pickTeamSpawn(room.players.values(), team, this.spawnCounter++)
        : pickFarthestSpawn(room.players.values(), this.spawnCounter++);

    const player: ServerPlayerState = {
      id: opts.playerId,
      name: sanitizeCallsign(opts.playerName),
      team,
      classId,
      weaponId,
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      yaw: spawn.yaw,
      pitch: 0,
      crouching: false,
      sliding: false,
      sprinting: false,
      superSprinting: false,
      ads: false,
      reloading: false,
      lean: 0,
      vehicleId: null,
      hp: maxHp,
      maxHp,
      alive: true,
      respawnAt: 0,
      kills: 0,
      deaths: 0,
      score: 0,
    };

    room.players.set(player.id, player);
    return {
      ok: true,
      roomId: room.id,
      roomName: room.name,
      mode: room.mode,
      mapId: room.mapId,
      player: { ...player },
      players: Array.from(room.players.values()).map((p) => ({ ...p })),
      vehicles: Array.from(room.vehicles.values()).map((v) => ({ ...v })),
      ctf: room.mode === 'ctf' ? cloneCtfSnapshot(room.ctf) : null,
      domination: room.mode === 'domination' ? cloneDominationSnapshot(room.domination) : null,
    };
  }

  leaveRoom(
    roomId: string,
    playerId: string,
    nowMs = Date.now()
  ): {
    removed: boolean;
    roomId: string;
    releasedVehicles: ServerVehicleState[];
    ctfEvents: CtfEvent[];
    ctf: CtfRoomSnapshot | null;
  } {
    const id = sanitizeRoomId(roomId);
    const room = this.rooms.get(id);
    if (!room) return { removed: false, roomId: id, releasedVehicles: [], ctfEvents: [], ctf: null };

    const player = room.players.get(playerId);
    const ctfEvents: CtfEvent[] = [];
    if (player) {
      const dropped = this.dropPlayerFlag(room, player, nowMs);
      if (dropped) ctfEvents.push(dropped);
    }

    const releasedVehicles = this.releasePlayerVehicles(room, playerId);
    const removed = room.players.delete(playerId);
    room.lastShotAt.delete(playerId);
    room.lastExplosionAt.delete(playerId);
    room.lastRamAt.delete(playerId);

    if (room.players.size === 0 && !room.isDefault) {
      this.rooms.delete(id);
      return { removed, roomId: id, releasedVehicles, ctfEvents, ctf: null };
    }
    return {
      removed,
      roomId: id,
      releasedVehicles,
      ctfEvents,
      ctf: room.mode === 'ctf' ? cloneCtfSnapshot(room.ctf) : null,
    };
  }

  updatePlayerState(
    roomId: string,
    playerId: string,
    patch: Record<string, unknown>,
    nowMs = Date.now()
  ): {
    player: ServerPlayerState;
    ctfChanged: boolean;
    ctfEvents: CtfEvent[];
    ctf: CtfRoomSnapshot | null;
  } | null {
    const room = this.rooms.get(sanitizeRoomId(roomId));
    if (!room) return null;
    const player = room.players.get(playerId);
    if (!player) return null;

    if (!player.alive) {
      return null;
    }

    const maxBound = room.mapId === 'rubezh' ? RUBEZH_HALF_SIZE : PLAYABLE_RADIUS;
    const rawX = clampCoord(patch.x, player.x, -maxBound, maxBound);
    const rawZ = clampCoord(patch.z, player.z, -maxBound, maxBound);
    const clamped = clampToMapBounds(rawX, rawZ, room.mapId);
    const maxY = room.mapId === 'rubezh' ? 65 : 14;
    player.x = Number(clamped.x.toFixed(3));
    player.y = Number(clampCoord(patch.y, player.y, -1, maxY).toFixed(3));
    player.z = Number(clamped.z.toFixed(3));
    const rawYaw = typeof patch.yaw === 'number' && Number.isFinite(patch.yaw) ? patch.yaw : player.yaw;
    player.yaw = Number(Math.atan2(Math.sin(rawYaw), Math.cos(rawYaw)).toFixed(4));
    player.pitch = Number(clampCoord(patch.pitch, player.pitch, -1.5, 1.5).toFixed(4));
    player.crouching = Boolean(patch.crouching);
    player.sliding = Boolean(patch.sliding);
    player.sprinting = Boolean(patch.sprinting);
    player.superSprinting = Boolean(patch.superSprinting);
    player.ads = Boolean(patch.ads);
    player.reloading = Boolean(patch.reloading);
    player.lean = Number(clampCoord(patch.lean, 0, -1, 1).toFixed(2));

    if (typeof patch.weaponId === 'string') {
      player.weaponId = normalizeWeaponId(patch.weaponId);
    }

    const ctfStep = this.stepRoomCtf(room, nowMs);
    return {
      player: { ...player },
      ctfChanged: ctfStep.changed,
      ctfEvents: ctfStep.events,
      ctf: room.mode === 'ctf' ? cloneCtfSnapshot(room.ctf) : null,
    };
  }

  enterVehicle(
    roomId: string,
    playerId: string,
    rawVehicleId: unknown,
    nowMs = Date.now()
  ):
    | {
        ok: true;
        vehicles: ServerVehicleState[];
        player: ServerPlayerState;
        ctfEvents: CtfEvent[];
        ctf: CtfRoomSnapshot | null;
      }
    | { ok: false; reason: string } {
    const room = this.rooms.get(sanitizeRoomId(roomId));
    const player = room?.players.get(playerId);
    if (!room || !player || !player.alive) {
      return { ok: false, reason: 'unavailable' };
    }
    const vehId = typeof rawVehicleId === 'string' ? rawVehicleId : '';
    const vehicle = room.vehicles.get(vehId);
    if (!vehicle) {
      return { ok: false, reason: 'vehicle_not_found' };
    }
    if (vehicle.driverId && vehicle.driverId !== playerId) {
      return { ok: false, reason: 'vehicle_occupied' };
    }

    const ctfEvents: CtfEvent[] = [];
    const dropped = this.dropPlayerFlag(room, player, nowMs);
    if (dropped) ctfEvents.push(dropped);

    const updated: ServerVehicleState[] = [];
    for (const v of room.vehicles.values()) {
      if (v.id !== vehicle.id && v.driverId === playerId) {
        v.driverId = null;
        v.speed = 0;
        v.steerAngle = 0;
        updated.push({ ...v });
      }
    }

    vehicle.driverId = playerId;
    player.vehicleId = vehicle.id;
    player.crouching = false;
    player.sliding = false;
    player.sprinting = false;
    player.superSprinting = false;
    player.lean = 0;
    updated.push({ ...vehicle });

    return {
      ok: true,
      vehicles: updated,
      player: { ...player },
      ctfEvents,
      ctf: room.mode === 'ctf' ? cloneCtfSnapshot(room.ctf) : null,
    };
  }

  exitVehicle(roomId: string, playerId: string): { vehicles: ServerVehicleState[]; player: ServerPlayerState | null } {
    const room = this.rooms.get(sanitizeRoomId(roomId));
    if (!room) return { vehicles: [], player: null };
    const vehicles = this.releasePlayerVehicles(room, playerId);
    const p = room.players.get(playerId);
    return { vehicles, player: p ? { ...p } : null };
  }

  updateVehicleState(
    roomId: string,
    playerId: string,
    patch: Record<string, unknown>
  ): ServerVehicleState | null {
    const room = this.rooms.get(sanitizeRoomId(roomId));
    const player = room?.players.get(playerId);
    if (!room || !player || !player.alive) return null;

    const vehId = typeof patch.vehicleId === 'string' ? patch.vehicleId : player.vehicleId || '';
    const vehicle = room.vehicles.get(vehId);
    if (!vehicle || vehicle.driverId !== playerId) return null;

    const maxBound = room.mapId === 'rubezh' ? RUBEZH_HALF_SIZE : PLAYABLE_RADIUS;
    const rawX = clampCoord(patch.x, vehicle.x, -maxBound, maxBound);
    const rawZ = clampCoord(patch.z, vehicle.z, -maxBound, maxBound);
    const clamped = clampToMapBounds(rawX, rawZ, room.mapId);

    vehicle.x = Number(clamped.x.toFixed(3));
    vehicle.z = Number(clamped.z.toFixed(3));
    const maxVehSpeed = room.mapId === 'rubezh' ? 22 : 17;
    const rawVehYaw = typeof patch.yaw === 'number' && Number.isFinite(patch.yaw) ? patch.yaw : vehicle.yaw;
    vehicle.yaw = Number(Math.atan2(Math.sin(rawVehYaw), Math.cos(rawVehYaw)).toFixed(4));
    vehicle.speed = Number(clampCoord(patch.speed, vehicle.speed, -12, maxVehSpeed).toFixed(2));
    vehicle.steerAngle = Number(clampCoord(patch.steerAngle, vehicle.steerAngle, -0.8, 0.8).toFixed(3));

    player.x = vehicle.x;
    player.z = vehicle.z;
    player.yaw = vehicle.yaw;

    return { ...vehicle };
  }

  processVehicleRam(
    roomId: string,
    driverId: string,
    targetPlayerId: string,
    nowMs = Date.now()
  ): {
    accepted: boolean;
    events: DamageEvent[];
    releasedVehicles: ServerVehicleState[];
    ctfEvents: CtfEvent[];
    ctf: CtfRoomSnapshot | null;
  } {
    const room = this.rooms.get(sanitizeRoomId(roomId));
    const driver = room?.players.get(driverId);
    const victim = room?.players.get(targetPlayerId);
    if (!room || !driver || !driver.alive || !victim || !victim.alive || driverId === targetPlayerId) {
      return { accepted: false, events: [], releasedVehicles: [], ctfEvents: [], ctf: null };
    }
    if ((room.mode === 'ctf' || room.mode === 'domination') && driver.team === victim.team) {
      return { accepted: false, events: [], releasedVehicles: [], ctfEvents: [], ctf: null };
    }
    if (!driver.vehicleId) {
      return { accepted: false, events: [], releasedVehicles: [], ctfEvents: [], ctf: null };
    }
    const vehicle = room.vehicles.get(driver.vehicleId);
    if (!vehicle || vehicle.driverId !== driverId || Math.abs(vehicle.speed) < 3.5) {
      return { accepted: false, events: [], releasedVehicles: [], ctfEvents: [], ctf: null };
    }
    const lastRam = room.lastRamAt.get(`${driverId}:${targetPlayerId}`) ?? 0;
    if (nowMs - lastRam < 450) {
      return { accepted: false, events: [], releasedVehicles: [], ctfEvents: [], ctf: null };
    }
    const dist = Math.hypot(victim.x - vehicle.x, victim.z - vehicle.z);
    if (dist > 4.8) {
      return { accepted: false, events: [], releasedVehicles: [], ctfEvents: [], ctf: null };
    }

    room.lastRamAt.set(`${driverId}:${targetPlayerId}`, nowMs);
    const dmg = Math.max(18, Math.round(Math.abs(vehicle.speed) * 9.0));
    victim.hp = Math.max(0, victim.hp - dmg);

    let killed = false;
    let releasedVehicles: ServerVehicleState[] = [];
    const ctfEvents: CtfEvent[] = [];
    if (victim.hp <= 0) {
      killed = true;
      victim.alive = false;
      victim.respawnAt = nowMs + RESPAWN_DELAY_MS;
      victim.deaths += 1;
      driver.kills += 1;
      driver.score += 130;
      releasedVehicles = this.releasePlayerVehicles(room, victim.id);
      const dropped = this.dropPlayerFlag(room, victim, nowMs);
      if (dropped) ctfEvents.push(dropped);
    }

    return {
      accepted: true,
      releasedVehicles,
      ctfEvents,
      ctf: room.mode === 'ctf' ? cloneCtfSnapshot(room.ctf) : null,
      events: [
        {
          targetPlayerId: victim.id,
          attackerId: driver.id,
          damage: dmg,
          hp: victim.hp,
          maxHp: victim.maxHp,
          isHead: false,
          explosion: false,
          killed,
          killerName: driver.name,
          victimName: victim.name,
          killerKills: driver.kills,
          killerScore: driver.score,
          victimDeaths: victim.deaths,
          respawnAt: victim.respawnAt,
        },
      ],
    };
  }

  processShot(
    roomId: string,
    shooterId: string,
    input: ProcessShotInput,
    nowMs = Date.now()
  ): ProcessShotResult {
    const room = this.rooms.get(sanitizeRoomId(roomId));
    const shooter = room?.players.get(shooterId);
    const weaponId = normalizeWeaponId(input.weaponId);
    const maxXZ = room?.mapId === 'rubezh' ? 360 : 120;
    const fallbackPos = shooter ? { x: shooter.x, y: shooter.y + 1.4, z: shooter.z } : { x: 0, y: 1.4, z: 0 };
    const muzzle = sanitizeVec3(input.muzzle, fallbackPos, maxXZ);
    const end = sanitizeVec3(input.end, { x: muzzle.x, y: muzzle.y, z: muzzle.z - 20 }, maxXZ);
    let velocity: { x: number; y: number; z: number } | undefined;
    if (weaponId === 'launcher' && input.velocity && typeof input.velocity === 'object') {
      const vRaw = input.velocity as Record<string, unknown>;
      const vx = clampCoord(vRaw.x, 0, -55, 55);
      const vy = clampCoord(vRaw.y, 0, -55, 55);
      const vz = clampCoord(vRaw.z, -38, -55, 55);
      velocity = { x: vx, y: vy, z: vz };
    }

    if (!room || !shooter) {
      return { accepted: false, reason: 'player_not_in_room', weaponId, muzzle, end, velocity, events: [], releasedVehicles: [], ctfEvents: [], ctf: null };
    }
    if (!shooter.alive || shooter.vehicleId) {
      return { accepted: false, reason: 'shooter_unavailable', weaponId, muzzle, end, velocity, events: [], releasedVehicles: [], ctfEvents: [], ctf: null };
    }

    const spec = SERVER_WEAPONS[weaponId];
    const lastAt = room.lastShotAt.get(shooterId) ?? 0;
    if (nowMs - lastAt < spec.fireIntervalMs * 0.7) {
      return { accepted: false, reason: 'rate_limited', weaponId, muzzle, end, events: [], releasedVehicles: [], ctfEvents: [], ctf: null };
    }
    room.lastShotAt.set(shooterId, nowMs);
    shooter.weaponId = weaponId;

    // Derive exact shooter facing from payload yaw/pitch (or fallback from muzzle->end shot vector)
    const dxShot = end.x - muzzle.x;
    const dyShot = end.y - muzzle.y;
    const dzShot = end.z - muzzle.z;
    const horizShot = Math.hypot(dxShot, dzShot);
    const derivedYaw = horizShot > 0.05 ? Math.atan2(-dxShot, -dzShot) : shooter.yaw;
    const rawShotYaw = typeof input.yaw === 'number' && Number.isFinite(input.yaw) ? input.yaw : derivedYaw;
    const shotYaw = Number(Math.atan2(Math.sin(rawShotYaw), Math.cos(rawShotYaw)).toFixed(4));
    const derivedPitch = horizShot > 0.05 ? Math.atan2(dyShot, horizShot) : shooter.pitch;
    const shotPitch = Number(clampCoord(input.pitch, derivedPitch, -1.46, 1.46).toFixed(4));
    shooter.yaw = shotYaw;
    shooter.pitch = shotPitch;

    const events: DamageEvent[] = [];
    const releasedVehicles: ServerVehicleState[] = [];
    const ctfEvents: CtfEvent[] = [];
    const hits = Array.isArray(input.hits) ? input.hits.slice(0, spec.pellets) : [];

    for (const h of hits) {
      if (!h || typeof h.targetPlayerId !== 'string') continue;
      if (h.targetPlayerId === shooterId) continue;
      const victim = room.players.get(h.targetPlayerId);
      if (!victim || !victim.alive) continue;
      if ((room.mode === 'ctf' || room.mode === 'domination') && victim.team === shooter.team) continue;

      const dist = Math.hypot(victim.x - shooter.x, victim.z - shooter.z);
      if (dist > spec.range + 6) continue;

      const isHead = Boolean(h.isHead);
      const baseDmg = isHead && weaponId === 'sniper' ? spec.damage * 1.15 : spec.damage;
      const damage = Math.max(1, computeServerHitDamage(baseDmg, isHead, dist, spec.falloffStart, spec.falloffEnd));

      victim.hp = Math.max(0, victim.hp - damage);
      let killed = false;
      if (victim.hp <= 0) {
        killed = true;
        victim.alive = false;
        victim.respawnAt = nowMs + RESPAWN_DELAY_MS;
        victim.deaths += 1;
        shooter.kills += 1;
        shooter.score += isHead ? 175 : 100;
        releasedVehicles.push(...this.releasePlayerVehicles(room, victim.id));
        const dropped = this.dropPlayerFlag(room, victim, nowMs);
        if (dropped) ctfEvents.push(dropped);
      }

      events.push({
        targetPlayerId: victim.id,
        attackerId: shooter.id,
        damage,
        hp: victim.hp,
        maxHp: victim.maxHp,
        isHead,
        explosion: false,
        killed,
        killerName: shooter.name,
        victimName: victim.name,
        killerKills: shooter.kills,
        killerScore: shooter.score,
        victimDeaths: victim.deaths,
        respawnAt: victim.respawnAt,
      });
    }

    return {
      accepted: true,
      weaponId,
      muzzle,
      end,
      velocity,
      yaw: shotYaw,
      pitch: shotPitch,
      events,
      releasedVehicles,
      ctfEvents,
      ctf: ctfEvents.length > 0 && room.mode === 'ctf' ? cloneCtfSnapshot(room.ctf) : null,
    };
  }

  processExplosion(
    roomId: string,
    shooterId: string,
    origin: { x: number; y: number; z: number },
    nowMs = Date.now()
  ): {
    accepted: boolean;
    reason?: string;
    origin: { x: number; y: number; z: number };
    events: DamageEvent[];
    releasedVehicles: ServerVehicleState[];
    ctfEvents: CtfEvent[];
    ctf: CtfRoomSnapshot | null;
  } {
    const room = this.rooms.get(sanitizeRoomId(roomId));
    const shooter = room?.players.get(shooterId);
    const maxXZ = room?.mapId === 'rubezh' ? 360 : 120;
    const cleanOrigin = sanitizeVec3(origin, { x: 0, y: 0.5, z: 0 }, maxXZ);
    if (!room || !shooter) {
      return { accepted: false, reason: 'player_not_in_room', origin: cleanOrigin, events: [], releasedVehicles: [], ctfEvents: [], ctf: null };
    }

    const lastExp = room.lastExplosionAt.get(shooterId) ?? 0;
    if (nowMs - lastExp < 420) {
      return { accepted: false, reason: 'rate_limited', origin: cleanOrigin, events: [], releasedVehicles: [], ctfEvents: [], ctf: null };
    }
    room.lastExplosionAt.set(shooterId, nowMs);

    const blastRadius = SERVER_WEAPONS.launcher.splashRadius ?? 7.4;
    const maxDamage = SERVER_WEAPONS.launcher.damage;
    const events: DamageEvent[] = [];
    const releasedVehicles: ServerVehicleState[] = [];
    const ctfEvents: CtfEvent[] = [];
    const colliders = room.mapId === 'rubezh' ? RUBEZH_COLLIDERS : MAP_COLLIDERS;

    for (const victim of room.players.values()) {
      if (!victim.alive) continue;
      const isSelf = victim.id === shooter.id;
      if ((room.mode === 'ctf' || room.mode === 'domination') && !isSelf && victim.team === shooter.team) continue;

      const dist = Math.hypot(victim.x - cleanOrigin.x, victim.z - cleanOrigin.z);
      const rawDmg = computeServerExplosionDamage(dist, isSelf ? blastRadius * 0.65 : blastRadius, isSelf ? 32 : maxDamage);
      if (rawDmg <= 0) continue;
      if (isExplosionBlocked(cleanOrigin, { x: victim.x, y: victim.y, z: victim.z }, colliders)) continue;

      victim.hp = Math.max(0, victim.hp - rawDmg);
      let killed = false;
      if (victim.hp <= 0) {
        killed = true;
        victim.alive = false;
        victim.respawnAt = nowMs + RESPAWN_DELAY_MS;
        victim.deaths += 1;
        if (!isSelf) {
          shooter.kills += 1;
          shooter.score += 125;
        }
        releasedVehicles.push(...this.releasePlayerVehicles(room, victim.id));
        const dropped = this.dropPlayerFlag(room, victim, nowMs);
        if (dropped) ctfEvents.push(dropped);
      }

      events.push({
        targetPlayerId: victim.id,
        attackerId: shooter.id,
        damage: rawDmg,
        hp: victim.hp,
        maxHp: victim.maxHp,
        isHead: false,
        explosion: true,
        killed,
        killerName: shooter.name,
        victimName: victim.name,
        killerKills: shooter.kills,
        killerScore: shooter.score,
        victimDeaths: victim.deaths,
        respawnAt: victim.respawnAt,
      });
    }

    return {
      accepted: true,
      origin: cleanOrigin,
      events,
      releasedVehicles,
      ctfEvents,
      ctf: ctfEvents.length > 0 && room.mode === 'ctf' ? cloneCtfSnapshot(room.ctf) : null,
    };
  }

  tickRespawns(nowMs = Date.now()): Array<{ roomId: string; player: ServerPlayerState }> {
    const respawned: Array<{ roomId: string; player: ServerPlayerState }> = [];
    for (const room of this.rooms.values()) {
      for (const player of room.players.values()) {
        if (!player.alive && nowMs >= player.respawnAt) {
          const sp =
            room.mode === 'domination'
              ? pickDominationSpawn(room, player.team, this.spawnCounter++)
              : room.mode === 'ctf'
              ? pickTeamSpawn(room.players.values(), player.team, this.spawnCounter++)
              : pickFarthestSpawn(room.players.values(), this.spawnCounter++);
          player.x = sp.x;
          player.y = sp.y;
          player.z = sp.z;
          player.yaw = sp.yaw;
          player.pitch = 0;
          player.crouching = false;
          player.sliding = false;
          player.sprinting = false;
          player.superSprinting = false;
          player.lean = 0;
          player.vehicleId = null;
          player.hp = player.maxHp;
          player.alive = true;
          player.respawnAt = 0;
          respawned.push({ roomId: room.id, player: { ...player } });
        }
      }
    }
    return respawned;
  }

  tickCtf(nowMs = Date.now()): {
    states: Array<{ roomId: string; ctf: CtfRoomSnapshot }>;
    events: Array<{ roomId: string; event: CtfEvent }>;
  } {
    const states: Array<{ roomId: string; ctf: CtfRoomSnapshot }> = [];
    const events: Array<{ roomId: string; event: CtfEvent }> = [];
    for (const room of this.rooms.values()) {
      if (room.mode !== 'ctf') continue;
      const step = this.stepRoomCtf(room, nowMs);
      if (step.changed || step.events.length > 0) {
        states.push({ roomId: room.id, ctf: cloneCtfSnapshot(room.ctf) });
      }
      for (const ev of step.events) {
        events.push({ roomId: room.id, event: ev });
      }
    }
    return { states, events };
  }

  tickDomination(nowMs = Date.now()): {
    states: Array<{ roomId: string; domination: DominationHudState }>;
    events: Array<{ roomId: string; event: DominationEvent }>;
  } {
    const states: Array<{ roomId: string; domination: DominationHudState }> = [];
    const events: Array<{ roomId: string; event: DominationEvent }> = [];
    for (const room of this.rooms.values()) {
      if (room.mode !== 'domination') continue;
      const step = this.stepRoomDomination(room, nowMs);
      if (step.changed || step.events.length > 0) {
        states.push({ roomId: room.id, domination: cloneDominationSnapshot(room.domination) });
      }
      for (const ev of step.events) {
        events.push({ roomId: room.id, event: ev });
      }
    }
    return { states, events };
  }
}
