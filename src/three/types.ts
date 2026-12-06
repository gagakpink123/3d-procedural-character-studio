export type AnimationState = 'idle' | 'walk' | 'run' | 'jump' | 'action';

export type RenderMode = 'textured' | 'wireframe-solid';

export type RendererBackend = 'webgpu' | 'webgl';

export type ModelSource = 'karakter' | 'chibi-fallback' | 'uploaded';

export interface CharacterInputState {
  /** Horizontal input in camera space: -1 (left) to +1 (right) */
  strafe: number;
  /** Depth input in camera space: +1 (forward / W / joystick up) to -1 (backward / S / joystick down) */
  forward: number;
  /** Sprint modifier (Shift or Run button) */
  sprint: boolean;
}

export interface ModelInfo {
  name: string;
  source: ModelSource;
  meshCount: number;
  triangleCount: number;
}
