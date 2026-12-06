import * as THREE from 'three';
import {
  JOINT_DESCRIPTORS,
  type JointId,
  type JointPositionMap,
  type Vec3,
} from './riggingTypes';

export interface BoneSegment {
  boneIndex: number;
  jointId: JointId;
  start: Vec3;
  end: Vec3;
  capsuleRadius?: number;
}

/**
 * Computes initial 23 anatomical human joint pin positions from a model bounding box.
 * Includes 5 spine/head, 6 facial features (eyes, nose, mouth, ears), 6 arms, and 6 legs.
 * Model faces +Z with Character Left = +X, Character Right = -X.
 */
export function computeAutoJointPositions(min: Vec3, max: Vec3): JointPositionMap {
  const height = Math.max(max.y - min.y, 0.2);
  const width = Math.max(max.x - min.x, 0.2);
  const cx = (min.x + max.x) * 0.5;
  const cz = (min.z + max.z) * 0.5;

  const shoulderHalfX = Math.max(0.115 * height, Math.min(0.285 * width, 0.145 * height));
  const elbowHalfX = Math.max(0.145 * height, Math.min(0.35 * width, 0.2 * height));
  const wristHalfX = Math.max(0.17 * height, Math.min(0.43 * width, 0.24 * height));
  const hipHalfX = Math.max(0.055 * height, Math.min(0.135 * width, 0.08 * height));
  const kneeHalfX = Math.max(0.058 * height, Math.min(0.14 * width, 0.085 * height));
  const ankleHalfX = Math.max(0.058 * height, Math.min(0.14 * width, 0.085 * height));

  const eyeHalfX = Math.max(0.028 * height, Math.min(0.068 * width, 0.042 * height));
  const earHalfX = Math.max(0.068 * height, Math.min(0.155 * width, 0.095 * height));

  return {
    // 1. Spine & Head (5)
    hips: { x: cx, y: min.y + height * 0.5, z: cz },
    spine: { x: cx, y: min.y + height * 0.59, z: cz },
    chest: { x: cx, y: min.y + height * 0.72, z: cz },
    neck: { x: cx, y: min.y + height * 0.83, z: cz },
    head: { x: cx, y: min.y + height * 0.89, z: cz },

    // 2. Facial Features (6)
    eyeL: { x: cx + eyeHalfX, y: min.y + height * 0.92, z: cz + 0.078 * height },
    eyeR: { x: cx - eyeHalfX, y: min.y + height * 0.92, z: cz + 0.078 * height },
    nose: { x: cx, y: min.y + height * 0.902, z: cz + 0.092 * height },
    mouth: { x: cx, y: min.y + height * 0.878, z: cz + 0.078 * height },
    earL: { x: cx + earHalfX, y: min.y + height * 0.915, z: cz },
    earR: { x: cx - earHalfX, y: min.y + height * 0.915, z: cz },

    // 3. Arms (6)
    shoulderL: { x: cx + shoulderHalfX, y: min.y + height * 0.775, z: cz },
    elbowL: { x: cx + elbowHalfX, y: min.y + height * 0.65, z: cz },
    wristL: { x: cx + wristHalfX, y: min.y + height * 0.53, z: cz },

    shoulderR: { x: cx - shoulderHalfX, y: min.y + height * 0.775, z: cz },
    elbowR: { x: cx - elbowHalfX, y: min.y + height * 0.65, z: cz },
    wristR: { x: cx - wristHalfX, y: min.y + height * 0.53, z: cz },

    // 4. Legs (6)
    hipL: { x: cx + hipHalfX, y: min.y + height * 0.465, z: cz },
    kneeL: { x: cx + kneeHalfX, y: min.y + height * 0.26, z: cz },
    ankleL: { x: cx + ankleHalfX, y: min.y + height * 0.055, z: cz },

    hipR: { x: cx - hipHalfX, y: min.y + height * 0.465, z: cz },
    kneeR: { x: cx - kneeHalfX, y: min.y + height * 0.26, z: cz },
    ankleR: { x: cx - ankleHalfX, y: min.y + height * 0.055, z: cz },
  };
}

export type DetectedArmPose = 'down' | 'a-pose' | 't-pose';

export interface AnatomyAnalysisResult {
  joints: JointPositionMap;
  armRestElevationRad: number;
  detectedArmPose: DetectedArmPose;
}

function percentile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const clamped = Math.max(0, Math.min(1, q));
  const idx = (sorted.length - 1) * clamped;
  const lo = Math.floor(idx);
  const hi = Math.min(sorted.length - 1, lo + 1);
  const t = idx - lo;
  return sorted[lo] * (1 - t) + sorted[hi] * t;
}

function median(values: number[], fallback = 0): number {
  if (values.length === 0) return fallback;
  const copy = [...values].sort((a, b) => a - b);
  return percentile(copy, 0.5);
}

function collectSampledVerticesInRootSpace(root: THREE.Object3D, maxSamples = 9000): {
  points: Vec3[];
  min: Vec3;
  max: Vec3;
} {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const toRoot = new THREE.Matrix4();
  const v = new THREE.Vector3();

  const meshes: THREE.Mesh[] = [];
  let totalVerts = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && !mesh.userData.__isWireOverlay) {
      const pos = mesh.geometry?.getAttribute('position');
      if (pos && pos.count > 0) {
        meshes.push(mesh);
        totalVerts += pos.count;
      }
    }
  });

  const stride = Math.max(1, Math.floor(totalVerts / maxSamples));
  const points: Vec3[] = [];
  const min: Vec3 = { x: Infinity, y: Infinity, z: Infinity };
  const max: Vec3 = { x: -Infinity, y: -Infinity, z: -Infinity };

  for (const mesh of meshes) {
    const pos = mesh.geometry.getAttribute('position');
    mesh.updateMatrixWorld(true);
    toRoot.multiplyMatrices(rootInv, mesh.matrixWorld);
    for (let i = 0; i < pos.count; i += stride) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toRoot);
      if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) continue;
      points.push({ x: v.x, y: v.y, z: v.z });
      if (v.x < min.x) min.x = v.x;
      if (v.y < min.y) min.y = v.y;
      if (v.z < min.z) min.z = v.z;
      if (v.x > max.x) max.x = v.x;
      if (v.y > max.y) max.y = v.y;
      if (v.z > max.z) max.z = v.z;
    }
  }

  return { points, min, max };
}

/**
 * Reads actual 3D mesh geometry (torso/spine core, leg crotch split, neck pinch, head/face bounds,
 * and arms-down / A-pose / T-pose arm trajectories) to place all 23 anatomical joints accurately.
 */
export function analyzeCharacterAnatomy(
  root: THREE.Object3D,
  fallbackMin: Vec3 = { x: -0.5, y: 0, z: -0.4 },
  fallbackMax: Vec3 = { x: 0.5, y: 2.0, z: 0.4 },
): AnatomyAnalysisResult {
  const { points, min: sampledMin, max: sampledMax } = collectSampledVerticesInRootSpace(root);
  if (points.length < 60 || !Number.isFinite(sampledMin.y) || sampledMax.y - sampledMin.y < 0.1) {
    return {
      joints: computeAutoJointPositions(fallbackMin, fallbackMax),
      armRestElevationRad: 0,
      detectedArmPose: 'down',
    };
  }

  const min: Vec3 = {
    x: Number.isFinite(fallbackMin.x) ? Math.min(sampledMin.x, fallbackMin.x) : sampledMin.x,
    y: Number.isFinite(fallbackMin.y) ? Math.min(sampledMin.y, fallbackMin.y) : sampledMin.y,
    z: Number.isFinite(fallbackMin.z) ? Math.min(sampledMin.z, fallbackMin.z) : sampledMin.z,
  };
  const max: Vec3 = {
    x: Number.isFinite(fallbackMax.x) ? Math.max(sampledMax.x, fallbackMax.x) : sampledMax.x,
    y: Number.isFinite(fallbackMax.y) ? Math.max(sampledMax.y, fallbackMax.y) : sampledMax.y,
    z: Number.isFinite(fallbackMax.z) ? Math.max(sampledMax.z, fallbackMax.z) : sampledMax.z,
  };

  const height = Math.max(max.y - min.y, 0.2);
  const base = computeAutoJointPositions(min, max);

  // 1. Robust sagittal center X and core spine Z (immune to backpacks, capes, or held props)
  const coreSlice = points.filter(
    (p) => p.y >= min.y + height * 0.2 && p.y <= min.y + height * 0.92,
  );
  const cx = median(coreSlice.map((p) => p.x), (min.x + max.x) * 0.5);

  const spineCorePts = points.filter(
    (p) =>
      Math.abs(p.x - cx) < height * 0.12 &&
      p.y >= min.y + height * 0.45 &&
      p.y <= min.y + height * 0.85,
  );
  const spineZ = median(spineCorePts.map((p) => p.z), (min.z + max.z) * 0.5);

  // 2. Detect Crotch / Leg Separation & True Leg Centroids
  // Scan upward from upper-shin/thigh (0.28*H) to mid-pelvis (0.52*H) to find where the
  // open center gap between the two legs closes into the solid pelvis/torso.
  let crotchY = min.y + height * 0.455;
  let foundSplit = false;
  const crotchHalfBand = height * 0.028;
  for (let frac = 0.28; frac <= 0.52; frac += 0.015) {
    const yCenter = min.y + frac * height;
    const yLo = yCenter - crotchHalfBand;
    const yHi = yCenter + crotchHalfBand;
    const slice = points.filter(
      (p) => p.y >= yLo && p.y <= yHi && Math.abs(p.x - cx) < height * 0.155,
    );
    if (slice.length < 12) continue;
    const centerCount = slice.filter((p) => Math.abs(p.x - cx) < height * 0.018).length;
    const leftCount = slice.filter((p) => p.x - cx > height * 0.025).length;
    const rightCount = slice.filter((p) => cx - p.x > height * 0.025).length;
    const isGapOpen =
      (centerCount <= 2 || centerCount / slice.length < 0.025) &&
      leftCount >= 4 &&
      rightCount >= 4;
    if (isGapOpen) {
      crotchY = Math.min(min.y + height * 0.5, yHi);
      foundSplit = true;
    } else if (foundSplit && centerCount >= 4) {
      break;
    }
  }

  const hipsY = Math.max(min.y + height * 0.42, Math.min(min.y + height * 0.54, crotchY + height * 0.055));
  const hipJointY = Math.max(min.y + height * 0.38, Math.min(hipsY - height * 0.02, crotchY + height * 0.025));
  const ankleY = min.y + height * 0.055;
  const kneeY = ankleY + (hipJointY - ankleY) * 0.5;

  const measureLegCluster = (yCenter: number, halfBand: number, fallbackHalfX: number) => {
    const legPts = points.filter(
      (p) =>
        Math.abs(p.y - yCenter) <= halfBand &&
        Math.abs(p.x - cx) >= height * 0.022 &&
        Math.abs(p.x - cx) <= height * 0.14,
    );
    if (legPts.length < 10) {
      return { halfX: fallbackHalfX, z: spineZ };
    }
    const leftXs = legPts.filter((p) => p.x > cx).map((p) => p.x - cx);
    const rightXs = legPts.filter((p) => p.x < cx).map((p) => cx - p.x);
    const medL = median(leftXs, fallbackHalfX);
    const medR = median(rightXs, fallbackHalfX);
    const halfX = Math.max(
      height * 0.04,
      Math.min(height * 0.13, (medL + medR) * 0.5),
    );
    const z = median(legPts.map((p) => p.z), spineZ);
    return { halfX, z };
  };

  const hipCluster = foundSplit
    ? measureLegCluster(hipJointY - height * 0.045, height * 0.045, Math.abs(base.hipL.x - cx))
    : { halfX: Math.abs(base.hipL.x - cx), z: spineZ };
  const kneeCluster = measureLegCluster(kneeY, height * 0.045, Math.abs(base.kneeL.x - cx));
  const ankleCluster = measureLegCluster(
    min.y + height * 0.08,
    height * 0.045,
    Math.abs(base.ankleL.x - cx),
  );

  // 3. Detect Neck Pinch & Head/Face Bounds
  let neckY = min.y + height * 0.83;
  let minCoreWidth = Infinity;
  for (let frac = 0.74; frac <= 0.88; frac += 0.018) {
    const yLo = min.y + (frac - 0.015) * height;
    const yHi = min.y + (frac + 0.015) * height;
    const core = points.filter(
      (p) => p.y >= yLo && p.y <= yHi && Math.abs(p.x - cx) < height * 0.16,
    );
    if (core.length < 10) continue;
    const absXs = core.map((p) => Math.abs(p.x - cx)).sort((a, b) => a - b);
    const halfW = percentile(absXs, 0.9);
    if (halfW < minCoreWidth) {
      minCoreWidth = halfW;
      neckY = min.y + frac * height;
    }
  }
  neckY = Math.max(min.y + height * 0.74, Math.min(min.y + height * 0.88, neckY));

  const headPts = points.filter((p) => p.y > neckY && Math.abs(p.x - cx) < height * 0.26);
  const headHeight = Math.max(max.y - neckY, height * 0.1);
  const headY = Math.min(max.y - headHeight * 0.35, neckY + headHeight * 0.38);

  let headCenterZ = spineZ;
  let faceFrontZ = spineZ + height * 0.085;
  let headHalfW = height * 0.095;
  if (headPts.length >= 16) {
    const headZs = headPts.map((p) => p.z).sort((a, b) => a - b);
    headCenterZ = percentile(headZs, 0.45);
    const frontBand = headPts.filter(
      (p) =>
        p.y >= neckY + headHeight * 0.18 &&
        p.y <= neckY + headHeight * 0.76 &&
        Math.abs(p.x - cx) < height * 0.08,
    );
    if (frontBand.length >= 8) {
      const fZs = frontBand.map((p) => p.z).sort((a, b) => a - b);
      faceFrontZ = percentile(fZs, 0.95);
    } else {
      faceFrontZ = percentile(headZs, 0.95);
    }
    const headXs = headPts.map((p) => Math.abs(p.x - cx)).sort((a, b) => a - b);
    headHalfW = Math.max(height * 0.055, Math.min(height * 0.16, percentile(headXs, 0.94)));
  }
  const faceDepth = Math.max(height * 0.04, faceFrontZ - headCenterZ);

  // 4. Spine, Chest & Torso Waist Width (use radial gap scan so hanging arms never inflate torso width)
  const spineY = hipsY + (neckY - hipsY) * 0.28;
  const chestY = hipsY + (neckY - hipsY) * 0.65;

  const waistTorsoPts = points.filter(
    (p) =>
      p.y >= hipsY + height * 0.03 &&
      p.y <= hipsY + (neckY - hipsY) * 0.58 &&
      Math.abs(p.x - cx) < height * 0.18,
  );

  let detectedTorsoEdge: number | null = null;
  if (waistTorsoPts.length >= 24) {
    const binStart = height * 0.062;
    const binStep = height * 0.008;
    const numBins = 12; // scans 0.062*H .. 0.158*H
    const bins = new Array<number>(numBins).fill(0);
    for (const p of waistTorsoPts) {
      const ax = Math.abs(p.x - cx);
      if (ax >= binStart) {
        const idx = Math.floor((ax - binStart) / binStep);
        if (idx >= 0 && idx < numBins) bins[idx]++;
      }
    }
    const peakInner = Math.max(...bins.slice(0, 6), 1);
    for (let i = 1; i < numBins - 2; i++) {
      const outerArmCount = bins.slice(i + 1).reduce((a, b) => a + b, 0);
      if (bins[i] <= Math.max(1, peakInner * 0.12) && outerArmCount >= 8) {
        detectedTorsoEdge = binStart + i * binStep;
        break;
      }
    }
  }

  const coreTorsoAbsXs = waistTorsoPts
    .map((p) => Math.abs(p.x - cx))
    .filter((ax) => ax < height * 0.125)
    .sort((a, b) => a - b);

  const rawTorsoHalfW =
    detectedTorsoEdge ??
    (coreTorsoAbsXs.length >= 10 ? percentile(coreTorsoAbsXs, 0.92) : height * 0.1);
  const torsoHalfW = Math.max(height * 0.072, Math.min(height * 0.122, rawTorsoHalfW));

  // 5. Trace Arms (Supports Arms-Down, A-Pose, and T-Pose!)
  const armInnerMinX = Math.max(height * 0.095, torsoHalfW * 1.03);
  const armPts = points.filter(
    (p) =>
      p.y >= min.y + height * 0.36 &&
      p.y <= neckY - height * 0.01 &&
      Math.abs(p.x - cx) > armInnerMinX,
  );

  let shoulderPos: Vec3 = {
    x: Math.max(Math.abs(base.shoulderL.x - cx), torsoHalfW + height * 0.015),
    y: hipsY + (neckY - hipsY) * 0.84,
    z: spineZ,
  };
  let elbowPos: Vec3 = {
    x: Math.abs(base.elbowL.x - cx),
    y: base.elbowL.y,
    z: spineZ,
  };
  let wristPos: Vec3 = {
    x: Math.abs(base.wristL.x - cx),
    y: base.wristL.y,
    z: spineZ,
  };
  let detectedArmPose: DetectedArmPose = 'down';

  if (armPts.length >= 24) {
    const absArmXs = armPts.map((p) => Math.abs(p.x - cx)).sort((a, b) => a - b);
    const armYs = armPts.map((p) => p.y).sort((a, b) => a - b);
    const armMaxX = percentile(absArmXs, 0.97);
    const armMinX = Math.min(armInnerMinX, percentile(absArmXs, 0.05));
    const armTopY = Math.min(neckY - height * 0.015, percentile(armYs, 0.985));
    const armBotY = percentile(armYs, 0.03);

    const armHorizSpan = Math.max(0.01, armMaxX - armMinX);
    const armVertSpan = Math.max(0.01, armTopY - armBotY);

    const avgArmBin = (subset: Vec3[], fallback: Vec3): Vec3 => {
      if (subset.length < 4) return fallback;
      return {
        x: median(subset.map((p) => Math.abs(p.x - cx)), fallback.x),
        y: median(subset.map((p) => p.y), fallback.y),
        z: median(subset.map((p) => p.z), fallback.z),
      };
    };

    if (armHorizSpan >= armVertSpan * 0.95 && armHorizSpan > height * 0.14) {
      // Horizontal / Diagonal Arms (T-Pose or wide A-Pose): trace along lateral reach u in [0..1]
      const byU = (uLo: number, uHi: number) =>
        armPts.filter((p) => {
          const u = (Math.abs(p.x - cx) - armMinX) / armHorizSpan;
          return u >= uLo && u <= uHi;
        });

      shoulderPos = avgArmBin(byU(0.0, 0.22), {
        x: armMinX + armHorizSpan * 0.08,
        y: armTopY - height * 0.02,
        z: spineZ,
      });
      elbowPos = avgArmBin(byU(0.38, 0.6), {
        x: armMinX + armHorizSpan * 0.48,
        y: (shoulderPos.y + armBotY) * 0.5,
        z: spineZ,
      });
      wristPos = avgArmBin(byU(0.76, 0.92), {
        x: armMinX + armHorizSpan * 0.84,
        y: armBotY + armVertSpan * 0.12,
        z: spineZ,
      });
    } else if (armVertSpan > height * 0.14) {
      // Arms-Down / Narrow A-Pose: trace along vertical drop v in [0..1]
      const byV = (vLo: number, vHi: number) =>
        armPts.filter((p) => {
          const v = (armTopY - p.y) / armVertSpan;
          return v >= vLo && v <= vHi;
        });

      const topArmSlice = byV(0.02, 0.16);
      shoulderPos = avgArmBin(topArmSlice, shoulderPos);
      if (topArmSlice.length >= 4) {
        const topAbsXs = topArmSlice.map((p) => Math.abs(p.x - cx)).sort((a, b) => a - b);
        const outerDeltoidX = percentile(topAbsXs, 0.88);
        shoulderPos.x = Math.max(
          torsoHalfW + height * 0.01,
          (torsoHalfW * 0.95 + outerDeltoidX) * 0.5,
        );
      }
      elbowPos = avgArmBin(byV(0.38, 0.55), elbowPos);
      wristPos = avgArmBin(byV(0.76, 0.9), wristPos);
    }

    // Ensure shoulder sits smoothly outside torso core
    shoulderPos.x = Math.max(shoulderPos.x, torsoHalfW + height * 0.01);
  }

  const armRestElevationRad = Math.atan2(
    Math.max(0, wristPos.x - shoulderPos.x),
    Math.max(0.01, shoulderPos.y - wristPos.y),
  );
  if (armRestElevationRad >= 1.15) {
    detectedArmPose = 't-pose';
  } else if (armRestElevationRad >= 0.45) {
    detectedArmPose = 'a-pose';
  } else {
    detectedArmPose = 'down';
  }

  const joints: JointPositionMap = {
    // 1. Spine & Head (5)
    hips: { x: cx, y: hipsY, z: spineZ },
    spine: { x: cx, y: spineY, z: spineZ },
    chest: { x: cx, y: chestY, z: spineZ },
    neck: { x: cx, y: neckY, z: headCenterZ * 0.5 + spineZ * 0.5 },
    head: { x: cx, y: headY, z: headCenterZ },

    // 2. Facial Features (6)
    eyeL: {
      x: cx + headHalfW * 0.35,
      y: neckY + headHeight * 0.54,
      z: headCenterZ + faceDepth * 0.9,
    },
    eyeR: {
      x: cx - headHalfW * 0.35,
      y: neckY + headHeight * 0.54,
      z: headCenterZ + faceDepth * 0.9,
    },
    nose: {
      x: cx,
      y: neckY + headHeight * 0.42,
      z: headCenterZ + faceDepth,
    },
    mouth: {
      x: cx,
      y: neckY + headHeight * 0.27,
      z: headCenterZ + faceDepth * 0.92,
    },
    earL: {
      x: cx + headHalfW * 0.96,
      y: neckY + headHeight * 0.5,
      z: headCenterZ,
    },
    earR: {
      x: cx - headHalfW * 0.96,
      y: neckY + headHeight * 0.5,
      z: headCenterZ,
    },

    // 3. Arms (6)
    shoulderL: { x: cx + shoulderPos.x, y: shoulderPos.y, z: shoulderPos.z },
    elbowL: { x: cx + elbowPos.x, y: elbowPos.y, z: elbowPos.z },
    wristL: { x: cx + wristPos.x, y: wristPos.y, z: wristPos.z },

    shoulderR: { x: cx - shoulderPos.x, y: shoulderPos.y, z: shoulderPos.z },
    elbowR: { x: cx - elbowPos.x, y: elbowPos.y, z: elbowPos.z },
    wristR: { x: cx - wristPos.x, y: wristPos.y, z: wristPos.z },

    // 4. Legs (6)
    hipL: { x: cx + hipCluster.halfX, y: hipJointY, z: hipCluster.z },
    kneeL: { x: cx + kneeCluster.halfX, y: kneeY, z: kneeCluster.z },
    ankleL: { x: cx + ankleCluster.halfX, y: ankleY, z: ankleCluster.z },

    hipR: { x: cx - hipCluster.halfX, y: hipJointY, z: hipCluster.z },
    kneeR: { x: cx - kneeCluster.halfX, y: kneeY, z: kneeCluster.z },
    ankleR: { x: cx - ankleCluster.halfX, y: ankleY, z: ankleCluster.z },
  };

  return {
    joints,
    armRestElevationRad,
    detectedArmPose,
  };
}

/**
 * Mirrors a joint position across the sagittal X center plane (centerX) for its paired counterpart.
 */
export function getMirroredJointUpdate(
  movedId: JointId,
  newPos: Vec3,
  centerX = 0,
): { pairId: JointId; pairPos: Vec3 } | null {
  const desc = JOINT_DESCRIPTORS.find((d) => d.id === movedId);
  if (!desc || !desc.mirrorPair) return null;

  return {
    pairId: desc.mirrorPair,
    pairPos: {
      x: centerX * 2 - newPos.x,
      y: newPos.y,
      z: newPos.z,
    },
  };
}

/**
 * Euclidean distance from point P to line segment [A, B] in 3D.
 */
export function pointToSegmentDistance(p: Vec3, a: Vec3, b: Vec3): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const abLenSq = abx * abx + aby * aby + abz * abz;

  if (abLenSq < 1e-8) {
    return Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z);
  }

  const apx = p.x - a.x;
  const apy = p.y - a.y;
  const apz = p.z - a.z;
  const t = Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / abLenSq));

  const closestX = a.x + abx * t;
  const closestY = a.y + aby * t;
  const closestZ = a.z + abz * t;

  return Math.hypot(p.x - closestX, p.y - closestY, p.z - closestZ);
}

/**
 * Computes radial distance from point P to segment [A, B] with an optional radial capsule radius.
 */
export function pointToCapsuleSurfaceDistance(
  p: Vec3,
  a: Vec3,
  b: Vec3,
  radialRadius = 0,
): number {
  if (radialRadius <= 0) {
    return pointToSegmentDistance(p, a, b);
  }

  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  const t =
    abLenSq < 1e-8
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / abLenSq,
          ),
        );

  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  const cz = a.z + abz * t;

  const dxz = Math.hypot(p.x - cx, p.z - cz);
  const effXZ = Math.max(0, dxz - radialRadius);
  const dy = p.y - cy;
  return Math.hypot(effXZ, dy);
}

/**
 * Builds 23 capsule segments matching JOINT_DESCRIPTORS order based on joint pins and bounds.
 */
export function buildBoneSegments(
  joints: JointPositionMap,
  minY: number,
  maxY: number,
): BoneSegment[] {
  const height = Math.max(maxY - minY, 0.2);

  const extendRay = (from: Vec3, to: Vec3, extraLen: number): Vec3 => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) {
      return { x: to.x, y: to.y - extraLen, z: to.z };
    }
    return {
      x: to.x + (dx / len) * extraLen,
      y: to.y + (dy / len) * extraLen,
      z: to.z + (dz / len) * extraLen,
    };
  };

  const lerpVec = (a: Vec3, b: Vec3, t: number): Vec3 => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  });

  const handExtend = height * 0.075;
  const footExtendZ = height * 0.07;
  const faceExtend = height * 0.025;

  const shoulderSpan = Math.max(
    Math.abs(joints.shoulderL.x - joints.hips.x),
    Math.abs(joints.shoulderR.x - joints.hips.x),
    height * 0.08,
  );
  const torsoCoreRadius = shoulderSpan * 0.59;
  const headCoreRadius = shoulderSpan * 0.54;

  return [
    // 0..4 Spine & Head
    {
      boneIndex: 0,
      jointId: 'hips',
      start: joints.hips,
      end: joints.spine,
      capsuleRadius: torsoCoreRadius * 0.96,
    },
    {
      boneIndex: 1,
      jointId: 'spine',
      start: joints.spine,
      end: joints.chest,
      capsuleRadius: torsoCoreRadius,
    },
    {
      boneIndex: 2,
      jointId: 'chest',
      start: joints.chest,
      end: joints.neck,
      capsuleRadius: torsoCoreRadius * 0.8,
    },
    {
      boneIndex: 3,
      jointId: 'neck',
      start: joints.neck,
      end: joints.head,
      capsuleRadius: headCoreRadius * 0.45,
    },
    {
      boneIndex: 4,
      jointId: 'head',
      start: { x: joints.head.x, y: joints.head.y - height * 0.01, z: joints.head.z },
      end: { x: joints.head.x, y: maxY, z: joints.head.z },
      capsuleRadius: headCoreRadius,
    },

    // 5..10 Facial Features (children of head)
    {
      boneIndex: 5,
      jointId: 'eyeL',
      start: joints.eyeL,
      end: { x: joints.eyeL.x, y: joints.eyeL.y, z: joints.eyeL.z + faceExtend },
      capsuleRadius: height * 0.022,
    },
    {
      boneIndex: 6,
      jointId: 'eyeR',
      start: joints.eyeR,
      end: { x: joints.eyeR.x, y: joints.eyeR.y, z: joints.eyeR.z + faceExtend },
      capsuleRadius: height * 0.022,
    },
    {
      boneIndex: 7,
      jointId: 'nose',
      start: joints.nose,
      end: { x: joints.nose.x, y: joints.nose.y, z: joints.nose.z + faceExtend },
      capsuleRadius: height * 0.02,
    },
    {
      boneIndex: 8,
      jointId: 'mouth',
      start: joints.mouth,
      end: { x: joints.mouth.x, y: joints.mouth.y - faceExtend * 0.6, z: joints.mouth.z + faceExtend * 0.8 },
      capsuleRadius: height * 0.024,
    },
    {
      boneIndex: 9,
      jointId: 'earL',
      start: joints.earL,
      end: { x: joints.earL.x + faceExtend, y: joints.earL.y, z: joints.earL.z },
      capsuleRadius: height * 0.025,
    },
    {
      boneIndex: 10,
      jointId: 'earR',
      start: joints.earR,
      end: { x: joints.earR.x - faceExtend, y: joints.earR.y, z: joints.earR.z },
      capsuleRadius: height * 0.025,
    },

    // 11..16 Arms (small inset + slight capsule radius so upper arm & deltoid stay cleanly separated from torso)
    {
      boneIndex: 11,
      jointId: 'shoulderL',
      start: lerpVec(joints.shoulderL, joints.elbowL, 0.03),
      end: joints.elbowL,
      capsuleRadius: shoulderSpan * 0.06,
    },
    { boneIndex: 12, jointId: 'elbowL', start: joints.elbowL, end: joints.wristL },
    {
      boneIndex: 13,
      jointId: 'wristL',
      start: joints.wristL,
      end: extendRay(joints.elbowL, joints.wristL, handExtend),
    },

    {
      boneIndex: 14,
      jointId: 'shoulderR',
      start: lerpVec(joints.shoulderR, joints.elbowR, 0.03),
      end: joints.elbowR,
      capsuleRadius: shoulderSpan * 0.06,
    },
    { boneIndex: 15, jointId: 'elbowR', start: joints.elbowR, end: joints.wristR },
    {
      boneIndex: 16,
      jointId: 'wristR',
      start: joints.wristR,
      end: extendRay(joints.elbowR, joints.wristR, handExtend),
    },

    // 17..22 Legs
    { boneIndex: 17, jointId: 'hipL', start: joints.hipL, end: joints.kneeL },
    { boneIndex: 18, jointId: 'kneeL', start: joints.kneeL, end: joints.ankleL },
    {
      boneIndex: 19,
      jointId: 'ankleL',
      start: joints.ankleL,
      end: { x: joints.ankleL.x, y: minY, z: joints.ankleL.z + footExtendZ },
    },

    { boneIndex: 20, jointId: 'hipR', start: joints.hipR, end: joints.kneeR },
    { boneIndex: 21, jointId: 'kneeR', start: joints.kneeR, end: joints.ankleR },
    {
      boneIndex: 22,
      jointId: 'ankleR',
      start: joints.ankleR,
      end: { x: joints.ankleR.x, y: minY, z: joints.ankleR.z + footExtendZ },
    },
  ];
}

/**
 * Computes top-4 normalized skinning weights for a single vertex using capsule distance falloff
 * with anatomical limb-chain isolation so arms/legs do not drag the ribcage or droop toward spine.
 */
export function computeVertexSkinWeights(
  vertex: Vec3,
  segments: BoneSegment[],
): { indices: [number, number, number, number]; weights: [number, number, number, number] } {
  const distances = segments.map((seg) => ({
    idx: seg.boneIndex,
    jointId: seg.jointId,
    dist: pointToCapsuleSurfaceDistance(
      vertex,
      seg.start,
      seg.end,
      seg.capsuleRadius ?? 0,
    ),
  }));

  distances.sort((a, b) => a.dist - b.dist);
  const best = distances[0];

  const isTorsoBone = (id: JointId) =>
    id === 'hips' || id === 'spine' || id === 'chest';
  const isLeftArm = (id: JointId) =>
    id === 'shoulderL' || id === 'elbowL' || id === 'wristL';
  const isRightArm = (id: JointId) =>
    id === 'shoulderR' || id === 'elbowR' || id === 'wristR';
  const isLeftLeg = (id: JointId) =>
    id === 'hipL' || id === 'kneeL' || id === 'ankleL';
  const isRightLeg = (id: JointId) =>
    id === 'hipR' || id === 'kneeR' || id === 'ankleR';
  const isHeadOrFace = (id: JointId) =>
    id === 'neck' ||
    id === 'head' ||
    id === 'eyeL' ||
    id === 'eyeR' ||
    id === 'nose' ||
    id === 'mouth' ||
    id === 'earL' ||
    id === 'earR';

  const sameFamilyAllowed = (candidateId: JointId): boolean => {
    if (!best) return true;
    const b = best.jointId;
    if (candidateId === b) return true;
    if (isLeftArm(b)) return isLeftArm(candidateId) || candidateId === 'chest';
    if (isRightArm(b)) return isRightArm(candidateId) || candidateId === 'chest';
    if (isLeftLeg(b)) return isLeftLeg(candidateId) || candidateId === 'hips';
    if (isRightLeg(b)) return isRightLeg(candidateId) || candidateId === 'hips';
    if (isTorsoBone(b)) return isTorsoBone(candidateId) || candidateId === 'neck';
    if (isHeadOrFace(b)) return isHeadOrFace(candidateId) || candidateId === 'chest';
    return true;
  };

  const scored = distances
    .filter((d) => sameFamilyAllowed(d.jointId))
    .map((d) => {
      // Attenuate chest/hips bleed on limbs and suppress torso bleed onto limbs
      let weightScale = 1.0;
      if (best && (isLeftArm(best.jointId) || isRightArm(best.jointId)) && d.jointId === 'chest') {
        weightScale = d.dist <= best.dist + 0.015 ? 0.35 : 0.05;
      } else if (best && (isLeftLeg(best.jointId) || isRightLeg(best.jointId)) && d.jointId === 'hips') {
        weightScale = d.dist <= best.dist + 0.015 ? 0.35 : 0.05;
      }
      const w = weightScale / Math.pow(d.dist + 0.014, 7);
      return { idx: d.idx, w };
    });

  scored.sort((a, b) => b.w - a.w);
  const top = scored.slice(0, 4);
  while (top.length < 4) {
    top.push({ idx: 0, w: 0 });
  }

  const sum = top[0].w + top[1].w + top[2].w + top[3].w;
  if (sum <= 1e-12) {
    return { indices: [0, 0, 0, 0], weights: [1, 0, 0, 0] };
  }

  return {
    indices: [top[0].idx, top[1].idx, top[2].idx, top[3].idx],
    weights: [top[0].w / sum, top[1].w / sum, top[2].w / sum, top[3].w / sum],
  };
}

export interface RigBuildResult {
  rigRoot: THREE.Group;
  skeleton: THREE.Skeleton;
  bonesById: Record<JointId, THREE.Bone>;
  skinnedMeshes: THREE.SkinnedMesh[];
}

/**
 * Converts all static Mesh children inside `staticModelClone` into Three.js SkinnedMesh instances
 * bound to a shared 23-bone Skeleton placed at `joints`.
 */
export function buildSkinnedRigFromStaticGroup(
  staticModelClone: THREE.Object3D,
  joints: JointPositionMap,
  minY: number,
  maxY: number,
): RigBuildResult {
  const rigRoot = new THREE.Group();
  rigRoot.name = 'RiggedCharacterRoot';

  const clonedContent = staticModelClone.clone(true);
  rigRoot.add(clonedContent);
  rigRoot.updateMatrixWorld(true);

  const bones: THREE.Bone[] = [];
  const bonesById = {} as Record<JointId, THREE.Bone>;

  for (const desc of JOINT_DESCRIPTORS) {
    const bone = new THREE.Bone();
    bone.name = desc.id;
    const worldPos = joints[desc.id];

    if (desc.parent === null) {
      bone.position.set(worldPos.x, worldPos.y, worldPos.z);
      rigRoot.add(bone);
    } else {
      const parentBone = bonesById[desc.parent];
      const parentPos = joints[desc.parent];
      bone.position.set(
        worldPos.x - parentPos.x,
        worldPos.y - parentPos.y,
        worldPos.z - parentPos.z,
      );
      parentBone.add(bone);
    }

    bones.push(bone);
    bonesById[desc.id] = bone;
  }

  rigRoot.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();

  const segments = buildBoneSegments(joints, minY, maxY);

  const staticMeshes: THREE.Mesh[] = [];
  clonedContent.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && !mesh.userData.__isWireOverlay) {
      staticMeshes.push(mesh);
    }
  });

  const skinnedMeshes: THREE.SkinnedMesh[] = [];
  const v = new THREE.Vector3();
  const rigInverse = new THREE.Matrix4().copy(rigRoot.matrixWorld).invert();
  const meshToRig = new THREE.Matrix4();

  for (const mesh of staticMeshes) {
    const parent = mesh.parent;
    if (!parent) continue;

    const oldOverlays = mesh.children.filter((c) => c.userData.__isWireOverlay);
    oldOverlays.forEach((o) => mesh.remove(o));

    const geom = mesh.geometry.clone();
    const posAttr = geom.getAttribute('position');
    const vertexCount = posAttr.count;

    const skinIndices = new Uint16Array(vertexCount * 4);
    const skinWeights = new Float32Array(vertexCount * 4);

    mesh.updateMatrixWorld(true);
    meshToRig.multiplyMatrices(rigInverse, mesh.matrixWorld);

    for (let i = 0; i < vertexCount; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(meshToRig);
      const { indices, weights } = computeVertexSkinWeights(
        { x: v.x, y: v.y, z: v.z },
        segments,
      );
      const base = i * 4;
      skinIndices[base] = indices[0];
      skinIndices[base + 1] = indices[1];
      skinIndices[base + 2] = indices[2];
      skinIndices[base + 3] = indices[3];

      skinWeights[base] = weights[0];
      skinWeights[base + 1] = weights[1];
      skinWeights[base + 2] = weights[2];
      skinWeights[base + 3] = weights[3];
    }

    geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

    const material = (mesh.userData.__origMaterial ?? mesh.material) as
      | THREE.Material
      | THREE.Material[];

    const skinned = new THREE.SkinnedMesh(geom, material);
    skinned.name = mesh.name || 'SkinnedPart';
    skinned.position.copy(mesh.position);
    skinned.quaternion.copy(mesh.quaternion);
    skinned.scale.copy(mesh.scale);
    skinned.castShadow = mesh.castShadow;
    skinned.receiveShadow = mesh.receiveShadow;

    while (mesh.children.length > 0) {
      skinned.add(mesh.children[0]);
    }

    const idx = parent.children.indexOf(mesh);
    parent.remove(mesh);
    if (idx >= 0) {
      parent.children.splice(idx, 0, skinned);
      skinned.parent = parent;
    } else {
      parent.add(skinned);
    }

    skinned.updateMatrixWorld(true);
    skinned.bind(skeleton, skinned.matrixWorld);
    skinnedMeshes.push(skinned);
  }

  return {
    rigRoot,
    skeleton,
    bonesById,
    skinnedMeshes,
  };
}
