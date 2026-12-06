import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTION_DURATION,
  ARENA_RADIUS,
  JUMP_DURATION,
  computeWorldMovementVector,
  createInitialAnimatorState,
  stepProceduralAnimator,
  triggerAnimationState,
} from './proceduralAnimator';

const zeroInput = { strafe: 0, forward: 0, sprint: false };

test('idle breathing oscillates Y scale subtly within 2-3% and preserves volume', () => {
  const state = createInitialAnimatorState();
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < 120; i++) {
    const active = stepProceduralAnimator(state, 1 / 60, zeroInput, 0, -1);
    assert.equal(active, 'idle');
    minY = Math.min(minY, state.pose.scaleY);
    maxY = Math.max(maxY, state.pose.scaleY);
    const vol = state.pose.scaleX * state.pose.scaleY * state.pose.scaleZ;
    assert.ok(Math.abs(vol - 1) < 0.03, `Expected volume ~1, got ${vol}`);
  }

  assert.ok(maxY > 1.01 && maxY < 1.04, `Expected gentle idle inhale > 1.01, got ${maxY}`);
  assert.ok(minY < 0.99 && minY > 0.96, `Expected gentle idle exhale < 0.99, got ${minY}`);
});

test('camera-relative movement maps forward/strafe to world XZ cleanly', () => {
  // Camera facing -Z: forward = (0, -1), right = (1, 0)
  const fwd = computeWorldMovementVector({ strafe: 0, forward: 1 }, 0, -1);
  assert.ok(Math.abs(fwd.x) < 1e-6 && Math.abs(fwd.z + 1) < 1e-6);

  const right = computeWorldMovementVector({ strafe: 1, forward: 0 }, 0, -1);
  assert.ok(Math.abs(right.x - 1) < 1e-6 && Math.abs(right.z) < 1e-6);

  // Diagonal input is normalized to unit magnitude <= 1
  const diag = computeWorldMovementVector({ strafe: 1, forward: 1 }, 0, -1);
  assert.ok(Math.abs(diag.magnitude - 1) < 1e-6);
});

test('walk and run states translate character, clamp to arena, and run leans deeper than walk', () => {
  const walkState = createInitialAnimatorState();
  const runState = createInitialAnimatorState();

  for (let i = 0; i < 40; i++) {
    stepProceduralAnimator(walkState, 1 / 60, { strafe: 0, forward: 1, sprint: false }, 0, -1);
    stepProceduralAnimator(runState, 1 / 60, { strafe: 0, forward: 1, sprint: true }, 0, -1);
  }

  assert.equal(walkState.activeState, 'walk');
  assert.equal(runState.activeState, 'run');
  assert.ok(runState.pose.worldZ < walkState.pose.worldZ, 'Run should cover more distance than walk');
  assert.ok(runState.pose.pitchX > walkState.pose.pitchX, 'Run should lean forward deeper than walk');

  // Long run should clamp inside ARENA_RADIUS
  for (let i = 0; i < 300; i++) {
    stepProceduralAnimator(runState, 1 / 60, { strafe: 0, forward: 1, sprint: true }, 0, -1);
  }
  const dist = Math.hypot(runState.pose.worldX, runState.pose.worldZ);
  assert.ok(dist <= ARENA_RADIUS + 1e-4, `Expected clamped radius <= ${ARENA_RADIUS}, got ${dist}`);
});

test('jump transitions through anticipation squat, vertical stretch arc, landing squash, and returns to idle', () => {
  const state = createInitialAnimatorState();
  triggerAnimationState(state, 'jump');

  // Anticipation squat (~0.07s)
  for (let i = 0; i < 4; i++) {
    stepProceduralAnimator(state, 1 / 60, zeroInput, 0, -1);
  }
  assert.equal(state.activeState, 'jump');
  assert.ok(state.pose.scaleY < 0.96, `Expected squat during anticipation, got ${state.pose.scaleY}`);

  // Airborne peak (~0.40s)
  let peakJumpY = 0;
  for (let i = 0; i < 24; i++) {
    stepProceduralAnimator(state, 1 / 60, zeroInput, 0, -1);
    peakJumpY = Math.max(peakJumpY, state.pose.jumpY);
  }
  assert.ok(peakJumpY > 0.8, `Expected airborne jump height > 0.8, got ${peakJumpY}`);

  // Finish jump duration
  const remainingSteps = Math.ceil((JUMP_DURATION - 28 / 60) * 60) + 5;
  for (let i = 0; i < remainingSteps; i++) {
    stepProceduralAnimator(state, 1 / 60, zeroInput, 0, -1);
  }
  assert.equal(state.activeState, 'idle');
});

test('action performs a full 360 degree spin attack with energy hop and settles back', () => {
  const state = createInitialAnimatorState();
  triggerAnimationState(state, 'action');

  let maxSpin = 0;
  let maxHop = 0;
  const steps = Math.floor(ACTION_DURATION * 60);
  for (let i = 0; i < steps - 1; i++) {
    const active = stepProceduralAnimator(state, 1 / 60, zeroInput, 0, -1);
    assert.equal(active, 'action');
    maxSpin = Math.max(maxSpin, state.pose.spinYaw);
    maxHop = Math.max(maxHop, state.pose.jumpY);
  }

  assert.ok(maxSpin > Math.PI * 1.85, `Expected spin near 2*PI, got ${maxSpin}`);
  assert.ok(maxHop > 0.25, `Expected energy hop > 0.25, got ${maxHop}`);

  // Complete action
  for (let i = 0; i < 10; i++) {
    stepProceduralAnimator(state, 1 / 60, zeroInput, 0, -1);
  }
  assert.equal(state.activeState, 'idle');
});
