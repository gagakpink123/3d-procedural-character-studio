import * as THREE from 'three';
import type { RenderMode } from './types';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface NormalizationResult {
  scale: number;
  offset: Vec3Like;
}

/**
 * Pure calculation for scaling a model proportionally to `targetHeight`
 * while centering X/Z at 0 and placing the lowest sole (min.y) flush at y = 0.
 */
export function computeBoxNormalization(
  min: Vec3Like,
  max: Vec3Like,
  targetHeight = 2.0,
): NormalizationResult {
  const sizeX = Math.max(0, max.x - min.x);
  const sizeY = Math.max(0, max.y - min.y);
  const sizeZ = Math.max(0, max.z - min.z);

  const dominantSpan = sizeY > 1e-4 ? sizeY : Math.max(sizeX, sizeZ, 1e-4);
  const scale = targetHeight / dominantSpan;

  const centerX = (min.x + max.x) * 0.5;
  const centerZ = (min.z + max.z) * 0.5;

  return {
    scale,
    offset: {
      x: -centerX * scale,
      y: -min.y * scale,
      z: -centerZ * scale,
    },
  };
}

/**
 * Normalizes a Three.js Object3D inside a pivot wrapper so that its lowest point sits at y = 0,
 * X/Z are centered at 0, and its height scales proportionally to `targetHeight`.
 */
export function normalizeModelToFeetPivot(
  rawModel: THREE.Object3D,
  targetHeight = 2.0,
): { wrapper: THREE.Group; meshCount: number; triangleCount: number } {
  const wrapper = new THREE.Group();
  wrapper.name = 'NormalizedModelWrapper';
  wrapper.add(rawModel);
  wrapper.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(wrapper);
  if (!box.isEmpty()) {
    const { scale, offset } = computeBoxNormalization(box.min, box.max, targetHeight);
    wrapper.scale.setScalar(scale);
    wrapper.position.set(offset.x, offset.y, offset.z);
  }

  let meshCount = 0;
  let triangleCount = 0;
  wrapper.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh && !mesh.userData.__isWireOverlay) {
      meshCount += 1;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      if (mesh.geometry) {
        const index = mesh.geometry.index;
        const pos = mesh.geometry.attributes.position;
        if (index) {
          triangleCount += Math.floor(index.count / 3);
        } else if (pos) {
          triangleCount += Math.floor(pos.count / 3);
        }
      }
    }
  });

  return { wrapper, meshCount, triangleCount };
}

let sharedSolidWhiteMaterial: THREE.MeshBasicMaterial | null = null;
let sharedWireframeBlackMaterial: THREE.MeshBasicMaterial | null = null;

function getWireframeSolidMaterials(): {
  solidWhite: THREE.MeshBasicMaterial;
  wireBlack: THREE.MeshBasicMaterial;
} {
  if (!sharedSolidWhiteMaterial) {
    sharedSolidWhiteMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
  }
  if (!sharedWireframeBlackMaterial) {
    sharedWireframeBlackMaterial = new THREE.MeshBasicMaterial({
      color: 0x111111,
      wireframe: true,
      depthTest: true,
      depthWrite: false,
    });
  }
  return {
    solidWhite: sharedSolidWhiteMaterial,
    wireBlack: sharedWireframeBlackMaterial,
  };
}

/**
 * Toggles between original GLB/PBR textures and Solid White + Black Wireframe (backface occluded via polygonOffset).
 */
export function applyRenderMode(root: THREE.Object3D, mode: RenderMode): void {
  const { solidWhite, wireBlack } = getWireframeSolidMaterials();
  const isWireSolid = mode === 'wireframe-solid';

  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && !mesh.userData.__isWireOverlay) {
      meshes.push(mesh);
    }
  });

  for (const mesh of meshes) {
    let overlay = mesh.children.find((c) => c.userData.__isWireOverlay) as THREE.Mesh | undefined;

    if (isWireSolid) {
      if (!mesh.userData.__origMaterial) {
        mesh.userData.__origMaterial = mesh.material;
      }
      mesh.material = solidWhite;

      if (!overlay) {
        const skinned = mesh as THREE.SkinnedMesh;
        if (skinned.isSkinnedMesh && skinned.skeleton) {
          const skinnedOverlay = new THREE.SkinnedMesh(mesh.geometry, wireBlack);
          skinnedOverlay.bind(skinned.skeleton, skinned.bindMatrix);
          overlay = skinnedOverlay;
        } else {
          overlay = new THREE.Mesh(mesh.geometry, wireBlack);
        }
        overlay.name = '__wireframeOverlay';
        overlay.userData.__isWireOverlay = true;
        overlay.castShadow = false;
        overlay.receiveShadow = false;
        overlay.renderOrder = 2;
        mesh.add(overlay);
      }
      overlay.visible = true;
    } else {
      if (mesh.userData.__origMaterial) {
        mesh.material = mesh.userData.__origMaterial as THREE.Material | THREE.Material[];
      }
      if (overlay) {
        overlay.visible = false;
      }
    }
  }
}

/**
 * Recursively disposes geometries, materials, and textures attached to a model root.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  const { solidWhite, wireBlack } = getWireframeSolidMaterials();
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  const collectMaterial = (mat: THREE.Material) => {
    if (mat === solidWhite || mat === wireBlack) return;
    materials.add(mat);
    for (const value of Object.values(mat)) {
      if (value && typeof value === 'object' && (value as THREE.Texture).isTexture) {
        textures.add(value as THREE.Texture);
      }
    }
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      if (mesh.geometry) {
        geometries.add(mesh.geometry);
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => m && collectMaterial(m));

      const orig = mesh.userData.__origMaterial;
      if (orig) {
        const origMats = Array.isArray(orig) ? orig : [orig];
        origMats.forEach((m: THREE.Material) => m && collectMaterial(m));
      }
    }
  });

  textures.forEach((t) => t.dispose());
  materials.forEach((m) => m.dispose());
  geometries.forEach((g) => g.dispose());
}
