import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_GAMEPUSH_API_URL = 'https://api.gamepush.com/gs/api/graphql';

export interface PublicGamePushConfig {
  sdkConfigured: boolean;
  serverApiConfigured: boolean;
  webhookConfigured: boolean;
  projectId: string | null;
  publicToken: string | null;
}

export interface GamePushWebhookPayload {
  event: string;
  player?: {
    id?: number;
    projectId?: number;
    name?: string;
  };
  result?: Record<string, unknown>;
  time?: string;
  [key: string]: unknown;
}

export type WebhookVerifyResult =
  | { ok: true; payload: GamePushWebhookPayload; rawJson: string }
  | { ok: false; status: 400 | 403 | 503; reason: string };

export interface ScoreSubmissionInput {
  playerName?: unknown;
  score?: unknown;
  wave?: unknown;
  kills?: unknown;
  headshots?: unknown;
  classId?: unknown;
  victory?: unknown;
  gpPlayerId?: unknown;
}

export interface LeaderboardEntry {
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

export interface WebhookEventRecord {
  id: string;
  event: string;
  playerId: number | null;
  rewardId: number | null;
  receivedAt: string;
}

const VALID_CLASSES = new Set(['assault', 'sniper', 'engineer', 'scout']);
const MAX_LEADERBOARD_ENTRIES = 50;
const MAX_WEBHOOK_EVENTS = 30;

export function buildPublicGamePushConfig(env: Record<string, string | undefined>): PublicGamePushConfig {
  const projectId = env.GAMEPUSH_PROJECT_ID?.trim() || null;
  const publicToken = env.GAMEPUSH_PUBLIC_TOKEN?.trim() || null;
  const apiSecret = env.GAMEPUSH_API_SECRET?.trim() || null;
  const webhookSecret = env.GAMEPUSH_WEBHOOK_SECRET?.trim() || null;

  return {
    sdkConfigured: Boolean(projectId && publicToken),
    serverApiConfigured: Boolean(projectId && apiSecret),
    webhookConfigured: Boolean(webhookSecret),
    projectId,
    publicToken,
  };
}

export function buildGamePushHeaders(projectId: string, apiSecret: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'X-API-Secret': apiSecret,
    'X-Project-ID': projectId,
  };
}

export function signGamePushWebhookPayload(base64Payload: string, secretKey: string): string {
  return crypto.createHash('sha256').update(`${base64Payload}_${secretKey}`).digest('hex');
}

export function verifyGamePushWebhookSignature(
  rawBody: string,
  secretKey: string | undefined | null
): WebhookVerifyResult {
  const secret = secretKey?.trim() || '';
  if (!secret) {
    return { ok: false, status: 503, reason: 'Webhook secret is not configured' };
  }

  const trimmed = rawBody.trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1 || trimmed.indexOf('.', dotIdx + 1) !== -1) {
    return { ok: false, status: 400, reason: 'Invalid GamePush webhook format' };
  }

  const base64Payload = trimmed.slice(0, dotIdx);
  const signature = trimmed.slice(dotIdx + 1).toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(signature)) {
    return { ok: false, status: 403, reason: 'Invalid webhook signature format' };
  }

  const expectedHex = signGamePushWebhookPayload(base64Payload, secret);
  const sigBuf = Buffer.from(signature, 'hex');
  const expBuf = Buffer.from(expectedHex, 'hex');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, status: 403, reason: 'Invalid webhook signature' };
  }

  try {
    const rawJson = Buffer.from(base64Payload, 'base64').toString('utf8');
    const parsed = JSON.parse(rawJson) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, reason: 'Webhook payload must be a JSON object' };
    }
    const obj = parsed as GamePushWebhookPayload;
    if (typeof obj.event !== 'string' || obj.event.trim().length === 0) {
      return { ok: false, status: 400, reason: 'Missing webhook event type' };
    }
    return { ok: true, payload: obj, rawJson };
  } catch {
    return { ok: false, status: 400, reason: 'Malformed base64 JSON payload' };
  }
}

export function sanitizePlayerName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Оперативник';
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f<>`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return cleaned.length > 0 ? cleaned : 'Оперативник';
}

export function sanitizeScoreSubmission(input: ScoreSubmissionInput): Omit<LeaderboardEntry, 'id' | 'updatedAt' | 'source'> | null {
  if (!input || typeof input !== 'object') return null;

  const rawScore = Number(input.score);
  if (!Number.isFinite(rawScore) || rawScore < 0) return null;

  const score = Math.min(2_000_000, Math.round(rawScore));
  const rawWave = Number(input.wave ?? 1);
  const wave = Number.isFinite(rawWave) ? Math.min(3, Math.max(1, Math.round(rawWave))) : 1;

  const rawKills = Number(input.kills ?? 0);
  const kills = Number.isFinite(rawKills) ? Math.min(2000, Math.max(0, Math.round(rawKills))) : 0;

  const rawHeadshots = Number(input.headshots ?? 0);
  const headshots = Number.isFinite(rawHeadshots)
    ? Math.min(kills, Math.max(0, Math.round(rawHeadshots)))
    : 0;

  const classIdStr = typeof input.classId === 'string' && VALID_CLASSES.has(input.classId)
    ? (input.classId as LeaderboardEntry['classId'])
    : 'assault';

  const rawGpId = input.gpPlayerId === null || input.gpPlayerId === undefined ? null : Number(input.gpPlayerId);
  const gpPlayerId = rawGpId !== null && Number.isInteger(rawGpId) && rawGpId > 0 ? rawGpId : null;

  return {
    playerName: sanitizePlayerName(input.playerName),
    score,
    wave,
    kills,
    headshots,
    classId: classIdStr,
    victory: Boolean(input.victory),
    gpPlayerId,
  };
}

export function mergeLeaderboardEntries(
  existing: LeaderboardEntry[],
  incoming: LeaderboardEntry,
  limit = MAX_LEADERBOARD_ENTRIES
): LeaderboardEntry[] {
  const map = new Map<string, LeaderboardEntry>();
  for (const item of existing) {
    map.set(item.id, item);
  }

  const prev = map.get(incoming.id);
  if (!prev || incoming.score >= prev.score) {
    map.set(incoming.id, incoming);
  }

  return [...map.values()]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.kills !== a.kills) return b.kills - a.kills;
      return b.headshots - a.headshots;
    })
    .slice(0, limit);
}

export async function callGamePushGraphQL<TData = Record<string, unknown>>(params: {
  apiUrl?: string;
  projectId: string;
  apiSecret: string;
  query: string;
  variables?: Record<string, unknown>;
  timeoutMs?: number;
}): Promise<TData> {
  const endpoint = params.apiUrl?.trim() || DEFAULT_GAMEPUSH_API_URL;
  const parsed = new URL(endpoint);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Invalid GamePush API protocol');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 6000);
  try {
    const res = await fetch(parsed.toString(), {
      method: 'POST',
      headers: buildGamePushHeaders(params.projectId, params.apiSecret),
      body: JSON.stringify({
        query: params.query,
        variables: params.variables ?? {},
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`GamePush API HTTP ${res.status}`);
    }

    const json = (await res.json()) as { data?: TData; errors?: Array<{ message?: string }> };
    if (json.errors && json.errors.length > 0) {
      throw new Error(json.errors[0]?.message || 'GamePush GraphQL error');
    }
    return (json.data ?? {}) as TData;
  } finally {
    clearTimeout(timer);
  }
}

export class GamePushServerStore {
  private leaderboard: LeaderboardEntry[] = [];
  private webhookEvents: WebhookEventRecord[] = [];
  private playerSaves = new Map<string, Record<string, unknown>>();
  private storageFile: string | null;

  constructor(storageFile?: string | null) {
    this.storageFile = storageFile ?? null;
    this.loadFromDisk();
  }

  private loadFromDisk() {
    if (!this.storageFile) return;
    try {
      if (!fs.existsSync(this.storageFile)) return;
      const raw = fs.readFileSync(this.storageFile, 'utf8');
      const data = JSON.parse(raw) as {
        leaderboard?: LeaderboardEntry[];
        playerSaves?: Record<string, Record<string, unknown>>;
      };
      if (Array.isArray(data.leaderboard)) {
        this.leaderboard = data.leaderboard.slice(0, MAX_LEADERBOARD_ENTRIES);
      }
      if (data.playerSaves && typeof data.playerSaves === 'object') {
        for (const [k, v] of Object.entries(data.playerSaves)) {
          if (v && typeof v === 'object') this.playerSaves.set(k, v);
        }
      }
    } catch {
      // Ignore corrupt cache file and start clean
    }
  }

  private saveToDisk() {
    if (!this.storageFile) return;
    try {
      const dir = path.dirname(this.storageFile);
      fs.mkdirSync(dir, { recursive: true });
      const payload = {
        leaderboard: this.leaderboard,
        playerSaves: Object.fromEntries(this.playerSaves.entries()),
      };
      fs.writeFileSync(this.storageFile, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // Ignore read-only filesystem errors in ephemeral containers
    }
  }

  getLeaderboard(limit = 15): LeaderboardEntry[] {
    return this.leaderboard.slice(0, Math.max(1, Math.min(50, limit)));
  }

  recordScore(entry: Omit<LeaderboardEntry, 'id' | 'updatedAt' | 'source'>, source: 'gamepush' | 'server' = 'server'): LeaderboardEntry {
    const id = entry.gpPlayerId
      ? `gp-${entry.gpPlayerId}`
      : `op-${entry.playerName.toLowerCase()}-${entry.classId}`;

    const fullEntry: LeaderboardEntry = {
      ...entry,
      id,
      updatedAt: new Date().toISOString(),
      source,
    };

    this.leaderboard = mergeLeaderboardEntries(this.leaderboard, fullEntry);
    this.saveToDisk();
    return fullEntry;
  }

  syncPlayerSave(playerKey: string, state: Record<string, unknown>): Record<string, unknown> {
    const safeKey = playerKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'local';
    const next = {
      ...(this.playerSaves.get(safeKey) ?? {}),
      ...state,
      updatedAt: new Date().toISOString(),
    };
    this.playerSaves.set(safeKey, next);
    this.saveToDisk();
    return next;
  }

  getPlayerSave(playerKey: string): Record<string, unknown> | null {
    const safeKey = playerKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'local';
    return this.playerSaves.get(safeKey) ?? null;
  }

  recordWebhookEvent(payload: GamePushWebhookPayload): WebhookEventRecord {
    const rewardIdRaw = payload.result && typeof payload.result.rewardId === 'number'
      ? payload.result.rewardId
      : null;
    const rec: WebhookEventRecord = {
      id: crypto.randomUUID(),
      event: payload.event,
      playerId: typeof payload.player?.id === 'number' ? payload.player.id : null,
      rewardId: rewardIdRaw,
      receivedAt: new Date().toISOString(),
    };
    this.webhookEvents.unshift(rec);
    if (this.webhookEvents.length > MAX_WEBHOOK_EVENTS) {
      this.webhookEvents.length = MAX_WEBHOOK_EVENTS;
    }
    return rec;
  }

  getRecentWebhookEvents(): WebhookEventRecord[] {
    return [...this.webhookEvents];
  }
}
