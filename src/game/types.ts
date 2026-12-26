export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';

export type WeaponId = 'rifle' | 'shotgun' | 'sniper' | 'smg' | 'launcher';

export type EnemyArchetype = 'assault' | 'heavy' | 'marksman' | 'boss_juggernaut' | 'boss_valkyrie';

export type EnemyState = 'advance' | 'strafe' | 'windup' | 'attack' | 'recover' | 'dead';

export type CameraMode = 'first' | 'third';

export type OperatorClassId = 'assault' | 'sniper' | 'engineer' | 'scout';

export type PerkId = 'fast_reload' | 'heavy_armor' | 'adrenaline' | 'precision';

export type MapId = 'zarya' | 'rubezh';

export type VehicleId = 'suv' | 'hatchback' | 'jeep' | 'pickup' | 'truck';

export type TeamId = 'alpha' | 'bravo';

export type MultiplayerRoomMode = 'ctf' | 'ffa' | 'domination';

export type FlagStatus = 'at_base' | 'carried' | 'dropped';

export type SurfaceType = 'asphalt' | 'gravel' | 'grass' | 'dirt' | 'metal' | 'wood';

export interface ControlPointDef {
  id: string;
  label: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  initialOwner: TeamId | null;
}

export interface ControlPointState {
  id: string;
  label: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  owner: TeamId | null;
  progress: number; // -100 (bravo) .. 0 (neutral) .. +100 (alpha)
  contested: boolean;
  capturingTeam: TeamId | null;
  alphaCount: number;
  bravoCount: number;
}

export interface DominationHudState {
  tickets: { alpha: number; bravo: number };
  maxTickets: number;
  points: ControlPointState[];
  winnerTeam: TeamId | null;
  resetAt: number;
}

export interface DominationEvent {
  kind: 'captured' | 'neutralized' | 'victory';
  pointId: string;
  pointLabel: string;
  pointName: string;
  team: TeamId | null;
  tickets: { alpha: number; bravo: number };
  winnerTeam: TeamId | null;
}

export interface MultiplayerFlagState {
  team: TeamId;
  status: FlagStatus;
  x: number;
  y: number;
  z: number;
  carrierId: string | null;
  carrierName: string | null;
  droppedAt: number;
}

export interface CtfHudState {
  scores: { alpha: number; bravo: number };
  targetCaptures: number;
  flags: Record<TeamId, MultiplayerFlagState>;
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

export interface OperatorClassDef {
  id: OperatorClassId;
  name: string;
  callsign: string;
  role: string;
  accent: string;
  hpBonus: number;
  speedMult: number;
  reloadMult: number;
  headshotMult: number;
  splashMult: number;
  slideMult: number;
  staminaRegenMult: number;
  defaultPrimary: WeaponId;
  defaultSecondary: WeaponId;
  suitColor: number;
  armorColor: number;
  perkSummary: string;
}

export interface PerkDef {
  id: PerkId;
  name: string;
  desc: string;
  accent: string;
}

export interface LoadoutConfig {
  classId: OperatorClassId;
  primary: WeaponId;
  secondary: WeaponId;
  perkId: PerkId;
}

export interface VehicleDef {
  id: string;
  kind: VehicleId;
  name: string;
  x: number;
  z: number;
  yaw: number;
  color: number;
  maxSpeed: number;
  accel: number;
  halfW: number;
  halfL: number;
}

export interface VehicleBlip {
  x: number;
  z: number;
  yaw: number;
  kind: VehicleId;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AABB {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  blocksSight: boolean;
  isLowCover?: boolean;
  kind: 'concrete' | 'container' | 'crate' | 'sandbag' | 'tower' | 'rock' | 'fence' | 'bunker' | 'tank' | 'solar';
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  role: string;
  keyBind: '1' | '2' | '3' | '4' | '5';
  damage: number;
  pellets: number;
  spreadRad: number;
  adsSpreadRad: number;
  fireInterval: number;
  magSize: number;
  reserveStart: number;
  reloadTime: number;
  range: number;
  falloffStart: number;
  falloffEnd: number;
  recoilPitch: number;
  recoilYaw: number;
  hitstop: number;
  shake: number;
  auto: boolean;
  adsFov: number;
  projectile?: boolean;
  splashRadius?: number;
}

export interface WaveConfig {
  wave: number;
  assault: number;
  marksman: number;
  heavy: number;
  boss?: 'boss_juggernaut' | 'boss_valkyrie';
  hpMult: number;
  speedMult: number;
  aggressionMult: number;
}

export interface BarrelDef {
  id: string;
  x: number;
  z: number;
}

export interface PickupDef {
  id: string;
  kind: 'medkit' | 'ammo';
  x: number;
  z: number;
}

export interface WeaponPickupDef {
  id: string;
  weaponId: WeaponId;
  x: number;
  z: number;
}

export interface EnemyBlip {
  x: number;
  z: number;
  archetype: EnemyArchetype;
}

export interface AllyBlip {
  x: number;
  z: number;
  callsign: string;
}

export interface RemotePlayerBlip {
  id: string;
  x: number;
  z: number;
  name: string;
  alive: boolean;
  team: TeamId;
  carryingFlag?: boolean;
}

export interface MultiplayerRoomSummary {
  id: string;
  name: string;
  mode: MultiplayerRoomMode;
  mapId?: MapId;
  areaLabel?: string;
  playerCount: number;
  maxPlayers: number;
  isDefault: boolean;
  scores?: { alpha: number; bravo: number };
}

export interface MultiplayerVehicleState {
  id: string;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  steerAngle: number;
  driverId: string | null;
}

export interface MultiplayerPlayerState {
  id: string;
  name: string;
  team: TeamId;
  classId: OperatorClassId;
  weaponId: WeaponId;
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
  vehicleId?: string | null;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnAt: number;
  kills: number;
  deaths: number;
  score: number;
}

export interface MultiplayerScoreRow {
  id: string;
  name: string;
  team: TeamId;
  classId: OperatorClassId;
  kills: number;
  deaths: number;
  score: number;
  alive: boolean;
  isLocal: boolean;
  carryingFlag?: boolean;
}

export interface MultiplayerDamageEvent {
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

export interface KillFeedEntry {
  id: number;
  label: string;
  headshot: boolean;
  explosion: boolean;
  boss?: boolean;
  roadkill?: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  mapId: MapId;
  multiplayer: boolean;
  multiplayerRoomId: string;
  multiplayerRoomName: string;
  multiplayerModeKind: MultiplayerRoomMode;
  playerTeam: TeamId | null;
  carryingEnemyFlag: boolean;
  ctfState: CtfHudState | null;
  dominationState: DominationHudState | null;
  activeControlPoint: ControlPointState | null;
  multiplayerPlayers: MultiplayerScoreRow[];
  respawnRemaining: number;
  hp: number;
  maxHp: number;
  hpGhost: number;
  stamina: number;
  weaponId: WeaponId;
  weaponName: string;
  weaponRole: string;
  unlockedWeapons: WeaponId[];
  ammo: number;
  magSize: number;
  reserve: number;
  reloading: boolean;
  reloadProgress: number;
  wave: number;
  totalWaves: number;
  enemiesRemaining: number;
  waveTotal: number;
  score: number;
  bestScore: number;
  kills: number;
  headshots: number;
  damageTaken: number;
  elapsedSeconds: number;
  muted: boolean;
  masterVolume: number;
  musicVolume: number;
  pointerLocked: boolean;
  crouching: boolean;
  sliding: boolean;
  sprinting: boolean;
  superSprinting: boolean;
  ads: boolean;
  cameraMode: CameraMode;
  inVehicle: boolean;
  vehicleName: string;
  vehicleSpeedKmh: number;
  nearbyVehiclePrompt: string;
  classId: OperatorClassId;
  className: string;
  perkName: string;
  waveBannerText: string;
  nearbyWeaponPrompt: string;
  bossActive: boolean;
  bossName: string;
  bossTitle: string;
  bossHp: number;
  bossMaxHp: number;
  bossHpGhost: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  enemyBlips: EnemyBlip[];
  allyBlips: AllyBlip[];
  remotePlayerBlips: RemotePlayerBlip[];
  vehicleBlips: VehicleBlip[];
  killFeed: KillFeedEntry[];
  barrelPositions: { x: number; z: number }[];
  pickupPositions: { x: number; z: number; kind: 'medkit' | 'ammo' | 'weapon' }[];
}
