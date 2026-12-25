export type ServerWeaponId = 'rifle' | 'shotgun' | 'sniper' | 'smg' | 'launcher';
export type ServerClassId = 'assault' | 'sniper' | 'engineer' | 'scout';

export interface ServerPlayerState {
  id: string;
  name: string;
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
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnAt: number;
  kills: number;
  deaths: number;
  score: number;
}

export interface MultiplayerRoomSummary {
  id: string;
  name: string;
  playerCount: number;
  maxPlayers: number;
  isDefault: boolean;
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
  events: DamageEvent[];
}

interface InternalRoom {
  id: string;
  name: string;
  maxPlayers: number;
  isDefault: boolean;
  createdAt: number;
  players: Map<string, ServerPlayerState>;
  lastShotAt: Map<string, number>;
}

const PLAYABLE_RADIUS = 86;
export const RESPAWN_DELAY_MS = 2500;
export const DEFAULT_MAX_PLAYERS = 8;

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

function clampCoord(val: unknown, fallback: number, min = -PLAYABLE_RADIUS, max = PLAYABLE_RADIUS): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeVec3(
  raw: unknown,
  fallback: { x: number; y: number; z: number }
): { x: number; y: number; z: number } {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const rec = raw as Record<string, unknown>;
  return {
    x: clampCoord(rec.x, fallback.x, -120, 120),
    y: clampCoord(rec.y, fallback.y, -2, 40),
    z: clampCoord(rec.z, fallback.z, -120, 120),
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

export class MultiplayerRoomManager {
  private rooms = new Map<string, InternalRoom>();
  private spawnCounter = 0;

  constructor() {
    this.createOrEnsureRoom('arena-1', 'Сектор Заря · Основной сервер', true);
    this.createOrEnsureRoom('arena-2', 'Полигон · Свободный бой', true);
  }

  createOrEnsureRoom(rawId: string, rawName?: string, isDefault = false): InternalRoom {
    const id = sanitizeRoomId(rawId);
    const existing = this.rooms.get(id);
    if (existing) return existing;

    const room: InternalRoom = {
      id,
      name: sanitizeRoomName(rawName, id),
      maxPlayers: DEFAULT_MAX_PLAYERS,
      isDefault,
      createdAt: Date.now(),
      players: new Map(),
      lastShotAt: new Map(),
    };
    this.rooms.set(id, room);
    return room;
  }

  listRooms(): MultiplayerRoomSummary[] {
    const list: MultiplayerRoomSummary[] = [];
    for (const r of this.rooms.values()) {
      list.push({
        id: r.id,
        name: r.name,
        playerCount: r.players.size,
        maxPlayers: r.maxPlayers,
        isDefault: r.isDefault,
      });
    }
    list.sort((a, b) => {
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      if (b.playerCount !== a.playerCount) return b.playerCount - a.playerCount;
      return a.id.localeCompare(b.id);
    });
    return list;
  }

  getRoomSnapshot(roomId: string): { roomId: string; roomName: string; players: ServerPlayerState[] } | null {
    const room = this.rooms.get(sanitizeRoomId(roomId));
    if (!room) return null;
    return {
      roomId: room.id,
      roomName: room.name,
      players: Array.from(room.players.values()).map((p) => ({ ...p })),
    };
  }

  joinRoom(opts: {
    roomId: string;
    roomName?: string;
    playerId: string;
    playerName?: unknown;
    classId?: unknown;
    weaponId?: unknown;
  }):
    | { ok: true; roomId: string; roomName: string; player: ServerPlayerState; players: ServerPlayerState[] }
    | { ok: false; reason: string } {
    const roomId = sanitizeRoomId(opts.roomId);
    const room = this.createOrEnsureRoom(roomId, opts.roomName, false);
    const existing = room.players.get(opts.playerId);
    if (existing) {
      return {
        ok: true,
        roomId: room.id,
        roomName: room.name,
        player: { ...existing },
        players: Array.from(room.players.values()).map((p) => ({ ...p })),
      };
    }

    if (room.players.size >= room.maxPlayers) {
      return { ok: false, reason: 'Комната заполнена (макс. 8 игроков)' };
    }

    const classId = normalizeClassId(opts.classId);
    const weaponId = normalizeWeaponId(opts.weaponId);
    const maxHp = CLASS_MAX_HP[classId];
    const spawn = pickFarthestSpawn(room.players.values(), this.spawnCounter++);

    const player: ServerPlayerState = {
      id: opts.playerId,
      name: sanitizeCallsign(opts.playerName),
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
      player: { ...player },
      players: Array.from(room.players.values()).map((p) => ({ ...p })),
    };
  }

  leaveRoom(roomId: string, playerId: string): { removed: boolean; roomId: string } {
    const id = sanitizeRoomId(roomId);
    const room = this.rooms.get(id);
    if (!room) return { removed: false, roomId: id };

    const removed = room.players.delete(playerId);
    room.lastShotAt.delete(playerId);

    if (room.players.size === 0 && !room.isDefault) {
      this.rooms.delete(id);
    }
    return { removed, roomId: id };
  }

  updatePlayerState(
    roomId: string,
    playerId: string,
    patch: Record<string, unknown>
  ): ServerPlayerState | null {
    const room = this.rooms.get(sanitizeRoomId(roomId));
    if (!room) return null;
    const player = room.players.get(playerId);
    if (!player) return null;

    if (!player.alive) {
      return null;
    }

    let x = clampCoord(patch.x, player.x);
    let z = clampCoord(patch.z, player.z);
    const dist = Math.hypot(x, z);
    if (dist > PLAYABLE_RADIUS) {
      const s = PLAYABLE_RADIUS / dist;
      x *= s;
      z *= s;
    }
    player.x = Number(x.toFixed(3));
    player.y = Number(clampCoord(patch.y, player.y, -1, 14).toFixed(3));
    player.z = Number(z.toFixed(3));
    player.yaw = Number(clampCoord(patch.yaw, player.yaw, -100, 100).toFixed(4));
    player.pitch = Number(clampCoord(patch.pitch, player.pitch, -1.5, 1.5).toFixed(4));
    player.crouching = Boolean(patch.crouching);
    player.sliding = Boolean(patch.sliding);
    player.sprinting = Boolean(patch.sprinting);
    player.superSprinting = Boolean(patch.superSprinting);

    if (typeof patch.weaponId === 'string') {
      player.weaponId = normalizeWeaponId(patch.weaponId);
    }
    return { ...player };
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
    const fallbackPos = shooter ? { x: shooter.x, y: shooter.y + 1.4, z: shooter.z } : { x: 0, y: 1.4, z: 0 };
    const muzzle = sanitizeVec3(input.muzzle, fallbackPos);
    const end = sanitizeVec3(input.end, { x: muzzle.x, y: muzzle.y, z: muzzle.z - 20 });

    if (!room || !shooter) {
      return { accepted: false, reason: 'player_not_in_room', weaponId, muzzle, end, events: [] };
    }
    if (!shooter.alive) {
      return { accepted: false, reason: 'shooter_dead', weaponId, muzzle, end, events: [] };
    }

    const spec = SERVER_WEAPONS[weaponId];
    const lastAt = room.lastShotAt.get(shooterId) ?? 0;
    if (nowMs - lastAt < spec.fireIntervalMs * 0.7) {
      return { accepted: false, reason: 'rate_limited', weaponId, muzzle, end, events: [] };
    }
    room.lastShotAt.set(shooterId, nowMs);
    shooter.weaponId = weaponId;

    const events: DamageEvent[] = [];
    const hits = Array.isArray(input.hits) ? input.hits.slice(0, spec.pellets) : [];

    for (const h of hits) {
      if (!h || typeof h.targetPlayerId !== 'string') continue;
      if (h.targetPlayerId === shooterId) continue;
      const victim = room.players.get(h.targetPlayerId);
      if (!victim || !victim.alive) continue;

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

    return { accepted: true, weaponId, muzzle, end, events };
  }

  processExplosion(
    roomId: string,
    shooterId: string,
    origin: { x: number; y: number; z: number },
    nowMs = Date.now()
  ): { accepted: boolean; origin: { x: number; y: number; z: number }; events: DamageEvent[] } {
    const room = this.rooms.get(sanitizeRoomId(roomId));
    const shooter = room?.players.get(shooterId);
    const cleanOrigin = sanitizeVec3(origin, { x: 0, y: 0.5, z: 0 });
    if (!room || !shooter) {
      return { accepted: false, origin: cleanOrigin, events: [] };
    }

    const blastRadius = SERVER_WEAPONS.launcher.splashRadius ?? 7.4;
    const maxDamage = SERVER_WEAPONS.launcher.damage;
    const events: DamageEvent[] = [];

    for (const victim of room.players.values()) {
      if (!victim.alive) continue;
      const dist = Math.hypot(victim.x - cleanOrigin.x, victim.z - cleanOrigin.z);
      const isSelf = victim.id === shooter.id;
      const rawDmg = computeServerExplosionDamage(dist, isSelf ? blastRadius * 0.65 : blastRadius, isSelf ? 32 : maxDamage);
      if (rawDmg <= 0) continue;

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

    return { accepted: true, origin: cleanOrigin, events };
  }

  tickRespawns(nowMs = Date.now()): Array<{ roomId: string; player: ServerPlayerState }> {
    const respawned: Array<{ roomId: string; player: ServerPlayerState }> = [];
    for (const room of this.rooms.values()) {
      for (const player of room.players.values()) {
        if (!player.alive && nowMs >= player.respawnAt) {
          const sp = pickFarthestSpawn(room.players.values(), this.spawnCounter++);
          player.x = sp.x;
          player.y = sp.y;
          player.z = sp.z;
          player.yaw = sp.yaw;
          player.pitch = 0;
          player.crouching = false;
          player.sliding = false;
          player.sprinting = false;
          player.superSprinting = false;
          player.hp = player.maxHp;
          player.alive = true;
          player.respawnAt = 0;
          respawned.push({ roomId: room.id, player: { ...player } });
        }
      }
    }
    return respawned;
  }
}
