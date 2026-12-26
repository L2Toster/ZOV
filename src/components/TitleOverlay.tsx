import { Crosshair, MapPin, Music2, Shield, Trophy, Users, Volume2, Wrench, Zap } from 'lucide-react';
import type { LoadoutConfig, MapId, OperatorClassId, PerkId, WeaponId } from '../game/types';
import { OPERATOR_CLASS_LIST, OPERATOR_CLASSES, PERK_LIST, WEAPONS } from '../game/worldData';

interface TitleOverlayProps {
  bestScore: number;
  selectedMap: MapId;
  loadout: LoadoutConfig;
  masterVolume: number;
  musicVolume: number;
  onSelectMap: (mapId: MapId) => void;
  onLoadoutChange: (next: LoadoutConfig) => void;
  onMasterVolumeChange: (v: number) => void;
  onMusicVolumeChange: (v: number) => void;
  onStart: () => void;
  onOpenMultiplayer: () => void;
  onOpenLeaderboard: () => void;
}

const WEAPON_CHOICES: WeaponId[] = ['rifle', 'shotgun', 'sniper', 'smg', 'launcher'];

function ClassIcon({ id, className }: { id: OperatorClassId; className?: string }) {
  if (id === 'sniper') return <Crosshair className={className} />;
  if (id === 'engineer') return <Wrench className={className} />;
  if (id === 'scout') return <Zap className={className} />;
  return <Shield className={className} />;
}

export function TitleOverlay({
  bestScore,
  selectedMap,
  loadout,
  masterVolume,
  musicVolume,
  onSelectMap,
  onLoadoutChange,
  onMasterVolumeChange,
  onMusicVolumeChange,
  onStart,
  onOpenMultiplayer,
  onOpenLeaderboard,
}: TitleOverlayProps) {
  const selectClass = (classId: OperatorClassId) => {
    const def = OPERATOR_CLASSES[classId];
    onLoadoutChange({
      ...loadout,
      classId,
      primary: def.defaultPrimary,
      secondary: def.defaultSecondary,
    });
  };

  const selectPrimary = (primary: WeaponId) => {
    const nextSecondary = primary === loadout.secondary ? WEAPON_CHOICES.find((w) => w !== primary) || 'shotgun' : loadout.secondary;
    onLoadoutChange({ ...loadout, primary, secondary: nextSecondary });
  };

  const selectSecondary = (secondary: WeaponId) => {
    const nextPrimary = secondary === loadout.primary ? WEAPON_CHOICES.find((w) => w !== secondary) || 'rifle' : loadout.primary;
    onLoadoutChange({ ...loadout, primary: nextPrimary, secondary });
  };

  const selectPerk = (perkId: PerkId) => {
    onLoadoutChange({ ...loadout, perkId });
  };

  const activeClass = OPERATOR_CLASSES[loadout.classId];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 md:p-8 lg:p-10">
      {/* Subtle directional sky contrast gradient (zero backdrop blur) */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(110deg, rgba(14, 18, 21, 0.72) 0%, rgba(14, 18, 21, 0.16) 40%, rgba(14, 18, 21, 0.35) 100%)',
        }}
      />

      {/* Main row: Left Title Lockup + Right Tactical Loadout Panel */}
      <div className="relative z-10 flex flex-1 items-start justify-between gap-6">
        {/* Left: Emblem + Wordmark + Deploy CTA */}
        <div className="max-w-md pt-1">
          <svg
            viewBox="0 0 420 128"
            className="h-auto w-[270px] md:w-[350px]"
            role="img"
            aria-label="Сектор Заря"
          >
            <g transform="translate(8, 12)">
              <circle cx="24" cy="24" r="21" fill="rgba(22,26,28,0.74)" stroke="#d99b38" strokeWidth="2.5" />
              <circle cx="24" cy="24" r="13" fill="none" stroke="rgba(235,228,212,0.45)" strokeWidth="1.2" />
              <line x1="24" y1="2" x2="24" y2="46" stroke="rgba(235,228,212,0.35)" strokeWidth="1.2" />
              <line x1="2" y1="24" x2="46" y2="24" stroke="rgba(235,228,212,0.35)" strokeWidth="1.2" />
              <path d="M24 24 L40 12" stroke="#e8a63c" strokeWidth="2.8" strokeLinecap="round" />
              <circle cx="33" cy="17" r="3" fill="#e84a36" />
            </g>

            <text
              x="66"
              y="41"
              fill="#d99b38"
              fontSize="16"
              fontWeight="700"
              letterSpacing="0.28em"
              fontFamily="'DIN Alternate', 'Barlow Condensed', 'Arial Narrow', sans-serif"
            >
              СЕКТОР · РЛС-04
            </text>
            <text
              x="64"
              y="102"
              fill="#f0ebe0"
              fontSize="74"
              fontWeight="800"
              letterSpacing="0.06em"
              stroke="#15191b"
              strokeWidth="5"
              paintOrder="stroke fill"
              fontFamily="'DIN Alternate', 'Barlow Condensed', 'Arial Narrow', sans-serif"
            >
              ЗАРЯ
            </text>
            <rect x="66" y="114" width="214" height="4" fill="#d99b38" />
            <rect x="286" y="114" width="42" height="4" fill="#e84a36" />
          </svg>

          {/* Tactical Map & Mode Switcher */}
          <div className="pointer-events-auto mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              data-map="rubezh"
              onClick={() => onSelectMap('rubezh')}
              className={`cursor-pointer border px-3 py-2 text-left transition-colors ${
                selectedMap === 'rubezh'
                  ? 'border-[#e0a23b] bg-[#2a2316]/95 text-[#f7f0e2]'
                  : 'border-[#d6c9aa]/25 bg-[#121619]/85 text-[#d6c9aa]/80 hover:border-[#d6c9aa]/55'
              }`}
              style={{ borderRadius: '2px' }}
            >
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-[0.08em]">
                <MapPin className={`h-3.5 w-3.5 ${selectedMap === 'rubezh' ? 'text-[#e0a23b]' : 'text-[#d6c9aa]/60'}`} />
                ПОЛИГОН «РУБЕЖ»
              </div>
              <div className="mt-0.5 text-[9.5px] font-semibold text-[#d6c9aa]/75">
                417 867 м² · Захват точек · 12 машин
              </div>
            </button>
            <button
              type="button"
              data-map="zarya"
              onClick={() => onSelectMap('zarya')}
              className={`cursor-pointer border px-3 py-2 text-left transition-colors ${
                selectedMap === 'zarya'
                  ? 'border-[#44d7f5] bg-[#14272e]/95 text-[#eefbff]'
                  : 'border-[#d6c9aa]/25 bg-[#121619]/85 text-[#d6c9aa]/80 hover:border-[#d6c9aa]/55'
              }`}
              style={{ borderRadius: '2px' }}
            >
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-[0.08em]">
                <Shield className={`h-3.5 w-3.5 ${selectedMap === 'zarya' ? 'text-[#44d7f5]' : 'text-[#d6c9aa]/60'}`} />
                СЕКТОР «ЗАРЯ»
              </div>
              <div className="mt-0.5 text-[9.5px] font-semibold text-[#d6c9aa]/75">
                Оборона · Волны · Боссы
              </div>
            </button>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center gap-3.5">
            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onStart();
              }}
              className="pointer-events-auto cursor-pointer border-2 border-[#e0a23b] bg-[#d99b38] px-10 py-3 text-lg font-extrabold tracking-[0.2em] text-[#15181a] transition-transform duration-150 hover:scale-[1.03] hover:bg-[#eba940] active:scale-[0.98]"
              style={{
                borderRadius: '2px',
                boxShadow: '0 8px 28px rgba(0,0,0,0.52)',
              }}
            >
              ИГРАТЬ
            </button>

            <button
              type="button"
              data-multiplayer="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenMultiplayer();
              }}
              className="pointer-events-auto flex cursor-pointer items-center gap-2 border-2 border-[#44d7f5] bg-[#14272e]/95 px-5 py-3 text-sm font-extrabold tracking-[0.16em] text-[#e8f8fc] transition-transform duration-150 hover:scale-[1.03] hover:bg-[#1b3640] active:scale-[0.98]"
              style={{
                borderRadius: '2px',
                boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
              }}
            >
              <Users className="h-4 w-4 text-[#44d7f5]" />
              МУЛЬТИПЛЕЕР
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenLeaderboard();
              }}
              className="pointer-events-auto flex cursor-pointer items-center gap-2 border border-[#d6c9aa]/40 bg-[#151a1d]/88 px-4 py-3 text-xs font-extrabold tracking-[0.16em] text-[#ebe4d4] transition-colors hover:border-[#d99b38] hover:text-[#d99b38]"
              style={{ borderRadius: '2px' }}
            >
              <Trophy className="h-4 w-4 text-[#d99b38]" />
              РЕЙТИНГ
            </button>

            {bestScore > 0 && (
              <div className="flex flex-col leading-none">
                <span className="hud-label text-[10px] font-semibold text-[#d6c9aa]/80">РЕКОРД</span>
                <span className="hud-num mt-0.5 text-2xl font-extrabold text-[#f0ebe0]">{bestScore}</span>
              </div>
            )}
          </div>

          {/* Active class micro summary under play button */}
          <div className="mt-4 inline-flex items-center gap-2.5 border-l-2 bg-[#111518]/80 px-3 py-1.5" style={{ borderColor: activeClass.accent }}>
            <ClassIcon id={activeClass.id} className="h-4 w-4 text-[#f0ebe0]" />
            <div>
              <div className="hud-label text-[11px] font-extrabold text-[#f0ebe0]">
                {activeClass.name} <span className="text-[#d6c9aa]/65">· {activeClass.callsign}</span>
              </div>
              <div className="text-[10px] font-semibold text-[#d6c9aa]/80">{activeClass.perkSummary}</div>
            </div>
          </div>
        </div>

        {/* Right: Compact Pre-Deployment Loadout & Audio Panel */}
        <aside
          className="pointer-events-auto flex max-h-[calc(100vh-110px)] w-[345px] max-w-[44vw] flex-col gap-3 overflow-y-auto border border-[#d6c9aa]/28 p-4"
          style={{
            backgroundColor: 'rgba(15, 19, 22, 0.86)',
            borderRadius: '3px',
            boxShadow: '0 14px 42px rgba(0,0,0,0.55)',
          }}
        >
          {/* Operator Classes */}
          <section>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="hud-label text-[10px] font-extrabold tracking-[0.2em] text-[#d99b38]">
                КЛАСС ОПЕРАТИВНИКА
              </span>
              <span className="text-[10px] font-semibold text-[#d6c9aa]/60">{activeClass.role}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {OPERATOR_CLASS_LIST.map((cls) => {
                const selected = loadout.classId === cls.id;
                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => selectClass(cls.id)}
                    className={`cursor-pointer border px-2.5 py-2 text-left transition-colors ${
                      selected
                        ? 'border-[#e0a23b] bg-[#2a251c]'
                        : 'border-[#d6c9aa]/20 bg-[#1a2024]/90 hover:border-[#d6c9aa]/50'
                    }`}
                    style={{ borderRadius: '2px' }}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="inline-flex h-5 w-5 items-center justify-center"
                        style={{ color: selected ? cls.accent : '#d6c9aa' }}
                      >
                        <ClassIcon id={cls.id} className="h-3.5 w-3.5" />
                      </span>
                      <span className="hud-label text-[11px] font-extrabold text-[#f0ebe0]">{cls.name}</span>
                    </div>
                    <div className="mt-0.5 text-[9.5px] leading-tight text-[#d6c9aa]/75">{cls.perkSummary}</div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Weapons Loadout */}
          <section className="border-t border-[#d6c9aa]/15 pt-2.5">
            <div className="hud-label mb-1.5 text-[10px] font-extrabold tracking-[0.2em] text-[#d99b38]">
              СНАРЯЖЕНИЕ
            </div>

            <div className="mb-2">
              <div className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#d6c9aa]/70">
                Основное оружие
              </div>
              <div className="grid grid-cols-5 gap-1">
                {WEAPON_CHOICES.map((wId) => {
                  const active = loadout.primary === wId;
                  return (
                    <button
                      key={`p-${wId}`}
                      type="button"
                      onClick={() => selectPrimary(wId)}
                      className={`cursor-pointer border px-1 py-1 text-center text-[9.5px] font-bold transition-colors ${
                        active
                          ? 'border-[#e0a23b] bg-[#d99b38] text-[#15181a]'
                          : 'border-[#d6c9aa]/20 bg-[#1a2024] text-[#d6c9aa]/85 hover:border-[#d6c9aa]/55'
                      }`}
                      style={{ borderRadius: '2px' }}
                    >
                      {WEAPONS[wId].shortName}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#d6c9aa]/70">
                Дополнительное
              </div>
              <div className="grid grid-cols-5 gap-1">
                {WEAPON_CHOICES.map((wId) => {
                  const active = loadout.secondary === wId;
                  return (
                    <button
                      key={`s-${wId}`}
                      type="button"
                      onClick={() => selectSecondary(wId)}
                      className={`cursor-pointer border px-1 py-1 text-center text-[9.5px] font-bold transition-colors ${
                        active
                          ? 'border-[#44d7f5] bg-[#2a454d] text-[#eefbff]'
                          : 'border-[#d6c9aa]/20 bg-[#1a2024] text-[#d6c9aa]/85 hover:border-[#d6c9aa]/55'
                      }`}
                      style={{ borderRadius: '2px' }}
                    >
                      {WEAPONS[wId].shortName}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Tactical Perk */}
          <section className="border-t border-[#d6c9aa]/15 pt-2.5">
            <div className="hud-label mb-1.5 text-[10px] font-extrabold tracking-[0.2em] text-[#d99b38]">
              БОЕВОЙ ПЕРК
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {PERK_LIST.map((perk) => {
                const selected = loadout.perkId === perk.id;
                return (
                  <button
                    key={perk.id}
                    type="button"
                    onClick={() => selectPerk(perk.id)}
                    className={`cursor-pointer border px-2 py-1.5 text-left transition-colors ${
                      selected
                        ? 'border-[#e0a23b] bg-[#2a251c]'
                        : 'border-[#d6c9aa]/18 bg-[#1a2024] hover:border-[#d6c9aa]/48'
                    }`}
                    style={{ borderRadius: '2px' }}
                  >
                    <div className="text-[10.5px] font-extrabold" style={{ color: selected ? perk.accent : '#ebe4d4' }}>
                      {perk.name}
                    </div>
                    <div className="text-[9px] text-[#d6c9aa]/70">{perk.desc}</div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Audio Mix Sliders */}
          <section className="border-t border-[#d6c9aa]/15 pt-2.5">
            <div className="hud-label mb-2 text-[10px] font-extrabold tracking-[0.2em] text-[#d99b38]">
              ЗВУК И МУЗЫКА
            </div>
            <div className="flex flex-col gap-2">
              <label className="flex flex-col gap-1">
                <span className="flex items-center justify-between text-[10px] font-bold text-[#ebe4d4]">
                  <span className="flex items-center gap-1.5">
                    <Volume2 className="h-3.5 w-3.5 text-[#d99b38]" />
                    Общая громкость / SFX
                  </span>
                  <span className="hud-num text-[#d6c9aa]">{Math.round(masterVolume * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(masterVolume * 100)}
                  onChange={(e) => onMasterVolumeChange(Number(e.target.value) / 100)}
                  className="h-1.5 w-full cursor-pointer accent-[#d99b38]"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="flex items-center justify-between text-[10px] font-bold text-[#ebe4d4]">
                  <span className="flex items-center gap-1.5">
                    <Music2 className="h-3.5 w-3.5 text-[#44d7f5]" />
                    Музыка
                  </span>
                  <span className="hud-num text-[#d6c9aa]">{Math.round(musicVolume * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(musicVolume * 100)}
                  onChange={(e) => onMusicVolumeChange(Number(e.target.value) / 100)}
                  className="h-1.5 w-full cursor-pointer accent-[#44d7f5]"
                />
              </label>
            </div>
          </section>
        </aside>
      </div>

      {/* Bottom single-line control cue */}
      <div className="relative z-10 flex items-center justify-center pt-2">
        <p className="hud-label text-[11px] font-semibold tracking-[0.1em] text-[#ebe5d8]/88 md:text-[12px]">
          WASD Движение · Q/E Наклон · Мышь / F Огонь · ПКМ Прицел · V Вид 1/3 · E Сесть / Взять · Shift+C Подкат · R Перезарядка
        </p>
      </div>
    </div>
  );
}
