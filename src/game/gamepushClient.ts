export interface GamePushStatus {
  sdkConfigured: boolean;
  serverApiConfigured: boolean;
  webhookConfigured: boolean;
  projectId: string | null;
  publicToken: string | null;
  onlinePlayers: number | null;
  leaderboardCount: number;
}

export interface RemoteLeaderboardEntry {
  id: string;
  playerName: string;
  score: number;
  wave: number;
  kills: number;
  headshots: number;
  classId: 'assault' | 'sniper' | 'engineer' | 'scout';
  victory: boolean;
  gpPlayerId: number | null;
  updatedAt: string;
  source: 'gamepush' | 'server';
}

interface GamePushSdkInstance {
  player?: {
    id?: number;
    name?: string;
    score?: number;
    get?: (key: string) => unknown;
    set?: (key: string, value: unknown) => void;
    sync?: () => Promise<void>;
    ready?: Promise<void>;
  };
  leaderboard?: {
    open?: (opts?: Record<string, unknown>) => void;
  };
  gameStart?: () => void;
  gameplayStart?: () => void;
  gameplayStop?: () => void;
}

declare global {
  interface Window {
    onGPInit?: (gp: GamePushSdkInstance) => void;
    onGPError?: () => void;
    __gpInstance?: GamePushSdkInstance | null;
  }
}

const PLAYER_NAME_KEY = 'sector_zarya_player_name';
let initPromise: Promise<GamePushStatus | null> | null = null;

export function getSavedPlayerName(): string {
  try {
    return window.localStorage.getItem(PLAYER_NAME_KEY)?.trim() || 'Оперативник';
  } catch {
    return 'Оперативник';
  }
}

export function savePlayerName(name: string): string {
  const clean = name.replace(/[\u0000-\u001f\u007f<>`]/g, '').trim().slice(0, 24) || 'Оперативник';
  try {
    window.localStorage.setItem(PLAYER_NAME_KEY, clean);
  } catch {
    // ignore storage failures
  }
  return clean;
}

function loadGamePushBrowserSdk(projectId: string, publicToken: string): Promise<GamePushSdkInstance | null> {
  if (window.__gpInstance) return Promise.resolve(window.__gpInstance);

  return new Promise((resolve) => {
    const existing = document.querySelector('script[data-gp-sdk="true"]');
    if (existing) {
      resolve(window.__gpInstance ?? null);
      return;
    }

    const urls = [
      'https://gs.eponesh.com/sdk/gamepush.js',
      'https://gamepush.com/gamepush.js',
    ];

    const prevInit = window.onGPInit;
    window.onGPInit = (gp) => {
      window.__gpInstance = gp;
      try {
        gp.gameStart?.();
      } catch {
        // ignore SDK callback errors
      }
      prevInit?.(gp);
      resolve(gp);
    };

    const tryNext = () => {
      const base = urls.shift();
      if (!base) {
        resolve(null);
        return;
      }
      const script = document.createElement('script');
      script.async = true;
      script.dataset.gpSdk = 'true';
      script.src = `${base}?projectId=${encodeURIComponent(projectId)}&publicToken=${encodeURIComponent(publicToken)}`;
      script.onerror = () => {
        script.remove();
        tryNext();
      };
      document.head.appendChild(script);
    };

    tryNext();
  });
}

export async function initGamePushBridge(): Promise<GamePushStatus | null> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const res = await fetch('/api/gamepush/status');
      if (!res.ok) return null;
      const status = (await res.json()) as GamePushStatus;
      if (status.sdkConfigured && status.projectId && status.publicToken) {
        void loadGamePushBrowserSdk(status.projectId, status.publicToken);
      }
      return status;
    } catch {
      return null;
    }
  })();
  return initPromise;
}

export async function fetchGamePushStatus(): Promise<GamePushStatus | null> {
  try {
    const res = await fetch('/api/gamepush/status');
    if (!res.ok) return null;
    return (await res.json()) as GamePushStatus;
  } catch {
    return null;
  }
}

export async function fetchLeaderboard(): Promise<{ remoteSynced: boolean; entries: RemoteLeaderboardEntry[] }> {
  try {
    const res = await fetch('/api/gamepush/leaderboard');
    if (!res.ok) return { remoteSynced: false, entries: [] };
    const json = (await res.json()) as { remoteSynced?: boolean; entries?: RemoteLeaderboardEntry[] };
    return {
      remoteSynced: Boolean(json.remoteSynced),
      entries: Array.isArray(json.entries) ? json.entries : [],
    };
  } catch {
    return { remoteSynced: false, entries: [] };
  }
}

export async function submitScoreToGamePushServer(payload: {
  playerName: string;
  score: number;
  wave: number;
  kills: number;
  headshots: number;
  classId: string;
  victory: boolean;
}): Promise<{ ok: boolean; entries: RemoteLeaderboardEntry[] }> {
  const gp = window.__gpInstance;
  const gpPlayerId = typeof gp?.player?.id === 'number' && gp.player.id > 0 ? gp.player.id : null;

  if (gp?.player?.set && gp.player.sync) {
    try {
      const currentBest = Number(gp.player.get?.('score') ?? gp.player.score ?? 0);
      if (payload.score > currentBest) {
        gp.player.set('score', payload.score);
        await gp.player.sync();
      }
    } catch {
      // ignore browser SDK sync failures and fall back to server route
    }
  }

  try {
    const res = await fetch('/api/gamepush/score', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, gpPlayerId }),
    });
    if (!res.ok) return { ok: false, entries: [] };
    const data = (await res.json()) as { ok?: boolean; entries?: RemoteLeaderboardEntry[] };
    return {
      ok: Boolean(data.ok),
      entries: Array.isArray(data.entries) ? data.entries : [],
    };
  } catch {
    return { ok: false, entries: [] };
  }
}

export function openNativeGamePushLeaderboard(): boolean {
  const gp = window.__gpInstance;
  if (gp?.leaderboard?.open) {
    try {
      gp.leaderboard.open({
        orderBy: ['score'],
        order: 'DESC',
        limit: 10,
        withMe: 'first',
      });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
