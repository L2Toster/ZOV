import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGamePushHeaders,
  buildPublicGamePushConfig,
  GamePushServerStore,
  mergeLeaderboardEntries,
  sanitizeScoreSubmission,
  signGamePushWebhookPayload,
  verifyGamePushWebhookSignature,
} from './gamepush.ts';

test('GamePush webhook signature verification succeeds on valid GivePlayerReward payload', () => {
  const secret = 'test_webhook_secret_key_123';
  const payload = {
    event: 'GivePlayerReward',
    player: { id: 1820283, projectId: 42 },
    result: { rewardId: 685, countAccepted: 1 },
  };
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
  const sig = signGamePushWebhookPayload(b64, secret);

  const res = verifyGamePushWebhookSignature(`${b64}.${sig}`, secret);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.payload.event, 'GivePlayerReward');
    assert.equal(res.payload.player?.id, 1820283);
  }
});

test('GamePush webhook rejects tampered payload, invalid signature, and missing secret', () => {
  const secret = 'test_webhook_secret_key_123';
  const payload = { event: 'PlayerPurchase', player: { id: 99 } };
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
  const sig = signGamePushWebhookPayload(b64, secret);

  const tamperedB64 = Buffer.from(JSON.stringify({ event: 'PlayerPurchase', player: { id: 1 } }), 'utf8').toString('base64');
  const tamperedRes = verifyGamePushWebhookSignature(`${tamperedB64}.${sig}`, secret);
  assert.equal(tamperedRes.ok, false);
  if (!tamperedRes.ok) assert.equal(tamperedRes.status, 403);

  const malformed = verifyGamePushWebhookSignature('invalid-no-dot', secret);
  assert.equal(malformed.ok, false);
  if (!malformed.ok) assert.equal(malformed.status, 400);

  const unconfigured = verifyGamePushWebhookSignature(`${b64}.${sig}`, '');
  assert.equal(unconfigured.ok, false);
  if (!unconfigured.ok) assert.equal(unconfigured.status, 503);
});

test('score sanitizer clamps headshots and strips unsafe characters', () => {
  const clean = sanitizeScoreSubmission({
    playerName: '  <script>Сокол-1</script>  ',
    score: 2450.8,
    wave: 3,
    kills: 18,
    headshots: 99,
    classId: 'sniper',
    victory: true,
    gpPlayerId: 5001,
  });

  assert.ok(clean);
  assert.equal(clean.playerName, 'scriptСокол-1/script');
  assert.equal(clean.score, 2451);
  assert.equal(clean.wave, 3);
  assert.equal(clean.kills, 18);
  assert.equal(clean.headshots, 18);
  assert.equal(clean.classId, 'sniper');
  assert.equal(clean.victory, true);
  assert.equal(clean.gpPlayerId, 5001);

  assert.equal(sanitizeScoreSubmission({ score: -10 }), null);
  assert.equal(sanitizeScoreSubmission({ score: 'not-a-number' }), null);
});

test('public config never leaks API or webhook secrets', () => {
  const pub = buildPublicGamePushConfig({
    GAMEPUSH_PROJECT_ID: '12345',
    GAMEPUSH_PUBLIC_TOKEN: 'pub_tok_abc',
    GAMEPUSH_API_SECRET: 'super_secret_key',
    GAMEPUSH_WEBHOOK_SECRET: 'hook_secret_key',
  });

  assert.equal(pub.sdkConfigured, true);
  assert.equal(pub.serverApiConfigured, true);
  assert.equal(pub.webhookConfigured, true);
  assert.equal(pub.projectId, '12345');
  assert.equal(pub.publicToken, 'pub_tok_abc');
  assert.equal(JSON.stringify(pub).includes('super_secret_key'), false);
  assert.equal(JSON.stringify(pub).includes('hook_secret_key'), false);

  const headers = buildGamePushHeaders('12345', 'super_secret_key');
  assert.equal(headers['X-Project-ID'], '12345');
  assert.equal(headers['X-API-Secret'], 'super_secret_key');
});

test('leaderboard keeps highest score per player and sorts descending', () => {
  const store = new GamePushServerStore(null);
  store.recordScore({
    playerName: 'Волк',
    score: 1400,
    wave: 2,
    kills: 10,
    headshots: 3,
    classId: 'assault',
    victory: false,
    gpPlayerId: 101,
  });
  store.recordScore({
    playerName: 'Волк',
    score: 900,
    wave: 1,
    kills: 6,
    headshots: 2,
    classId: 'assault',
    victory: false,
    gpPlayerId: 101,
  });
  store.recordScore({
    playerName: 'Ястреб',
    score: 2600,
    wave: 3,
    kills: 21,
    headshots: 9,
    classId: 'sniper',
    victory: true,
    gpPlayerId: 102,
  });

  const board = store.getLeaderboard();
  assert.equal(board.length, 2);
  assert.equal(board[0].playerName, 'Ястреб');
  assert.equal(board[0].score, 2600);
  assert.equal(board[1].score, 1400);

  const merged = mergeLeaderboardEntries(board, {
    id: 'gp-101',
    playerName: 'Волк',
    score: 3100,
    wave: 3,
    kills: 24,
    headshots: 11,
    classId: 'assault',
    victory: true,
    gpPlayerId: 101,
    updatedAt: new Date().toISOString(),
    source: 'gamepush',
  });
  assert.equal(merged[0].playerName, 'Волк');
  assert.equal(merged[0].score, 3100);
});
