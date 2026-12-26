import type { AABB, ControlPointState, DominationEvent, LoadoutConfig, MapId, TeamId, Vec3, WaveConfig } from './types';
import { OPERATOR_CLASSES, PLAYABLE_RADIUS, TOTAL_WAVES } from './worldData.ts';
import { groundHeightAtRubezh, RUBEZH_HALF_SIZE } from './largeMapData.ts';

/**
 * Deterministic terrain elevation. Flat (0) inside the expanded base & perimeter
 * road loop (r <= 74m) so buildings, vehicles, tanks, and actors sit completely flush.
 * Smoothly rises into rolling pine-covered alpine hills beyond r = 74m.
 */
export function groundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const flatEdge = 74;
  if (dist <= flatEdge) return 0;

  const t = Math.min(1, (dist - flatEdge) / 68);
  const smooth = t * t * (3 - 2 * t);

  const ridge =
    Math.sin(x * 0.032 + 0.7) * Math.cos(z * 0.03 - 0.3) * 14.5 +
    Math.sin(x * 0.072 - z * 0.05) * 6.4 +
    Math.cos(x * 0.018 + z * 0.024) * 10.5;

  const baseBowl = Math.max(0, (dist - 76) * 0.32);
  const southRoadGap = z > 58 ? Math.exp(-Math.pow(x / 24, 2)) * 0.55 : 0;

  return Math.max(0, smooth * (baseBowl + ridge * 0.55 + 8.5) * (1 - southRoadGap));
}

export function groundHeightAtForMap(x: number, z: number, mapId: MapId): number {
  return mapId === 'rubezh' ? groundHeightAtRubezh(x, z) : groundHeightAt(x, z);
}

/**
 * Clamps an actor or vehicle inside either circular Zarya bounds or square Rubezh bounds.
 */
export function clampToMapBounds(x: number, z: number, mapId: MapId): { x: number; z: number; clamped: boolean } {
  if (mapId === 'rubezh') {
    const limit = RUBEZH_HALF_SIZE - 1.5;
    const cx = Math.max(-limit, Math.min(limit, x));
    const cz = Math.max(-limit, Math.min(limit, z));
    return { x: cx, z: cz, clamped: cx !== x || cz !== z };
  }
  const dist = Math.hypot(x, z);
  if (dist > PLAYABLE_RADIUS) {
    const s = PLAYABLE_RADIUS / dist;
    return { x: x * s, z: z * s, clamped: true };
  }
  return { x, z, clamped: false };
}

export interface DominationOccupant {
  team: TeamId;
  x: number;
  z: number;
  alive: boolean;
}

/**
 * Pure simulation step for Control Points ("Захват точек").
 * Progress runs from -100 (Bravo) through 0 (Neutral) to +100 (Alpha).
 * Holding more points drains enemy tickets proportionally.
 */
export function stepDominationPoints(
  points: ControlPointState[],
  tickets: { alpha: number; bravo: number },
  occupants: DominationOccupant[],
  dtSeconds: number
): { changed: boolean; events: DominationEvent[]; capturedPointIds: string[]; ticketDrain: number } {
  const dt = Math.max(0, Math.min(2, dtSeconds));
  const events: DominationEvent[] = [];
  const capturedPointIds: string[] = [];
  let changed = false;
  let alphaOwned = 0;
  let bravoOwned = 0;

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    let aCnt = 0;
    let bCnt = 0;
    for (let j = 0; j < occupants.length; j++) {
      const occ = occupants[j];
      if (!occ.alive) continue;
      if (Math.hypot(occ.x - pt.x, occ.z - pt.z) <= pt.radius) {
        if (occ.team === 'alpha') aCnt++;
        else bCnt++;
      }
    }

    if (pt.alphaCount !== aCnt || pt.bravoCount !== bCnt) {
      pt.alphaCount = aCnt;
      pt.bravoCount = bCnt;
      changed = true;
    }

    const contested = aCnt > 0 && bCnt > 0;
    if (pt.contested !== contested) {
      pt.contested = contested;
      changed = true;
    }

    if (!contested && (aCnt > 0 || bCnt > 0)) {
      const adv = aCnt - bCnt; // + for alpha, - for bravo
      const rate = (12 + Math.min(4, Math.abs(adv) - 1) * 5) * Math.sign(adv); // ~8.3s solo cap
      const nextProg = Math.max(-100, Math.min(100, pt.progress + rate * dt));
      if (Math.abs(nextProg - pt.progress) > 0.01) {
        const prevOwner = pt.owner;
        pt.progress = nextProg;
        pt.capturingTeam = adv > 0 ? 'alpha' : 'bravo';
        changed = true;

        // Neutralization check
        if (prevOwner === 'alpha' && pt.progress <= 0) {
          pt.owner = null;
          events.push({
            kind: 'neutralized',
            pointId: pt.id,
            pointLabel: pt.label,
            pointName: pt.name,
            team: null,
            tickets: { ...tickets },
            winnerTeam: null,
          });
        } else if (prevOwner === 'bravo' && pt.progress >= 0) {
          pt.owner = null;
          events.push({
            kind: 'neutralized',
            pointId: pt.id,
            pointLabel: pt.label,
            pointName: pt.name,
            team: null,
            tickets: { ...tickets },
            winnerTeam: null,
          });
        }

        // Capture completion check
        if (pt.progress >= 100 && pt.owner !== 'alpha') {
          pt.owner = 'alpha';
          capturedPointIds.push(pt.id);
          events.push({
            kind: 'captured',
            pointId: pt.id,
            pointLabel: pt.label,
            pointName: pt.name,
            team: 'alpha',
            tickets: { ...tickets },
            winnerTeam: null,
          });
        } else if (pt.progress <= -100 && pt.owner !== 'bravo') {
          pt.owner = 'bravo';
          capturedPointIds.push(pt.id);
          events.push({
            kind: 'captured',
            pointId: pt.id,
            pointLabel: pt.label,
            pointName: pt.name,
            team: 'bravo',
            tickets: { ...tickets },
            winnerTeam: null,
          });
        }
      }
    } else if (pt.capturingTeam !== null) {
      pt.capturingTeam = null;
      changed = true;
    }

    if (pt.owner === 'alpha') alphaOwned++;
    else if (pt.owner === 'bravo') bravoOwned++;
  }

  let ticketDrain = 0;
  if (alphaOwned > bravoOwned) {
    const drain = (alphaOwned - bravoOwned) * 1.15 * dt;
    tickets.bravo = Math.max(0, tickets.bravo - drain);
    ticketDrain = drain;
    changed = true;
  } else if (bravoOwned > alphaOwned) {
    const drain = (bravoOwned - alphaOwned) * 1.15 * dt;
    tickets.alpha = Math.max(0, tickets.alpha - drain);
    ticketDrain = drain;
    changed = true;
  }

  return { changed, events, capturedPointIds, ticketDrain };
}

export interface ClassComputedStats {
  maxHp: number;
  speedMult: number;
  reloadMult: number;
  headshotMult: number;
  splashMult: number;
  slideMult: number;
  staminaRegenMult: number;
}

export function computeClassStats(loadout: LoadoutConfig): ClassComputedStats {
  const cls = OPERATOR_CLASSES[loadout.classId];
  let maxHp = 100 + cls.hpBonus;
  let speedMult = cls.speedMult;
  let reloadMult = cls.reloadMult;
  let headshotMult = cls.headshotMult;
  let splashMult = cls.splashMult;
  let slideMult = cls.slideMult;
  const staminaRegenMult = cls.staminaRegenMult;

  if (loadout.perkId === 'heavy_armor') maxHp += 25;
  if (loadout.perkId === 'adrenaline') {
    speedMult *= 1.12;
    slideMult *= 1.12;
  }
  if (loadout.perkId === 'fast_reload') reloadMult *= 0.78;
  if (loadout.perkId === 'precision') headshotMult *= 1.22;

  return { maxHp, speedMult, reloadMult, headshotMult, splashMult, slideMult, staminaRegenMult };
}

export interface VehicleKinematicsState {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  steerAngle: number;
}

export interface VehicleDriveInput {
  throttle: number; // -1..1
  steer: number;    // -1..1 (+1 right, -1 left)
  handbrake: boolean;
}

/**
 * Pure deterministic civilian car kinematics helper.
 */
export function stepVehicleKinematics(
  state: VehicleKinematicsState,
  input: VehicleDriveInput,
  maxSpeed: number,
  accel: number,
  dt: number
): VehicleKinematicsState {
  const targetSteer = -input.steer * 0.58; // Positive yaw turns left (+counter-clockwise)
  const steerLerp = 1 - Math.exp(-9.5 * dt);
  const steerAngle = state.steerAngle + (targetSteer - state.steerAngle) * steerLerp;

  let speed = state.speed;
  if (Math.abs(input.throttle) > 0.01) {
    const push = input.throttle > 0 ? accel : accel * 0.72;
    speed += input.throttle * push * dt;
  } else {
    // Natural rolling friction
    const drag = input.handbrake ? 18 : 6.2;
    if (Math.abs(speed) <= drag * dt) speed = 0;
    else speed -= Math.sign(speed) * drag * dt;
  }
  if (input.handbrake) {
    const hbDrag = 14.5;
    if (Math.abs(speed) <= hbDrag * dt) speed = 0;
    else speed -= Math.sign(speed) * hbDrag * dt;
  }

  speed = Math.max(-maxSpeed * 0.42, Math.min(maxSpeed, speed));

  // Speed-sensitive turning radius (never pivots in place!)
  const speedFactor = Math.min(1, Math.abs(speed) / 4.2);
  const turnSign = speed >= -0.05 ? 1 : -1;
  const driftBoost = input.handbrake ? 1.32 : 1.0;
  const yaw = state.yaw + steerAngle * 2.55 * speedFactor * turnSign * driftBoost * dt;

  // Forward direction matches player/camera convention (-sin(yaw), -cos(yaw))
  const fwdX = -Math.sin(yaw);
  const fwdZ = -Math.cos(yaw);

  return {
    x: state.x + fwdX * speed * dt,
    z: state.z + fwdZ * speed * dt,
    yaw,
    speed,
    steerAngle,
  };
}

export interface CircleCollisionResult {
  x: number;
  z: number;
  collided: boolean;
}

/**
 * Resolves horizontal circle vs AABB collisions so the player, vehicles, and enemies
 * slide smoothly along walls and stay within the sector perimeter.
 */
export function resolveCircleCollisions(
  x: number,
  z: number,
  radius: number,
  feetY: number,
  colliders: AABB[],
  clampRadius: number = PLAYABLE_RADIUS
): CircleCollisionResult {
  let rx = x;
  let rz = z;
  let collided = false;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (feetY >= b.maxY - 0.08) continue;
      if (feetY + 1.6 <= b.minY) continue;

      const closestX = Math.max(b.minX, Math.min(rx, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(rz, b.maxZ));

      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        collided = true;
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          rx += (dx / dist) * overlap;
          rz += (dz / dist) * overlap;
        } else {
          const dLeft = Math.abs(rx - b.minX);
          const dRight = Math.abs(b.maxX - rx);
          const dTop = Math.abs(rz - b.minZ);
          const dBottom = Math.abs(b.maxZ - rz);
          const m = Math.min(dLeft, dRight, dTop, dBottom);
          if (m === dLeft) rx = b.minX - radius;
          else if (m === dRight) rx = b.maxX + radius;
          else if (m === dTop) rz = b.minZ - radius;
          else rz = b.maxZ + radius;
        }
      }
    }
  }

  const distFromCenter = Math.hypot(rx, rz);
  if (distFromCenter > clampRadius) {
    collided = true;
    const scale = clampRadius / distFromCenter;
    rx *= scale;
    rz *= scale;
  }

  return { x: rx, z: rz, collided };
}

export interface VehicleObstacle {
  id: string;
  x: number;
  z: number;
  yaw: number;
  halfW: number;
  halfL: number;
  height: number;
}

/**
 * Resolves horizontal circle vs oriented vehicle bounding boxes (OBB) so the player,
 * enemies, allies, and other vehicles cannot walk or drive straight through cars.
 * Matches engine yaw convention: local forward is -Z -> world (-sin(yaw), -cos(yaw)),
 * local right is +X -> world (cos(yaw), -sin(yaw)).
 */
export function resolveVehicleCollisions(
  x: number,
  z: number,
  radius: number,
  feetY: number,
  vehicles: VehicleObstacle[],
  ignoreId?: string
): CircleCollisionResult {
  let rx = x;
  let rz = z;
  let collided = false;

  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    if (ignoreId && v.id === ignoreId) continue;
    if (feetY >= v.height - 0.12) continue;

    const dx = rx - v.x;
    const dz = rz - v.z;
    const cos = Math.cos(v.yaw);
    const sin = Math.sin(v.yaw);

    // Transform world delta into vehicle local frame (X right, Z rear/+Z)
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;

    const closestX = Math.max(-v.halfW, Math.min(localX, v.halfW));
    const closestZ = Math.max(-v.halfL, Math.min(localZ, v.halfL));

    const offX = localX - closestX;
    const offZ = localZ - closestZ;
    const distSq = offX * offX + offZ * offZ;

    if (distSq < radius * radius) {
      collided = true;
      let newLX = localX;
      let newLZ = localZ;
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        newLX += (offX / dist) * push;
        newLZ += (offZ / dist) * push;
      } else {
        const dRight = v.halfW - localX;
        const dLeft = localX + v.halfW;
        const dRear = v.halfL - localZ;
        const dFront = localZ + v.halfL;
        const m = Math.min(dRight, dLeft, dRear, dFront);
        if (m === dLeft) newLX = -v.halfW - radius;
        else if (m === dRight) newLX = v.halfW + radius;
        else if (m === dFront) newLZ = -v.halfL - radius;
        else newLZ = v.halfL + radius;
      }

      // Transform pushed local position back to world coordinates
      rx = v.x + newLX * cos + newLZ * sin;
      rz = v.z - newLX * sin + newLZ * cos;
    }
  }

  return { x: rx, z: rz, collided };
}

/**
 * Allows stepping/jumping cleanly onto vehicle hoods or roofs without sinking inside.
 */
export function vehicleSupportHeightAt(
  x: number,
  z: number,
  radius: number,
  feetY: number,
  vehicles: VehicleObstacle[]
): number {
  let maxSupport = -Infinity;
  const stepTol = 0.25;
  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    if (v.height > feetY + stepTol) continue;
    const dx = x - v.x;
    const dz = z - v.z;
    const cos = Math.cos(v.yaw);
    const sin = Math.sin(v.yaw);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    if (Math.abs(localX) < v.halfW + radius * 0.35 && Math.abs(localZ) < v.halfL + radius * 0.35) {
      if (v.height > maxSupport) maxSupport = v.height;
    }
  }
  return maxSupport;
}

/**
 * Exact ray vs oriented vehicle bounding box intersection in world space.
 * Returns hit distance along `dir` or null.
 */
export function rayIntersectVehicleOBB(
  origin: Vec3,
  dir: Vec3,
  v: VehicleObstacle,
  maxDist: number
): number | null {
  const cos = Math.cos(v.yaw);
  const sin = Math.sin(v.yaw);
  const dx = origin.x - v.x;
  const dz = origin.z - v.z;

  const localOrigin: Vec3 = {
    x: dx * cos - dz * sin,
    y: origin.y,
    z: dx * sin + dz * cos,
  };
  const localDir: Vec3 = {
    x: dir.x * cos - dir.z * sin,
    y: dir.y,
    z: dir.x * sin + dir.z * cos,
  };
  const box: AABB = {
    id: v.id,
    minX: -v.halfW,
    maxX: v.halfW,
    minY: 0,
    maxY: v.height,
    minZ: -v.halfL,
    maxZ: v.halfL,
    blocksSight: true,
    kind: 'concrete',
  };
  return rayIntersectAABB(localOrigin, localDir, box, maxDist);
}

export function supportHeightAt(
  x: number,
  z: number,
  radius: number,
  feetY: number,
  colliders: AABB[],
  mapId: MapId = 'zarya'
): number {
  let maxSupport = groundHeightAtForMap(x, z, mapId);
  const stepTol = 0.25;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (b.maxY > feetY + stepTol) continue;
    if (
      x + radius * 0.45 > b.minX &&
      x - radius * 0.45 < b.maxX &&
      z + radius * 0.45 > b.minZ &&
      z - radius * 0.45 < b.maxZ
    ) {
      if (b.maxY > maxSupport) maxSupport = b.maxY;
    }
  }
  return maxSupport;
}

export function rayIntersectAABB(
  origin: Vec3,
  dir: Vec3,
  box: AABB,
  maxDist: number
): number | null {
  let tMin = 0;
  let tMax = maxDist;

  if (Math.abs(dir.x) < 1e-8) {
    if (origin.x < box.minX || origin.x > box.maxX) return null;
  } else {
    const inv = 1 / dir.x;
    let t1 = (box.minX - origin.x) * inv;
    let t2 = (box.maxX - origin.x) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dir.y) < 1e-8) {
    if (origin.y < box.minY || origin.y > box.maxY) return null;
  } else {
    const inv = 1 / dir.y;
    let t1 = (box.minY - origin.y) * inv;
    let t2 = (box.maxY - origin.y) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dir.z) < 1e-8) {
    if (origin.z < box.minZ || origin.z > box.maxZ) return null;
  } else {
    const inv = 1 / dir.z;
    let t1 = (box.minZ - origin.z) * inv;
    let t2 = (box.maxZ - origin.z) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  return tMin >= 0 && tMin <= maxDist ? tMin : null;
}

export function hasLineOfSight(a: Vec3, b: Vec3, colliders: AABB[]): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-4) return true;
  const dir: Vec3 = { x: dx / dist, y: dy / dist, z: dz / dist };

  for (let i = 0; i < colliders.length; i++) {
    const box = colliders[i];
    if (!box.blocksSight) continue;
    const hit = rayIntersectAABB(a, dir, box, dist - 0.1);
    if (hit !== null) return false;
  }
  return true;
}

export function computeHitDamage(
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

export function computeExplosionDamage(
  distance: number,
  blastRadius: number,
  maxDamage: number
): number {
  if (distance >= blastRadius) return 0;
  const t = 1 - distance / blastRadius;
  return Math.round(maxDamage * (0.25 + 0.75 * t));
}

/**
 * Returns true if solid map geometry blocks blast shrapnel between `origin` and `target`.
 * Checks both chest height and head height so tall walls/containers/barriers reliably shield players
 * while open sightlines (and airbursts above low barriers) still apply splash damage.
 */
export function isExplosionBlocked(origin: Vec3, target: Vec3, colliders: AABB[]): boolean {
  const testRay = (endY: number): boolean => {
    const startX = origin.x;
    const startY = Math.max(0.25, origin.y);
    const startZ = origin.z;
    const dx = target.x - startX;
    const dy = endY - startY;
    const dz = target.z - startZ;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.25) return false;
    const dir: Vec3 = { x: dx / dist, y: dy / dist, z: dz / dist };
    const start: Vec3 = { x: startX, y: startY, z: startZ };

    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (box.maxY - box.minY < 0.35) continue;
      const hit = rayIntersectAABB(start, dir, box, dist - 0.12);
      if (hit !== null) return true;
    }
    return false;
  };

  return testRay(target.y + 1.0) && testRay(target.y + 1.55);
}

export const SLIDE_DURATION = 0.62;
export const SLIDE_COOLDOWN = 0.45;
export const SLIDE_START_SPEED = 13.4;
export const SUPER_SPRINT_TAP_WINDOW_MS = 400;

export function detectShiftDoubleTap(
  lastTapMs: number,
  nowMs: number,
  windowMs: number = SUPER_SPRINT_TAP_WINDOW_MS
): boolean {
  if (lastTapMs <= 0 || nowMs < lastTapMs) return false;
  return nowMs - lastTapMs <= windowMs;
}

export function computePlayerMoveSpeed(opts: {
  crouching: boolean;
  ads: boolean;
  sprinting: boolean;
  superSprinting: boolean;
  speedMult: number;
}): number {
  const base = opts.crouching
    ? 4.1
    : opts.ads
    ? 4.5
    : opts.superSprinting
    ? 12.6
    : opts.sprinting
    ? 9.9
    : 6.8;
  return base * opts.speedMult;
}

export function canSprint(opts: {
  shiftHeld: boolean;
  superSprintLatch: boolean;
  forward: number;
  ads: boolean;
  crouching: boolean;
  stamina: number;
  fireStanceTimer: number;
}): boolean {
  return (
    (opts.shiftHeld || opts.superSprintLatch) &&
    opts.forward > 0 &&
    !opts.ads &&
    !opts.crouching &&
    opts.stamina > 6 &&
    opts.fireStanceTimer <= 0
  );
}

export function canStartSlide(
  sprinting: boolean,
  crouchPressed: boolean,
  onGround: boolean,
  isSliding: boolean,
  cooldownRemaining: number,
  stamina: number,
  moving: boolean
): boolean {
  return (
    sprinting &&
    crouchPressed &&
    onGround &&
    !isSliding &&
    cooldownRemaining <= 0 &&
    stamina >= 14 &&
    moving
  );
}

export function computeSlideSpeed(elapsedRatio: number): number {
  const t = Math.max(0, Math.min(1, elapsedRatio));
  return SLIDE_START_SPEED * (1 - 0.58 * t * t);
}

export function getWaveConfig(waveNumber: number): WaveConfig {
  const w = Math.max(1, Math.min(TOTAL_WAVES, waveNumber));
  if (w === 1) {
    return { wave: 1, assault: 3, marksman: 1, heavy: 0, hpMult: 1.0, speedMult: 1.0, aggressionMult: 1.0 };
  }
  if (w === 2) {
    return {
      wave: 2,
      assault: 2,
      marksman: 2,
      heavy: 1,
      boss: 'boss_juggernaut',
      hpMult: 1.15,
      speedMult: 1.08,
      aggressionMult: 1.12,
    };
  }
  return {
    wave: 3,
    assault: 3,
    marksman: 2,
    heavy: 1,
    boss: 'boss_valkyrie',
    hpMult: 1.25,
    speedMult: 1.15,
    aggressionMult: 1.22,
  };
}

export function isPositionClear(x: number, z: number, radius: number, colliders: AABB[]): boolean {
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (b.maxY < 0.2) continue;
    const cx = Math.max(b.minX, Math.min(x, b.maxX));
    const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
    if (Math.hypot(x - cx, z - cz) < radius) return false;
  }
  return Math.hypot(x, z) <= PLAYABLE_RADIUS;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}
