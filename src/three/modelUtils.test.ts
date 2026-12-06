import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  applyRenderMode,
  computeBoxNormalization,
  normalizeModelToFeetPivot,
} from './modelUtils';

test('computeBoxNormalization centers X/Z, sets sole min.y to 0, and scales height proportionally', () => {
  const norm = computeBoxNormalization(
    { x: 10, y: -4, z: -6 },
    { x: 14, y: 4, z: -2 },
    2.0,
  );

  // Raw height = 8, targetHeight = 2.0 => scale = 0.25
  assert.equal(norm.scale, 0.25);

  // Verify transformed bounds:
  // min.y transformed = (-4) * 0.25 + offset.y === 0
  // center.x transformed = 12 * 0.25 + offset.x === 0
  // center.z transformed = -4 * 0.25 + offset.z === 0
  assert.equal(-4 * norm.scale + norm.offset.y, 0);
  assert.equal(4 * norm.scale + norm.offset.y, 2.0);
  assert.equal(12 * norm.scale + norm.offset.x, 0);
  assert.equal(-4 * norm.scale + norm.offset.z, 0);
});

test('normalizeModelToFeetPivot grounds arbitrary Three.js mesh at y=0 and scales to target height', () => {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(2, 6, 2),
    new THREE.MeshStandardMaterial({ color: 0x3366ff }),
  );
  mesh.position.set(5, 10, -3);

  const { wrapper, meshCount, triangleCount } = normalizeModelToFeetPivot(mesh, 2.0);
  wrapper.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(wrapper);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());

  assert.equal(meshCount, 1);
  assert.equal(triangleCount, 12);
  assert.ok(Math.abs(box.min.y) < 1e-4, `Expected min.y === 0, got ${box.min.y}`);
  assert.ok(Math.abs(size.y - 2.0) < 1e-4, `Expected height === 2.0, got ${size.y}`);
  assert.ok(Math.abs(center.x) < 1e-4, `Expected centered X, got ${center.x}`);
  assert.ok(Math.abs(center.z) < 1e-4, `Expected centered Z, got ${center.z}`);
});

test('applyRenderMode toggles polygonOffset white solid + black wireframe and restores original material', () => {
  const origMat = new THREE.MeshStandardMaterial({ color: 0xff5500 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), origMat);
  const group = new THREE.Group();
  group.add(mesh);

  applyRenderMode(group, 'wireframe-solid');
  const solidMat = (mesh as THREE.Mesh).material as THREE.MeshBasicMaterial;
  assert.notEqual(solidMat, origMat);
  assert.equal(solidMat.color.getHex(), 0xffffff);
  assert.equal(solidMat.polygonOffset, true);

  const wireOverlay = mesh.children.find((c) => c.userData.__isWireOverlay) as THREE.Mesh;
  assert.ok(wireOverlay, 'Expected black wireframe overlay mesh');
  assert.equal(wireOverlay.visible, true);
  assert.equal((wireOverlay.material as THREE.MeshBasicMaterial).wireframe, true);
  assert.equal((wireOverlay.material as THREE.MeshBasicMaterial).color.getHex(), 0x111111);

  applyRenderMode(group, 'textured');
  assert.equal(mesh.material, origMat);
  assert.equal(wireOverlay.visible, false);
});
