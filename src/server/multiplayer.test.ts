import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MultiplayerRoomManager,
  RESPAWN_DELAY_MS,
  sanitizeCallsign,
  sanitizeRoomId,
} from './multiplayer.ts';

test('room and callsign sanitizers prevent unsafe input and preserve defaults', () => {
  assert.equal(sanitizeRoomId('  Bravo_99!@#  '), 'bravo_99');
  assert.equal(sanitizeRoomId('x'), 'arena-1');
  assert.equal(sanitizeCallsign('  <script>Волк</script>  '), 'scriptВолк/script');
  assert.equal(sanitizeCallsign('   '), 'Оперативник');
});

test('players join isolated rooms and spawn separated from living opponents', () => {
  const mgr = new MultiplayerRoomManager();
  const baseRooms = mgr.listRooms();
  assert.ok(baseRooms.some((r) => r.id === 'arena-1' && r.isDefault));

  const j1 = mgr.joinRoom({ roomId: 'arena-1', playerId: 'p1', playerName: 'Сокол', classId: 'assault' });
  const j2 = mgr.joinRoom({ roomId: 'arena-1', playerId: 'p2', playerName: 'Волк', classId: 'scout' });
  const j3 = mgr.joinRoom({ roomId: 'custom-ops', roomName: 'Отряд-Б', playerId: 'p3', playerName: 'Тигр' });

  assert.equal(j1.ok, true);
  assert.equal(j2.ok, true);
  assert.equal(j3.ok, true);

  if (j1.ok && j2.ok) {
    const dist = Math.hypot(j1.player.x - j2.player.x, j1.player.z - j2.player.z);
    assert.ok(dist > 20, `expected separated spawns, got ${dist}`);
  }

  const snap1 = mgr.getRoomSnapshot('arena-1');
  const snap2 = mgr.getRoomSnapshot('custom-ops');
  assert.equal(snap1?.players.length, 2);
  assert.equal(snap2?.players.length, 1);

  mgr.leaveRoom('custom-ops', 'p3');
  // Empty custom rooms auto-clean, while default rooms stay listed
  assert.equal(mgr.getRoomSnapshot('custom-ops'), null);
  assert.ok(mgr.getRoomSnapshot('arena-1'));
});

test('authoritative state clamping bounds coordinates and ignores dead players', () => {
  const mgr = new MultiplayerRoomManager();
  mgr.joinRoom({ roomId: 'arena-1', playerId: 'p1', playerName: 'Альфа' });

  const clamped = mgr.updatePlayerState('arena-1', 'p1', {
    x: 999,
    y: 45,
    z: -999,
    yaw: 1.5,
    pitch: 4.0,
    sprinting: true,
    superSprinting: true,
  });

  assert.ok(clamped);
  assert.ok(Math.hypot(clamped.x, clamped.z) <= 86.01);
  assert.ok(clamped.y <= 14);
  assert.ok(clamped.pitch <= 1.5);
  assert.equal(clamped.superSprinting, true);
});

test('authoritative shots enforce fire-rate, damage, kills, scoreboard, and 2.5s respawn', () => {
  const mgr = new MultiplayerRoomManager();
  mgr.joinRoom({ roomId: 'arena-1', playerId: 'p1', playerName: 'Снайпер-1', classId: 'sniper' });
  mgr.joinRoom({ roomId: 'arena-1', playerId: 'p2', playerName: 'Боец-2', classId: 'scout' });

  // Place both within 25m for clean headshot test
  mgr.updatePlayerState('arena-1', 'p1', { x: 0, y: 0, z: 10, yaw: 0, pitch: 0 });
  mgr.updatePlayerState('arena-1', 'p2', { x: 0, y: 0, z: -15, yaw: Math.PI, pitch: 0 });

  // Too-fast immediate duplicate shot blocked by fire-rate guard
  const t0 = 10_000;
  const s1 = mgr.processShot(
    'arena-1',
    'p1',
    { weaponId: 'sniper', hits: [{ targetPlayerId: 'p2', isHead: true }] },
    t0
  );
  assert.equal(s1.accepted, true);
  assert.equal(s1.events.length, 1);
  assert.equal(s1.events[0].killed, true);
  assert.equal(s1.events[0].killerScore, 175);
  assert.equal(s1.events[0].killerKills, 1);
  assert.equal(s1.events[0].victimDeaths, 1);

  const spamShot = mgr.processShot(
    'arena-1',
    'p1',
    { weaponId: 'sniper', hits: [{ targetPlayerId: 'p2', isHead: false }] },
    t0 + 100
  );
  assert.equal(spamShot.accepted, false);
  assert.equal(spamShot.reason, 'rate_limited');

  // Dead player ignores movement until respawn timer expires
  assert.equal(mgr.updatePlayerState('arena-1', 'p2', { x: 5, y: 0, z: 5 }), null);
  assert.equal(mgr.tickRespawns(t0 + RESPAWN_DELAY_MS - 100).length, 0);

  const respawned = mgr.tickRespawns(t0 + RESPAWN_DELAY_MS + 10);
  assert.equal(respawned.length, 1);
  assert.equal(respawned[0].player.id, 'p2');
  assert.equal(respawned[0].player.alive, true);
  assert.equal(respawned[0].player.hp, respawned[0].player.maxHp);
});
