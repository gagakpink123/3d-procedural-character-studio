import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  computeBoneTestTargetPose,
  computeSkeletalAnimTargetPose,
  createNeutralSkeletalPose,
  dampSkeletalPose,
  hasNonZeroBoneTestPose,
} from './skeletalAnimator';
import { createZeroBoneTestPose } from './riggingTypes';

test('computeBoneTestTargetPose articulates head, face, multi-axis arms, wrists, legs, and ankles', () => {
  const sliders = createZeroBoneTestPose();
  sliders.headPitch = 30;
  sliders.chestPitch = 40;
  sliders.waistTwist = 30;
  sliders.eyesLookX = 25;
  sliders.mouthOpen = 35;
  sliders.shoulderLiftL = 45;
  sliders.shoulderLiftR = 45;
  sliders.elbowL = 60;
  sliders.wristPitchL = 45;
  sliders.hipSwingL = 45;
  sliders.kneeL = 60;
  sliders.anklePitchL = -30;

  assert.equal(hasNonZeroBoneTestPose(sliders), true);
  const pose = computeBoneTestTargetPose(sliders);

  assert.ok(pose.neck.x > 0.15 && pose.head.x > 0.25);
  assert.ok(pose.spine.x > 0.2 && pose.chest.x > 0.2);
  assert.ok(pose.spine.y > 0.2 && pose.chest.y > 0.2);
  assert.ok(pose.eyeL.y > 0.3 && pose.eyeR.y > 0.3);
  assert.ok(pose.mouth.x > 0.4);
  assert.ok(pose.shoulderL.z > 0.7 && pose.shoulderR.z < -0.7);
  assert.ok(pose.wristL.x < -0.7);
  assert.ok(pose.ankleL.x < -0.4);

  const forwardCheck = new THREE.Vector3(0, -1, 0).applyEuler(
    new THREE.Euler(pose.hipL.x, pose.hipL.y, pose.hipL.z),
  );
  assert.ok(forwardCheck.z > 0.5);

  const kneeCheck = new THREE.Vector3(0, -1, 0).applyEuler(
    new THREE.Euler(pose.kneeL.x, pose.kneeL.y, pose.kneeL.z),
  );
  assert.ok(kneeCheck.z < -0.5);
});

test('skeletal walk and run articulate full 17-bone hierarchy including waist, wrists, and ankles', () => {
  const walkPose = computeSkeletalAnimTargetPose('walk', Math.PI / 16, 0);
  assert.ok(walkPose.hipL.x * walkPose.hipR.x < 0);
  assert.ok(walkPose.hipL.x * walkPose.shoulderL.x < 0);
  assert.ok(walkPose.kneeL.x > 0 && walkPose.kneeR.x > 0);
  assert.ok(Math.abs(walkPose.hips.y) > 0.01);
  assert.ok(Math.abs(walkPose.chest.y) > 0.01);
  assert.ok(Math.abs(walkPose.wristL.x) > 0.01);
  assert.ok(Math.abs(walkPose.ankleL.x) > 0.01);

  const runPose = computeSkeletalAnimTargetPose('run', Math.PI / 27, 0);
  assert.ok(runPose.chest.x > walkPose.chest.x);
  assert.ok(Math.abs(runPose.elbowL.x) > Math.abs(walkPose.elbowL.x));
});

test('skeletal jump bends knees/ankles on anticipation and raises arms in air', () => {
  const crouch = computeSkeletalAnimTargetPose('jump', 0, 0.1);
  assert.ok(crouch.kneeL.x > 0.4 && crouch.chest.x > 0.05 && crouch.ankleL.x < -0.2);

  const air = computeSkeletalAnimTargetPose('jump', 0, 0.45);
  assert.ok(air.shoulderL.z > 0.3 && air.shoulderR.z < -0.3 && air.ankleL.x > 0.2);

  const current = createNeutralSkeletalPose();
  dampSkeletalPose(current, crouch, 20, 0.1);
  assert.ok(current.kneeL.x > 0.3);
});

test('skeletal gait bends forward-swinging elbow deeper and keeps mid-stance foot flat', () => {
  // At phase = pi/2 (cycleTime = (pi/2)/8), swing = +1: right arm swings forward, left arm swings back
  const walkPeak = computeSkeletalAnimTargetPose('walk', Math.PI / 16, 0);
  assert.ok(walkPeak.shoulderR.x < 0 && walkPeak.shoulderL.x > 0);
  assert.ok(Math.abs(walkPeak.elbowR.x) > Math.abs(walkPeak.elbowL.x));

  // At phase = pi (cycleTime = pi/8), swing = 0, cosPhase = -1: left foot is in mid-stance
  const midStance = computeSkeletalAnimTargetPose('walk', Math.PI / 8, 0);
  assert.ok(Math.abs(midStance.ankleL.x) < 0.05);
});
