import * as THREE from 'three';
import { GameAudio } from './audio';
import {
  buildAllyModel,
  buildCivilianVehicle,
  buildEnemyModel,
  buildFlagBaseAndFlag,
  buildFuelBarrel,
  buildFuelStorageTank,
  buildJerseyBarrier,
  buildLampPost,
  buildLauncherViewmodel,
  buildPickupMesh,
  buildPlayerLegs,
  buildPlayerOperatorRig,
  buildRadarTower,
  buildRemotePlayerRig,
  buildRifleViewmodel,
  buildRocketProjectileMesh,
  buildSandbagWall,
  buildShippingContainer,
  buildShotgunViewmodel,
  buildSmgViewmodel,
  buildSniperViewmodel,
  buildSolarPanelArray,
  buildTwoHalfDivider,
  buildWorldWeaponPickup,
  setOperatorCarriedFlag,
  setOperatorTeamColor,
  type AllyRig,
  type CivilianVehicleRig,
  type EnemyRig,
  type FlagBaseRig,
  type PlayerLegsRig,
  type PlayerOperatorRig,
  type RadarTowerRig,
  type RemotePlayerRig,
  type WeaponViewmodel,
} from './models';
import { MultiplayerClient, type WelcomePayload } from './multiplayerClient';
import { buildRubezhMap, type LargeMapRig } from './largeMapBuilder';
import {
  getRubezhSurfaceAt,
  RUBEZH_COLLIDERS,
  RUBEZH_CONTROL_POINTS,
  RUBEZH_MAX_TICKETS,
  RUBEZH_TEAM_SPAWNS,
  RUBEZH_VEHICLE_DEFS,
} from './largeMapData';
import {
  canSprint,
  canStartSlide,
  clampToMapBounds,
  computeClassStats,
  computeExplosionDamage,
  computeHitDamage,
  computePlayerMoveSpeed,
  computeSlideSpeed,
  damp,
  detectShiftDoubleTap,
  getWaveConfig,
  groundHeightAt,
  groundHeightAtForMap,
  hasLineOfSight,
  isExplosionBlocked,
  rayIntersectAABB,
  rayIntersectVehicleOBB,
  resolveCircleCollisions,
  resolveVehicleCollisions,
  SLIDE_COOLDOWN,
  SLIDE_DURATION,
  stepDominationPoints,
  stepVehicleKinematics,
  supportHeightAt,
  vehicleSupportHeightAt,
  type ClassComputedStats,
  type VehicleObstacle,
} from './rules';
import {
  computeHumanoidPose,
  expDamp,
  type HumanoidPose,
  type HumanoidWeaponKind,
} from './humanoidAnim';
import { createTextureBundle, type TextureBundle } from './textures';
import type {
  AABB,
  CameraMode,
  ControlPointState,
  CtfHudState,
  DominationEvent,
  DominationHudState,
  EnemyArchetype,
  EnemyState,
  GamePhase,
  HudSnapshot,
  KillFeedEntry,
  LoadoutConfig,
  MapId,
  MultiplayerDamageEvent,
  MultiplayerPlayerState,
  MultiplayerRoomMode,
  MultiplayerScoreRow,
  MultiplayerVehicleState,
  OperatorClassId,
  SurfaceType,
  TeamId,
  VehicleDef,
  WeaponId,
} from './types';
import {
  BARREL_DEFS,
  CONTAINER_STYLES,
  ENEMY_SPAWN_POINTS,
  FLAG_BASES,
  LAMP_POSTS,
  MAP_COLLIDERS,
  OPERATOR_CLASSES,
  PERK_DEFS,
  PICKUP_DEFS,
  PLAYABLE_RADIUS,
  PLAYER_CROUCH_HEIGHT,
  PLAYER_EYE_HEIGHT,
  PLAYER_RADIUS,
  PLAYER_SPAWN,
  PLAYER_SPAWN_YAW,
  TEAM_COLORS,
  TERRAIN_SIZE,
  TOTAL_WAVES,
  VEHICLE_DEFS,
  WEAPON_PICKUPS,
  WEAPONS,
} from './worldData';

const BEST_SCORE_KEY = 'sector_zarya_best_score';
const MAX_PARTICLES = 280;
const MAX_TRACERS = 28;
const MAX_ATTACK_TOKENS = 3;
const SLIDE_EYE_HEIGHT = 0.88;

interface EnemyEntity {
  id: number;
  archetype: EnemyArchetype;
  isBoss: boolean;
  displayName: string;
  titleText: string;
  rig: EnemyRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  state: EnemyState;
  stateTimer: number;
  strafeDir: number;
  stridePhase: number;
  hitFlashTimer: number;
  hasToken: boolean;
  deathTimer: number;
  burstLeft: number;
  burstCooldown: number;
  aggression: number;
  aimPitch: number;
  recoilKick: number;
  fireStanceTimer: number;
  moveSpeed: number;
  strafeAngle: number;
  idleSeed: number;
}

interface AllyEntity {
  id: string;
  callsign: string;
  variant: 0 | 1;
  rig: AllyRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  stridePhase: number;
  fireCooldown: number;
  burstLeft: number;
  flankSide: -1 | 1;
  flankDist: number;
  hitFlashTimer: number;
  aimPitch: number;
  recoilKick: number;
  fireStanceTimer: number;
  moveSpeed: number;
  strafeAngle: number;
  idleSeed: number;
}

interface RemotePlayerEntity {
  id: string;
  name: string;
  team: TeamId;
  classId: OperatorClassId;
  weaponId: WeaponId;
  rig: RemotePlayerRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  targetPitch: number;
  crouching: boolean;
  sliding: boolean;
  sprinting: boolean;
  superSprinting: boolean;
  ads: boolean;
  reloading: boolean;
  lean: number;
  targetLean: number;
  recoilKick: number;
  fireStanceTimer: number;
  reloadProgress: number;
  vx: number;
  vz: number;
  lastPacketAtMs: number;
  moveSpeed: number;
  strafeAngle: number;
  idleSeed: number;
  vehicleId: string | null;
  hp: number;
  maxHp: number;
  alive: boolean;
  kills: number;
  deaths: number;
  score: number;
  carryingFlag: TeamId | null;
  stridePhase: number;
  footstepDistAccum: number;
  hitFlashTimer: number;
  lastBadgeHp: number;
  lastBadgeName: string;
}

interface BarrelEntity {
  id: string;
  x: number;
  z: number;
  hp: number;
  exploded: boolean;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
}

interface PickupEntity {
  id: string;
  kind: 'medkit' | 'ammo';
  x: number;
  z: number;
  group: THREE.Group;
  floatPart: THREE.Group;
  respawnTimer: number;
  active: boolean;
}

interface WeaponPickupEntity {
  id: string;
  weaponId: 'smg' | 'sniper' | 'launcher';
  x: number;
  z: number;
  group: THREE.Group;
  floatPart: THREE.Group;
  collected: boolean;
}

interface VehicleEntity {
  def: VehicleDef;
  rig: CivilianVehicleRig;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  steerAngle: number;
  targetX: number;
  targetZ: number;
  targetYaw: number;
  targetSpeed: number;
  targetSteerAngle: number;
  driverId: string | null;
  remoteAudioTimer: number;
  wheelSpin: number;
  suspPitch: number;
  suspRoll: number;
  hitCooldown: number;
}

interface GrenadeProjectile {
  mesh: THREE.Object3D;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  splashRadius: number;
  damage: number;
  isVisualOnly?: boolean;
  shooterId?: string;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  gravity: number;
  color: THREE.Color;
}

interface TracerSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onHitmarker: (headshot: boolean, kill: boolean) => void;
  onDamageTaken: () => void;
}

function detectSoftwareGlFromContext(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class FpsEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private tex: TextureBundle;
  private audio = new GameAudio();
  private isSoftwareGl: boolean;
  private frameId = 0;
  private disposed = false;
  private contextLost = false;
  private pendingTimeouts = new Set<number>();
  private lastTime = 0;
  private totalTime = 0;

  // World rigs & atmospheric objects
  private selectedMapId: MapId = 'rubezh';
  private activeMapId: MapId = 'zarya';
  private zaryaGroup = new THREE.Group();
  private zaryaHitMeshes: THREE.Object3D[] = [];
  private largeMapRig: LargeMapRig | null = null;
  private skyMesh!: THREE.Mesh;
  private towerRig!: RadarTowerRig;
  private twoHalfDividerGroup!: THREE.Group;
  private flagRigs!: Record<TeamId, FlagBaseRig>;
  private legsRig!: PlayerLegsRig;
  private operatorRig!: PlayerOperatorRig;
  private vehicles: VehicleEntity[] = [];
  private activeVehicle: VehicleEntity | null = null;
  private nearbyVehicle: VehicleEntity | null = null;
  private cloudMeshes: THREE.Mesh[] = [];
  private dustPoints!: THREE.Points;
  private barrels: BarrelEntity[] = [];
  private pickups: PickupEntity[] = [];
  private weaponPickups: WeaponPickupEntity[] = [];
  private projectiles: GrenadeProjectile[] = [];
  private enemies: EnemyEntity[] = [];
  private enemyRigPool = new Map<EnemyArchetype, EnemyRig[]>();
  private allies: AllyEntity[] = [];
  private worldHitMeshes: THREE.Object3D[] = [];
  private nextEnemyId = 1;
  private sharedMuzzleLight!: THREE.PointLight;
  private renderErrorLogged = false;

  // Loadout, classes, perks & camera perspective
  private loadout: LoadoutConfig = {
    classId: 'assault',
    primary: 'rifle',
    secondary: 'shotgun',
    perkId: 'fast_reload',
  };
  private classStats: ClassComputedStats = computeClassStats(this.loadout);
  private cameraMode: CameraMode = 'first';
  private inspectFront = false;
  private savedCameraModeBeforeCar: CameraMode = 'first';

  // Viewmodels with arms
  private weaponAnchor = new THREE.Group();
  private viewmodels!: Record<WeaponId, WeaponViewmodel>;
  private activeVm!: WeaponViewmodel;
  private unlockedWeapons: WeaponId[] = ['rifle', 'shotgun'];
  private nearbyWeaponPickup: WeaponPickupEntity | null = null;

  // Particle & tracer pools
  private particleInst!: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private tracers: TracerSlot[] = [];
  private tracerCursor = 0;
  private shockwaveRing!: THREE.Mesh;
  private shockwaveTimer = 0;
  private grenadeGeo = new THREE.SphereGeometry(0.14, 10, 8);
  private grenadeMat = new THREE.MeshStandardMaterial({
    color: 0xffa028,
    emissive: 0xff5a08,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });

  // Reusable math helpers & raycast buffers (zero GC in hot loops!)
  private readonly _v1 = new THREE.Vector3();
  private readonly _v2 = new THREE.Vector3();
  private readonly _v3 = new THREE.Vector3();
  private readonly _v2D = new THREE.Vector2();
  private readonly _q1 = new THREE.Quaternion();
  private readonly _m1 = new THREE.Matrix4();
  private readonly _s1 = new THREE.Vector3();
  private readonly _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly _raycaster = new THREE.Raycaster();
  private readonly _whiteColor = new THREE.Color(0xffffff);
  private readonly _enemyHitObjects: THREE.Object3D[] = [];
  private readonly _hitOwnerMap = new Map<THREE.Object3D, { enemy: EnemyEntity; isHead: boolean }>();
  private readonly _remoteHitMap = new Map<THREE.Object3D, { playerId: string; isHead: boolean }>();
  private readonly _raycastTargets: THREE.Object3D[] = [];
  private readonly _vehicleObstacles: VehicleObstacle[] = [];

  // Multiplayer & CTF state
  private multiplayerMode = false;
  private multiplayerRoomId = '';
  private multiplayerRoomName = '';
  private multiplayerModeKind: MultiplayerRoomMode = 'ctf';
  private localPlayerId = '';
  private localPlayerName = 'Оперативник';
  private localPlayerTeam: TeamId | null = null;
  private localPlayerAlive = true;
  private localPlayerRespawnAt = 0;
  private localMpKills = 0;
  private localMpDeaths = 0;
  private localMpScore = 0;
  private ctfState: CtfHudState | null = null;
  private dominationState: DominationHudState | null = null;
  private soloDomination = false;
  private soloDominationBots: Array<{
    id: string;
    name: string;
    team: TeamId;
    weaponId: WeaponId;
    rig: RemotePlayerRig;
    x: number;
    y: number;
    z: number;
    yaw: number;
    aimPitch: number;
    hp: number;
    maxHp: number;
    alive: boolean;
    respawnTimer: number;
    goalPointIdx: number;
    stridePhase: number;
    footstepAccum: number;
    fireCooldown: number;
    recoilKick: number;
    fireStanceTimer: number;
    moveSpeed: number;
    strafeAngle: number;
    idleSeed: number;
    hitFlashTimer: number;
  }> = [];
  private readonly _domBotHitMap = new Map<THREE.Object3D, { botId: string; isHead: boolean }>();
  private remotePlayers = new Map<string, RemotePlayerEntity>();
  private mpClient!: MultiplayerClient;

  // Player & combat state
  private phase: GamePhase = 'title';
  private playerX = PLAYER_SPAWN.x;
  private playerY = PLAYER_SPAWN.y;
  private playerZ = PLAYER_SPAWN.z;
  private playerVy = 0;
  private playerYaw = PLAYER_SPAWN_YAW;
  private playerPitch = 0;
  private eyeHeight = PLAYER_EYE_HEIGHT;
  private cameraRoll = 0;
  private leanTarget = 0; // -1 left (Q), 0 upright, +1 right (E)
  private leanAmount = 0;
  private readonly _upAxis = new THREE.Vector3(0, 1, 0);
  private landDip = 0;
  private onGround = true;
  private wasOnGround = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private stamina = 100;
  private maxHp = 115;
  private hp = 115;
  private hpGhost = 115;
  private damageTaken = 0;
  private distanceMoved = 0;
  private stepAccum = 0;
  private crouching = false;
  private sprinting = false;
  private superSprinting = false;
  private superSprintLatch = false;
  private superSprintGraceTimer = 0;
  private lastShiftTapMs = 0;
  private fireStanceTimer = 0;
  private ads = false;

  // Slide state
  private isSliding = false;
  private slideTimer = 0;
  private slideCooldown = 0;
  private slideDirX = 0;
  private slideDirZ = -1;
  private slideDustAccum = 0;

  // Weapon state
  private weaponId: WeaponId = 'rifle';
  private ammoState: Record<WeaponId, { mag: number; reserve: number }> = {
    rifle: { mag: WEAPONS.rifle.magSize, reserve: WEAPONS.rifle.reserveStart },
    shotgun: { mag: WEAPONS.shotgun.magSize, reserve: WEAPONS.shotgun.reserveStart },
    sniper: { mag: WEAPONS.sniper.magSize, reserve: WEAPONS.sniper.reserveStart },
    smg: { mag: WEAPONS.smg.magSize, reserve: WEAPONS.smg.reserveStart },
    launcher: { mag: WEAPONS.launcher.magSize, reserve: WEAPONS.launcher.reserveStart },
  };
  private equipAnim = 0;
  private fireCooldown = 0;
  private reloadTimer = 0;
  private pendingAutoReloadTimer = 0;
  private muzzleTimer = 0;
  private recoilKick = 0;
  private recoilClimb = 0;
  private pumpAnim = 0;
  private boltAnim = 0;
  private swayX = 0;
  private swayY = 0;
  private walkAnimBlend = 0;
  private sprintAnimBlend = 0;
  private superSprintAnimBlend = 0;
  private playerAnimRecoil = 0;
  private playerMoveSpeed = 0;
  private playerStrafeAngle = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private pointerLocked = false;
  private dragAiming = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Wave & Boss state
  private wave = 1;
  private waveTotal = 0;
  private waveTransitionTimer = 0;
  private waveBannerText = '';
  private waveBannerTimer = 0;
  private bossHpGhost = 0;
  private score = 0;
  private bestScore = 0;
  private kills = 0;
  private headshots = 0;
  private elapsedSeconds = 0;
  private defeatBeatTimer = 0;
  private soloRespawnTimer = 0;
  private killFeed: KillFeedEntry[] = [];
  private nextKillId = 1;
  private hudThrottle = 0;
  private attackTokensInUse = 0;

  // Input state
  private keys = new Set<string>();
  private mouseFireHeld = false;
  private mouseFireJustPressed = false;
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    try {
      const saved = window.localStorage.getItem(BEST_SCORE_KEY);
      if (saved) this.bestScore = Math.max(0, parseInt(saved, 10) || 0);
    } catch {
      this.bestScore = 0;
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: !navigator.webdriver,
      powerPreference: 'default',
    });
    this.isSoftwareGl = detectSoftwareGlFromContext(this.renderer.getContext());
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.88;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.25));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'fps-canvas');
    this.container.appendChild(this.renderer.domElement);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.renderer.setSize(w, h, false);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(68, w / h, 0.06, 460);
    this.scene.add(this.camera);

    this.tex = createTextureBundle(this.renderer.capabilities.getMaxAnisotropy());

    this.buildSkyAndLights();
    const preZaryaIdx = this.scene.children.length;
    this.buildTerrainAndCompound();
    this.buildAtmosphericDetails();
    this.buildBarrelsAndPickups();
    const zaryaObjs = this.scene.children.slice(preZaryaIdx);
    for (const obj of zaryaObjs) {
      this.scene.remove(obj);
      this.zaryaGroup.add(obj);
    }
    this.scene.add(this.zaryaGroup);
    this.zaryaHitMeshes = [...this.worldHitMeshes];
    this.buildPools();
    this.buildViewmodels();

    // Visible first-person tactical legs rig
    this.legsRig = buildPlayerLegs();
    this.legsRig.root.visible = false;
    this.scene.add(this.legsRig.root);

    // High-detail third-person Operator character rig (visible when toggling V -> 3P)
    this.operatorRig = buildPlayerOperatorRig(this.tex, OPERATOR_CLASSES[this.loadout.classId]);
    this.operatorRig.root.visible = false;
    this.scene.add(this.operatorRig.root);

    // Activate default map («Полигон «Рубеж»» 417 867 m²) & spawn vehicles
    this.setActiveMap(this.selectedMapId);

    // Spawn 2 allied AI squadmates only on Zarya waves
    if (this.activeMapId === 'zarya') {
      this.spawnAllies();
    }

    this.mpClient = this.createMultiplayerClient();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    if (this.activeMapId === 'zarya') {
      this.spawnWave(1, true);
    }
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.syncBodyState();
    this.emitHud(true);

    this.lastTime = performance.now();
    this.scheduleNext();
  }

  private buildSkyAndLights() {
    // Sun placed behind-and-left of spawn (south-west) so front vista is crisply lit with zero backlit glare!
    const sunDir = new THREE.Vector3(-0.56, 0.50, 0.66).normalize();

    // Non-glaring alpine daylight sky dome with strictly clamped brightness (<= 0.88) — zero HDR sun blinding!
    const skyGeo = new THREE.SphereGeometry(900, 48, 28);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenith: { value: new THREE.Color(0x3a6da6) },
        uMid: { value: new THREE.Color(0x6d99c7) },
        uHorizon: { value: new THREE.Color(0xa6bfd6) },
        uSunTint: { value: new THREE.Color(0xffe8cc) },
        uSunDir: { value: sunDir.clone() },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunTint;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;
        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.25, h));
          col = mix(col, uZenith, smoothstep(0.22, 0.82, h));
          // Very soft, gentle daylight warmth — capped strictly below bloom threshold (no glare!)
          float s = max(dot(d, uSunDir), 0.0);
          col += uSunTint * (pow(s, 8.0) * 0.14 + pow(s, 72.0) * 0.18);
          col = clamp(col, 0.0, 0.86);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyMesh);

    // Clean alpine blue-slate atmospheric haze
    this.scene.fog = new THREE.FogExp2(0x7c97b3, 0.0026);
    this.scene.background = new THREE.Color(0x5b82ab);

    // Ultra-lightweight 32x16 sky-to-ground PBR reflection map (2 KB, zero PMREM/RoomEnvironment render overhead)
    const envW = 32;
    const envH = 16;
    const envData = new Uint8Array(envW * envH * 4);
    for (let y = 0; y < envH; y++) {
      const v = y / (envH - 1); // 0 = bottom, 1 = top (DataTexture flipY = false default, or top/bottom smooth)
      const skyMix = Math.min(1, Math.max(0, v));
      const r = Math.round(58 + skyMix * 126);
      const g = Math.round(64 + skyMix * 136);
      const b = Math.round(62 + skyMix * 158);
      for (let x = 0; x < envW; x++) {
        const idx = (y * envW + x) * 4;
        envData[idx] = r;
        envData[idx + 1] = g;
        envData[idx + 2] = b;
        envData[idx + 3] = 255;
      }
    }
    const envTex = new THREE.DataTexture(envData, envW, envH, THREE.RGBAFormat);
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    envTex.colorSpace = THREE.SRGBColorSpace;
    envTex.magFilter = THREE.LinearFilter;
    envTex.minFilter = THREE.LinearFilter;
    envTex.needsUpdate = true;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.85;

    // Comfortable sky-to-ground bounce lighting
    const hemi = new THREE.HemisphereLight(0x7ea5cf, 0x3b342b, 0.88);
    hemi.position.set(0, 60, 0);
    this.scene.add(hemi);

    // Soft natural daylight key sun from south-west
    const sun = new THREE.DirectionalLight(0xffe8d1, 1.52);
    sun.position.copy(sunDir).multiplyScalar(86);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 175;
    const d = 48;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.035;
    this.scene.add(sun);

    // Gentle cool rim light defining silhouettes from opposite side
    const rim = new THREE.DirectionalLight(0x78a1cf, 0.68);
    rim.position.set(52, 26, -46);
    this.scene.add(rim);

    // Warm industrial work-lights inside West Bunker, East Hangar & Tower Porch
    const bunkerLamp = new THREE.PointLight(0xff9c3d, 18, 20, 2);
    bunkerLamp.position.set(-17.5, 3.6, -6);
    this.scene.add(bunkerLamp);

    const hangarLamp = new THREE.PointLight(0xffaa52, 22, 22, 2);
    hangarLamp.position.set(19.5, 4.6, -8);
    this.scene.add(hangarLamp);

    const towerLamp = new THREE.PointLight(0xff9430, 14, 16, 2);
    towerLamp.position.set(0, 3.6, -18.8);
    this.scene.add(towerLamp);
  }

  private buildTerrainAndCompound() {
    const castShadows = !this.isSoftwareGl;

    // 1. High-resolution normal-mapped alpine valley terrain (deep pine greens & cool granite peaks!)
    const segs = 112;
    const terGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segs, segs);
    terGeo.rotateX(-Math.PI / 2);
    const pos = terGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const colFlat = new THREE.Color(0x525148);
    const colMoss = new THREE.Color(0x283e21);
    const colRidge = new THREE.Color(0x555c63);
    const colSnowHint = new THREE.Color(0x7c868e);
    const colTmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const vy = groundHeightAt(vx, vz);
      pos.setY(i, vy);
      const dist = Math.hypot(vx, vz);
      if (dist < 62) colTmp.copy(colFlat);
      else if (vy < 14) colTmp.copy(colFlat).lerp(colMoss, Math.min(1, (dist - 62) / 30));
      else if (vy < 28) colTmp.copy(colMoss).lerp(colRidge, Math.min(1, (vy - 14) / 16));
      else colTmp.copy(colRidge).lerp(colSnowHint, Math.min(1, (vy - 28) / 18));
      colors[i * 3] = colTmp.r;
      colors[i * 3 + 1] = colTmp.g;
      colors[i * 3 + 2] = colTmp.b;
    }
    terGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terGeo.computeVertexNormals();
    const terrain = new THREE.Mesh(
      terGeo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: this.tex.terrainMap,
        normalMap: this.tex.terrainNormal,
        normalScale: new THREE.Vector2(1.4, 1.4),
        roughness: 0.96,
        metalness: 0.02,
      })
    );
    terrain.receiveShadow = true;
    this.scene.add(terrain);
    // Exclude 25,088-tri outer terrain from hitscan raycasts to eliminate per-shot stalls!

    // 2. Dark gritty compound asphalt & gravel service yard
    const yard = new THREE.Mesh(
      new THREE.PlaneGeometry(142, 134),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.tex.asphaltMap,
        normalMap: this.tex.asphaltNormal,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughness: 0.88,
        metalness: 0.05,
      })
    );
    yard.rotation.x = -Math.PI / 2;
    yard.position.set(0, 0.022, 4);
    yard.receiveShadow = true;
    this.scene.add(yard);
    this.worldHitMeshes.push(yard);

    // 3. Clean photorealistic wet-edge highway tarmac road + perimeter drivable loop roads
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.tex.roadDetailMap,
      normalMap: this.tex.roadDetailNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.84,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 82), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.045, 22);
    road.receiveShadow = true;
    this.scene.add(road);

    // Cross road connecting West Fuel Depot & East Logistics Yard
    const crossRoad = new THREE.Mesh(new THREE.PlaneGeometry(98, 7.6), roadMat);
    crossRoad.rotation.x = -Math.PI / 2;
    crossRoad.position.set(0, 0.041, 21.5);
    crossRoad.receiveShadow = true;
    this.scene.add(crossRoad);

    // North perimeter loop road linking Comms Outpost & Solar Farm
    const northLoop = new THREE.Mesh(new THREE.PlaneGeometry(96, 7.2), roadMat);
    northLoop.rotation.x = -Math.PI / 2;
    northLoop.position.set(0, 0.04, -34);
    northLoop.receiveShadow = true;
    this.scene.add(northLoop);

    for (const side of [-1, 1]) {
      const sideLoop = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 62), roadMat);
      sideLoop.rotation.x = -Math.PI / 2;
      sideLoop.position.set(side * 37.5, 0.042, -6);
      sideLoop.receiveShadow = true;
      this.scene.add(sideLoop);
    }

    // Road curb stones & shoulder markings
    const shoulderMat = new THREE.MeshBasicMaterial({ color: 0xcab998, transparent: true, opacity: 0.42 });
    const curbMat = new THREE.MeshStandardMaterial({ map: this.tex.concreteMap, color: 0x8d8a80, roughness: 0.92 });
    for (const side of [-1, 1]) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 58), shoulderMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(side * 3.85, 0.058, 16);
      this.scene.add(line);

      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 46), curbMat);
      curb.position.set(side * 4.5, 0.065, 22);
      curb.receiveShadow = true;
      this.scene.add(curb);
    }

    // Dashed yellow-cream road centerlines
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xd9c28c, transparent: true, opacity: 0.65 });
    for (let z = -6; z <= 42; z += 5.2) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 2.5), dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, 0.06, z);
      this.scene.add(dash);
    }

    // Glossy mirror-like dark rain puddle patches catching golden sky & tower reflections
    const puddleMat = new THREE.MeshStandardMaterial({
      color: 0x162433,
      alphaMap: this.tex.puddleAlphaMap,
      roughness: 0.04,
      metalness: 0.94,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const puddleSpots = [
      { x: -1.8, z: 16.5, rx: 2.5, rz: 1.7, rot: 0.3 },
      { x: 2.1, z: 6.8, rx: 3.1, rz: 1.8, rot: -0.4 },
      { x: -3.8, z: -9.5, rx: 2.6, rz: 2.0, rot: 0.2 },
    ];
    for (const pd of puddleSpots) {
      const pm = new THREE.Mesh(new THREE.CircleGeometry(1, 24), puddleMat);
      pm.rotation.x = -Math.PI / 2;
      pm.rotation.z = pd.rot;
      pm.scale.set(pd.rx, pd.rz, 1);
      pm.position.set(pd.x, 0.064, pd.z);
      this.scene.add(pm);
    }

    // Tower plaza pad
    const concreteMat = new THREE.MeshStandardMaterial({
      map: this.tex.concreteMap,
      normalMap: this.tex.concreteNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughness: 0.9,
      metalness: 0.04,
    });
    const towerPad = new THREE.Mesh(new THREE.BoxGeometry(18, 0.08, 15), concreteMat);
    towerPad.position.set(0, 0.04, -23.5);
    towerPad.receiveShadow = true;
    this.scene.add(towerPad);

    // Signature Radar Tower
    this.towerRig = buildRadarTower(this.tex, castShadows);
    this.towerRig.group.position.set(0, 0, -24);
    this.scene.add(this.towerRig.group);
    this.towerRig.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) this.worldHitMeshes.push(obj);
    });

    const bunkerMat = new THREE.MeshStandardMaterial({
      map: this.tex.concreteMap,
      normalMap: this.tex.concreteNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      color: 0x8e8d86,
      roughness: 0.88,
      metalness: 0.06,
    });
    const crateMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.tex.crateMap,
      normalMap: this.tex.crateNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.82,
      metalness: 0.06,
    });
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.tex.rockMap,
      normalMap: this.tex.rockNormal,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.94,
      metalness: 0.04,
    });

    // Build all colliders
    for (const c of MAP_COLLIDERS) {
      if (c.kind === 'tower' || c.id === 'tower-buttress-l' || c.id === 'tower-buttress-r') continue;
      const w = c.maxX - c.minX;
      const h = c.maxY - c.minY;
      const d = c.maxZ - c.minZ;
      const cx = (c.minX + c.maxX) / 2;
      const cz = (c.minZ + c.maxZ) / 2;

      if (c.kind === 'container') {
        const style = CONTAINER_STYLES[c.id] || { color: 0x4b5944, label: '01' };
        const cont = buildShippingContainer(this.tex, w, h, d, style.color, style.label, castShadows);
        cont.position.set(cx, c.minY, cz);
        this.scene.add(cont);
        cont.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) this.worldHitMeshes.push(o);
        });
      } else if (c.kind === 'sandbag') {
        const wall = buildSandbagWall(this.tex, Math.max(w, d), castShadows);
        wall.position.set(cx, 0, cz);
        if (d > w) wall.rotation.y = Math.PI / 2;
        this.scene.add(wall);
        wall.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) this.worldHitMeshes.push(o);
        });
      } else if (c.kind === 'concrete' && c.isLowCover) {
        const jb = buildJerseyBarrier(this.tex, Math.max(w, d), castShadows);
        jb.position.set(cx, 0, cz);
        if (d > w) jb.rotation.y = Math.PI / 2;
        this.scene.add(jb);
        jb.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) this.worldHitMeshes.push(o);
        });
      } else if (c.kind === 'crate') {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), crateMat);
        mesh.position.set(cx, c.minY + h / 2, cz);
        mesh.castShadow = castShadows;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
        this.worldHitMeshes.push(mesh);
      } else if (c.kind === 'tank') {
        const tank = buildFuelStorageTank(this.tex, d, castShadows);
        tank.position.set(cx, 0, cz);
        this.scene.add(tank);
        tank.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) this.worldHitMeshes.push(o);
        });
      } else if (c.kind === 'solar') {
        const panel = buildSolarPanelArray(this.tex, castShadows);
        panel.position.set(cx, 0, cz);
        this.scene.add(panel);
        panel.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) this.worldHitMeshes.push(o);
        });
      } else if (c.kind === 'rock') {
        // High-subdivision organically displaced granite boulder (no low-poly facets!)
        const rockGeo = new THREE.IcosahedronGeometry(1, 3);
        const rp = rockGeo.attributes.position as THREE.BufferAttribute;
        for (let vi = 0; vi < rp.count; vi++) {
          const rx = rp.getX(vi);
          const ry = rp.getY(vi);
          const rz = rp.getZ(vi);
          const disp = 0.86 + 0.16 * Math.sin(rx * 3.8 + cx) * Math.cos(ry * 4.1 + cz) + 0.08 * Math.sin(rz * 6.2);
          rp.setXYZ(vi, rx * disp, ry * disp, rz * disp);
        }
        rockGeo.computeVertexNormals();
        const rock = new THREE.Mesh(rockGeo, rockMat);
        rock.scale.set(w * 0.54, h * 0.62, d * 0.54);
        rock.position.set(cx, h * 0.34, cz);
        rock.rotation.set(0.15, cx * 0.4, cz * 0.12);
        rock.castShadow = castShadows;
        rock.receiveShadow = true;
        this.scene.add(rock);
        this.worldHitMeshes.push(rock);
      } else {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), c.kind === 'bunker' ? bunkerMat : concreteMat);
        mesh.position.set(cx, c.minY + h / 2, cz);
        mesh.castShadow = castShadows;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
        this.worldHitMeshes.push(mesh);
      }
    }

    // Architectural Bunker & Hangar roofs, recessed glowing windows, I-beam ribs, HVAC units & hazard curbs
    const darkSteel = new THREE.MeshStandardMaterial({
      color: 0x22272c,
      normalMap: this.tex.metalNormal,
      roughness: 0.42,
      metalness: 0.8,
    });
    const litWindowMat = new THREE.MeshStandardMaterial({
      map: this.tex.windowFacadeMap,
      roughness: 0.12,
      metalness: 0.82,
      emissive: 0x5c3716,
      emissiveIntensity: 0.45,
    });
    const hazardCurbMat = new THREE.MeshStandardMaterial({ map: this.tex.hazardStripeMap, roughness: 0.6 });

    const bunkerRoof = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.55, 14.8), concreteMat);
    bunkerRoof.position.set(-17.8, 4.42, -6);
    bunkerRoof.castShadow = castShadows;
    bunkerRoof.receiveShadow = true;
    this.scene.add(bunkerRoof);
    const bunkerCoping = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.22, 15.1), darkSteel);
    bunkerCoping.position.set(-17.8, 4.74, -6);
    this.scene.add(bunkerCoping);
    const bunkerCurb = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.36, 14.6), hazardCurbMat);
    bunkerCurb.position.set(-17.8, 0.18, -6);
    this.scene.add(bunkerCurb);
    // West bunker industrial windows & vertical steel buttresses facing courtyard (+X) and south (+Z)
    for (const wz of [-10.2, -6.0, -1.8]) {
      const bWin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 2.2), litWindowMat);
      bWin.position.set(-11.75, 2.85, wz);
      this.scene.add(bWin);
    }
    const bFrontWin = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.1, 0.2), litWindowMat);
    bFrontWin.position.set(-17.8, 2.85, 1.12);
    this.scene.add(bFrontWin);
    for (const bx of [-21.5, -17.8, -14.1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.4, 0.36), darkSteel);
      col.position.set(bx, 2.2, 1.15);
      this.scene.add(col);
    }
    // Bunker rooftop HVAC & exhaust stack
    const vent = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.85, 1.9), darkSteel);
    vent.position.set(-19, 5.15, -9);
    const vent2 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.65, 2.1), darkSteel);
    vent2.position.set(-15.6, 5.05, -3.5);
    const flue = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 2.4, 10), darkSteel);
    flue.position.set(-20.6, 5.8, -4.5);
    this.scene.add(vent, vent2, flue);

    const hangarRoof = new THREE.Mesh(
      new THREE.BoxGeometry(12.6, 0.5, 16.8),
      new THREE.MeshStandardMaterial({
        color: 0x353f46,
        map: this.tex.corrugatedMap,
        normalMap: this.tex.corrugatedNormal,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughness: 0.48,
        metalness: 0.72,
      })
    );
    hangarRoof.position.set(19.6, 6.0, -8);
    hangarRoof.castShadow = castShadows;
    hangarRoof.receiveShadow = true;
    this.scene.add(hangarRoof);
    const hangarCoping = new THREE.Mesh(new THREE.BoxGeometry(12.9, 0.26, 17.1), darkSteel);
    hangarCoping.position.set(19.6, 6.32, -8);
    this.scene.add(hangarCoping);
    // Hangar architectural windows facing road (+Z) and courtyard (-X) + steel ribs
    const hWinFront = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.35, 0.24), litWindowMat);
    hWinFront.position.set(19.6, 4.35, 0.28);
    this.scene.add(hWinFront);
    for (const hz of [-12.5, -8.0, -3.5]) {
      const hw = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.3, 2.8), litWindowMat);
      hw.position.set(13.45, 4.35, hz);
      this.scene.add(hw);
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.9, 0.34), darkSteel);
      rib.position.set(13.42, 2.95, hz - 1.9);
      this.scene.add(rib);
    }
    const hHvac = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.0, 2.2), darkSteel);
    hHvac.position.set(20.4, 6.82, -10.5);
    const hPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 2.8, 10), darkSteel);
    hPipe.position.set(17.5, 7.6, -5.0);
    this.scene.add(hHvac, hPipe);

    // Guard booth roof & glowing reflective window
    const boothRoof = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.3, 4.2), darkSteel);
    boothRoof.position.set(9.5, 3.15, 31.0);
    boothRoof.castShadow = castShadows;
    this.scene.add(boothRoof);
    const boothWin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 0.14), litWindowMat);
    boothWin.position.set(7.76, 1.85, 31.0);
    boothWin.rotation.y = Math.PI / 2;
    this.scene.add(boothWin);

    for (const lp of LAMP_POSTS) {
      const lamp = buildLampPost(castShadows);
      lamp.position.set(lp.x, 0, lp.z);
      lamp.rotation.y = lp.rotY;
      this.scene.add(lamp);
    }

    this.buildPerimeterFence();
    this.buildPineForest();
    this.buildGrassAndPerimeterRocks(rockMat);

    // Two-half CTF boundary line & team flag bases (shown only in multiplayer CTF mode)
    this.twoHalfDividerGroup = buildTwoHalfDivider();
    this.twoHalfDividerGroup.visible = false;
    this.scene.add(this.twoHalfDividerGroup);

    this.flagRigs = {
      alpha: buildFlagBaseAndFlag('alpha'),
      bravo: buildFlagBaseAndFlag('bravo'),
    };
    for (const team of ['alpha', 'bravo'] as const) {
      const base = FLAG_BASES[team];
      const rig = this.flagRigs[team];
      rig.baseGroup.position.set(base.x, groundHeightAt(base.x, base.z), base.z);
      rig.flagGroup.position.set(base.x, groundHeightAt(base.x, base.z), base.z);
      rig.baseGroup.visible = false;
      rig.flagGroup.visible = false;
      this.scene.add(rig.baseGroup);
      this.scene.add(rig.flagGroup);
    }
  }

  private buildAtmosphericDetails() {
    // 1. Drifting high-altitude golden-hour sunlit cloud wisps
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xc0cfde,
      map: this.tex.cloudMap,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 12; i++) {
      const cm = new THREE.Mesh(new THREE.PlaneGeometry(78 + (i % 4) * 20, 32 + (i % 3) * 10), cloudMat);
      cm.position.set(-150 + i * 28, 68 + (i % 3) * 10, -100 + (i % 4) * 38);
      cm.rotation.x = Math.PI / 2;
      this.scene.add(cm);
      this.cloudMeshes.push(cm);
    }

    // 2. Overhead power cables connecting Radar Tower to Bunker & Hangar (kept clear of spawn camera/HUD)
    const wireMat = new THREE.LineBasicMaterial({ color: 0x222628 });
    const addCable = (a: THREE.Vector3, b: THREE.Vector3, sag: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const p = new THREE.Vector3().lerpVectors(a, b, t);
        p.y -= Math.sin(t * Math.PI) * sag;
        pts.push(p);
      }
      this.scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
    };
    addCable(new THREE.Vector3(-4.2, 8.2, -22), new THREE.Vector3(-17.8, 4.7, -11), 1.4);
    addCable(new THREE.Vector3(4.2, 8.2, -22), new THREE.Vector3(19.0, 6.2, -13), 1.6);
    addCable(new THREE.Vector3(-11.8, 4.5, -1), new THREE.Vector3(-7.2, 6.0, 7), 0.9);
    addCable(new THREE.Vector3(13.2, 5.8, -3), new THREE.Vector3(7.2, 6.0, -1), 0.9);

    // 3. Hazard steel bollards flanking the main Radar Tower road entrance
    const bollardMat = new THREE.MeshStandardMaterial({
      map: this.tex.hazardStripeMap,
      roughness: 0.45,
      metalness: 0.35,
    });
    const bollardGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.92, 10);
    for (const bx of [-5.2, -4.4, 4.4, 5.2]) {
      const b = new THREE.Mesh(bollardGeo, bollardMat);
      b.position.set(bx, 0.46, 1.8);
      this.scene.add(b);
    }

    // 4. Drifting golden sunlight dust motes / pollen across courtyard
    const dustCount = 120;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 62;
      dustPos[i * 3 + 1] = 0.6 + Math.random() * 8.5;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 62;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xffdf9e,
      size: 0.12,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dustPoints);
  }

  private buildPerimeterFence() {
    const postCount = 44;
    const postGeo = new THREE.CylinderGeometry(0.08, 0.09, 2.5, 6);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x565b5c, roughness: 0.55, metalness: 0.65 });
    const postInst = new THREE.InstancedMesh(postGeo, postMat, postCount);
    const railGeo = new THREE.BoxGeometry(6.9, 0.07, 0.07);
    const railInst = new THREE.InstancedMesh(railGeo, postMat, postCount);

    const radius = 78.5;
    for (let i = 0; i < postCount; i++) {
      const a = (i / postCount) * Math.PI * 2;
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      const y = groundHeightAt(x, z);
      this._v1.set(x, y + 1.25, z);
      this._q1.identity();
      this._s1.set(1, 1, 1);
      this._m1.compose(this._v1, this._q1, this._s1);
      postInst.setMatrixAt(i, this._m1);

      const na = ((i + 1) / postCount) * Math.PI * 2;
      const nx = Math.cos(na) * radius;
      const nz = Math.sin(na) * radius;
      const ny = groundHeightAt(nx, nz);
      this._v1.set((x + nx) / 2, (y + ny) / 2 + 2.25, (z + nz) / 2);
      this._euler.set(0, -Math.atan2(nz - z, nx - x), 0);
      this._q1.setFromEuler(this._euler);
      this._m1.compose(this._v1, this._q1, this._s1);
      railInst.setMatrixAt(i, this._m1);
    }
    postInst.instanceMatrix.needsUpdate = true;
    railInst.instanceMatrix.needsUpdate = true;
    postInst.computeBoundingSphere();
    railInst.computeBoundingSphere();
    this.scene.add(postInst, railInst);
  }

  private buildPineForest() {
    const positions: { x: number; z: number; s: number; rot: number; tint: number }[] = [];
    let seed = 9182;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < 225; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = 76 + rand() * 76;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      if (z > 55 && Math.abs(x) < 14) continue;
      positions.push({ x, z, s: 0.82 + rand() * 0.92, rot: rand() * Math.PI * 2, tint: 0.72 + rand() * 0.44 });
    }

    const count = positions.length;
    const trunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.18, 0.42, 8.6, 10),
      new THREE.MeshStandardMaterial({
        map: this.tex.barkMap,
        normalMap: this.tex.barkNormal,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughness: 0.95,
      }),
      count
    );

    // Sculpted irregular 3D volumetric spruce tiers (NO flat 2D paper cutouts!)
    const makeRuffledTierGeo = (radius: number, height: number, radialSegs: number, phase: number) => {
      const geo = new THREE.ConeGeometry(radius, height, radialSegs, 3);
      const attr = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        const vx = attr.getX(i);
        const vy = attr.getY(i);
        const vz = attr.getZ(i);
        const r = Math.hypot(vx, vz);
        if (r > 0.05) {
          const ang = Math.atan2(vz, vx);
          const ruffle = 0.82 + 0.24 * Math.sin(ang * 5 + phase) + 0.14 * Math.cos(ang * 3 - vy * 1.4);
          attr.setX(i, vx * ruffle);
          attr.setZ(i, vz * ruffle);
          attr.setY(i, vy - 0.18 * (r / radius) * Math.abs(Math.sin(ang * 4 + phase)));
        }
      }
      geo.computeVertexNormals();
      return geo;
    };

    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      normalMap: this.tex.terrainNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.92,
      metalness: 0.02,
      flatShading: false,
    });

    const tiers = [
      { geo: makeRuffledTierGeo(3.1, 3.8, 12, 0.3), y: 3.3, col: new THREE.Color(0x162b17) },
      { geo: makeRuffledTierGeo(2.65, 3.6, 12, 1.4), y: 4.8, col: new THREE.Color(0x1d381d) },
      { geo: makeRuffledTierGeo(2.15, 3.2, 11, 2.6), y: 6.3, col: new THREE.Color(0x254523) },
      { geo: makeRuffledTierGeo(1.62, 2.8, 10, 3.9), y: 7.7, col: new THREE.Color(0x2f5429) },
      { geo: makeRuffledTierGeo(1.05, 2.4, 9, 5.1), y: 9.0, col: new THREE.Color(0x3a6330) },
    ];

    const tierInsts = tiers.map((t) => new THREE.InstancedMesh(t.geo, foliageMat, count));
    const tintColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const p = positions[i];
      const y = groundHeightAt(p.x, p.z);
      this._euler.set(0, p.rot, 0);
      this._q1.setFromEuler(this._euler);
      this._s1.set(p.s, p.s, p.s);

      this._v1.set(p.x, y + 3.9 * p.s, p.z);
      this._m1.compose(this._v1, this._q1, this._s1);
      trunkInst.setMatrixAt(i, this._m1);

      for (let ti = 0; ti < tiers.length; ti++) {
        this._euler.set(0, p.rot + ti * 0.72, 0);
        this._q1.setFromEuler(this._euler);
        this._v1.set(p.x, y + tiers[ti].y * p.s, p.z);
        this._m1.compose(this._v1, this._q1, this._s1);
        tierInsts[ti].setMatrixAt(i, this._m1);
        tintColor.copy(tiers[ti].col).multiplyScalar(p.tint);
        tierInsts[ti].setColorAt(i, tintColor);
      }
    }

    for (const inst of [trunkInst, ...tierInsts]) {
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      this.scene.add(inst);
    }
  }

  private buildGrassAndPerimeterRocks(rockMat: THREE.MeshStandardMaterial) {
    let seed = 4242;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // Instanced low grass tufts pushed cleanly away from asphalt/gravel vehicle shoulders
    const grassCount = 260;
    const tuftGeo = new THREE.ConeGeometry(0.24, 0.34, 5);
    tuftGeo.translate(0, 0.17, 0);
    const tuftMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.01 });
    const grassInst = new THREE.InstancedMesh(tuftGeo, tuftMat, grassCount);
    const gCols = [new THREE.Color(0x2d4421), new THREE.Color(0x3a5228), new THREE.Color(0x4f5a30)];
    let gi = 0;
    for (let i = 0; i < grassCount; i++) {
      let x = 0;
      let z = 0;
      if (i < 64) {
        // Outer field shoulder tufts kept clear of road apron & parked cars
        const side = i % 2 === 0 ? -1 : 1;
        x = side * (16.5 + rand() * 8.0);
        z = -18 + rand() * 64;
      } else {
        const a = rand() * Math.PI * 2;
        const dist = 48 + rand() * 52;
        x = Math.cos(a) * dist;
        z = Math.sin(a) * dist;
      }
      const y = groundHeightAt(x, z);
      this._euler.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25);
      this._q1.setFromEuler(this._euler);
      const sc = 0.7 + rand() * 1.15;
      this._s1.set(sc * (0.9 + rand() * 0.6), sc, sc * (0.9 + rand() * 0.6));
      this._v1.set(x, y - 0.05, z);
      this._m1.compose(this._v1, this._q1, this._s1);
      grassInst.setMatrixAt(gi, this._m1);
      grassInst.setColorAt(gi, gCols[Math.floor(rand() * gCols.length)]);
      gi++;
    }
    grassInst.instanceMatrix.needsUpdate = true;
    if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
    grassInst.computeBoundingSphere();
    this.scene.add(grassInst);

    // Scattered alpine granite boulders around foothills & compound edges
    const boulderGeo = new THREE.IcosahedronGeometry(1, 2);
    const bp = boulderGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bp.count; i++) {
      const vx = bp.getX(i);
      const vy = bp.getY(i);
      const vz = bp.getZ(i);
      const d = 0.85 + 0.18 * Math.sin(vx * 3.4 + vy * 2.8) * Math.cos(vz * 4.1);
      bp.setXYZ(i, vx * d, vy * d * 0.72, vz * d);
    }
    boulderGeo.computeVertexNormals();
    const rockCount = 44;
    const rockInst = new THREE.InstancedMesh(boulderGeo, rockMat, rockCount);
    for (let i = 0; i < rockCount; i++) {
      const a = rand() * Math.PI * 2;
      const dist = 56 + rand() * 58;
      const x = Math.cos(a) * dist;
      const z = Math.sin(a) * dist;
      const y = groundHeightAt(x, z);
      const s = 0.8 + rand() * 2.1;
      this._euler.set(rand() * 0.6, rand() * Math.PI * 2, rand() * 0.6);
      this._q1.setFromEuler(this._euler);
      this._s1.set(s * (0.9 + rand() * 0.4), s * 0.75, s);
      this._v1.set(x, y + s * 0.18, z);
      this._m1.compose(this._v1, this._q1, this._s1);
      rockInst.setMatrixAt(i, this._m1);
    }
    rockInst.instanceMatrix.needsUpdate = true;
    rockInst.computeBoundingSphere();
    this.scene.add(rockInst);
  }

  private get activeColliders(): AABB[] {
    return this.activeMapId === 'rubezh' ? RUBEZH_COLLIDERS : MAP_COLLIDERS;
  }

  private groundAt(x: number, z: number): number {
    return groundHeightAtForMap(x, z, this.activeMapId);
  }

  private surfaceAt(x: number, z: number): SurfaceType {
    return this.activeMapId === 'rubezh' ? getRubezhSurfaceAt(x, z) : 'asphalt';
  }

  private createFreshDominationState(): DominationHudState {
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

  setSelectedMap(mapId: MapId) {
    this.selectedMapId = mapId;
    if (this.phase === 'title' && this.activeMapId !== mapId) {
      this.setActiveMap(mapId);
      this.emitHud(true);
    }
  }

  private clearVehicles() {
    for (const vh of this.vehicles) {
      this.scene.remove(vh.rig.group);
      this.disposeObjectResources(vh.rig.group);
    }
    this.vehicles = [];
    this.activeVehicle = null;
    this.nearbyVehicle = null;
    this._vehicleObstacles.length = 0;
  }

  private rebuildVehiclesForMap(mapId: MapId) {
    this.clearVehicles();
    const castShadows = !this.isSoftwareGl;
    const defs = mapId === 'rubezh' ? RUBEZH_VEHICLE_DEFS : VEHICLE_DEFS;
    for (const vd of defs) {
      const rig = buildCivilianVehicle(vd, this.tex, castShadows);
      const gy = groundHeightAtForMap(vd.x, vd.z, mapId);
      rig.group.position.set(vd.x, gy, vd.z);
      rig.group.rotation.y = vd.yaw;
      this.scene.add(rig.group);
      this.vehicles.push({
        def: vd,
        rig,
        x: vd.x,
        z: vd.z,
        yaw: vd.yaw,
        speed: 0,
        steerAngle: 0,
        targetX: vd.x,
        targetZ: vd.z,
        targetYaw: vd.yaw,
        targetSpeed: 0,
        targetSteerAngle: 0,
        driverId: null,
        remoteAudioTimer: 0,
        wheelSpin: 0,
        suspPitch: 0,
        suspRoll: 0,
        hitCooldown: 0,
      });
    }
    this.syncVehicleObstacles();
  }

  private setActiveMap(mapId: MapId) {
    const isRubezh = mapId === 'rubezh';
    this.activeMapId = mapId;
    this.zaryaGroup.visible = !isRubezh;

    if (isRubezh) {
      if (!this.largeMapRig) {
        this.largeMapRig = buildRubezhMap(this.tex, !this.isSoftwareGl);
        this.scene.add(this.largeMapRig.group);
      }
      this.largeMapRig.group.visible = true;
      this.worldHitMeshes = this.largeMapRig.hitMeshes;
      this.camera.far = 1400;
      this.camera.updateProjectionMatrix();
      this.scene.fog = new THREE.FogExp2(0xa4bcd4, 0.00105);
      if (!this.dominationState) this.dominationState = this.createFreshDominationState();
    } else {
      if (this.largeMapRig) {
        this.largeMapRig.group.visible = false;
      }
      this.worldHitMeshes = this.zaryaHitMeshes;
      this.camera.far = 460;
      this.camera.updateProjectionMatrix();
      this.scene.fog = new THREE.FogExp2(0x7c97b3, 0.0026);
    }

    this.rebuildVehiclesForMap(mapId);
  }

  private clearSoloDominationBots() {
    for (const b of this.soloDominationBots) {
      this.scene.remove(b.rig.root);
      const sm = b.rig.badgeSprite.material as THREE.SpriteMaterial;
      sm.map?.dispose();
      sm.dispose();
      this.disposeObjectResources(b.rig.root);
    }
    this.soloDominationBots = [];
    this._domBotHitMap.clear();
  }

  private spawnSoloDominationBots() {
    this.clearSoloDominationBots();
    const alphaNames = ['СОКОЛ-1', 'СОКОЛ-2', 'БАРС-3', 'КЕДР-4', 'ВОЛГА-5'];
    const bravoNames = ['ЯСТРЕБ-1', 'ВОРОН-2', 'ГРОЗА-3', 'ШКВАЛ-4', 'КОБРА-5', 'ТИТАН-6', 'ФАНТОМ-7'];
    const weapons: WeaponId[] = ['rifle', 'smg', 'rifle', 'sniper', 'shotgun', 'rifle', 'smg'];

    const spawnTeam = (team: TeamId, names: string[]) => {
      const spawns = RUBEZH_TEAM_SPAWNS[team];
      names.forEach((name, idx) => {
        const sp = spawns[idx % spawns.length];
        const sx = sp.x + (idx - 2) * 3.2;
        const sz = sp.z + (team === 'alpha' ? -8 : 8) + (idx % 2) * 3;
        const sy = this.groundAt(sx, sz);
        const wId = weapons[idx % weapons.length];
        const cls = OPERATOR_CLASSES[wId === 'sniper' ? 'sniper' : wId === 'smg' ? 'scout' : 'assault'];
        const maxHp = 105;
        const rig = buildRemotePlayerRig(this.tex, cls, !this.isSoftwareGl, name, maxHp, maxHp);
        setOperatorTeamColor(rig, team, TEAM_COLORS[team].hex);
        rig.setWeaponVariant(wId);
        rig.updateBadge(name, maxHp, maxHp, TEAM_COLORS[team].hex);
        rig.root.position.set(sx, sy, sz);
        rig.root.rotation.y = sp.yaw;
        this.scene.add(rig.root);
        this.soloDominationBots.push({
          id: `${team}-bot-${idx}`,
          name,
          team,
          weaponId: wId,
          rig,
          x: sx,
          y: sy,
          z: sz,
          yaw: sp.yaw,
          aimPitch: 0,
          hp: maxHp,
          maxHp,
          alive: true,
          respawnTimer: 0,
          goalPointIdx: (idx + (team === 'alpha' ? 1 : 2)) % RUBEZH_CONTROL_POINTS.length,
          stridePhase: Math.random() * 6,
          footstepAccum: 0,
          fireCooldown: 0.4 + Math.random() * 0.6,
          recoilKick: 0,
          fireStanceTimer: 0,
          moveSpeed: 0,
          strafeAngle: 0,
          idleSeed: Math.random() * 10,
          hitFlashTimer: 0,
        });
      });
    };

    spawnTeam('alpha', alphaNames);
    spawnTeam('bravo', bravoNames);
  }

  private handleDominationEvent(ev: DominationEvent) {
    const friendly = ev.team !== null && ev.team === (this.localPlayerTeam ?? 'alpha');
    if (ev.kind === 'captured') {
      this.waveBannerText = `ТОЧКА ${ev.pointLabel} (${ev.pointName}) — ${ev.team === 'alpha' ? 'АЛЬФА' : 'БРАВО'}`;
      this.waveBannerTimer = 2.4;
      this.audio.playCaptureChime(friendly);
      this.pushKillFeed(`ЗАХВАТ ${ev.pointLabel} · ${ev.team === 'alpha' ? 'АЛЬФА' : 'БРАВО'}`, false, false, friendly);
    } else if (ev.kind === 'neutralized') {
      this.waveBannerText = `ТОЧКА ${ev.pointLabel} НЕЙТРАЛИЗОВАНА`;
      this.waveBannerTimer = 1.8;
    } else if (ev.kind === 'victory') {
      const winName = ev.winnerTeam === 'alpha' ? 'АЛЬФА' : 'БРАВО';
      this.waveBannerText = `ПОБЕДА КОМАНДЫ ${winName}!`;
      this.waveBannerTimer = 4.5;
      this.audio.playOutcome(ev.winnerTeam === (this.localPlayerTeam ?? 'alpha'));
    }
  }

  private updateSoloDomination(dt: number) {
    if (!this.dominationState) return;
    if (this.dominationState.winnerTeam) return;

    const pts = this.dominationState.points;
    const occupants = [
      { team: (this.localPlayerTeam ?? 'alpha') as TeamId, x: this.playerX, z: this.playerZ, alive: this.hp > 0 },
      ...this.soloDominationBots.map((b) => ({ team: b.team, x: b.x, z: b.z, alive: b.alive })),
    ];

    const domRes = stepDominationPoints(pts, this.dominationState.tickets, occupants, dt);
    for (const ev of domRes.events) {
      this.handleDominationEvent(ev);
    }
    if (this.dominationState.tickets.alpha <= 0 || this.dominationState.tickets.bravo <= 0) {
      const winnerTeam: TeamId = this.dominationState.tickets.alpha <= 0 ? 'bravo' : 'alpha';
      this.dominationState.winnerTeam = winnerTeam;
      this.handleDominationEvent({
        kind: 'victory',
        pointId: 'match',
        pointLabel: winnerTeam === 'alpha' ? 'А' : 'Б',
        pointName: winnerTeam === 'alpha' ? 'ПОБЕДА АЛЬФА' : 'ПОБЕДА БРАВО',
        team: winnerTeam,
        tickets: { alpha: Math.ceil(this.dominationState.tickets.alpha), bravo: Math.ceil(this.dominationState.tickets.bravo) },
        winnerTeam,
      });
      if (winnerTeam === 'alpha') {
        this.phase = 'victory';
        this.saveBestScore();
      } else {
        this.phase = 'defeat';
      }
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.syncBodyState();
      this.emitHud(true);
      return;
    }

    // Update each Alpha/Bravo tactical bot
    for (let i = 0; i < this.soloDominationBots.length; i++) {
      const b = this.soloDominationBots[i];
      if (!b.alive) {
        b.respawnTimer -= dt;
        if (b.respawnTimer <= 0) {
          const spPool = RUBEZH_TEAM_SPAWNS[b.team];
          const sp = spPool[Math.floor(Math.random() * spPool.length)];
          b.x = sp.x + (Math.random() - 0.5) * 14;
          b.z = sp.z + (Math.random() - 0.5) * 10;
          b.y = this.groundAt(b.x, b.z);
          b.hp = b.maxHp;
          b.alive = true;
          b.rig.root.visible = true;
          b.rig.updateBadge(b.name, b.hp, b.maxHp, TEAM_COLORS[b.team].hex);
        }
        continue;
      }

      if (b.hitFlashTimer > 0) {
        b.hitFlashTimer -= dt;
        if (b.hitFlashTimer <= 0) {
          b.rig.armorMat.emissive.setHex(0x000000);
          b.rig.armorMat.emissiveIntensity = 0;
        }
      }

      // Find nearest enemy (bot or player for Bravo)
      let targetX = 0;
      let targetY = 0;
      let targetZ = 0;
      let targetDist = Infinity;
      let targetBot: typeof b | null = null;
      let targetIsPlayer = false;

      if (b.team === 'bravo' && this.hp > 0) {
        const dp = Math.hypot(this.playerX - b.x, this.playerZ - b.z);
        if (dp < 68 && hasLineOfSight(this._v1.set(b.x, b.y + 1.5, b.z), this._v2.set(this.playerX, this.playerY + 1.35, this.playerZ), this.activeColliders)) {
          targetDist = dp;
          targetX = this.playerX;
          targetY = this.playerY + 1.3;
          targetZ = this.playerZ;
          targetIsPlayer = true;
        }
      }
      for (let j = 0; j < this.soloDominationBots.length; j++) {
        const o = this.soloDominationBots[j];
        if (!o.alive || o.team === b.team) continue;
        const d = Math.hypot(o.x - b.x, o.z - b.z);
        if (d < Math.min(targetDist, 64)) {
          if (hasLineOfSight(this._v1.set(b.x, b.y + 1.5, b.z), this._v2.set(o.x, o.y + 1.35, o.z), this.activeColliders)) {
            targetDist = d;
            targetX = o.x;
            targetY = o.y + 1.3;
            targetZ = o.z;
            targetBot = o;
            targetIsPlayer = false;
          }
        }
      }

      // Pick control point objective if currently owned by own team
      let goalPt = pts[b.goalPointIdx];
      if (!goalPt || (goalPt.owner === b.team && !goalPt.contested && Math.hypot(goalPt.x - b.x, goalPt.z - b.z) < 12)) {
        const candidates = pts
          .map((p, idx) => ({ p, idx, score: (p.owner !== b.team ? -90 : 60) + Math.hypot(p.x - b.x, p.z - b.z) * 0.4 }))
          .sort((a, c) => a.score - c.score);
        b.goalPointIdx = candidates[Math.floor(Math.random() * Math.min(2, candidates.length))].idx;
        goalPt = pts[b.goalPointIdx];
      }

      const toGoalX = goalPt.x - b.x + Math.cos(i * 1.9) * 4.5;
      const toGoalZ = goalPt.z - b.z + Math.sin(i * 1.9) * 4.5;
      const goalDist = Math.hypot(toGoalX, toGoalZ);

      let moveX = 0;
      let moveZ = 0;
      const engaging = targetDist < 58;
      if (goalDist > 6.5 && (!engaging || targetDist > 28)) {
        moveX = toGoalX / goalDist;
        moveZ = toGoalZ / goalDist;
      } else if (engaging) {
        const perpX = -(targetZ - b.z) / Math.max(1, targetDist);
        const perpZ = (targetX - b.x) / Math.max(1, targetDist);
        const sign = Math.sin(this.totalTime * 1.1 + b.idleSeed) > 0 ? 1 : -1;
        moveX = perpX * sign * 0.72;
        moveZ = perpZ * sign * 0.72;
      }

      const ml = Math.hypot(moveX, moveZ);
      let instSpeed = 0;
      if (ml > 0.05) {
        moveX /= ml;
        moveZ /= ml;
        const speed = engaging ? 4.4 : 6.0;
        const wRes = resolveCircleCollisions(b.x + moveX * speed * dt, b.z + moveZ * speed * dt, 0.56, b.y, this.activeColliders, 9999);
        const clamped = clampToMapBounds(wRes.x, wRes.z, 'rubezh');
        const step = Math.hypot(clamped.x - b.x, clamped.z - b.z);
        instSpeed = dt > 0.0001 ? Math.min(8, step / dt) : 0;
        b.x = clamped.x;
        b.z = clamped.z;
        b.y = this.groundAt(b.x, b.z);
        b.stridePhase += step * 2.6;
        b.footstepAccum += step;
        if (b.footstepAccum >= 1.75) {
          b.footstepAccum = 0;
          this.audio.playRemoteFootstep(b.x, b.y + 0.1, b.z, speed > 5.0, false, this.surfaceAt(b.x, b.z));
        }
      }
      b.moveSpeed = expDamp(b.moveSpeed, instSpeed, 12, dt);

      const desiredYaw = engaging
        ? Math.atan2(b.x - targetX, b.z - targetZ)
        : ml > 0.1
        ? Math.atan2(-moveX, -moveZ)
        : b.yaw;
      const yawDiff = Math.atan2(Math.sin(desiredYaw - b.yaw), Math.cos(desiredYaw - b.yaw));
      b.yaw += yawDiff * (1 - Math.exp(-10 * dt));
      b.aimPitch = engaging ? Math.atan2(targetY - (b.y + 1.5), Math.max(1, targetDist)) : 0;
      b.recoilKick = expDamp(b.recoilKick, 0, 14, dt);
      if (b.fireStanceTimer > 0) b.fireStanceTimer = Math.max(0, b.fireStanceTimer - dt);

      const pose = computeHumanoidPose({
        time: this.totalTime,
        stridePhase: b.stridePhase,
        moveSpeed: b.moveSpeed,
        strafeAngle: 0,
        pitch: b.aimPitch,
        crouching: false,
        sliding: false,
        sprinting: !engaging && b.moveSpeed > 4.6,
        superSprinting: false,
        ads: engaging || b.fireStanceTimer > 0,
        firing: b.fireStanceTimer > 0,
        reloadProgress: 0,
        recoilKick: b.recoilKick,
        weaponKind: b.weaponId === 'sniper' ? 'sniper' : b.weaponId === 'shotgun' ? 'heavy_cannon' : 'rifle',
        idleSeed: b.idleSeed,
      });

      this.applyHumanoidPose(
        b.rig.torsoGroup,
        b.rig.headGroup,
        b.rig.leftHip,
        b.rig.rightHip,
        b.rig.leftKnee,
        b.rig.rightKnee,
        b.rig.leftAnkle,
        b.rig.rightAnkle,
        b.rig.rightShoulder,
        b.rig.rightElbow,
        b.rig.leftShoulder,
        b.rig.leftElbow,
        b.rig.weaponPivot,
        pose,
        dt,
        15
      );
      b.rig.root.position.set(b.x, b.y, b.z);
      b.rig.root.rotation.y = b.yaw;

      b.fireCooldown -= dt;
      if (engaging && b.fireCooldown <= 0) {
        b.fireCooldown = b.weaponId === 'sniper' ? 1.55 : b.weaponId === 'smg' ? 0.28 : 0.44 + Math.random() * 0.25;
        b.recoilKick = 0.85;
        b.fireStanceTimer = 0.7;
        const mPos = this._v1.set(b.x - Math.sin(b.yaw) * 0.65, b.y + 1.48, b.z - Math.cos(b.yaw) * 0.65);
        const endPos = this._v2.set(
          targetX + (Math.random() - 0.5) * 0.9,
          targetY + (Math.random() - 0.5) * 0.5,
          targetZ + (Math.random() - 0.5) * 0.9
        );
        this.spawnTracer(mPos, endPos, b.team === 'alpha' ? 0x60a5fa : 0xf87171, 0.06);
        this.audio.playRemoteWeaponShot(mPos.x, mPos.y, mPos.z, b.weaponId);

        const hitChance = Math.max(0.18, 0.62 - targetDist * 0.008);
        if (Math.random() < hitChance) {
          const dmg = b.weaponId === 'sniper' ? 28 : 11;
          if (targetIsPlayer) {
            this.applyPlayerDamage(Math.round(dmg * 0.55));
          } else if (targetBot) {
            targetBot.hp -= dmg;
            targetBot.hitFlashTimer = 0.12;
            targetBot.rig.armorMat.emissive.setHex(0xffffff);
            targetBot.rig.armorMat.emissiveIntensity = 0.45;
            if (targetBot.hp <= 0) {
              targetBot.alive = false;
              targetBot.respawnTimer = 4.2;
              targetBot.rig.root.visible = false;
              this.pushKillFeed(`${b.name} → ${targetBot.name}`, false, false, b.team === 'alpha');
            } else {
              targetBot.rig.updateBadge(targetBot.name, targetBot.hp, targetBot.maxHp, TEAM_COLORS[targetBot.team].hex);
            }
          }
        }
      }
    }
  }

  private buildBarrelsAndPickups() {
    const castShadows = !this.isSoftwareGl;
    const barrelHitGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.12, 8);
    const barrelHitMat = new THREE.MeshBasicMaterial({ visible: false });
    for (const bd of BARREL_DEFS) {
      const group = buildFuelBarrel(this.tex, castShadows);
      group.position.set(bd.x, 0, bd.z);
      this.scene.add(group);
      const hitMesh = new THREE.Mesh(barrelHitGeo, barrelHitMat);
      hitMesh.position.y = 0.56;
      hitMesh.userData = { barrelId: bd.id };
      group.add(hitMesh);
      this.barrels.push({ id: bd.id, x: bd.x, z: bd.z, hp: 35, exploded: false, group, hitMesh });
    }

    for (const pd of PICKUP_DEFS) {
      const { group, floatPart } = buildPickupMesh(pd, this.tex);
      group.position.set(pd.x, 0, pd.z);
      this.scene.add(group);
      this.pickups.push({
        id: pd.id,
        kind: pd.kind,
        x: pd.x,
        z: pd.z,
        group,
        floatPart,
        respawnTimer: 0,
        active: true,
      });
    }

    // Physical world weapon pickups!
    for (const wp of WEAPON_PICKUPS) {
      const { group, floatPart } = buildWorldWeaponPickup(wp.weaponId, this.tex);
      group.position.set(wp.x, 0, wp.z);
      this.scene.add(group);
      this.weaponPickups.push({
        id: wp.id,
        weaponId: wp.weaponId,
        x: wp.x,
        z: wp.z,
        group,
        floatPart,
        collected: false,
      });
    }
  }

  private buildPools() {
    this.particleInst = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.55, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      MAX_PARTICLES
    );
    this.particleInst.frustumCulled = false;
    this.particleInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false, x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0,
        life: 0, maxLife: 1, scale: 0, gravity: 9.8, color: new THREE.Color(0xffffff),
      });
      this._m1.makeTranslation(0, -100, 0);
      this.particleInst.setMatrixAt(i, this._m1);
      this.particleInst.setColorAt(i, this._whiteColor);
    }
    this.particleInst.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleInst);

    const tGeo = new THREE.BoxGeometry(0.025, 0.025, 1);
    for (let i = 0; i < MAX_TRACERS; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe4a0, transparent: true, opacity: 0, depthWrite: false });
      const mesh = new THREE.Mesh(tGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.tracers.push({ mesh, mat, life: 0, maxLife: 0.09 });
    }

    this.shockwaveRing = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 1.0, 32),
      new THREE.MeshBasicMaterial({ color: 0xffa63a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    );
    this.shockwaveRing.rotation.x = -Math.PI / 2;
    this.shockwaveRing.visible = false;
    this.scene.add(this.shockwaveRing);
  }

  private buildViewmodels() {
    this.weaponAnchor.position.set(0.21, -0.165, -0.44);
    this.camera.add(this.weaponAnchor);

    this.viewmodels = {
      rifle: buildRifleViewmodel(this.tex),
      shotgun: buildShotgunViewmodel(this.tex),
      sniper: buildSniperViewmodel(this.tex),
      smg: buildSmgViewmodel(this.tex),
      launcher: buildLauncherViewmodel(this.tex),
    };

    (Object.keys(this.viewmodels) as WeaponId[]).forEach((id) => {
      const vm = this.viewmodels[id];
      // Remove per-weapon PointLights and share ONE single muzzleLight on weaponAnchor (cuts GPU shader lights!)
      if (vm.muzzleLight.parent) vm.muzzleLight.parent.remove(vm.muzzleLight);
      vm.group.visible = id === 'rifle';
      this.weaponAnchor.add(vm.group);
    });

    this.sharedMuzzleLight = new THREE.PointLight(0xffb558, 0, 11, 2);
    this.sharedMuzzleLight.position.set(0, 0.04, -0.78);
    this.weaponAnchor.add(this.sharedMuzzleLight);

    this.activeVm = this.viewmodels.rifle;
    this.weaponAnchor.visible = false;
  }

  private spawnParticles(
    x: number, y: number, z: number,
    count: number, speed: number, colorHex: number,
    scale = 0.09, maxLife = 0.45, gravity = 12
  ) {
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      slot.active = true;
      slot.x = x; slot.y = y; slot.z = z;
      const theta = Math.random() * Math.PI * 2;
      const elev = Math.random() * 0.9 + 0.1;
      const spd = speed * (0.4 + Math.random() * 0.8);
      slot.vx = Math.cos(theta) * spd;
      slot.vy = Math.sin(elev) * spd;
      slot.vz = Math.sin(theta) * spd;
      slot.life = maxLife * (0.65 + Math.random() * 0.5);
      slot.maxLife = slot.life;
      slot.scale = scale * (0.65 + Math.random() * 0.7);
      slot.gravity = gravity;
      slot.color.setHex(colorHex);
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number, duration = 0.08) {
    const slot = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % MAX_TRACERS;
    const dist = Math.max(0.2, start.distanceTo(end));
    slot.mesh.position.copy(start).add(end).multiplyScalar(0.5);
    slot.mesh.lookAt(end);
    slot.mesh.scale.set(1, 1, dist);
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.85;
    slot.mesh.visible = true;
    slot.life = duration;
    slot.maxLife = duration;
  }

  private disposeObjectResources(root: THREE.Object3D) {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry && mesh.geometry !== this.grenadeGeo && !mesh.geometry.userData?.shared) {
        mesh.geometry.dispose();
      }
      if (mesh.material && mesh.material !== this.grenadeMat) {
        if (Array.isArray(mesh.material)) {
          for (const m of mesh.material) {
            if (!m.userData?.shared) m.dispose();
          }
        } else if (!mesh.material.userData?.shared) {
          mesh.material.dispose();
        }
      }
    });
  }

  private clearPendingTimeouts() {
    for (const id of this.pendingTimeouts) {
      window.clearTimeout(id);
    }
    this.pendingTimeouts.clear();
  }

  private syncVehicleObstacles() {
    this._vehicleObstacles.length = 0;
    for (const vh of this.vehicles) {
      this._vehicleObstacles.push({
        id: vh.def.id,
        x: vh.x,
        z: vh.z,
        yaw: vh.yaw,
        halfW: vh.def.halfW,
        halfL: vh.def.halfL,
        height: vh.def.kind === 'suv' ? 1.82 : 1.58,
      });
    }
  }

  private acquireEnemyRig(arch: EnemyArchetype): EnemyRig {
    const bucket = this.enemyRigPool.get(arch);
    if (bucket && bucket.length > 0) {
      const rig = bucket.pop()!;
      rig.root.visible = true;
      rig.root.position.set(0, 0, 0);
      rig.root.rotation.set(0, 0, 0);
      rig.bodyPivot.position.set(0, 0, 0);
      rig.bodyPivot.rotation.set(0, 0, 0);
      rig.torsoGroup.position.set(0, 0.88, 0);
      rig.torsoGroup.rotation.set(0, 0, 0);
      rig.headGroup.rotation.set(0, 0, 0);
      rig.leftLeg.position.y = 0.88;
      rig.rightLeg.position.y = 0.88;
      rig.leftLeg.rotation.set(0, 0, 0);
      rig.rightLeg.rotation.set(0, 0, 0);
      rig.leftKnee.rotation.set(0, 0, 0);
      rig.rightKnee.rotation.set(0, 0, 0);
      rig.leftAnkle.rotation.set(0, 0, 0);
      rig.rightAnkle.rotation.set(0, 0, 0);
      rig.rightShoulder.rotation.set(0, 0, 0);
      rig.rightElbow.rotation.set(0, 0, 0);
      rig.leftShoulder.rotation.set(0, 0, 0);
      rig.leftElbow.rotation.set(0, 0, 0);
      rig.gunPivot.position.set(-0.18, 0.49, 0.41);
      rig.gunPivot.rotation.set(0, 0, 0);
      rig.telegraphMat.opacity = 0;
      rig.visorMat.emissiveIntensity = rig.isBoss ? 1.85 : 1.1;
      for (let i = 0; i < rig.flashMaterials.length; i++) {
        const mat = rig.flashMaterials[i];
        if (i === 2) {
          mat.emissive.setHex(rig.accentColor);
          mat.emissiveIntensity = rig.isBoss ? 0.9 : 0.55;
        } else {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      }
      return rig;
    }
    return buildEnemyModel(arch, this.tex, !this.isSoftwareGl);
  }

  private clearEnemies(disposePool = false) {
    for (const e of this.enemies) {
      this.scene.remove(e.rig.root);
      if (disposePool) {
        this.disposeObjectResources(e.rig.root);
      } else {
        e.rig.root.visible = false;
        let bucket = this.enemyRigPool.get(e.archetype);
        if (!bucket) {
          bucket = [];
          this.enemyRigPool.set(e.archetype, bucket);
        }
        bucket.push(e.rig);
      }
    }
    this.enemies = [];
    this.attackTokensInUse = 0;
    if (disposePool) {
      for (const bucket of this.enemyRigPool.values()) {
        for (const rig of bucket) {
          this.disposeObjectResources(rig.root);
        }
      }
      this.enemyRigPool.clear();
    }
  }

  private clearAllies() {
    for (const a of this.allies) {
      this.scene.remove(a.rig.root);
      this.disposeObjectResources(a.rig.root);
    }
    this.allies = [];
  }

  private clearRemotePlayers() {
    for (const rp of this.remotePlayers.values()) {
      this.scene.remove(rp.rig.root);
      const sm = rp.rig.badgeSprite.material as THREE.SpriteMaterial;
      sm.map?.dispose();
      sm.dispose();
      this.disposeObjectResources(rp.rig.root);
    }
    this.remotePlayers.clear();
  }

  private syncCtfWorldVisibility() {
    const showCtf = this.multiplayerMode && this.multiplayerModeKind === 'ctf';
    if (this.twoHalfDividerGroup) {
      this.twoHalfDividerGroup.visible = showCtf;
    }
    if (this.flagRigs) {
      for (const t of ['alpha', 'bravo'] as const) {
        this.flagRigs[t].baseGroup.visible = showCtf;
        if (!showCtf) this.flagRigs[t].flagGroup.visible = false;
      }
    }
  }

  private applyCtfState(ctf: CtfHudState | null) {
    this.ctfState = ctf;
    this.syncCtfWorldVisibility();
    if (!ctf || !this.multiplayerMode || this.multiplayerModeKind !== 'ctf') {
      if (this.operatorRig) setOperatorCarriedFlag(this.operatorRig, null);
      for (const rp of this.remotePlayers.values()) {
        rp.carryingFlag = null;
        setOperatorCarriedFlag(rp.rig, null);
      }
      return;
    }

    for (const team of ['alpha', 'bravo'] as const) {
      const fs = ctf.flags[team];
      const rig = this.flagRigs[team];
      if (!fs || !rig) continue;
      if (fs.status === 'carried') {
        rig.flagGroup.visible = false;
      } else {
        rig.flagGroup.visible = true;
        rig.flagGroup.position.set(fs.x, groundHeightAt(fs.x, fs.z), fs.z);
      }
    }

    const localCarried: TeamId | null =
      ctf.flags.alpha.status === 'carried' && ctf.flags.alpha.carrierId === this.localPlayerId
        ? 'alpha'
        : ctf.flags.bravo.status === 'carried' && ctf.flags.bravo.carrierId === this.localPlayerId
        ? 'bravo'
        : null;
    setOperatorCarriedFlag(this.operatorRig, localCarried);

    for (const rp of this.remotePlayers.values()) {
      const rpCarried: TeamId | null =
        ctf.flags.alpha.status === 'carried' && ctf.flags.alpha.carrierId === rp.id
          ? 'alpha'
          : ctf.flags.bravo.status === 'carried' && ctf.flags.bravo.carrierId === rp.id
          ? 'bravo'
          : null;
      rp.carryingFlag = rpCarried;
      setOperatorCarriedFlag(rp.rig, rpCarried);
    }
  }

  private createMultiplayerClient(): MultiplayerClient {
    return new MultiplayerClient({
      onWelcome: (payload, isReconnect) => {
        if (isReconnect && this.multiplayerMode) {
          this.applyMultiplayerWelcome(payload, false);
        }
      },
      onPlayerJoined: (p) => {
        if (!this.multiplayerMode || p.id === this.localPlayerId) return;
        this.upsertRemotePlayer(p, true);
        const teamTag = this.multiplayerModeKind === 'ctf' || this.multiplayerModeKind === 'domination' ? ` [${TEAM_COLORS[p.team].name}]` : '';
        this.waveBannerText = `В БОЙ ВОШЁЛ: ${p.name}${teamTag}`;
        this.waveBannerTimer = 2.0;
        this.emitHud(true);
      },
      onPlayerLeft: (playerId) => {
        const rp = this.remotePlayers.get(playerId);
        if (!rp) return;
        this.scene.remove(rp.rig.root);
        const sm = rp.rig.badgeSprite.material as THREE.SpriteMaterial;
        sm.map?.dispose();
        sm.dispose();
        this.disposeObjectResources(rp.rig.root);
        this.remotePlayers.delete(playerId);
        this.emitHud(true);
      },
      onPlayerState: (p) => {
        if (!this.multiplayerMode || p.id === this.localPlayerId) return;
        this.upsertRemotePlayer(p, false);
      },
      onPlayerShot: (msg) => {
        if (!this.multiplayerMode || msg.shooterId === this.localPlayerId) return;
        if (!msg.muzzle || !msg.end) return;
        const start = this._v1.set(msg.muzzle.x, msg.muzzle.y, msg.muzzle.z);
        const end = this._v2.set(msg.end.x, msg.end.y, msg.end.z);
        const shooter = this.remotePlayers.get(msg.shooterId);
        if (shooter) {
          if (shooter.weaponId !== msg.weaponId) {
            shooter.weaponId = msg.weaponId;
            shooter.rig.setWeaponVariant(msg.weaponId);
          }
          shooter.recoilKick = Math.min(1.2, shooter.recoilKick + (msg.weaponId === 'sniper' || msg.weaponId === 'launcher' ? 1.15 : 0.92));
          shooter.fireStanceTimer = 0.85;
          // 100% facing sync on shot: snap shooter yaw/pitch straight to the true firing direction
          const sdx = end.x - shooter.x;
          const sdy = end.y - (shooter.y + 1.48);
          const sdz = end.z - shooter.z;
          const shDist = Math.hypot(sdx, sdz);
          const fallbackYaw = shDist > 0.05 ? Math.atan2(-sdx, -sdz) : shooter.yaw;
          const rawYaw = typeof msg.yaw === 'number' && Number.isFinite(msg.yaw) ? msg.yaw : fallbackYaw;
          const shotYaw = Math.atan2(Math.sin(rawYaw), Math.cos(rawYaw));
          const shotPitch =
            typeof msg.pitch === 'number' && Number.isFinite(msg.pitch)
              ? THREE.MathUtils.clamp(msg.pitch, -1.42, 1.42)
              : shDist > 0.05
              ? THREE.MathUtils.clamp(Math.atan2(sdy, shDist), -1.42, 1.42)
              : shooter.pitch;
          shooter.yaw = shotYaw;
          shooter.targetYaw = shotYaw;
          shooter.pitch = shotPitch;
          shooter.targetPitch = shotPitch;
          if (shooter.alive && !shooter.vehicleId && shooter.rig.root.visible) {
            shooter.rig.root.quaternion.setFromAxisAngle(this._upAxis, shotYaw);
            shooter.rig.torsoGroup.rotation.y = 0;
            shooter.rig.root.updateMatrixWorld(true);
            shooter.rig.muzzleNode.getWorldPosition(this._v3);
            // Only anchor tracer to visual muzzle if muzzle is genuinely on the firing side (never through the back)
            const fx = -Math.sin(shotYaw);
            const fz = -Math.cos(shotYaw);
            const shotDirLen = Math.max(0.001, Math.hypot(end.x - shooter.x, end.z - shooter.z));
            const dot = ((end.x - shooter.x) * fx + (end.z - shooter.z) * fz) / shotDirLen;
            if (dot > 0.35) {
              start.copy(this._v3);
            }
          }
        }
        if (msg.weaponId === 'launcher') {
          if (this.projectiles.length >= 16) {
            const oldest = this.projectiles.shift();
            if (oldest) this.scene.remove(oldest.mesh);
          }
          let vx = 0;
          let vy = 0;
          let vz = 0;
          if (msg.velocity && Number.isFinite(msg.velocity.x) && Number.isFinite(msg.velocity.y) && Number.isFinite(msg.velocity.z)) {
            vx = msg.velocity.x;
            vy = msg.velocity.y;
            vz = msg.velocity.z;
          } else {
            const dir = this._v3.subVectors(end, start);
            if (dir.lengthSq() > 0.0001) dir.normalize();
            else dir.set(0, 0, -1);
            vx = dir.x * 38;
            vy = dir.y * 38 + 2.2;
            vz = dir.z * 38;
          }
          const mesh = buildRocketProjectileMesh();
          mesh.position.copy(start);
          mesh.lookAt(start.x + vx, start.y + vy, start.z + vz);
          this.scene.add(mesh);
          this.projectiles.push({
            mesh,
            x: start.x,
            y: start.y,
            z: start.z,
            vx,
            vy,
            vz,
            life: 3.5,
            splashRadius: 7.4,
            damage: 0,
            isVisualOnly: true,
            shooterId: msg.shooterId,
          });
          // Unmistakable backblast & launch flash on opponent RPG!
          this.spawnParticles(start.x, start.y, start.z, 10, 4.2, 0xffaa44, 0.09, 0.28, 2);
          this.spawnParticles(start.x, start.y, start.z, 8, 3.0, 0xd8cfc0, 0.14, 0.45, 0.8);
        } else {
          const color = msg.weaponId === 'sniper' ? 0x9ceeff : 0xffaa44;
          this.spawnTracer(start, end, color, msg.weaponId === 'sniper' ? 0.14 : 0.08);
          this.spawnParticles(start.x, start.y, start.z, 2, 2.0, 0xffd078, 0.025, 0.14, 4);
        }
        this.audio.playRemoteWeaponShot(start.x, start.y, start.z, msg.weaponId);
      },
      onPlayerExplosion: (msg) => {
        if (!this.multiplayerMode || msg.shooterId === this.localPlayerId || !msg.origin) return;
        const ox = msg.origin.x;
        const oy = msg.origin.y;
        const oz = msg.origin.z;
        // Remove matching remote rocket immediately so it never flies past its own blast!
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
          const pr = this.projectiles[i];
          if (pr.isVisualOnly && (pr.shooterId === msg.shooterId || Math.hypot(pr.x - ox, pr.z - oz) < 9)) {
            this.scene.remove(pr.mesh);
            this.projectiles.splice(i, 1);
            break;
          }
        }
        this.spawnExplosionVfx(ox, oy, oz);
        this.audio.playRemoteExplosion(ox, oy, oz);
        const dist = Math.hypot(ox - this.playerX, oz - this.playerZ);
        if (dist < 28) {
          this.trauma = Math.min(1, this.trauma + (1 - dist / 28) * 0.72);
        }
      },
      onVehicleState: (vs) => {
        if (!this.multiplayerMode) return;
        this.applyRemoteVehicleState(vs);
      },
      onPlayerDamaged: (ev) => {
        if (!this.multiplayerMode) return;
        this.handleMultiplayerDamageEvent(ev, false);
      },
      onPlayerKilled: (ev) => {
        if (!this.multiplayerMode) return;
        this.handleMultiplayerDamageEvent(ev, true);
      },
      onPlayerRespawned: (p) => {
        if (!this.multiplayerMode) return;
        if (p.id === this.localPlayerId) {
          this.localPlayerAlive = true;
          this.localPlayerRespawnAt = 0;
          this.playerX = p.x;
          this.playerY = p.y;
          this.playerZ = p.z;
          this.playerYaw = p.yaw;
          this.playerPitch = 0;
          this.playerVy = 0;
          this.hp = p.maxHp;
          this.maxHp = p.maxHp;
          this.hpGhost = p.maxHp;
          this.activeVehicle = null;
          this.applyPerspectiveVisibility();
          this.ammoState = {
            rifle: { mag: WEAPONS.rifle.magSize, reserve: WEAPONS.rifle.reserveStart },
            shotgun: { mag: WEAPONS.shotgun.magSize, reserve: WEAPONS.shotgun.reserveStart },
            sniper: { mag: WEAPONS.sniper.magSize, reserve: WEAPONS.sniper.reserveStart },
            smg: { mag: WEAPONS.smg.magSize, reserve: WEAPONS.smg.reserveStart },
            launcher: { mag: WEAPONS.launcher.magSize, reserve: WEAPONS.launcher.reserveStart },
          };
          this.waveBannerText = 'ВОЗРОЖДЕНИЕ';
          this.waveBannerTimer = 1.6;
          this.emitHud(true);
          return;
        }
        const rp = this.remotePlayers.get(p.id);
        if (rp) {
          rp.x = p.x;
          rp.y = p.y;
          rp.z = p.z;
          rp.targetX = p.x;
          rp.targetY = p.y;
          rp.targetZ = p.z;
          rp.yaw = p.yaw;
          rp.targetYaw = p.yaw;
          rp.team = p.team;
          rp.vehicleId = null;
          rp.hp = p.maxHp;
          rp.maxHp = p.maxHp;
          rp.alive = true;
          rp.rig.root.visible = true;
          rp.rig.root.position.set(rp.x, rp.y, rp.z);
          rp.rig.root.rotation.y = rp.yaw;
          const badgeAccent = this.multiplayerModeKind === 'ctf' || this.multiplayerModeKind === 'domination' ? TEAM_COLORS[rp.team].hex : OPERATOR_CLASSES[rp.classId].accent;
          rp.rig.updateBadge(rp.name, rp.hp, rp.maxHp, badgeAccent);
        } else {
          this.upsertRemotePlayer(p, true);
        }
        this.emitHud(true);
      },
      onCtfState: (ctf) => {
        if (!this.multiplayerMode) return;
        this.applyCtfState(ctf);
        this.emitHud(false);
      },
      onCtfEvent: (ev) => {
        if (!this.multiplayerMode) return;
        const flagTeamName = TEAM_COLORS[ev.flagTeam].name;
        if (ev.kind === 'pickup') {
          this.waveBannerText = `${ev.actorName} ЗАХВАТИЛ ФЛАГ ${flagTeamName}!`;
          this.waveBannerTimer = 2.2;
          this.audio.playPickup(false);
        } else if (ev.kind === 'drop') {
          this.waveBannerText = `ФЛАГ ${flagTeamName} СБРОШЕН`;
          this.waveBannerTimer = 1.8;
        } else if (ev.kind === 'return') {
          this.waveBannerText = `ФЛАГ ${flagTeamName} ВОЗВРАЩЁН НА БАЗУ`;
          this.waveBannerTimer = 2.0;
          this.audio.playPickup(true);
        } else if (ev.kind === 'capture') {
          this.waveBannerText = `${ev.actorName} ДОСТАВИЛ ФЛАГ · ${ev.scores.alpha}:${ev.scores.bravo}`;
          this.waveBannerTimer = 2.6;
          this.audio.playKillConfirm();
          this.pushKillFeed(`ЗАХВАТ ФЛАГА · ${ev.actorName}`, false, false, false);
        } else if (ev.kind === 'victory') {
          const winTeam = ev.winnerTeam ? TEAM_COLORS[ev.winnerTeam].name : '';
          this.waveBannerText = `ПОБЕДА КОМАНДЫ ${winTeam}! (${ev.scores.alpha}:${ev.scores.bravo})`;
          this.waveBannerTimer = 4.5;
          this.audio.playOutcome(ev.winnerTeam === this.localPlayerTeam);
          this.pushKillFeed(`ПОБЕДА ${winTeam}!`, false, false, true);
        }
        this.emitHud(true);
      },
      onDominationState: (domination) => {
        if (!this.multiplayerMode) return;
        this.dominationState = domination;
        this.emitHud(false);
      },
      onDominationEvent: (ev) => {
        if (!this.multiplayerMode) return;
        this.handleDominationEvent(ev);
        this.emitHud(true);
      },
    });
  }

  private upsertRemotePlayer(p: MultiplayerPlayerState, snapImmediate: boolean) {
    let rp = this.remotePlayers.get(p.id);
    const cls = OPERATOR_CLASSES[p.classId] ?? OPERATOR_CLASSES.assault;
    const isTeamMode = this.multiplayerModeKind === 'ctf' || this.multiplayerModeKind === 'domination';
    const badgeAccent = isTeamMode ? TEAM_COLORS[p.team].hex : cls.accent;
    const carriedFlag: TeamId | null =
      this.ctfState?.flags.alpha.status === 'carried' && this.ctfState.flags.alpha.carrierId === p.id
        ? 'alpha'
        : this.ctfState?.flags.bravo.status === 'carried' && this.ctfState.flags.bravo.carrierId === p.id
        ? 'bravo'
        : null;

    if (!rp) {
      const rig = buildRemotePlayerRig(this.tex, cls, !this.isSoftwareGl, p.name, p.hp, p.maxHp);
      setOperatorTeamColor(rig, isTeamMode ? p.team : null, cls.accent);
      setOperatorCarriedFlag(rig, carriedFlag);
      rig.setWeaponVariant(p.weaponId);
      rig.updateBadge(p.name, p.hp, p.maxHp, badgeAccent);
      rig.root.position.set(p.x, p.y, p.z);
      rig.root.rotation.y = p.yaw;
      rig.root.visible = p.alive;
      this.scene.add(rig.root);
      rp = {
        id: p.id,
        name: p.name,
        team: p.team,
        classId: p.classId,
        weaponId: p.weaponId,
        rig,
        x: p.x,
        y: p.y,
        z: p.z,
        yaw: p.yaw,
        pitch: p.pitch,
        targetX: p.x,
        targetY: p.y,
        targetZ: p.z,
        targetYaw: p.yaw,
        targetPitch: p.pitch,
        crouching: p.crouching,
        sliding: p.sliding,
        sprinting: p.sprinting,
        superSprinting: p.superSprinting,
        ads: Boolean(p.ads),
        reloading: Boolean(p.reloading),
        lean: Number(p.lean ?? 0),
        targetLean: Number(p.lean ?? 0),
        recoilKick: 0,
        fireStanceTimer: 0,
        reloadProgress: 0,
        vx: 0,
        vz: 0,
        lastPacketAtMs: performance.now(),
        moveSpeed: 0,
        strafeAngle: 0,
        idleSeed: Math.random() * 10,
        vehicleId: p.vehicleId ?? null,
        hp: p.hp,
        maxHp: p.maxHp,
        alive: p.alive,
        kills: p.kills,
        deaths: p.deaths,
        score: p.score,
        carryingFlag: carriedFlag,
        stridePhase: 0,
        footstepDistAccum: 0,
        hitFlashTimer: 0,
        lastBadgeHp: p.hp,
        lastBadgeName: p.name,
      };
      this.remotePlayers.set(p.id, rp);
      return;
    }

    const nowMs = performance.now();
    const pktDt = Math.max(0.016, Math.min(0.25, (nowMs - rp.lastPacketAtMs) / 1000));
    const dxPkt = p.x - rp.targetX;
    const dzPkt = p.z - rp.targetZ;
    const teamChanged = rp.team !== p.team;
    const weaponChanged = rp.weaponId !== p.weaponId;
    rp.name = p.name;
    rp.team = p.team;
    rp.weaponId = p.weaponId;
    if (weaponChanged) {
      rp.rig.setWeaponVariant(p.weaponId);
    }
    const normPktYaw = Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw));
    rp.targetX = p.x;
    rp.targetY = p.y;
    rp.targetZ = p.z;
    rp.targetYaw = normPktYaw;
    rp.targetPitch = p.pitch;
    rp.lastPacketAtMs = nowMs;
    if (snapImmediate || Math.hypot(dxPkt, dzPkt) > 4.0) {
      rp.x = p.x;
      rp.y = p.y;
      rp.z = p.z;
      rp.yaw = normPktYaw;
      rp.pitch = p.pitch;
      rp.vx = 0;
      rp.vz = 0;
    } else {
      rp.vx = THREE.MathUtils.clamp(dxPkt / pktDt, -10, 10);
      rp.vz = THREE.MathUtils.clamp(dzPkt / pktDt, -10, 10);
    }
    rp.crouching = p.crouching;
    rp.sliding = p.sliding;
    rp.sprinting = p.sprinting;
    rp.superSprinting = p.superSprinting;
    rp.ads = Boolean(p.ads);
    rp.reloading = Boolean(p.reloading);
    rp.targetLean = Math.max(-1, Math.min(1, Number(p.lean ?? 0) || 0));
    rp.vehicleId = p.vehicleId ?? null;
    rp.hp = p.hp;
    rp.maxHp = p.maxHp;
    rp.alive = p.alive;
    rp.kills = p.kills;
    rp.deaths = p.deaths;
    rp.score = p.score;
    rp.carryingFlag = carriedFlag;
    setOperatorCarriedFlag(rp.rig, carriedFlag);
    if (teamChanged) {
      setOperatorTeamColor(rp.rig, this.multiplayerModeKind === 'ctf' || this.multiplayerModeKind === 'domination' ? p.team : null, cls.accent);
    }
    rp.rig.root.visible = p.alive;
    if (rp.lastBadgeHp !== p.hp || rp.lastBadgeName !== p.name || teamChanged) {
      rp.lastBadgeHp = p.hp;
      rp.lastBadgeName = p.name;
      rp.rig.updateBadge(rp.name, rp.hp, rp.maxHp, badgeAccent);
    }
  }

  private handleMultiplayerDamageEvent(ev: MultiplayerDamageEvent, killed: boolean) {
    if (ev.attackerId === this.localPlayerId) {
      this.localMpKills = ev.killerKills;
      this.localMpScore = ev.killerScore;
      this.kills = ev.killerKills;
      this.score = ev.killerScore;
      if (killed && ev.targetPlayerId !== this.localPlayerId) {
        this.audio.playKillConfirm();
        this.callbacks.onHitmarker(ev.isHead, true);
      } else if (!killed) {
        this.audio.playHitmarker(ev.isHead);
      }
    } else {
      const attacker = this.remotePlayers.get(ev.attackerId);
      if (attacker) {
        attacker.kills = ev.killerKills;
        attacker.score = ev.killerScore;
      }
    }

    if (ev.targetPlayerId === this.localPlayerId) {
      this.hp = Math.max(0, ev.hp);
      this.damageTaken += ev.damage;
      this.trauma = Math.min(1, this.trauma + Math.min(0.65, ev.damage / 28));
      this.audio.playPlayerHurt();
      this.callbacks.onDamageTaken();
      if (killed) {
        this.localPlayerAlive = false;
        this.localPlayerRespawnAt = ev.respawnAt || Date.now() + 2500;
        this.localMpDeaths = ev.victimDeaths;
        if (this.activeVehicle) {
          this.activeVehicle.rig.setDriverArmsVisible(false, this.activeVehicle.steerAngle);
          this.activeVehicle.driverId = null;
          this.activeVehicle = null;
          this.restoreOperatorRigDefaults();
          this.cameraMode = this.savedCameraModeBeforeCar;
          this.inspectFront = false;
        }
        this.ads = false;
        this.leanTarget = 0;
        this.leanAmount = 0;
        this.sprinting = false;
        this.superSprinting = false;
        this.superSprintLatch = false;
        this.mouseFireHeld = false;
        this.weaponAnchor.visible = false;
        this.operatorRig.root.visible = false;
        this.audio.updateCarEngine(0, false);
      }
    } else {
      const victim = this.remotePlayers.get(ev.targetPlayerId);
      if (victim) {
        victim.hp = Math.max(0, ev.hp);
        victim.deaths = ev.victimDeaths;
        victim.hitFlashTimer = 0.08;
        for (const mat of victim.rig.flashMaterials) {
          mat.emissive.copy(this._whiteColor);
          mat.emissiveIntensity = 0.85;
        }
        const badgeAccent = this.multiplayerModeKind === 'ctf' || this.multiplayerModeKind === 'domination' ? TEAM_COLORS[victim.team].hex : OPERATOR_CLASSES[victim.classId].accent;
        victim.rig.updateBadge(victim.name, victim.hp, victim.maxHp, badgeAccent);
        if (killed) {
          victim.alive = false;
          victim.rig.root.visible = false;
          this.spawnParticles(victim.x, victim.y + 1.2, victim.z, 18, 6.5, ev.isHead ? 0xffc83d : 0xd94834, 0.11, 0.55, 13);
        }
      }
    }

    if (killed) {
      this.pushKillFeed(`${ev.killerName} → ${ev.victimName}`, ev.isHead, ev.explosion, false);
    }
    this.emitHud(true);
  }

  private applyHumanoidPose(
    torsoGroup: THREE.Group,
    headGroup: THREE.Group,
    leftHip: THREE.Object3D,
    rightHip: THREE.Object3D,
    leftKnee: THREE.Object3D,
    rightKnee: THREE.Object3D,
    leftAnkle: THREE.Group,
    rightAnkle: THREE.Group,
    rightShoulder: THREE.Group,
    rightElbow: THREE.Group,
    leftShoulder: THREE.Group,
    leftElbow: THREE.Group,
    weaponPivot: THREE.Group,
    pose: HumanoidPose,
    dt: number,
    rate = 16,
    widthScale = 1
  ) {
    const legRate = rate;
    const armRate = rate + 4;
    const hipY = expDamp(torsoGroup.position.y, pose.torsoY, legRate, dt);
    torsoGroup.position.x = expDamp(torsoGroup.position.x, pose.torsoPosX, legRate, dt);
    torsoGroup.position.y = hipY;
    leftHip.position.y = hipY;
    rightHip.position.y = hipY;

    torsoGroup.rotation.x = expDamp(torsoGroup.rotation.x, pose.torsoRotX, legRate, dt);
    torsoGroup.rotation.y = expDamp(torsoGroup.rotation.y, pose.torsoRotY, legRate, dt);
    torsoGroup.rotation.z = expDamp(torsoGroup.rotation.z, pose.torsoRotZ, legRate, dt);

    headGroup.rotation.x = expDamp(headGroup.rotation.x, pose.headRotX, armRate, dt);
    headGroup.rotation.y = expDamp(headGroup.rotation.y, pose.headRotY, armRate, dt);
    headGroup.rotation.z = expDamp(headGroup.rotation.z, pose.headRotZ, armRate, dt);

    leftHip.rotation.x = expDamp(leftHip.rotation.x, pose.leftHipX, legRate, dt);
    rightHip.rotation.x = expDamp(rightHip.rotation.x, pose.rightHipX, legRate, dt);
    leftHip.rotation.z = expDamp(leftHip.rotation.z, pose.leftHipZ, legRate, dt);
    rightHip.rotation.z = expDamp(rightHip.rotation.z, pose.rightHipZ, legRate, dt);
    leftKnee.rotation.x = Math.max(0, expDamp(leftKnee.rotation.x, Math.max(0, pose.leftKneeX), legRate, dt));
    rightKnee.rotation.x = Math.max(0, expDamp(rightKnee.rotation.x, Math.max(0, pose.rightKneeX), legRate, dt));
    leftAnkle.rotation.x = expDamp(leftAnkle.rotation.x, pose.leftAnkleX, legRate, dt);
    rightAnkle.rotation.x = expDamp(rightAnkle.rotation.x, pose.rightAnkleX, legRate, dt);

    weaponPivot.position.x = expDamp(weaponPivot.position.x, pose.weaponPosX * widthScale, armRate, dt);
    weaponPivot.position.y = expDamp(weaponPivot.position.y, pose.weaponPosY, armRate, dt);
    weaponPivot.position.z = expDamp(weaponPivot.position.z, pose.weaponPosZ, armRate + 4, dt);
    weaponPivot.rotation.x = expDamp(weaponPivot.rotation.x, pose.weaponRotX, armRate + 4, dt);
    weaponPivot.rotation.y = expDamp(weaponPivot.rotation.y, pose.weaponRotY, armRate, dt);
    weaponPivot.rotation.z = expDamp(weaponPivot.rotation.z, pose.weaponRotZ, armRate, dt);

    rightShoulder.rotation.x = expDamp(rightShoulder.rotation.x, pose.rightShoulderX, armRate, dt);
    rightShoulder.rotation.y = expDamp(rightShoulder.rotation.y, pose.rightShoulderY, armRate, dt);
    rightShoulder.rotation.z = expDamp(rightShoulder.rotation.z, pose.rightShoulderZ, armRate, dt);
    rightElbow.rotation.x = expDamp(rightElbow.rotation.x, pose.rightElbowX, armRate, dt);
    rightElbow.rotation.z = expDamp(rightElbow.rotation.z, pose.rightElbowZ, armRate, dt);

    leftShoulder.rotation.x = expDamp(leftShoulder.rotation.x, pose.leftShoulderX, armRate, dt);
    leftShoulder.rotation.y = expDamp(leftShoulder.rotation.y, pose.leftShoulderY, armRate, dt);
    leftShoulder.rotation.z = expDamp(leftShoulder.rotation.z, pose.leftShoulderZ, armRate, dt);
    leftElbow.rotation.x = expDamp(leftElbow.rotation.x, pose.leftElbowX, armRate, dt);
    leftElbow.rotation.z = expDamp(leftElbow.rotation.z, pose.leftElbowZ, armRate, dt);
  }

  private mapWeaponToAnimKind(wId: WeaponId): HumanoidWeaponKind {
    if (wId === 'sniper') return 'sniper';
    if (wId === 'launcher') return 'heavy_cannon';
    return 'rifle';
  }

  private updateRemotePlayers(dt: number) {
    const nowMs = performance.now();
    for (const rp of this.remotePlayers.values()) {
      if (rp.hitFlashTimer > 0) {
        rp.hitFlashTimer -= dt;
        if (rp.hitFlashTimer <= 0) {
          const cls = OPERATOR_CLASSES[rp.classId];
          rp.rig.armorMat.emissive.setHex(0x000000);
          rp.rig.armorMat.emissiveIntensity = 0;
          rp.rig.suitMat.emissive.setHex(0x000000);
          rp.rig.suitMat.emissiveIntensity = 0;
          setOperatorTeamColor(
            rp.rig,
            this.multiplayerModeKind === 'ctf' || this.multiplayerModeKind === 'domination' ? rp.team : null,
            cls.accent
          );
        }
      }

      if (!rp.alive) {
        rp.rig.root.visible = false;
        continue;
      }

      const prevX = rp.x;
      const prevZ = rp.z;
      const extrap = Math.min(0.08, Math.max(0, (nowMs - rp.lastPacketAtMs) / 1000));
      const speedEst = Math.hypot(rp.vx, rp.vz);
      const goalX = speedEst < 9.5 ? rp.targetX + rp.vx * extrap : rp.targetX;
      const goalZ = speedEst < 9.5 ? rp.targetZ + rp.vz * extrap : rp.targetZ;

      rp.x = damp(rp.x, goalX, 16, dt);
      rp.y = damp(rp.y, rp.targetY, 16, dt);
      rp.z = damp(rp.z, goalZ, 16, dt);
      const yawDiff = Math.atan2(Math.sin(rp.targetYaw - rp.yaw), Math.cos(rp.targetYaw - rp.yaw));
      if (rp.fireStanceTimer > 0 && Math.abs(yawDiff) > 0.75) {
        rp.yaw = rp.targetYaw;
      } else {
        rp.yaw += yawDiff * (1 - Math.exp(-32 * dt));
      }
      rp.pitch = damp(rp.pitch, rp.targetPitch, 28, dt);
      rp.recoilKick = expDamp(rp.recoilKick, 0, 14, dt);
      if (rp.fireStanceTimer > 0) rp.fireStanceTimer = Math.max(0, rp.fireStanceTimer - dt);
      if (rp.reloading) {
        rp.reloadProgress = (rp.reloadProgress + dt * 0.62) % 1;
      } else {
        rp.reloadProgress = expDamp(rp.reloadProgress, 0, 12, dt);
      }

      if (rp.vehicleId) {
        const vh = this.vehicles.find((item) => item.def.id === rp.vehicleId);
        if (vh) {
          vh.rig.bodyPivot.updateMatrixWorld(true);
          this._v1.copy(vh.rig.driverSeatLocal);
          vh.rig.bodyPivot.localToWorld(this._v1);
          rp.x = this._v1.x;
          rp.y = this._v1.y;
          rp.z = this._v1.z;
          rp.rig.root.visible = true;
          rp.rig.root.position.copy(this._v1);
          vh.rig.bodyPivot.getWorldQuaternion(rp.rig.root.quaternion);
          rp.rig.root.scale.setScalar(vh.rig.driverScale);
          rp.rig.weaponPivot.visible = false;
          rp.rig.headHit.position.set(0, 1.32, 0.04);
          rp.rig.torsoHit.position.set(0, 0.88, 0.02);
          rp.rig.badgeSprite.position.set(0, 2.15 / vh.rig.driverScale, 0);
          rp.footstepDistAccum = 0;

          const drivePose = computeHumanoidPose({
            time: this.totalTime,
            stridePhase: 0,
            moveSpeed: 0,
            pitch: 0,
            crouching: false,
            sliding: false,
            sprinting: false,
            superSprinting: false,
            ads: false,
            firing: false,
            reloadProgress: 0,
            recoilKick: 0,
            driving: true,
            steerAngle: vh.steerAngle,
            idleSeed: rp.idleSeed,
          });
          this.applyHumanoidPose(
            rp.rig.torsoGroup,
            rp.rig.headGroup,
            rp.rig.leftHip,
            rp.rig.rightHip,
            rp.rig.leftKnee,
            rp.rig.rightKnee,
            rp.rig.leftAnkle,
            rp.rig.rightAnkle,
            rp.rig.rightShoulder,
            rp.rig.rightElbow,
            rp.rig.leftShoulder,
            rp.rig.leftElbow,
            rp.rig.weaponPivot,
            drivePose,
            dt,
            18
          );
          continue;
        }
      }

      // Restore standing defaults when on foot and sync leaning head/torso hitboxes
      rp.lean = expDamp(rp.lean, rp.targetLean, 14, dt);
      rp.rig.root.scale.setScalar(1);
      rp.rig.root.quaternion.setFromAxisAngle(this._upAxis, rp.yaw);
      rp.rig.weaponPivot.visible = true;
      rp.rig.headHit.position.set(rp.lean * 0.34, 1.72 - Math.abs(rp.lean) * 0.06, -0.02);
      rp.rig.torsoHit.position.set(rp.lean * 0.14, 1.24 - Math.abs(rp.lean) * 0.03, 0);
      rp.rig.badgeSprite.position.set(rp.lean * 0.24, 2.38, 0);
      rp.rig.root.visible = true;
      const dxStep = rp.x - prevX;
      const dzStep = rp.z - prevZ;
      const step = Math.hypot(dxStep, dzStep);
      const instSpeed = dt > 0.0001 ? Math.min(10, step / dt) : 0;
      rp.moveSpeed = expDamp(rp.moveSpeed, instSpeed, 12, dt);
      const moving = rp.moveSpeed > 0.22;
      if (moving && !rp.sliding) {
        rp.stridePhase += step * 2.65;
        rp.footstepDistAccum += step;
        const stepThresh = rp.superSprinting ? 1.35 : rp.sprinting ? 1.55 : 1.82;
        if (rp.footstepDistAccum >= stepThresh) {
          rp.footstepDistAccum = 0;
          this.audio.playRemoteFootstep(rp.x, rp.y + 0.1, rp.z, rp.sprinting, rp.superSprinting, this.surfaceAt(rp.x, rp.z));
        }
        // Compute local strafe angle relative to facing (-Z for remote operator outer root)
        const fwdX = -Math.sin(rp.yaw);
        const fwdZ = -Math.cos(rp.yaw);
        const rightX = Math.cos(rp.yaw);
        const rightZ = -Math.sin(rp.yaw);
        const vFwd = dxStep * fwdX + dzStep * fwdZ;
        const vRight = dxStep * rightX + dzStep * rightZ;
        rp.strafeAngle = Math.atan2(vRight, Math.max(0.0001, Math.abs(vFwd)));
      } else {
        rp.footstepDistAccum = 0;
      }

      rp.rig.root.position.set(rp.x, rp.y, rp.z);
      rp.rig.root.rotation.y = rp.yaw;

      const pose = computeHumanoidPose({
        time: this.totalTime,
        stridePhase: rp.stridePhase,
        moveSpeed: rp.moveSpeed,
        strafeAngle: rp.strafeAngle,
        pitch: rp.pitch,
        crouching: rp.crouching,
        sliding: rp.sliding,
        sprinting: rp.sprinting,
        superSprinting: rp.superSprinting,
        ads: rp.ads,
        firing: rp.fireStanceTimer > 0,
        reloadProgress: rp.reloading ? rp.reloadProgress : 0,
        recoilKick: rp.recoilKick,
        weaponKind: this.mapWeaponToAnimKind(rp.weaponId),
        idleSeed: rp.idleSeed,
        lean: rp.lean,
      });

      this.applyHumanoidPose(
        rp.rig.torsoGroup,
        rp.rig.headGroup,
        rp.rig.leftHip,
        rp.rig.rightHip,
        rp.rig.leftKnee,
        rp.rig.rightKnee,
        rp.rig.leftAnkle,
        rp.rig.rightAnkle,
        rp.rig.rightShoulder,
        rp.rig.rightElbow,
        rp.rig.leftShoulder,
        rp.rig.leftElbow,
        rp.rig.weaponPivot,
        pose,
        dt,
        16
      );
    }
  }

  private spawnAllies() {
    const specs: { id: string; callsign: string; variant: 0 | 1; x: number; z: number; flankSide: -1 | 1; flankDist: number }[] = [
      { id: 'ally-1', callsign: 'СОКОЛ-1', variant: 0, x: -3.9, z: 27.6, flankSide: -1, flankDist: 4.1 },
      { id: 'ally-2', callsign: 'СОКОЛ-2', variant: 1, x: 3.9, z: 27.4, flankSide: 1, flankDist: 4.1 },
    ];
    if (this.allies.length === specs.length) {
      for (let i = 0; i < specs.length; i++) {
        const s = specs[i];
        const a = this.allies[i];
        a.x = s.x;
        a.y = 0;
        a.z = s.z;
        a.yaw = Math.PI;
        a.hp = 200;
        a.maxHp = 200;
        a.stridePhase = (i + 1) * 1.3;
        a.fireCooldown = 0.4 + s.variant * 0.25;
        a.burstLeft = 0;
        a.hitFlashTimer = 0;
        a.aimPitch = 0;
        a.recoilKick = 0;
        a.fireStanceTimer = 0;
        a.moveSpeed = 0;
        a.strafeAngle = 0;
        a.rig.root.position.set(s.x, 0, s.z);
        a.rig.root.rotation.set(0, Math.PI, 0);
        a.rig.torsoGroup.position.set(0, 0.88, 0);
        a.rig.torsoGroup.rotation.set(0, 0, 0);
        a.rig.headGroup.rotation.set(0, 0, 0);
        a.rig.leftLeg.position.y = 0.88;
        a.rig.rightLeg.position.y = 0.88;
        a.rig.leftLeg.rotation.set(0, 0, 0);
        a.rig.rightLeg.rotation.set(0, 0, 0);
        a.rig.leftKnee.rotation.set(0, 0, 0);
        a.rig.rightKnee.rotation.set(0, 0, 0);
        a.rig.leftAnkle.rotation.set(0, 0, 0);
        a.rig.rightAnkle.rotation.set(0, 0, 0);
        a.rig.root.visible = true;
      }
      return;
    }
    this.clearAllies();
    for (const s of specs) {
      const rig = buildAllyModel(s.variant, this.tex, !this.isSoftwareGl);
      rig.root.position.set(s.x, 0, s.z);
      rig.root.rotation.y = Math.PI; // Facing north (-Z) alongside player
      this.scene.add(rig.root);
      this.allies.push({
        id: s.id,
        callsign: s.callsign,
        variant: s.variant,
        rig,
        x: s.x,
        y: 0,
        z: s.z,
        yaw: Math.PI,
        hp: 200,
        maxHp: 200,
        stridePhase: Math.random() * Math.PI * 2,
        fireCooldown: 0.4 + s.variant * 0.25,
        burstLeft: 0,
        flankSide: s.flankSide,
        flankDist: s.flankDist,
        hitFlashTimer: 0,
        aimPitch: 0,
        recoilKick: 0,
        fireStanceTimer: 0,
        moveSpeed: 0,
        strafeAngle: 0,
        idleSeed: Math.random() * 10,
      });
    }
  }

  private spawnWave(waveNum: number, silent = false) {
    this.clearEnemies();
    const cfg = getWaveConfig(waveNum);
    this.wave = cfg.wave;

    const list: EnemyArchetype[] = [];
    for (let i = 0; i < cfg.assault; i++) list.push('assault');
    for (let i = 0; i < cfg.marksman; i++) list.push('marksman');
    for (let i = 0; i < cfg.heavy; i++) list.push('heavy');
    if (cfg.boss) list.push(cfg.boss);

    this.waveTotal = list.length;

    const priorityOrder =
      waveNum === 1
        ? [
            { x: -3.2, y: 0, z: 0.5 },
            { x: 4.8, y: 0, z: -7.5 },
            { x: -11.5, y: 0, z: -15.5 },
            { x: 10.5, y: 0, z: -17.5 },
          ]
        : [];

    const available = ENEMY_SPAWN_POINTS.filter((p) => Math.hypot(p.x - this.playerX, p.z - this.playerZ) > 12);
    const pool = available.length >= list.length ? available : ENEMY_SPAWN_POINTS;

    list.forEach((arch, idx) => {
      const isBoss = arch === 'boss_juggernaut' || arch === 'boss_valkyrie';
      const sp = isBoss ? { x: 0, y: 0, z: -13.5 } : priorityOrder[idx] ?? pool[(idx * 2 + waveNum) % pool.length];
      const rig = this.acquireEnemyRig(arch);
      const x = sp.x;
      const z = sp.z;
      rig.root.position.set(x, 0, z);
      this.scene.add(rig.root);

      const baseHp =
        arch === 'boss_valkyrie' ? 760 :
        arch === 'boss_juggernaut' ? 620 :
        arch === 'heavy' ? 180 :
        arch === 'marksman' ? 80 : 105;
      const baseSpeed =
        arch === 'boss_valkyrie' ? 4.3 :
        arch === 'boss_juggernaut' ? 2.45 :
        arch === 'heavy' ? 2.55 :
        arch === 'marksman' ? 3.9 : 4.25;
      const baseDmg =
        arch === 'boss_valkyrie' ? 22 :
        arch === 'boss_juggernaut' ? 16 :
        arch === 'heavy' ? 20 :
        arch === 'marksman' ? 17 : 9;

      const displayName =
        arch === 'boss_juggernaut' ? 'МОНОЛИТ-01' :
        arch === 'boss_valkyrie' ? 'ВАЛЬКИРИЯ-Х' :
        arch === 'heavy' ? 'Тяжёлый боец' :
        arch === 'marksman' ? 'Снайпер' : 'Штурмовик';

      const titleText =
        arch === 'boss_juggernaut' ? 'ТЯЖЁЛЫЙ ДЖАГГЕРНАУТ' :
        arch === 'boss_valkyrie' ? 'ЭКЗО-КОМАНДИР' : '';

      const maxHp = Math.round(baseHp * cfg.hpMult);
      if (isBoss) this.bossHpGhost = maxHp;

      this.enemies.push({
        id: this.nextEnemyId++,
        archetype: arch,
        isBoss,
        displayName,
        titleText,
        rig,
        x, y: 0, z,
        yaw: Math.atan2(this.playerX - x, this.playerZ - z),
        hp: maxHp,
        maxHp,
        speed: baseSpeed * cfg.speedMult,
        damage: Math.round(baseDmg * cfg.aggressionMult),
        state: 'advance',
        stateTimer: isBoss ? 0.9 : 0.7 + idx * 0.25,
        strafeDir: idx % 2 === 0 ? 1 : -1,
        stridePhase: Math.random() * Math.PI * 2,
        hitFlashTimer: 0,
        hasToken: false,
        deathTimer: 0,
        burstLeft: 0,
        burstCooldown: 0,
        aggression: cfg.aggressionMult,
        aimPitch: 0,
        recoilKick: 0,
        fireStanceTimer: 0,
        moveSpeed: 0,
        strafeAngle: 0,
        idleSeed: idx * 2.13 + waveNum * 0.7,
      });
    });

    if (!silent) {
      if (cfg.boss) {
        this.waveBannerText = cfg.boss === 'boss_juggernaut' ? 'ВОЛНА 2 · БОСС МОНОЛИТ-01' : 'ВОЛНА 3 · БОСС ВАЛЬКИРИЯ-Х';
        this.audio.playBossAlert();
      } else {
        this.waveBannerText = `ВОЛНА ${waveNum} / ${TOTAL_WAVES}`;
        this.audio.playWaveBanner();
      }
      this.waveBannerTimer = 2.6;
    }
  }

  private resetWorldState(spawnSquad = true) {
    this.clearPendingTimeouts();
    for (const b of this.barrels) {
      b.hp = 35;
      b.exploded = false;
      b.group.visible = true;
    }
    for (const p of this.pickups) {
      p.active = true;
      p.respawnTimer = 0;
      p.group.visible = true;
    }
    for (const wp of this.weaponPickups) {
      wp.collected = false;
      wp.group.visible = true;
    }
    for (const pr of this.projectiles) {
      this.scene.remove(pr.mesh);
    }
    this.projectiles = [];

    for (const vh of this.vehicles) {
      vh.x = vh.def.x;
      vh.z = vh.def.z;
      vh.yaw = vh.def.yaw;
      vh.speed = 0;
      vh.steerAngle = 0;
      vh.targetX = vh.def.x;
      vh.targetZ = vh.def.z;
      vh.targetYaw = vh.def.yaw;
      vh.targetSpeed = 0;
      vh.targetSteerAngle = 0;
      vh.driverId = null;
      vh.remoteAudioTimer = 0;
      vh.wheelSpin = 0;
      vh.suspPitch = 0;
      vh.suspRoll = 0;
      vh.hitCooldown = 0;
      vh.rig.group.position.set(vh.x, this.groundAt(vh.x, vh.z), vh.z);
      vh.rig.group.rotation.y = vh.yaw;
      vh.rig.bodyPivot.rotation.set(0, 0, 0);
      vh.rig.steeringWheel.rotation.z = 0;
      for (const w of vh.rig.wheels) {
        w.rotation.order = 'YXZ';
        w.rotation.set(0, 0, 0);
      }
    }
    this.activeVehicle = null;
    this.nearbyVehicle = null;
    this.syncVehicleObstacles();
    if (spawnSquad) this.spawnAllies();
    else this.clearAllies();
    this.audio.updateCarEngine(0, false);
  }

  setLoadout(loadout: LoadoutConfig) {
    this.loadout = { ...loadout };
    this.classStats = computeClassStats(this.loadout);
    const cls = OPERATOR_CLASSES[this.loadout.classId];
    if (this.operatorRig) {
      this.operatorRig.accentMat.color.set(cls.accent);
      this.operatorRig.accentMat.emissive.set(cls.accent);
    }
    this.emitHud(true);
  }

  setMasterVolume(vol: number) {
    this.audio.unlock();
    this.audio.setMasterVolume(vol);
    this.emitHud(true);
  }

  setMusicVolume(vol: number) {
    this.audio.unlock();
    this.audio.setMusicVolume(vol);
    this.emitHud(true);
  }

  toggleCameraMode() {
    if (this.phase !== 'playing') return;
    // Driving is strictly First-Person cockpit view!
    this.cameraMode = this.cameraMode === 'first' ? 'third' : 'first';
    if (this.cameraMode === 'first') this.inspectFront = false;
    this.ads = false;
    this.applyPerspectiveVisibility();
    this.updatePlayer(0.001);
    if (!this.contextLost) this.renderer.render(this.scene, this.camera);
    this.audio.playClick(0.08, this.cameraMode === 'third' ? 760 : 1020);
    this.emitHud(true);
  }

  private restoreOperatorRigDefaults() {
    if (!this.operatorRig) return;
    this.operatorRig.root.scale.setScalar(1);
    this.operatorRig.root.quaternion.setFromAxisAngle(this._upAxis, this.playerYaw);
    this.operatorRig.weaponPivot.visible = true;
  }

  private applyPerspectiveVisibility() {
    const inCar = this.activeVehicle !== null;
    const isThird = this.cameraMode === 'third';
    this.weaponAnchor.visible = !inCar && !isThird;
    this.legsRig.root.visible = !inCar && !isThird;
    this.operatorRig.root.visible = isThird;
    if (!inCar) {
      this.restoreOperatorRigDefaults();
    } else if (isThird) {
      this.operatorRig.weaponPivot.visible = false;
    }
    for (const vh of this.vehicles) {
      const show1PArms = vh === this.activeVehicle && !isThird;
      vh.rig.setDriverArmsVisible(show1PArms, vh.steerAngle);
    }
  }

  private applyRemoteVehicleState(vs: MultiplayerVehicleState, snap = false) {
    const vh = this.vehicles.find((item) => item.def.id === vs.id);
    if (!vh) return;
    vh.driverId = vs.driverId;
    vh.targetX = vs.x;
    vh.targetZ = vs.z;
    vh.targetYaw = vs.yaw;
    vh.targetSpeed = vs.speed;
    vh.targetSteerAngle = vs.steerAngle;

    if (this.activeVehicle === vh && vs.driverId !== this.localPlayerId) {
      const sideX = Math.cos(vh.yaw) * -2.0;
      const sideZ = -Math.sin(vh.yaw) * -2.0;
      this.syncVehicleObstacles();
      const mapClamp = this.activeMapId === 'rubezh' ? 9999 : PLAYABLE_RADIUS;
      let res = resolveCircleCollisions(vh.x + sideX, vh.z + sideZ, PLAYER_RADIUS, 0, this.activeColliders, mapClamp);
      res = resolveVehicleCollisions(res.x, res.z, PLAYER_RADIUS, 0, this._vehicleObstacles);
      this.playerX = res.x;
      this.playerZ = res.z;
      this.playerY = this.groundAt(res.x, res.z);
      this.activeVehicle.rig.setDriverArmsVisible(false, this.activeVehicle.steerAngle);
      this.activeVehicle = null;
      this.restoreOperatorRigDefaults();
      this.cameraMode = this.savedCameraModeBeforeCar;
      this.inspectFront = false;
      this.applyPerspectiveVisibility();
      this.audio.updateCarEngine(0, false);
      this.emitHud(true);
    }

    if (snap || (this.activeVehicle !== vh && Math.hypot(vh.x - vs.x, vh.z - vs.z) > 14)) {
      vh.x = vs.x;
      vh.z = vs.z;
      vh.yaw = vs.yaw;
      vh.speed = vs.speed;
      vh.steerAngle = vs.steerAngle;
      vh.rig.group.position.set(vh.x, this.groundAt(vh.x, vh.z), vh.z);
      vh.rig.group.rotation.y = vh.yaw;
    }
  }

  private updateRemoteVehicles(dt: number) {
    for (const vh of this.vehicles) {
      if (this.activeVehicle === vh) continue;
      // Never show 1P steering hands on empty or remote-driven cars
      if (vh.rig.driverHandsGroup.visible) {
        vh.rig.setDriverArmsVisible(false, vh.steerAngle);
      }
      const distDelta = Math.hypot(vh.targetX - vh.x, vh.targetZ - vh.z);
      const yawDelta = Math.abs(Math.atan2(Math.sin(vh.targetYaw - vh.yaw), Math.cos(vh.targetYaw - vh.yaw)));
      if (distDelta < 0.002 && yawDelta < 0.002 && Math.abs(vh.targetSpeed) < 0.05 && Math.abs(vh.speed) < 0.05) {
        continue;
      }

      const prevSpeed = vh.speed;
      vh.x = damp(vh.x, vh.targetX, 14, dt);
      vh.z = damp(vh.z, vh.targetZ, 14, dt);
      const yDiff = Math.atan2(Math.sin(vh.targetYaw - vh.yaw), Math.cos(vh.targetYaw - vh.yaw));
      vh.yaw += yDiff * (1 - Math.exp(-14 * dt));
      vh.speed = damp(vh.speed, vh.targetSpeed, 12, dt);
      vh.steerAngle = damp(vh.steerAngle, vh.targetSteerAngle, 14, dt);

      const accelG = (vh.speed - prevSpeed) / Math.max(dt, 0.008);
      vh.suspPitch = damp(vh.suspPitch, THREE.MathUtils.clamp(-accelG * 0.0042, -0.055, 0.055), 8, dt);
      vh.suspRoll = damp(vh.suspRoll, THREE.MathUtils.clamp(-vh.steerAngle * Math.abs(vh.speed) * 0.0065, -0.065, 0.065), 8, dt);
      const wheelR = vh.def.kind === 'truck' ? 0.52 : vh.def.kind === 'jeep' ? 0.46 : vh.def.kind === 'pickup' ? 0.42 : vh.def.kind === 'suv' ? 0.4 : 0.35;
      vh.wheelSpin += (vh.speed * dt) / wheelR;

      vh.rig.group.position.set(vh.x, this.groundAt(vh.x, vh.z), vh.z);
      vh.rig.group.rotation.y = vh.yaw;
      vh.rig.bodyPivot.rotation.set(vh.suspPitch, 0, vh.suspRoll);
      vh.rig.steeringWheel.rotation.z = vh.steerAngle * 2.15;
      for (let i = 0; i < vh.rig.wheels.length; i++) {
        const w = vh.rig.wheels[i];
        w.rotation.order = 'YXZ';
        w.rotation.x = -vh.wheelSpin;
        // Front wheels only are index 0 (FL) & 2 (FR); never steer truck's 3rd axle (4/5)!
        w.rotation.y = i === 0 || i === 2 ? vh.steerAngle * 0.85 : 0;
      }

      if (vh.driverId && vh.driverId !== this.localPlayerId && Math.abs(vh.speed) > 1.8) {
        vh.remoteAudioTimer -= dt;
        if (vh.remoteAudioTimer <= 0) {
          vh.remoteAudioTimer = 0.22;
          this.audio.playRemoteCarPulse(vh.x, 1.0, vh.z, vh.speed);
        }
      }
    }
  }

  private handleInteractKey() {
    if (this.phase !== 'playing') return;
    if (this.activeVehicle) {
      // Exit civilian car safely next to driver door
      const v = this.activeVehicle;
      const sideX = Math.cos(v.yaw) * -2.0;
      const sideZ = -Math.sin(v.yaw) * -2.0;
      this.syncVehicleObstacles();
      const mapClamp = this.activeMapId === 'rubezh' ? 9999 : PLAYABLE_RADIUS;
      let res = resolveCircleCollisions(v.x + sideX, v.z + sideZ, PLAYER_RADIUS, 0, this.activeColliders, mapClamp);
      res = resolveVehicleCollisions(res.x, res.z, PLAYER_RADIUS, 0, this._vehicleObstacles);
      this.playerX = res.x;
      this.playerZ = res.z;
      this.playerY = this.groundAt(res.x, res.z);
      this.playerYaw = v.yaw;
      this.playerPitch = 0;
      v.driverId = null;
      v.rig.setDriverArmsVisible(false, v.steerAngle);
      this.activeVehicle = null;
      this.restoreOperatorRigDefaults();
      this.cameraMode = this.savedCameraModeBeforeCar;
      this.inspectFront = false;
      this.applyPerspectiveVisibility();
      this.audio.updateCarEngine(0, false);
      this.audio.playCarDoor();
      if (this.multiplayerMode) {
        this.mpClient.sendVehicleExit();
        this.mpClient.sendState(
          {
            x: this.playerX,
            y: this.playerY,
            z: this.playerZ,
            yaw: this.playerYaw,
            pitch: this.playerPitch,
            crouching: this.crouching,
            sliding: this.isSliding,
            sprinting: this.sprinting,
            superSprinting: this.superSprinting,
            ads: this.ads,
            reloading: this.reloadTimer > 0,
            weaponId: this.weaponId,
          },
          true
        );
      }
      this.emitHud(true);
      return;
    }

    if (this.nearbyWeaponPickup) {
      this.collectWeaponPickup(this.nearbyWeaponPickup);
      return;
    }

    if (this.nearbyVehicle) {
      if (this.multiplayerMode && this.nearbyVehicle.driverId && this.nearbyVehicle.driverId !== this.localPlayerId) {
        return;
      }
      this.savedCameraModeBeforeCar = this.cameraMode;
      this.cameraMode = 'first'; // Strictly First-Person Cockpit!
      this.activeVehicle = this.nearbyVehicle;
      if (this.multiplayerMode) {
        this.activeVehicle.driverId = this.localPlayerId;
        this.mpClient.sendVehicleEnter(this.activeVehicle.def.id);
        this.mpClient.sendVehicleState(
          {
            id: this.activeVehicle.def.id,
            x: this.activeVehicle.x,
            z: this.activeVehicle.z,
            yaw: this.activeVehicle.yaw,
            speed: this.activeVehicle.speed,
            steerAngle: this.activeVehicle.steerAngle,
          },
          true
        );
      }
      this.ads = false;
      this.leanTarget = 0;
      this.leanAmount = 0;
      this.isSliding = false;
      this.reloadTimer = 0;
      this.applyPerspectiveVisibility();
      this.audio.playCarDoor();
      this.emitHud(true);
    }
  }

  private applyMultiplayerWelcome(payload: WelcomePayload, resetStats = true) {
    this.multiplayerMode = true;
    this.soloDomination = false;
    this.clearSoloDominationBots();
    this.multiplayerRoomId = payload.roomId;
    this.multiplayerRoomName = payload.roomName;
    this.multiplayerModeKind = payload.mode;
    this.localPlayerId = payload.playerId;
    this.localPlayerName = payload.player.name;
    this.localPlayerTeam = payload.player.team;
    this.localPlayerAlive = payload.player.alive;
    this.localPlayerRespawnAt = payload.player.respawnAt || 0;
    this.localMpKills = payload.player.kills;
    this.localMpDeaths = payload.player.deaths;
    this.localMpScore = payload.player.score;

    const isTeamMode = this.multiplayerModeKind === 'ctf' || this.multiplayerModeKind === 'domination';
    setOperatorTeamColor(
      this.operatorRig,
      isTeamMode ? this.localPlayerTeam : null,
      OPERATOR_CLASSES[this.loadout.classId].accent
    );

    this.playerX = payload.player.x;
    this.playerY = payload.player.y;
    this.playerZ = payload.player.z;
    this.playerYaw = payload.player.yaw;
    this.playerPitch = payload.player.pitch || 0;
    this.playerVy = 0;
    this.maxHp = payload.player.maxHp;
    this.hp = payload.player.hp;
    this.hpGhost = payload.player.hp;

    if (resetStats) {
      this.damageTaken = 0;
      this.score = payload.player.score;
      this.kills = payload.player.kills;
      this.headshots = 0;
      this.elapsedSeconds = 0;
      this.killFeed = [];
    }

    this.clearRemotePlayers();
    for (const p of payload.players) {
      if (p.id !== this.localPlayerId) {
        this.upsertRemotePlayer(p, true);
      }
    }
    this.applyCtfState(payload.ctf);
    this.dominationState = payload.domination ?? null;
    if (Array.isArray(payload.vehicles)) {
      for (const vs of payload.vehicles) {
        this.applyRemoteVehicleState(vs, true);
      }
      this.syncVehicleObstacles();
    }
  }

  async joinMultiplayerRoom(opts: {
    roomId: string;
    roomName?: string;
    mode?: MultiplayerRoomMode;
    mapId?: MapId;
    preferredTeam?: TeamId;
    playerName: string;
  }): Promise<{ ok: boolean; error?: string; roomId?: string; roomName?: string }> {
    this.audio.unlock();
    this.classStats = computeClassStats(this.loadout);

    let payload: WelcomePayload;
    try {
      payload = await this.mpClient.connectAndJoin({
        roomId: opts.roomId,
        roomName: opts.roomName,
        mode: opts.mode,
        mapId: opts.mapId,
        preferredTeam: opts.preferredTeam,
        playerName: opts.playerName,
        classId: this.loadout.classId,
        weaponId: this.loadout.primary,
      });
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Не удалось подключиться к серверу',
      };
    }

    this.keys.clear();
    this.mouseFireHeld = false;
    this.mouseFireJustPressed = false;
    this.ads = false;
    this.crouching = false;
    this.sprinting = false;
    this.superSprinting = false;
    this.superSprintLatch = false;
    this.superSprintGraceTimer = 0;
    this.lastShiftTapMs = 0;
    this.fireStanceTimer = 0;
    this.superSprintAnimBlend = 0;
    this.isSliding = false;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.dragAiming = false;
    this.activeVehicle = null;
    this.nearbyVehicle = null;
    this.cameraMode = 'first';
    this.eyeHeight = PLAYER_EYE_HEIGHT;
    this.cameraRoll = 0;
    this.landDip = 0;
    this.onGround = true;
    this.wasOnGround = true;
    this.stamina = 100;
    this.defeatBeatTimer = 0;
    this.soloRespawnTimer = 0;
    this.fireCooldown = 0;
    this.reloadTimer = 0;
    this.muzzleTimer = 0;
    this.recoilKick = 0;
    this.recoilClimb = 0;
    this.trauma = 0;
    this.hitstopTimer = 0;
    this.waveTransitionTimer = 0;

    if (payload.mode === 'domination') {
      this.unlockedWeapons = ['rifle', 'shotgun', 'sniper', 'smg', 'launcher'];
    } else {
      const startSet: WeaponId[] = [this.loadout.primary];
      if (!startSet.includes(this.loadout.secondary)) startSet.push(this.loadout.secondary);
      this.unlockedWeapons = startSet;
    }
    this.nearbyWeaponPickup = null;

    this.ammoState = {
      rifle: { mag: WEAPONS.rifle.magSize, reserve: WEAPONS.rifle.reserveStart },
      shotgun: { mag: WEAPONS.shotgun.magSize, reserve: WEAPONS.shotgun.reserveStart },
      sniper: { mag: WEAPONS.sniper.magSize, reserve: WEAPONS.sniper.reserveStart },
      smg: { mag: WEAPONS.smg.magSize, reserve: WEAPONS.smg.reserveStart },
      launcher: { mag: WEAPONS.launcher.magSize, reserve: WEAPONS.launcher.reserveStart },
    };

    this.switchWeapon(this.loadout.primary, true);
    this.applyPerspectiveVisibility();

    this.clearEnemies();
    this.clearSoloDominationBots();
    this.setActiveMap(payload.mapId ?? (payload.mode === 'domination' ? 'rubezh' : 'zarya'));
    this.resetWorldState(false);
    this.applyMultiplayerWelcome(payload, true);

    this.waveBannerText =
      payload.mode === 'domination'
        ? `ЗАХВАТ ТОЧЕК · РУБЕЖ · КОМАНДА ${TEAM_COLORS[payload.player.team].name}`
        : payload.mode === 'ctf'
        ? `ЗАХВАТ ФЛАГА · КОМАНДА ${TEAM_COLORS[payload.player.team].name}`
        : 'СЕТЕВОЙ БОЙ · КАЖДЫЙ ЗА СЕБЯ';
    this.waveBannerTimer = 2.6;
    this.phase = 'playing';
    this.audio.setMusicMode('combat');
    this.updatePlayer(0.001);
    if (!this.contextLost) this.renderer.render(this.scene, this.camera);
    this.syncBodyState();
    this.emitHud(true);
    this.renderer.domElement.focus();

    return { ok: true, roomId: payload.roomId, roomName: payload.roomName };
  }

  startGame(fromGesture = true, mapOverride?: MapId) {
    if (fromGesture) this.audio.unlock();
    if (mapOverride) this.selectedMapId = mapOverride;
    this.mpClient.disconnect();
    this.multiplayerMode = false;
    this.multiplayerRoomId = '';
    this.multiplayerRoomName = '';
    this.multiplayerModeKind = 'ctf';
    this.localPlayerId = '';
    this.localPlayerAlive = true;
    this.localPlayerRespawnAt = 0;
    this.localMpKills = 0;
    this.localMpDeaths = 0;
    this.localMpScore = 0;
    this.ctfState = null;
    this.clearRemotePlayers();
    this.clearEnemies();
    this.clearSoloDominationBots();
    this.setActiveMap(this.selectedMapId);
    this.syncCtfWorldVisibility();

    this.soloDomination = this.activeMapId === 'rubezh';
    this.localPlayerTeam = this.soloDomination ? 'alpha' : null;
    setOperatorTeamColor(this.operatorRig, this.localPlayerTeam, OPERATOR_CLASSES[this.loadout.classId].accent);
    setOperatorCarriedFlag(this.operatorRig, null);

    this.classStats = computeClassStats(this.loadout);
    this.keys.clear();
    this.mouseFireHeld = false;
    this.mouseFireJustPressed = false;
    this.ads = false;
    this.crouching = false;
    this.sprinting = false;
    this.superSprinting = false;
    this.superSprintLatch = false;
    this.superSprintGraceTimer = 0;
    this.lastShiftTapMs = 0;
    this.fireStanceTimer = 0;
    this.superSprintAnimBlend = 0;
    this.isSliding = false;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.dragAiming = false;
    this.activeVehicle = null;
    this.nearbyVehicle = null;
    this.cameraMode = 'first';

    if (this.soloDomination) {
      const sp = RUBEZH_TEAM_SPAWNS.alpha[0];
      this.playerX = sp.x;
      this.playerZ = sp.z;
      this.playerY = this.groundAt(sp.x, sp.z);
      this.playerYaw = sp.yaw;
    } else {
      this.playerX = PLAYER_SPAWN.x;
      this.playerY = PLAYER_SPAWN.y;
      this.playerZ = PLAYER_SPAWN.z;
      this.playerYaw = PLAYER_SPAWN_YAW;
    }
    this.playerVy = 0;
    this.playerPitch = 0.02;
    this.eyeHeight = PLAYER_EYE_HEIGHT;
    this.cameraRoll = 0;
    this.landDip = 0;
    this.onGround = true;
    this.wasOnGround = true;
    this.stamina = 100;
    this.maxHp = this.classStats.maxHp;
    this.hp = this.maxHp;
    this.hpGhost = this.maxHp;
    this.damageTaken = 0;
    this.score = 0;
    this.kills = 0;
    this.headshots = 0;
    this.elapsedSeconds = 0;
    this.defeatBeatTimer = 0;
    this.soloRespawnTimer = 0;
    this.killFeed = [];
    this.fireCooldown = 0;
    this.reloadTimer = 0;
    this.muzzleTimer = 0;
    this.recoilKick = 0;
    this.recoilClimb = 0;
    this.trauma = 0;
    this.hitstopTimer = 0;
    this.waveTransitionTimer = 0;

    if (this.soloDomination) {
      this.unlockedWeapons = ['rifle', 'shotgun', 'sniper', 'smg', 'launcher'];
    } else {
      const startSet: WeaponId[] = [this.loadout.primary];
      if (!startSet.includes(this.loadout.secondary)) startSet.push(this.loadout.secondary);
      this.unlockedWeapons = startSet;
    }
    this.nearbyWeaponPickup = null;

    this.ammoState = {
      rifle: { mag: WEAPONS.rifle.magSize, reserve: WEAPONS.rifle.reserveStart },
      shotgun: { mag: WEAPONS.shotgun.magSize, reserve: WEAPONS.shotgun.reserveStart },
      sniper: { mag: WEAPONS.sniper.magSize, reserve: WEAPONS.sniper.reserveStart },
      smg: { mag: WEAPONS.smg.magSize, reserve: WEAPONS.smg.reserveStart },
      launcher: { mag: WEAPONS.launcher.magSize, reserve: WEAPONS.launcher.reserveStart },
    };

    this.switchWeapon(this.loadout.primary, true);
    this.applyPerspectiveVisibility();

    this.resetWorldState(!this.soloDomination);
    if (this.soloDomination) {
      this.dominationState = this.createFreshDominationState();
      this.spawnSoloDominationBots();
      this.waveBannerText = 'ПОЛИГОН «РУБЕЖ» · ЗАХВАТ ТОЧЕК (417 867 м²)';
      this.waveBannerTimer = 3.0;
    } else {
      this.dominationState = null;
      this.spawnWave(1, false);
    }

    this.phase = 'playing';
    this.audio.setMusicMode('combat');
    this.syncBodyState();
    this.emitHud(true);
    this.renderer.domElement.focus();
  }

  togglePause() {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.keys.clear();
      this.mouseFireHeld = false;
      this.ads = false;
      this.sprinting = false;
      this.superSprinting = false;
      this.superSprintLatch = false;
      this.fireStanceTimer = 0;
      this.audio.cancelReloadAudio();
      this.audio.updateCarEngine(0, false);
      this.audio.setMusicMode('menu');
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.syncBodyState();
      this.emitHud(true);
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.keys.clear();
      this.mouseFireHeld = false;
      this.lastTime = performance.now();
      const hasBoss = !this.multiplayerMode && this.enemies.some((e) => e.state !== 'dead' && e.isBoss);
      this.audio.setMusicMode(hasBoss ? 'boss' : 'combat');
      this.syncBodyState();
      this.emitHud(true);
    }
  }

  returnToTitle() {
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.mpClient.disconnect();
    this.multiplayerMode = false;
    this.multiplayerRoomId = '';
    this.multiplayerRoomName = '';
    this.multiplayerModeKind = 'ctf';
    this.localPlayerId = '';
    this.localPlayerTeam = null;
    this.localPlayerAlive = true;
    this.localPlayerRespawnAt = 0;
    this.ctfState = null;
    this.clearRemotePlayers();
    this.clearSoloDominationBots();
    this.soloDomination = false;
    this.soloRespawnTimer = 0;
    this.audio.cancelReloadAudio();
    this.syncCtfWorldVisibility();
    setOperatorTeamColor(this.operatorRig, null, OPERATOR_CLASSES[this.loadout.classId].accent);
    setOperatorCarriedFlag(this.operatorRig, null);

    this.phase = 'title';
    this.activeVehicle = null;
    if (this.activeMapId !== this.selectedMapId) {
      this.setActiveMap(this.selectedMapId);
    }
    this.audio.updateCarEngine(0, false);
    this.audio.setMusicMode('menu');
    this.keys.clear();
    this.mouseFireHeld = false;
    this.ads = false;
    this.sprinting = false;
    this.superSprinting = false;
    this.superSprintLatch = false;
    this.fireStanceTimer = 0;
    this.weaponAnchor.visible = false;
    this.legsRig.root.visible = false;
    this.operatorRig.root.visible = false;
    this.waveBannerTimer = 0;
    this.syncBodyState();
    this.emitHud(true);
  }

  toggleMute() {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud(true);
  }

  switchWeapon(id: WeaponId, silent = false) {
    if (!this.unlockedWeapons.includes(id)) return;
    if (this.weaponId === id && !silent) return;
    this.weaponId = id;
    this.reloadTimer = 0;
    this.pendingAutoReloadTimer = 0;
    this.audio.cancelReloadAudio();
    this.pumpAnim = 0;
    this.boltAnim = 0;
    this.ads = false;
    this.equipAnim = silent ? 0 : 1.0;

    (Object.keys(this.viewmodels) as WeaponId[]).forEach((k) => {
      const vm = this.viewmodels[k];
      vm.group.visible = k === id;
      vm.muzzleFlash.visible = false;
      const restZ = k === 'rifle' ? -0.15 : k === 'sniper' ? -0.14 : k === 'smg' ? -0.18 : 0;
      vm.magMesh.position.set(0, vm.magRestY, restZ);
      vm.magMesh.rotation.set(0, 0, 0);
      vm.magMesh.visible = k === 'launcher' ? this.ammoState.launcher.mag > 0 : true;
      if (vm.boltMesh) {
        vm.boltMesh.position.z = k === 'sniper' ? 0.02 : -0.09;
        vm.boltMesh.rotation.z = 0;
      }
      if (vm.pumpMesh) {
        vm.pumpMesh.position.z = -0.34;
      }
    });
    if (this.sharedMuzzleLight) this.sharedMuzzleLight.intensity = 0;
    this.activeVm = this.viewmodels[id];
    this.operatorRig?.setWeaponVariant(id);

    if (!silent) {
      this.audio.playClick(0.11, id === 'shotgun' || id === 'launcher' ? 560 : 980);
      if (this.multiplayerMode) {
        this.mpClient.sendState(
          {
            x: this.playerX,
            y: this.playerY,
            z: this.playerZ,
            yaw: this.playerYaw,
            pitch: this.playerPitch,
            crouching: this.crouching,
            sliding: this.isSliding,
            sprinting: this.sprinting,
            superSprinting: this.superSprinting,
            ads: this.ads,
            reloading: this.reloadTimer > 0,
            weaponId: this.weaponId,
          },
          true
        );
      }
      this.emitHud(true);
    }
  }

  private collectWeaponPickup(wp: WeaponPickupEntity) {
    if (wp.collected) return;
    wp.collected = true;
    wp.group.visible = false;
    if (!this.unlockedWeapons.includes(wp.weaponId)) {
      this.unlockedWeapons.push(wp.weaponId);
      const spec = WEAPONS[wp.weaponId];
      this.ammoState[wp.weaponId] = { mag: spec.magSize, reserve: spec.reserveStart };
    } else {
      const spec = WEAPONS[wp.weaponId];
      this.ammoState[wp.weaponId].reserve += spec.magSize * 2;
    }
    this.audio.playWeaponPickup();
    this.waveBannerText = `ПОДОБРАНО: ${WEAPONS[wp.weaponId].name}`;
    this.waveBannerTimer = 2.0;
    this.switchWeapon(wp.weaponId);
    this.emitHud(true);
  }

  private tryReload() {
    if (this.phase !== 'playing' || this.activeVehicle || this.reloadTimer > 0) return;
    const spec = WEAPONS[this.weaponId];
    const st = this.ammoState[this.weaponId];
    if (st.mag >= spec.magSize || st.reserve <= 0) return;
    this.reloadTimer = spec.reloadTime * this.classStats.reloadMult;
    this.pendingAutoReloadTimer = 0;
    this.ads = false;
    this.superSprinting = false;
    this.superSprintLatch = false;
    this.audio.playReloadSequence(this.weaponId, this.reloadTimer);
    this.emitHud(true);
  }

  private syncBodyState() {
    document.body.dataset.state =
      this.phase === 'victory' || this.phase === 'defeat' ? 'gameover' : this.phase;
  }

  private pushKillFeed(label: string, headshot: boolean, explosion: boolean, boss = false) {
    this.killFeed.unshift({ id: this.nextKillId++, label, headshot, explosion, boss });
    if (this.killFeed.length > 4) this.killFeed.pop();
  }

  private fireWeapon() {
    if (this.multiplayerMode && !this.localPlayerAlive) return;
    if (this.activeVehicle || this.reloadTimer > 0 || this.fireCooldown > 0 || this.equipAnim > 0.45) return;
    this.fireStanceTimer = Math.max(this.fireStanceTimer, 0.42);
    this.sprinting = false;
    this.superSprinting = false;
    this.superSprintLatch = false;
    const spec = WEAPONS[this.weaponId];
    const st = this.ammoState[this.weaponId];

    if (st.mag <= 0) {
      if (st.reserve > 0) this.tryReload();
      else this.audio.playClick(0.08, 420);
      return;
    }

    st.mag -= 1;
    this.fireCooldown = spec.fireInterval;
    this.muzzleTimer = 0.048;
    this.activeVm.muzzleFlash.visible = true;
    this.activeVm.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    this.sharedMuzzleLight.color.setHex(this.weaponId === 'launcher' ? 0xff8c24 : this.weaponId === 'sniper' ? 0xffe0a8 : 0xffb558);
    this.sharedMuzzleLight.intensity = this.weaponId === 'shotgun' || this.weaponId === 'launcher' ? 5.6 : 3.2;

    this.recoilKick = this.weaponId === 'shotgun' || this.weaponId === 'launcher' ? 0.145 : this.weaponId === 'sniper' ? 0.13 : 0.062;
    this.playerAnimRecoil = this.weaponId === 'shotgun' || this.weaponId === 'launcher' ? 1.2 : this.weaponId === 'sniper' ? 1.15 : 0.88;
    this.recoilClimb = Math.min(0.18, this.recoilClimb + spec.recoilPitch);
    this.playerYaw += (Math.random() - 0.5) * spec.recoilYaw * 2;
    this.trauma = Math.min(1, this.trauma + spec.shake * 0.65);

    // Crisp warm muzzle spark flecks instead of opaque smoke cubes
    const muzzleWorld = this._v3.set(this.ads ? 0 : 0.19, -0.11, -0.78);
    this.camera.localToWorld(muzzleWorld);
    this.spawnParticles(muzzleWorld.x, muzzleWorld.y, muzzleWorld.z, 3, 2.2, 0xffd078, 0.022, 0.16, 4.5);

    if (this.weaponId === 'shotgun') {
      this.pumpAnim = 0.58;
      this.audio.playShotgunBlast();
    } else if (this.weaponId === 'sniper') {
      this.boltAnim = 0.88;
      // Pull out of scope briefly so player sees the bolt cycle after every shot
      if (this.ads) this.ads = false;
      this.audio.playSniperShot();
      this.audio.playSniperBoltCycle(220);
    } else if (this.weaponId === 'smg') {
      this.audio.playSmgShot();
    } else if (this.weaponId === 'launcher') {
      this.audio.playLauncherShot();
    } else {
      this.audio.playRifleShot();
    }

    // Projectile weapon (РПГ-7 «ГРОМ» rocket!)
    if (spec.projectile) {
      // Cap live rockets to prevent unbounded allocations
      if (this.projectiles.length >= 16) {
        const oldest = this.projectiles.shift();
        if (oldest) this.scene.remove(oldest.mesh);
      }
      const dir = this._v1.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
      const vx = dir.x * 38;
      const vy = dir.y * 38 + 2.2;
      const vz = dir.z * 38;
      const mesh = buildRocketProjectileMesh();
      mesh.position.copy(muzzleWorld);
      mesh.lookAt(muzzleWorld.x + vx, muzzleWorld.y + vy, muzzleWorld.z + vz);
      this.scene.add(mesh);
      this.projectiles.push({
        mesh,
        x: muzzleWorld.x,
        y: muzzleWorld.y,
        z: muzzleWorld.z,
        vx,
        vy,
        vz,
        life: 3.5,
        splashRadius: spec.splashRadius ?? 7.4,
        damage: spec.damage,
      });
      if (this.multiplayerMode) {
        this.mpClient.sendState({
          x: this.playerX,
          y: this.playerY,
          z: this.playerZ,
          yaw: this.playerYaw,
          pitch: this.playerPitch,
          crouching: this.crouching,
          sliding: this.isSliding,
          sprinting: this.sprinting,
          superSprinting: this.superSprinting,
          ads: this.ads,
          reloading: this.reloadTimer > 0,
          lean: Number(this.leanAmount.toFixed(2)),
          weaponId: this.weaponId,
        }, true);
        this.mpClient.sendShot({
          weaponId: this.weaponId,
          muzzle: { x: muzzleWorld.x, y: muzzleWorld.y, z: muzzleWorld.z },
          end: {
            x: muzzleWorld.x + dir.x * 38,
            y: muzzleWorld.y + dir.y * 38,
            z: muzzleWorld.z + dir.z * 38,
          },
          velocity: { x: vx, y: vy, z: vz },
          yaw: this.playerYaw,
          pitch: this.playerPitch,
          hits: [],
        });
      }
      // Hide the PG-7V warhead immediately after launch so the empty tube is clearly visible
      this.activeVm.magMesh.visible = false;
      if (st.mag === 0 && st.reserve > 0) this.pendingAutoReloadTimer = 0.36;
      this.emitHud(true);
      return;
    }

    // Hitscan raycast using zero-GC reusable buffers & lightweight hitboxes
    this._enemyHitObjects.length = 0;
    this._hitOwnerMap.clear();
    this._remoteHitMap.clear();
    this._domBotHitMap.clear();
    this._raycastTargets.length = 0;

    if (this.multiplayerMode) {
      for (const rp of this.remotePlayers.values()) {
        if (!rp.alive) continue;
        if ((this.multiplayerModeKind === 'ctf' || this.multiplayerModeKind === 'domination') && this.localPlayerTeam && rp.team === this.localPlayerTeam) continue;
        for (let j = 0; j < rp.rig.hitMeshes.length; j++) {
          const hm = rp.rig.hitMeshes[j];
          // Skip lower legs hitbox when player is seated inside car body
          if (rp.vehicleId && hm.mesh === rp.rig.legsHit) continue;
          this._raycastTargets.push(hm.mesh);
          this._remoteHitMap.set(hm.mesh, { playerId: rp.id, isHead: hm.isHead });
        }
      }
    } else if (this.soloDomination) {
      for (let i = 0; i < this.soloDominationBots.length; i++) {
        const b = this.soloDominationBots[i];
        if (!b.alive || b.team === (this.localPlayerTeam ?? 'alpha')) continue;
        for (let j = 0; j < b.rig.hitMeshes.length; j++) {
          const hm = b.rig.hitMeshes[j];
          this._raycastTargets.push(hm.mesh);
          this._domBotHitMap.set(hm.mesh, { botId: b.id, isHead: hm.isHead });
        }
      }
    } else {
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (e.state === 'dead') continue;
        for (let j = 0; j < e.rig.hitMeshes.length; j++) {
          const hm = e.rig.hitMeshes[j];
          this._enemyHitObjects.push(hm.mesh);
          this._raycastTargets.push(hm.mesh);
          this._hitOwnerMap.set(hm.mesh, { enemy: e, isHead: hm.isHead });
        }
      }
    }
    if (this.activeMapId === 'zarya') {
      for (let i = 0; i < this.barrels.length; i++) {
        const b = this.barrels[i];
        if (!b.exploded) this._raycastTargets.push(b.hitMesh);
      }
    }
    for (let i = 0; i < this.worldHitMeshes.length; i++) {
      this._raycastTargets.push(this.worldHitMeshes[i]);
    }
    this.syncVehicleObstacles();

    const spread = this.ads ? spec.adsSpreadRad : spec.spreadRad;
    let anyHit = false;
    let anyHead = false;
    let anyKill = false;
    const mpHits: Array<{ targetPlayerId: string; isHead: boolean }> = [];
    let lastEnd = {
      x: muzzleWorld.x,
      y: muzzleWorld.y,
      z: muzzleWorld.z,
    };

    for (let p = 0; p < spec.pellets; p++) {
      const sx = (Math.random() - 0.5) * 2 * spread;
      const sy = (Math.random() - 0.5) * 2 * spread;
      this._v2D.set(sx, sy);
      this._raycaster.setFromCamera(this._v2D, this.camera);
      this._raycaster.far = spec.range;

      // Check oriented vehicle boxes so bullets spark on cars instead of passing through
      let vehHitDist = Infinity;
      for (let vi = 0; vi < this._vehicleObstacles.length; vi++) {
        const d = rayIntersectVehicleOBB(
          this._raycaster.ray.origin,
          this._raycaster.ray.direction,
          this._vehicleObstacles[vi],
          spec.range
        );
        if (d !== null && d < vehHitDist) vehHitDist = d;
      }

      const hits = this._raycaster.intersectObjects(this._raycastTargets, false);
      const hit = hits.length > 0 ? hits[0] : null;
      const remotePreInfo = hit ? this._remoteHitMap.get(hit.object) : undefined;
      const remotePrePlayer = remotePreInfo ? this.remotePlayers.get(remotePreInfo.playerId) : undefined;
      const hitSeatedDriverVehicleId = remotePrePlayer?.vehicleId ?? null;

      // Re-check vehicle OBB occlusion, allowing shots through a seated driver's OWN car glass
      let blockingVehDist = vehHitDist;
      if (hitSeatedDriverVehicleId) {
        blockingVehDist = Infinity;
        for (let vi = 0; vi < this._vehicleObstacles.length; vi++) {
          const vObs = this._vehicleObstacles[vi];
          if (vObs.id === hitSeatedDriverVehicleId) continue;
          const d = rayIntersectVehicleOBB(
            this._raycaster.ray.origin,
            this._raycaster.ray.direction,
            vObs,
            spec.range
          );
          if (d !== null && d < blockingVehDist) blockingVehDist = d;
        }
      }

      if (blockingVehDist < Infinity && (!hit || blockingVehDist < hit.distance)) {
        this._v2.copy(this._raycaster.ray.origin).addScaledVector(this._raycaster.ray.direction, blockingVehDist);
        lastEnd = { x: this._v2.x, y: this._v2.y, z: this._v2.z };
        this.spawnTracer(muzzleWorld, this._v2, 0xffd782, 0.065);
        this.spawnParticles(this._v2.x, this._v2.y, this._v2.z, 5, 4.4, 0xffd170, 0.055, 0.25, 11);
      } else if (hit) {
        lastEnd = { x: hit.point.x, y: hit.point.y, z: hit.point.z };
        this.spawnTracer(muzzleWorld, hit.point, this.weaponId === 'sniper' ? 0x9ceeff : 0xffd782, this.weaponId === 'sniper' ? 0.14 : 0.065);

        const remoteInfo = this._remoteHitMap.get(hit.object);
        const domBotInfo = this._domBotHitMap.get(hit.object);
        const enemyInfo = this._hitOwnerMap.get(hit.object);
        if (remoteInfo) {
          anyHit = true;
          if (remoteInfo.isHead) anyHead = true;
          mpHits.push({ targetPlayerId: remoteInfo.playerId, isHead: remoteInfo.isHead });
          this.spawnParticles(hit.point.x, hit.point.y, hit.point.z, remoteInfo.isHead ? 10 : 5, 5.5, remoteInfo.isHead ? 0xffd54f : 0xff5a36, 0.075, 0.34, 9);
        } else if (domBotInfo) {
          const bot = this.soloDominationBots.find((item) => item.id === domBotInfo.botId);
          if (bot && bot.alive) {
            const baseDmg = domBotInfo.isHead && this.weaponId === 'sniper' ? spec.damage * 1.15 : spec.damage;
            const rawDmg = computeHitDamage(baseDmg, domBotInfo.isHead, hit.distance, spec.falloffStart, spec.falloffEnd);
            const dmg = domBotInfo.isHead ? Math.round(rawDmg * this.classStats.headshotMult) : rawDmg;
            anyHit = true;
            if (domBotInfo.isHead) anyHead = true;
            bot.hp -= dmg;
            bot.hitFlashTimer = 0.12;
            bot.rig.armorMat.emissive.setHex(0xffffff);
            bot.rig.armorMat.emissiveIntensity = 0.55;
            this.spawnParticles(hit.point.x, hit.point.y, hit.point.z, domBotInfo.isHead ? 10 : 5, 5.5, domBotInfo.isHead ? 0xffd54f : 0xff5a36, 0.075, 0.34, 9);
            if (bot.hp <= 0) {
              bot.alive = false;
              bot.respawnTimer = 4.2;
              bot.rig.root.visible = false;
              anyKill = true;
              this.kills += 1;
              if (domBotInfo.isHead) this.headshots += 1;
              this.score += domBotInfo.isHead ? 175 : 100;
              this.pushKillFeed(`ВЫ → ${bot.name}`, domBotInfo.isHead, false, true);
            } else {
              bot.rig.updateBadge(bot.name, bot.hp, bot.maxHp, TEAM_COLORS[bot.team].hex);
            }
          }
        } else if (enemyInfo) {
          const { enemy, isHead } = enemyInfo;
          const baseDmg = isHead && this.weaponId === 'sniper' ? spec.damage * 1.15 : spec.damage;
          const rawDmg = computeHitDamage(baseDmg, isHead, hit.distance, spec.falloffStart, spec.falloffEnd);
          const dmg = isHead ? Math.round(rawDmg * this.classStats.headshotMult) : rawDmg;
          anyHit = true;
          if (isHead) anyHead = true;
          this.spawnParticles(hit.point.x, hit.point.y, hit.point.z, isHead ? 10 : 5, 5.5, isHead ? 0xffd54f : 0xff5a36, 0.075, 0.34, 9);
          if (this.damageEnemy(enemy, dmg, isHead, false, this._raycaster.ray.direction)) anyKill = true;
        } else if (hit.object.userData?.barrelId) {
          const barrel = this.barrels.find((b) => b.id === hit.object.userData.barrelId);
          if (barrel && !barrel.exploded) {
            barrel.hp -= spec.damage;
            this.spawnParticles(hit.point.x, hit.point.y, hit.point.z, 6, 4.5, 0xffb347, 0.07, 0.25, 10);
            if (barrel.hp <= 0) {
              this.explodeBarrel(barrel);
              anyHit = true;
            }
          }
        } else {
          this.spawnParticles(hit.point.x, hit.point.y, hit.point.z, 5, 3.8, 0xb8b2a2, 0.08, 0.36, 11);
        }
      } else {
        this._v2.copy(this._raycaster.ray.origin).addScaledVector(this._raycaster.ray.direction, 70);
        lastEnd = { x: this._v2.x, y: this._v2.y, z: this._v2.z };
        this.spawnTracer(muzzleWorld, this._v2, 0xffd782, 0.055);
      }
    }

    if (this.multiplayerMode) {
      this.mpClient.sendState({
        x: this.playerX,
        y: this.playerY,
        z: this.playerZ,
        yaw: this.playerYaw,
        pitch: this.playerPitch,
        crouching: this.crouching,
        sliding: this.isSliding,
        sprinting: this.sprinting,
        superSprinting: this.superSprinting,
        ads: this.ads,
        reloading: this.reloadTimer > 0,
        lean: Number(this.leanAmount.toFixed(2)),
        weaponId: this.weaponId,
      }, true);
      this.mpClient.sendShot({
        weaponId: this.weaponId,
        muzzle: { x: muzzleWorld.x, y: muzzleWorld.y, z: muzzleWorld.z },
        end: lastEnd,
        yaw: this.playerYaw,
        pitch: this.playerPitch,
        hits: mpHits,
      });
    }

    if (anyHit) {
      this.audio.playHitmarker(anyHead);
      if (anyKill) {
        this.hitstopTimer = Math.max(this.hitstopTimer, spec.hitstop);
        this.audio.playKillConfirm();
      }
      this.callbacks.onHitmarker(anyHead, anyKill);
    }

    if (st.mag === 0 && st.reserve > 0) this.tryReload();
    this.emitHud(true);
  }

  private spawnExplosionVfx(x: number, y: number, z: number) {
    this.shockwaveRing.position.set(x, Math.max(0.08, y * 0.2 + 0.08), z);
    this.shockwaveRing.scale.setScalar(0.5);
    (this.shockwaveRing.material as THREE.MeshBasicMaterial).opacity = 0.9;
    this.shockwaveRing.visible = true;
    this.shockwaveTimer = 0.44;

    this.spawnParticles(x, y + 0.4, z, 36, 11.5, 0xff8c24, 0.28, 0.72, 6);
    this.spawnParticles(x, y + 0.7, z, 20, 7.2, 0x3b3530, 0.34, 0.95, 2.2);
  }

  private detonateExplosion(x: number, y: number, z: number, radius: number, maxDamage: number, selfMax = 28) {
    this.audio.playExplosion();
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.065);
    this.trauma = Math.min(1, this.trauma + 0.85);
    this.spawnExplosionVfx(x, y, z);

    const blastOrigin = { x, y, z };
    if (this.multiplayerMode) {
      this.mpClient.sendExplosion(blastOrigin);
    } else {
      for (const e of this.enemies) {
        if (e.state === 'dead') continue;
        const d = Math.hypot(e.x - x, e.z - z);
        const dmg = Math.round(computeExplosionDamage(d, radius, maxDamage) * this.classStats.splashMult);
        if (dmg > 0 && !isExplosionBlocked(blastOrigin, { x: e.x, y: e.y, z: e.z }, this.activeColliders)) {
          const dx = (e.x - x) / (d || 1);
          const dz = (e.z - z) / (d || 1);
          this.damageEnemy(e, dmg, false, true, this._v1.set(dx, 0.3, dz));
        }
      }
      for (const b of this.soloDominationBots) {
        if (!b.alive || b.team === (this.localPlayerTeam ?? 'alpha')) continue;
        const d = Math.hypot(b.x - x, b.z - z);
        const dmg = Math.round(computeExplosionDamage(d, radius, maxDamage) * this.classStats.splashMult);
        if (dmg > 0 && !isExplosionBlocked(blastOrigin, { x: b.x, y: b.y, z: b.z }, this.activeColliders)) {
          b.hp -= dmg;
          if (b.hp <= 0) {
            b.alive = false;
            b.respawnTimer = 4.2;
            b.rig.root.visible = false;
            this.kills += 1;
            this.score += 125;
            this.pushKillFeed(`РПГ → ${b.name}`, false, false, true);
          }
        }
      }
    }

    if (this.activeMapId === 'zarya') {
      for (const other of this.barrels) {
        if (other.exploded) continue;
        if (Math.hypot(other.x - x, other.z - z) < radius * 0.8 && !isExplosionBlocked(blastOrigin, { x: other.x, y: 0, z: other.z }, this.activeColliders)) {
          other.hp = 0;
          const tid = window.setTimeout(() => {
            this.pendingTimeouts.delete(tid);
            if (!this.disposed && !other.exploded) this.explodeBarrel(other);
          }, 160);
          this.pendingTimeouts.add(tid);
        }
      }
    }

    if (!this.multiplayerMode) {
      const pd = Math.hypot(this.playerX - x, this.playerZ - z);
      const pDmg = computeExplosionDamage(pd, radius * 0.65, selfMax);
      if (pDmg > 0 && !isExplosionBlocked(blastOrigin, { x: this.playerX, y: this.playerY, z: this.playerZ }, this.activeColliders)) {
        this.applyPlayerDamage(pDmg);
      }
    }
  }

  private explodeBarrel(barrel: BarrelEntity) {
    if (barrel.exploded) return;
    barrel.exploded = true;
    barrel.group.visible = false;
    this.detonateExplosion(barrel.x, 0.5, barrel.z, 8.5, 210, 32);
  }

  private damageEnemy(
    enemy: EnemyEntity,
    dmg: number,
    isHead: boolean,
    fromExplosion: boolean,
    _dir: THREE.Vector3
  ): boolean {
    if (enemy.state === 'dead') return false;
    enemy.hp -= dmg;
    enemy.hitFlashTimer = 0.065;
    for (const mat of enemy.rig.flashMaterials) {
      mat.emissive.copy(this._whiteColor);
      mat.emissiveIntensity = 0.85;
    }

    if (enemy.hp <= 0) {
      enemy.state = 'dead';
      enemy.deathTimer = enemy.isBoss ? 0.72 : 0.45;
      enemy.rig.telegraphMat.opacity = 0;
      if (enemy.hasToken) {
        this.attackTokensInUse = Math.max(0, this.attackTokensInUse - 1);
        enemy.hasToken = false;
      }

      const pts = enemy.isBoss
        ? 1000 + (isHead ? 250 : 0)
        : (enemy.archetype === 'heavy' ? 250 : enemy.archetype === 'marksman' ? 160 : 100) + (isHead ? 75 : 0);
      this.score += pts;
      this.kills += 1;
      if (isHead) this.headshots += 1;
      this.saveBestScore();

      this.pushKillFeed(enemy.displayName, isHead, fromExplosion, enemy.isBoss);
      if (enemy.isBoss) {
        this.detonateExplosion(enemy.x, 1.4, enemy.z, 4.5, 0, 0);
        this.waveBannerText = `БОСС ${enemy.displayName} ПОВЕРЖЕН!`;
        this.waveBannerTimer = 2.4;
      } else {
        this.spawnParticles(enemy.x, enemy.y + 1.2, enemy.z, 18, 6.5, isHead ? 0xffc83d : 0xd94834, 0.11, 0.55, 13);
      }
      return true;
    }
    return false;
  }

  private applyPlayerDamage(amount: number) {
    if (this.phase !== 'playing' || amount <= 0) return;
    this.hp = Math.max(0, this.hp - amount);
    this.damageTaken += amount;
    this.trauma = Math.min(1, this.trauma + Math.min(0.65, amount / 28));
    this.audio.playPlayerHurt();
    this.callbacks.onDamageTaken();

    if (this.hp <= 0) {
      if (this.soloDomination) {
        if (this.soloRespawnTimer <= 0) {
          this.soloRespawnTimer = 3.0;
          this.reloadTimer = 0;
          this.audio.cancelReloadAudio();
          this.ads = false;
          this.isSliding = false;
          this.leanTarget = 0;
          this.leanAmount = 0;
          if (this.activeVehicle) {
            this.activeVehicle.rig.setDriverArmsVisible(false, 0);
            this.activeVehicle = null;
            this.audio.updateCarEngine(0, false);
          }
          this.weaponAnchor.visible = false;
          this.legsRig.root.visible = false;
          this.operatorRig.root.visible = false;
          this.saveBestScore();
        }
      } else if (this.defeatBeatTimer <= 0) {
        this.defeatBeatTimer = 0.55;
        this.audio.cancelReloadAudio();
        this.saveBestScore();
      }
    }
    this.emitHud(true);
  }

  private saveBestScore() {
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      try {
        window.localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
      } catch {
        // ignore storage errors
      }
    }
  }

  private updateDriving(dt: number) {
    const v = this.activeVehicle!;
    const throttle =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const steer =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const handbrake = this.keys.has('Space');

    const prevSpeed = v.speed;
    const next = stepVehicleKinematics(
      { x: v.x, z: v.z, yaw: v.yaw, speed: v.speed, steerAngle: v.steerAngle },
      { throttle, steer, handbrake },
      v.def.maxSpeed,
      v.def.accel,
      dt
    );

    this.syncVehicleObstacles();
    const mapClamp = this.activeMapId === 'rubezh' ? 9999 : PLAYABLE_RADIUS;
    const worldCol = resolveCircleCollisions(next.x, next.z, Math.max(v.def.halfW, 1.35), 0, this.activeColliders, mapClamp);
    const vehCol = resolveVehicleCollisions(worldCol.x, worldCol.z, Math.max(v.def.halfW, 1.35), 0, this._vehicleObstacles, v.def.id);
    const clampedVeh = clampToMapBounds(vehCol.x, vehCol.z, this.activeMapId);
    const hitAny = worldCol.collided || vehCol.collided || clampedVeh.clamped;
    v.x = clampedVeh.x;
    v.z = clampedVeh.z;
    v.yaw = next.yaw;
    v.steerAngle = next.steerAngle;
    if (hitAny && Math.abs(next.speed) > 2.5) {
      if (v.hitCooldown <= 0) {
        this.audio.playCarCrash();
        this.trauma = Math.min(1, this.trauma + Math.min(0.45, Math.abs(next.speed) * 0.025));
        v.hitCooldown = 0.28;
      }
      v.speed = -next.speed * 0.22;
    } else {
      v.speed = next.speed;
    }
    if (v.hitCooldown > 0) v.hitCooldown -= dt;

    // Suspension pitch on acceleration/braking & body roll on turns
    const accelG = (v.speed - prevSpeed) / Math.max(dt, 0.008);
    v.suspPitch = damp(v.suspPitch, THREE.MathUtils.clamp(-accelG * 0.0042, -0.055, 0.055), 8, dt);
    v.suspRoll = damp(v.suspRoll, THREE.MathUtils.clamp(-v.steerAngle * Math.abs(v.speed) * 0.0065, -0.065, 0.065), 8, dt);
    const driveWheelR = v.def.kind === 'truck' ? 0.52 : v.def.kind === 'jeep' ? 0.46 : v.def.kind === 'pickup' ? 0.42 : v.def.kind === 'suv' ? 0.4 : 0.35;
    v.wheelSpin += (v.speed * dt) / driveWheelR;

    v.rig.group.position.set(v.x, this.groundAt(v.x, v.z), v.z);
    v.rig.group.rotation.y = v.yaw;
    v.rig.bodyPivot.rotation.set(v.suspPitch, 0, v.suspRoll);
    // Smooth steering wheel + animated 1P sleeves (ONLY in first-person cockpit view!)
    v.rig.steeringWheel.rotation.z = v.steerAngle * 2.15;
    v.rig.setDriverArmsVisible(this.cameraMode === 'first', v.steerAngle);
    for (let i = 0; i < v.rig.wheels.length; i++) {
      const w = v.rig.wheels[i];
      w.rotation.order = 'YXZ';
      w.rotation.x = -v.wheelSpin;
      // Front wheels only are index 0 (FL) & 2 (FR); never steer truck's 3rd axle (4/5)!
      w.rotation.y = i === 0 || i === 2 ? v.steerAngle * 0.85 : 0;
    }

    // Ram enemies or remote players at speed!
    if (this.multiplayerMode) {
      if (Math.abs(v.speed) > 3.8) {
        for (const rp of this.remotePlayers.values()) {
          if (!rp.alive || rp.vehicleId) continue;
          if ((this.multiplayerModeKind === 'ctf' || this.multiplayerModeKind === 'domination') && this.localPlayerTeam && rp.team === this.localPlayerTeam) continue;
          if (Math.hypot(rp.x - v.x, rp.z - v.z) < 2.35) {
            this.mpClient.sendVehicleRam(rp.id);
            this.spawnParticles(rp.x, rp.y + 1.0, rp.z, 10, 6.2, 0xff8a36, 0.09, 0.36, 10);
            this.audio.playCarCrash();
            this.trauma = Math.min(1, this.trauma + 0.38);
            v.speed *= 0.84;
          }
        }
      }
      this.mpClient.sendVehicleState({
        id: v.def.id,
        x: v.x,
        z: v.z,
        yaw: v.yaw,
        speed: v.speed,
        steerAngle: v.steerAngle,
      });
    } else if (Math.abs(v.speed) > 5.5) {
      for (const e of this.enemies) {
        if (e.state === 'dead') continue;
        if (Math.hypot(e.x - v.x, e.z - v.z) < 2.2) {
          const ramDmg = Math.round(Math.abs(v.speed) * 9.5);
          const push = this._v1.set(-Math.sin(v.yaw), 0.25, -Math.cos(v.yaw));
          this.damageEnemy(e, ramDmg, false, false, push);
          this.spawnParticles(e.x, e.y + 1.0, e.z, 10, 6.2, 0xff8a36, 0.09, 0.36, 10);
          this.audio.playCarCrash();
          this.trauma = Math.min(1, this.trauma + 0.38);
          v.speed *= 0.82;
        }
      }
    }

    // Sync player position with driver seat
    this.playerX = v.x;
    this.playerZ = v.z;
    this.playerY = this.groundAt(v.x, v.z);
    this.playerYaw = v.yaw;
    this.audio.updateCarEngine(Math.abs(v.speed), true);

    const shake = this.trauma * this.trauma;
    if (this.cameraMode === 'third') {
      // Seat local operator cleanly inside car cabin so YOU are visible driving with animated arms!
      v.rig.bodyPivot.updateMatrixWorld(true);
      this._v1.copy(v.rig.driverSeatLocal);
      v.rig.bodyPivot.localToWorld(this._v1);
      this.operatorRig.root.visible = true;
      this.operatorRig.root.position.copy(this._v1);
      v.rig.bodyPivot.getWorldQuaternion(this.operatorRig.root.quaternion);
      this.operatorRig.root.scale.setScalar(v.rig.driverScale);
      this.operatorRig.weaponPivot.visible = false;
      const drivePose = computeHumanoidPose({
        time: this.totalTime,
        stridePhase: 0,
        moveSpeed: 0,
        pitch: 0,
        crouching: false,
        sliding: false,
        sprinting: false,
        superSprinting: false,
        ads: false,
        firing: false,
        reloadProgress: 0,
        recoilKick: 0,
        driving: true,
        steerAngle: v.steerAngle,
        idleSeed: 0.4,
      });
      this.applyHumanoidPose(
        this.operatorRig.torsoGroup,
        this.operatorRig.headGroup,
        this.operatorRig.leftHip,
        this.operatorRig.rightHip,
        this.operatorRig.leftKnee,
        this.operatorRig.rightKnee,
        this.operatorRig.leftAnkle,
        this.operatorRig.rightAnkle,
        this.operatorRig.rightShoulder,
        this.operatorRig.rightElbow,
        this.operatorRig.leftShoulder,
        this.operatorRig.leftElbow,
        this.operatorRig.weaponPivot,
        drivePose,
        dt,
        18
      );

      const sinY = Math.sin(v.yaw);
      const cosY = Math.cos(v.yaw);
      const pivotY = this.groundAt(v.x, v.z) + (v.def.kind === 'truck' ? 2.15 : v.def.kind === 'suv' || v.def.kind === 'jeep' ? 1.48 : 1.28);
      // KeyB lets player inspect straight through the windshield at their own seated driver!
      const idealX = this.inspectFront ? v.x - sinY * 2.55 - cosY * 0.62 : v.x + sinY * 5.8 + cosY * 0.25;
      const idealY = this.inspectFront ? pivotY + 0.24 : pivotY + 1.55;
      const idealZ = this.inspectFront ? v.z - cosY * 2.55 + sinY * 0.62 : v.z + cosY * 5.8 - sinY * 0.25;
      this.camera.position.set(idealX, idealY, idealZ);
      this.camera.lookAt(
        this.inspectFront ? v.x - cosY * 0.34 : v.x - sinY * 2.0,
        this.inspectFront ? pivotY - 0.14 : pivotY + 0.08,
        this.inspectFront ? v.z + sinY * 0.34 : v.z - cosY * 2.0
      );
      const targetFov = 70 + Math.min(8, Math.abs(v.speed) * 0.32);
      if (Math.abs(this.camera.fov - targetFov) > 0.08) {
        this.camera.fov = damp(this.camera.fov, targetFov, 8, dt);
        this.camera.updateProjectionMatrix();
      }
    } else {
      // Strictly First-Person Cockpit Camera!
      const eyeWorld = this._v3.copy(v.rig.driverEyeLocal);
      v.rig.bodyPivot.localToWorld(eyeWorld);
      const vib = Math.abs(v.speed) * 0.00055 * Math.sin(this.totalTime * 42);
      this.camera.position.set(eyeWorld.x, eyeWorld.y + vib, eyeWorld.z);
      const targetFov = 70 + Math.min(10, Math.abs(v.speed) * 0.42);
      if (Math.abs(this.camera.fov - targetFov) > 0.08) {
        this.camera.fov = damp(this.camera.fov, targetFov, 8, dt);
        this.camera.updateProjectionMatrix();
      }
      this._euler.set(
        THREE.MathUtils.clamp(this.playerPitch * 0.32 + v.suspPitch * 0.65, -0.45, 0.35),
        v.yaw + v.steerAngle * 0.14,
        v.suspRoll * 0.45 + Math.sin(this.totalTime * 51) * 0.02 * shake,
        'YXZ'
      );
      this.camera.quaternion.setFromEuler(this._euler);
    }
  }

  private updatePlayer(dt: number) {
    if (this.activeVehicle) {
      this.updateDriving(dt);
      return;
    }

    const forward = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const strafe = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    const crouchHeld = this.keys.has('KeyC') || this.keys.has('ControlLeft');
    const shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const isMovingInput = Math.abs(forward) > 0 || Math.abs(strafe) > 0;

    if (this.slideCooldown > 0) this.slideCooldown = Math.max(0, this.slideCooldown - dt);
    if (this.superSprintGraceTimer > 0) this.superSprintGraceTimer = Math.max(0, this.superSprintGraceTimer - dt);

    const fireInput = this.mouseFireHeld || this.mouseFireJustPressed || this.keys.has('KeyF');
    if (fireInput && this.reloadTimer <= 0) {
      this.fireStanceTimer = 0.42;
      this.superSprintLatch = false;
    } else if (this.fireStanceTimer > 0) {
      this.fireStanceTimer = Math.max(0, this.fireStanceTimer - dt);
    }

    const canKeepSuper =
      this.superSprintLatch &&
      !this.ads &&
      !crouchHeld &&
      this.fireStanceTimer <= 0 &&
      this.reloadTimer <= 0 &&
      this.stamina > 6 &&
      (forward > 0 || this.superSprintGraceTimer > 0);
    if (!canKeepSuper) {
      this.superSprintLatch = false;
    }

    // Launch Tactical Slide when running/sprinting + pressing crouch simultaneously!
    const wantsSprint = canSprint({
      shiftHeld,
      superSprintLatch: this.superSprintLatch,
      forward,
      ads: this.ads,
      crouching: false,
      stamina: this.stamina,
      fireStanceTimer: this.fireStanceTimer,
    });
    if (canStartSlide(wantsSprint || this.sprinting || this.superSprinting, crouchHeld, this.onGround, this.isSliding, this.slideCooldown, this.stamina, isMovingInput)) {
      this.isSliding = true;
      this.slideTimer = SLIDE_DURATION;
      this.stamina = Math.max(0, this.stamina - 16);
      this.ads = false;
      this.superSprinting = false;
      this.superSprintLatch = false;
      const sinY = Math.sin(this.playerYaw);
      const cosY = Math.cos(this.playerYaw);
      const dirX = -sinY * forward + cosY * strafe;
      const dirZ = -cosY * forward - sinY * strafe;
      const len = Math.hypot(dirX, dirZ) || 1;
      this.slideDirX = dirX / len;
      this.slideDirZ = dirZ / len;
      this.audio.playSlide();
      this.spawnParticles(this.playerX, this.playerY + 0.15, this.playerZ, 8, 3.2, 0xa89d85, 0.11, 0.42, 7);
    }

    let moveX = 0;
    let moveZ = 0;
    let speed = 6.8 * this.classStats.speedMult;

    if (this.isSliding) {
      this.slideTimer -= dt;
      const ratio = 1 - Math.max(0, this.slideTimer / SLIDE_DURATION);
      speed = computeSlideSpeed(ratio) * this.classStats.slideMult;
      moveX = this.slideDirX;
      moveZ = this.slideDirZ;
      this.sprinting = false;
      this.superSprinting = false;
      this.crouching = true;

      this.slideDustAccum += dt;
      if (this.slideDustAccum > 0.06) {
        this.slideDustAccum = 0;
        this.spawnParticles(this.playerX, this.playerY + 0.1, this.playerZ, 2, 2.2, 0x9b9484, 0.09, 0.36, 5);
      }

      if (this.slideTimer <= 0 || !this.onGround) {
        this.isSliding = false;
        this.slideCooldown = SLIDE_COOLDOWN;
      }
    } else {
      this.crouching = crouchHeld;
      this.sprinting = canSprint({
        shiftHeld,
        superSprintLatch: this.superSprintLatch,
        forward,
        ads: this.ads,
        crouching: this.crouching,
        stamina: this.stamina,
        fireStanceTimer: this.fireStanceTimer,
      });
      this.superSprinting = this.sprinting && this.superSprintLatch && this.reloadTimer <= 0;
      if (this.superSprinting) this.stamina = Math.max(0, this.stamina - dt * 32);
      else if (this.sprinting) this.stamina = Math.max(0, this.stamina - dt * 24);
      else this.stamina = Math.min(100, this.stamina + dt * 19 * this.classStats.staminaRegenMult);

      speed = computePlayerMoveSpeed({
        crouching: this.crouching,
        ads: this.ads,
        sprinting: this.sprinting,
        superSprinting: this.superSprinting,
        speedMult: this.classStats.speedMult,
      });
      const sinY = Math.sin(this.playerYaw);
      const cosY = Math.cos(this.playerYaw);
      moveX = -sinY * forward + cosY * strafe;
      moveZ = -cosY * forward - sinY * strafe;
      const len = Math.hypot(moveX, moveZ);
      if (len > 1) {
        moveX /= len;
        moveZ /= len;
      }
    }

    this.syncVehicleObstacles();
    const mapClamp = this.activeMapId === 'rubezh' ? 9999 : PLAYABLE_RADIUS;
    const worldRes = resolveCircleCollisions(
      this.playerX + moveX * speed * dt,
      this.playerZ + moveZ * speed * dt,
      PLAYER_RADIUS,
      this.playerY,
      this.activeColliders,
      mapClamp
    );
    const resolved = resolveVehicleCollisions(
      worldRes.x,
      worldRes.z,
      PLAYER_RADIUS,
      this.playerY,
      this._vehicleObstacles
    );
    const clampedP = clampToMapBounds(resolved.x, resolved.z, this.activeMapId);
    const moved = Math.hypot(clampedP.x - this.playerX, clampedP.z - this.playerZ);
    this.playerX = clampedP.x;
    this.playerZ = clampedP.z;

    if (this.onGround && moved > 0.002 && !this.isSliding) {
      this.distanceMoved += moved;
      this.stepAccum += moved;
      const stepDist = this.superSprinting ? 1.85 : this.sprinting ? 2.1 : this.crouching ? 1.5 : 1.78;
      if (this.stepAccum >= stepDist) {
        this.stepAccum = 0;
        this.audio.playFootstep(this.sprinting, this.surfaceAt(this.playerX, this.playerZ), this.crouching);
      }
    }

    // Coyote time + jump buffering (slide-jump cancels cleanly with momentum!)
    if (this.onGround) this.coyoteTimer = 0.1;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.playerVy = this.isSliding ? 8.1 : 7.5;
      this.isSliding = false;
      this.onGround = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.audio.playFootstep(false, this.surfaceAt(this.playerX, this.playerZ), this.crouching);
    }

    // Gravity & landing dip
    this.wasOnGround = this.onGround;
    this.playerVy -= 20.5 * dt;
    this.playerY += this.playerVy * dt;
    const terrainFloorY = this.groundAt(this.playerX, this.playerZ);
    const supportY = Math.max(
      terrainFloorY,
      supportHeightAt(this.playerX, this.playerZ, PLAYER_RADIUS, this.playerY, this.activeColliders, this.activeMapId),
      vehicleSupportHeightAt(this.playerX, this.playerZ, PLAYER_RADIUS, this.playerY, this._vehicleObstacles)
    );
    if (this.playerY <= supportY) {
      if (!this.wasOnGround && this.playerVy < -3) {
        this.landDip = Math.min(0.16, Math.abs(this.playerVy) * 0.015);
        this.audio.playFootstep(true, this.surfaceAt(this.playerX, this.playerZ), false);
      }
      this.playerY = supportY;
      this.playerVy = 0;
      this.onGround = true;
    } else {
      this.onGround = false;
    }
    this.landDip = damp(this.landDip, 0, 12, dt);

    // Health/ammo pickup auto-collection (both Zarya compound and Rubezh 417k m² supply crates)
    if (this.activeMapId === 'zarya') {
      for (const p of this.pickups) {
        if (!p.active) continue;
        if (Math.hypot(this.playerX - p.x, this.playerZ - p.z) < 1.9) {
          if (p.kind === 'medkit' && this.hp < this.maxHp) {
            this.hp = Math.min(this.maxHp, this.hp + 45);
            this.hpGhost = Math.max(this.hpGhost, this.hp);
            p.active = false;
            p.respawnTimer = 18;
            p.group.visible = false;
            this.audio.playPickup(true);
            this.emitHud(true);
          } else if (p.kind === 'ammo') {
            this.ammoState.rifle.reserve = Math.min(180, this.ammoState.rifle.reserve + 45);
            this.ammoState.shotgun.reserve = Math.min(48, this.ammoState.shotgun.reserve + 12);
            this.ammoState.sniper.reserve = Math.min(35, this.ammoState.sniper.reserve + 8);
            this.ammoState.smg.reserve = Math.min(240, this.ammoState.smg.reserve + 60);
            this.ammoState.launcher.reserve = Math.min(20, this.ammoState.launcher.reserve + 4);
            p.active = false;
            p.respawnTimer = 18;
            p.group.visible = false;
            this.audio.playPickup(false);
            this.emitHud(true);
          }
        }
      }
    } else if (this.activeMapId === 'rubezh' && this.largeMapRig) {
      for (const p of this.largeMapRig.pickups) {
        if (!p.active) continue;
        if (Math.hypot(this.playerX - p.x, this.playerZ - p.z) < 2.25) {
          if (p.def.kind === 'medkit' && this.hp < this.maxHp) {
            this.hp = Math.min(this.maxHp, this.hp + 45);
            this.hpGhost = Math.max(this.hpGhost, this.hp);
            p.active = false;
            p.respawnTimer = 18;
            p.crateMesh.visible = false;
            p.beacon.visible = false;
            this.audio.playPickup(true);
            this.emitHud(true);
          } else if (p.def.kind === 'ammo') {
            this.ammoState.rifle.reserve = Math.min(240, this.ammoState.rifle.reserve + 60);
            this.ammoState.shotgun.reserve = Math.min(64, this.ammoState.shotgun.reserve + 16);
            this.ammoState.sniper.reserve = Math.min(45, this.ammoState.sniper.reserve + 10);
            this.ammoState.smg.reserve = Math.min(300, this.ammoState.smg.reserve + 75);
            this.ammoState.launcher.reserve = Math.min(24, this.ammoState.launcher.reserve + 4);
            p.active = false;
            p.respawnTimer = 18;
            p.crateMesh.visible = false;
            p.beacon.visible = false;
            this.audio.playPickup(false);
            this.waveBannerText = 'БОЕПРИПАСЫ ПОПОЛНЕНЫ';
            this.waveBannerTimer = 1.6;
            this.emitHud(true);
          }
        }
      }
    }

    // Nearby civilian vehicle proximity prompt
    this.nearbyVehicle = null;
    for (const vh of this.vehicles) {
      if (Math.hypot(this.playerX - vh.x, this.playerZ - vh.z) < 4.0) {
        this.nearbyVehicle = vh;
        break;
      }
    }

    // World weapon pickup proximity prompt & auto-collect when walking straight over it (Zarya compound)
    this.nearbyWeaponPickup = null;
    if (this.activeMapId === 'zarya') {
      for (const wp of this.weaponPickups) {
        if (wp.collected) continue;
        const d = Math.hypot(this.playerX - wp.x, this.playerZ - wp.z);
        if (d < 1.65) {
          this.collectWeaponPickup(wp);
          break;
        } else if (d < 4.2) {
          this.nearbyWeaponPickup = wp;
        }
      }
    }

    // Smooth eye height, tactical Q/E corner-peeking lean with wall-clip raycast, FOV, and camera recoil
    const targetEye = this.isSliding ? SLIDE_EYE_HEIGHT : this.crouching ? PLAYER_CROUCH_HEIGHT : PLAYER_EYE_HEIGHT;
    this.eyeHeight = damp(this.eyeHeight, targetEye, 15, dt);
    if (this.superSprinting || this.sprinting || this.isSliding) {
      this.leanTarget = 0;
    }
    let safeLeanTarget = this.leanTarget;
    if (Math.abs(safeLeanTarget) > 0.01) {
      const leanMaxDist = 0.40;
      const rightX = Math.cos(this.playerYaw);
      const rightZ = -Math.sin(this.playerYaw);
      this._v1.set(this.playerX, this.playerY + this.eyeHeight, this.playerZ);
      this._v2.set(rightX * Math.sign(safeLeanTarget), 0, rightZ * Math.sign(safeLeanTarget));
      this._raycaster.set(this._v1, this._v2);
      this._raycaster.far = leanMaxDist + 0.16;
      const leanHits = this._raycaster.intersectObjects(this.worldHitMeshes, false);
      if (leanHits.length > 0) {
        const clamped = Math.max(0, leanHits[0].distance - 0.16);
        safeLeanTarget = Math.sign(safeLeanTarget) * Math.min(1, clamped / leanMaxDist);
      }
    }
    this.leanAmount = damp(this.leanAmount, safeLeanTarget, 14, dt);
    const targetRoll = this.isSliding ? -0.078 : strafe * -0.012 - this.leanAmount * 0.225;
    this.cameraRoll = damp(this.cameraRoll, targetRoll, 13, dt);

    const spec = WEAPONS[this.weaponId];
    const targetFov = this.ads ? spec.adsFov : this.isSliding ? 79 : this.superSprinting ? 82 : this.sprinting ? 75 : 68;
    const newFov = damp(this.camera.fov, targetFov, 13, dt);
    if (Math.abs(newFov - this.camera.fov) > 0.04) {
      this.camera.fov = newFov;
      this.camera.updateProjectionMatrix();
    }

    this.recoilClimb = damp(this.recoilClimb, 0, 11, dt);
    this.recoilKick = damp(this.recoilKick, 0, 16, dt);
    this.swayX = damp(this.swayX, 0, 10, dt);
    this.swayY = damp(this.swayY, 0, 10, dt);
    if (this.equipAnim > 0) this.equipAnim = Math.max(0, this.equipAnim - dt * 3.8);

    const movingOnGround = this.onGround && moved > 0.002 && !this.isSliding;
    this.walkAnimBlend = damp(this.walkAnimBlend, movingOnGround ? 1 : 0, 12, dt);
    this.sprintAnimBlend = damp(this.sprintAnimBlend, this.sprinting && movingOnGround ? 1 : 0, 15, dt);
    this.superSprintAnimBlend = damp(this.superSprintAnimBlend, this.superSprinting && movingOnGround ? 1 : 0, 16, dt);

    // Distance-synced smooth Lissajous camera bob
    const bobAmp = (this.ads ? 0.008 : this.superSprinting ? 0.072 : this.sprinting ? 0.056 : 0.03) * this.walkAnimBlend;
    const bobY = Math.sin(this.distanceMoved * 2.55) * bobAmp;
    const bobX = Math.cos(this.distanceMoved * 1.275) * bobAmp * 0.65;

    const shake = this.trauma * this.trauma;
    const shakeP = Math.sin(this.totalTime * 47) * 0.045 * shake;
    const shakeY = Math.cos(this.totalTime * 39) * 0.04 * shake;
    const shakeR = Math.sin(this.totalTime * 53) * 0.03 * shake;

    if (this.cameraMode === 'third') {
      // Smooth Over-the-Shoulder Third-Person camera (or KeyB Front Inspect portrait camera!) with wall pullback
      const sinY = Math.sin(this.playerYaw);
      const cosY = Math.cos(this.playerYaw);
      const pivotX = this.playerX;
      const pivotY = this.playerY + (this.inspectFront ? 1.51 : this.crouching ? 1.15 : 1.56);
      const pivotZ = this.playerZ;
      const idealX = this.inspectFront
        ? pivotX - sinY * 1.24 + cosY * 0.05
        : pivotX + sinY * 3.1 + cosY * 0.56;
      const idealY = this.inspectFront ? pivotY + 0.04 : pivotY + 0.42 - Math.sin(this.playerPitch) * 1.4;
      const idealZ = this.inspectFront
        ? pivotZ - cosY * 1.24 - sinY * 0.05
        : pivotZ + cosY * 3.1 - sinY * 0.56;

      this._v1.set(pivotX, pivotY, pivotZ);
      this._v2.set(idealX - pivotX, idealY - pivotY, idealZ - pivotZ);
      const dist = this._v2.length();
      this._v2.normalize();
      this._raycaster.set(this._v1, this._v2);
      this._raycaster.far = dist;
      const hits = this._raycaster.intersectObjects(this.worldHitMeshes, false);
      const safeDist = hits.length > 0 ? Math.max(0.6, hits[0].distance - 0.35) : dist;
      this.camera.position.copy(this._v1).addScaledVector(this._v2, safeDist);
      if (this.inspectFront) {
        this.camera.lookAt(pivotX, pivotY - 0.05, pivotZ);
      } else {
        this.camera.lookAt(
          pivotX - sinY * 6.0,
          pivotY + Math.sin(this.playerPitch) * 6.0,
          pivotZ - cosY * 6.0
        );
      }

      // Animate Third-Person Operator Character Rig via shared biomechanical solver
      this.operatorRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.operatorRig.root.rotation.y = this.playerYaw;
      this.playerAnimRecoil = expDamp(this.playerAnimRecoil, 0, 14, dt);
      const instSpd = dt > 0.0001 && !this.isSliding ? Math.min(10, moved / dt) : 0;
      this.playerMoveSpeed = expDamp(this.playerMoveSpeed, instSpd, 14, dt);
      if (moved > 0.002) {
        this.playerStrafeAngle = Math.atan2(strafe, Math.max(0.001, Math.abs(forward)));
      }
      const reloadProgress3P = this.reloadTimer > 0 ? 1 - this.reloadTimer / spec.reloadTime : 0;
      const opPose = computeHumanoidPose({
        time: this.totalTime,
        stridePhase: this.distanceMoved * 2.65,
        moveSpeed: this.playerMoveSpeed,
        strafeAngle: this.playerStrafeAngle,
        pitch: this.playerPitch,
        crouching: this.crouching,
        sliding: this.isSliding,
        sprinting: this.sprinting,
        superSprinting: this.superSprinting,
        ads: this.ads,
        firing: this.fireStanceTimer > 0,
        reloadProgress: reloadProgress3P,
        recoilKick: this.playerAnimRecoil,
        weaponKind: this.mapWeaponToAnimKind(this.weaponId),
        idleSeed: 0.4,
        lean: this.leanAmount,
      });
      this.applyHumanoidPose(
        this.operatorRig.torsoGroup,
        this.operatorRig.headGroup,
        this.operatorRig.leftHip,
        this.operatorRig.rightHip,
        this.operatorRig.leftKnee,
        this.operatorRig.rightKnee,
        this.operatorRig.leftAnkle,
        this.operatorRig.rightAnkle,
        this.operatorRig.rightShoulder,
        this.operatorRig.rightElbow,
        this.operatorRig.leftShoulder,
        this.operatorRig.leftElbow,
        this.operatorRig.weaponPivot,
        opPose,
        dt,
        18
      );
      this.weaponAnchor.visible = false;
    } else {
      const leanRightX = Math.cos(this.playerYaw) * this.leanAmount * 0.38;
      const leanRightZ = -Math.sin(this.playerYaw) * this.leanAmount * 0.38;
      const leanDropY = Math.abs(this.leanAmount) * 0.055;
      this.camera.position.set(
        this.playerX + leanRightX,
        this.playerY + this.eyeHeight + bobY - this.landDip - leanDropY,
        this.playerZ + leanRightZ
      );
      this._euler.set(
        THREE.MathUtils.clamp(this.playerPitch + this.recoilClimb + shakeP, -1.46, 1.46),
        this.playerYaw + shakeY,
        this.cameraRoll + shakeR,
        'YXZ'
      );
      this.camera.quaternion.setFromEuler(this._euler);

      // Animate visible First-Person Tactical Legs (hip-flexed crouch matching 3P anatomy!)
      this.legsRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.legsRig.root.rotation.y = this.playerYaw;
      if (this.isSliding) {
        this.legsRig.leftHip.rotation.x = damp(this.legsRig.leftHip.rotation.x, 1.24, 14, dt);
        this.legsRig.leftKnee.rotation.x = damp(this.legsRig.leftKnee.rotation.x, -0.12, 14, dt);
        this.legsRig.rightHip.rotation.x = damp(this.legsRig.rightHip.rotation.x, 0.56, 14, dt);
        this.legsRig.rightKnee.rotation.x = damp(this.legsRig.rightKnee.rotation.x, -1.22, 14, dt);
        this.legsRig.root.position.y = this.playerY - 0.34;
      } else {
        const stride = this.distanceMoved * 2.65;
        const legAmp = 0.54 * this.walkAnimBlend * (this.superSprinting ? 1.38 : this.sprinting ? 1.22 : 1);
        const crouchHip = this.crouching ? 0.72 : 0;
        const crouchKnee = this.crouching ? -1.18 : 0;
        this.legsRig.leftHip.rotation.x = damp(this.legsRig.leftHip.rotation.x, Math.cos(stride) * legAmp + crouchHip, 14, dt);
        this.legsRig.rightHip.rotation.x = damp(this.legsRig.rightHip.rotation.x, -Math.cos(stride) * legAmp + crouchHip, 14, dt);
        this.legsRig.leftKnee.rotation.x = damp(this.legsRig.leftKnee.rotation.x, -Math.pow(Math.max(0, Math.sin(stride)), 1.3) * 0.78 * this.walkAnimBlend + crouchKnee, 14, dt);
        this.legsRig.rightKnee.rotation.x = damp(this.legsRig.rightKnee.rotation.x, -Math.pow(Math.max(0, -Math.sin(stride)), 1.3) * 0.78 * this.walkAnimBlend + crouchKnee, 14, dt);
        this.legsRig.root.position.y = damp(this.legsRig.root.position.y, this.playerY - (this.crouching ? 0.22 : 0), 14, dt);
      }

      // Hide viewmodel briefly while scoped with sniper optical reticle overlay
      const scopedSniper = this.weaponId === 'sniper' && this.ads;
      this.weaponAnchor.visible = !scopedSniper;
    }

    // Realistic Weapon-Specific Multi-Stage Reload Choreography (synced with audio.playReloadSequence!)
    const reloadDuration = Math.max(0.05, spec.reloadTime * this.classStats.reloadMult);
    const reloadT = this.reloadTimer > 0 ? Math.min(1, Math.max(0, 1 - this.reloadTimer / reloadDuration)) : 0;
    let reloadDrop = 0;
    let reloadRoll = 0;
    let reloadPitch = 0;
    let reloadYaw = 0;
    let magOffX = 0;
    let magOffY = 0;
    let magOffZ = 0;
    let magTiltX = 0;
    let magTiltZ = 0;
    let reloadBoltSlide = 0;
    let reloadBoltRot = 0;
    let reloadPumpSlide = 0;
    let handOffsetX = 0;
    let handOffsetY = 0;
    let handOffsetZ = 0;
    const smooth = (k: number) => {
      const c = Math.max(0, Math.min(1, k));
      return c * c * (3 - 2 * c);
    };

    if (this.reloadTimer > 0) {
      if (this.weaponId === 'rifle') {
        // AK-12M: cant -> unlatch & rock mag out -> bring fresh mag up & lock -> slap bolt carrier back/release!
        if (reloadT < 0.16) {
          const s = smooth(reloadT / 0.16);
          reloadRoll = s * 0.56;
          reloadPitch = s * 0.22;
          reloadYaw = s * 0.18;
          handOffsetY = -s * 0.08;
          handOffsetZ = s * 0.14;
        } else if (reloadT < 0.42) {
          const k = (reloadT - 0.16) / 0.26;
          const out = Math.sin(Math.min(1, k) * Math.PI * 0.5);
          reloadRoll = 0.56;
          reloadPitch = 0.22 + Math.sin(k * Math.PI) * 0.06;
          reloadYaw = 0.18;
          magOffY = -out * 0.28;
          magOffZ = -out * 0.05;
          magTiltX = out * 0.42;
          handOffsetY = -0.08 - out * 0.2;
          handOffsetZ = 0.14 - out * 0.04;
        } else if (reloadT < 0.62) {
          const k = smooth((reloadT - 0.42) / 0.2);
          reloadRoll = 0.56 * (1 - k * 0.3);
          reloadPitch = 0.22 * (1 - k * 0.3);
          reloadYaw = 0.18 * (1 - k * 0.3);
          magOffY = -(1 - k) * 0.28;
          magOffZ = -(1 - k) * 0.05;
          magTiltX = (1 - k) * 0.42;
          handOffsetY = -0.08 - (1 - k) * 0.2;
          handOffsetZ = 0.14;
          if (k > 0.8) reloadDrop = Math.sin(((k - 0.8) / 0.2) * Math.PI) * 0.03;
        } else if (reloadT < 0.72) {
          const s = smooth((reloadT - 0.62) / 0.1);
          reloadRoll = 0.39 + s * 0.22;
          reloadPitch = 0.15 + s * 0.08;
          reloadYaw = 0.12;
          handOffsetX = s * 0.06;
          handOffsetY = -0.06 + s * 0.12;
          handOffsetZ = 0.14 - s * 0.08;
        } else if (reloadT < 0.92) {
          const k = (reloadT - 0.72) / 0.2;
          const rack = Math.sin(k * Math.PI);
          reloadRoll = 0.61 * (1 - smooth(k));
          reloadPitch = 0.23 * (1 - smooth(k)) - rack * 0.08;
          reloadYaw = 0.12 * (1 - smooth(k));
          reloadBoltSlide = rack * 0.085;
          handOffsetX = 0.06 * (1 - smooth(k));
          handOffsetY = 0.06 * (1 - smooth(k));
          handOffsetZ = 0.06 + rack * 0.095;
        }
        reloadDrop += Math.sin(reloadT * Math.PI) * 0.055;
      } else if (this.weaponId === 'shotgun') {
        // KS-23: roll port-up -> 4 distinct shell thumb-loads -> firm pump rack back & forward!
        if (reloadT < 0.16) {
          const s = smooth(reloadT / 0.16);
          reloadRoll = -s * 0.52;
          reloadPitch = s * 0.34;
          reloadYaw = -s * 0.14;
          handOffsetY = -s * 0.09;
          handOffsetZ = s * 0.12;
        } else if (reloadT < 0.72) {
          const shellPhase = ((reloadT - 0.16) / 0.56) * 4;
          const local = shellPhase - Math.floor(shellPhase);
          const push = Math.sin(local * Math.PI);
          reloadRoll = -0.52;
          reloadPitch = 0.34 + push * 0.07;
          reloadYaw = -0.14;
          handOffsetX = 0.03 + push * 0.02;
          handOffsetY = -0.11 + push * 0.09;
          handOffsetZ = 0.12 - push * 0.04;
          reloadDrop = push * 0.025;
        } else if (reloadT < 0.96) {
          const k = (reloadT - 0.72) / 0.24;
          const s = smooth(k);
          const rack = Math.sin(k * Math.PI);
          reloadRoll = -0.52 * (1 - s);
          reloadPitch = 0.34 * (1 - s) - rack * 0.1;
          reloadYaw = -0.14 * (1 - s);
          reloadPumpSlide = rack * 0.11;
          handOffsetY = -0.04 * (1 - s);
          handOffsetZ = 0.12 * (1 - s) + rack * 0.11;
        }
        reloadDrop += Math.sin(reloadT * Math.PI) * 0.045;
      } else if (this.weaponId === 'sniper') {
        // SV-98: unlock & pull bolt back -> drop heavy mag -> slam fresh mag -> push bolt forward & lock down!
        if (reloadT < 0.22) {
          const k = reloadT / 0.22;
          const lift = smooth(Math.min(1, k * 2));
          const pull = smooth(Math.max(0, (k - 0.4) / 0.6));
          reloadRoll = lift * 0.24;
          reloadPitch = -pull * 0.06;
          reloadBoltRot = lift * 0.95;
          reloadBoltSlide = pull * 0.09;
          handOffsetX = 0.05 * lift;
          handOffsetY = 0.04 * lift;
          handOffsetZ = 0.08 * pull;
        } else if (reloadT < 0.46) {
          const k = (reloadT - 0.22) / 0.24;
          const out = Math.sin(k * Math.PI * 0.5);
          reloadRoll = 0.24 + out * 0.3;
          reloadPitch = out * 0.24;
          reloadBoltRot = 0.95;
          reloadBoltSlide = 0.09;
          magOffY = -out * 0.26;
          magTiltX = out * 0.25;
          handOffsetY = -out * 0.24;
          handOffsetZ = 0.14;
        } else if (reloadT < 0.68) {
          const k = smooth((reloadT - 0.46) / 0.22);
          reloadRoll = 0.54 - k * 0.3;
          reloadPitch = 0.24 * (1 - k);
          reloadBoltRot = 0.95;
          reloadBoltSlide = 0.09;
          magOffY = -(1 - k) * 0.26;
          magTiltX = (1 - k) * 0.25;
          handOffsetY = -(1 - k) * 0.24;
          handOffsetZ = 0.14 * (1 - k * 0.4);
          if (k > 0.78) reloadDrop = Math.sin(((k - 0.78) / 0.22) * Math.PI) * 0.035;
        } else {
          const k = (reloadT - 0.68) / 0.32;
          const push = smooth(Math.min(1, k / 0.55));
          const lock = smooth(Math.max(0, (k - 0.5) / 0.5));
          reloadRoll = 0.24 * (1 - lock);
          reloadPitch = -Math.sin(k * Math.PI) * 0.06;
          reloadBoltSlide = 0.09 * (1 - push);
          reloadBoltRot = 0.95 * (1 - lock);
          handOffsetX = 0.05 * (1 - lock);
          handOffsetY = 0.03 * (1 - lock);
          handOffsetZ = 0.08 * (1 - push);
        }
        reloadDrop += Math.sin(reloadT * Math.PI) * 0.05;
      } else if (this.weaponId === 'smg') {
        // PP-19: crisp cant -> twist helical drum out -> snap new drum in -> quick side bolt flutter!
        if (reloadT < 0.18) {
          const s = smooth(reloadT / 0.18);
          reloadRoll = s * 0.48;
          reloadPitch = s * 0.18;
          handOffsetY = -s * 0.08;
          handOffsetZ = s * 0.12;
        } else if (reloadT < 0.42) {
          const k = (reloadT - 0.18) / 0.24;
          const out = Math.sin(k * Math.PI * 0.5);
          reloadRoll = 0.48;
          reloadPitch = 0.18;
          magOffY = -out * 0.22;
          magOffZ = -out * 0.08;
          magTiltZ = out * 0.65;
          handOffsetY = -0.08 - out * 0.16;
          handOffsetZ = 0.12 - out * 0.06;
        } else if (reloadT < 0.66) {
          const k = smooth((reloadT - 0.42) / 0.24);
          reloadRoll = 0.48 * (1 - k * 0.35);
          reloadPitch = 0.18 * (1 - k * 0.35);
          magOffY = -(1 - k) * 0.22;
          magOffZ = -(1 - k) * 0.08;
          magTiltZ = (1 - k) * 0.65;
          handOffsetY = -0.08 - (1 - k) * 0.16;
          handOffsetZ = 0.12;
        } else {
          const k = (reloadT - 0.66) / 0.34;
          const rack = Math.sin(k * Math.PI);
          reloadRoll = 0.31 * (1 - smooth(k));
          reloadPitch = 0.12 * (1 - smooth(k)) - rack * 0.05;
          handOffsetX = 0.04 * rack;
          handOffsetY = 0.04 * rack;
          handOffsetZ = 0.09 * rack;
        }
        reloadDrop += Math.sin(reloadT * Math.PI) * 0.04;
      } else {
        // RPG-7: lower & angle launch tube -> slide PG-7V warhead down muzzle -> index pin lock -> cock hammer!
        if (reloadT < 0.2) {
          const s = smooth(reloadT / 0.2);
          reloadPitch = s * 0.42;
          reloadRoll = -s * 0.32;
          reloadYaw = s * 0.22;
          magOffZ = -s * 0.45;
          handOffsetX = -s * 0.04;
          handOffsetY = s * 0.04;
          handOffsetZ = -s * 0.14;
        } else if (reloadT < 0.64) {
          const k = smooth((reloadT - 0.2) / 0.44);
          reloadPitch = 0.42;
          reloadRoll = -0.32;
          reloadYaw = 0.22;
          magOffZ = -(1 - k) * 0.45;
          magTiltZ = (1 - k) * 0.9;
          handOffsetX = -0.04 * (1 - k);
          handOffsetY = 0.04 * (1 - k);
          handOffsetZ = -0.14 * (1 - k);
          if (k > 0.85) reloadDrop = Math.sin(((k - 0.85) / 0.15) * Math.PI) * 0.045;
        } else if (reloadT < 0.82) {
          const k = (reloadT - 0.64) / 0.18;
          const twist = Math.sin(k * Math.PI);
          reloadPitch = 0.42 - smooth(k) * 0.2;
          reloadRoll = -0.32 + twist * 0.14;
          reloadYaw = 0.22 * (1 - smooth(k) * 0.5);
          magTiltZ = twist * 0.45;
          handOffsetY = twist * 0.04;
        } else {
          const k = smooth((reloadT - 0.82) / 0.18);
          reloadPitch = 0.22 * (1 - k);
          reloadRoll = -0.32 * (1 - k);
          reloadYaw = 0.11 * (1 - k);
        }
        reloadDrop += Math.sin(reloadT * Math.PI) * 0.065;
      }
    }

    const isLauncher = this.weaponId === 'launcher';
    const equipDrop = this.equipAnim * this.equipAnim * 0.24;
    const adsY =
      this.weaponId === 'shotgun' ? -0.058 :
      this.weaponId === 'smg' ? -0.072 :
      -0.088;
    const blockedPose = this.ads || this.reloadTimer > 0 || this.isSliding || this.fireStanceTimer > 0;
    const tac = blockedPose ? 0 : this.superSprintAnimBlend;
    const normalSprint = blockedPose ? 0 : Math.max(0, this.sprintAnimBlend * (1 - tac));
    const pumpAmp = normalSprint * 0.032 + tac * 0.044;
    const runPump = Math.sin(this.distanceMoved * 2.55) * pumpAmp;
    const runSway = Math.cos(this.distanceMoved * 1.275) * (normalSprint * 0.045 + tac * 0.042);

    // Normal Sprint (Shift): two-handed diagonal across-chest carry matching reference image; Super-Sprint (2xShift): vertical one-handed carry
    const vmTargetX = this.ads
      ? 0
      : (isLauncher ? 0.28 : 0.19) - normalSprint * 0.115 + tac * 0.09;
    const vmTargetY = this.ads
      ? adsY
      : (isLauncher ? -0.17 : -0.145) - normalSprint * 0.015 + tac * (isLauncher ? 0.135 : 0.155) - (this.isSliding ? 0.03 : 0);
    const vmTargetZ = this.ads
      ? (isLauncher ? -0.30 : -0.32)
      : (isLauncher ? -0.44 : -0.50) + normalSprint * (isLauncher ? 0.09 : 0.11) + tac * 0.10;
    const motionFactor = this.ads ? 0.22 : 1.0;

    this.weaponAnchor.position.x = damp(this.weaponAnchor.position.x, vmTargetX + this.leanAmount * 0.028 + (bobX * 0.8 + this.swayX) * motionFactor + runSway * 0.45, 17, dt);
    this.weaponAnchor.position.y = damp(
      this.weaponAnchor.position.y,
      vmTargetY + (bobY * 0.75 + this.swayY) * motionFactor + runPump * 0.55 - reloadDrop - equipDrop - this.landDip * 0.45,
      17,
      dt
    );
    this.weaponAnchor.position.z = damp(this.weaponAnchor.position.z, vmTargetZ + this.recoilKick, 18, dt);

    const targetRotX =
      (isLauncher && !this.ads ? 0.035 : 0) +
      normalSprint * (isLauncher ? 0.16 : 0.28) +
      tac * (isLauncher ? 1.08 : 1.36) +
      runPump +
      this.recoilKick * 1.45 -
      reloadPitch -
      equipDrop * 1.1;
    const targetRotY = (this.ads ? 0 : isLauncher ? 0.26 : 0.065) + normalSprint * 0.62 + tac * 0.04 + reloadYaw;
    const targetRotZ = (isLauncher && !this.ads ? -0.05 : 0) + reloadRoll - this.leanAmount * 0.18 + (this.isSliding ? 0.42 : normalSprint * 0.26 + tac * 0.12 + runSway);
    this.weaponAnchor.rotation.x = damp(this.weaponAnchor.rotation.x, targetRotX, 16, dt);
    this.weaponAnchor.rotation.y = damp(this.weaponAnchor.rotation.y, targetRotY, 15, dt);
    this.weaponAnchor.rotation.z = damp(this.weaponAnchor.rotation.z, targetRotZ, 15, dt);

    // Keep left arm gripping forend during normal sprint (and normal/fire stance), drop left arm ONLY during one-handed super-sprint!
    const baseMagZ =
      this.weaponId === 'rifle' ? -0.15 :
      this.weaponId === 'sniper' ? -0.14 :
      this.weaponId === 'smg' ? -0.18 : 0;
    const stNow = this.ammoState[this.weaponId];
    if (isLauncher) {
      // Tube is visibly EMPTY after firing until the reload visibly slides a fresh PG-7V warhead down the muzzle
      this.activeVm.magMesh.visible = stNow.mag > 0 || (this.reloadTimer > 0 && reloadT >= 0.16);
    } else {
      this.activeVm.magMesh.visible = true;
    }
    this.activeVm.magMesh.position.set(magOffX, this.activeVm.magRestY + magOffY, baseMagZ + magOffZ);
    this.activeVm.magMesh.rotation.set(magTiltX, 0, magTiltZ);

    // Post-shot manual bolt-cycle choreography for SV-98 (lift -> pull back -> push forward -> lock down)
    let shotBoltSlide = 0;
    let shotBoltRot = 0;
    let rightBoltX = 0;
    let rightBoltY = 0;
    let rightBoltZ = 0;
    if (this.activeVm.boltMesh) {
      if (this.boltAnim > 0) this.boltAnim = Math.max(0, this.boltAnim - dt);
      if (this.weaponId === 'sniper' && this.boltAnim > 0) {
        const bt = 1 - this.boltAnim / 0.88;
        if (bt < 0.22) {
          const k = smooth(bt / 0.22);
          shotBoltRot = k * 1.05;
          rightBoltX = k * 0.032;
          rightBoltY = k * 0.068;
          rightBoltZ = -k * 0.025;
        } else if (bt < 0.5) {
          const k = smooth((bt - 0.22) / 0.28);
          shotBoltRot = 1.05;
          shotBoltSlide = k * 0.105;
          rightBoltX = 0.032;
          rightBoltY = 0.068;
          rightBoltZ = -0.025 + k * 0.105;
        } else if (bt < 0.78) {
          const k = smooth((bt - 0.5) / 0.28);
          shotBoltRot = 1.05;
          shotBoltSlide = (1 - k) * 0.105;
          rightBoltX = 0.032;
          rightBoltY = 0.068;
          rightBoltZ = -0.025 + (1 - k) * 0.105;
        } else {
          const k = smooth((bt - 0.78) / 0.22);
          shotBoltRot = (1 - k) * 1.05;
          rightBoltX = (1 - k) * 0.032;
          rightBoltY = (1 - k) * 0.068;
          rightBoltZ = -(1 - k) * 0.025;
        }
        // Subtle tactile cant while cycling the SV-98 bolt handle
        const cant = Math.sin(bt * Math.PI);
        this.weaponAnchor.rotation.z += cant * 0.18;
        this.weaponAnchor.rotation.x -= cant * 0.055;
      } else if (this.boltAnim > 0) {
        shotBoltSlide = Math.sin((this.boltAnim / 0.88) * Math.PI) * 0.07;
      }
      this.activeVm.boltMesh.position.z = (this.weaponId === 'sniper' ? 0.02 : -0.09) + shotBoltSlide + reloadBoltSlide;
      this.activeVm.boltMesh.rotation.z = shotBoltRot + reloadBoltRot;
    }

    // Move right hand slightly onto the bolt knob during SV-98 post-shot cycling
    const rArm = this.activeVm.rightArm;
    if (!rArm.userData.restPos) {
      rArm.userData.restPos = rArm.position.clone();
    }
    const rRest = rArm.userData.restPos as THREE.Vector3;
    rArm.position.set(
      damp(rArm.position.x, rRest.x + rightBoltX, 24, dt),
      damp(rArm.position.y, rRest.y + rightBoltY, 24, dt),
      damp(rArm.position.z, rRest.z + rightBoltZ, 24, dt)
    );

    const slidePump = this.weaponId === 'shotgun'
      ? (this.pumpAnim > 0 ? Math.sin((this.pumpAnim / 0.58) * Math.PI) * 0.1 : 0) + reloadPumpSlide
      : 0;
    this.activeVm.leftArm.visible = tac < 0.25;
    this.activeVm.leftArm.position.set(
      damp(this.activeVm.leftArm.position.x, this.activeVm.leftArmRest.x + handOffsetX - tac * 0.55, 22, dt),
      damp(this.activeVm.leftArm.position.y, this.activeVm.leftArmRest.y + handOffsetY - tac * 0.55, 22, dt),
      damp(this.activeVm.leftArm.position.z, this.activeVm.leftArmRest.z + handOffsetZ + slidePump + tac * 0.85, 22, dt)
    );
    this.activeVm.leftArm.rotation.set(
      damp(this.activeVm.leftArm.rotation.x, this.activeVm.leftArmRestRot.x - tac * 1.15, 22, dt),
      damp(this.activeVm.leftArm.rotation.y, this.activeVm.leftArmRestRot.y, 22, dt),
      damp(this.activeVm.leftArm.rotation.z, this.activeVm.leftArmRestRot.z + tac * 0.85, 22, dt)
    );

    if (this.weaponId === 'shotgun' && this.activeVm.pumpMesh) {
      if (this.pumpAnim > 0) this.pumpAnim = Math.max(0, this.pumpAnim - dt);
      this.activeVm.pumpMesh.position.z = -0.34 + slidePump;
    }

    // Firing & reload completion
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) {
        this.activeVm.muzzleFlash.visible = false;
        if (this.sharedMuzzleLight) this.sharedMuzzleLight.intensity = 0;
      }
    }
    if (this.pendingAutoReloadTimer > 0) {
      this.pendingAutoReloadTimer -= dt;
      if (this.pendingAutoReloadTimer <= 0) {
        this.pendingAutoReloadTimer = 0;
        if (this.reloadTimer <= 0 && this.ammoState[this.weaponId].mag === 0 && this.ammoState[this.weaponId].reserve > 0) {
          this.tryReload();
        }
      }
    }
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloadTimer = 0;
        const st = this.ammoState[this.weaponId];
        const needed = spec.magSize - st.mag;
        const take = Math.min(needed, st.reserve);
        st.mag += take;
        st.reserve -= take;
        if (this.weaponId === 'launcher') {
          this.activeVm.magMesh.visible = st.mag > 0;
        }
        this.emitHud(true);
      }
    }

    const fireKeyHeld = this.mouseFireHeld || this.keys.has('KeyF');
    if ((spec.auto && fireKeyHeld) || this.mouseFireJustPressed) {
      this.fireWeapon();
    }
    this.mouseFireJustPressed = false;
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      const prevX = pr.x;
      const prevY = pr.y;
      const prevZ = pr.z;
      pr.vy -= 14.5 * dt;
      let nextX = prevX + pr.vx * dt;
      let nextY = prevY + pr.vy * dt;
      let nextZ = prevZ + pr.vz * dt;

      // Continuous swept wall raycast so fast RPG rockets never tunnel through or detonate INSIDE a wall!
      let hit = pr.life <= 0;
      const segDx = nextX - prevX;
      const segDy = nextY - prevY;
      const segDz = nextZ - prevZ;
      const segLen = Math.hypot(segDx, segDy, segDz);
      if (!hit && segLen > 0.001) {
        const start = { x: prevX, y: prevY, z: prevZ };
        const dir = { x: segDx / segLen, y: segDy / segLen, z: segDz / segLen };
        let bestT = Infinity;
        const cols = this.activeColliders;
        for (let ci = 0; ci < cols.length; ci++) {
          const t = rayIntersectAABB(start, dir, cols[ci], segLen);
          if (t !== null && t < bestT) bestT = t;
        }
        if (bestT < Infinity) {
          const impactT = Math.max(0, bestT - 0.18);
          nextX = prevX + dir.x * impactT;
          nextY = prevY + dir.y * impactT;
          nextZ = prevZ + dir.z * impactT;
          hit = true;
        }
      }

      const gy = this.groundAt(nextX, nextZ);
      if (!hit && nextY <= gy + 0.14) {
        nextY = gy + 0.18;
        hit = true;
      }

      pr.x = nextX;
      pr.y = nextY;
      pr.z = nextZ;
      pr.mesh.position.set(pr.x, pr.y, pr.z);
      // Orient rocket nose-first along velocity vector
      pr.mesh.lookAt(pr.x + pr.vx, pr.y + pr.vy, pr.z + pr.vz);
      // Bright visible smoke + orange flame exhaust trail on both shooter AND opponent screens!
      this.spawnParticles(pr.x, pr.y, pr.z, 2, 1.1, 0xe0d8cc, 0.14, 0.48, -0.4);
      this.spawnParticles(pr.x, pr.y, pr.z, 1, 0.7, 0xff9a2e, 0.08, 0.16, 0.4);

      if (!hit) {
        if (this.multiplayerMode) {
          for (const rp of this.remotePlayers.values()) {
            if (!rp.alive || rp.id === pr.shooterId) continue;
            if (Math.hypot(pr.x - rp.x, pr.z - rp.z) < 0.95 && pr.y < rp.y + 2.1) {
              hit = true;
              break;
            }
          }
        } else {
          for (const e of this.enemies) {
            if (e.state === 'dead') continue;
            const r = e.isBoss ? 1.55 : 0.9;
            if (Math.hypot(pr.x - e.x, pr.z - e.z) < r && pr.y < (e.isBoss ? 3.8 : 2.1)) {
              hit = true;
              break;
            }
          }
        }
      }
      if (!hit) {
        for (let vi = 0; vi < this._vehicleObstacles.length; vi++) {
          const v = this._vehicleObstacles[vi];
          if (pr.y > v.height) continue;
          const dx = pr.x - v.x;
          const dz = pr.z - v.z;
          const cos = Math.cos(v.yaw);
          const sin = Math.sin(v.yaw);
          const lx = dx * cos - dz * sin;
          const lz = dx * sin + dz * cos;
          if (Math.abs(lx) <= v.halfW + 0.14 && Math.abs(lz) <= v.halfL + 0.14) {
            hit = true;
            break;
          }
        }
      }

      if (hit) {
        if (pr.isVisualOnly) {
          this.spawnParticles(pr.x, Math.max(0.2, pr.y), pr.z, 10, 5.2, 0xff8c24, 0.14, 0.42, 4);
        } else {
          this.detonateExplosion(pr.x, Math.max(0.2, pr.y), pr.z, pr.splashRadius, pr.damage, 24);
        }
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateEnemies(dt: number) {
    let aliveCount = 0;
    const playerEye = this._v2.set(this.playerX, this.playerY + this.eyeHeight * 0.85, this.playerZ);

    for (const e of this.enemies) {
      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer -= dt;
        if (e.hitFlashTimer <= 0) {
          for (let i = 0; i < e.rig.flashMaterials.length; i++) {
            const mat = e.rig.flashMaterials[i];
            if (i === 2) {
              const hex =
                e.archetype === 'boss_juggernaut' ? 0xffa61a :
                e.archetype === 'boss_valkyrie' ? 0xff3b52 :
                e.archetype === 'heavy' ? 0xe09f24 :
                e.archetype === 'marksman' ? 0x38c2e0 : 0xe04836;
              mat.emissive.setHex(hex);
              mat.emissiveIntensity = e.isBoss ? 0.9 : 0.55;
            } else {
              mat.emissive.setHex(0x000000);
              mat.emissiveIntensity = 0;
            }
          }
        }
      }

      if (e.state === 'dead') {
        e.deathTimer -= dt;
        const dur = e.isBoss ? 0.72 : 0.45;
        const fallT = Math.min(1, 1 - e.deathTimer / dur);
        e.rig.bodyPivot.rotation.x = -fallT * (Math.PI * 0.48);
        e.rig.bodyPivot.position.y = -fallT * 0.25;
        if (e.deathTimer <= 0) e.rig.root.visible = false;
        continue;
      }

      aliveCount++;
      if (e.isBoss) {
        this.bossHpGhost = damp(this.bossHpGhost, e.hp, 3.0, dt);
      }

      const dx = this.playerX - e.x;
      const dz = this.playerZ - e.z;
      const dist = Math.hypot(dx, dz);
      // Smooth human yaw turning (faster when locking on during windup/attack)
      const targetYaw = Math.atan2(dx, dz);
      const yawDiff = Math.atan2(Math.sin(targetYaw - e.yaw), Math.cos(targetYaw - e.yaw));
      const turnRate = e.state === 'windup' || e.state === 'attack' ? 14.0 : 8.5;
      e.yaw += yawDiff * (1 - Math.exp(-turnRate * dt));
      e.rig.root.rotation.y = e.yaw;

      const eyeH = e.isBoss ? 2.4 : 1.5;
      const canSee = hasLineOfSight(this._v1.set(e.x, e.y + eyeH, e.z), playerEye, MAP_COLLIDERS);
      const targetPitch = canSee && dist > 0.5
        ? THREE.MathUtils.clamp(Math.atan2(playerEye.y - (e.y + eyeH), dist), -0.65, 0.65)
        : 0;
      e.aimPitch = expDamp(e.aimPitch, targetPitch, 11, dt);
      e.recoilKick = expDamp(e.recoilKick, 0, 14, dt);
      if (e.fireStanceTimer > 0) e.fireStanceTimer = Math.max(0, e.fireStanceTimer - dt);

      e.stateTimer -= dt;
      let moveX = 0;
      let moveZ = 0;
      const nx = dist > 0.01 ? dx / dist : 0;
      const nz = dist > 0.01 ? dz / dist : 1;
      const sx = -nz * e.strafeDir;
      const sz = nx * e.strafeDir;

      if (e.state === 'advance' || e.state === 'strafe') {
        e.rig.telegraphMat.opacity = 0;
        e.rig.visorMat.emissiveIntensity = e.isBoss ? 1.85 : 1.1;

        if (e.archetype === 'boss_juggernaut') {
          if (dist > 9 || !canSee) { moveX = nx; moveZ = nz; }
          else { moveX = sx * 0.35; moveZ = sz * 0.35; }
        } else if (e.archetype === 'boss_valkyrie') {
          if (dist > 16 || !canSee) { moveX = nx * 0.8 + sx * 0.5; moveZ = nz * 0.8 + sz * 0.5; }
          else { moveX = sx * 1.1; moveZ = sz * 1.1; }
        } else if (e.archetype === 'marksman') {
          if (dist < 14) { moveX = -nx * 0.7 + sx * 0.7; moveZ = -nz * 0.7 + sz * 0.7; }
          else if (dist > 28) { moveX = nx * 0.8 + sx * 0.5; moveZ = nz * 0.8 + sz * 0.5; }
          else { moveX = sx * 0.85; moveZ = sz * 0.85; }
        } else if (e.archetype === 'heavy') {
          if (dist > 10 || !canSee) { moveX = nx; moveZ = nz; }
          else { moveX = sx * 0.35; moveZ = sz * 0.35; }
        } else {
          if (dist > 13 || !canSee) { moveX = nx + sx * 0.25; moveZ = nz + sz * 0.25; }
          else { moveX = sx * 0.9; moveZ = sz * 0.9; }
        }

        if (e.stateTimer <= 0 && canSee && dist < (e.isBoss || e.archetype === 'marksman' ? 46 : 28)) {
          if (e.isBoss || this.attackTokensInUse < MAX_ATTACK_TOKENS) {
            if (!e.isBoss) { this.attackTokensInUse++; e.hasToken = true; }
            e.state = 'windup';
            e.stateTimer = e.archetype === 'boss_juggernaut' ? 0.55 : e.archetype === 'boss_valkyrie' ? 0.48 : e.archetype === 'marksman' ? 0.65 : e.archetype === 'heavy' ? 0.58 : 0.36;
            e.burstLeft = e.archetype === 'boss_juggernaut' ? 5 : e.archetype === 'boss_valkyrie' ? 2 : e.archetype === 'assault' ? 3 : 1;
            e.burstCooldown = 0;
            this.audio.playEnemyWindup(e.archetype === 'marksman' || e.archetype === 'boss_valkyrie' ? 'marksman' : e.isBoss || e.archetype === 'heavy' ? 'heavy' : 'assault');
          } else {
            e.stateTimer = 0.45;
            e.strafeDir *= -1;
          }
        }
      } else if (e.state === 'windup') {
        const pulse = 0.55 + Math.sin(this.totalTime * 36) * 0.35;
        e.rig.visorMat.emissiveIntensity = 3.0;
        e.rig.telegraphMat.opacity = e.archetype === 'marksman' || e.isBoss ? 0.92 : 0.52 * pulse;
        // Origin telegraph laser directly from live eye-level gun muzzle!
        e.rig.root.updateMatrixWorld(true);
        e.rig.muzzleNode.getWorldPosition(this._v3);
        e.rig.root.worldToLocal(this._v3);
        const targetLocal = this._v1.copy(playerEye);
        e.rig.root.worldToLocal(targetLocal);
        const posAttr = e.rig.telegraphLine.geometry.attributes.position as THREE.BufferAttribute;
        posAttr.setXYZ(0, this._v3.x, this._v3.y, this._v3.z);
        posAttr.setXYZ(1, targetLocal.x, targetLocal.y, targetLocal.z);
        posAttr.needsUpdate = true;

        if (!canSee) {
          this.releaseEnemyToken(e);
          e.state = 'advance';
          e.stateTimer = 0.5;
        } else if (e.stateTimer <= 0) {
          e.state = 'attack';
        }
      } else if (e.state === 'attack') {
        e.rig.telegraphMat.opacity = 0;
        e.burstCooldown -= dt;
        if (e.burstCooldown <= 0 && e.burstLeft > 0) {
          e.burstLeft--;
          e.burstCooldown = e.archetype === 'boss_juggernaut' ? 0.12 : 0.18;
          e.recoilKick = e.archetype === 'marksman' || e.archetype === 'boss_valkyrie' ? 1.15 : 0.92;
          e.fireStanceTimer = 0.85;
          e.rig.root.updateMatrixWorld(true);
          const mWorld = e.rig.muzzleNode.getWorldPosition(this._v3);
          const accuracy = e.archetype === 'marksman' || e.archetype === 'boss_valkyrie' ? 0.78 : e.archetype === 'heavy' ? 0.68 : 0.55;
          const miss = Math.random() > accuracy ? 1.5 : 0.28;
          const aimPt = this._v2.set(
            this.playerX + (Math.random() - 0.5) * miss,
            this.playerY + this.eyeHeight * 0.7 + (Math.random() - 0.5) * 0.4,
            this.playerZ + (Math.random() - 0.5) * miss
          );
          const color =
            e.archetype === 'boss_juggernaut' ? 0xffb338 :
            e.archetype === 'boss_valkyrie' ? 0xff4264 :
            e.archetype === 'heavy' ? 0xffb338 :
            e.archetype === 'marksman' ? 0x5be3ff : 0xff5a3b;
          this.spawnTracer(mWorld, aimPt, color, e.isBoss ? 0.16 : 0.12);
          this.spawnParticles(mWorld.x, mWorld.y, mWorld.z, 2, 2.0, color, 0.03, 0.12, 3);
          this.audio.playEnemyShot(dist, e.isBoss || e.archetype === 'heavy', mWorld.x, mWorld.y, mWorld.z);
          if (canSee && Math.random() < accuracy * (this.isSliding ? 0.45 : this.crouching ? 0.75 : 1)) {
            this.applyPlayerDamage(e.damage);
          }
        }
        if (e.burstLeft <= 0) {
          this.releaseEnemyToken(e);
          e.state = 'recover';
          e.stateTimer = (e.isBoss ? 1.1 : e.archetype === 'heavy' ? 1.35 : 0.9) / e.aggression;
          e.strafeDir *= -1;
        }
      } else if (e.state === 'recover') {
        e.rig.telegraphMat.opacity = 0;
        moveX = sx * 0.6;
        moveZ = sz * 0.6;
        if (e.stateTimer <= 0) {
          e.state = 'advance';
          e.stateTimer = 0.55 + Math.random() * 0.7;
        }
      }

      const ml = Math.hypot(moveX, moveZ);
      let instSpeed = 0;
      if (ml > 0.01) {
        moveX /= ml; moveZ /= ml;
        const eRad = e.isBoss ? 1.05 : 0.58;
        const wRes = resolveCircleCollisions(e.x + moveX * e.speed * dt, e.z + moveZ * e.speed * dt, eRad, 0, MAP_COLLIDERS);
        const res = resolveVehicleCollisions(wRes.x, wRes.z, eRad, 0, this._vehicleObstacles);
        const step = Math.hypot(res.x - e.x, res.z - e.z);
        instSpeed = dt > 0.0001 ? Math.min(8, step / dt) : 0;
        e.x = res.x; e.z = res.z;
        e.stridePhase += step * (e.isBoss ? 2.1 : 2.95);
        // Strafe angle relative to +Z outer facing
        const fwdX = Math.sin(e.yaw);
        const fwdZ = Math.cos(e.yaw);
        const rightX = -Math.cos(e.yaw);
        const rightZ = Math.sin(e.yaw);
        e.strafeAngle = Math.atan2(moveX * rightX + moveZ * rightZ, Math.max(0.01, Math.abs(moveX * fwdX + moveZ * fwdZ)));
      }
      e.moveSpeed = expDamp(e.moveSpeed, instSpeed, 12, dt);

      // Bots raise rifle cleanly to EYE/HEAD level whenever winding up, shooting, or engaged with line-of-sight!
      const enemyAiming =
        e.state === 'windup' ||
        e.state === 'attack' ||
        e.fireStanceTimer > 0 ||
        (canSee && dist < (e.isBoss || e.archetype === 'marksman' ? 38 : 24));
      const enemyWeaponKind: HumanoidWeaponKind =
        e.archetype === 'boss_juggernaut' || e.archetype === 'heavy' ? 'heavy_cannon' :
        e.archetype === 'marksman' ? 'sniper' : 'rifle';

      const enemyPose = computeHumanoidPose({
        time: this.totalTime,
        stridePhase: e.stridePhase,
        moveSpeed: e.moveSpeed,
        strafeAngle: e.strafeAngle,
        pitch: e.aimPitch,
        crouching: false,
        sliding: false,
        sprinting: !enemyAiming && e.moveSpeed > 3.6,
        superSprinting: false,
        ads: enemyAiming,
        firing: e.fireStanceTimer > 0,
        reloadProgress: 0,
        recoilKick: e.recoilKick,
        weaponKind: enemyWeaponKind,
        idleSeed: e.idleSeed,
      });

      this.applyHumanoidPose(
        e.rig.torsoGroup,
        e.rig.headGroup,
        e.rig.leftLeg,
        e.rig.rightLeg,
        e.rig.leftKnee,
        e.rig.rightKnee,
        e.rig.leftAnkle,
        e.rig.rightAnkle,
        e.rig.rightShoulder,
        e.rig.rightElbow,
        e.rig.leftShoulder,
        e.rig.leftElbow,
        e.rig.gunPivot,
        enemyPose,
        dt,
        15,
        e.archetype === 'boss_juggernaut' ? 1.18 : e.archetype === 'heavy' ? 1.08 : 1
      );

      e.rig.root.position.set(e.x, e.y, e.z);
    }

    if (this.phase === 'playing' && aliveCount === 0 && this.waveTransitionTimer <= 0) {
      if (this.wave >= TOTAL_WAVES) {
        this.phase = 'victory';
        this.saveBestScore();
        if (document.pointerLockElement) document.exitPointerLock?.();
        this.audio.playOutcome(true);
        this.syncBodyState();
        this.emitHud(true);
      } else {
        this.waveTransitionTimer = 2.1;
        this.waveBannerText = `ВОЛНА ${this.wave} ЗАЧИЩЕНА`;
        this.waveBannerTimer = 2.0;
        this.hp = Math.min(this.maxHp, this.hp + 25);
      }
    }

    if (this.waveTransitionTimer > 0) {
      this.waveTransitionTimer -= dt;
      if (this.waveTransitionTimer <= 0 && this.phase === 'playing') {
        this.spawnWave(this.wave + 1, false);
        this.emitHud(true);
      }
    }
  }

  private releaseEnemyToken(e: EnemyEntity) {
    if (e.hasToken) {
      this.attackTokensInUse = Math.max(0, this.attackTokensInUse - 1);
      e.hasToken = false;
    }
  }

  private updateAllies(dt: number) {
    const rightX = Math.cos(this.playerYaw);
    const rightZ = -Math.sin(this.playerYaw);
    const fwdX = -Math.sin(this.playerYaw);
    const fwdZ = -Math.cos(this.playerYaw);

    for (let ai = 0; ai < this.allies.length; ai++) {
      const a = this.allies[ai];
      // Slow passive field recovery so friendly squadmates stay useful throughout all waves
      if (a.hp < a.maxHp) a.hp = Math.min(a.maxHp, a.hp + dt * 4);

      // Gentle beacon hover
      a.rig.beaconMesh.position.y = 2.26 + Math.sin(this.totalTime * 3.2 + ai * 2.1) * 0.05;
      a.rig.beaconMesh.rotation.y += dt * 1.8;

      // Find nearest living enemy
      let nearest: EnemyEntity | null = null;
      let nearestDist = Infinity;
      let nearestLos = false;
      for (let ei = 0; ei < this.enemies.length; ei++) {
        const e = this.enemies[ei];
        if (e.state === 'dead') continue;
        const d = Math.hypot(e.x - a.x, e.z - a.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = e;
        }
      }
      if (nearest) {
        nearestLos = hasLineOfSight(
          this._v1.set(a.x, a.y + 1.45, a.z),
          this._v2.set(nearest.x, nearest.y + (nearest.isBoss ? 2.1 : 1.35), nearest.z),
          MAP_COLLIDERS
        );
      }

      // Compute flanking anchor around the player (ahead-left / ahead-right so clearly visible)
      const anchorX = this.playerX + rightX * (a.flankSide * a.flankDist) + fwdX * 3.4;
      const anchorZ = this.playerZ + rightZ * (a.flankSide * a.flankDist) + fwdZ * 3.4;
      const distAnchor = Math.hypot(anchorX - a.x, anchorZ - a.z);

      let moveX = 0;
      let moveZ = 0;
      if (distAnchor > 2.0) {
        moveX = (anchorX - a.x) / distAnchor;
        moveZ = (anchorZ - a.z) / distAnchor;
      }

      // Soft separation from player and fellow ally so models never overlap
      const dp = Math.hypot(a.x - this.playerX, a.z - this.playerZ);
      if (dp < 2.2 && dp > 0.01) {
        moveX += ((a.x - this.playerX) / dp) * 1.4;
        moveZ += ((a.z - this.playerZ) / dp) * 1.4;
      }
      const other = this.allies[1 - ai];
      if (other) {
        const doDist = Math.hypot(a.x - other.x, a.z - other.z);
        if (doDist < 2.0 && doDist > 0.01) {
          moveX += ((a.x - other.x) / doDist) * 1.3;
          moveZ += ((a.z - other.z) / doDist) * 1.3;
        }
      }

      const ml = Math.hypot(moveX, moveZ);
      let instSpeed = 0;
      if (ml > 0.05) {
        moveX /= ml;
        moveZ /= ml;
        const speed = distAnchor > 8 ? 6.2 : 4.2;
        const wRes = resolveCircleCollisions(a.x + moveX * speed * dt, a.z + moveZ * speed * dt, 0.56, 0, MAP_COLLIDERS);
        const res = resolveVehicleCollisions(wRes.x, wRes.z, 0.56, 0, this._vehicleObstacles);
        const step = Math.hypot(res.x - a.x, res.z - a.z);
        instSpeed = dt > 0.0001 ? Math.min(8, step / dt) : 0;
        a.x = res.x;
        a.z = res.z;
        a.stridePhase += step * 2.95;
        const fwdX = Math.sin(a.yaw);
        const fwdZ = Math.cos(a.yaw);
        const rightX = -Math.cos(a.yaw);
        const rightZ = Math.sin(a.yaw);
        a.strafeAngle = Math.atan2(moveX * rightX + moveZ * rightZ, Math.max(0.01, Math.abs(moveX * fwdX + moveZ * fwdZ)));
      }
      a.moveSpeed = expDamp(a.moveSpeed, instSpeed, 12, dt);

      const allyEngaging = Boolean(nearest && nearestLos && nearestDist < 42);
      // Rotate smoothly toward enemy when engaging, otherwise look along travel/player direction
      let targetYaw = this.playerYaw + Math.PI;
      let targetPitch = 0;
      if (nearest && allyEngaging) {
        targetYaw = Math.atan2(nearest.x - a.x, nearest.z - a.z);
        targetPitch = THREE.MathUtils.clamp(
          Math.atan2((nearest.y + (nearest.isBoss ? 1.9 : 1.35)) - (a.y + 1.5), Math.max(0.5, nearestDist)),
          -0.65,
          0.65
        );
      } else if (ml > 0.2) {
        targetYaw = Math.atan2(moveX, moveZ);
      }
      if (Number.isFinite(targetYaw)) {
        if (!Number.isFinite(a.yaw)) a.yaw = targetYaw;
        const diff = Math.atan2(Math.sin(targetYaw - a.yaw), Math.cos(targetYaw - a.yaw));
        a.yaw += diff * (1 - Math.exp(-(allyEngaging ? 13 : 8.5) * dt));
      }
      a.aimPitch = expDamp(a.aimPitch, targetPitch, 11, dt);
      a.recoilKick = expDamp(a.recoilKick, 0, 14, dt);
      if (a.fireStanceTimer > 0) a.fireStanceTimer = Math.max(0, a.fireStanceTimer - dt);

      const allyPose = computeHumanoidPose({
        time: this.totalTime,
        stridePhase: a.stridePhase,
        moveSpeed: a.moveSpeed,
        strafeAngle: a.strafeAngle,
        pitch: a.aimPitch,
        crouching: false,
        sliding: false,
        sprinting: !allyEngaging && a.moveSpeed > 4.6,
        superSprinting: false,
        ads: allyEngaging || a.fireStanceTimer > 0,
        firing: a.fireStanceTimer > 0,
        reloadProgress: 0,
        recoilKick: a.recoilKick,
        weaponKind: 'rifle',
        idleSeed: a.idleSeed,
      });

      this.applyHumanoidPose(
        a.rig.torsoGroup,
        a.rig.headGroup,
        a.rig.leftLeg,
        a.rig.rightLeg,
        a.rig.leftKnee,
        a.rig.rightKnee,
        a.rig.leftAnkle,
        a.rig.rightAnkle,
        a.rig.rightShoulder,
        a.rig.rightElbow,
        a.rig.leftShoulder,
        a.rig.leftElbow,
        a.rig.gunPivot,
        allyPose,
        dt,
        15
      );

      a.rig.root.position.set(a.x, groundHeightAt(a.x, a.z), a.z);
      a.rig.root.rotation.y = a.yaw;

      // Fire crisp emerald/cyan tracers from live eye-level muzzle at visible enemies!
      a.fireCooldown -= dt;
      if (nearest && allyEngaging && a.fireCooldown <= 0) {
        a.fireCooldown = a.variant === 0 ? 0.62 + Math.random() * 0.22 : 0.48 + Math.random() * 0.24;
        a.recoilKick = 0.92;
        a.fireStanceTimer = 0.85;
        a.rig.root.updateMatrixWorld(true);
        const mWorld = a.rig.muzzleNode.getWorldPosition(this._v3);
        const hitPt = this._v2.set(
          nearest.x + (Math.random() - 0.5) * 0.45,
          nearest.y + (nearest.isBoss ? 1.9 : 1.25) + (Math.random() - 0.5) * 0.35,
          nearest.z + (Math.random() - 0.5) * 0.45
        );
        const trColor = a.variant === 0 ? 0x38e59b : 0x42cfff;
        this.spawnTracer(mWorld, hitPt, trColor, 0.11);
        this.spawnParticles(mWorld.x, mWorld.y, mWorld.z, 2, 2.0, trColor, 0.03, 0.12, 3);
        this.audio.playEnemyShot(Math.hypot(a.x - this.playerX, a.z - this.playerZ), false, mWorld.x, mWorld.y, mWorld.z);
        const dmg = a.variant === 0 ? 16 : 12;
        this.damageEnemy(nearest, dmg, false, false, this._v1.set(0, 0, 0));
        this.spawnParticles(hitPt.x, hitPt.y, hitPt.z, 3, 3.8, trColor, 0.055, 0.22, 8);
      }
    }
  }

  private updateEffects(dt: number) {
    if (this.towerRig) {
      this.towerRig.dishPivot.rotation.y += dt * 0.55;
      this.towerRig.beaconMat.color.setHex(Math.sin(this.totalTime * 3.8) > 0.25 ? 0xff3b24 : 0x55120a);
    }

    if (this.flagRigs && this.multiplayerMode && this.multiplayerModeKind === 'ctf') {
      for (const t of ['alpha', 'bravo'] as const) {
        const rig = this.flagRigs[t];
        rig.ringMat.opacity = 0.62 + Math.sin(this.totalTime * 3.6 + (t === 'alpha' ? 0 : 1.5)) * 0.22;
        if (rig.flagGroup.visible) {
          rig.bannerMesh.rotation.y = Math.sin(this.totalTime * 4.4 + (t === 'alpha' ? 0 : 1.8)) * 0.16;
        }
      }
    }

    // Drifting sky clouds
    for (let i = 0; i < this.cloudMeshes.length; i++) {
      const c = this.cloudMeshes[i];
      c.position.x += dt * (1.2 + (i % 3) * 0.45);
      if (c.position.x > 165) c.position.x = -165;
    }

    // Gentle sunlit dust motes
    if (this.dustPoints) {
      this.dustPoints.rotation.y += dt * 0.015;
    }

    // Pickups hover
    for (const p of this.pickups) {
      if (p.active) {
        p.floatPart.rotation.y += dt * 1.4;
        p.floatPart.position.y = 0.42 + Math.sin(this.totalTime * 2.6 + p.x) * 0.08;
      } else {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) { p.active = true; p.group.visible = true; }
      }
    }

    for (const wp of this.weaponPickups) {
      if (!wp.collected) {
        wp.floatPart.rotation.y += dt * 1.1;
        wp.floatPart.position.y = 0.92 + Math.sin(this.totalTime * 2.4 + wp.x) * 0.09;
      }
    }

    // Pooled particles
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this._m1.makeTranslation(0, -100, 0);
        this.particleInst.setMatrixAt(i, this._m1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.05) { p.y = 0.05; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; }
      const s = p.scale * (p.life / p.maxLife);
      this._v1.set(p.x, p.y, p.z);
      this._q1.identity();
      this._s1.set(s, s, s);
      this._m1.compose(this._v1, this._q1, this._s1);
      this.particleInst.setMatrixAt(i, this._m1);
      this.particleInst.setColorAt(i, p.color);
    }
    if (dirty) {
      this.particleInst.instanceMatrix.needsUpdate = true;
      if (this.particleInst.instanceColor) this.particleInst.instanceColor.needsUpdate = true;
    }

    for (const tr of this.tracers) {
      if (tr.life > 0) {
        tr.life -= dt;
        tr.mat.opacity = Math.max(0, (tr.life / tr.maxLife) * 0.85);
        if (tr.life <= 0) tr.mesh.visible = false;
      }
    }

    if (this.shockwaveTimer > 0) {
      this.shockwaveTimer -= dt;
      const t = 1 - Math.max(0, this.shockwaveTimer / 0.44);
      this.shockwaveRing.scale.setScalar(0.5 + t * 8.4);
      (this.shockwaveRing.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.86;
      if (this.shockwaveTimer <= 0) this.shockwaveRing.visible = false;
    }
  }

  private updateTitleCamera() {
    const t = this.totalTime * 0.12;
    if (Math.abs(this.camera.fov - 58) > 0.05) {
      this.camera.fov = 58;
      this.camera.updateProjectionMatrix();
    }
    if (this.activeMapId === 'rubezh') {
      this.camera.position.set(Math.sin(t) * 86 + 18, 28 + Math.sin(t * 1.1) * 4, Math.cos(t) * 92 + 52);
      this.camera.lookAt(0, 6, -8);
    } else {
      this.camera.position.set(Math.sin(t) * 20 + 6, 8.6 + Math.sin(t * 1.4) * 1.3, Math.cos(t) * 16 + 24);
      this.camera.lookAt(-2, 5.2, -10);
    }
  }

  private tick = () => {
    if (this.disposed) return;
    try {
      const now = performance.now();
      const dt = Math.min(Math.max((now - this.lastTime) / 1000, 0.001), 0.05);
      this.lastTime = now;
      this.totalTime += dt;

      if (this.trauma > 0) this.trauma = Math.max(0, this.trauma - dt * 1.8);
      if (this.waveBannerTimer > 0) {
        this.waveBannerTimer = Math.max(0, this.waveBannerTimer - dt);
        if (this.waveBannerTimer <= 0) this.waveBannerText = '';
      }

      if (this.phase === 'title') {
        this.updateTitleCamera();
        this.updateEffects(dt);
      } else if (this.phase === 'playing') {
        this.audio.setListenerPose(this.playerX, this.playerY + this.eyeHeight, this.playerZ, this.playerYaw);
        if (this.multiplayerMode) {
          this.elapsedSeconds += dt;
          this.hpGhost = damp(this.hpGhost, this.hp, 3.2, dt);
          this.syncVehicleObstacles();
          if (this.localPlayerAlive) {
            this.updatePlayer(dt);
            this.mpClient.sendState({
              x: this.playerX,
              y: this.playerY,
              z: this.playerZ,
              yaw: this.playerYaw,
              pitch: this.playerPitch,
              crouching: this.crouching,
              sliding: this.isSliding,
              sprinting: this.sprinting,
              superSprinting: this.superSprinting,
              ads: this.ads,
              reloading: this.reloadTimer > 0,
              lean: Number(this.leanAmount.toFixed(2)),
              weaponId: this.weaponId,
            });
          } else {
            this.weaponAnchor.visible = false;
            this.legsRig.root.visible = false;
            this.operatorRig.root.visible = false;
          }
          this.updateRemoteVehicles(dt);
          this.updateProjectiles(dt);
          this.updateRemotePlayers(dt);
          this.updateEffects(dt);
          this.audio.setMusicMode('combat');
        } else if (this.soloDomination && this.soloRespawnTimer > 0) {
          this.elapsedSeconds += dt;
          this.soloRespawnTimer -= dt;
          this.updateSoloDomination(dt);
          this.updateProjectiles(dt);
          this.updateEffects(dt);
          this.weaponAnchor.visible = false;
          this.legsRig.root.visible = false;
          this.operatorRig.root.visible = false;
          if (this.soloRespawnTimer <= 0 && this.phase === 'playing') {
            this.soloRespawnTimer = 0;
            const ownedPoint = this.dominationState?.points.find((pt) => pt.owner === (this.localPlayerTeam ?? 'alpha'));
            const sp = ownedPoint
              ? { x: ownedPoint.x + (Math.random() - 0.5) * 14, z: ownedPoint.z + (Math.random() - 0.5) * 14, yaw: 0 }
              : RUBEZH_TEAM_SPAWNS.alpha[Math.floor(Math.random() * RUBEZH_TEAM_SPAWNS.alpha.length)];
            this.playerX = sp.x;
            this.playerZ = sp.z;
            this.playerY = this.groundAt(sp.x, sp.z);
            this.playerVy = 0;
            this.playerYaw = sp.yaw;
            this.hp = this.maxHp;
            this.hpGhost = this.maxHp;
            this.stamina = 100;
            this.reloadTimer = 0;
            this.fireCooldown = 0;
            this.leanTarget = 0;
            this.leanAmount = 0;
            this.onGround = true;
            this.applyPerspectiveVisibility();
            this.waveBannerText = 'ВОЗРОЖДЕНИЕ';
            this.waveBannerTimer = 1.6;
            this.emitHud(true);
          }
        } else if (this.defeatBeatTimer > 0) {
          this.defeatBeatTimer -= dt;
          this.updateEffects(dt);
          if (this.defeatBeatTimer <= 0) {
            this.phase = 'defeat';
            if (document.pointerLockElement) document.exitPointerLock?.();
            this.audio.playOutcome(false);
            this.syncBodyState();
            this.emitHud(true);
          }
        } else if (this.hitstopTimer > 0) {
          this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
          this.updateEffects(dt * 0.25);
        } else {
          this.elapsedSeconds += dt;
          this.hpGhost = damp(this.hpGhost, this.hp, 3.2, dt);
          this.syncVehicleObstacles();
          this.updatePlayer(dt);
          this.updateProjectiles(dt);
          if (this.soloDomination) {
            this.updateSoloDomination(dt);
          } else {
            this.updateEnemies(dt);
            this.updateAllies(dt);
          }
          this.updateEffects(dt);
          const hasBoss = !this.soloDomination && this.enemies.some((e) => e.state !== 'dead' && e.isBoss);
          this.audio.setMusicMode(hasBoss ? 'boss' : 'combat');
        }

        this.hudThrottle -= dt;
        if (this.hudThrottle <= 0) {
          this.hudThrottle = 0.085;
          this.emitHud(false);
        }
      }

      if (this.skyMesh) {
        this.skyMesh.position.set(this.camera.position.x, 0, this.camera.position.z);
      }
      if (this.activeMapId === 'rubezh' && this.largeMapRig) {
        this.largeMapRig.update(dt, this.totalTime, this.camera.position, this.dominationState?.points ?? []);
      }

      if (!this.contextLost && !document.hidden) {
        this.renderer.render(this.scene, this.camera);
      }
    } catch (err) {
      if (!this.renderErrorLogged) {
        this.renderErrorLogged = true;
        console.warn('Engine frame error caught cleanly:', err);
      }
    } finally {
      this.scheduleNext();
    }
  };

  private scheduleNext() {
    if (this.disposed) return;
    if (this.contextLost) {
      this.frameId = window.setTimeout(this.tick, 250);
      return;
    }
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (gl.isContextLost && gl.isContextLost()) {
        this.contextLost = true;
        this.frameId = window.setTimeout(this.tick, 250);
        return;
      }
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        if (this.contextLost || (gl.isContextLost && gl.isContextLost())) {
          if (sync && gl.deleteSync) {
            try { gl.deleteSync(sync); } catch {}
          }
          this.contextLost = true;
          this.frameId = window.setTimeout(this.tick, 250);
          return;
        }
        const state = sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) this.frameId = window.setTimeout(poll, 5);
        else {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(this.tick, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.requestAnimationFrame(this.tick);
    }
  }

  private emitHud(_force: boolean) {
    const spec = WEAPONS[this.weaponId];
    const st = this.ammoState[this.weaponId];
    const alive = this.enemies.filter((e) => e.state !== 'dead');
    const boss = alive.find((e) => e.isBoss);

    const pickupBlips: { x: number; z: number; kind: 'medkit' | 'ammo' | 'weapon' }[] =
      this.activeMapId === 'rubezh' && this.largeMapRig
        ? this.largeMapRig.pickups.filter((p) => p.active).map((p) => ({ x: p.x, z: p.z, kind: p.def.kind }))
        : [
            ...this.pickups.filter((p) => p.active).map((p) => ({ x: p.x, z: p.z, kind: p.kind })),
            ...this.weaponPickups.filter((w) => !w.collected).map((w) => ({ x: w.x, z: w.z, kind: 'weapon' as const })),
          ];

    const clsDef = OPERATOR_CLASSES[this.loadout.classId];
    const perkDef = PERK_DEFS[this.loadout.perkId];
    const reloadDuration = spec.reloadTime * this.classStats.reloadMult;

    const carryingEnemyFlag = Boolean(
      this.multiplayerMode &&
        this.multiplayerModeKind === 'ctf' &&
        this.ctfState &&
        ((this.ctfState.flags.alpha.status === 'carried' && this.ctfState.flags.alpha.carrierId === this.localPlayerId) ||
          (this.ctfState.flags.bravo.status === 'carried' && this.ctfState.flags.bravo.carrierId === this.localPlayerId))
    );

    const mpRows: MultiplayerScoreRow[] = this.multiplayerMode
      ? [
          {
            id: this.localPlayerId,
            name: this.localPlayerName,
            team: this.localPlayerTeam ?? 'alpha',
            classId: this.loadout.classId,
            kills: this.localMpKills,
            deaths: this.localMpDeaths,
            score: this.localMpScore,
            alive: this.localPlayerAlive,
            isLocal: true,
            carryingFlag: carryingEnemyFlag,
          },
          ...Array.from(this.remotePlayers.values()).map((rp) => ({
            id: rp.id,
            name: rp.name,
            team: rp.team,
            classId: rp.classId,
            kills: rp.kills,
            deaths: rp.deaths,
            score: rp.score,
            alive: rp.alive,
            isLocal: false,
            carryingFlag: rp.carryingFlag !== null,
          })),
        ].sort((a, b) => b.score - a.score || b.kills - a.kills || a.deaths - b.deaths)
      : [];

    const respawnRemaining =
      this.multiplayerMode && !this.localPlayerAlive && this.localPlayerRespawnAt > 0
        ? Math.max(0, Number(((this.localPlayerRespawnAt - Date.now()) / 1000).toFixed(1)))
        : this.soloDomination && this.soloRespawnTimer > 0
        ? Math.max(0, Number(this.soloRespawnTimer.toFixed(1)))
        : 0;

    const activeControlPoint =
      this.dominationState?.points.find((pt) => Math.hypot(this.playerX - pt.x, this.playerZ - pt.z) <= pt.radius) ?? null;

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mapId: this.activeMapId,
      dominationState: this.dominationState
        ? {
            ...this.dominationState,
            tickets: {
              alpha: Math.ceil(this.dominationState.tickets.alpha),
              bravo: Math.ceil(this.dominationState.tickets.bravo),
            },
            points: this.dominationState.points.map((p) => ({ ...p })),
          }
        : null,
      activeControlPoint: activeControlPoint ? { ...activeControlPoint } : null,
      multiplayer: this.multiplayerMode,
      multiplayerRoomId: this.multiplayerRoomId,
      multiplayerRoomName: this.multiplayerRoomName,
      multiplayerModeKind: this.multiplayerModeKind,
      playerTeam: this.multiplayerMode || this.soloDomination ? this.localPlayerTeam : null,
      carryingEnemyFlag,
      ctfState: this.multiplayerMode && this.multiplayerModeKind === 'ctf' ? this.ctfState : null,
      multiplayerPlayers: mpRows,
      respawnRemaining,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      hpGhost: Math.round(this.hpGhost),
      stamina: Math.round(this.stamina),
      weaponId: this.weaponId,
      weaponName: spec.name,
      weaponRole: spec.role,
      unlockedWeapons: [...this.unlockedWeapons],
      ammo: st.mag,
      magSize: spec.magSize,
      reserve: st.reserve,
      reloading: this.reloadTimer > 0,
      reloadProgress: this.reloadTimer > 0 ? Math.min(1, Math.max(0, 1 - this.reloadTimer / Math.max(0.01, reloadDuration))) : 0,
      wave: this.wave,
      totalWaves: TOTAL_WAVES,
      enemiesRemaining: this.multiplayerMode
        ? Array.from(this.remotePlayers.values()).filter(
            (rp) =>
              rp.alive &&
              ((this.multiplayerModeKind !== 'ctf' && this.multiplayerModeKind !== 'domination') ||
                !this.localPlayerTeam ||
                rp.team !== this.localPlayerTeam)
          ).length
        : this.soloDomination
        ? this.soloDominationBots.filter((b) => b.alive && b.team !== (this.localPlayerTeam ?? 'alpha')).length
        : alive.length,
      waveTotal: this.waveTotal,
      score: this.score,
      bestScore: this.bestScore,
      kills: this.kills,
      headshots: this.headshots,
      damageTaken: Math.round(this.damageTaken),
      elapsedSeconds: Math.floor(this.elapsedSeconds),
      muted: this.audio.isMuted(),
      masterVolume: this.audio.getMasterVolume(),
      musicVolume: this.audio.getMusicVolume(),
      pointerLocked: this.pointerLocked,
      crouching: this.crouching,
      sliding: this.isSliding,
      sprinting: this.sprinting,
      superSprinting: this.superSprinting,
      ads: this.ads,
      cameraMode: this.cameraMode,
      inVehicle: this.activeVehicle !== null,
      vehicleName: this.activeVehicle ? this.activeVehicle.def.name : '',
      vehicleSpeedKmh: this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6) : 0,
      nearbyVehiclePrompt:
        !this.activeVehicle && this.nearbyVehicle && !this.nearbyWeaponPickup
          ? this.multiplayerMode && this.nearbyVehicle.driverId && this.nearbyVehicle.driverId !== this.localPlayerId
            ? `Машина занята (${this.remotePlayers.get(this.nearbyVehicle.driverId)?.name ?? 'Игрок'})`
            : `[E] Сесть — ${this.nearbyVehicle.def.name}`
          : '',
      classId: this.loadout.classId,
      className: clsDef.name,
      perkName: perkDef.name,
      waveBannerText: this.waveBannerText,
      nearbyWeaponPrompt:
        !this.activeVehicle && this.nearbyWeaponPickup
          ? `[E] Подобрать — ${WEAPONS[this.nearbyWeaponPickup.weaponId].name}`
          : '',
      bossActive: !this.multiplayerMode && !this.soloDomination && !!boss,
      bossName: boss ? boss.displayName : '',
      bossTitle: boss ? boss.titleText : '',
      bossHp: boss ? Math.max(0, Math.round(boss.hp)) : 0,
      bossMaxHp: boss ? boss.maxHp : 1,
      bossHpGhost: boss ? Math.max(0, Math.round(this.bossHpGhost)) : 0,
      playerX: this.playerX,
      playerZ: this.playerZ,
      playerYaw: this.playerYaw,
      enemyBlips: this.multiplayerMode
        ? []
        : this.soloDomination
        ? this.soloDominationBots
            .filter((b) => b.alive && b.team !== (this.localPlayerTeam ?? 'alpha'))
            .map((b) => ({ x: b.x, z: b.z, archetype: 'assault' as const }))
        : alive.map((e) => ({ x: e.x, z: e.z, archetype: e.archetype })),
      allyBlips: this.multiplayerMode
        ? []
        : this.soloDomination
        ? this.soloDominationBots
            .filter((b) => b.alive && b.team === (this.localPlayerTeam ?? 'alpha'))
            .map((b) => ({ x: b.x, z: b.z, callsign: b.name }))
        : this.allies.map((a) => ({ x: a.x, z: a.z, callsign: a.callsign })),
      remotePlayerBlips: this.multiplayerMode
        ? Array.from(this.remotePlayers.values()).map((rp) => ({
            id: rp.id,
            x: rp.x,
            z: rp.z,
            name: rp.name,
            alive: rp.alive,
            team: rp.team,
            carryingFlag: rp.carryingFlag !== null,
          }))
        : [],
      vehicleBlips: this.vehicles.map((v) => ({ x: v.x, z: v.z, yaw: v.yaw, kind: v.def.kind })),
      killFeed: [...this.killFeed],
      barrelPositions: this.activeMapId === 'zarya' ? this.barrels.filter((b) => !b.exploded).map((b) => ({ x: b.x, z: b.z })) : [],
      pickupPositions: pickupBlips,
    });
  }

  private handleResize() {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable ||
        Boolean(target.closest('[role="dialog"]')))
    ) {
      return;
    }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;

    if (this.phase === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') this.startGame();
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.phase === 'playing' || this.phase === 'paused') this.togglePause();
      return;
    }
    if (e.code === 'KeyM') { this.toggleMute(); return; }
    if (this.phase !== 'playing') return;

    this.keys.add(e.code);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      const nowMs = performance.now();
      if (detectShiftDoubleTap(this.lastShiftTapMs, nowMs) && !this.activeVehicle && !this.ads) {
        this.superSprintLatch = true;
        this.superSprintGraceTimer = 0.42;
        this.lastShiftTapMs = 0;
        this.audio.playClick(0.08, 660);
        this.emitHud(true);
      } else {
        this.lastShiftTapMs = nowMs;
      }
    }
    if (e.code === 'Space') this.jumpBufferTimer = 0.12;
    else if (e.code === 'KeyR') this.tryReload();
    else if (e.code === 'KeyE') {
      if (this.activeVehicle || this.nearbyVehicle || this.nearbyWeaponPickup) {
        this.handleInteractKey();
      } else {
        this.leanTarget = this.leanTarget === 1 ? 0 : 1;
        this.audio.playClick(0.05, this.leanTarget === 1 ? 740 : 580);
      }
    }
    else if (e.code === 'KeyV') this.toggleCameraMode();
    else if (e.code === 'KeyB' && this.cameraMode === 'third') {
      this.inspectFront = !this.inspectFront;
      this.updatePlayer(0.001);
      if (!this.contextLost) this.renderer.render(this.scene, this.camera);
      this.audio.playClick(0.06, this.inspectFront ? 880 : 620);
    }
    else if (e.code === 'Digit1') this.switchWeapon('rifle');
    else if (e.code === 'Digit2') this.switchWeapon('shotgun');
    else if (e.code === 'Digit3') this.switchWeapon('sniper');
    else if (e.code === 'Digit4') this.switchWeapon('smg');
    else if (e.code === 'Digit5') this.switchWeapon('launcher');
    else if (e.code === 'KeyQ' && !this.activeVehicle) {
      this.leanTarget = this.leanTarget === -1 ? 0 : -1;
      this.audio.playClick(0.05, this.leanTarget === -1 ? 700 : 560);
    }
    else if (e.code === 'KeyF' && !this.activeVehicle) this.mouseFireJustPressed = true;
  };

  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); };

  private onMouseDown = (e: MouseEvent) => {
    if (this.phase !== 'playing') return;
    if ((e.target as HTMLElement)?.closest('button')) return;
    this.audio.unlock();
    if (e.button === 0) {
      if (!this.pointerLocked && this.renderer.domElement.requestPointerLock) {
        try {
          const pr = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
          pr?.catch?.(() => {});
        } catch {}
      }
      if (!this.activeVehicle) {
        this.mouseFireHeld = true;
        this.mouseFireJustPressed = true;
      }
      this.dragAiming = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else if (e.button === 2 && !this.activeVehicle) {
      this.ads = true;
      this.emitHud(true);
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) { this.mouseFireHeld = false; this.dragAiming = false; }
    else if (e.button === 2 && this.ads) { this.ads = false; this.emitHud(true); }
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.phase !== 'playing') return;
    const sens = this.ads ? (this.weaponId === 'sniper' ? 0.00075 : 0.0014) : 0.0024;
    let dx = 0; let dy = 0;
    if (this.pointerLocked) {
      dx = Number.isFinite(e.movementX) ? THREE.MathUtils.clamp(e.movementX, -240, 240) : 0;
      dy = Number.isFinite(e.movementY) ? THREE.MathUtils.clamp(e.movementY, -240, 240) : 0;
    } else if (this.dragAiming) {
      dx = Number.isFinite(e.clientX - this.lastPointerX) ? THREE.MathUtils.clamp(e.clientX - this.lastPointerX, -240, 240) : 0;
      dy = Number.isFinite(e.clientY - this.lastPointerY) ? THREE.MathUtils.clamp(e.clientY - this.lastPointerY, -240, 240) : 0;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else return;

    this.playerYaw -= dx * sens;
    this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - dy * sens, -1.44, 1.44);
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.0007, -0.04, 0.04);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.0007, -0.03, 0.03);
  };

  private onWheel = (e: WheelEvent) => {
    if (this.phase !== 'playing' || Math.abs(e.deltaY) < 4) return;
    const idx = this.unlockedWeapons.indexOf(this.weaponId);
    const next = (idx + (e.deltaY > 0 ? 1 : -1) + this.unlockedWeapons.length) % this.unlockedWeapons.length;
    this.switchWeapon(this.unlockedWeapons[next]);
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud(true);
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.phase === 'playing') e.preventDefault();
  };

  private onBlur = () => {
    this.keys.clear();
    this.mouseFireHeld = false;
    this.dragAiming = false;
    this.ads = false;
    this.sprinting = false;
    this.superSprinting = false;
    this.superSprintLatch = false;
    this.fireStanceTimer = 0;
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private onContextRestored = () => {
    this.contextLost = false;
    this.lastTime = performance.now();
  };

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored, false);
  }

  dispose() {
    this.disposed = true;
    this.clearPendingTimeouts();
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.clearEnemies(true);
    this.clearAllies();
    this.clearRemotePlayers();
    this.clearSoloDominationBots();
    this.largeMapRig?.dispose();
    this.largeMapRig = null;
    this.mpClient.disconnect();
    this.grenadeGeo.dispose();
    this.grenadeMat.dispose();
    this.disposeObjectResources(this.scene);
    this.scene.environment?.dispose();
    this.scene.environment = null;
    this.audio.dispose();
    this.tex.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
