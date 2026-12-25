import { Trophy, X } from 'lucide-react';
import type { RemoteLeaderboardEntry } from '../game/gamepushClient';
import { OPERATOR_CLASSES } from '../game/worldData';

interface LeaderboardModalProps {
  entries: RemoteLeaderboardEntry[];
  loading: boolean;
  onClose: () => void;
  onOpenNative?: () => void;
  canOpenNative: boolean;
}

export function LeaderboardModal({
  entries,
  loading,
  onClose,
  onOpenNative,
  canOpenNative,
}: LeaderboardModalProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(10, 14, 16, 0.78)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Таблица лидеров"
    >
      <div
        className="w-full max-w-lg border-2 border-[#d99b38] bg-[#161b1e] p-6"
        style={{ borderRadius: '3px', boxShadow: '0 22px 64px rgba(0,0,0,0.72)' }}
      >
        <div className="flex items-center justify-between border-b border-[#d6c9aa]/20 pb-3">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-[#d99b38]" />
            <div>
              <div className="hud-label text-[10px] font-bold tracking-[0.22em] text-[#d99b38]">
                СЕКТОР «ЗАРЯ» · GAMEPUSH
              </div>
              <h2 className="text-xl font-extrabold tracking-[0.08em] text-[#f0ebe0]">
                ТАБЛИЦА ЛИДЕРОВ
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Закрыть таблицу лидеров"
            onClick={onClose}
            className="flex h-8 w-8 cursor-pointer items-center justify-center border border-[#d6c9aa]/30 bg-[#1f262a] text-[#ebe4d4] hover:border-[#d99b38] hover:text-[#d99b38]"
            style={{ borderRadius: '2px' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 max-h-[340px] overflow-y-auto">
          {loading ? (
            <div className="py-10 text-center text-xs font-bold tracking-[0.14em] text-[#d6c9aa]/70">
              ЗАГРУЗКА РЕЙТИНГА...
            </div>
          ) : entries.length === 0 ? (
            <div className="py-10 text-center text-xs font-semibold text-[#d6c9aa]/75">
              Пока нет сохранённых результатов. Завершите операцию, чтобы занять первую строку.
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#d6c9aa]/15 text-[10px] font-bold tracking-[0.14em] text-[#d6c9aa]/65">
                  <th className="py-1.5 pr-2">#</th>
                  <th className="py-1.5 pr-2">ПОЗЫВНОЙ</th>
                  <th className="py-1.5 pr-2">КЛАСС</th>
                  <th className="py-1.5 pr-2 text-right">УБИЙСТВА</th>
                  <th className="py-1.5 text-right">ОЧКИ</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry, idx) => {
                  const clsName = OPERATOR_CLASSES[entry.classId]?.name ?? entry.classId;
                  return (
                    <tr
                      key={entry.id}
                      className="border-b border-[#d6c9aa]/10 text-xs text-[#ebe4d4] last:border-b-0"
                    >
                      <td className="hud-num py-2 pr-2 font-extrabold text-[#d99b38]">{idx + 1}</td>
                      <td className="py-2 pr-2 font-bold text-[#f0ebe0]">{entry.playerName}</td>
                      <td className="py-2 pr-2 text-[11px] text-[#d6c9aa]/80">{clsName}</td>
                      <td className="hud-num py-2 pr-2 text-right text-[#d6c9aa]">{entry.kills}</td>
                      <td className="hud-num py-2 text-right font-extrabold text-[#f0b93c]">{entry.score}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5 border-t border-[#d6c9aa]/15 pt-3">
          {canOpenNative && onOpenNative && (
            <button
              type="button"
              onClick={onOpenNative}
              className="cursor-pointer border border-[#d6c9aa]/35 bg-[#232a2e] px-4 py-2 text-xs font-bold tracking-[0.12em] text-[#ebe4d4] hover:border-[#d99b38]"
              style={{ borderRadius: '2px' }}
            >
              ОКНО GAMEPUSH
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer border border-[#e0a23b] bg-[#d99b38] px-5 py-2 text-xs font-extrabold tracking-[0.16em] text-[#15181a] hover:bg-[#eba940]"
            style={{ borderRadius: '2px' }}
          >
            ЗАКРЫТЬ
          </button>
        </div>
      </div>
    </div>
  );
}
