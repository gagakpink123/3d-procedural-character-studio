import { getMirroredJointUpdate } from './autoRigging';
import {
  JOINT_DESCRIPTORS,
  type CameraAxisPreset,
  type JointId,
  type JointPositionMap,
  type Vec3,
} from './riggingTypes';

const MAX_HISTORY_DEPTH = 50;

export function cloneJointPositions(positions: JointPositionMap): JointPositionMap {
  const copy = {} as JointPositionMap;
  for (const desc of JOINT_DESCRIPTORS) {
    const p = positions[desc.id];
    copy[desc.id] = { x: p.x, y: p.y, z: p.z };
  }
  return copy;
}

export function areJointPositionsEqual(
  a: JointPositionMap,
  b: JointPositionMap,
  eps = 1e-4,
): boolean {
  for (const desc of JOINT_DESCRIPTORS) {
    const pa = a[desc.id];
    const pb = b[desc.id];
    if (
      Math.abs(pa.x - pb.x) > eps ||
      Math.abs(pa.y - pb.y) > eps ||
      Math.abs(pa.z - pb.z) > eps
    ) {
      return false;
    }
  }
  return true;
}

export function pushJointSnapshot(
  stack: JointPositionMap[],
  snapshot: JointPositionMap,
  current?: JointPositionMap,
): JointPositionMap[] {
  if (current && areJointPositionsEqual(snapshot, current)) {
    return stack;
  }
  const last = stack[stack.length - 1];
  if (last && areJointPositionsEqual(last, snapshot)) {
    return stack;
  }
  const next = [...stack, cloneJointPositions(snapshot)];
  if (next.length > MAX_HISTORY_DEPTH) {
    next.shift();
  }
  return next;
}

export function popJointSnapshot(stack: JointPositionMap[]): {
  snapshot: JointPositionMap | null;
  nextStack: JointPositionMap[];
} {
  if (stack.length === 0) {
    return { snapshot: null, nextStack: stack };
  }
  const nextStack = stack.slice(0, -1);
  const snapshot = cloneJointPositions(stack[stack.length - 1]);
  return { snapshot, nextStack };
}

export interface JointHistoryState {
  undoStack: JointPositionMap[];
  redoStack: JointPositionMap[];
}

export function applyJointUndo(
  history: JointHistoryState,
  current: JointPositionMap,
): { nextPositions: JointPositionMap | null; history: JointHistoryState } {
  const { snapshot, nextStack } = popJointSnapshot(history.undoStack);
  if (!snapshot) {
    return { nextPositions: null, history };
  }
  const nextRedo = pushJointSnapshot(history.redoStack, current, snapshot);
  return {
    nextPositions: snapshot,
    history: {
      undoStack: nextStack,
      redoStack: nextRedo,
    },
  };
}

export function applyJointRedo(
  history: JointHistoryState,
  current: JointPositionMap,
): { nextPositions: JointPositionMap | null; history: JointHistoryState } {
  const { snapshot, nextStack } = popJointSnapshot(history.redoStack);
  if (!snapshot) {
    return { nextPositions: null, history };
  }
  const nextUndo = pushJointSnapshot(history.undoStack, current, snapshot);
  return {
    nextPositions: snapshot,
    history: {
      undoStack: nextUndo,
      redoStack: nextStack,
    },
  };
}

export interface CameraViewPose {
  position: Vec3;
  target: Vec3;
}

/**
 * Computes exact camera position & target aligned perpendicular along world axes
 * (Front +Z, Back -Z, Right +X, Left -X) or Free 3D perspective.
 */
export function computeCameraPresetPose(
  preset: CameraAxisPreset,
  worldX: number,
  worldZ: number,
  centerY = 1.0,
  distance = 4.45,
): CameraViewPose {
  const target: Vec3 = { x: worldX, y: centerY, z: worldZ };

  switch (preset) {
    case 'front':
      return {
        position: { x: worldX, y: centerY, z: worldZ + distance },
        target,
      };
    case 'back':
      return {
        position: { x: worldX, y: centerY, z: worldZ - distance },
        target,
      };
    case 'right':
      return {
        position: { x: worldX + distance, y: centerY, z: worldZ },
        target,
      };
    case 'left':
      return {
        position: { x: worldX - distance, y: centerY, z: worldZ },
        target,
      };
    case 'free':
    default:
      return {
        position: { x: worldX + 0.55, y: 1.65, z: worldZ + 4.65 },
        target: { x: worldX, y: 0.95, z: worldZ },
      };
  }
}

export interface SphericalCameraTransition {
  startTarget: Vec3;
  endTarget: Vec3;
  endPosition: Vec3;
  startRadius: number;
  endRadius: number;
  startTheta: number;
  deltaTheta: number;
  startPhi: number;
  endPhi: number;
  elapsed: number;
  duration: number;
}

export function createSphericalCameraTransition(
  startPose: CameraViewPose,
  endPose: CameraViewPose,
  duration = 0.26,
): SphericalCameraTransition {
  const sdx = startPose.position.x - startPose.target.x;
  const sdy = startPose.position.y - startPose.target.y;
  const sdz = startPose.position.z - startPose.target.z;
  const startRadius = Math.max(Math.hypot(sdx, sdy, sdz), 0.1);

  const edx = endPose.position.x - endPose.target.x;
  const edy = endPose.position.y - endPose.target.y;
  const edz = endPose.position.z - endPose.target.z;
  const endRadius = Math.max(Math.hypot(edx, edy, edz), 0.1);

  const startPhi = Math.acos(Math.max(-1, Math.min(1, sdy / startRadius)));
  const endPhi = Math.acos(Math.max(-1, Math.min(1, edy / endRadius)));

  const endHoriz = Math.hypot(edx, edz);
  const endTheta = endHoriz > 1e-5 ? Math.atan2(edx, edz) : 0;

  const startHoriz = Math.hypot(sdx, sdz);
  const startTheta = startHoriz > 1e-5 ? Math.atan2(sdx, sdz) : endTheta;

  let deltaTheta = endTheta - startTheta;
  while (deltaTheta > Math.PI) deltaTheta -= Math.PI * 2;
  while (deltaTheta <= -Math.PI) deltaTheta += Math.PI * 2;

  const targetDist = Math.hypot(
    endPose.target.x - startPose.target.x,
    endPose.target.y - startPose.target.y,
    endPose.target.z - startPose.target.z,
  );
  const isAlreadyAligned =
    Math.abs(deltaTheta) < 1e-4 &&
    Math.abs(endPhi - startPhi) < 1e-4 &&
    Math.abs(endRadius - startRadius) < 1e-4 &&
    targetDist < 1e-4;

  return {
    startTarget: { ...startPose.target },
    endTarget: { ...endPose.target },
    endPosition: { ...endPose.position },
    startRadius,
    endRadius,
    startTheta,
    deltaTheta,
    startPhi,
    endPhi,
    elapsed: 0,
    duration: isAlreadyAligned ? 0 : Math.max(0.01, duration),
  };
}

export function sampleSphericalCameraTransition(
  transition: SphericalCameraTransition,
  progress01: number,
): CameraViewPose {
  const t = Math.max(0, Math.min(1, progress01));
  if (t >= 1) {
    return {
      position: { ...transition.endPosition },
      target: { ...transition.endTarget },
    };
  }

  const ease = 1 - Math.pow(1 - t, 3);
  const target: Vec3 = {
    x: transition.startTarget.x + (transition.endTarget.x - transition.startTarget.x) * ease,
    y: transition.startTarget.y + (transition.endTarget.y - transition.startTarget.y) * ease,
    z: transition.startTarget.z + (transition.endTarget.z - transition.startTarget.z) * ease,
  };

  const radius = transition.startRadius + (transition.endRadius - transition.startRadius) * ease;
  const theta = transition.startTheta + transition.deltaTheta * ease;
  const phi = transition.startPhi + (transition.endPhi - transition.startPhi) * ease;
  const sinPhiRadius = radius * Math.sin(phi);

  return {
    position: {
      x: target.x + sinPhiRadius * Math.sin(theta),
      y: target.y + radius * Math.cos(phi),
      z: target.z + sinPhiRadius * Math.cos(theta),
    },
    target,
  };
}

/**
 * Updates multi-joint selection array & active primary joint.
 * In additive mode (Shift+Click or Multi toggle), toggles joints while preserving at least 1 joint.
 */
export function toggleJointSelection(
  currentSelected: JointId[],
  currentPrimary: JointId | null,
  targetId: JointId,
  additive: boolean,
): { selectedIds: JointId[]; primaryId: JointId } {
  if (!additive) {
    return { selectedIds: [targetId], primaryId: targetId };
  }

  if (!currentSelected.includes(targetId)) {
    return {
      selectedIds: [...currentSelected, targetId],
      primaryId: targetId,
    };
  }

  if (currentSelected.length <= 1) {
    return { selectedIds: [targetId], primaryId: targetId };
  }

  const remaining = currentSelected.filter((id) => id !== targetId);
  const nextPrimary =
    currentPrimary && currentPrimary !== targetId && remaining.includes(currentPrimary)
      ? currentPrimary
      : remaining[remaining.length - 1];

  return {
    selectedIds: remaining,
    primaryId: nextPrimary,
  };
}

/**
 * Translates all selected joints together by delta, optionally mirroring non-selected paired joints.
 */
export function applyMultiJointDelta(
  positions: JointPositionMap,
  selectedIds: JointId[],
  delta: Vec3,
  symmetryEnabled: boolean,
  centerX: number,
): JointPositionMap {
  const next = cloneJointPositions(positions);
  const selectedSet = new Set<JointId>(selectedIds);

  for (const id of selectedSet) {
    const p = next[id];
    next[id] = {
      x: p.x + delta.x,
      y: p.y + delta.y,
      z: p.z + delta.z,
    };
  }

  if (symmetryEnabled) {
    for (const id of selectedSet) {
      const mirror = getMirroredJointUpdate(id, next[id], centerX);
      if (mirror && !selectedSet.has(mirror.pairId)) {
        next[mirror.pairId] = mirror.pairPos;
      }
    }
  }

  return next;
}
