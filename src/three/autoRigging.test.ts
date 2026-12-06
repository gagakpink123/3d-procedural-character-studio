import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  analyzeCharacterAnatomy,
  buildBoneSegments,
  buildSkinnedRigFromStaticGroup,
  computeAutoJointPositions,
  computeVertexSkinWeights,
  getMirroredJointUpdate,
} from './autoRigging';
import {
  compensateBindPoseArmElevation,
  computeSkeletalAnimTargetPose,
} from './skeletalAnimator';
import { createChibiFallbackCharacter } from './chibiFallback';
import { normalizeModelToFeetPivot } from './modelUtils';
import {
  applyJointRedo,
  applyJointUndo,
  applyMultiJointDelta,
  computeCameraPresetPose,
  createSphericalCameraTransition,
  popJointSnapshot,
  pushJointSnapshot,
  sampleSphericalCameraTransition,
  toggleJointSelection,
} from './riggingHistory';

test('computeAutoJointPositions places all 23 anatomical and facial joints proportionally', () => {
  const joints = computeAutoJointPositions({ x: -0.6, y: 0, z: -0.4 }, { x: 0.6, y: 2.0, z: 0.4 });

  assert.equal(Object.keys(joints).length, 23);
  // Spine & Head (5)
  assert.ok(joints.head.y > joints.neck.y);
  assert.ok(joints.neck.y > joints.chest.y);
  assert.ok(joints.chest.y > joints.spine.y);
  assert.ok(joints.spine.y > joints.hips.y);
  assert.ok(Math.abs(joints.hips.y - 1.0) < 1e-5);

  // Facial features (6)
  assert.ok(joints.eyeL.x > 0 && joints.eyeR.x < 0);
  assert.ok(joints.nose.z > joints.head.z);
  assert.ok(joints.mouth.y < joints.nose.y);
  assert.ok(joints.earL.x > joints.eyeL.x && joints.earR.x < joints.eyeR.x);

  // Arms (6)
  assert.ok(joints.shoulderL.x > 0 && joints.shoulderR.x < 0);
  assert.ok(joints.wristL.x > joints.elbowL.x && joints.elbowL.x >= joints.shoulderL.x);
  assert.ok(joints.shoulderL.y > joints.elbowL.y && joints.elbowL.y > joints.wristL.y);

  // Legs (6)
  assert.ok(joints.hipL.y > joints.kneeL.y && joints.kneeL.y > joints.ankleL.y);
  assert.ok(Math.abs(joints.ankleL.x + joints.ankleR.x) < 1e-5);
});

test('getMirroredJointUpdate mirrors paired left/right facial, arm, and leg joints symmetrically', () => {
  const eyeMirror = getMirroredJointUpdate('eyeL', { x: 0.12, y: 1.82, z: 0.35 }, 0);
  assert.ok(eyeMirror);
  assert.equal(eyeMirror.pairId, 'eyeR');
  assert.deepEqual(eyeMirror.pairPos, { x: -0.12, y: 1.82, z: 0.35 });

  const wristMirror = getMirroredJointUpdate('wristL', { x: 0.45, y: 1.05, z: 0.08 }, 0);
  assert.ok(wristMirror);
  assert.equal(wristMirror.pairId, 'wristR');
  assert.deepEqual(wristMirror.pairPos, { x: -0.45, y: 1.05, z: 0.08 });

  const centerJoint = getMirroredJointUpdate('nose', { x: 0, y: 1.76, z: 0.38 }, 0);
  assert.equal(centerJoint, null);
});

test('computeVertexSkinWeights binds facial, wrist, and ankle vertices to expected 23-bone indices', () => {
  const joints = computeAutoJointPositions({ x: -0.6, y: 0, z: -0.4 }, { x: 0.6, y: 2.0, z: 0.4 });
  const segments = buildBoneSegments(joints, 0, 2.0);

  // Vertex inside skull (between neck & head) should bind strongest to neck (3) or head (4)
  const skullWeights = computeVertexSkinWeights({ x: 0, y: 1.82, z: 0 }, segments);
  assert.ok(skullWeights.indices[0] === 3 || skullWeights.indices[0] === 4);

  // Vertex at left hand tip binds to wristL (index 13)
  const handWeights = computeVertexSkinWeights(
    { x: joints.wristL.x, y: joints.wristL.y - 0.06, z: joints.wristL.z },
    segments,
  );
  assert.equal(handWeights.indices[0], 13);

  // Vertex at right foot sole binds to ankleR (index 22)
  const footWeights = computeVertexSkinWeights(
    { x: joints.ankleR.x, y: 0.02, z: joints.ankleR.z + 0.05 },
    segments,
  );
  assert.equal(footWeights.indices[0], 22);
});

test('buildSkinnedRigFromStaticGroup creates Three.js SkinnedMesh with 23 bones', () => {
  const chibi = createChibiFallbackCharacter();
  const { wrapper } = normalizeModelToFeetPivot(chibi, 2.0);
  const box = new THREE.Box3().setFromObject(wrapper);
  const joints = computeAutoJointPositions(box.min, box.max);

  const rig = buildSkinnedRigFromStaticGroup(wrapper, joints, box.min.y, box.max.y);

  assert.equal(rig.skeleton.bones.length, 23);
  assert.ok(rig.skinnedMeshes.length >= 10);

  for (const sm of rig.skinnedMeshes) {
    assert.equal(sm.isSkinnedMesh, true);
    assert.equal(sm.skeleton, rig.skeleton);
    const skinW = sm.geometry.getAttribute('skinWeight');
    const s = skinW.getX(0) + skinW.getY(0) + skinW.getZ(0) + skinW.getW(0);
    assert.ok(Math.abs(s - 1) < 1e-4);
  }
});

test('joint undo history stack pushes distinct edits and pops cleanly', () => {
  const initial = computeAutoJointPositions({ x: -0.5, y: 0, z: -0.3 }, { x: 0.5, y: 2.0, z: 0.3 });
  const edited = { ...initial, shoulderL: { x: 0.4, y: 1.65, z: 0.02 } };

  let stack = pushJointSnapshot([], initial, edited);
  assert.equal(stack.length, 1);

  // Duplicate snapshot should not bloat stack
  stack = pushJointSnapshot(stack, initial, edited);
  assert.equal(stack.length, 1);

  const popped = popJointSnapshot(stack);
  assert.ok(popped.snapshot);
  assert.equal(popped.snapshot.shoulderL.x, initial.shoulderL.x);
  assert.equal(popped.nextStack.length, 0);
});

test('applyJointUndo and applyJointRedo restore prior and redone joint snapshots cleanly', () => {
  const initial = computeAutoJointPositions({ x: -0.5, y: 0, z: -0.3 }, { x: 0.5, y: 2.0, z: 0.3 });
  const edit1 = { ...initial, shoulderL: { x: 0.35, y: 1.62, z: 0.04 } };
  const edit2 = { ...edit1, wristL: { x: 0.45, y: 1.15, z: 0.08 } };

  let history = {
    undoStack: pushJointSnapshot(
      pushJointSnapshot([], initial, edit1),
      edit1,
      edit2,
    ),
    redoStack: [] as typeof initial[],
  };

  // Undo back to edit1
  const undo1 = applyJointUndo(history, edit2);
  assert.ok(undo1.nextPositions);
  assert.equal(undo1.nextPositions.wristL.x, edit1.wristL.x);
  assert.equal(undo1.history.undoStack.length, 1);
  assert.equal(undo1.history.redoStack.length, 1);

  // Undo back to initial
  const undo2 = applyJointUndo(undo1.history, undo1.nextPositions);
  assert.ok(undo2.nextPositions);
  assert.equal(undo2.nextPositions.shoulderL.x, initial.shoulderL.x);
  assert.equal(undo2.history.undoStack.length, 0);
  assert.equal(undo2.history.redoStack.length, 2);

  // Redo forward to edit1
  const redo1 = applyJointRedo(undo2.history, undo2.nextPositions);
  assert.ok(redo1.nextPositions);
  assert.equal(redo1.nextPositions.shoulderL.x, edit1.shoulderL.x);
  assert.equal(redo1.history.undoStack.length, 1);
  assert.equal(redo1.history.redoStack.length, 1);

  // Redo forward to edit2
  const redo2 = applyJointRedo(redo1.history, redo1.nextPositions);
  assert.ok(redo2.nextPositions);
  assert.equal(redo2.nextPositions.wristL.x, edit2.wristL.x);
  assert.equal(redo2.history.undoStack.length, 2);
  assert.equal(redo2.history.redoStack.length, 0);
});

test('computeCameraPresetPose aligns perpendicular along +Z, -Z, +X, and -X axes', () => {
  const front = computeCameraPresetPose('front', 1, 2);
  assert.ok(front.position.z > front.target.z && Math.abs(front.position.x - 1) < 1e-6);

  const back = computeCameraPresetPose('back', 1, 2);
  assert.ok(back.position.z < back.target.z && Math.abs(back.position.x - 1) < 1e-6);

  const right = computeCameraPresetPose('right', 1, 2);
  assert.ok(right.position.x > right.target.x && Math.abs(right.position.z - 2) < 1e-6);

  const left = computeCameraPresetPose('left', 1, 2);
  assert.ok(left.position.x < left.target.x && Math.abs(left.position.z - 2) < 1e-6);
});

test('spherical camera transition rotates smoothly around target at constant radius without zoom-in/out', () => {
  const dist = 4.2;
  const front = computeCameraPresetPose('front', 0, 0, 1.0, dist);
  const back = computeCameraPresetPose('back', 0, 0, 1.0, dist);
  const right = computeCameraPresetPose('right', 0, 0, 1.0, dist);

  // 180-degree Front -> Back must orbit around character (never zoom into origin)
  const flip180 = createSphericalCameraTransition(front, back, 0.26);
  assert.ok(flip180.duration > 0);
  for (const t of [0, 0.15, 0.35, 0.5, 0.7, 0.85, 1]) {
    const pose = sampleSphericalCameraTransition(flip180, t);
    const radius = Math.hypot(
      pose.position.x - pose.target.x,
      pose.position.y - pose.target.y,
      pose.position.z - pose.target.z,
    );
    assert.ok(Math.abs(radius - dist) < 1e-5, `radius drifted at t=${t}: ${radius}`);
  }
  const mid180 = sampleSphericalCameraTransition(flip180, 0.5);
  assert.ok(Math.abs(mid180.position.x) > 1.0); // swings cleanly sideways around character

  // 90-degree Front -> Right keeps exact radius
  const turn90 = createSphericalCameraTransition(front, right, 0.26);
  for (const t of [0.25, 0.5, 0.75, 1]) {
    const pose = sampleSphericalCameraTransition(turn90, t);
    const radius = Math.hypot(
      pose.position.x - pose.target.x,
      pose.position.y - pose.target.y,
      pose.position.z - pose.target.z,
    );
    assert.ok(Math.abs(radius - dist) < 1e-5);
  }
  const end90 = sampleSphericalCameraTransition(turn90, 1);
  assert.ok(Math.abs(end90.position.x - dist) < 1e-6);
  assert.ok(Math.abs(end90.position.z) < 1e-6);

  // Same preset produces immediate completion
  const same = createSphericalCameraTransition(front, front, 0.26);
  assert.equal(same.duration, 0);
});

test('toggleJointSelection supports single selection and Shift-style additive multi-selection', () => {
  // Single click replaces
  let res = toggleJointSelection(['hips'], 'hips', 'shoulderL', false);
  assert.deepEqual(res.selectedIds, ['shoulderL']);
  assert.equal(res.primaryId, 'shoulderL');

  // Additive click appends and updates primary
  res = toggleJointSelection(res.selectedIds, res.primaryId, 'elbowL', true);
  assert.deepEqual(res.selectedIds, ['shoulderL', 'elbowL']);
  assert.equal(res.primaryId, 'elbowL');

  res = toggleJointSelection(res.selectedIds, res.primaryId, 'wristL', true);
  assert.deepEqual(res.selectedIds, ['shoulderL', 'elbowL', 'wristL']);
  assert.equal(res.primaryId, 'wristL');

  // Additive click on already-selected joint removes it and falls back primary
  res = toggleJointSelection(res.selectedIds, res.primaryId, 'wristL', true);
  assert.deepEqual(res.selectedIds, ['shoulderL', 'elbowL']);
  assert.equal(res.primaryId, 'elbowL');

  // Cannot deselect the very last remaining joint
  res = toggleJointSelection(['shoulderL'], 'shoulderL', 'shoulderL', true);
  assert.deepEqual(res.selectedIds, ['shoulderL']);
  assert.equal(res.primaryId, 'shoulderL');
});

test('applyMultiJointDelta translates multiple selected joints with and without symmetry', () => {
  const base = computeAutoJointPositions({ x: -0.6, y: 0, z: -0.4 }, { x: 0.6, y: 2.0, z: 0.4 });
  const delta = { x: 0.1, y: 0.05, z: -0.02 };

  // Without symmetry: only selected joints move
  const noSym = applyMultiJointDelta(base, ['shoulderL', 'elbowL'], delta, false, 0);
  assert.ok(Math.abs(noSym.shoulderL.x - (base.shoulderL.x + 0.1)) < 1e-6);
  assert.ok(Math.abs(noSym.elbowL.y - (base.elbowL.y + 0.05)) < 1e-6);
  assert.equal(noSym.shoulderR.x, base.shoulderR.x);
  assert.equal(noSym.elbowR.y, base.elbowR.y);

  // With symmetry: selected left arm joints move AND non-selected right arm joints mirror symmetrically
  const withSym = applyMultiJointDelta(base, ['shoulderL', 'elbowL'], delta, true, 0);
  assert.ok(Math.abs(withSym.shoulderL.x - (base.shoulderL.x + 0.1)) < 1e-6);
  assert.ok(Math.abs(withSym.shoulderR.x - -withSym.shoulderL.x) < 1e-6);
  assert.ok(Math.abs(withSym.elbowR.y - withSym.elbowL.y) < 1e-6);

  // With symmetry when BOTH left & right are explicitly selected: both translate by delta cleanly
  const bothSides = applyMultiJointDelta(base, ['eyeL', 'eyeR'], delta, true, 0);
  assert.ok(Math.abs(bothSides.eyeL.x - (base.eyeL.x + 0.1)) < 1e-6);
  assert.ok(Math.abs(bothSides.eyeR.x - (base.eyeR.x + 0.1)) < 1e-6);
  assert.ok(Math.abs(bothSides.eyeL.y - (base.eyeL.y + 0.05)) < 1e-6);
  assert.ok(Math.abs(bothSides.eyeR.y - (base.eyeR.y + 0.05)) < 1e-6);
});

test('analyzeCharacterAnatomy aligns 23 joints precisely on sculpted sample Chibi character', () => {
  const chibi = createChibiFallbackCharacter();
  const { wrapper } = normalizeModelToFeetPivot(chibi, 2.0);
  const box = new THREE.Box3().setFromObject(wrapper);

  const analysis = analyzeCharacterAnatomy(wrapper, box.min, box.max);
  const j = analysis.joints;

  assert.equal(analysis.detectedArmPose, 'down');
  assert.ok(analysis.armRestElevationRad < 0.4);
  // Spine & neck stay centered on actual torso (not dragged far back by backpack)
  assert.ok(Math.abs(j.spine.z) < 0.04);
  assert.ok(j.neck.y > 1.58 && j.neck.y < 1.72);
  // Shoulders, elbows, wrists align on the articulated arms
  assert.ok(j.shoulderL.x > 0.19 && j.shoulderL.x < 0.28);
  assert.ok(j.wristL.y > 0.98 && j.wristL.y < 1.16);
  // Legs sit centered along hip->knee->ankle
  assert.ok(Math.abs(j.hipL.x - 0.11) < 0.04);
  assert.ok(Math.abs(j.ankleL.x - 0.11) < 0.04);
});

test('analyzeCharacterAnatomy detects T-Pose arms and compensates shoulder elevation for animations', () => {
  const tPoseChar = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial();

  // Legs (two separate columns below y = 0.90)
  for (const s of [1, -1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.9, 10, 8), mat);
    leg.position.set(s * 0.1, 0.45, 0);
    tPoseChar.add(leg);
  }
  // Torso (y: 0.90 .. 1.62)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.72, 14, 10), mat);
  torso.position.set(0, 1.26, 0);
  tPoseChar.add(torso);
  // Slim neck (y: 1.62 .. 1.74)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.12, 10, 4), mat);
  neck.position.set(0, 1.68, 0);
  tPoseChar.add(neck);
  // Realistic adult head (y: 1.74 .. 2.00)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), mat);
  head.position.set(0, 1.87, 0);
  tPoseChar.add(head);
  // Horizontal T-Pose arms spanning x = ±0.14 .. ±0.84 at y = 1.55
  for (const s of [1, -1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.7, 10, 12), mat);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(s * 0.49, 1.55, 0);
    tPoseChar.add(arm);
  }

  const box = new THREE.Box3().setFromObject(tPoseChar);
  const analysis = analyzeCharacterAnatomy(tPoseChar, box.min, box.max);

  assert.equal(analysis.detectedArmPose, 't-pose');
  assert.ok(analysis.armRestElevationRad > 1.2);
  // Horizontal arms should keep shoulder, elbow, and wrist near y = 1.55 and trace outward
  assert.ok(Math.abs(analysis.joints.elbowL.y - 1.55) < 0.08);
  assert.ok(Math.abs(analysis.joints.wristL.y - 1.55) < 0.08);
  assert.ok(analysis.joints.wristL.x > 0.6 && analysis.joints.elbowL.x > analysis.joints.shoulderL.x);

  // Compensation lowers T-pose shoulders down toward sides during idle animation
  const idle = computeSkeletalAnimTargetPose('idle', 0, 0);
  compensateBindPoseArmElevation(idle, analysis.armRestElevationRad);
  assert.ok(idle.shoulderL.z < -1.0 && idle.shoulderR.z > 1.0);
});
