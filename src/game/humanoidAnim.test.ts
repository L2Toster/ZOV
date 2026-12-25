import test from 'node:test';
import assert from 'node:assert/strict';
import { computeHumanoidPose, computeLegSupportHeight, expDamp } from './humanoidAnim';

test('anatomical knees never bend backwards across every locomotion state', () => {
  const states = [
    { name: 'idle', moveSpeed: 0, crouching: false, sliding: false, sprinting: false, superSprinting: false, ads: false },
    { name: 'walk', moveSpeed: 3.2, crouching: false, sliding: false, sprinting: false, superSprinting: false, ads: false },
    { name: 'sprint', moveSpeed: 5.8, crouching: false, sliding: false, sprinting: true, superSprinting: false, ads: false },
    { name: 'superSprint', moveSpeed: 7.5, crouching: false, sliding: false, sprinting: true, superSprinting: true, ads: false },
    { name: 'crouchWalk', moveSpeed: 2.2, crouching: true, sliding: false, sprinting: false, superSprinting: false, ads: true },
    { name: 'slide', moveSpeed: 6.5, crouching: false, sliding: true, sprinting: false, superSprinting: false, ads: false },
  ];

  for (const st of states) {
    for (let i = 0; i < 32; i++) {
      const pose = computeHumanoidPose({
        time: i * 0.1,
        stridePhase: (i / 32) * Math.PI * 2,
        pitch: 0,
        firing: false,
        reloadProgress: 0,
        recoilKick: 0,
        ...st,
      });
      assert.ok(pose.leftKneeX >= 0, `${st.name} leftKneeX inverted: ${pose.leftKneeX}`);
      assert.ok(pose.rightKneeX >= 0, `${st.name} rightKneeX inverted: ${pose.rightKneeX}`);
      assert.ok(Number.isFinite(pose.torsoY), `${st.name} torsoY must be finite`);
      assert.ok(Number.isFinite(pose.weaponPosY), `${st.name} weaponPosY must be finite`);
    }
  }
});

test('crouch bends hips forward, knees backward, lowers pelvis, and flattens ankles', () => {
  const stand = computeHumanoidPose({
    time: 0,
    stridePhase: 0,
    moveSpeed: 0,
    pitch: 0,
    crouching: false,
    sliding: false,
    sprinting: false,
    superSprinting: false,
    ads: false,
    firing: false,
    reloadProgress: 0,
    recoilKick: 0,
  });
  const crouch = computeHumanoidPose({
    time: 0,
    stridePhase: 0,
    moveSpeed: 0,
    pitch: 0,
    crouching: true,
    sliding: false,
    sprinting: false,
    superSprinting: false,
    ads: false,
    firing: false,
    reloadProgress: 0,
    recoilKick: 0,
  });

  assert.ok(crouch.torsoY < stand.torsoY - 0.14, 'crouch should lower pelvis significantly');
  assert.ok(crouch.leftHipX < -0.5 && crouch.rightHipX < -0.5, 'crouch should flex both hips forward');
  assert.ok(crouch.leftKneeX > 0.9 && crouch.rightKneeX > 0.9, 'crouch should bend both knees naturally');
  // Flat boot orientation: hipX + kneeX + ankleX should stay close to horizontal (0 rad)
  assert.ok(Math.abs(crouch.leftHipX + crouch.leftKneeX + crouch.leftAnkleX) < 0.18, 'left crouch foot should stay flat');
  assert.ok(Math.abs(crouch.rightHipX + crouch.rightKneeX + crouch.rightAnkleX) < 0.18, 'right crouch foot should stay flat');
});

test('ADS and shooting raise weapon to head/eye level with cheek weld tilt', () => {
  const idle = computeHumanoidPose({
    time: 0,
    stridePhase: 0,
    moveSpeed: 0,
    pitch: 0,
    crouching: false,
    sliding: false,
    sprinting: false,
    superSprinting: false,
    ads: false,
    firing: false,
    reloadProgress: 0,
    recoilKick: 0,
  });
  const ads = computeHumanoidPose({
    time: 0,
    stridePhase: 0,
    moveSpeed: 0,
    pitch: 0,
    crouching: false,
    sliding: false,
    sprinting: false,
    superSprinting: false,
    ads: true,
    firing: true,
    reloadProgress: 0,
    recoilKick: 0,
  });

  assert.ok(ads.weaponPosY >= 0.67, `ADS weapon should sit at cheek/eye level, got ${ads.weaponPosY}`);
  assert.ok(ads.weaponPosY > idle.weaponPosY + 0.1, 'ADS weapon should raise sharply above high-ready idle');
  assert.ok(ads.headRotZ < -0.05, 'ADS should tilt head slightly into cheek weld');
  assert.ok(ads.rightShoulderX < idle.rightShoulderX - 0.15, 'right arm must raise forward/up to match eye-level rifle');
  assert.ok(ads.leftShoulderX < idle.leftShoulderX - 0.15, 'left arm must raise forward/up to support handguard');
});

test('aim pitch tilts head and weapon upward/downward consistently', () => {
  const up = computeHumanoidPose({
    time: 0,
    stridePhase: 0,
    moveSpeed: 0,
    pitch: 0.45,
    crouching: false,
    sliding: false,
    sprinting: false,
    superSprinting: false,
    ads: true,
    firing: true,
    reloadProgress: 0,
    recoilKick: 0,
  });
  const down = computeHumanoidPose({
    time: 0,
    stridePhase: 0,
    moveSpeed: 0,
    pitch: -0.45,
    crouching: false,
    sliding: false,
    sprinting: false,
    superSprinting: false,
    ads: true,
    firing: true,
    reloadProgress: 0,
    recoilKick: 0,
  });

  // In +Z forward space, negative rotation.x pitches UP (+Y)
  assert.ok(up.weaponRotX < down.weaponRotX - 0.5, 'aiming upward should pitch weapon up (-X)');
  assert.ok(up.headRotX < down.headRotX - 0.35, 'aiming upward should tilt head up (-X)');
});

test('recoil pushes weapon backward and climbs muzzle, reload dips and drops left arm', () => {
  const base = computeHumanoidPose({
    time: 0,
    stridePhase: 0,
    moveSpeed: 0,
    pitch: 0,
    crouching: false,
    sliding: false,
    sprinting: false,
    superSprinting: false,
    ads: true,
    firing: true,
    reloadProgress: 0,
    recoilKick: 0,
  });
  const recoiled = computeHumanoidPose({
    time: 0,
    stridePhase: 0,
    moveSpeed: 0,
    pitch: 0,
    crouching: false,
    sliding: false,
    sprinting: false,
    superSprinting: false,
    ads: true,
    firing: true,
    reloadProgress: 0,
    recoilKick: 1.0,
  });
  const reloading = computeHumanoidPose({
    time: 0,
    stridePhase: 0,
    moveSpeed: 0,
    pitch: 0,
    crouching: false,
    sliding: false,
    sprinting: false,
    superSprinting: false,
    ads: false,
    firing: false,
    reloadProgress: 0.42,
    recoilKick: 0,
  });

  assert.ok(recoiled.weaponPosZ < base.weaponPosZ - 0.05, 'recoil must kick weapon backward into shoulder');
  assert.ok(recoiled.weaponRotX < base.weaponRotX - 0.08, 'recoil must climb muzzle up');
  assert.ok(reloading.weaponPosY < base.weaponPosY - 0.1, 'reload should lower weapon slightly');
  assert.ok(reloading.weaponRotZ > 0.2, 'reload should cant weapon to expose mag well');
  assert.ok(reloading.leftShoulderX > -0.8, 'reload should drop left hand toward magazine');
});

test('leg support height grounds standing pose at 0.88 and lowers smoothly in crouch', () => {
  const standing = computeLegSupportHeight(0, 0);
  const crouched = computeLegSupportHeight(-0.78, 1.32);
  assert.ok(Math.abs(standing - 0.88) < 0.01, `expected standing 0.88, got ${standing}`);
  assert.ok(crouched > 0.65 && crouched < 0.78, `expected crouched ~0.71, got ${crouched}`);
  assert.ok(expDamp(0, 1, 12, 0.016) > 0 && expDamp(0, 1, 12, 0.016) < 1);
  assert.equal(expDamp(Number.NaN, 0.5, 12, 0.016), 0.5);
});

test('driving pose seats operator naturally and articulates arms opposite ways when steering', () => {
  const straight = computeHumanoidPose({
    time: 0,
    stridePhase: 0,
    moveSpeed: 0,
    pitch: 0,
    crouching: false,
    sliding: false,
    sprinting: false,
    superSprinting: false,
    ads: false,
    firing: false,
    reloadProgress: 0,
    recoilKick: 0,
    driving: true,
    steerAngle: 0,
  });
  const turnRight = computeHumanoidPose({
    time: 0,
    stridePhase: 0,
    moveSpeed: 0,
    pitch: 0,
    crouching: false,
    sliding: false,
    sprinting: false,
    superSprinting: false,
    ads: false,
    firing: false,
    reloadProgress: 0,
    recoilKick: 0,
    driving: true,
    steerAngle: -0.58, // Pressing D (right turn)
  });
  const turnLeft = computeHumanoidPose({
    time: 0,
    stridePhase: 0,
    moveSpeed: 0,
    pitch: 0,
    crouching: false,
    sliding: false,
    sprinting: false,
    superSprinting: false,
    ads: false,
    firing: false,
    reloadProgress: 0,
    recoilKick: 0,
    driving: true,
    steerAngle: 0.58, // Pressing A (left turn)
  });

  assert.ok(straight.torsoY < 0.6, `driver pelvis should sit low on cushion, got ${straight.torsoY}`);
  assert.ok(straight.leftKneeX > 1.2 && straight.rightKneeX > 1.2, 'driver knees should bend forward into footwell');
  assert.ok(straight.leftShoulderX < -0.7 && straight.rightShoulderX < -0.7, 'both arms should reach forward onto wheel');
  assert.ok(turnRight.leftShoulderX < turnRight.rightShoulderX - 0.3, 'turning right should raise left arm above right');
  assert.ok(turnLeft.rightShoulderX < turnLeft.leftShoulderX - 0.3, 'turning left should raise right arm above left');
  assert.ok(turnRight.headRotY < turnLeft.headRotY, 'head should glance naturally into the turn direction');
});

test('tactical lean tilts upper body left/right and shifts torso laterally while keeping knees anatomical', () => {
  const leanLeft = computeHumanoidPose({
    time: 0,
    stridePhase: 0,
    moveSpeed: 0,
    pitch: 0,
    crouching: false,
    sliding: false,
    sprinting: false,
    superSprinting: false,
    ads: true,
    firing: false,
    reloadProgress: 0,
    recoilKick: 0,
    lean: -1,
  });
  const leanRight = computeHumanoidPose({
    time: 0,
    stridePhase: 0,
    moveSpeed: 0,
    pitch: 0,
    crouching: false,
    sliding: false,
    sprinting: false,
    superSprinting: false,
    ads: true,
    firing: false,
    reloadProgress: 0,
    recoilKick: 0,
    lean: 1,
  });
  const upright = computeHumanoidPose({
    time: 0,
    stridePhase: 0,
    moveSpeed: 0,
    pitch: 0,
    crouching: false,
    sliding: false,
    sprinting: false,
    superSprinting: false,
    ads: true,
    firing: false,
    reloadProgress: 0,
    recoilKick: 0,
    lean: 0,
  });

  // In +Z modelPivot: +X is left, -X is right. lean=+1 shifts torso toward -X and tilts +Z positive!
  assert.ok(leanLeft.torsoPosX > 0.1 && leanRight.torsoPosX < -0.1, 'lean must shift upper body laterally opposite ways');
  assert.ok(leanRight.torsoRotZ > upright.torsoRotZ + 0.25, 'lean right must tilt spine right (+Z)');
  assert.ok(leanLeft.torsoRotZ < upright.torsoRotZ - 0.25, 'lean left must tilt spine left (-Z)');
  assert.ok(leanLeft.torsoY < upright.torsoY && leanRight.torsoY < upright.torsoY, 'leaning lowers shoulder/eye arc slightly');
  assert.ok(leanLeft.leftKneeX >= 0 && leanRight.rightKneeX >= 0, 'knees stay anatomical during lean');
});


