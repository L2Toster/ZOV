import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FLAG_AUTO_RETURN_MS,
  FLAG_BASES,
  MultiplayerRoomManager,
  RESPAWN_DELAY_MS,
  sanitizeCallsign,
  sanitizeRoomId,
  VICTORY_RESET_MS,
} from './multiplayer.ts';

test('room and callsign sanitizers prevent unsafe input and preserve defaults', () => {
  assert.equal(sanitizeRoomId('  Bravo_99!@#  '), 'bravo_99');
  assert.equal(sanitizeRoomId('x'), 'arena-1');
  assert.equal(sanitizeCallsign('  <script>Волк</script>  '), 'scriptВолк/script');
  assert.equal(sanitizeCallsign('   '), 'Оперативник');
});

test('players join isolated rooms, split into balanced South/North CTF teams, and respect FFA mode', () => {
  const mgr = new MultiplayerRoomManager();
  const baseRooms = mgr.listRooms();
  assert.ok(baseRooms.some((r) => r.id === 'arena-1' && r.isDefault && r.mode === 'ctf'));
  assert.ok(baseRooms.some((r) => r.id === 'arena-2' && r.isDefault && r.mode === 'ffa'));

  const j1 = mgr.joinRoom({ roomId: 'arena-1', playerId: 'p1', playerName: 'Сокол', classId: 'assault' });
  const j2 = mgr.joinRoom({ roomId: 'arena-1', playerId: 'p2', playerName: 'Волк', classId: 'scout' });
  const j3 = mgr.joinRoom({ roomId: 'custom-ops', roomName: 'Отряд-Б', mode: 'ffa', playerId: 'p3', playerName: 'Тигр' });

  assert.equal(j1.ok, true);
  assert.equal(j2.ok, true);
  assert.equal(j3.ok, true);

  if (j1.ok && j2.ok) {
    assert.equal(j1.player.team, 'alpha');
    assert.equal(j2.player.team, 'bravo');
    assert.ok(j1.player.z > 0, 'Alpha spawns in South half');
    assert.ok(j2.player.z < 0, 'Bravo spawns in North half');
    const dist = Math.hypot(j1.player.x - j2.player.x, j1.player.z - j2.player.z);
    assert.ok(dist > 40, `expected opposite-half spawns, got ${dist}`);
  }

  const snap1 = mgr.getRoomSnapshot('arena-1');
  const snap2 = mgr.getRoomSnapshot('custom-ops');
  assert.equal(snap1?.players.length, 2);
  assert.equal(snap2?.players.length, 1);
  assert.equal(snap2?.mode, 'ffa');

  mgr.leaveRoom('custom-ops', 'p3');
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
  assert.ok(Math.hypot(clamped.player.x, clamped.player.z) <= 86.01);
  assert.ok(clamped.player.y <= 14);
  assert.ok(clamped.player.pitch <= 1.5);
  assert.equal(clamped.player.superSprinting, true);
});

test('authoritative shots enforce fire-rate, damage, no friendly fire in CTF, kills, and 2.5s respawn', () => {
  const mgr = new MultiplayerRoomManager();
  mgr.joinRoom({ roomId: 'arena-1', playerId: 'p1', playerName: 'Снайпер-1', classId: 'sniper', preferredTeam: 'alpha' });
  mgr.joinRoom({ roomId: 'arena-1', playerId: 'p2', playerName: 'Боец-2', classId: 'scout', preferredTeam: 'bravo' });
  mgr.joinRoom({ roomId: 'arena-1', playerId: 'p3', playerName: 'Напарник', classId: 'assault', preferredTeam: 'alpha' });

  mgr.updatePlayerState('arena-1', 'p1', { x: 0, y: 0, z: 10, yaw: 0, pitch: 0 });
  mgr.updatePlayerState('arena-1', 'p2', { x: 0, y: 0, z: -15, yaw: Math.PI, pitch: 0 });
  mgr.updatePlayerState('arena-1', 'p3', { x: 2, y: 0, z: 10, yaw: 0, pitch: 0 });

  const t0 = 10_000;
  // Friendly fire shot in CTF must deal zero damage
  const ff = mgr.processShot(
    'arena-1',
    'p1',
    { weaponId: 'sniper', hits: [{ targetPlayerId: 'p3', isHead: true }] },
    t0 - 2000
  );
  assert.equal(ff.accepted, true);
  assert.equal(ff.events.length, 0);

  // Enemy headshot kills Bravo player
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

  assert.equal(mgr.updatePlayerState('arena-1', 'p2', { x: 5, y: 0, z: 5 }), null);
  assert.equal(mgr.tickRespawns(t0 + RESPAWN_DELAY_MS - 100).length, 0);

  const respawned = mgr.tickRespawns(t0 + RESPAWN_DELAY_MS + 10);
  assert.equal(respawned.length, 1);
  assert.equal(respawned[0].player.id, 'p2');
  assert.equal(respawned[0].player.alive, true);
  assert.equal(respawned[0].player.hp, respawned[0].player.maxHp);
});

test('vehicles sync ownership, reject theft while occupied, release on exit/leave, and rate-limit explosions', () => {
  const mgr = new MultiplayerRoomManager();
  const j1 = mgr.joinRoom({ roomId: 'arena-2', playerId: 'p1', playerName: 'Волк' });
  mgr.joinRoom({ roomId: 'arena-2', playerId: 'p2', playerName: 'Сокол' });
  assert.equal(j1.ok, true);
  if (j1.ok) {
    assert.equal(j1.vehicles.length, 2);
    assert.equal(j1.mode, 'ffa');
  }

  const enter1 = mgr.enterVehicle('arena-2', 'p1', 'veh-suv');
  assert.equal(enter1.ok, true);

  const steal = mgr.enterVehicle('arena-2', 'p2', 'veh-suv');
  assert.equal(steal.ok, false);

  const moved = mgr.updateVehicleState('arena-2', 'p1', {
    vehicleId: 'veh-suv',
    x: 24,
    z: 18,
    yaw: 1.2,
    speed: 99,
    steerAngle: 0.25,
  });
  assert.ok(moved);
  assert.equal(moved.driverId, 'p1');
  assert.ok(moved.speed <= 17);

  assert.equal(
    mgr.updateVehicleState('arena-2', 'p2', { vehicleId: 'veh-suv', x: 0, z: 0, yaw: 0, speed: 5, steerAngle: 0 }),
    null
  );

  const left = mgr.leaveRoom('arena-2', 'p1');
  assert.equal(left.releasedVehicles.length, 1);
  assert.equal(left.releasedVehicles[0].driverId, null);
  assert.equal(left.releasedVehicles[0].speed, 0);

  const enter2 = mgr.enterVehicle('arena-2', 'p2', 'veh-suv');
  assert.equal(enter2.ok, true);

  const e1 = mgr.processExplosion('arena-2', 'p2', { x: 10, y: 0.5, z: 10 }, 20_000);
  assert.equal(e1.accepted, true);
  const e2 = mgr.processExplosion('arena-2', 'p2', { x: 10, y: 0.5, z: 10 }, 20_100);
  assert.equal(e2.accepted, false);
  assert.equal(e2.reason, 'rate_limited');
});

test('CTF flag pickup, drop on vehicle entry, 20s auto-return, capture scoring, and 3-capture victory reset', () => {
  const mgr = new MultiplayerRoomManager();
  mgr.joinRoom({ roomId: 'arena-1', playerId: 'p1', playerName: 'Сокол', preferredTeam: 'alpha' });
  mgr.joinRoom({ roomId: 'arena-1', playerId: 'p2', playerName: 'Волк', preferredTeam: 'bravo' });

  let now = 50_000;

  // Alpha player picks up Bravo flag at Bravo base
  const pickupRes = mgr.updatePlayerState(
    'arena-1',
    'p1',
    { x: FLAG_BASES.bravo.x, y: 0, z: FLAG_BASES.bravo.z, yaw: 0, pitch: 0 },
    now
  );
  assert.ok(pickupRes);
  assert.equal(pickupRes.ctfEvents.some((e) => e.kind === 'pickup' && e.flagTeam === 'bravo'), true);
  assert.equal(pickupRes.ctf?.flags.bravo.status, 'carried');
  assert.equal(pickupRes.ctf?.flags.bravo.carrierId, 'p1');

  // Move p1 toward midfield, then entering a vehicle drops the carried flag
  mgr.updatePlayerState('arena-1', 'p1', { x: 18, y: 0, z: 0, yaw: 0, pitch: 0 }, now + 200);
  const vehDrop = mgr.enterVehicle('arena-1', 'p1', 'veh-hatch', now + 500);
  assert.equal(vehDrop.ok, true);
  if (vehDrop.ok) {
    assert.equal(vehDrop.ctfEvents.some((e) => e.kind === 'drop' && e.flagTeam === 'bravo'), true);
    assert.equal(vehDrop.ctf?.flags.bravo.status, 'dropped');
  }
  mgr.exitVehicle('arena-1', 'p1');
  // Move p1 out of pickup radius (2.5m) of the dropped flag at (18, 0)
  mgr.updatePlayerState('arena-1', 'p1', { x: 26, y: 0, z: 0, yaw: 0, pitch: 0 }, now + 700);

  // Dropped flag auto-returns to base after FLAG_AUTO_RETURN_MS from drop time (now + 500)
  const tickEarly = mgr.tickCtf(now + 500 + FLAG_AUTO_RETURN_MS - 100);
  assert.equal(tickEarly.events.length, 0);
  const tickReturn = mgr.tickCtf(now + 500 + FLAG_AUTO_RETURN_MS + 100);
  assert.equal(tickReturn.events.some((e) => e.event.kind === 'return' && e.event.flagTeam === 'bravo'), true);

  // Score 3 captures for Alpha -> triggers victory -> auto-resets after VICTORY_RESET_MS
  now += FLAG_AUTO_RETURN_MS + 1000;
  for (let cap = 1; cap <= 3; cap++) {
    const pUp = mgr.updatePlayerState(
      'arena-1',
      'p1',
      { x: FLAG_BASES.bravo.x, y: 0, z: FLAG_BASES.bravo.z, yaw: 0, pitch: 0 },
      now
    );
    assert.equal(pUp?.ctf?.flags.bravo.carrierId, 'p1');

    const capUp = mgr.updatePlayerState(
      'arena-1',
      'p1',
      { x: FLAG_BASES.alpha.x, y: 0, z: FLAG_BASES.alpha.z, yaw: 0, pitch: 0 },
      now + 500
    );
    assert.equal(capUp?.ctf?.scores.alpha, cap);
    if (cap < 3) {
      assert.equal(capUp?.ctfEvents.some((e) => e.kind === 'capture'), true);
    } else {
      assert.equal(capUp?.ctfEvents.some((e) => e.kind === 'victory' && e.winnerTeam === 'alpha'), true);
      assert.equal(capUp?.ctf?.winnerTeam, 'alpha');
    }
    now += 1500;
  }

  const afterReset = mgr.tickCtf(now + VICTORY_RESET_MS + 500);
  assert.ok(afterReset.states.some((s) => s.roomId === 'arena-1' && s.ctf.scores.alpha === 0 && s.ctf.winnerTeam === null));
});

test('RPG shot relays clamped velocity and wall blocks authoritative explosion splash damage', () => {
  const mgr = new MultiplayerRoomManager();
  mgr.joinRoom({ roomId: 'rpg-wall', mode: 'ffa', playerId: 'p1', playerName: 'Стрелок' });
  mgr.joinRoom({ roomId: 'rpg-wall', mode: 'ffa', playerId: 'p2', playerName: 'Укрытие' });

  // Solid bunker-back wall spans x in [-23.7, -22.3], z in [-13, 1], height 4.2m.
  mgr.updatePlayerState('rpg-wall', 'p1', { x: -19.0, y: 0, z: -6, yaw: Math.PI / 2, pitch: 0, weaponId: 'launcher' }, 1000);
  mgr.updatePlayerState('rpg-wall', 'p2', { x: -25.5, y: 0, z: -6, yaw: -Math.PI / 2, pitch: 0 }, 1000);

  const shot = mgr.processShot(
    'rpg-wall',
    'p1',
    {
      weaponId: 'launcher',
      muzzle: { x: -19.5, y: 1.5, z: -6 },
      end: { x: -30, y: 1.5, z: -6 },
      velocity: { x: -999, y: 2.2, z: 0 },
      hits: [],
    },
    1100
  );
  assert.equal(shot.accepted, true);
  assert.ok(shot.velocity, 'RPG shot should relay velocity vector');
  assert.equal(shot.velocity.x, -55, 'RPG velocity must be safely clamped');

  // Blast right against the front face of bunker-back (x=-21.0, 4.5m from p2 inside 7.4m radius) — MUST be shielded!
  const blocked = mgr.processExplosion('rpg-wall', 'p1', { x: -21.0, y: 1.2, z: -6 }, 1600);
  assert.equal(blocked.accepted, true);
  const p2Blocked = blocked.events.find((e) => e.targetPlayerId === 'p2');
  assert.equal(p2Blocked, undefined, 'wall must block RPG explosion splash damage');

  // Open-air blast on the same side as p2 at x=-27.0 MUST still hurt p2!
  const open = mgr.processExplosion('rpg-wall', 'p1', { x: -27.0, y: 1.0, z: -6 }, 2500);
  assert.equal(open.accepted, true);
  assert.ok(open.events.some((e) => e.targetPlayerId === 'p2' && e.damage > 0), 'unobstructed explosion should still hurt target');
});

test('arena-rubezh defaults to 16-player domination with 12 vehicles, wide bounds, and live ticket/capture ticks', () => {
  const mgr = new MultiplayerRoomManager();
  const rooms = mgr.listRooms();
  const rubezhRoom = rooms.find((r) => r.id === 'arena-rubezh');
  assert.ok(rubezhRoom, 'Expected default arena-rubezh room');
  assert.equal(rubezhRoom.mode, 'domination');
  assert.equal(rubezhRoom.mapId, 'rubezh');
  assert.equal(rubezhRoom.maxPlayers, 16);
  assert.equal(rubezhRoom.areaLabel, '417 867 м²');

  const j1 = mgr.joinRoom({ roomId: 'arena-rubezh', playerId: 'p1', playerName: 'Альфа-1', preferredTeam: 'alpha' });
  assert.equal(j1.ok, true);
  if (j1.ok) {
    assert.equal(j1.mapId, 'rubezh');
    assert.equal(j1.mode, 'domination');
    assert.equal(j1.vehicles.length, 12);
    assert.ok(j1.domination, 'Expected initial domination snapshot');
    assert.equal(j1.domination.points.length, 5);
  }

  // Far-field coordinates > 120m must remain valid on Rubezh
  const moved = mgr.updatePlayerState('arena-rubezh', 'p1', { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, 1000);
  assert.ok(moved);
  assert.equal(moved.player.x, 0);
  assert.equal(moved.player.z, 0);

  // Move to outer corner (>280m) and verify not shrunk to Zarya's 86m radius
  const corner = mgr.updatePlayerState('arena-rubezh', 'p1', { x: 260, y: 0, z: 260, yaw: 0, pitch: 0 }, 1100);
  assert.ok(corner);
  assert.equal(corner.player.x, 260);
  assert.equal(corner.player.z, 260);

  // Move back onto neutral central point C (0, 0) and tick domination until Alpha captures it
  mgr.updatePlayerState('arena-rubezh', 'p1', { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, 1200);
  let capturedC = false;
  for (let i = 1; i <= 15; i++) {
    const tick = mgr.tickDomination(1200 + i * 750);
    if (tick.events.some((ev) => ev.event.kind === 'captured' && ev.event.pointLabel === 'C' && ev.event.team === 'alpha')) {
      capturedC = true;
    }
  }
  assert.equal(capturedC, true, 'Alpha player standing on C should capture it on server tick');
  const snap = mgr.getRoomSnapshot('arena-rubezh');
  assert.ok(snap?.domination);
  assert.ok(snap.domination.tickets.bravo < 500, 'Bravo tickets should bleed once Alpha holds more points');
});

test('multiplayer normalizes yaw to [-PI, PI] and snaps shooter yaw/pitch on shot', () => {
  const mgr = new MultiplayerRoomManager();
  mgr.joinRoom({ roomId: 'arena-2', playerId: 'p1', playerName: 'Стрелок' });
  mgr.joinRoom({ roomId: 'arena-2', playerId: 'p2', playerName: 'Цель' });

  // Unwrapped multi-spin yaw (e.g., 5 * PI) must normalize cleanly into [-PI, PI]
  const up = mgr.updatePlayerState('arena-2', 'p1', {
    x: 0,
    y: 0,
    z: 20,
    yaw: Math.PI * 5 + 0.4,
    pitch: 0.1,
  }, 1000);
  assert.ok(up);
  assert.ok(up.player.yaw >= -Math.PI - 1e-6 && up.player.yaw <= Math.PI + 1e-6);

  // Explicit shot yaw/pitch updates authoritative shooter facing so clients never render backwards shots
  const shot = mgr.processShot(
    'arena-2',
    'p1',
    {
      weaponId: 'rifle',
      muzzle: { x: 0, y: 1.5, z: 19 },
      end: { x: 0, y: 1.5, z: -20 },
      yaw: Math.PI * 4 - 0.25,
      pitch: 0.18,
      hits: [],
    },
    1500
  );
  assert.equal(shot.accepted, true);
  assert.ok(typeof shot.yaw === 'number' && Math.abs(shot.yaw - -0.25) < 1e-5);
  assert.ok(typeof shot.pitch === 'number' && Math.abs(shot.pitch - 0.18) < 1e-5);

  const snap = mgr.getRoomSnapshot('arena-2');
  const p1 = snap?.players.find((p) => p.id === 'p1');
  assert.ok(p1);
  assert.ok(Math.abs(p1.yaw - -0.25) < 1e-5);
  assert.ok(Math.abs(p1.pitch - 0.18) < 1e-5);
});
