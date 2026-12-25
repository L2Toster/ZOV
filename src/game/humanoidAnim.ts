/**
 * Pure biomechanical procedural human animation solver shared identically by:
 * - Local player (3rd-person operator rig)
 * - Enemy bots & bosses
 * - Allied squadmates
 * - Remote multiplayer operators
 *
 * Coordinate convention (inside +Z-facing `modelPivot`):
 * - +Z forward, +Y up, -X character right, +X character left
 * - hip.rotation.x < 0 swings thigh FORWARD (+Z)
 * - hip.rotation.x > 0 swings thigh BACKWARD (-Z)
 * - knee.rotation.x >= 0 bends calf BACKWARD (-Z) (anatomical human knee!)
 * - ankle.rotation.x < 0 lifts toe UP (dorsiflexion / flat crouch foot)
 * - ankle.rotation.x > 0 points toe DOWN (plantarflexion / toe-off)
 * - shoulder.rotation.x < 0 raises upper arm FORWARD (+Z)
 * - elbow.rotation.x < 0 bends forearm UP/FORWARD toward shoulder
 * - weapon.rotation.x < 0 pitches muzzle UP (+Y)
 */

export type HumanoidWeaponKind = 'rifle' | 'sniper' | 'lmg' | 'heavy_cannon';

export interface HumanoidAnimInput {
  time: number;
  stridePhase: number;
  /** Horizontal speed in m/s (0 = idle, ~3-4 = walk, ~5-6 = run/sprint, ~7+ = super-sprint). */
  moveSpeed: number;
  /** Strafe direction relative to character facing (-PI..PI, 0 = straight forward). */
  strafeAngle?: number;
  /** Aim pitch in radians (+ = looking UP toward sky, - = looking DOWN toward ground). */
  pitch: number;
  crouching: boolean;
  sliding: boolean;
  sprinting: boolean;
  superSprinting: boolean;
  /** Raised weapon aim at eye/cheek level (ADS, bot windup/shooting, ally engaging). */
  ads: boolean;
  /** Recent shot stance keeping weapon raised after firing. */
  firing: boolean;
  /** 0 = not reloading, 0..1 = normalized reload progress. */
  reloadProgress: number;
  /** Decaying recoil impulse 0..1.2 (1 = crisp shot kick). */
  recoilKick: number;
  /** Optional subtle weapon carry weight adjustment. */
  weaponKind?: HumanoidWeaponKind;
  /** Optional per-character phase offset so bots don't breathe in unison. */
  idleSeed?: number;
  /** True when operator is seated driving a vehicle (hides weapon, grips steering wheel). */
  driving?: boolean;
  /** Vehicle steering wheel angle in radians (+ = turning left, - = turning right). */
  steerAngle?: number;
  /** Tactical corner-peeking lean (-1 = left Q, 0 = upright, +1 = right E). */
  lean?: number;
}

export interface HumanoidPose {
  torsoPosX: number;
  torsoY: number;
  torsoRotX: number;
  torsoRotY: number;
  torsoRotZ: number;
  headRotX: number;
  headRotY: number;
  headRotZ: number;
  leftHipX: number;
  rightHipX: number;
  leftHipZ: number;
  rightHipZ: number;
  leftKneeX: number;
  rightKneeX: number;
  leftAnkleX: number;
  rightAnkleX: number;
  weaponPosX: number;
  weaponPosY: number;
  weaponPosZ: number;
  weaponRotX: number;
  weaponRotY: number;
  weaponRotZ: number;
  rightShoulderX: number;
  rightShoulderY: number;
  rightShoulderZ: number;
  rightElbowX: number;
  rightElbowZ: number;
  leftShoulderX: number;
  leftShoulderY: number;
  leftShoulderZ: number;
  leftElbowX: number;
  leftElbowZ: number;
}

/** Exact anatomical segment lengths in modelPivot local meters (matches models.ts). */
export const THIGH_LEN = 0.42;
export const CALF_LEN = 0.36;
export const ANKLE_CLEARANCE = 0.1;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Vertical height of hip socket so one grounded leg places its boot sole cleanly on y = 0.
 */
export function computeLegSupportHeight(hipX: number, kneeX: number): number {
  const safeKnee = Math.max(0, kneeX);
  const thighDy = THIGH_LEN * Math.cos(hipX);
  const calfDy = CALF_LEN * Math.cos(hipX + safeKnee);
  return ANKLE_CLEARANCE + thighDy + calfDy;
}

/**
 * Smooth frame-rate-independent exponential damp helper.
 */
export function expDamp(current: number, target: number, lambda: number, dt: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(target)) return Number.isFinite(target) ? target : 0;
  const safeDt = clamp(dt, 0, 0.1);
  return lerp(current, target, 1 - Math.exp(-Math.max(0.01, lambda) * safeDt));
}

/**
 * Double-peak anatomical human knee curve for one leg given stride phase `p`.
 * - p ≈ 0: heel strike (small shock-absorbing flexion ~0.12)
 * - p ≈ PI/2: mid-stance load bearing (~0.10)
 * - p ≈ PI: toe-off push (starts bending ~0.35)
 * - p ≈ 1.4*PI: mid-swing clearance (deep flexion ~0.78..1.25 depending on run speed!)
 * Always returns >= 0 so knees NEVER invert.
 */
function sampleAnatomicalLeg(p: number, amp: number, crouchBlend: number, runBlend: number) {
  const s = Math.sin(p);
  const c = Math.cos(p);

  // Asymmetric human hip curve: swings forward cleanly, extends back slightly shorter
  const hipSwing = -c * (0.48 * amp) - Math.pow(Math.max(0, -c), 2) * (0.08 * amp);

  // Swing-phase knee lift peaks while leg travels forward (s > 0 as leg pulls from back to front)
  const swingKnee = Math.pow(Math.max(0, s), 1.35) * lerp(0.72, 1.24, runBlend) * amp;
  // Stance shock-absorption slight knee dip just after heel strike (c > 0.35)
  const contactDip = Math.pow(Math.max(0, c - 0.15), 2) * lerp(0.18, 0.34, runBlend) * amp;
  const walkKnee = Math.max(0, swingKnee + contactDip);

  // Natural ankle roll: dorsiflex (-) at heel strike to keep toes clear, plantarflex (+) on push-off
  const walkAnkle = (-Math.max(0, c) * 0.24 + Math.max(0, -c) * 0.32 - Math.max(0, s) * 0.12) * amp;

  // Athletic tactical crouch: hips flex forward (-), knees bend backward (+), ankles flatten soles on ground
  const crouchHipBase = -0.78;
  const crouchKneeBase = 1.32;
  const crouchHip = crouchHipBase + hipSwing * 0.56;
  const crouchKnee = Math.max(0, crouchKneeBase + (walkKnee - 0.12) * 0.42);
  // Keep stance boot flat on asphalt during crouch
  const crouchAnkle = -(crouchHip + crouchKnee) + walkAnkle * 0.35;

  const hipX = lerp(hipSwing, crouchHip, crouchBlend);
  const kneeX = Math.max(0, lerp(walkKnee, crouchKnee, crouchBlend));
  const ankleX = clamp(lerp(walkAnkle, crouchAnkle, crouchBlend), -0.95, 0.65);

  return { hipX, kneeX, ankleX };
}

export function computeHumanoidPose(input: HumanoidAnimInput): HumanoidPose {
  const time = Number.isFinite(input.time) ? input.time : 0;
  const phase = Number.isFinite(input.stridePhase) ? input.stridePhase : 0;
  const speed = clamp(Number.isFinite(input.moveSpeed) ? input.moveSpeed : 0, 0, 12);
  const pitch = clamp(Number.isFinite(input.pitch) ? input.pitch : 0, -0.82, 0.82);
  const reloadT = clamp(Number.isFinite(input.reloadProgress) ? input.reloadProgress : 0, 0, 1);
  const recoil = clamp(Number.isFinite(input.recoilKick) ? input.recoilKick : 0, 0, 1.25);
  const strafe = Number.isFinite(input.strafeAngle ?? 0) ? (input.strafeAngle ?? 0) : 0;
  const seed = input.idleSeed ?? 0;

  // --- Seated Vehicle Driving Pose (hips on cushion, knees bent, hands turning steering wheel!) ---
  if (input.driving) {
    const steer = clamp(Number.isFinite(input.steerAngle ?? 0) ? (input.steerAngle ?? 0) : 0, -0.75, 0.75);
    const breathDrive = Math.sin(time * 2.1 + seed) * 0.008;
    // Note: in +Z modelPivot, +X is character LEFT, -X is character RIGHT.
    // Pressing D (right turn) sets steerAngle < 0 -> wheel rotates clockwise -> LEFT hand rises UP, RIGHT hand drops DOWN!
    const steerFrac = steer / 0.58; // ~-1..1 across full lock
    const leftLift = clamp(-steerFrac, -1, 1);
    const rightLift = clamp(steerFrac, -1, 1);

    // Dynamic 2-bone FK gripping 9 & 3 o'clock on wheel rim (~0.42m ahead, ~0.22m below shoulders)
    // Upper arm raised forward (-X), forearm flexed UP/FORWARD (-X) to meet wheel rim naturally
    const lShX = -0.96 - leftLift * 0.34;
    const lShY = -0.06 + steerFrac * 0.14;
    const lShZ = -0.18 - Math.max(0, leftLift) * 0.08 + Math.max(0, -leftLift) * 0.1;
    const lElbX = -0.82 - leftLift * 0.14;
    const lElbZ = 0.08 - steerFrac * 0.06;

    const rShX = -0.96 - rightLift * 0.34;
    const rShY = 0.06 + steerFrac * 0.14;
    const rShZ = 0.18 + Math.max(0, rightLift) * 0.08 - Math.max(0, -rightLift) * 0.1;
    const rElbX = -0.82 - rightLift * 0.14;
    const rElbZ = -0.08 - steerFrac * 0.06;

    return {
      torsoPosX: 0,
      torsoY: 0.52 + breathDrive,
      torsoRotX: -0.16, // Relaxed slight recline into car seat backrest
      torsoRotY: steerFrac * 0.08,
      torsoRotZ: -steerFrac * 0.055, // Subtle natural corner lean
      headRotX: 0.14 - pitch * 0.18, // Upright forward gaze through windshield
      headRotY: steerFrac * 0.22, // Glance gently into turns!
      headRotZ: steerFrac * 0.04,
      leftHipX: -1.48,
      rightHipX: -1.44,
      leftHipZ: 0.08,
      rightHipZ: -0.08,
      leftKneeX: 1.42, // Natural seated 80-85 deg bend onto footwell
      rightKneeX: 1.38,
      leftAnkleX: -0.2,
      rightAnkleX: -0.14,
      weaponPosX: 0,
      weaponPosY: 0.2,
      weaponPosZ: 0.0,
      weaponRotX: 0,
      weaponRotY: 0,
      weaponRotZ: 0,
      rightShoulderX: rShX,
      rightShoulderY: rShY,
      rightShoulderZ: rShZ,
      rightElbowX: rElbX,
      rightElbowZ: rElbZ,
      leftShoulderX: lShX,
      leftShoulderY: lShY,
      leftShoulderZ: lShZ,
      leftElbowX: lElbX,
      leftElbowZ: lElbZ,
    };
  }

  const moveBlend = clamp(speed / 3.2, 0, 1);
  const runBlend = clamp((speed - 3.6) / 3.2, 0, 1);
  const crouchBlend = input.sliding ? 0 : input.crouching ? 1 : 0;
  const isReloading = reloadT > 0.001 && reloadT < 0.999;

  const raisedAim = input.ads || input.firing;
  const blockedSprint = raisedAim || isReloading || input.sliding;
  const tac = blockedSprint ? 0 : input.superSprinting && moveBlend > 0.15 ? 1 : 0;
  const normalSprint = blockedSprint ? 0 : input.sprinting && moveBlend > 0.15 && tac === 0 ? 1 : 0;

  // Breathing cycle (subtle natural chest & shoulder rise when idle or holding ADS)
  const breathSpeed = raisedAim ? 1.5 : input.sprinting ? 4.2 : 1.85;
  const breath = Math.sin(time * breathSpeed + seed) * (raisedAim ? 0.006 : 0.011);

  // Subtle idle weight-shift and head micro-scan
  const idleFactor = (1 - moveBlend) * (input.sliding ? 0 : 1);
  const idleScanY = Math.sin(time * 0.72 + seed * 1.7) * 0.08 * idleFactor * (raisedAim ? 0.12 : 1);
  const idleSwayZ = Math.sin(time * 0.85 + seed * 0.9) * 0.012 * idleFactor;

  // --- Lower body: Legs & Pelvis Ground Contact ---
  const gaitAmp = moveBlend * lerp(0.88, 1.32, Math.max(normalSprint, tac * 1.05));
  const leftSample = sampleAnatomicalLeg(phase, gaitAmp, crouchBlend, Math.max(runBlend, normalSprint, tac));
  const rightSample = sampleAnatomicalLeg(phase + Math.PI, gaitAmp, crouchBlend, Math.max(runBlend, normalSprint, tac));

  let leftHipX = leftSample.hipX;
  let rightHipX = rightSample.hipX;
  let leftKneeX = leftSample.kneeX;
  let rightKneeX = rightSample.kneeX;
  let leftAnkleX = leftSample.ankleX;
  let rightAnkleX = rightSample.ankleX;
  let leftHipZ = 0;
  let rightHipZ = 0;

  // Subtle standing athletic stance offset when idle (feet slightly staggered for realism)
  if (moveBlend < 0.15 && !input.sliding) {
    const stanceF = 1 - moveBlend / 0.15;
    leftHipX += -0.07 * stanceF * (1 - crouchBlend * 0.3);
    rightHipX += 0.08 * stanceF * (1 - crouchBlend * 0.3);
    leftKneeX = Math.max(0, leftKneeX + 0.09 * stanceF * (1 - crouchBlend * 0.5));
    rightKneeX = Math.max(0, rightKneeX + 0.04 * stanceF * (1 - crouchBlend * 0.5));
    leftAnkleX += 0.02 * stanceF;
    rightAnkleX += -0.08 * stanceF;
    leftHipZ = 0.035 * stanceF;
    rightHipZ = -0.035 * stanceF;
  }

  // Natural grounded hip height computed from the lowest supporting leg (prevents floating/sinking!)
  const leftSupY = computeLegSupportHeight(leftHipX, leftKneeX);
  const rightSupY = computeLegSupportHeight(rightHipX, rightKneeX);
  let torsoY = Math.min(leftSupY, rightSupY);
  // Subtle natural gait bounce peak at mid-stance
  torsoY += Math.max(0, Math.sin(phase * 2)) * 0.022 * gaitAmp * (1 - crouchBlend * 0.5);
  torsoY = clamp(torsoY, 0.58, 0.90);

  // Subtle lateral strafe hip swing
  const strafeSin = Math.sin(strafe) * moveBlend;
  leftHipZ += strafeSin * Math.sin(phase) * 0.12;
  rightHipZ += strafeSin * Math.sin(phase) * 0.12;

  // --- Torso / Spine Dynamics ---
  let torsoRotX =
    0.04 + // Slight natural ready forward posture
    crouchBlend * 0.24 +
    (raisedAim ? 0.05 : 0) +
    normalSprint * 0.16 +
    tac * 0.26 +
    moveBlend * 0.04 -
    recoil * 0.04;
  const lean = input.sliding ? 0 : clamp(Number.isFinite(input.lean ?? 0) ? (input.lean ?? 0) : 0, -1, 1);
  // In +Z forward modelPivot, +X is character LEFT and -X is character RIGHT:
  // rotating around +Z by +rad tilts upper body toward -X (RIGHT), and shifting torsoPosX by -lean pushes spine right!
  const torsoPosX = -lean * 0.14;
  // Counter-rotation twist between swinging legs & shoulders
  let torsoRotY = Math.cos(phase) * (0.09 * moveBlend + 0.05 * tac);
  // Subtle bladed right-shoulder shooter stance when aiming (left shoulder swings forward toward handguard!)
  if (raisedAim) torsoRotY -= 0.2;
  let torsoRotZ = Math.sin(phase) * 0.032 * moveBlend + idleSwayZ - strafeSin * 0.07 + lean * 0.34;
  torsoY -= Math.abs(lean) * 0.035;

  // Override lower body + torso cleanly for tactical slide
  if (input.sliding) {
    leftHipX = -1.16;
    leftKneeX = 0.18;
    leftAnkleX = 0.22;
    rightHipX = 0.36;
    rightKneeX = 1.24;
    rightAnkleX = -0.25;
    leftHipZ = 0.04;
    rightHipZ = -0.05;
    torsoY = 0.51;
    torsoRotX = -0.44;
    torsoRotY = -0.18;
    torsoRotZ = -0.1;
  }

  // --- Upper Body Aim Pitch & Head Cheek-Weld ---
  // Note: inside +Z modelPivot, rotating around +X by NEGATIVE tilts nose/muzzle UP (+Y).
  const headPitch = -pitch * (raisedAim ? 0.62 : 0.72);
  const headRotX =
    headPitch +
    (raisedAim ? 0.13 : 0) + // Tuck chin gently down onto rifle buttstock
    (tac ? -0.14 : 0) - // Look forward while leaning into sprint
    crouchBlend * 0.16 + // Keep eyes on horizon while crouching forward
    (input.sliding ? 0.38 : 0) -
    recoil * 0.025;
  const headRotY =
    idleScanY -
    torsoRotY * (raisedAim ? 0.94 : 0.55); // Eyes lock dead-straight downrange despite bladed shoulders!
  const headRotZ = (raisedAim ? -0.12 : 0) + lean * 0.08; // Right cheek naturally leans onto AK stock + corner peek tilt!

  // --- Multi-Stage Reload Choreography ---
  let reloadDip = 0;
  let reloadCant = 0;
  let reloadHandDrop = 0;
  let reloadRack = 0;
  if (isReloading) {
    if (reloadT < 0.22) {
      const k = reloadT / 0.22;
      reloadDip = Math.sin(k * Math.PI * 0.5) * 0.12;
      reloadCant = Math.sin(k * Math.PI * 0.5) * 0.42;
      reloadHandDrop = k * 0.38;
    } else if (reloadT < 0.62) {
      const k = (reloadT - 0.22) / 0.4;
      reloadDip = 0.12;
      reloadCant = 0.42;
      reloadHandDrop = 0.38 + Math.sin(k * Math.PI) * 0.42;
    } else if (reloadT < 0.85) {
      const k = (reloadT - 0.62) / 0.23;
      reloadDip = 0.12 * (1 - k * 0.4);
      reloadCant = 0.42 * (1 - k * 0.5);
      reloadRack = Math.sin(k * Math.PI) * 0.32;
    } else {
      const k = (reloadT - 0.85) / 0.15;
      reloadDip = 0.07 * (1 - k);
      reloadCant = 0.21 * (1 - k);
    }
  }

  // --- Weapon Position & Orientation (TRUE EYE/CHEEK LEVEL when ADS or shooting!) ---
  const kind = input.weaponKind ?? 'rifle';
  const heavyOffY = kind === 'heavy_cannon' ? -0.055 : 0;
  const heavyOffX = kind === 'heavy_cannon' ? -0.025 : 0;

  // High chest low-ready (NOT waist/hip!) -> lifts sharply up to eye/cheek line on ADS/firing!
  const aimBlend = raisedAim ? 1 : 0;
  const baseGunX = lerp(-0.11, -0.095, aimBlend) + heavyOffX;
  // headGroup eyes sit at y≈0.785 in torsoGroup space; optic top = gunY + 0.062 -> 0.752 exact eye/cheek line!
  const baseGunY = lerp(0.545, 0.69, aimBlend) + heavyOffY;
  const baseGunZ = lerp(0.31, 0.275, aimBlend);

  const bobWalkX = Math.sin(phase) * (raisedAim ? 0.007 : 0.02) * moveBlend;
  const bobWalkY = Math.abs(Math.cos(phase)) * (raisedAim ? 0.006 : 0.018) * moveBlend + breath;
  const sprintBobY = Math.sin(phase * 2) * 0.026 * normalSprint;

  // Pitch weapon cleanly up/down along aim pitch (positive pitch -> negative X rotation)
  const weaponPitch = -pitch * (raisedAim ? 0.88 : 0.55) - recoil * 0.14;

  const weaponPosX = baseGunX + normalSprint * 0.09 - tac * 0.14 + bobWalkX;
  const weaponPosY =
    baseGunY -
    normalSprint * 0.09 +
    sprintBobY +
    tac * 0.06 +
    bobWalkY -
    reloadDip * 0.76 +
    recoil * 0.018;
  const weaponPosZ =
    baseGunZ +
    normalSprint * 0.04 -
    tac * 0.13 -
    recoil * 0.07 - // Crisp backward punch into shoulder!
    reloadRack * 0.04;

  const weaponRotX =
    weaponPitch +
    normalSprint * -0.18 -
    tac * 1.38 +
    reloadDip * 0.45 -
    reloadRack * 0.25;
  const weaponRotY =
    lerp(0.26, 0.21, aimBlend) + // Compensates bladed torso (-0.20) so barrel aims straight downrange!
    normalSprint * 0.48 +
    tac * 0.1 -
    reloadCant * 0.24;
  const weaponRotZ =
    (raisedAim ? 0.02 : 0) +
    normalSprint * 0.26 -
    tac * 0.2 +
    reloadCant * 0.66;

  // --- Exact 2-Bone FK Articulated Arms locking gloved hands onto pistol grip & handguard ---
  // Right hand sits squarely on pistol grip (raw error ~7mm at ADS!)
  const rShAdsX = -0.91 - pitch * 0.5 - recoil * 0.09;
  const rShIdleX = -0.43 - pitch * 0.34;
  const rShX =
    lerp(rShIdleX, rShAdsX, aimBlend) +
    normalSprint * 0.18 +
    tac * 1.32 +
    reloadDip * 0.48;
  const rShY = lerp(0.19, 0.38, aimBlend) - normalSprint * 0.22 - tac * 0.32;
  const rShZ = lerp(0.1, 0.05, aimBlend) + normalSprint * 0.12 - tac * 0.44 - reloadCant * 0.14;

  const rElbAdsX = -1.97 + pitch * 0.22 + recoil * 0.15;
  const rElbIdleX = -1.79 + pitch * 0.14;
  const rElbX = lerp(rElbIdleX, rElbAdsX, aimBlend) + normalSprint * 0.12 - tac * 0.15 + reloadDip * 0.2;
  const rElbZ = lerp(0.22, 0.13, aimBlend) + tac * 0.12;

  // Left arm reaches across forward shoulder onto handguard (raw error ~4mm at ADS!)
  const sprintPump = Math.cos(phase) * 0.78 * tac;
  const lShBaseX = lerp(-1.21 - pitch * 0.32, -1.44 - pitch * 0.48, aimBlend);
  const lShBaseY = lerp(-0.28, -0.12, aimBlend);
  const lShBaseZ = lerp(-0.6, -0.59, aimBlend);
  const lElbBaseX = lerp(-0.83, -0.79, aimBlend);
  const lElbBaseZ = lerp(0.11, -0.07, aimBlend);

  const lShX =
    lShBaseX * (1 - tac) +
    normalSprint * 0.22 +
    (-0.18 + sprintPump) * tac +
    reloadHandDrop * 0.52 -
    reloadRack * 0.22 -
    recoil * 0.06;
  const lShY = lShBaseY * (1 - tac) + normalSprint * 0.16 + reloadHandDrop * 0.18;
  const lShZ = lShBaseZ * (1 - tac) + 0.14 * tac + reloadHandDrop * 0.22;
  const lElbX =
    lElbBaseX * (1 - tac) -
    (0.45 + Math.max(0, -sprintPump) * 0.42) * tac -
    reloadHandDrop * 0.48 -
    reloadRack * 0.4 +
    recoil * 0.08;
  const lElbZ = lElbBaseZ * (1 - tac);

  return {
    torsoPosX,
    torsoY,
    torsoRotX,
    torsoRotY,
    torsoRotZ,
    headRotX,
    headRotY,
    headRotZ,
    leftHipX,
    rightHipX,
    leftHipZ,
    rightHipZ,
    leftKneeX,
    rightKneeX,
    leftAnkleX,
    rightAnkleX,
    weaponPosX,
    weaponPosY,
    weaponPosZ,
    weaponRotX,
    weaponRotY,
    weaponRotZ,
    rightShoulderX: rShX,
    rightShoulderY: rShY,
    rightShoulderZ: rShZ,
    rightElbowX: rElbX,
    rightElbowZ: rElbZ,
    leftShoulderX: lShX,
    leftShoulderY: lShY,
    leftShoulderZ: lShZ,
    leftElbowX: lElbX,
    leftElbowZ: lElbZ,
  };
}
