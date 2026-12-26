/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { LeaderboardModal } from './components/LeaderboardModal';
import { MultiplayerModal } from './components/MultiplayerModal';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { FpsEngine } from './game/engine';
import {
  fetchLeaderboard,
  getSavedPlayerName,
  initGamePushBridge,
  openNativeGamePushLeaderboard,
  savePlayerName,
  submitScoreToGamePushServer,
  type RemoteLeaderboardEntry,
} from './game/gamepushClient';
import type { HudSnapshot, LoadoutConfig, MapId, MultiplayerRoomMode, TeamId } from './game/types';
import {
  OPERATOR_CLASSES,
  PERK_DEFS,
  PLAYER_MAX_HP,
  PLAYER_SPAWN,
  PLAYER_SPAWN_YAW,
  TOTAL_WAVES,
  WEAPONS,
} from './game/worldData';

const DEFAULT_LOADOUT: LoadoutConfig = {
  classId: 'assault',
  primary: OPERATOR_CLASSES.assault.defaultPrimary,
  secondary: OPERATOR_CLASSES.assault.defaultSecondary,
  perkId: 'fast_reload',
};

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  mapId: 'rubezh',
  dominationState: null,
  activeControlPoint: null,
  multiplayer: false,
  multiplayerRoomId: '',
  multiplayerRoomName: '',
  multiplayerModeKind: 'ctf',
  playerTeam: null,
  carryingEnemyFlag: false,
  ctfState: null,
  multiplayerPlayers: [],
  respawnRemaining: 0,
  hp: PLAYER_MAX_HP + OPERATOR_CLASSES.assault.hpBonus,
  maxHp: PLAYER_MAX_HP + OPERATOR_CLASSES.assault.hpBonus,
  hpGhost: PLAYER_MAX_HP + OPERATOR_CLASSES.assault.hpBonus,
  stamina: 100,
  weaponId: 'rifle',
  weaponName: WEAPONS.rifle.name,
  weaponRole: WEAPONS.rifle.role,
  unlockedWeapons: ['rifle', 'shotgun'],
  ammo: WEAPONS.rifle.magSize,
  magSize: WEAPONS.rifle.magSize,
  reserve: WEAPONS.rifle.reserveStart,
  reloading: false,
  reloadProgress: 0,
  wave: 1,
  totalWaves: TOTAL_WAVES,
  enemiesRemaining: 0,
  waveTotal: 0,
  score: 0,
  bestScore: 0,
  kills: 0,
  headshots: 0,
  damageTaken: 0,
  elapsedSeconds: 0,
  muted: false,
  masterVolume: 0.72,
  musicVolume: 0.42,
  pointerLocked: false,
  crouching: false,
  sliding: false,
  sprinting: false,
  superSprinting: false,
  ads: false,
  cameraMode: 'first',
  inVehicle: false,
  vehicleName: '',
  vehicleSpeedKmh: 0,
  nearbyVehiclePrompt: '',
  classId: DEFAULT_LOADOUT.classId,
  className: OPERATOR_CLASSES[DEFAULT_LOADOUT.classId].name,
  perkName: PERK_DEFS[DEFAULT_LOADOUT.perkId].name,
  waveBannerText: '',
  nearbyWeaponPrompt: '',
  bossActive: false,
  bossName: '',
  bossTitle: '',
  bossHp: 0,
  bossMaxHp: 1,
  bossHpGhost: 0,
  playerX: PLAYER_SPAWN.x,
  playerZ: PLAYER_SPAWN.z,
  playerYaw: PLAYER_SPAWN_YAW,
  enemyBlips: [],
  allyBlips: [],
  remotePlayerBlips: [],
  vehicleBlips: [],
  killFeed: [],
  barrelPositions: [],
  pickupPositions: [],
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FpsEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [selectedMap, setSelectedMap] = useState<MapId>('rubezh');
  const [loadout, setLoadout] = useState<LoadoutConfig>(DEFAULT_LOADOUT);
  const [hitmarker, setHitmarker] = useState({ key: 0, head: false, kill: false });
  const [damageFlashKey, setDamageFlashKey] = useState(0);
  const [playerName, setPlayerName] = useState<string>(() => getSavedPlayerName());
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardEntries, setLeaderboardEntries] = useState<RemoteLeaderboardEntry[]>([]);
  const [gpSdkReady, setGpSdkReady] = useState(false);
  const [mpOpen, setMpOpen] = useState(false);
  const [mpInitialRoomId, setMpInitialRoomId] = useState('');
  const lastSubmittedKeyRef = useRef<string>('');

  useEffect(() => {
    void initGamePushBridge().then((status) => {
      if (status?.sdkConfigured) setGpSdkReady(true);
    });

    const el = mountRef.current;
    if (!el) return;

    const engine = new FpsEngine(el, {
      onHudUpdate: (snap) => setHud(snap),
      onHitmarker: (head, kill) =>
        setHitmarker((prev) => ({ key: prev.key + 1, head, kill })),
      onDamageTaken: () => setDamageFlashKey((k) => k + 1),
    });
    engine.setLoadout(DEFAULT_LOADOUT);
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    const mapParam = params.get('map')?.trim();
    const initialMap: MapId = mapParam === 'zarya' ? 'zarya' : 'rubezh';
    setSelectedMap(initialMap);
    engine.setSelectedMap(initialMap);
    const roomParam = params.get('room')?.trim() || '';
    if (params.get('autostart') === '1') {
      engine.startGame(false, initialMap);
    } else if (roomParam) {
      setMpInitialRoomId(roomParam);
      setMpOpen(true);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (hud.phase !== 'victory' && hud.phase !== 'defeat') return;
    const submitKey = `${hud.phase}:${hud.score}:${hud.kills}:${hud.elapsedSeconds}`;
    if (lastSubmittedKeyRef.current === submitKey) return;
    lastSubmittedKeyRef.current = submitKey;

    void submitScoreToGamePushServer({
      playerName,
      score: hud.score,
      wave: hud.wave,
      kills: hud.kills,
      headshots: hud.headshots,
      classId: hud.classId,
      victory: hud.phase === 'victory',
    }).then((res) => {
      if (res.entries.length > 0) setLeaderboardEntries(res.entries);
    });
  }, [hud.phase, hud.score, hud.kills, hud.headshots, hud.wave, hud.classId, hud.elapsedSeconds, playerName]);

  const handleLoadoutChange = (next: LoadoutConfig) => {
    setLoadout(next);
    engineRef.current?.setLoadout(next);
  };

  const handleMasterVolume = (v: number) => {
    engineRef.current?.setMasterVolume(v);
  };

  const handleMusicVolume = (v: number) => {
    engineRef.current?.setMusicVolume(v);
  };

  const handlePlayerNameChange = (next: string) => {
    const clean = savePlayerName(next);
    setPlayerName(clean);
  };

  const handleOpenLeaderboard = () => {
    setLeaderboardOpen(true);
    setLeaderboardLoading(true);
    void fetchLeaderboard().then((res) => {
      setLeaderboardEntries(res.entries);
      setLeaderboardLoading(false);
    });
  };

  const handleSelectMap = (mapId: MapId) => {
    setSelectedMap(mapId);
    engineRef.current?.setSelectedMap(mapId);
  };

  const handleJoinMultiplayer = async (opts: {
    roomId: string;
    roomName?: string;
    mode?: MultiplayerRoomMode;
    mapId?: MapId;
    preferredTeam?: TeamId;
    playerName: string;
  }) => {
    handlePlayerNameChange(opts.playerName);
    const engine = engineRef.current;
    if (!engine) return { ok: false, error: 'Движок ещё не готов' };
    const res = await engine.joinMultiplayerRoom(opts);
    if (res.ok) {
      setMpOpen(false);
      setMpInitialRoomId('');
    }
    return res;
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#1b2024]">
      {/* Isolated WebGL canvas mount container — never torn down by HUD updates */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {hud.phase === 'title' && (
        <TitleOverlay
          bestScore={hud.bestScore}
          selectedMap={selectedMap}
          loadout={loadout}
          masterVolume={hud.masterVolume}
          musicVolume={hud.musicVolume}
          onSelectMap={handleSelectMap}
          onLoadoutChange={handleLoadoutChange}
          onMasterVolumeChange={handleMasterVolume}
          onMusicVolumeChange={handleMusicVolume}
          onStart={() => engineRef.current?.startGame(true, selectedMap)}
          onOpenMultiplayer={() => setMpOpen(true)}
          onOpenLeaderboard={handleOpenLeaderboard}
        />
      )}

      {hud.phase === 'playing' && (
        <GameHud
          hud={hud}
          hitmarkerKey={hitmarker.key}
          hitmarkerHead={hitmarker.head}
          hitmarkerKill={hitmarker.kill}
          damageFlashKey={damageFlashKey}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onTogglePause={() => engineRef.current?.togglePause()}
          onToggleCamera={() => engineRef.current?.toggleCameraMode()}
          onRestart={() => engineRef.current?.startGame()}
          onSwitchWeapon={(id) => engineRef.current?.switchWeapon(id)}
        />
      )}

      {(hud.phase === 'paused' || hud.phase === 'victory' || hud.phase === 'defeat') && (
        <StatusModal
          hud={hud}
          playerName={playerName}
          onPlayerNameChange={handlePlayerNameChange}
          onResume={() => engineRef.current?.togglePause()}
          onRestart={() => engineRef.current?.startGame()}
          onReturnTitle={() => engineRef.current?.returnToTitle()}
          onOpenLeaderboard={handleOpenLeaderboard}
          onMasterVolumeChange={handleMasterVolume}
          onMusicVolumeChange={handleMusicVolume}
        />
      )}

      {leaderboardOpen && (
        <LeaderboardModal
          entries={leaderboardEntries}
          loading={leaderboardLoading}
          onClose={() => setLeaderboardOpen(false)}
          canOpenNative={gpSdkReady}
          onOpenNative={() => openNativeGamePushLeaderboard()}
        />
      )}

      {mpOpen && (
        <MultiplayerModal
          initialPlayerName={playerName}
          initialRoomId={mpInitialRoomId}
          onClose={() => setMpOpen(false)}
          onJoinRoom={handleJoinMultiplayer}
        />
      )}
    </main>
  );
}
