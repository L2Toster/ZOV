import { Music2, Trophy, Volume2 } from 'lucide-react';
import type { HudSnapshot } from '../game/types';

interface StatusModalProps {
  hud: HudSnapshot;
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onOpenLeaderboard: () => void;
  onMasterVolumeChange: (v: number) => void;
  onMusicVolumeChange: (v: number) => void;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function StatusModal({
  hud,
  playerName,
  onPlayerNameChange,
  onResume,
  onRestart,
  onReturnTitle,
  onOpenLeaderboard,
  onMasterVolumeChange,
  onMusicVolumeChange,
}: StatusModalProps) {
  const isPause = hud.phase === 'paused';
  const isVictory = hud.phase === 'victory';
  const isMp = hud.multiplayer;
  const localMpRow = isMp ? hud.multiplayerPlayers.find((p) => p.isLocal) : undefined;

  const heading = isPause ? 'ПАУЗА' : isVictory ? 'СЕКТОР ЗАЧИЩЕН' : 'ПОРАЖЕНИЕ';
  const accent = isPause ? (isMp ? '#44d7f5' : '#d99b38') : isVictory ? '#58c97a' : '#e04836';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(12, 15, 17, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-label={heading}
    >
      <div
        className="w-full max-w-md border-2 bg-[#1a1f22] p-7 text-center"
        style={{
          borderColor: accent,
          borderRadius: '3px',
          boxShadow: '0 20px 60px rgba(0,0,0,0.65)',
        }}
      >
        <div
          className="hud-label text-xs font-bold tracking-[0.22em]"
          style={{ color: accent }}
        >
          {isPause
            ? isMp
              ? `СЕТЕВОЙ МАТЧ · ${hud.multiplayerRoomName || hud.multiplayerRoomId}`
              : 'СЕКТОР «ЗАРЯ»'
            : isVictory
            ? 'ОПЕРАЦИЯ ВЫПОЛНЕНА'
            : 'БОЕВАЯ ПОТЕРЯ'}
        </div>
        <h2 className="mt-1 text-4xl font-extrabold tracking-[0.08em] text-[#f0ebe0]">{heading}</h2>

        {/* 3 tabular-nums outcome stat tiles */}
        <div className="mt-5 grid grid-cols-3 gap-2.5 border-y border-[#d6c9aa]/20 py-4">
          {isMp ? (
            <>
              <div>
                <div className="hud-label text-[10px] font-bold text-[#d6c9aa]/70">УБИЙСТВА</div>
                <div className="hud-num mt-1 text-2xl font-extrabold text-[#f0ebe0]">
                  {localMpRow?.kills ?? hud.kills}
                </div>
              </div>
              <div>
                <div className="hud-label text-[10px] font-bold text-[#d6c9aa]/70">СМЕРТИ</div>
                <div className="hud-num mt-1 text-2xl font-extrabold text-[#e85540]">
                  {localMpRow?.deaths ?? 0}
                </div>
              </div>
              <div>
                <div className="hud-label text-[10px] font-bold text-[#d6c9aa]/70">ОЧКИ</div>
                <div className="hud-num mt-1 text-2xl font-extrabold text-[#f0b93c]">
                  {localMpRow?.score ?? hud.score}
                </div>
              </div>
            </>
          ) : isVictory ? (
            <>
              <div>
                <div className="hud-label text-[10px] font-bold text-[#d6c9aa]/70">ВРЕМЯ</div>
                <div className="hud-num mt-1 text-2xl font-extrabold text-[#f0ebe0]">{formatTime(hud.elapsedSeconds)}</div>
              </div>
              <div>
                <div className="hud-label text-[10px] font-bold text-[#d6c9aa]/70">ОЧКИ</div>
                <div className="hud-num mt-1 text-2xl font-extrabold text-[#f0b93c]">{hud.score}</div>
              </div>
              <div>
                <div className="hud-label text-[10px] font-bold text-[#d6c9aa]/70">В ГОЛОВУ</div>
                <div className="hud-num mt-1 text-2xl font-extrabold text-[#f0ebe0]">{hud.headshots}</div>
              </div>
            </>
          ) : (
            <>
              <div>
                <div className="hud-label text-[10px] font-bold text-[#d6c9aa]/70">ВОЛНА</div>
                <div className="hud-num mt-1 text-2xl font-extrabold text-[#f0ebe0]">
                  {hud.wave}/{hud.totalWaves}
                </div>
              </div>
              <div>
                <div className="hud-label text-[10px] font-bold text-[#d6c9aa]/70">УБИТО</div>
                <div className="hud-num mt-1 text-2xl font-extrabold text-[#f0ebe0]">{hud.kills}</div>
              </div>
              <div>
                <div className="hud-label text-[10px] font-bold text-[#d6c9aa]/70">ОЧКИ</div>
                <div className="hud-num mt-1 text-2xl font-extrabold text-[#f0b93c]">{hud.score}</div>
              </div>
            </>
          )}
        </div>

        {/* Live Multiplayer Match Table */}
        {isMp && hud.multiplayerPlayers.length > 0 && (
          <div className="mt-3 max-h-[150px] overflow-y-auto border border-[#d6c9aa]/18 bg-[#131719] px-3 py-2 text-left">
            <div className="mb-1 flex justify-between text-[9.5px] font-extrabold tracking-[0.14em] text-[#44d7f5]">
              <span>ТАБЛИЦА МАТЧА</span>
              <span className="text-[#d6c9aa]/70">У/С · ОЧКИ</span>
            </div>
            {hud.multiplayerPlayers.map((row, idx) => (
              <div
                key={row.id}
                className={`flex items-center justify-between border-b border-[#d6c9aa]/10 py-1 text-xs font-bold last:border-b-0 ${
                  row.isLocal ? 'text-[#44d7f5]' : 'text-[#ebe4d4]'
                }`}
              >
                <span className="truncate">
                  {idx + 1}. {row.name}
                </span>
                <span className="hud-num shrink-0">
                  <span className="text-[#d6c9aa]/75">
                    {row.kills}/{row.deaths}
                  </span>
                  <span className="ml-3 font-extrabold text-[#f0b93c]">{row.score}</span>
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-2 text-[11px] font-semibold tracking-[0.14em] text-[#d6c9aa]/70">
          КЛАСС: <span className="text-[#f0ebe0]">{hud.className}</span>
          {!isMp && (
            <>
              {' · '}РЕКОРД: <span className="hud-num text-[#f0ebe0]">{hud.bestScore}</span>
            </>
          )}
          {!isPause && (
            <>
              {' · '}УРОН: <span className="hud-num text-[#f0ebe0]">{hud.damageTaken}</span>
            </>
          )}
        </div>

        {/* Mid-game Volume Sliders inside Pause */}
        {isPause && (
          <div className="mt-4 flex flex-col gap-2 border-t border-[#d6c9aa]/18 pt-4 text-left">
            <label className="flex flex-col gap-1">
              <span className="flex items-center justify-between text-[11px] font-bold text-[#ebe4d4]">
                <span className="flex items-center gap-1.5">
                  <Volume2 className="h-3.5 w-3.5 text-[#d99b38]" />
                  Общая громкость / SFX
                </span>
                <span className="hud-num text-[#d6c9aa]">{Math.round(hud.masterVolume * 100)}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(hud.masterVolume * 100)}
                onChange={(e) => onMasterVolumeChange(Number(e.target.value) / 100)}
                className="h-1.5 w-full cursor-pointer accent-[#d99b38]"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="flex items-center justify-between text-[11px] font-bold text-[#ebe4d4]">
                <span className="flex items-center gap-1.5">
                  <Music2 className="h-3.5 w-3.5 text-[#44d7f5]" />
                  Музыка
                </span>
                <span className="hud-num text-[#d6c9aa]">{Math.round(hud.musicVolume * 100)}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(hud.musicVolume * 100)}
                onChange={(e) => onMusicVolumeChange(Number(e.target.value) / 100)}
                className="h-1.5 w-full cursor-pointer accent-[#44d7f5]"
              />
            </label>
          </div>
        )}

        {!isPause && (
          <label className="mt-4 flex flex-col gap-1 border-t border-[#d6c9aa]/18 pt-3 text-left">
            <span className="hud-label text-[10px] font-bold tracking-[0.14em] text-[#d6c9aa]/75">
              ПОЗЫВНОЙ ДЛЯ РЕЙТИНГА
            </span>
            <input
              type="text"
              maxLength={24}
              value={playerName}
              onChange={(e) => onPlayerNameChange(e.target.value)}
              placeholder="Оперативник"
              className="border border-[#d6c9aa]/30 bg-[#121618] px-3 py-1.5 text-xs font-bold text-[#f0ebe0] outline-none focus:border-[#d99b38]"
              style={{ borderRadius: '2px' }}
            />
          </label>
        )}

        <div className="mt-5 flex flex-col gap-2.5">
          {isPause ? (
            <button
              type="button"
              onClick={onResume}
              className="w-full cursor-pointer border-2 border-[#e0a23b] bg-[#d99b38] py-2.5 text-sm font-extrabold tracking-[0.18em] text-[#15181a] hover:bg-[#eba940]"
              style={{ borderRadius: '2px' }}
            >
              ПРОДОЛЖИТЬ
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="w-full cursor-pointer border-2 py-2.5 text-sm font-extrabold tracking-[0.18em] text-[#15181a]"
              style={{ borderRadius: '2px', borderColor: accent, backgroundColor: accent }}
            >
              {isVictory ? 'СЫГРАТЬ СНОВА' : 'ПОПРОБОВАТЬ СНОВА'}
            </button>
          )}

          <div className="flex gap-2.5">
            {isPause && !isMp && (
              <button
                type="button"
                onClick={onRestart}
                className="flex-1 cursor-pointer border border-[#d6c9aa]/35 bg-[#262c30] py-2 text-xs font-bold tracking-[0.14em] text-[#ebe4d4] hover:border-[#d99b38]"
                style={{ borderRadius: '2px' }}
              >
                ЗАНОВО
              </button>
            )}
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 border border-[#d6c9aa]/35 bg-[#262c30] py-2 text-xs font-bold tracking-[0.14em] text-[#ebe4d4] hover:border-[#d99b38]"
              style={{ borderRadius: '2px' }}
            >
              <Trophy className="h-3.5 w-3.5 text-[#d99b38]" />
              РЕЙТИНГ
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="flex-1 cursor-pointer border border-[#d6c9aa]/35 bg-[#262c30] py-2 text-xs font-bold tracking-[0.14em] text-[#ebe4d4] hover:border-[#d99b38]"
              style={{ borderRadius: '2px' }}
            >
              {isMp ? 'ВЫЙТИ В МЕНЮ' : 'В МЕНЮ'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
