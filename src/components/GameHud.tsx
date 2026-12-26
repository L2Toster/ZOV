import { Eye, Flag, Pause, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { HudSnapshot, WeaponId } from '../game/types';
import { WEAPONS } from '../game/worldData';
import { Minimap } from './Minimap';

const WEAPON_ORDER: WeaponId[] = ['rifle', 'shotgun', 'sniper', 'smg', 'launcher'];

interface GameHudProps {
  hud: HudSnapshot;
  hitmarkerKey: number;
  hitmarkerHead: boolean;
  hitmarkerKill: boolean;
  damageFlashKey: number;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onToggleCamera: () => void;
  onRestart: () => void;
  onSwitchWeapon: (id: WeaponId) => void;
}

export function GameHud({
  hud,
  hitmarkerKey,
  hitmarkerHead,
  hitmarkerKill,
  damageFlashKey,
  onToggleMute,
  onTogglePause,
  onToggleCamera,
  onRestart,
  onSwitchWeapon,
}: GameHudProps) {
  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (hud.hpGhost / hud.maxHp) * 100));
  const bossPct = Math.max(0, Math.min(100, (hud.bossHp / Math.max(1, hud.bossMaxHp)) * 100));
  const bossGhostPct = Math.max(bossPct, Math.min(100, (hud.bossHpGhost / Math.max(1, hud.bossMaxHp)) * 100));
  const isBossValkyrie = hud.bossName.toUpperCase().includes('ВАЛЬКИРИЯ');
  const bossAccent = isBossValkyrie ? '#ff3b52' : '#f5a125';
  const isCritical = hud.hp <= 30;
  const ammoLow = hud.ammo <= Math.ceil(hud.magSize * 0.25);
  const sniperScoped = !hud.inVehicle && hud.cameraMode === 'first' && hud.ads && hud.weaponId === 'sniper';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none">
      {/* Critical low-HP peripheral vignette */}
      {isCritical && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            boxShadow: `inset 0 0 110px rgba(196, 36, 28, ${(1 - hud.hp / 32) * 0.58})`,
          }}
        />
      )}

      {/* Damage hit flash */}
      {damageFlashKey > 0 && (
        <div
          key={`dmg-${damageFlashKey}`}
          className="damage-flash-active pointer-events-none fixed inset-0"
          style={{
            boxShadow: 'inset 0 0 140px rgba(212, 42, 30, 0.85)',
          }}
        />
      )}

      {/* Top-center Domination Control Points & Tickets Bar */}
      {hud.dominationState && (
        <div
          className="pointer-events-none fixed left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2 border border-[#d6c9aa]/35 bg-[#121619]/88 px-3 py-1.5"
          style={{ borderRadius: '2px', boxShadow: '0 6px 20px rgba(0,0,0,0.48)' }}
        >
          <div className="flex min-w-[66px] items-baseline gap-1.5">
            <span className="hud-label text-[9px] font-extrabold tracking-[0.14em] text-[#60a5fa]">АЛЬФА</span>
            <span className="hud-num text-lg font-extrabold text-[#dbeafe]">{hud.dominationState.tickets.alpha}</span>
          </div>
          <div className="flex items-center gap-1.5 border-x border-[#d6c9aa]/20 px-2.5">
            {hud.dominationState.points.map((pt) => {
              const borderCol =
                pt.contested
                  ? '#f59e0b'
                  : pt.owner === 'alpha'
                  ? '#3b82f6'
                  : pt.owner === 'bravo'
                  ? '#ef4444'
                  : 'rgba(214,201,170,0.45)';
              const bgCol =
                pt.contested
                  ? 'rgba(180,105,18,0.4)'
                  : pt.owner === 'alpha'
                  ? 'rgba(30,64,138,0.65)'
                  : pt.owner === 'bravo'
                  ? 'rgba(138,30,30,0.65)'
                  : 'rgba(26,31,34,0.85)';
              return (
                <div
                  key={pt.id}
                  className="relative flex h-7 w-7 items-center justify-center overflow-hidden border text-[11px] font-extrabold text-[#f5f0e4]"
                  style={{ borderColor: borderCol, backgroundColor: bgCol, borderRadius: '2px' }}
                >
                  {pt.label}
                  {Math.abs(pt.progress) > 2 && Math.abs(pt.progress) < 99.5 && (
                    <div
                      className="absolute bottom-0 left-0 h-[3px]"
                      style={{
                        width: `${Math.abs(pt.progress)}%`,
                        backgroundColor: pt.progress > 0 ? '#60a5fa' : '#f87171',
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex min-w-[66px] items-baseline justify-end gap-1.5">
            <span className="hud-num text-lg font-extrabold text-[#fee2e2]">{hud.dominationState.tickets.bravo}</span>
            <span className="hud-label text-[9px] font-extrabold tracking-[0.14em] text-[#f87171]">БРАВО</span>
          </div>
        </div>
      )}

      {/* Tactical Sniper Optical Scope Overlay (no backdrop-filter) */}
      {sniperScoped && (
        <div
          className="pointer-events-none fixed inset-0 z-20"
          style={{
            background:
              'radial-gradient(circle 34vh at 50% 50%, rgba(16,24,20,0.03) 0%, rgba(16,24,20,0.08) 78%, rgba(6,8,10,0.96) 80.5%, rgba(6,8,10,0.995) 100%)',
          }}
        >
          <svg
            className="h-full w-full"
            viewBox="0 0 1440 900"
            preserveAspectRatio="xMidYMid slice"
          >
            {/* Scope ring rim */}
            <circle cx="720" cy="450" r="306" fill="none" stroke="rgba(22,26,28,0.95)" strokeWidth="14" />
            <circle cx="720" cy="450" r="298" fill="none" stroke="rgba(214,201,170,0.28)" strokeWidth="1.5" />
            {/* Hairlines */}
            <line x1="414" y1="450" x2="1026" y2="450" stroke="rgba(12,15,17,0.88)" strokeWidth="1.8" />
            <line x1="720" y1="144" x2="720" y2="756" stroke="rgba(12,15,17,0.88)" strokeWidth="1.8" />
            {/* Thick stadia outer bars */}
            <line x1="414" y1="450" x2="545" y2="450" stroke="#0d1012" strokeWidth="6" />
            <line x1="895" y1="450" x2="1026" y2="450" stroke="#0d1012" strokeWidth="6" />
            <line x1="720" y1="625" x2="720" y2="756" stroke="#0d1012" strokeWidth="6" />
            {/* Mil-dot ticks */}
            {[-120, -80, -40, 40, 80, 120].map((d) => (
              <g key={`md-${d}`}>
                <line x1={720 + d} y1="444" x2={720 + d} y2="456" stroke="#0d1012" strokeWidth="1.6" />
                <line x1="714" y1={450 + d} x2="726" y2={450 + d} stroke="#0d1012" strokeWidth="1.6" />
              </g>
            ))}
            {/* Illuminated center dot */}
            <circle cx="720" cy="450" r="3" fill="#ff3b30" />
            <text
              x="720"
              y="725"
              textAnchor="middle"
              fill="rgba(214,201,170,0.72)"
              fontSize="13"
              fontWeight="700"
              letterSpacing="3"
              fontFamily="monospace"
            >
              ПСО-М · 4× · СВ-98
            </text>
          </svg>
        </div>
      )}

      {/* Exact center tactical crosshair (hidden when aiming down sights, in sniper scope, or while driving) */}
      {!sniperScoped && !hud.inVehicle && !hud.ads && (
        <div className="pointer-events-none fixed left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 opacity-95">
          <svg width="40" height="40" viewBox="0 0 40 40">
            {/* Dark outer silhouette for visibility against both bright sky and dark concrete */}
            <g stroke="rgba(12,15,17,0.85)" strokeWidth="3.8" strokeLinecap="square">
              <line x1="20" y1={hud.sliding ? 4 : 6} x2="20" y2="14" />
              <line x1="20" y1="26" x2="20" y2={hud.sliding ? 36 : 34} />
              <line x1={hud.sliding ? 4 : 6} y1="20" x2="14" y2="20" />
              <line x1="26" y1="20" x2={hud.sliding ? 36 : 34} y2="20" />
            </g>
            <g stroke="#f5f0e6" strokeWidth="1.8" strokeLinecap="square">
              <line x1="20" y1={hud.sliding ? 4 : 6} x2="20" y2="14" />
              <line x1="20" y1="26" x2="20" y2={hud.sliding ? 36 : 34} />
              <line x1={hud.sliding ? 4 : 6} y1="20" x2="14" y2="20" />
              <line x1="26" y1="20" x2={hud.sliding ? 36 : 34} y2="20" />
            </g>
            <circle cx="20" cy="20" r="2.0" fill="#f5f0e6" stroke="#121517" strokeWidth="0.9" />
          </svg>
        </div>
      )}

      {/* Hitmarker feedback */}
      {hitmarkerKey > 0 && (
        <div
          key={`hm-${hitmarkerKey}`}
          className="hitmarker-active pointer-events-none fixed left-1/2 top-1/2 z-30"
        >
          <svg width="38" height="38" viewBox="0 0 38 38">
            <g stroke={hitmarkerHead || hitmarkerKill ? '#f2b838' : '#ffffff'} strokeWidth={hitmarkerKill ? 3 : 2.2} strokeLinecap="round">
              <line x1="9" y1="9" x2="14" y2="14" />
              <line x1="29" y1="9" x2="24" y2="14" />
              <line x1="9" y1="29" x2="14" y2="24" />
              <line x1="29" y1="29" x2="24" y2="24" />
            </g>
          </svg>
        </div>
      )}

      {/* Mini-Boss Health Bar (top-center) */}
      {hud.bossActive && (
        <div className="fixed left-1/2 top-4 z-20 w-[min(460px,52vw)] -translate-x-1/2 border border-[#d6c9aa]/35 bg-[#121618]/88 px-4 py-2">
          <div className="flex items-baseline justify-between gap-4">
            <div className="flex items-baseline gap-2.5">
              <span
                className="hud-label text-[10px] font-extrabold tracking-[0.2em]"
                style={{ color: bossAccent }}
              >
                {hud.bossTitle}
              </span>
              <span className="hud-label text-sm font-extrabold tracking-[0.12em] text-[#f5efe2]">
                {hud.bossName}
              </span>
            </div>
            <span className="hud-num text-xs font-extrabold text-[#ebe4d4]">
              {Math.max(0, Math.round(hud.bossHp))} / {Math.round(hud.bossMaxHp)}
            </span>
          </div>
          <div className="relative mt-1.5 h-3 w-full overflow-hidden bg-[#272c30]">
            <div
              className="absolute inset-y-0 left-0 bg-[#f5efe2]/70 transition-[width] duration-150"
              style={{ width: `${bossGhostPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0"
              style={{ width: `${bossPct}%`, backgroundColor: bossAccent }}
            />
          </div>
        </div>
      )}

      {/* CTF Top-Center Team Score & Flag Status Panel */}
      {hud.multiplayer && hud.multiplayerModeKind === 'ctf' && hud.ctfState && !hud.bossActive && (
        <div
          className="fixed left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-3 border border-[#d6c9aa]/35 bg-[#121618]/90 px-4 py-1.5"
          style={{ borderRadius: '3px' }}
        >
          <div className="flex items-center gap-2">
            <div className="text-right">
              <div className="hud-label text-[9.5px] font-extrabold tracking-[0.14em] text-[#60a5fa]">АЛЬФА</div>
              <div className="text-[9.5px] font-bold text-[#d6c9aa]/80">
                {hud.ctfState.flags.alpha.status === 'at_base'
                  ? 'На базе'
                  : hud.ctfState.flags.alpha.status === 'carried'
                  ? `Несёт ${hud.ctfState.flags.alpha.carrierName ?? '...'}`
                  : 'Сброшен'}
              </div>
            </div>
            <div className="hud-num min-w-[30px] border border-[#3b82f6]/60 bg-[#172842] px-2 py-0.5 text-center text-xl font-extrabold leading-none text-[#f0ebe0]">
              {hud.ctfState.scores.alpha}
            </div>
          </div>

          <div className="flex flex-col items-center px-1">
            <span className="hud-label text-[8.5px] font-extrabold tracking-[0.18em] text-[#d6c9aa]/70">ЗАХВАТ ФЛАГА</span>
            <span className="hud-num text-[10px] font-bold text-[#f0b93c]">ДО {hud.ctfState.targetCaptures}</span>
          </div>

          <div className="flex items-center gap-2">
            <div className="hud-num min-w-[30px] border border-[#ef4444]/60 bg-[#3a1618] px-2 py-0.5 text-center text-xl font-extrabold leading-none text-[#f0ebe0]">
              {hud.ctfState.scores.bravo}
            </div>
            <div className="text-left">
              <div className="hud-label text-[9.5px] font-extrabold tracking-[0.14em] text-[#f87171]">БРАВО</div>
              <div className="text-[9.5px] font-bold text-[#d6c9aa]/80">
                {hud.ctfState.flags.bravo.status === 'at_base'
                  ? 'На базе'
                  : hud.ctfState.flags.bravo.status === 'carried'
                  ? `Несёт ${hud.ctfState.flags.bravo.carrierName ?? '...'}`
                  : 'Сброшен'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Wave / CTF / Domination Banner */}
      {hud.waveBannerText && !hud.bossActive && (
        <div
          className={`fixed left-1/2 z-20 max-w-[58vw] -translate-x-1/2 border-y border-[#e0a23b]/75 bg-[#14181a]/88 px-6 py-1.5 text-center ${
            hud.dominationState || (hud.multiplayer && hud.multiplayerModeKind === 'ctf' && hud.ctfState)
              ? 'top-[68px]'
              : 'top-5'
          }`}
        >
          <div className="hud-label truncate text-sm font-extrabold tracking-[0.18em] text-[#f0ebe0] md:text-base">
            {hud.waveBannerText}
          </div>
        </div>
      )}

      {/* Center-screen Respawn Countdown Overlay (Multiplayer & Solo Domination) */}
      {hud.respawnRemaining > 0 && (
        <div className="fixed left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2 border-2 border-[#e04836] bg-[#14181a]/92 px-8 py-4 text-center">
          <div className="hud-label text-[11px] font-extrabold tracking-[0.2em] text-[#e04836]">
            ВЫБЫЛ ИЗ СТРОЯ
          </div>
          <div className="mt-1 text-lg font-extrabold tracking-[0.12em] text-[#f0ebe0]">
            ВОЗРОЖДЕНИЕ ЧЕРЕЗ{' '}
            <span className="hud-num text-[#f0b93c]">{hud.respawnRemaining.toFixed(1)}</span> С
          </div>
        </div>
      )}

      {/* Top-Left Cluster: Minimap + Wave/Multiplayer & Live Scoreboard */}
      <div className="fixed left-4 top-4 flex flex-col items-start gap-2.5">
        <div className="flex items-start gap-3">
          <Minimap hud={hud} />
          <div className="flex flex-col gap-2 pt-0.5">
            {hud.multiplayer ? (
              <div
                className="flex items-baseline gap-2.5 border-l-2 bg-[#14181a]/82 px-3 py-1"
                style={{
                  borderColor:
                    hud.multiplayerModeKind === 'ctf' || hud.multiplayerModeKind === 'domination'
                      ? hud.playerTeam === 'bravo'
                        ? '#ef4444'
                        : '#3b82f6'
                      : '#44d7f5',
                }}
              >
                <div>
                  <div
                    className="hud-label text-[10px] font-bold"
                    style={{
                      color:
                        hud.multiplayerModeKind === 'ctf' || hud.multiplayerModeKind === 'domination'
                          ? hud.playerTeam === 'bravo'
                            ? '#f87171'
                            : '#60a5fa'
                          : '#44d7f5',
                    }}
                  >
                    {hud.multiplayerModeKind === 'ctf' || hud.multiplayerModeKind === 'domination'
                      ? `КОМАНДА ${hud.playerTeam === 'bravo' ? 'БРАВО' : 'АЛЬФА'}`
                      : 'КАЖДЫЙ ЗА СЕБЯ'}
                  </div>
                  <div className="max-w-[126px] truncate text-xs font-extrabold leading-tight text-[#f0ebe0]">
                    {hud.multiplayerRoomName || hud.multiplayerRoomId}
                  </div>
                </div>
                <div className="h-6 w-px bg-[#d6c9aa]/25" />
                <div>
                  <div className="hud-label text-[10px] font-bold text-[#d6c9aa]/80">ПРОТИВНИКИ</div>
                  <div className="hud-num text-2xl font-extrabold leading-none text-[#e85540]">
                    {hud.enemiesRemaining}
                  </div>
                </div>
              </div>
            ) : hud.dominationState ? (
              <div className="flex items-baseline gap-2.5 border-l-2 border-[#60a5fa] bg-[#14181a]/75 px-3 py-1">
                <div>
                  <div className="hud-label text-[10px] font-bold text-[#d6c9aa]/80">ТОЧКИ</div>
                  <div className="hud-num text-2xl font-extrabold leading-none text-[#f0ebe0]">
                    {hud.dominationState.points.filter((p) => p.owner === 'alpha').length}
                    <span className="text-sm text-[#d6c9aa]/70">/{hud.dominationState.points.length}</span>
                  </div>
                </div>
                <div className="h-6 w-px bg-[#d6c9aa]/25" />
                <div>
                  <div className="hud-label text-[10px] font-bold text-[#d6c9aa]/80">БРАВО</div>
                  <div className="hud-num text-2xl font-extrabold leading-none text-[#f87171]">
                    {hud.dominationState.points.filter((p) => p.owner === 'bravo').length}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-baseline gap-2.5 border-l-2 border-[#d99b38] bg-[#14181a]/75 px-3 py-1">
                <div>
                  <div className="hud-label text-[10px] font-bold text-[#d6c9aa]/80">ВОЛНА</div>
                  <div className="hud-num text-2xl font-extrabold leading-none text-[#f0ebe0]">
                    {hud.wave}<span className="text-sm text-[#d6c9aa]/70">/{hud.totalWaves}</span>
                  </div>
                </div>
                <div className="h-6 w-px bg-[#d6c9aa]/25" />
                <div>
                  <div className="hud-label text-[10px] font-bold text-[#d6c9aa]/80">ВРАГИ</div>
                  <div className="hud-num text-2xl font-extrabold leading-none text-[#e85540]">
                    {hud.enemiesRemaining}
                  </div>
                </div>
              </div>
            )}

            <div className="border-l-2 border-[#ebe4d4]/50 bg-[#14181a]/75 px-3 py-1">
              <div className="hud-label text-[10px] font-bold text-[#d6c9aa]/80">ОЧКИ</div>
              <div className="hud-num text-xl font-extrabold leading-none text-[#f0ebe0]">{hud.score}</div>
            </div>
          </div>
        </div>

        {/* Live Multiplayer Scoreboard */}
        {hud.multiplayer && hud.multiplayerPlayers.length > 0 && (
          <div
            className="w-[258px] border border-[#d6c9aa]/28 bg-[#14181a]/84 px-2.5 py-2"
            style={{ borderRadius: '3px' }}
          >
            <div className="mb-1 flex items-center justify-between border-b border-[#d6c9aa]/15 pb-1 text-[9.5px] font-extrabold tracking-[0.14em] text-[#44d7f5]">
              <span>ИГРОКИ ({hud.multiplayerPlayers.length})</span>
              <span className="text-[#d6c9aa]/70">У/С · ОЧКИ</span>
            </div>
            <div className="flex flex-col gap-1">
              {hud.multiplayerPlayers.slice(0, 6).map((row, idx) => (
                <div
                  key={row.id}
                  className={`flex items-center justify-between gap-2 text-[11px] font-bold ${
                    row.isLocal ? 'text-[#44d7f5]' : 'text-[#ebe4d4]'
                  } ${!row.alive ? 'opacity-55' : ''}`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    {(hud.multiplayerModeKind === 'ctf' || hud.multiplayerModeKind === 'domination') && (
                      <span
                        className="inline-block h-2.5 w-1.5 shrink-0"
                        style={{ backgroundColor: row.team === 'alpha' ? '#3b82f6' : '#ef4444' }}
                      />
                    )}
                    <span className="hud-num text-[10px] text-[#d6c9aa]/65">{idx + 1}.</span>
                    <span className="truncate">{row.name}</span>
                    {row.carryingFlag && <Flag className="h-3 w-3 shrink-0 text-[#f0b93c]" />}
                  </div>
                  <div className="hud-num shrink-0 text-[10.5px]">
                    <span className="text-[#d6c9aa]/80">
                      {row.kills}/{row.deaths}
                    </span>
                    <span className="ml-2 font-extrabold text-[#f0b93c]">{row.score}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Top-Right Utility Controls + Kill Feed */}
      <div className="fixed right-4 top-4 flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5">
          {!hud.inVehicle && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Переключить вид камеры (V)"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleCamera();
              }}
              className="pointer-events-auto flex h-9 cursor-pointer items-center gap-1.5 border border-[#d6c9aa]/35 bg-[#14181a]/80 px-2.5 text-[10px] font-extrabold tracking-[0.12em] text-[#ebe4d4] hover:border-[#d99b38] hover:text-[#d99b38]"
              style={{ borderRadius: '3px' }}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{hud.cameraMode === 'third' ? '3-Е' : '1-Е'}</span>
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label={hud.muted ? 'Включить звук' : 'Выключить звук'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="pointer-events-auto flex h-9 w-9 cursor-pointer items-center justify-center border border-[#d6c9aa]/35 bg-[#14181a]/80 text-[#ebe4d4] hover:border-[#d99b38] hover:text-[#d99b38]"
            style={{ borderRadius: '3px' }}
          >
            {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          {!hud.multiplayer && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Перезапустить"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="pointer-events-auto flex h-9 w-9 cursor-pointer items-center justify-center border border-[#d6c9aa]/35 bg-[#14181a]/80 text-[#ebe4d4] hover:border-[#d99b38] hover:text-[#d99b38]"
              style={{ borderRadius: '3px' }}
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Пауза"
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            className="pointer-events-auto flex h-9 w-9 cursor-pointer items-center justify-center border border-[#d6c9aa]/35 bg-[#14181a]/80 text-[#ebe4d4] hover:border-[#d99b38] hover:text-[#d99b38]"
            style={{ borderRadius: '3px' }}
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>

        {/* Compact Kill Feed */}
        {hud.killFeed.length > 0 && (
          <div className="mt-1 flex flex-col items-end gap-1">
            {hud.killFeed.map((entry) => (
              <div
                key={entry.id}
                className={`border-r-2 px-2.5 py-0.5 text-[11px] font-bold tracking-[0.06em] text-[#ebe4d4] ${
                  entry.boss ? 'border-[#ff3b52] bg-[#2a1216]/88' : 'border-[#e0a23b] bg-[#14181a]/78'
                }`}
              >
                {entry.boss ? 'БОСС · ' : entry.roadkill ? 'ТАРАН · ' : entry.explosion ? 'ВЗРЫВ · ' : entry.headshot ? 'В ГОЛОВУ · ' : ''}
                <span className={entry.boss ? 'text-[#ffa61a]' : entry.headshot ? 'text-[#f0b93c]' : 'text-[#e85d48]'}>
                  {entry.label}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom-Left Cluster: Vitality Bar with Trailing Ghost Drain + Stamina */}
      <div className="fixed bottom-5 left-5 flex flex-col gap-1.5">
        <div className="flex items-end gap-3 border-l-2 border-[#d99b38] bg-[#14181a]/80 px-3.5 py-2">
          <svg width="24" height="24" viewBox="0 0 24 24" className="mb-1 shrink-0" aria-hidden="true">
            <path
              d="M12 21s-7.5-4.7-9.2-9.2C1.6 8.3 3.7 4.5 7.4 4.5c2 0 3.6 1.1 4.6 2.6 1-1.5 2.6-2.6 4.6-2.6 3.7 0 5.8 3.8 4.6 7.3C19.5 16.3 12 21 12 21z"
              fill={isCritical ? '#e04236' : '#58c97a'}
              stroke="#121618"
              strokeWidth="1.6"
            />
            <path d="M8.5 7.2c-1.8 0-3 1.2-3 2.8" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          <div>
            <div className="flex items-baseline justify-between gap-4">
              <span className="hud-label text-[10px] font-bold text-[#d6c9aa]/80">ЗДОРОВЬЕ</span>
              <span className={`hud-num text-3xl font-extrabold leading-none ${isCritical ? 'text-[#ff5947]' : 'text-[#f0ebe0]'}`}>
                {hud.hp}
              </span>
            </div>
            {/* Health track with trailing damage ghost */}
            <div className="relative mt-1.5 h-2.5 w-44 overflow-hidden bg-[#2b3033]">
              <div
                className="absolute inset-y-0 left-0 bg-[#d96c38]/85 transition-[width] duration-150"
                style={{ width: `${ghostPct}%` }}
              />
              <div
                className="absolute inset-y-0 left-0"
                style={{
                  width: `${hpPct}%`,
                  backgroundColor: isCritical ? '#e04236' : '#58c97a',
                }}
              />
            </div>
            {/* Stamina hairline strip */}
            <div className="mt-1 h-1 w-44 overflow-hidden bg-[#252a2c]">
              <div className="h-full bg-[#d9b86c]" style={{ width: `${hud.stamina}%` }} />
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="hud-label inline-flex w-fit border-l-2 border-[#d6c9aa]/45 bg-[#14181a]/72 px-2 py-0.5 text-[9.5px] font-bold tracking-[0.12em] text-[#d6c9aa]/85">
            {hud.className} · {hud.perkName}
          </div>
          {!hud.inVehicle && (hud.sliding || hud.superSprinting || hud.sprinting || hud.crouching) && (
            <div
              className={`hud-label inline-flex w-fit border-l-2 bg-[#14181a]/78 px-2 py-0.5 text-[10px] font-extrabold tracking-[0.14em] ${
                hud.sliding
                  ? 'border-[#44d7f5] text-[#44d7f5]'
                  : hud.superSprinting
                  ? 'border-[#ffcf40] text-[#ffcf40]'
                  : hud.sprinting
                  ? 'border-[#e0a23b] text-[#f0c05e]'
                  : 'border-[#d9b86c] text-[#d9b86c]'
              }`}
            >
              {hud.sliding ? 'ПОДКАТ' : hud.superSprinting ? 'СУПЕР-СПРИНТ' : hud.sprinting ? 'СПРИНТ' : 'ПРИСЕД'}
            </div>
          )}
        </div>
      </div>

      {/* Bottom-Right Cluster: Driving Cockpit Readout OR Weapon Selector + Ammo */}
      {hud.inVehicle ? (
        <div className="fixed bottom-5 right-5 flex flex-col items-end gap-2">
          <div className="border-r-2 border-[#44d7f5] bg-[#121618]/86 px-5 py-2.5 text-right">
            <div className="hud-label text-[10px] font-bold tracking-[0.16em] text-[#44d7f5]">
              1-Е ЛИЦО · ЗА РУЛЁМ
            </div>
            <div className="hud-label text-xs font-extrabold text-[#f0ebe0]">{hud.vehicleName}</div>
            <div className="mt-1 flex items-baseline justify-end gap-1.5">
              <span className="hud-num text-4xl font-extrabold leading-none text-[#f0ebe0]">
                {hud.vehicleSpeedKmh}
              </span>
              <span className="hud-label text-xs font-bold text-[#d6c9aa]/75">КМ/Ч</span>
            </div>
          </div>
          <div className="border border-[#d6c9aa]/28 bg-[#121618]/82 px-3 py-1 text-[10px] font-bold tracking-[0.08em] text-[#ebe4d4]">
            [E] Выйти · W/S Газ/Тормоз · A/D Руль · Пробел Ручник
          </div>
        </div>
      ) : (
        <div className="fixed bottom-5 right-5 flex flex-col items-end gap-2">
          {/* Reload indicator */}
          {hud.reloading && (
            <div className="w-48 bg-[#14181a]/82 px-2.5 py-1">
              <div className="hud-label text-[10px] font-bold text-[#f0b93c]">ПЕРЕЗАРЯДКА</div>
              <div className="mt-1 h-1.5 w-full bg-[#2e3235]">
                <div className="h-full bg-[#e8a838]" style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }} />
              </div>
            </div>
          )}

          {/* Active Weapon & Ammo Readout */}
          <div className="border-r-2 border-[#d99b38] bg-[#14181a]/80 px-4 py-2 text-right">
            <div className="hud-label text-[11px] font-bold text-[#f0ebe0]">{hud.weaponName}</div>
            <div className="text-[10px] font-semibold tracking-[0.06em] text-[#d6c9aa]/75">{hud.weaponRole}</div>
            <div className="mt-1 flex items-baseline justify-end gap-1.5">
              <span className={`hud-num text-4xl font-extrabold leading-none ${ammoLow ? 'text-[#ff5947]' : 'text-[#f0ebe0]'}`}>
                {hud.ammo}
              </span>
              <span className="hud-num text-lg font-bold text-[#d6c9aa]/65">/ {hud.reserve}</span>
            </div>
          </div>

          {/* Compact Weapon Slots [1]-[5] */}
          <div className="flex flex-wrap items-center justify-end gap-1">
            {WEAPON_ORDER.map((id) => {
              const spec = WEAPONS[id];
              const unlocked = hud.unlockedWeapons.includes(id);
              const active = hud.weaponId === id;
              return (
                <button
                  key={id}
                  type="button"
                  tabIndex={-1}
                  disabled={!unlocked}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    if (unlocked) onSwitchWeapon(id);
                  }}
                  className={`pointer-events-auto border px-2 py-1 text-left transition-colors ${
                    active
                      ? 'cursor-pointer border-[#e0a23b] bg-[#2a271f]/92 text-[#f5eedc]'
                      : unlocked
                      ? 'cursor-pointer border-[#d6c9aa]/30 bg-[#14181a]/78 text-[#d6c9aa]/80 hover:border-[#d6c9aa]/65'
                      : 'cursor-default border-[#d6c9aa]/12 bg-[#14181a]/48 text-[#d6c9aa]/30'
                  }`}
                  style={{ borderRadius: '2px' }}
                >
                  <span className={`mr-1 text-[9px] font-extrabold ${unlocked ? 'text-[#d99b38]' : 'text-[#d6c9aa]/25'}`}>
                    [{spec.keyBind}]
                  </span>
                  <span className="text-[9px] font-bold tracking-[0.06em]">{spec.shortName}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Carrying enemy flag alert */}
      {hud.multiplayer && hud.carryingEnemyFlag && (
        <div className="fixed bottom-24 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 border border-[#f0b93c] bg-[#2a210f]/92 px-4 py-1.5">
          <Flag className="h-3.5 w-3.5 text-[#f0b93c]" />
          <span className="hud-label text-xs font-extrabold tracking-[0.14em] text-[#ffe8a3]">
            ВЫ НЕСЁТЕ ФЛАГ ВРАГА — ДОСТАВЬТЕ НА СВОЮ БАЗУ
          </span>
        </div>
      )}

      {/* Nearby World Weapon or Vehicle Interaction Prompt */}
      {(hud.nearbyWeaponPrompt || hud.nearbyVehiclePrompt) && (
        <div className="fixed bottom-16 left-1/2 z-20 -translate-x-1/2 border border-[#44d7f5]/70 bg-[#121618]/88 px-4 py-1.5">
          <div className="hud-label text-xs font-extrabold tracking-[0.12em] text-[#e8f8fc]">
            {hud.nearbyWeaponPrompt || hud.nearbyVehiclePrompt}
          </div>
        </div>
      )}

      {/* Active Control Point Capture Progress */}
      {hud.activeControlPoint && (
        <div
          className="fixed bottom-28 left-1/2 z-20 w-[260px] -translate-x-1/2 border border-[#d6c9aa]/40 bg-[#121619]/90 px-3.5 py-2"
          style={{ borderRadius: '2px' }}
        >
          <div className="flex items-center justify-between text-[10px] font-extrabold tracking-[0.12em]">
            <span className="text-[#f0ebe0]">
              ТОЧКА {hud.activeControlPoint.label} · {hud.activeControlPoint.name}
            </span>
            <span
              className={
                hud.activeControlPoint.contested
                  ? 'text-[#fbbf24]'
                  : hud.activeControlPoint.owner === 'alpha'
                  ? 'text-[#60a5fa]'
                  : hud.activeControlPoint.owner === 'bravo'
                  ? 'text-[#f87171]'
                  : 'text-[#d6c9aa]'
              }
            >
              {hud.activeControlPoint.contested
                ? 'ОСПАРИВАЕТСЯ'
                : `${Math.round(Math.abs(hud.activeControlPoint.progress))}%`}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden bg-[#262b2f]">
            <div
              className="h-full transition-all duration-100"
              style={{
                width: `${Math.min(100, Math.abs(hud.activeControlPoint.progress))}%`,
                backgroundColor:
                  hud.activeControlPoint.progress >= 0 ? '#3b82f6' : '#ef4444',
              }}
            />
          </div>
        </div>
      )}

      {/* Subtle bottom-center aim cue only while pointer isn't locked */}
      {!hud.pointerLocked && !hud.nearbyWeaponPrompt && !hud.nearbyVehiclePrompt && !hud.inVehicle && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2">
          <p className="hud-label text-[10px] font-semibold text-[#ebe5d8]/75">
            Клик для захвата мыши · Q/E Наклон · 2×Shift Супер-спринт · V Вид 1/3 · E Сесть / Подобрать · Shift+C Подкат
          </p>
        </div>
      )}
    </div>
  );
}
