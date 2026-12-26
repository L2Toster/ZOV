import { Check, Flag, Link2, MapPin, Plus, RefreshCw, Users, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { fetchMultiplayerRooms } from '../game/multiplayerClient';
import type { MapId, MultiplayerRoomMode, MultiplayerRoomSummary, TeamId } from '../game/types';

interface MultiplayerModalProps {
  initialPlayerName: string;
  initialRoomId?: string;
  onClose: () => void;
  onJoinRoom: (opts: {
    roomId: string;
    roomName?: string;
    mode?: MultiplayerRoomMode;
    mapId?: MapId;
    preferredTeam?: TeamId;
    playerName: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function MultiplayerModal({
  initialPlayerName,
  initialRoomId = '',
  onClose,
  onJoinRoom,
}: MultiplayerModalProps) {
  const [playerName, setPlayerName] = useState(initialPlayerName || 'Оперативник');
  const [preferredTeam, setPreferredTeam] = useState<TeamId | 'auto'>('auto');
  const [newRoomMode, setNewRoomMode] = useState<MultiplayerRoomMode>('domination');
  const [rooms, setRooms] = useState<MultiplayerRoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [customRoomName, setCustomRoomName] = useState('');
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [error, setError] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadRooms = useCallback(async () => {
    setLoading(true);
    const list = await fetchMultiplayerRooms();
    setRooms(list);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  const handleJoin = async (roomId: string, roomName?: string, mode?: MultiplayerRoomMode, mapId?: MapId) => {
    const cleanName = playerName.trim();
    if (!cleanName) {
      setError('Введите позывной перед входом в матч.');
      return;
    }
    setError('');
    setJoiningId(roomId);
    const res = await onJoinRoom({
      roomId,
      roomName,
      mode,
      mapId,
      preferredTeam: preferredTeam === 'auto' ? undefined : preferredTeam,
      playerName: cleanName,
    });
    setJoiningId(null);
    if (!res.ok) {
      setError(res.error || 'Не удалось подключиться к комнате.');
      void loadRooms();
    }
  };

  const handleCreateAndJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanRoom = customRoomName.trim();
    if (!cleanRoom) {
      setError('Укажите название новой комнаты.');
      return;
    }
    const roomId = `room-${Date.now().toString(36).slice(-5)}`;
    const mapId: MapId = newRoomMode === 'domination' ? 'rubezh' : 'zarya';
    await handleJoin(roomId, cleanRoom, newRoomMode, mapId);
  };

  const handleCopyInvite = async (roomId: string) => {
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomId)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(roomId);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === roomId ? null : prev));
      }, 1800);
    } catch {
      setError(`Ссылка для приглашения: ${url}`);
    }
  };

  const hasInitialInList = initialRoomId ? rooms.some((r) => r.id === initialRoomId) : false;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(10, 14, 16, 0.8)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Мультиплеер"
    >
      <div
        className="w-full max-w-2xl border-2 border-[#44d7f5] bg-[#161b1e] p-6"
        style={{ borderRadius: '3px', boxShadow: '0 22px 64px rgba(0,0,0,0.75)' }}
      >
        <div className="flex items-center justify-between border-b border-[#d6c9aa]/20 pb-3">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-[#44d7f5]" />
            <div>
              <div className="hud-label text-[10px] font-bold tracking-[0.22em] text-[#44d7f5]">
                СЕКТОР «ЗАРЯ» · ОНЛАЙН-АРЕНА
              </div>
              <h2 className="text-xl font-extrabold tracking-[0.08em] text-[#f0ebe0]">
                МУЛЬТИПЛЕЕР
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Закрыть мультиплеер"
            onClick={onClose}
            className="flex h-8 w-8 cursor-pointer items-center justify-center border border-[#d6c9aa]/30 bg-[#1f262a] text-[#ebe4d4] hover:border-[#44d7f5] hover:text-[#44d7f5]"
            style={{ borderRadius: '2px' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Callsign & Preferred Team */}
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
          <label className="flex flex-col gap-1">
            <span className="hud-label text-[10px] font-bold tracking-[0.16em] text-[#d6c9aa]/80">
              ПОЗЫВНОЙ ОПЕРАТИВНИКА
            </span>
            <input
              type="text"
              maxLength={24}
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="Оперативник"
              className="border border-[#d6c9aa]/30 bg-[#111518] px-3 py-2 text-sm font-bold text-[#f0ebe0] outline-none focus:border-[#44d7f5]"
              style={{ borderRadius: '2px' }}
            />
          </label>
          <div className="flex flex-col gap-1">
            <span className="hud-label text-[10px] font-bold tracking-[0.16em] text-[#d6c9aa]/80">
              КОМАНДА (CTF)
            </span>
            <div className="flex h-[38px] items-center gap-1">
              {(
                [
                  { id: 'auto', label: 'АВТО', activeClass: 'border-[#44d7f5] bg-[#16313a] text-[#44d7f5]' },
                  { id: 'alpha', label: 'АЛЬФА', activeClass: 'border-[#3b82f6] bg-[#172842] text-[#60a5fa]' },
                  { id: 'bravo', label: 'БРАВО', activeClass: 'border-[#ef4444] bg-[#3a1618] text-[#f87171]' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPreferredTeam(opt.id)}
                  className={`h-full cursor-pointer border px-2.5 text-[10px] font-extrabold tracking-[0.1em] ${
                    preferredTeam === opt.id
                      ? opt.activeClass
                      : 'border-[#d6c9aa]/25 bg-[#111518] text-[#d6c9aa]/70 hover:border-[#d6c9aa]/55'
                  }`}
                  style={{ borderRadius: '2px' }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div
            className="mt-3 border border-[#e04836]/75 bg-[#2a1414] px-3 py-2 text-xs font-bold text-[#ffb4ab]"
            style={{ borderRadius: '2px' }}
          >
            {error}
          </div>
        )}

        {/* Direct invite banner if URL had ?room= not yet created */}
        {initialRoomId && !hasInitialInList && !loading && (
          <div
            className="mt-3 flex items-center justify-between gap-3 border border-[#44d7f5]/60 bg-[#13252c] px-3 py-2.5"
            style={{ borderRadius: '2px' }}
          >
            <div>
              <div className="hud-label text-[10px] font-bold tracking-[0.14em] text-[#44d7f5]">
                ПРИГЛАШЕНИЕ В КОМНАТУ
              </div>
              <div className="text-xs font-extrabold text-[#f0ebe0]">{initialRoomId}</div>
            </div>
            <button
              type="button"
              disabled={joiningId !== null}
              onClick={() => void handleJoin(initialRoomId, initialRoomId)}
              className="cursor-pointer border border-[#44d7f5] bg-[#44d7f5] px-4 py-1.5 text-xs font-extrabold tracking-[0.14em] text-[#0e1518] hover:bg-[#6ae2fa] disabled:opacity-50"
              style={{ borderRadius: '2px' }}
            >
              {joiningId === initialRoomId ? 'ВХОД...' : 'ВОЙТИ ПО ССЫЛКЕ'}
            </button>
          </div>
        )}

        {/* Active rooms list */}
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="hud-label text-[10px] font-extrabold tracking-[0.18em] text-[#d99b38]">
              АКТИВНЫЕ СЕРВЕРЫ И КОМНАТЫ
            </span>
            <button
              type="button"
              onClick={() => void loadRooms()}
              className="flex cursor-pointer items-center gap-1.5 border border-[#d6c9aa]/25 bg-[#1e2428] px-2.5 py-1 text-[10px] font-bold tracking-[0.12em] text-[#ebe4d4] hover:border-[#44d7f5] hover:text-[#44d7f5]"
              style={{ borderRadius: '2px' }}
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              ОБНОВИТЬ
            </button>
          </div>

          <div className="flex max-h-[230px] flex-col gap-2 overflow-y-auto pr-0.5">
            {loading && rooms.length === 0 ? (
              <div className="border border-[#d6c9aa]/15 bg-[#121619] py-8 text-center text-xs font-bold tracking-[0.14em] text-[#d6c9aa]/70">
                ЗАГРУЗКА СПИСКА СЕРВЕРОВ...
              </div>
            ) : rooms.length === 0 ? (
              <div className="border border-[#d6c9aa]/15 bg-[#121619] py-8 text-center text-xs text-[#d6c9aa]/75">
                Активных комнат пока нет. Создайте новую комнату ниже.
              </div>
            ) : (
              rooms.map((room) => {
                const isFull = room.playerCount >= room.maxPlayers;
                const isJoining = joiningId === room.id;
                const highlighted = initialRoomId === room.id;
                return (
                  <div
                    key={room.id}
                    className={`flex items-center justify-between gap-3 border px-3.5 py-2.5 ${
                      highlighted
                        ? 'border-[#44d7f5] bg-[#16272e]'
                        : 'border-[#d6c9aa]/22 bg-[#121619]'
                    }`}
                    style={{ borderRadius: '2px' }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-block h-2 w-2 rounded-full ${
                            room.playerCount > 0 ? 'bg-[#58c97a]' : 'bg-[#d6c9aa]/35'
                          }`}
                        />
                        <span className="truncate text-sm font-extrabold text-[#f0ebe0]">
                          {room.name}
                        </span>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap border px-1.5 py-0.5 text-[9px] font-bold tracking-[0.1em] ${
                            room.mode === 'domination'
                              ? 'border-[#e0a23b]/65 bg-[#2d2211] text-[#f5c05a]'
                              : room.mode === 'ctf'
                              ? 'border-[#3b82f6]/55 bg-[#16253b] text-[#7cb2ff]'
                              : 'border-[#d99b38]/45 bg-[#262015] text-[#f0b93c]'
                          }`}
                        >
                          {room.mode === 'domination' && <MapPin className="h-2.5 w-2.5" />}
                          {room.mode === 'ctf' && <Flag className="h-2.5 w-2.5" />}
                          {room.mode === 'domination'
                            ? 'ЗАХВАТ ТОЧЕК'
                            : room.mode === 'ctf'
                            ? 'ЗАХВАТ ФЛАГА'
                            : 'КАЖДЫЙ ЗА СЕБЯ'}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-3 text-[11px] font-semibold text-[#d6c9aa]/75">
                        <span>
                          Игроки:{' '}
                          <span className="hud-num font-extrabold text-[#f0ebe0]">
                            {room.playerCount}/{room.maxPlayers}
                          </span>
                        </span>
                        {room.areaLabel && (
                          <span className="text-[#e0a23b]/90">{room.areaLabel}</span>
                        )}
                        {(room.mode === 'ctf' || room.mode === 'domination') && room.scores && (
                          <span className="hud-num text-[11px] font-extrabold">
                            <span className="text-[#60a5fa]">{room.scores.alpha}</span>
                            <span className="mx-1 text-[#d6c9aa]/55">:</span>
                            <span className="text-[#f87171]">{room.scores.bravo}</span>
                          </span>
                        )}
                        <span className="text-[#d6c9aa]/45">ID: {room.id}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        title="Скопировать ссылку-приглашение"
                        aria-label={`Скопировать ссылку для ${room.name}`}
                        onClick={() => void handleCopyInvite(room.id)}
                        className="flex h-8 cursor-pointer items-center gap-1 border border-[#d6c9aa]/30 bg-[#1e2428] px-2.5 text-[10px] font-bold text-[#ebe4d4] hover:border-[#44d7f5] hover:text-[#44d7f5]"
                        style={{ borderRadius: '2px' }}
                      >
                        {copiedId === room.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#58c97a]" />
                            <span className="text-[#58c97a]">СКОПИРОВАНО</span>
                          </>
                        ) : (
                          <Link2 className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isFull || joiningId !== null}
                        onClick={() => void handleJoin(room.id, room.name, room.mode, room.mapId)}
                        className="h-8 cursor-pointer border border-[#44d7f5] bg-[#44d7f5] px-4 text-xs font-extrabold tracking-[0.14em] text-[#0e1518] transition-colors hover:bg-[#6ee4fc] disabled:cursor-not-allowed disabled:opacity-45"
                        style={{ borderRadius: '2px' }}
                      >
                        {isJoining ? 'ВХОД...' : isFull ? 'ПОЛОН' : 'ВОЙТИ'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Create custom room form */}
        <form onSubmit={(e) => void handleCreateAndJoin(e)} className="mt-4 border-t border-[#d6c9aa]/18 pt-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="hud-label text-[10px] font-extrabold tracking-[0.18em] text-[#d99b38]">
              СОЗДАТЬ СВОЮ КОМНАТУ
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setNewRoomMode('domination')}
                className={`cursor-pointer border px-2 py-0.5 text-[9.5px] font-extrabold tracking-[0.08em] ${
                  newRoomMode === 'domination'
                    ? 'border-[#e0a23b] bg-[#2d2211] text-[#f5c05a]'
                    : 'border-[#d6c9aa]/25 bg-[#111518] text-[#d6c9aa]/65'
                }`}
                style={{ borderRadius: '2px' }}
              >
                ЗАХВАТ ТОЧЕК (РУБЕЖ)
              </button>
              <button
                type="button"
                onClick={() => setNewRoomMode('ctf')}
                className={`cursor-pointer border px-2 py-0.5 text-[9.5px] font-extrabold tracking-[0.08em] ${
                  newRoomMode === 'ctf'
                    ? 'border-[#3b82f6] bg-[#172842] text-[#7cb2ff]'
                    : 'border-[#d6c9aa]/25 bg-[#111518] text-[#d6c9aa]/65'
                }`}
                style={{ borderRadius: '2px' }}
              >
                ФЛАГ (ЗАРЯ)
              </button>
              <button
                type="button"
                onClick={() => setNewRoomMode('ffa')}
                className={`cursor-pointer border px-2 py-0.5 text-[9.5px] font-extrabold tracking-[0.08em] ${
                  newRoomMode === 'ffa'
                    ? 'border-[#d99b38] bg-[#2a2113] text-[#f0b93c]'
                    : 'border-[#d6c9aa]/25 bg-[#111518] text-[#d6c9aa]/65'
                }`}
                style={{ borderRadius: '2px' }}
              >
                FFA
              </button>
            </div>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={32}
              value={customRoomName}
              onChange={(e) => setCustomRoomName(e.target.value)}
              placeholder="Название комнаты (напр. Бой на РЛС)"
              className="flex-1 border border-[#d6c9aa]/30 bg-[#111518] px-3 py-2 text-xs font-bold text-[#f0ebe0] outline-none focus:border-[#d99b38]"
              style={{ borderRadius: '2px' }}
            />
            <button
              type="submit"
              disabled={joiningId !== null}
              className="flex cursor-pointer items-center gap-1.5 border border-[#e0a23b] bg-[#d99b38] px-4 py-2 text-xs font-extrabold tracking-[0.14em] text-[#15181a] hover:bg-[#eba940] disabled:opacity-50"
              style={{ borderRadius: '2px' }}
            >
              <Plus className="h-3.5 w-3.5" />
              СОЗДАТЬ И ВОЙТИ
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
