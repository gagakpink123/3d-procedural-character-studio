import { damp } from './proceduralAnimator';
import type { BoneTestPoseDegrees, JointId } from './riggingTypes';
import type { AnimationState } from './types';

export interface BoneEuler {
  x: number;
  y: number;
  z: number;
}

export type SkeletalPoseMap = Record<JointId, BoneEuler>;

export function createNeutralSkeletalPose(): SkeletalPoseMap {
  return {
    hips: { x: 0, y: 0, z: 0 },
    spine: { x: 0, y: 0, z: 0 },
    chest: { x: 0, y: 0, z: 0 },
    neck: { x: 0, y: 0, z: 0 },
    head: { x: 0, y: 0, z: 0 },
    eyeL: { x: 0, y: 0, z: 0 },
    eyeR: { x: 0, y: 0, z: 0 },
    nose: { x: 0, y: 0, z: 0 },
    mouth: { x: 0, y: 0, z: 0 },
    earL: { x: 0, y: 0, z: 0 },
    earR: { x: 0, y: 0, z: 0 },
    shoulderL: { x: 0, y: 0, z: 0 },
    elbowL: { x: 0, y: 0, z: 0 },
    wristL: { x: 0, y: 0, z: 0 },
    shoulderR: { x: 0, y: 0, z: 0 },
    elbowR: { x: 0, y: 0, z: 0 },
    wristR: { x: 0, y: 0, z: 0 },
    hipL: { x: 0, y: 0, z: 0 },
    kneeL: { x: 0, y: 0, z: 0 },
    ankleL: { x: 0, y: 0, z: 0 },
    hipR: { x: 0, y: 0, z: 0 },
    kneeR: { x: 0, y: 0, z: 0 },
    ankleR: { x: 0, y: 0, z: 0 },
  };
}

const DEG2RAD = Math.PI / 180;

/**
 * Converts rich Bone Test UI sliders into 23-bone Euler targets (radians).
 */
export function computeBoneTestTargetPose(testPose: BoneTestPoseDegrees): SkeletalPoseMap {
  const pose = createNeutralSkeletalPose();

  // 1. Head & Face
  pose.neck.x = testPose.headPitch * DEG2RAD * 0.4;
  pose.head.x = testPose.headPitch * DEG2RAD * 0.6;
  pose.neck.y = testPose.headYaw * DEG2RAD * 0.4;
  pose.head.y = testPose.headYaw * DEG2RAD * 0.6;
  pose.neck.z = testPose.headRoll * DEG2RAD * 0.4;
  pose.head.z = testPose.headRoll * DEG2RAD * 0.6;

  // Eyes look
  const eyeX = testPose.eyesLookY * DEG2RAD;
  const eyeY = testPose.eyesLookX * DEG2RAD;
  pose.eyeL.x = eyeX;
  pose.eyeL.y = eyeY;
  pose.eyeR.x = eyeX;
  pose.eyeR.y = eyeY;

  // Mouth / Jaw opens down/forward
  pose.mouth.x = testPose.mouthOpen * DEG2RAD;

  // Nose twitch
  pose.nose.x = testPose.noseTwitch * DEG2RAD * 0.4;
  pose.nose.y = testPose.noseTwitch * DEG2RAD * 0.6;

  // Ears wiggle
  pose.earL.z = testPose.earsWiggle * DEG2RAD;
  pose.earR.z = -testPose.earsWiggle * DEG2RAD;

  // 2. Torso & Spine
  pose.spine.x = testPose.chestPitch * DEG2RAD * 0.45;
  pose.chest.x = testPose.chestPitch * DEG2RAD * 0.55;
  pose.spine.z = testPose.chestRoll * DEG2RAD * 0.45;
  pose.chest.z = testPose.chestRoll * DEG2RAD * 0.55;
  pose.spine.y = testPose.waistTwist * DEG2RAD * 0.5;
  pose.chest.y = testPose.waistTwist * DEG2RAD * 0.5;

  // 3. Left Arm (+X)
  pose.shoulderL.z = testPose.shoulderLiftL * DEG2RAD;
  pose.shoulderL.x = -testPose.shoulderSwingL * DEG2RAD;
  pose.elbowL.x = -testPose.elbowL * DEG2RAD;
  pose.wristL.x = -testPose.wristPitchL * DEG2RAD;
  pose.wristL.y = testPose.wristYawL * DEG2RAD;

  // 4. Right Arm (-X)
  pose.shoulderR.z = -testPose.shoulderLiftR * DEG2RAD;
  pose.shoulderR.x = -testPose.shoulderSwingR * DEG2RAD;
  pose.elbowR.x = -testPose.elbowR * DEG2RAD;
  pose.wristR.x = -testPose.wristPitchR * DEG2RAD;
  pose.wristR.y = -testPose.wristYawR * DEG2RAD;

  // 5. Left Leg (+X)
  pose.hipL.x = -testPose.hipSwingL * DEG2RAD;
  pose.hipL.z = testPose.hipSpreadL * DEG2RAD;
  pose.kneeL.x = testPose.kneeL * DEG2RAD;
  pose.ankleL.x = testPose.anklePitchL * DEG2RAD;

  // 6. Right Leg (-X)
  pose.hipR.x = -testPose.hipSwingR * DEG2RAD;
  pose.hipR.z = -testPose.hipSpreadR * DEG2RAD;
  pose.kneeR.x = testPose.kneeR * DEG2RAD;
  pose.ankleR.x = testPose.anklePitchR * DEG2RAD;

  return pose;
}

/**
 * Computes human-like 23-bone skeletal joint rotations for Idle, Walk, Run, Jump, and Action.
 */
export function computeSkeletalAnimTargetPose(
  activeState: AnimationState,
  cycleTime: number,
  oneShotProgress: number,
): SkeletalPoseMap {
  const pose = createNeutralSkeletalPose();

  switch (activeState) {
    case 'idle': {
      const breath = Math.sin(cycleTime * 2.4);
      const sway = Math.sin(cycleTime * 1.1);

      pose.hips.z = sway * 0.025;
      pose.spine.x = breath * 0.02;
      pose.chest.x = breath * 0.035;
      pose.neck.x = -breath * 0.025;
      pose.head.y = Math.sin(cycleTime * 0.85) * 0.065;
      pose.head.z = sway * 0.02;

      // Subtle living facial micro-motions
      const eyeLook = Math.sin(cycleTime * 0.7) * 0.08;
      pose.eyeL.y = eyeLook;
      pose.eyeR.y = eyeLook;
      pose.mouth.x = Math.max(0, Math.sin(cycleTime * 0.5) * 0.04);
      pose.earL.z = Math.sin(cycleTime * 1.5) * 0.025;
      pose.earR.z = -Math.sin(cycleTime * 1.5) * 0.025;

      // Limb Micro-Kinematics: Gentle carrying angle, breathing pulse, and weight shift
      pose.shoulderL.z = -0.04 + breath * 0.025;
      pose.shoulderR.z = 0.04 - breath * 0.025;
      pose.elbowL.x = -0.14 + breath * 0.03;
      pose.elbowR.x = -0.14 + breath * 0.03;
      pose.elbowL.z = -0.03;
      pose.elbowR.z = 0.03;

      pose.wristL.x = breath * 0.035;
      pose.wristR.x = breath * 0.035;
      pose.wristL.y = sway * 0.045;
      pose.wristR.y = -sway * 0.045;
      pose.wristL.z = 0.04 * sway;
      pose.wristR.z = 0.04 * sway;

      // Subtle living stance knee cushion and ankle balance
      pose.kneeL.x = 0.05 + sway * 0.025;
      pose.kneeR.x = 0.05 - sway * 0.025;
      pose.ankleL.z = -sway * 0.015;
      pose.ankleR.z = -sway * 0.015;
      pose.ankleL.y = 0.05;
      pose.ankleR.y = -0.05;
      break;
    }

    case 'walk': {
      const freq = 8.0;
      const phase = cycleTime * freq;
      const swing = Math.sin(phase);
      const cosPhase = Math.cos(phase);

      pose.hips.y = swing * 0.08;
      pose.hips.z = cosPhase * 0.035;

      pose.spine.x = 0.04;
      pose.chest.x = 0.05;
      pose.spine.y = -swing * 0.06;
      pose.chest.y = -swing * 0.08;
      pose.head.y = swing * 0.06;

      // Facial expression while walking
      pose.mouth.x = 0.05;
      pose.eyeL.x = -0.02;
      pose.eyeR.x = -0.02;

      // Dynamic Leg & Limb Kinematics
      pose.hipL.x = -swing * 0.52;
      pose.hipR.x = swing * 0.52;

      // Knees: Dynamic swing-phase flexion (~42° max bend) + stance cushion
      const swingKneeL = Math.max(0, -swing);
      const swingKneeR = Math.max(0, swing);
      pose.kneeL.x = swingKneeL * 0.72 + 0.08 + Math.max(0, swing) * 0.09;
      pose.kneeR.x = swingKneeR * 0.72 + 0.08 + Math.max(0, -swing) * 0.09;
      pose.kneeL.y = swing * 0.02;
      pose.kneeR.y = -swing * 0.02;

      // Ankles: Heel-strike dorsiflexion, flat mid-stance, toe-off push, swing clearance
      pose.ankleL.x =
        -Math.max(0, cosPhase) * 0.24 - Math.max(0, swing) * 0.14 + swingKneeL * 0.22;
      pose.ankleR.x =
        -Math.max(0, -cosPhase) * 0.24 - Math.max(0, -swing) * 0.14 + swingKneeR * 0.22;
      pose.ankleL.z = cosPhase * 0.03 - 0.02;
      pose.ankleR.z = -cosPhase * 0.03 + 0.02;
      pose.ankleL.y = 0.06;
      pose.ankleR.y = -0.06;

      // Arm, Elbow & Wrist Kinematics (left arm drives forward when swing < 0)
      pose.shoulderL.x = swing * 0.42;
      pose.shoulderR.x = -swing * 0.42;

      // Elbows: Dynamic flexion increases on forward drive with subtle forearm pronation
      pose.elbowL.x = -0.22 - Math.max(0, -swing) * 0.38 - Math.max(0, swing) * 0.1;
      pose.elbowR.x = -0.22 - Math.max(0, swing) * 0.38 - Math.max(0, -swing) * 0.1;
      pose.elbowL.y = -swing * 0.08;
      pose.elbowR.y = swing * 0.08;
      pose.elbowL.z = -0.04;
      pose.elbowR.z = 0.04;

      // Wrists: Dynamic inertia lag (spring follow-through) 90° behind arm swing
      pose.wristL.x = cosPhase * 0.22 - 0.08;
      pose.wristR.x = -cosPhase * 0.22 - 0.08;
      pose.wristL.y = -swing * 0.07;
      pose.wristR.y = swing * 0.07;
      pose.wristL.z = cosPhase * 0.05;
      pose.wristR.z = -cosPhase * 0.05;
      break;
    }

    case 'run': {
      const freq = 13.5;
      const phase = cycleTime * freq;
      const swing = Math.sin(phase);
      const cosPhase = Math.cos(phase);

      pose.hips.y = swing * 0.13;
      pose.hips.z = cosPhase * 0.05;
      pose.spine.x = 0.1;
      pose.chest.x = 0.14;
      pose.spine.y = -swing * 0.1;
      pose.chest.y = -swing * 0.12;
      pose.head.x = -0.15;

      // Parted mouth & determined eyes
      pose.mouth.x = 0.12;
      pose.eyeL.x = -0.04;
      pose.eyeR.x = -0.04;

      // Dynamic High-Speed Leg Kinematics
      pose.hipL.x = -swing * 0.85;
      pose.hipR.x = swing * 0.85;

      // Knees: Athletic high-knee dynamic lift (~72° bend on swing)
      const swingKneeL = Math.max(0, -swing);
      const swingKneeR = Math.max(0, swing);
      pose.kneeL.x = swingKneeL * 1.25 + 0.16 + Math.max(0, swing) * 0.12;
      pose.kneeR.x = swingKneeR * 1.25 + 0.16 + Math.max(0, -swing) * 0.12;
      pose.kneeL.y = swing * 0.03;
      pose.kneeR.y = -swing * 0.03;

      // Ankles: Forceful plantarflexion spring on push-off and clearance on swing
      pose.ankleL.x =
        -Math.max(0, cosPhase) * 0.35 - Math.max(0, swing) * 0.18 + swingKneeL * 0.32;
      pose.ankleR.x =
        -Math.max(0, -cosPhase) * 0.35 - Math.max(0, -swing) * 0.18 + swingKneeR * 0.32;
      pose.ankleL.z = cosPhase * 0.05;
      pose.ankleR.z = -cosPhase * 0.05;

      // Arms: Energetic athletic runner arm pumping (left arm drives forward when swing < 0)
      pose.shoulderL.x = swing * 0.78;
      pose.shoulderR.x = -swing * 0.78;
      pose.shoulderL.z = -0.08;
      pose.shoulderR.z = 0.08;

      // Elbows: Deep dynamic flex on forward drive, tight to body with inward rotation
      pose.elbowL.x = -0.88 - Math.max(0, -swing) * 0.35;
      pose.elbowR.x = -0.88 - Math.max(0, swing) * 0.35;
      pose.elbowL.y = -swing * 0.14;
      pose.elbowR.y = swing * 0.14;
      pose.elbowL.z = -0.06;
      pose.elbowR.z = 0.06;

      // Wrists: Firm dynamic wrist snap trailing forearm momentum
      pose.wristL.x = cosPhase * 0.32 - 0.12;
      pose.wristR.x = -cosPhase * 0.32 - 0.12;
      pose.wristL.y = -swing * 0.12;
      pose.wristR.y = swing * 0.12;
      pose.wristL.z = cosPhase * 0.08;
      pose.wristR.z = -cosPhase * 0.08;
      break;
    }

    case 'jump': {
      const u = Math.max(0, Math.min(1, oneShotProgress));
      if (u < 0.14) {
        // Phase 1: Deep Anticipation Squat & Arm Cock
        const p = u / 0.14;
        pose.spine.x = 0.14 * p;
        pose.chest.x = 0.16 * p;
        pose.hipL.x = -0.48 * p;
        pose.hipR.x = -0.48 * p;
        pose.kneeL.x = 0.95 * p;
        pose.kneeR.x = 0.95 * p;
        pose.ankleL.x = -0.52 * p;
        pose.ankleR.x = -0.52 * p;
        pose.shoulderL.x = 0.52 * p;
        pose.shoulderR.x = 0.52 * p;
        pose.elbowL.x = -0.55 * p;
        pose.elbowR.x = -0.55 * p;
        pose.wristL.x = -0.32 * p;
        pose.wristR.x = -0.32 * p;
        pose.mouth.x = 0.18 * p;
      } else if (u < 0.77) {
        // Phase 2: Explosive Launch, Aerial Tuck, and Arm Splay Balance
        const air = (u - 0.14) / (0.77 - 0.14);
        const arc = Math.sin(air * Math.PI);
        pose.spine.x = -0.04 * arc;
        pose.chest.x = -0.05 * arc;
        pose.head.x = -0.1 * arc;
        pose.shoulderL.z = 0.68 * arc;
        pose.shoulderR.z = -0.68 * arc;
        pose.shoulderL.x = -0.35 * arc;
        pose.shoulderR.x = -0.35 * arc;
        pose.elbowL.x = -0.42;
        pose.elbowR.x = -0.42;
        pose.elbowL.y = 0.15 * arc;
        pose.elbowR.y = -0.15 * arc;
        pose.wristL.x = -0.3 * arc;
        pose.wristR.x = -0.3 * arc;
        pose.wristL.z = 0.35 * arc;
        pose.wristR.z = -0.35 * arc;

        pose.hipL.x = -0.38 * arc;
        pose.hipR.x = -0.28 * arc;
        pose.kneeL.x = 0.78 * arc;
        pose.kneeR.x = 0.58 * arc;
        pose.kneeL.y = 0.08 * arc;
        pose.kneeR.y = -0.08 * arc;
        // Gymnast pointed toes (plantarflexion)
        pose.ankleL.x = 0.52 * arc;
        pose.ankleR.x = 0.44 * arc;
        pose.mouth.x = 0.22 * arc;
      } else {
        // Phase 3: Impact Cushion Absorption and Recovery
        const land = (u - 0.77) / (1 - 0.77);
        const impact = Math.sin(land * Math.PI);
        pose.spine.x = 0.14 * impact;
        pose.chest.x = 0.16 * impact;
        pose.hipL.x = -0.45 * impact;
        pose.hipR.x = -0.45 * impact;
        pose.kneeL.x = 0.88 * impact;
        pose.kneeR.x = 0.88 * impact;
        pose.ankleL.x = -0.44 * impact;
        pose.ankleR.x = -0.44 * impact;
        pose.shoulderL.z = 0.22 * impact;
        pose.shoulderR.z = -0.22 * impact;
        pose.elbowL.x = -0.35 * impact;
        pose.elbowR.x = -0.35 * impact;
        pose.wristL.x = 0.18 * impact;
        pose.wristR.x = 0.18 * impact;
      }
      break;
    }

    case 'action': {
      // Dynamic Martial Arts Spin Strike: Deep pivot knee, dynamic kick snap & elbow-wrist strike
      const u = Math.max(0, Math.min(1, oneShotProgress));
      const flare = Math.sin(u * Math.PI);
      pose.spine.x = 0.08 * flare;
      pose.chest.x = 0.1 * flare;
      pose.chest.y = 0.32 * flare;

      // Lead arm drives across chest in tactical elbow-strike with wrist whip
      pose.shoulderL.z = 0.85 * flare;
      pose.shoulderR.z = -0.75 * flare;
      pose.shoulderL.x = -0.35 * flare;
      pose.elbowL.x = -1.15 * flare;
      pose.elbowL.y = 0.45 * flare;
      pose.wristL.x = -0.45 * flare;
      pose.wristL.y = 0.35 * flare;
      pose.wristL.z = 0.25 * flare;

      // Trailing guard arm
      pose.elbowR.x = -0.75 * flare;
      pose.wristR.z = -0.35 * flare;

      // Supporting pivot leg bends deep for balance; kicking leg snaps forward
      pose.hipR.x = -0.38 * flare;
      pose.kneeR.x = 0.65 * flare;
      pose.ankleR.x = -0.25 * flare;

      pose.hipL.x = -0.55 * flare;
      pose.kneeL.x = 0.15 * flare;
      pose.ankleL.x = 0.55 * flare;
      pose.mouth.x = 0.25 * flare;
      break;
    }
  }

  return pose;
}

/**
 * Smoothly interpolates current skeletal Euler angles toward target pose.
 */
export function dampSkeletalPose(
  current: SkeletalPoseMap,
  target: SkeletalPoseMap,
  lambda: number,
  dt: number,
): void {
  const keys = Object.keys(current) as JointId[];
  for (const k of keys) {
    current[k].x = damp(current[k].x, target[k].x, lambda, dt);
    current[k].y = damp(current[k].y, target[k].y, lambda, dt);
    current[k].z = damp(current[k].z, target[k].z, lambda, dt);
  }
}

export function hasNonZeroBoneTestPose(pose: BoneTestPoseDegrees): boolean {
  return (
    pose.headPitch !== 0 ||
    pose.headYaw !== 0 ||
    pose.headRoll !== 0 ||
    pose.eyesLookX !== 0 ||
    pose.eyesLookY !== 0 ||
    pose.mouthOpen !== 0 ||
    pose.noseTwitch !== 0 ||
    pose.earsWiggle !== 0 ||
    pose.chestPitch !== 0 ||
    pose.chestRoll !== 0 ||
    pose.waistTwist !== 0 ||
    pose.shoulderLiftL !== 0 ||
    pose.shoulderLiftR !== 0 ||
    pose.shoulderSwingL !== 0 ||
    pose.shoulderSwingR !== 0 ||
    pose.elbowL !== 0 ||
    pose.elbowR !== 0 ||
    pose.wristPitchL !== 0 ||
    pose.wristPitchR !== 0 ||
    pose.wristYawL !== 0 ||
    pose.wristYawR !== 0 ||
    pose.hipSwingL !== 0 ||
    pose.hipSwingR !== 0 ||
    pose.hipSpreadL !== 0 ||
    pose.hipSpreadR !== 0 ||
    pose.kneeL !== 0 ||
    pose.kneeR !== 0 ||
    pose.anklePitchL !== 0 ||
    pose.anklePitchR !== 0
  );
}

/**
 * Lowers arms naturally during runtime animations when a 3D model was rigged in T-Pose or wide A-Pose.
 */
export function compensateBindPoseArmElevation(
  pose: SkeletalPoseMap,
  armRestElevationRad: number,
): void {
  if (armRestElevationRad < 0.45) return;
  const dropRad = Math.min(1.45, Math.max(0, armRestElevationRad - 0.18));
  pose.shoulderL.z -= dropRad;
  pose.shoulderR.z += dropRad;
}
