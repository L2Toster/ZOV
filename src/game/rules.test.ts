import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canSprint,
  canStartSlide,
  computeClassStats,
  computeExplosionDamage,
  computeHitDamage,
  computePlayerMoveSpeed,
  computeSlideSpeed,
  detectShiftDoubleTap,
  getWaveConfig,
  groundHeightAt,
  hasLineOfSight,
  isPositionClear,
  resolveCircleCollisions,
  resolveVehicleCollisions,
  stepVehicleKinematics,
  supportHeightAt,
  vehicleSupportHeightAt,
  rayIntersectVehicleOBB,
  type VehicleObstacle,
} from './rules';
import {
  ENEMY_SPAWN_POINTS,
  FLAG_BASES,
  MAP_COLLIDERS,
  PLAYER_RADIUS,
  PLAYER_SPAWN,
  TEAM_SPAWN_POINTS,
  VEHICLE_DEFS,
  WEAPON_PICKUPS,
  WEAPONS,
} from './worldData';

test('player spawn is clear and has unobstructed north vista toward Radar Tower', () => {
  assert.equal(isPositionClear(PLAYER_SPAWN.x, PLAYER_SPAWN.z, PLAYER_RADIUS, MAP_COLLIDERS), true);
  assert.equal(groundHeightAt(PLAYER_SPAWN.x, PLAYER_SPAWN.z), 0);

  const eye = { x: PLAYER_SPAWN.x, y: 1.68, z: PLAYER_SPAWN.z };
  const towerFace = { x: 0, y: 4.5, z: -19.2 };
  assert.equal(hasLineOfSight(eye, towerFace, MAP_COLLIDERS), true);
});

test('all enemy spawn points, weapon pickups, and civilian vehicles are clear of colliders', () => {
  for (const sp of ENEMY_SPAWN_POINTS) {
    assert.equal(
      isPositionClear(sp.x, sp.z, 0.7, MAP_COLLIDERS),
      true,
      `Enemy spawn (${sp.x}, ${sp.z}) overlaps geometry`
    );
  }
  for (const wp of WEAPON_PICKUPS) {
    assert.equal(
      isPositionClear(wp.x, wp.z, 0.6, MAP_COLLIDERS),
      true,
      `Weapon pickup ${wp.id} (${wp.x}, ${wp.z}) overlaps geometry`
    );
  }
  for (const vh of VEHICLE_DEFS) {
    assert.equal(
      isPositionClear(vh.x, vh.z, 1.4, MAP_COLLIDERS),
      true,
      `Vehicle ${vh.id} (${vh.x}, ${vh.z}) overlaps geometry`
    );
  }
  for (const team of ['alpha', 'bravo'] as const) {
    const base = FLAG_BASES[team];
    assert.equal(
      isPositionClear(base.x, base.z, 1.2, MAP_COLLIDERS),
      true,
      `Flag base ${team} (${base.x}, ${base.z}) overlaps geometry`
    );
    for (const sp of TEAM_SPAWN_POINTS[team]) {
      assert.equal(
        isPositionClear(sp.x, sp.z, 0.7, MAP_COLLIDERS),
        true,
        `Team ${team} spawn (${sp.x}, ${sp.z}) overlaps geometry`
      );
      if (team === 'alpha') assert.ok(sp.z > 0, `Alpha spawn (${sp.x}, ${sp.z}) must be in South half`);
      else assert.ok(sp.z < 0, `Bravo spawn (${sp.x}, ${sp.z}) must be in North half`);
    }
  }
});

test('ground is flat inside expanded sector and rises into surrounding hills outside', () => {
  assert.equal(groundHeightAt(0, 0), 0);
  assert.equal(groundHeightAt(-50, 12), 0);
  assert.equal(groundHeightAt(54, -26), 0);
  assert.ok(groundHeightAt(115, 0) > 4, 'Outer valley ridge should elevate');
  assert.ok(groundHeightAt(0, -120) > 6, 'North alpine ridge should elevate');
});

test('class stats and perks combine accurately', () => {
  const assaultArmor = computeClassStats({
    classId: 'assault',
    primary: 'rifle',
    secondary: 'shotgun',
    perkId: 'heavy_armor',
  });
  assert.equal(assaultArmor.maxHp, 140);

  const sniperPrec = computeClassStats({
    classId: 'sniper',
    primary: 'sniper',
    secondary: 'smg',
    perkId: 'precision',
  });
  assert.ok(sniperPrec.headshotMult > 1.6);

  const scoutAdr = computeClassStats({
    classId: 'scout',
    primary: 'smg',
    secondary: 'shotgun',
    perkId: 'adrenaline',
  });
  assert.ok(scoutAdr.speedMult > 1.3);
  assert.ok(scoutAdr.slideMult > 1.35);
});

test('civilian vehicle kinematics accelerates, steers only while moving, and brakes cleanly', () => {
  let st = { x: 0, z: 0, yaw: 0, speed: 0, steerAngle: 0 };
  // Steering while stopped shouldn't pivot vehicle in place
  for (let i = 0; i < 10; i++) {
    st = stepVehicleKinematics(st, { throttle: 0, steer: 1, handbrake: false }, 22, 14, 0.05);
  }
  assert.ok(Math.abs(st.yaw) < 0.001, 'Stopped vehicle should not rotate in place');

  // Accelerating forward moves north (-Z)
  for (let i = 0; i < 20; i++) {
    st = stepVehicleKinematics(st, { throttle: 1, steer: 0, handbrake: false }, 22, 14, 0.05);
  }
  assert.ok(st.speed > 10 && st.z < -5);

  // Turning right while moving rotates yaw clockwise (negative)
  const yawBefore = st.yaw;
  for (let i = 0; i < 10; i++) {
    st = stepVehicleKinematics(st, { throttle: 1, steer: 1, handbrake: false }, 22, 14, 0.05);
  }
  assert.ok(st.yaw < yawBefore);

  // Handbrake slows vehicle sharply
  const spdBefore = st.speed;
  for (let i = 0; i < 12; i++) {
    st = stepVehicleKinematics(st, { throttle: 0, steer: 0, handbrake: true }, 22, 14, 0.05);
  }
  assert.ok(st.speed < spdBefore - 5);
});

test('circle collision resolution prevents entering walls and allows sliding', () => {
  const res = resolveCircleCollisions(0, -20.0, 0.55, 0, MAP_COLLIDERS);
  assert.equal(res.collided, true);
  assert.ok(res.z >= -19.26, `Expected z >= -19.25, got ${res.z}`);
});

test('supportHeightAt detects low crate tops when jumping over them', () => {
  const h = supportHeightAt(7.8, 25.5, 0.55, 1.35, MAP_COLLIDERS);
  assert.ok(Math.abs(h - 1.25) < 0.01);
});

test('line of sight is blocked by solid tower and bunker walls', () => {
  const south = { x: 0, y: 1.5, z: -10 };
  const behindTower = { x: 0, y: 1.5, z: -34 };
  assert.equal(hasLineOfSight(south, behindTower, MAP_COLLIDERS), false);

  const insideBunker = { x: -17.5, y: 1.5, z: -6 };
  const outsideCourtyard = { x: -5, y: 1.5, z: -6 };
  assert.equal(hasLineOfSight(insideBunker, outsideCourtyard, MAP_COLLIDERS), true);
});

test('damage falloff and headshots compute properly', () => {
  const closeBody = computeHitDamage(WEAPONS.rifle.damage, false, 15, 36, 95);
  const closeHead = computeHitDamage(WEAPONS.rifle.damage, true, 15, 36, 95);
  const farBody = computeHitDamage(WEAPONS.rifle.damage, false, 120, 36, 95);

  assert.equal(closeBody, 28);
  assert.equal(closeHead, 62);
  assert.ok(farBody < closeBody && farBody >= 12);
});

test('explosion damage tapers smoothly with distance', () => {
  assert.equal(computeExplosionDamage(0, 8, 120), 120);
  assert.ok(computeExplosionDamage(4, 8, 120) > 60);
  assert.equal(computeExplosionDamage(8, 8, 120), 0);
});

test('tactical slide activation and friction decay work as expected', () => {
  assert.equal(canStartSlide(true, true, true, false, 0, 50, true), true);
  assert.equal(canStartSlide(false, true, true, false, 0, 50, true), false);
  assert.equal(canStartSlide(true, true, false, false, 0, 50, true), false);
  assert.equal(canStartSlide(true, true, true, false, 0.2, 50, true), false);

  const vStart = computeSlideSpeed(0);
  const vMid = computeSlideSpeed(0.5);
  const vEnd = computeSlideSpeed(1);
  assert.ok(vStart > vMid && vMid > vEnd && vEnd > 4);
});

test('wave config ramps enemy count and introduces mini-bosses in waves 2 and 3', () => {
  const w1 = getWaveConfig(1);
  const w2 = getWaveConfig(2);
  const w3 = getWaveConfig(3);

  assert.equal(w1.boss, undefined);
  assert.equal(w2.boss, 'boss_juggernaut');
  assert.equal(w3.boss, 'boss_valkyrie');
  assert.ok(w3.hpMult > w1.hpMult);
});

test('oriented vehicle collision blocks walking through straight and angled cars', () => {
  const suv: VehicleObstacle = {
    id: 'veh-suv',
    x: 0,
    z: 0,
    yaw: 0,
    halfW: 1.05,
    halfL: 2.25,
    height: 1.82,
  };

  // Walking straight into rear bumper pushes player outside +halfL + radius
  const rear = resolveVehicleCollisions(0, 2.0, 0.55, 0, [suv]);
  assert.equal(rear.collided, true);
  assert.ok(rear.z >= 2.79, `Expected rear push z >= 2.8, got ${rear.z}`);

  // Walking into side door pushes player outside +halfW + radius
  const side = resolveVehicleCollisions(0.9, 0.2, 0.55, 0, [suv]);
  assert.equal(side.collided, true);
  assert.ok(side.x >= 1.59, `Expected side push x >= 1.6, got ${side.x}`);

  // Ignored vehicle (currently driven) does not self-collide
  const ignored = resolveVehicleCollisions(0, 0, 1.35, 0, [suv], 'veh-suv');
  assert.equal(ignored.collided, false);

  // Rotated 90 degrees (yaw = PI/2): long axis runs along X
  const sideways: VehicleObstacle = { ...suv, yaw: Math.PI / 2 };
  const rotHit = resolveVehicleCollisions(0, 1.0, 0.55, 0, [sideways]);
  assert.equal(rotHit.collided, true);
  assert.ok(rotHit.z >= 1.59, `Expected rotated side push z >= 1.6, got ${rotHit.z}`);

  // Support height allows jumping onto the roof when above it
  const roofH = vehicleSupportHeightAt(0, 0, 0.55, 1.9, [suv]);
  assert.equal(roofH, 1.82);

  // Raycast hits vehicle chassis and misses above roof
  const hitDist = rayIntersectVehicleOBB({ x: 0, y: 1.0, z: 6 }, { x: 0, y: 0, z: -1 }, suv, 20);
  assert.ok(hitDist !== null && Math.abs(hitDist - 3.75) < 0.01);
  const missDist = rayIntersectVehicleOBB({ x: 0, y: 2.4, z: 6 }, { x: 0, y: 0, z: -1 }, suv, 20);
  assert.equal(missDist, null);
});

test('double-tap Shift activates tactical super sprint with faster move speed', () => {
  assert.equal(detectShiftDoubleTap(0, 1000), false);
  assert.equal(detectShiftDoubleTap(1000, 1220), true);
  assert.equal(detectShiftDoubleTap(1000, 1600), false);

  const walk = computePlayerMoveSpeed({ crouching: false, ads: false, sprinting: false, superSprinting: false, speedMult: 1 });
  const sprint = computePlayerMoveSpeed({ crouching: false, ads: false, sprinting: true, superSprinting: false, speedMult: 1 });
  const superSprint = computePlayerMoveSpeed({ crouching: false, ads: false, sprinting: true, superSprinting: true, speedMult: 1 });
  assert.ok(superSprint > sprint && sprint > walk);
});

test('hip-fire and ADS both return player to normal stance during sprint', () => {
  assert.equal(
    canSprint({ shiftHeld: true, superSprintLatch: false, forward: 1, ads: false, crouching: false, stamina: 80, fireStanceTimer: 0 }),
    true
  );
  assert.equal(
    canSprint({ shiftHeld: true, superSprintLatch: true, forward: 1, ads: false, crouching: false, stamina: 80, fireStanceTimer: 0.25 }),
    false
  );
  assert.equal(
    canSprint({ shiftHeld: true, superSprintLatch: false, forward: 1, ads: true, crouching: false, stamina: 80, fireStanceTimer: 0 }),
    false
  );
});
