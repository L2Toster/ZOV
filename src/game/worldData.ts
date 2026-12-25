import type {
  AABB,
  BarrelDef,
  OperatorClassDef,
  OperatorClassId,
  PerkDef,
  PerkId,
  PickupDef,
  TeamId,
  Vec3,
  VehicleDef,
  WeaponId,
  WeaponSpec,
} from './types';

export const PLAYABLE_RADIUS = 86;
export const TERRAIN_SIZE = 340;
export const TOTAL_WAVES = 3;

export const PLAYER_SPAWN: Vec3 = { x: 0, y: 0, z: 32 };
export const PLAYER_SPAWN_YAW = 0; // Facing north (-Z) directly toward the Radar Tower
export const PLAYER_RADIUS = 0.55;
export const PLAYER_EYE_HEIGHT = 1.68;
export const PLAYER_CROUCH_HEIGHT = 1.08;
export const PLAYER_MAX_HP = 100;

export const TEAM_COLORS: Record<TeamId, { name: string; hex: string; num: number }> = {
  alpha: { name: 'АЛЬФА', hex: '#3b82f6', num: 0x3b82f6 },
  bravo: { name: 'БРАВО', hex: '#ef4444', num: 0xef4444 },
};

export const FLAG_BASES: Record<TeamId, Vec3> = {
  alpha: { x: 0, y: 0, z: 42 },
  bravo: { x: 0, y: 0, z: -42 },
};

export const TEAM_SPAWN_POINTS: Record<TeamId, Array<{ x: number; y: number; z: number; yaw: number }>> = {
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

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  rifle: {
    id: 'rifle',
    name: 'АК-12М «КОРСАР»',
    shortName: 'АК-12М',
    role: 'Автоматический огонь · Точный',
    keyBind: '1',
    damage: 28,
    pellets: 1,
    spreadRad: 0.012,
    adsSpreadRad: 0.0022,
    fireInterval: 0.105,
    magSize: 30,
    reserveStart: 120,
    reloadTime: 1.55,
    range: 160,
    falloffStart: 42,
    falloffEnd: 115,
    recoilPitch: 0.016,
    recoilYaw: 0.007,
    hitstop: 0.025,
    shake: 0.14,
    auto: true,
    adsFov: 46,
  },
  shotgun: {
    id: 'shotgun',
    name: 'КС-23 «МОЛОТ»',
    shortName: 'КС-23',
    role: 'Дробь ×8 · Мощный ближний бой',
    keyBind: '2',
    damage: 18,
    pellets: 8,
    spreadRad: 0.068,
    adsSpreadRad: 0.04,
    fireInterval: 0.78,
    magSize: 6,
    reserveStart: 30,
    reloadTime: 1.85,
    range: 46,
    falloffStart: 11,
    falloffEnd: 38,
    recoilPitch: 0.062,
    recoilYaw: 0.022,
    hitstop: 0.055,
    shake: 0.42,
    auto: false,
    adsFov: 56,
  },
  sniper: {
    id: 'sniper',
    name: 'СВ-98 «ПРИЗРАК»',
    shortName: 'СВ-98',
    role: 'Оптический прицел · Урон ×2.5 в голову',
    keyBind: '3',
    damage: 118,
    pellets: 1,
    spreadRad: 0.022,
    adsSpreadRad: 0.0005,
    fireInterval: 1.05,
    magSize: 5,
    reserveStart: 20,
    reloadTime: 2.05,
    range: 220,
    falloffStart: 110,
    falloffEnd: 190,
    recoilPitch: 0.085,
    recoilYaw: 0.01,
    hitstop: 0.06,
    shake: 0.48,
    auto: false,
    adsFov: 24,
  },
  smg: {
    id: 'smg',
    name: 'ПП-19 «ВИХРЬ»',
    shortName: 'ПП-19',
    role: 'Шквал огня · Высокая мобильность',
    keyBind: '4',
    damage: 21,
    pellets: 1,
    spreadRad: 0.024,
    adsSpreadRad: 0.008,
    fireInterval: 0.068,
    magSize: 40,
    reserveStart: 160,
    reloadTime: 1.38,
    range: 95,
    falloffStart: 20,
    falloffEnd: 65,
    recoilPitch: 0.012,
    recoilYaw: 0.009,
    hitstop: 0.016,
    shake: 0.09,
    auto: true,
    adsFov: 52,
  },
  launcher: {
    id: 'launcher',
    name: 'РПГ-7 «ГРОМ»',
    shortName: 'РПГ-7',
    role: 'Реактивная граната · Взрыв по площади',
    keyBind: '5',
    damage: 145,
    pellets: 1,
    spreadRad: 0.008,
    adsSpreadRad: 0.003,
    fireInterval: 0.92,
    magSize: 4,
    reserveStart: 12,
    reloadTime: 2.25,
    range: 140,
    falloffStart: 100,
    falloffEnd: 140,
    recoilPitch: 0.095,
    recoilYaw: 0.018,
    hitstop: 0.065,
    shake: 0.56,
    auto: false,
    adsFov: 54,
    projectile: true,
    splashRadius: 7.2,
  },
};

export const OPERATOR_CLASSES: Record<OperatorClassId, OperatorClassDef> = {
  assault: {
    id: 'assault',
    name: 'Штурмовик',
    callsign: 'ВОЛК',
    role: 'Универсальный боец передовой',
    accent: '#e0a23b',
    hpBonus: 15,
    speedMult: 1.06,
    reloadMult: 0.82,
    headshotMult: 1.05,
    splashMult: 1.0,
    slideMult: 1.08,
    staminaRegenMult: 1.15,
    defaultPrimary: 'rifle',
    defaultSecondary: 'shotgun',
    suitColor: 0x3b4439,
    armorColor: 0x262b2e,
    perkSummary: '+15 HP · Перезарядка +18%',
  },
  sniper: {
    id: 'sniper',
    name: 'Снайпер',
    callsign: 'ПРИЗРАК',
    role: 'Точная работа на дистанции',
    accent: '#44d7f5',
    hpBonus: 0,
    speedMult: 1.02,
    reloadMult: 0.95,
    headshotMult: 1.35,
    splashMult: 1.0,
    slideMult: 1.0,
    staminaRegenMult: 1.1,
    defaultPrimary: 'sniper',
    defaultSecondary: 'smg',
    suitColor: 0x353c3d,
    armorColor: 0x222a2e,
    perkSummary: 'В голову +35% · Оптика',
  },
  engineer: {
    id: 'engineer',
    name: 'Инженер',
    callsign: 'ГРОМ',
    role: 'Тяжёлая броня и взрывчатка',
    accent: '#e86a38',
    hpBonus: 35,
    speedMult: 0.96,
    reloadMult: 0.92,
    headshotMult: 1.0,
    splashMult: 1.3,
    slideMult: 0.96,
    staminaRegenMult: 1.35,
    defaultPrimary: 'launcher',
    defaultSecondary: 'rifle',
    suitColor: 0x4b463c,
    armorColor: 0x2f2d2b,
    perkSummary: '+35 HP · Взрывы +30%',
  },
  scout: {
    id: 'scout',
    name: 'Разведчик',
    callsign: 'ШТОРМ',
    role: 'Молниеносный фланговый натиск',
    accent: '#58c97a',
    hpBonus: 0,
    speedMult: 1.2,
    reloadMult: 0.88,
    headshotMult: 1.1,
    splashMult: 1.0,
    slideMult: 1.26,
    staminaRegenMult: 1.45,
    defaultPrimary: 'smg',
    defaultSecondary: 'shotgun',
    suitColor: 0x2f3b34,
    armorColor: 0x202724,
    perkSummary: 'Скорость +20% · Подкат +26%',
  },
};

export const OPERATOR_CLASS_LIST: OperatorClassDef[] = [
  OPERATOR_CLASSES.assault,
  OPERATOR_CLASSES.sniper,
  OPERATOR_CLASSES.engineer,
  OPERATOR_CLASSES.scout,
];

export const PERK_DEFS: Record<PerkId, PerkDef> = {
  fast_reload: {
    id: 'fast_reload',
    name: 'Ловкие руки',
    desc: 'Перезарядка быстрее на 22%',
    accent: '#e0a23b',
  },
  heavy_armor: {
    id: 'heavy_armor',
    name: 'Бронепластина',
    desc: '+25 к максимуму здоровья',
    accent: '#58c97a',
  },
  adrenaline: {
    id: 'adrenaline',
    name: 'Адреналин',
    desc: '+12% скорости бега и подката',
    accent: '#44d7f5',
  },
  precision: {
    id: 'precision',
    name: 'Точный расчёт',
    desc: '+22% урона при попадании в голову',
    accent: '#ff5c4d',
  },
};

export const PERK_LIST: PerkDef[] = [
  PERK_DEFS.fast_reload,
  PERK_DEFS.heavy_armor,
  PERK_DEFS.adrenaline,
  PERK_DEFS.precision,
];

export const VEHICLE_DEFS: VehicleDef[] = [
  {
    id: 'veh-suv',
    kind: 'suv',
    name: 'Гражданский кроссовер «Атлас»',
    x: -7.2,
    z: 27.6,
    yaw: -0.18,
    color: 0x5d7080, // Calm metallic slate-blue civilian paint
    maxSpeed: 13.5,
    accel: 8.5,
    halfW: 1.05,
    halfL: 2.25,
  },
  {
    id: 'veh-hatch',
    kind: 'hatchback',
    name: 'Городской хэтчбек «Лада-С»',
    x: 10.5,
    z: -34.5,
    yaw: Math.PI - 0.16,
    color: 0x9b3634, // Civilian deep metallic cherry red
    maxSpeed: 15.0,
    accel: 9.8,
    halfW: 0.96,
    halfL: 1.98,
  },
];

function box(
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
 * Expanded tactical sector layout ("Сектор Заря").
 * Core compound occupies r <= 34m; outer fuel depot, solar array, comms station,
 * and perimeter patrol driving loop span out to r = 86m.
 */
export const MAP_COLLIDERS: AABB[] = [
  // Radar Command Tower base building at north center (visible from spawn!)
  box('tower-base', 0, -24, 9.6, 8.2, 8.4, 'tower'),
  box('tower-buttress-l', -5.4, -24, 1.8, 5.2, 5.8, 'concrete'),
  box('tower-buttress-r', 5.4, -24, 1.8, 5.2, 5.8, 'concrete'),

  // West Concrete Bunker
  box('bunker-back', -23, -6, 1.4, 4.2, 14, 'bunker'),
  box('bunker-north', -17.5, -12.5, 11, 4.2, 1.4, 'bunker'),
  box('bunker-south', -17.5, 0.5, 11, 4.2, 1.4, 'bunker'),
  box('bunker-front-n', -12.5, -10.2, 1.2, 4.2, 4.2, 'bunker'),
  box('bunker-front-s', -12.5, -1.8, 1.2, 4.2, 4.2, 'bunker'),

  // East Industrial Hangar
  box('hangar-back', 25, -8, 1.4, 5.8, 16, 'bunker'),
  box('hangar-north', 19.5, -15.5, 11.4, 5.8, 1.4, 'bunker'),
  box('hangar-south', 19.5, -0.5, 11.4, 5.8, 1.4, 'bunker'),
  box('hangar-front-n', 14.2, -13.0, 1.2, 5.8, 4.6, 'bunker'),
  box('hangar-front-s', 14.2, -3.0, 1.2, 5.8, 4.6, 'bunker'),

  // Core Shipping containers
  box('cont-sw-olive', -12.5, 13, 6.2, 2.7, 2.6, 'container'),
  box('cont-se-rust', 12.2, 12, 2.6, 2.7, 6.2, 'container'),
  box('cont-nw-navy', -14.5, -20.5, 6.2, 2.7, 2.6, 'container'),
  box('cont-ne-olive', 15.5, -22, 6.2, 2.7, 2.6, 'container'),
  box('cont-mid-e', 9.2, 1.5, 2.6, 2.7, 6.0, 'container'),
  box('cont-far-w', -29, 14, 2.6, 2.7, 6.2, 'container'),

  // Courtyard low cover — Jersey barriers & sandbag positions
  box('jersey-spawn-l', -3.6, 22.8, 3.6, 1.15, 0.8, 'concrete', { blocksSight: false, isLowCover: true }),
  box('jersey-spawn-r', 4.8, 22.2, 3.6, 1.15, 0.8, 'concrete', { blocksSight: false, isLowCover: true }),
  box('sandbag-mid-l', -6.8, 4.2, 3.8, 1.12, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),
  box('sandbag-mid-c', 0.4, -5.5, 4.2, 1.12, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),
  box('jersey-north-w', -8.0, -14.5, 3.6, 1.15, 0.8, 'concrete', { blocksSight: false, isLowCover: true }),
  box('jersey-north-e', 7.5, -14.2, 3.6, 1.15, 0.8, 'concrete', { blocksSight: false, isLowCover: true }),
  box('sandbag-east', 21.5, 14.2, 4.2, 1.12, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),
  box('sandbag-west', -19.5, 10, 4.2, 1.12, 1.0, 'sandbag', { blocksSight: false, isLowCover: true }),

  // Cargo crate stacks
  box('crate-spawn-1', 7.8, 25.5, 1.5, 1.25, 1.5, 'crate', { blocksSight: false, isLowCover: true }),
  box('crate-spawn-2', 9.4, 25.8, 1.3, 1.05, 1.3, 'crate', { blocksSight: false, isLowCover: true }),
  box('crate-mid-1', -4.2, 13.8, 1.6, 1.25, 1.6, 'crate', { blocksSight: false, isLowCover: true }),
  box('crate-bunker-in', -19.2, -8.5, 1.7, 1.3, 1.7, 'crate', { blocksSight: false, isLowCover: true }),
  box('crate-hangar-in', 21.0, -11.0, 1.8, 1.4, 1.8, 'crate', { blocksSight: false, isLowCover: true }),
  box('crate-hangar-2', 21.2, -5.2, 1.6, 1.2, 1.6, 'crate', { blocksSight: false, isLowCover: true }),
  box('crate-tower-w', -4.2, -18.5, 1.5, 1.25, 1.5, 'crate', { blocksSight: false, isLowCover: true }),
  box('crate-tower-e', 4.3, -18.8, 1.6, 1.3, 1.6, 'crate', { blocksSight: false, isLowCover: true }),

  // Transformer shed & guard booth
  box('gen-shed', -22.5, 21.5, 5.2, 3.2, 4.0, 'concrete'),
  box('guard-booth', 9.8, 31.8, 3.4, 3.0, 3.4, 'bunker'),

  // === EXPANDED OUTER SECTOR ===
  // West Fuel Storage Depot (r ~ 48m)
  box('fuel-tank-1', -50, 2, 4.6, 3.8, 11.5, 'tank'),
  box('fuel-tank-2', -50, 16, 4.6, 3.8, 11.5, 'tank'),
  box('fuel-pump-shed', -42, 9, 4.2, 3.2, 5.0, 'concrete'),

  // North-West Comms Outpost
  box('outpost-nw-main', -45, -38, 7.6, 4.4, 6.2, 'bunker'),
  box('cont-nw-outpost', -36, -42, 6.2, 2.7, 2.6, 'container'),

  // North-East Solar Farm & Service Shed
  box('solar-1', 46, -34, 6.8, 2.2, 2.6, 'solar', { blocksSight: false }),
  box('solar-2', 46, -26, 6.8, 2.2, 2.6, 'solar', { blocksSight: false }),
  box('solar-3', 56, -34, 6.8, 2.2, 2.6, 'solar', { blocksSight: false }),
  box('solar-4', 56, -26, 6.8, 2.2, 2.6, 'solar', { blocksSight: false }),
  box('service-ne', 42, -40, 7.0, 3.6, 5.2, 'concrete'),

  // East Logistics Yard
  box('cont-east-yard-1', 49, 10, 2.6, 2.7, 6.2, 'container'),
  box('cont-east-yard-2', 54, 18, 6.2, 2.7, 2.6, 'container'),
  box('east-office', 50, 26, 7.4, 3.8, 5.4, 'bunker'),

  // South-West Civilian Parking Canopy Support & Warehouse
  box('south-depot-w', -34, 44, 9.0, 4.2, 6.2, 'bunker'),
  box('south-depot-e', 30, 45, 8.2, 3.8, 5.8, 'concrete'),

  // Outer perimeter granite boulder outcrops (beyond r = 68m)
  box('rock-nw', -66, -54, 11.0, 6.8, 8.5, 'rock'),
  box('rock-n1', -26, -68, 12.0, 7.2, 8.0, 'rock'),
  box('rock-n2', 22, -68, 12.5, 7.6, 8.5, 'rock'),
  box('rock-ne', 68, -50, 10.5, 6.5, 9.0, 'rock'),
  box('rock-e', 74, 12, 9.5, 6.2, 11.0, 'rock'),
  box('rock-w', -74, -6, 9.5, 6.0, 11.5, 'rock'),
  box('rock-sw', -62, 54, 10.0, 5.5, 8.0, 'rock'),
  box('rock-se', 60, 54, 10.5, 5.8, 8.5, 'rock'),
];

export interface ContainerVisual {
  id: string;
  color: number;
  label: string;
}

export const CONTAINER_STYLES: Record<string, ContainerVisual> = {
  'cont-sw-olive': { id: 'cont-sw-olive', color: 0x4b5944, label: '04-А' },
  'cont-se-rust': { id: 'cont-se-rust', color: 0x8b4a33, label: 'К-17' },
  'cont-nw-navy': { id: 'cont-nw-navy', color: 0x3b4d5f, label: 'СП-2' },
  'cont-ne-olive': { id: 'cont-ne-olive', color: 0x525e4a, label: 'М-09' },
  'cont-mid-e': { id: 'cont-mid-e', color: 0x7b5d3b, label: 'ГР-5' },
  'cont-far-w': { id: 'cont-far-w', color: 0x3e4c59, label: 'Т-11' },
  'cont-nw-outpost': { id: 'cont-nw-outpost', color: 0x465460, label: 'С-02' },
  'cont-east-yard-1': { id: 'cont-east-yard-1', color: 0x7d4530, label: 'Л-08' },
  'cont-east-yard-2': { id: 'cont-east-yard-2', color: 0x485844, label: 'Л-14' },
};

export const BARREL_DEFS: BarrelDef[] = [
  { id: 'bar-1', x: -7.5, z: 10.6 },
  { id: 'bar-2', x: 7.4, z: 6.2 },
  { id: 'bar-3', x: -10.5, z: -6.2 },
  { id: 'bar-4', x: 11.4, z: -9.5 },
  { id: 'bar-5', x: 3.0, z: -13.5 },
  { id: 'bar-6', x: -13.8, z: -17.2 },
  { id: 'bar-7', x: 17.5, z: 11.8 },
  { id: 'bar-8', x: -18.5, z: 15.6 },
  { id: 'bar-9', x: -42.5, z: 2.5 },
  { id: 'bar-10', x: 44.5, z: 10.0 },
];

export const PICKUP_DEFS: PickupDef[] = [
  { id: 'med-1', kind: 'medkit', x: -17.5, z: -6.0 },
  { id: 'med-2', kind: 'medkit', x: 18.8, z: -8.0 },
  { id: 'med-3', kind: 'medkit', x: -1.8, z: -17.5 },
  { id: 'med-4', kind: 'medkit', x: -44.0, z: 14.5 },
  { id: 'ammo-1', kind: 'ammo', x: 6.5, z: 22.8 },
  { id: 'ammo-2', kind: 'ammo', x: -9.5, z: 4.5 },
  { id: 'ammo-3', kind: 'ammo', x: 11.8, z: -17.8 },
  { id: 'ammo-4', kind: 'ammo', x: 16.5, z: 14.5 },
  { id: 'ammo-5', kind: 'ammo', x: 45.0, z: -20.0 },
];

export const ENEMY_SPAWN_POINTS: Vec3[] = [
  { x: -16, y: 0, z: -26 },
  { x: 16, y: 0, z: -26.5 },
  { x: 0, y: 0, z: -12 },
  { x: -17.5, y: 0, z: -5.5 },
  { x: 19.5, y: 0, z: -8.2 },
  { x: 26, y: 0, z: 12 },
  { x: -24, y: 0, z: 7 },
  { x: 6, y: 0, z: -16.5 },
  { x: -8, y: 0, z: -18.0 },
  { x: 18, y: 0, z: 3 },
  { x: -16, y: 0, z: 16 },
  { x: 15, y: 0, z: -18 },
  { x: -34, y: 0, z: -14 },
  { x: 34, y: 0, z: -14 },
];

export const WEAPON_PICKUPS: { id: string; weaponId: 'smg' | 'sniper' | 'launcher'; x: number; z: number }[] = [
  { id: 'wp-smg', weaponId: 'smg', x: -4.2, z: 19.2 },       // Visible right near spawn left cover!
  { id: 'wp-sniper', weaponId: 'sniper', x: -17.5, z: -2.2 }, // West bunker doorway perch
  { id: 'wp-launcher', weaponId: 'launcher', x: 16.5, z: -5.8 }, // East hangar bay
];

export const LAMP_POSTS: { x: number; z: number; rotY: number }[] = [
  { x: -8.2, z: 18, rotY: Math.PI / 2 },
  { x: 8.2, z: 17, rotY: -Math.PI / 2 },
  { x: -8.2, z: 7, rotY: Math.PI / 2 },
  { x: 8.2, z: -3, rotY: -Math.PI / 2 },
  { x: -8.2, z: -16, rotY: Math.PI / 2 },
  { x: 8.2, z: -16, rotY: -Math.PI / 2 },
  { x: -36, z: 8, rotY: Math.PI / 2 },
  { x: 40, z: -18, rotY: -Math.PI / 2 },
];
