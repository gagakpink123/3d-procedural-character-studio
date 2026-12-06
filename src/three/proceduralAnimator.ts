import type { AnimationState, CharacterInputState } from './types';

export interface ProceduralRigPose {
  /** World X position in studio arena */
  worldX: number;
  /** World Z position in studio arena */
  worldZ: number;
  /** Facing yaw angle (radians, 0 = facing +Z toward default camera) */
  facingYaw: number;
  /** Vertical displacement of pivotGroup (jump / energy hop) */
  jumpY: number;
  /** Additional Y rotation on pivotGroup (360 spin attack) */
  spinYaw: number;
  /** Squash & stretch scale applied at feet pivot (y = 0) */
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  /** Step bounce offset applied to tiltGroup */
  bounceY: number;
  /** Forward/backward pitch (radians) */
  pitchX: number;
  /** Left/right roll sway (radians) */
  rollZ: number;
  /** Subtle torso yaw twist during walk/run */
  twistY: number;
  /** Contact shadow scale multiplier */
  shadowScale: number;
  /** Contact shadow opacity */
  shadowOpacity: number;
}

export interface ProceduralAnimatorState {
  activeState: AnimationState;
  /** Demo override when user clicks Idle/Walk/Run in UI bar without pressing movement keys */
  lockedState: 'idle' | 'walk' | 'run' | null;
  /** Elapsed time for continuous cycles (idle, walk, run) */
  cycleTime: number;
  /** Elapsed time inside timed one-shot actions (jump, action) */
  oneShotTime: number;
  /** Current smoothed pose */
  pose: ProceduralRigPose;
}

export const ARENA_RADIUS = 6.5;
export const WALK_SPEED = 2.6;
export const RUN_SPEED = 5.0;
export const JUMP_DURATION = 0.88;
export const ACTION_DURATION = 0.62;

export function createInitialAnimatorState(): ProceduralAnimatorState {
  return {
    activeState: 'idle',
    lockedState: null,
    cycleTime: 0,
    oneShotTime: 0,
    pose: {
      worldX: 0,
      worldZ: 0,
      facingYaw: 0,
      jumpY: 0,
      spinYaw: 0,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
      bounceY: 0,
      pitchX: 0,
      rollZ: 0,
      twistY: 0,
      shadowScale: 1,
      shadowOpacity: 0.16,
    },
  };
}

/**
 * Exponential frame-rate independent damping.
 */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/**
 * Shortest-arc angular damping in radians.
 */
export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

/**
 * Projects camera-relative 2D input (strafe, forward) onto world XZ movement vector.
 * cameraForwardXZ does not need to be normalized; if near-zero it defaults to (0, -1).
 */
export function computeWorldMovementVector(
  input: Pick<CharacterInputState, 'strafe' | 'forward'>,
  cameraForwardX: number,
  cameraForwardZ: number,
): { x: number; z: number; magnitude: number } {
  const len = Math.hypot(cameraForwardX, cameraForwardZ);
  const fx = len > 1e-5 ? cameraForwardX / len : 0;
  const fz = len > 1e-5 ? cameraForwardZ / len : -1;

  // Right vector in Three.js Y-up right-handed space: forward x up(0,1,0) = (-fz, fx)
  const rx = -fz;
  const rz = fx;

  let wx = fx * input.forward + rx * input.strafe;
  let wz = fz * input.forward + rz * input.strafe;

  const rawMag = Math.hypot(wx, wz);
  if (rawMag > 1e-5) {
    const clampedMag = Math.min(rawMag, 1);
    wx = (wx / rawMag) * clampedMag;
    wz = (wz / rawMag) * clampedMag;
    return { x: wx, z: wz, magnitude: clampedMag };
  }

  return { x: 0, z: 0, magnitude: 0 };
}

/**
 * Trigger a state explicitly from the UI bar or discrete key (Space / E).
 */
export function triggerAnimationState(
  state: ProceduralAnimatorState,
  requested: AnimationState,
): void {
  if (requested === 'jump') {
    if (state.activeState !== 'jump') {
      state.activeState = 'jump';
      state.oneShotTime = 0;
    }
    return;
  }

  if (requested === 'action') {
    if (state.activeState !== 'action') {
      state.activeState = 'action';
      state.oneShotTime = 0;
      state.pose.spinYaw = 0;
    }
    return;
  }

  // Locomotion / Idle manual selection from bottom bar
  state.lockedState = requested === 'idle' ? null : requested;
  if (state.activeState !== 'jump' && state.activeState !== 'action') {
    state.activeState = requested;
  }
}

/**
 * Advance procedural animation and movement by delta seconds.
 * Returns the updated activeState so UI can sync when state changes.
 */
export function stepProceduralAnimator(
  state: ProceduralAnimatorState,
  dtRaw: number,
  input: CharacterInputState,
  cameraForwardX: number,
  cameraForwardZ: number,
): AnimationState {
  const dt = Math.min(Math.max(dtRaw, 0), 0.05);
  state.cycleTime += dt;

  const moveVec = computeWorldMovementVector(input, cameraForwardX, cameraForwardZ);
  const isMoving = moveVec.magnitude > 0.08;

  // Live movement overrides idle/walk/run UI lock so keyboard & joystick always feel immediate
  if (isMoving) {
    state.lockedState = null;
  }

  // Determine target locomotion state when not inside a one-shot
  const locomotionState: 'idle' | 'walk' | 'run' = isMoving
    ? input.sprint
      ? 'run'
      : 'walk'
    : state.lockedState ?? 'idle';

  // Manage one-shot timers (Jump, Action)
  if (state.activeState === 'jump') {
    state.oneShotTime += dt;
    if (state.oneShotTime >= JUMP_DURATION) {
      state.activeState = locomotionState;
      state.oneShotTime = 0;
    }
  } else if (state.activeState === 'action') {
    state.oneShotTime += dt;
    if (state.oneShotTime >= ACTION_DURATION) {
      state.activeState = locomotionState;
      state.oneShotTime = 0;
      state.pose.spinYaw = 0;
    }
  } else {
    state.activeState = locomotionState;
  }

  // Integrate world arena translation & facing yaw when moving
  if (isMoving) {
    const speed =
      state.activeState === 'run' || (state.activeState === 'jump' && input.sprint)
        ? RUN_SPEED
        : WALK_SPEED;
    state.pose.worldX += moveVec.x * speed * dt;
    state.pose.worldZ += moveVec.z * speed * dt;

    // Softly clamp within studio arena radius
    const dist = Math.hypot(state.pose.worldX, state.pose.worldZ);
    if (dist > ARENA_RADIUS) {
      const k = ARENA_RADIUS / dist;
      state.pose.worldX *= k;
      state.pose.worldZ *= k;
    }

    const targetYaw = Math.atan2(moveVec.x, moveVec.z);
    state.pose.facingYaw = dampAngle(state.pose.facingYaw, targetYaw, 14, dt);
  }

  // Compute procedural target kinematics for the active state
  const t = state.cycleTime;
  let targetJumpY = 0;
  let targetSpinYaw = 0;
  let targetScaleY = 1;
  let targetBounceY = 0;
  let targetPitchX = 0;
  let targetRollZ = 0;
  let targetTwistY = 0;
  let lerpSpeed = 14;

  switch (state.activeState) {
    case 'idle': {
      // Gentle breathing (2.5% vertical scale), subtle side sway
      targetScaleY = 1 + Math.sin(t * 2.4) * 0.025;
      targetRollZ = Math.sin(t * 1.2) * 0.025;
      targetPitchX = Math.sin(t * 2.4 - 0.4) * 0.015;
      lerpSpeed = 10;
      break;
    }
    case 'walk': {
      const freq = 8.0;
      const stepWave = Math.sin(t * freq);
      targetBounceY = Math.abs(stepWave) * 0.095;
      targetRollZ = stepWave * 0.085;
      targetPitchX = 0.12 + Math.sin(t * freq * 2) * 0.02;
      targetTwistY = Math.cos(t * freq) * 0.065;
      // Subtle compression at foot contact
      targetScaleY = 0.98 + Math.abs(stepWave) * 0.035;
      lerpSpeed = 16;
      break;
    }
    case 'run': {
      const freq = 13.5;
      const stepWave = Math.sin(t * freq);
      const doubleWave = Math.sin(t * freq * 2);
      targetBounceY = Math.abs(stepWave) * 0.22;
      targetPitchX = 0.28 + doubleWave * 0.035;
      targetRollZ = stepWave * 0.13;
      targetTwistY = Math.cos(t * freq) * 0.1;
      // Dynamic squash & stretch on each stride
      targetScaleY = 0.93 + Math.abs(stepWave) * 0.15;
      lerpSpeed = 20;
      break;
    }
    case 'jump': {
      const u = Math.min(state.oneShotTime / JUMP_DURATION, 1);
      // Phase 1 (0..0.14): Anticipation squat
      // Phase 2 (0.14..0.77): Launch & airborne arc
      // Phase 3 (0.77..1.0): Landing squash & recovery
      if (u < 0.14) {
        const p = u / 0.14;
        const ease = Math.sin(p * Math.PI * 0.5);
        targetScaleY = 1 - 0.22 * ease;
        targetPitchX = 0.18 * ease;
        targetJumpY = 0;
        lerpSpeed = 28;
      } else if (u < 0.77) {
        const air = (u - 0.14) / (0.77 - 0.14);
        const peak = 1.32;
        targetJumpY = 4 * peak * air * (1 - air);
        // Stretch most strongly during ascent & descent, settle slightly near apex
        const verticalVelocityNorm = Math.abs(1 - 2 * air);
        targetScaleY = 1.04 + verticalVelocityNorm * 0.15;
        targetPitchX = -0.1 * (1 - air) + 0.14 * air;
        lerpSpeed = 26;
      } else {
        const land = (u - 0.77) / (1 - 0.77);
        const impact = Math.sin(land * Math.PI);
        targetJumpY = 0;
        targetScaleY = 1 - 0.2 * impact;
        targetPitchX = 0.15 * impact;
        lerpSpeed = 28;
      }
      break;
    }
    case 'action': {
      // Spin Attack: rapid 360° spin in place with upward energy hop
      const u = Math.min(state.oneShotTime / ACTION_DURATION, 1);
      // Cubic ease-in-out for crisp 360 rotation
      const spinEase = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      targetSpinYaw = spinEase * Math.PI * 2;
      const hop = Math.sin(u * Math.PI);
      targetJumpY = hop * 0.45;
      targetScaleY = 1 + hop * 0.11 - (u > 0.85 ? (1 - u) * 0.4 : 0);
      targetPitchX = hop * 0.2;
      targetRollZ = Math.sin(u * Math.PI * 2) * 0.14;
      lerpSpeed = 30;
      break;
    }
  }

  // Volume-preserving inverse XZ scale: scaleX = scaleZ = 1 / sqrt(scaleY)
  const clampedScaleY = Math.max(0.72, Math.min(1.28, targetScaleY));
  const targetScaleXZ = 1 / Math.sqrt(clampedScaleY);

  const p = state.pose;
  p.jumpY = damp(p.jumpY, targetJumpY, lerpSpeed, dt);
  // Spin yaw tracks directly during action for crisp 360° arc, damps back to 0 outside
  if (state.activeState === 'action') {
    p.spinYaw = targetSpinYaw;
  } else {
    p.spinYaw = damp(p.spinYaw, 0, 16, dt);
  }
  p.scaleY = damp(p.scaleY, clampedScaleY, lerpSpeed, dt);
  p.scaleX = damp(p.scaleX, targetScaleXZ, lerpSpeed, dt);
  p.scaleZ = damp(p.scaleZ, targetScaleXZ, lerpSpeed, dt);
  p.bounceY = damp(p.bounceY, targetBounceY, lerpSpeed, dt);
  p.pitchX = damp(p.pitchX, targetPitchX, lerpSpeed, dt);
  p.rollZ = damp(p.rollZ, targetRollZ, lerpSpeed, dt);
  p.twistY = damp(p.twistY, targetTwistY, lerpSpeed, dt);

  const elevation = Math.max(0, p.jumpY + p.bounceY * 0.5);
  p.shadowScale = Math.max(0.45, 1 - elevation * 0.28);
  p.shadowOpacity = Math.max(0.05, 0.16 * (1 - elevation * 0.45));

  return state.activeState;
}
