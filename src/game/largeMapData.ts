import type { AABB, ControlPointDef, SurfaceType, TeamId, VehicleDef } from './types';

/**
 * Exact 417 867 m² tactical battlefield: "Полигон «Рубеж»"
 * Square span: 646.426 m × 646.426 m ≈ 417 866.6 m² (half-extent = ±323.213 m).
 *
 * Pure data & deterministic math module with ZERO Three.js / DOM dependencies so both
 * the browser client and raw Node.js v26 server can import it directly.
 */
export const RUBEZH_HALF_SIZE = 323.213;
export const RUBEZH_SIZE = RUBEZH_HALF_SIZE * 2; // 646.426 m
export const RUBEZH_AREA_M2 = 417_867;
export const RUBEZH_TERRAIN_SPAN = 960; // visual terrain extends beyond playable bounds for horizon fog
export const RUBEZH_MAX_TICKETS = 500;

export interface RubezhLandmarkZone {
  id: string;
  x: number;
  z: number;
  radius: number;
  flatPad?: boolean;
  kind: 'base' | 'factory' | 'sawmill' | 'oil' | 'village' | 'quarry' | 'checkpoint';
}

export const RUBEZH_ZONES: RubezhLandmarkZone[] = [
  { id: 'alpha-base', x: 0, z: 220, radius: 64, flatPad: true, kind: 'base' },
  { id: 'bravo-base', x: 0, z: -220, radius: 64, flatPad: true, kind: 'base' },
  { id: 'factory-c', x: 0, z: 0, radius: 68, flatPad: true, kind: 'factory' },
  { id: 'sawmill-b', x: -185, z: 45, radius: 46, flatPad: true, kind: 'sawmill' },
  { id: 'oil-e', x: 190, z: -35, radius: 52, flatPad: true, kind: 'oil' },
  { id: 'village-se', x: 145, z: 145, radius: 42, flatPad: true, kind: 'village' },
  { id: 'quarry-nw', x: -180, z: -165, radius: 46, flatPad: true, kind: 'quarry' },
  { id: 'checkpoint-ne', x: 165, z: -175, radius: 34, flatPad: true, kind: 'checkpoint' },
  { id: 'checkpoint-sw', x: -165, z: 185, radius: 34, flatPad: true, kind: 'checkpoint' },
];

export const RUBEZH_CONTROL_POINTS: ControlPointDef[] = [
  { id: 'pt-a', label: 'A', name: 'Южная база · КПП', x: 0, z: 215, radius: 14, initialOwner: 'alpha' },
  { id: 'pt-b', label: 'B', name: 'Лесопилка', x: -185, z: 45, radius: 14, initialOwner: null },
  { id: 'pt-c', label: 'C', name: 'Центральный завод', x: 0, z: 0, radius: 16, initialOwner: null },
  { id: 'pt-d', label: 'D', name: 'Северная РЛС', x: 0, z: -215, radius: 14, initialOwner: 'bravo' },
  { id: 'pt-e', label: 'E', name: 'Нефтебаза', x: 190, z: -35, radius: 14, initialOwner: null },
];

export const RUBEZH_TEAM_SPAWNS: Record<TeamId, Array<{ x: number; z: number; yaw: number }>> = {
  alpha: [
    { x: -14, z: 256, yaw: 0 },
    { x: 14, z: 256, yaw: 0 },
    { x: -30, z: 244, yaw: -0.25 },
    { x: 30, z: 244, yaw: 0.25 },
    { x: 0, z: 264, yaw: 0 },
  ],
  bravo: [
    { x: -14, z: -256, yaw: Math.PI },
    { x: 14, z: -256, yaw: Math.PI },
    { x: -30, z: -244, yaw: Math.PI + 0.25 },
    { x: 30, z: -244, yaw: Math.PI - 0.25 },
    { x: 0, z: -264, yaw: Math.PI },
  ],
};

export interface RoadSegmentDef {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  surface: 'asphalt' | 'gravel';
}

export const RUBEZH_ROADS: RoadSegmentDef[] = [
  // Main North-South asphalt highway: Alpha Base -> Factory -> Bravo Base
  { id: 'hwy-ns', x1: 0, z1: 278, x2: 0, z2: -278, width: 11.5, surface: 'asphalt' },
  // East-West industrial road: Sawmill -> Factory -> Oil Depot (butt cleanly into hwy-ns)
  { id: 'hwy-ew', x1: -228, z1: 45, x2: -6.2, z2: 18, width: 8.6, surface: 'asphalt' },
  { id: 'hwy-ew2', x1: 6.2, z1: -12, x2: 228, z2: -35, width: 8.6, surface: 'asphalt' },
  // Outer gravel patrol loop connecting all tactical zones
  { id: 'loop-sw', x1: -12, z1: 220, x2: -170, z2: 185, width: 7.2, surface: 'gravel' },
  { id: 'loop-w', x1: -170, z1: 185, x2: -185, z2: 45, width: 7.2, surface: 'gravel' },
  { id: 'loop-nw', x1: -185, z1: 45, x2: -180, z2: -165, width: 7.2, surface: 'gravel' },
  { id: 'loop-n-w', x1: -180, z1: -165, x2: -12, z2: -220, width: 7.2, surface: 'gravel' },
  { id: 'loop-n-e', x1: 12, z1: -220, x2: 165, z2: -175, width: 7.2, surface: 'gravel' },
  { id: 'loop-ne', x1: 165, z1: -175, x2: 190, z2: -35, width: 7.2, surface: 'gravel' },
  { id: 'loop-e', x1: 190, z1: -35, x2: 145, z2: 145, width: 7.2, surface: 'gravel' },
  { id: 'loop-se', x1: 145, z1: 145, x2: 12, z2: 220, width: 7.2, surface: 'gravel' },
];

/** Distance from point (px, pz) to segment (x1,z1)-(x2,z2) */
function distToSegment(px: number, pz: number, x1: number, z1: number, x2: number, z2: number): number {
  const vx = x2 - x1;
  const vz = z2 - z1;
  const wx = px - x1;
  const wz = pz - z1;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return Math.hypot(wx, wz);
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
  const cx = x1 + vx * t;
  const cz = z1 + vz * t;
  return Math.hypot(px - cx, pz - cz);
}

/**
 * Deterministic rolling terrain height for «Полигон «Рубеж»» (417 867 m²).
 * Completely flat (0) on every tactical landmark pad, base, capture point, and road
 * corridor so buildings, vehicles, flags, and soldiers sit flush with zero floating/sinking.
 */
export function groundHeightAtRubezh(x: number, z: number): number {
  // Base organic hills and ridges
  const baseNoise =
    Math.sin(x * 0.011 + 0.4) * Math.cos(z * 0.01 - 0.5) * 9.5 +
    Math.sin(x * 0.023 - z * 0.019 + 1.2) * 4.2 +
    Math.cos(x * 0.007 + z * 0.008) * 6.0;

  let h = Math.max(0, baseNoise + 3.2);

  // Outer perimeter natural mountain bowl outside ±292 m
  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  if (edgeDist > 292) {
    const et = Math.min(1, (edgeDist - 292) / 145);
    const smoothE = et * et * (3 - 2 * et);
    const ridgeNoise =
      Math.sin(x * 0.025 + z * 0.018) * 14 +
      Math.cos(x * 0.015 - z * 0.028) * 11;
    h += smoothE * (38 + Math.max(0, ridgeNoise));
  }

  // Compute flattening mask near tactical zones
  let flatFactor = 1.0;
  for (let i = 0; i < RUBEZH_ZONES.length; i++) {
    const zn = RUBEZH_ZONES[i];
    if (!zn.flatPad) continue;
    const d = Math.hypot(x - zn.x, z - zn.z);
    const inner = zn.radius * 0.85;
    const outer = zn.radius + 26;
    if (d <= inner) return 0;
    if (d < outer) {
      const t = (d - inner) / (outer - inner);
      const sm = t * t * (3 - 2 * t);
      if (sm < flatFactor) flatFactor = sm;
    }
  }

  // Flatten road corridors
  for (let i = 0; i < RUBEZH_ROADS.length; i++) {
    const rd = RUBEZH_ROADS[i];
    const d = distToSegment(x, z, rd.x1, rd.z1, rd.x2, rd.z2);
    const inner = rd.width * 0.65;
    const outer = rd.width * 0.65 + 14;
    if (d <= inner) return 0;
    if (d < outer) {
      const t = (d - inner) / (outer - inner);
      const sm = t * t * (3 - 2 * t);
      if (sm < flatFactor) flatFactor = sm;
    }
  }

  return h * flatFactor;
}

/**
 * Classifies surface material at (x, z) for realistic surface-aware footsteps and tire dust.
 */
export function getRubezhSurfaceAt(x: number, z: number): SurfaceType {
  for (let i = 0; i < RUBEZH_ROADS.length; i++) {
    const rd = RUBEZH_ROADS[i];
    const d = distToSegment(x, z, rd.x1, rd.z1, rd.x2, rd.z2);
    if (d <= rd.width * 0.56) {
      return rd.surface;
    }
  }
  // Factory & bases have concrete/asphalt aprons
  if (Math.hypot(x, z) < 44) return 'asphalt';
  if (Math.hypot(x, z - 220) < 34 || Math.hypot(x, z + 220) < 34) return 'asphalt';
  if (Math.hypot(x - 190, z + 35) < 34) return 'gravel';
  if (Math.hypot(x + 185, z - 45) < 32) return 'wood';
  if (Math.hypot(x + 180, z + 165) < 40) return 'gravel';
  if (Math.hypot(x - 145, z - 145) < 32) return 'dirt';
  return 'grass';
}

function rbox(
  id: string,
  cx: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  kind: AABB['kind'],
  opts?: { minY?: number; blocksSight?: boolean; isLowCover?: boolean }
): AABB {
  const minY = opts?.minY ?? 0;
  return {
    id,
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minY,
    maxY: minY + h,
    minZ: cz - d / 2,
    maxZ: cz + d / 2,
    blocksSight: opts?.blocksSight ?? true,
    isLowCover: opts?.isLowCover ?? h <= 1.45,
    kind,
  };
}

/**
 * Handcrafted tactical colliders for every zone of «Полигон «Рубеж»».
 * Every road centerline and capture point circle stays clear for driving & combat!
 */
export const RUBEZH_COLLIDERS: AABB[] = [
  // === POINT A: Южная база Альфа (0, 215) ===
  rbox('a-barracks-w', -30, 224, 14, 4.4, 8.2, 'bunker'),
  rbox('a-barracks-e', 30, 224, 14, 4.4, 8.2, 'bunker'),
  rbox('a-motorpool', -28, 198, 12, 4.8, 9.5, 'concrete'),
  rbox('a-tower-w', -18, 240, 3.8, 9.5, 3.8, 'tower'),
  rbox('a-tower-e', 18, 240, 3.8, 9.5, 3.8, 'tower'),
  rbox('a-sand-n1', -9, 196, 5.2, 1.15, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),
  rbox('a-sand-n2', 9, 196, 5.2, 1.15, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),
  rbox('a-cont-e', 24, 198, 6.2, 2.7, 2.6, 'container'),
  rbox('a-crate-1', -12, 208, 1.8, 1.3, 1.8, 'crate', { blocksSight: false, isLowCover: true }),
  rbox('a-crate-2', 14, 210, 1.8, 1.3, 1.8, 'crate', { blocksSight: false, isLowCover: true }),

  // === POINT D: Северная база Браво / РЛС (0, -215) ===
  rbox('d-radar-base', 0, -238, 11.5, 7.6, 9.5, 'tower'),
  rbox('d-bunker-w', -32, -220, 13, 4.4, 8.0, 'bunker'),
  rbox('d-bunker-e', 32, -220, 13, 4.4, 8.0, 'bunker'),
  rbox('d-depot-e', 28, -196, 12, 4.6, 8.5, 'concrete'),
  rbox('d-cont-w', -24, -196, 6.2, 2.7, 2.6, 'container'),
  rbox('d-sand-s1', -10, -194, 5.2, 1.15, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),
  rbox('d-sand-s2', 10, -194, 5.2, 1.15, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),
  rbox('d-tower-w', -18, -242, 3.8, 9.2, 3.8, 'tower'),
  rbox('d-tower-e', 18, -242, 3.8, 9.2, 3.8, 'tower'),

  // === POINT C: Центральный завод «Индустрия» (0, 0) ===
  // West main factory hall (flanking the central road corridor cleanly!)
  rbox('c-hall-w', -28, -8, 18, 9.2, 26, 'bunker'),
  rbox('c-hall-e', 29, 8, 17, 8.6, 24, 'bunker'),
  // Tall smokestack silos behind the halls
  rbox('c-silo-1', -41, -18, 7.0, 13.0, 7.0, 'tank'),
  rbox('c-silo-2', -41, -8, 7.0, 13.0, 7.0, 'tank'),
  rbox('c-silo-3', 42, 18, 6.8, 12.0, 6.8, 'tank'),
  // Yard containers & tactical low cover around point C
  rbox('c-cont-nw', -18, -32, 6.4, 2.7, 2.6, 'container'),
  rbox('c-cont-ne', 18, -26, 6.4, 2.7, 2.6, 'container'),
  rbox('c-cont-sw', -16, 28, 6.4, 2.7, 2.6, 'container'),
  rbox('c-cont-se', 17, 30, 6.4, 2.7, 2.6, 'container'),
  rbox('c-sand-nw', -11, -13, 4.6, 1.15, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),
  rbox('c-sand-ne', 11, -13, 4.6, 1.15, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),
  rbox('c-sand-sw', -11, 14, 4.6, 1.15, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),
  rbox('c-sand-se', 11, 14, 4.6, 1.15, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),
  rbox('c-jersey-w', -14, 0, 1.0, 1.15, 5.2, 'concrete', { blocksSight: false, isLowCover: true }),
  rbox('c-jersey-e', 14, 0, 1.0, 1.15, 5.2, 'concrete', { blocksSight: false, isLowCover: true }),

  // === POINT B: Лесопилка (-185, 45) ===
  rbox('b-mill-shed', -212, 32, 16, 5.6, 12, 'bunker'),
  rbox('b-storage', -208, 66, 12, 4.2, 8.5, 'concrete'),
  rbox('b-logs-1', -172, 24, 9.2, 2.1, 3.0, 'crate'),
  rbox('b-logs-2', -166, 66, 8.5, 2.2, 3.2, 'crate'),
  rbox('b-logs-3', -196, 16, 8.0, 2.0, 2.8, 'crate'),
  rbox('b-cont-1', -164, 48, 2.6, 2.7, 6.2, 'container'),
  rbox('b-sand-1', -174, 40, 4.0, 1.15, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),
  rbox('b-sand-2', -194, 54, 4.0, 1.15, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),

  // === POINT E: Нефтебаза (190, -35) ===
  rbox('e-tank-1', 214, -56, 10.5, 6.8, 10.5, 'tank'),
  rbox('e-tank-2', 214, -36, 10.5, 6.8, 10.5, 'tank'),
  rbox('e-tank-3', 214, -14, 10.5, 6.8, 10.5, 'tank'),
  rbox('e-pump-house', 168, -56, 11, 4.4, 7.2, 'concrete'),
  rbox('e-warehouse', 176, -8, 13, 5.0, 8.6, 'bunker'),
  rbox('e-cont-1', 166, -24, 6.2, 2.7, 2.6, 'container'),
  rbox('e-sand-1', 180, -44, 4.6, 1.15, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),
  rbox('e-sand-2', 198, -22, 4.6, 1.15, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),

  // === VILLAGE (SE: 145, 145) ===
  rbox('v-house-1', 124, 130, 9.5, 4.2, 7.4, 'concrete'),
  rbox('v-house-2', 168, 128, 10.2, 4.5, 8.0, 'concrete'),
  rbox('v-house-3', 162, 166, 9.2, 4.2, 7.2, 'concrete'),
  rbox('v-barn', 126, 164, 11.5, 4.8, 8.2, 'bunker'),
  rbox('v-wall-1', 142, 134, 6.5, 1.3, 0.9, 'concrete', { blocksSight: false, isLowCover: true }),
  rbox('v-wall-2', 146, 158, 6.5, 1.3, 0.9, 'concrete', { blocksSight: false, isLowCover: true }),

  // === WESTERN QUARRY (NW: -180, -165) ===
  rbox('q-office', -208, -172, 10.5, 4.2, 7.8, 'bunker'),
  rbox('q-cont-1', -164, -184, 6.2, 2.7, 2.6, 'container'),
  rbox('q-rock-1', -206, -144, 11.0, 6.4, 9.0, 'rock'),
  rbox('q-rock-2', -154, -146, 9.5, 5.2, 8.0, 'rock'),
  rbox('q-rock-3', -182, -198, 12.0, 6.8, 8.5, 'rock'),
  rbox('q-tower', -192, -180, 3.8, 8.4, 3.8, 'tower'),

  // === NE & SW CHECKPOINTS ===
  rbox('cp-ne-booth', 180, -186, 6.0, 3.4, 5.2, 'bunker'),
  rbox('cp-ne-cont', 150, -190, 6.2, 2.7, 2.6, 'container'),
  rbox('cp-ne-sand', 162, -162, 5.0, 1.15, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),
  rbox('cp-sw-booth', -180, 198, 6.2, 3.5, 5.4, 'bunker'),
  rbox('cp-sw-cont', -148, 198, 6.2, 2.7, 2.6, 'container'),
  rbox('cp-sw-sand', -160, 172, 5.0, 1.15, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),

  // === HIGHWAY OUTPOSTS (between bases and factory) ===
  rbox('mid-s-bunker-w', -22, 112, 8.5, 3.8, 6.0, 'bunker'),
  rbox('mid-s-cont-e', 20, 118, 6.2, 2.7, 2.6, 'container'),
  rbox('mid-n-bunker-e', 22, -112, 8.5, 3.8, 6.0, 'bunker'),
  rbox('mid-n-cont-w', -20, -118, 6.2, 2.7, 2.6, 'container'),
  rbox('mid-w-shed', -98, 22, 8.0, 3.6, 5.6, 'concrete'),
  rbox('mid-e-shed', 102, -24, 8.0, 3.6, 5.6, 'concrete'),
];

/**
 * 12 drivable vehicles across Alpha base, Bravo base, central factory, sawmill, oil depot,
 * village, and outer checkpoints. All verified clear of colliders and road curbs!
 */
export const RUBEZH_VEHICLE_DEFS: VehicleDef[] = [
  // Alpha base motor pool
  { id: 'rz-alpha-jeep', kind: 'jeep', name: 'Броневик «Тигр-А»', x: -12, z: 234, yaw: 0, color: 0x3b5878, maxSpeed: 17.5, accel: 10.5, halfW: 1.15, halfL: 2.38 },
  { id: 'rz-alpha-truck', kind: 'truck', name: 'Грузовик «Урал-М»', x: 14, z: 238, yaw: 0, color: 0x3e5245, maxSpeed: 13.5, accel: 6.4, halfW: 1.32, halfL: 3.45 },
  { id: 'rz-alpha-pickup', kind: 'pickup', name: 'Пикап «Степь»', x: -24, z: 210, yaw: -0.25, color: 0x4c6278, maxSpeed: 18.2, accel: 11.0, halfW: 1.06, halfL: 2.48 },
  // Bravo base motor pool
  { id: 'rz-bravo-jeep', kind: 'jeep', name: 'Броневик «Тигр-Б»', x: 12, z: -230, yaw: Math.PI, color: 0x6e3131, maxSpeed: 17.5, accel: 10.5, halfW: 1.15, halfL: 2.38 },
  { id: 'rz-bravo-truck', kind: 'truck', name: 'Грузовик «КамАЗ-В»', x: -14, z: -230, yaw: Math.PI, color: 0x4a4339, maxSpeed: 13.5, accel: 6.4, halfW: 1.32, halfL: 3.45 },
  { id: 'rz-bravo-pickup', kind: 'pickup', name: 'Пикап «Беркут»', x: 24, z: -206, yaw: Math.PI - 0.3, color: 0x7c3e32, maxSpeed: 18.2, accel: 11.0, halfW: 1.06, halfL: 2.48 },
  // Mid-map vehicles near objectives & landmarks
  { id: 'rz-fac-suv', kind: 'suv', name: 'Кроссовер «Атлас»', x: -8, z: 46, yaw: 0.15, color: 0x5d7080, maxSpeed: 15.8, accel: 9.2, halfW: 1.05, halfL: 2.25 },
  { id: 'rz-fac-hatch', kind: 'hatchback', name: 'Хэтчбек «Лада-С»', x: 10, z: -48, yaw: Math.PI - 0.12, color: 0x9b3634, maxSpeed: 17.2, accel: 10.6, halfW: 0.96, halfL: 1.98 },
  { id: 'rz-saw-pickup', kind: 'pickup', name: 'Пикап «Лесник»', x: -182, z: 68, yaw: 0.4, color: 0x5c5b3e, maxSpeed: 18.0, accel: 10.8, halfW: 1.06, halfL: 2.48 },
  { id: 'rz-oil-truck', kind: 'truck', name: 'Топливовоз «Урал»', x: 188, z: -60, yaw: Math.PI * 0.5, color: 0x7a5c34, maxSpeed: 13.2, accel: 6.2, halfW: 1.32, halfL: 3.45 },
  { id: 'rz-vil-suv', kind: 'suv', name: 'Внедорожник «Нива-Х»', x: 144, z: 144, yaw: -0.6, color: 0x456b5e, maxSpeed: 16.0, accel: 9.4, halfW: 1.05, halfL: 2.25 },
  { id: 'rz-qry-jeep', kind: 'jeep', name: 'Броневик «Рейд»', x: -176, z: -158, yaw: 2.2, color: 0x51575e, maxSpeed: 17.5, accel: 10.5, halfW: 1.15, halfL: 2.38 },
];

export interface ScatterInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  variant: number; // 0 = pine / green bush, 1 = birch / autumn bush, etc.
}

export interface RubezhEnvironmentScatter {
  trees: ScatterInstance[];
  bushes: ScatterInstance[];
  grass: ScatterInstance[];
  rocks: ScatterInstance[];
  smokeSources: Array<{ x: number; y: number; z: number; scale: number; kind: 'chimney' | 'fire' }>;
  lampPosts: Array<{ x: number; z: number; rotY: number }>;
}

/** Deterministic fast PRNG (Mulberry32) */
function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isBlockedForFoliage(x: number, z: number, margin: number): boolean {
  // Keep capture points clear
  for (let i = 0; i < RUBEZH_CONTROL_POINTS.length; i++) {
    const cp = RUBEZH_CONTROL_POINTS[i];
    if (Math.hypot(x - cp.x, z - cp.z) < cp.radius + margin + 2) return true;
  }
  // Keep roads clear
  for (let i = 0; i < RUBEZH_ROADS.length; i++) {
    const rd = RUBEZH_ROADS[i];
    if (distToSegment(x, z, rd.x1, rd.z1, rd.x2, rd.z2) < rd.width * 0.58 + margin) return true;
  }
  // Keep vehicles clear
  for (let i = 0; i < RUBEZH_VEHICLE_DEFS.length; i++) {
    const v = RUBEZH_VEHICLE_DEFS[i];
    if (Math.hypot(x - v.x, z - v.z) < 5.5 + margin) return true;
  }
  // Keep colliders clear
  for (let i = 0; i < RUBEZH_COLLIDERS.length; i++) {
    const b = RUBEZH_COLLIDERS[i];
    if (x > b.minX - margin && x < b.maxX + margin && z > b.minZ - margin && z < b.maxZ + margin) {
      return true;
    }
  }
  return false;
}

let cachedScatter: RubezhEnvironmentScatter | null = null;

export function getRubezhScatter(): RubezhEnvironmentScatter {
  if (cachedScatter) return cachedScatter;

  const rng = makeRng(417867);
  const trees: ScatterInstance[] = [];
  const bushes: ScatterInstance[] = [];
  const grass: ScatterInstance[] = [];
  const rocks: ScatterInstance[] = [];

  // 1) Mixed pine + birch forest groves (340 trees) — heavier around Sawmill & hills
  let attempts = 0;
  while (trees.length < 340 && attempts < 3200) {
    attempts++;
    const x = (rng() * 2 - 1) * 355;
    const z = (rng() * 2 - 1) * 355;
    // Keep core flat factory/bases cleaner so sightlines read cleanly
    const inFactoryCore = Math.hypot(x, z) < 52;
    const inBase = Math.hypot(x, z - 220) < 42 || Math.hypot(x, z + 220) < 42;
    if (inFactoryCore || inBase) continue;
    if (isBlockedForFoliage(x, z, 3.8)) continue;

    // Bias tree density higher near forest bands & Sawmill
    const dSaw = Math.hypot(x + 185, z - 45);
    const forestWave = Math.sin(x * 0.017) * Math.cos(z * 0.015);
    if (dSaw > 95 && forestWave < -0.25 && rng() < 0.72) continue;

    const y = groundHeightAtRubezh(x, z);
    const isBirch = rng() < 0.3;
    trees.push({
      x,
      y,
      z,
      scale: 0.85 + rng() * 0.65,
      rotY: rng() * Math.PI * 2,
      variant: isBirch ? 1 : 0,
    });
  }

  // 2) Multi-tier bushes & undergrowth (240 bushes)
  attempts = 0;
  while (bushes.length < 240 && attempts < 2200) {
    attempts++;
    const x = (rng() * 2 - 1) * 320;
    const z = (rng() * 2 - 1) * 320;
    if (isBlockedForFoliage(x, z, 2.2)) continue;
    const y = groundHeightAtRubezh(x, z);
    bushes.push({
      x,
      y,
      z,
      scale: 0.8 + rng() * 0.8,
      rotY: rng() * Math.PI * 2,
      variant: rng() < 0.35 ? 1 : 0,
    });
  }

  // 3) Meadow grass tuft clusters (420 instances)
  attempts = 0;
  while (grass.length < 420 && attempts < 2600) {
    attempts++;
    const x = (rng() * 2 - 1) * 305;
    const z = (rng() * 2 - 1) * 305;
    if (isBlockedForFoliage(x, z, 0.6)) continue;
    const surf = getRubezhSurfaceAt(x, z);
    if (surf === 'asphalt') continue;
    const y = groundHeightAtRubezh(x, z);
    grass.push({
      x,
      y,
      z,
      scale: 0.82 + rng() * 0.88,
      rotY: rng() * Math.PI * 2,
      variant: rng() < 0.3 ? 1 : 0,
    });
  }

  // 4) Boulders & quarry outcrops (110 instances)
  attempts = 0;
  while (rocks.length < 110 && attempts < 1100) {
    attempts++;
    const nearQuarry = rocks.length < 36;
    const x = nearQuarry ? -180 + (rng() * 2 - 1) * 65 : (rng() * 2 - 1) * 340;
    const z = nearQuarry ? -165 + (rng() * 2 - 1) * 65 : (rng() * 2 - 1) * 340;
    if (isBlockedForFoliage(x, z, 3.2)) continue;
    const y = groundHeightAtRubezh(x, z);
    rocks.push({
      x,
      y,
      z,
      scale: 0.72 + rng() * 1.45,
      rotY: rng() * Math.PI * 2,
      variant: rng() < 0.5 ? 0 : 1,
    });
  }

  const smokeSources: RubezhEnvironmentScatter['smokeSources'] = [
    // Factory twin tall smokestacks
    { x: -41, y: 20.5, z: -18, scale: 1.8, kind: 'chimney' },
    { x: -41, y: 20.5, z: -8, scale: 1.8, kind: 'chimney' },
    { x: 42, y: 18.8, z: 18, scale: 1.5, kind: 'chimney' },
    // Burning barrels / battlefield haze plumes
    { x: 202, y: 1.6, z: -26, scale: 0.95, kind: 'fire' },
    { x: -165, y: 1.4, z: 54, scale: 0.85, kind: 'fire' },
    { x: 138, y: 1.4, z: 138, scale: 0.78, kind: 'fire' },
    { x: -172, y: 1.4, z: -158, scale: 0.85, kind: 'fire' },
  ];

  const lampPosts: RubezhEnvironmentScatter['lampPosts'] = [
    // Along central highway checkpoints
    { x: -8.5, z: 245, rotY: Math.PI / 2 },
    { x: 8.5, z: 245, rotY: -Math.PI / 2 },
    { x: -8.5, z: 190, rotY: Math.PI / 2 },
    { x: 8.5, z: 190, rotY: -Math.PI / 2 },
    { x: -8.5, z: 120, rotY: Math.PI / 2 },
    { x: 8.5, z: 60, rotY: -Math.PI / 2 },
    { x: -8.5, z: -60, rotY: Math.PI / 2 },
    { x: 8.5, z: -120, rotY: -Math.PI / 2 },
    { x: -8.5, z: -190, rotY: Math.PI / 2 },
    { x: 8.5, z: -190, rotY: -Math.PI / 2 },
    { x: -8.5, z: -245, rotY: Math.PI / 2 },
    { x: 8.5, z: -245, rotY: -Math.PI / 2 },
  ];

  cachedScatter = { trees, bushes, grass, rocks, smokeSources, lampPosts };
  return cachedScatter;
}

export interface RubezhPickupDef {
  id: string;
  x: number;
  z: number;
  kind: 'ammo' | 'medkit';
}

/**
 * 17 military ammo and medkit supply crates scattered around all 5 capture points,
 * team bases, checkpoints, sawmill, oil depot, village, quarry, and highway outposts.
 */
export const RUBEZH_PICKUPS: RubezhPickupDef[] = [
  // Alpha Base (A)
  { id: 'rb-ammo-a1', x: -10, z: 234, kind: 'ammo' },
  { id: 'rb-med-a1', x: 10, z: 234, kind: 'medkit' },
  // Bravo Base (D)
  { id: 'rb-ammo-d1', x: 10, z: -234, kind: 'ammo' },
  { id: 'rb-med-d1', x: -10, z: -234, kind: 'medkit' },
  // Central Factory (C)
  { id: 'rb-ammo-c1', x: -18, z: -12, kind: 'ammo' },
  { id: 'rb-ammo-c2', x: 18, z: 12, kind: 'ammo' },
  { id: 'rb-med-c1', x: 0, z: 28, kind: 'medkit' },
  // Sawmill (B)
  { id: 'rb-ammo-b1', x: -182, z: 36, kind: 'ammo' },
  { id: 'rb-med-b1', x: -196, z: 58, kind: 'medkit' },
  // Oil Depot (E)
  { id: 'rb-ammo-e1', x: 188, z: -48, kind: 'ammo' },
  { id: 'rb-med-e1', x: 194, z: -16, kind: 'medkit' },
  // Village, Quarry, Checkpoints, Highway Outposts
  { id: 'rb-ammo-vil', x: 146, z: 146, kind: 'ammo' },
  { id: 'rb-ammo-qry', x: -178, z: -166, kind: 'ammo' },
  { id: 'rb-ammo-ne', x: 164, z: -170, kind: 'ammo' },
  { id: 'rb-ammo-sw', x: -164, z: 180, kind: 'ammo' },
  { id: 'rb-ammo-ms', x: -10, z: 114, kind: 'ammo' },
  { id: 'rb-ammo-mn', x: 10, z: -114, kind: 'ammo' },
];

