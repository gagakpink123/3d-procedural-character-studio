import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

export interface ExportResult {
  fileName: string;
  sizeBytes: number;
}

/**
 * Exports a Three.js Object3D (including SkinnedMesh and Skeleton) as a standard binary .GLB file
 * and triggers a client-side browser download.
 */
export async function exportRiggedGLB(
  modelRoot: THREE.Object3D,
  rawBaseName = 'karakter_rigged',
): Promise<ExportResult> {
  const cleanBaseName = rawBaseName
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `${cleanBaseName}_rigged.glb`;

  const exporter = new GLTFExporter();

  return new Promise((resolve, reject) => {
    try {
      exporter.parse(
        modelRoot,
        (result) => {
          try {
            if (result instanceof ArrayBuffer) {
              const blob = new Blob([result], { type: 'model/gltf-binary' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = fileName;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              setTimeout(() => URL.revokeObjectURL(url), 4000);

              resolve({
                fileName,
                sizeBytes: blob.size,
              });
            } else {
              // Fallback JSON GLTF if binary was not produced
              const str = JSON.stringify(result, null, 2);
              const blob = new Blob([str], { type: 'model/gltf+json' });
              const jsonName = `${cleanBaseName}_rigged.gltf`;
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = jsonName;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              setTimeout(() => URL.revokeObjectURL(url), 4000);

              resolve({
                fileName: jsonName,
                sizeBytes: blob.size,
              });
            }
          } catch (dlErr) {
            reject(dlErr);
          }
        },
        (error) => {
          reject(error instanceof Error ? error : new Error(String(error)));
        },
        {
          binary: true,
          embedImages: true,
          maxTextureSize: 2048,
        },
      );
    } catch (err) {
      reject(err);
    }
  });
}
