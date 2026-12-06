import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  analyzeCharacterAnatomy,
  buildSkinnedRigFromStaticGroup,
  computeAutoJointPositions,
  type RigBuildResult,
} from './autoRigging';
import { createChibiFallbackCharacter } from './chibiFallback';
import {
  applyRenderMode,
  disposeObject3D,
  normalizeModelToFeetPivot,
} from './modelUtils';
import {
  ACTION_DURATION,
  JUMP_DURATION,
  createInitialAnimatorState,
  stepProceduralAnimator,
  triggerAnimationState,
} from './proceduralAnimator';
import {
  BONE_CONNECTIONS,
  JOINT_DESCRIPTORS,
  createZeroBoneTestPose,
  type BoneTestPoseDegrees,
  type CameraAxisPreset,
  type JointBodyGroup,
  type JointId,
  type JointPositionMap,
} from './riggingTypes';
import {
  applyJointRedo,
  applyJointUndo,
  applyMultiJointDelta,
  cloneJointPositions,
  computeCameraPresetPose,
  createSphericalCameraTransition,
  pushJointSnapshot,
  sampleSphericalCameraTransition,
  toggleJointSelection,
  type SphericalCameraTransition,
} from './riggingHistory';
import {
  compensateBindPoseArmElevation,
  computeBoneTestTargetPose,
  computeSkeletalAnimTargetPose,
  createNeutralSkeletalPose,
  dampSkeletalPose,
  hasNonZeroBoneTestPose,
  type SkeletalPoseMap,
} from './skeletalAnimator';
import type {
  AnimationState,
  CharacterInputState,
  ModelInfo,
  ModelSource,
  RenderMode,
  RendererBackend,
} from './types';

import { exportRiggedGLB, type ExportResult } from './exportUtils';

interface StageCallbacks {
  onAnimStateChange?: (state: AnimationState) => void;
  onModelLoaded?: (info: ModelInfo) => void;
  onRendererReady?: (backend: RendererBackend) => void;
  onRigStatusChange?: (isRigged: boolean) => void;
  onSelectedJointChange?: (jointId: JointId | null) => void;
  onSelectedJointsChange?: (jointIds: JointId[]) => void;
  onMultiSelectModeChange?: (enabled: boolean) => void;
  onCanUndoChange?: (canUndo: boolean) => void;
  onCanRedoChange?: (canRedo: boolean) => void;
  onCameraPresetChange?: (preset: CameraAxisPreset) => void;
  onPanModeChange?: (isPanMode: boolean) => void;
  onError?: (message: string) => void;
}

const PIN_COLOR_BY_GROUP: Record<JointBodyGroup, number> = {
  spine: 0xeab308, // Yellow for spine & head
  left: 0x2563eb,  // Blue for left side
  right: 0xdc2626, // Red for right side
  face: 0x10b981,  // Emerald green for facial features (eyes, nose, mouth, ears)
};

const LINE_COLOR_BY_GROUP: Record<JointBodyGroup, number> = {
  spine: 0xfacc15,
  left: 0x3b82f6,
  right: 0xef4444,
  face: 0x34d399,
};

const SELECTED_PIN_COLOR = 0x06b6d4; // Bright cyan contrast highlight for primary pin
const MULTI_SELECTED_PIN_COLOR = 0x38bdf8; // Sky-cyan highlight for additional multi-selected pins

interface GenericRenderer {
  domElement: HTMLCanvasElement;
  outputColorSpace: THREE.ColorSpace;
  toneMapping: THREE.ToneMapping;
  toneMappingExposure: number;
  shadowMap: { enabled: boolean; type: THREE.ShadowMapType };
  setSize: (width: number, height: number, updateStyle?: boolean) => void;
  setPixelRatio: (ratio: number) => void;
  render: (scene: THREE.Scene, camera: THREE.Camera) => void;
  dispose: () => void;
  getContext?: () => WebGLRenderingContext | WebGL2RenderingContext;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.9)');
    grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.35)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class CharacterStage {
  private container: HTMLElement;
  private callbacks: StageCallbacks;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: GenericRenderer | null = null;
  private controls: OrbitControls | null = null;
  private transformControls: TransformControls | null = null;
  private backend: RendererBackend = 'webgl';
  private isSoftwareGl = false;

  // Hierarchical procedural animation groups
  private rootGroup: THREE.Group;
  private pivotGroup: THREE.Group;
  private tiltGroup: THREE.Group;
  private activeModelWrapper: THREE.Group | null = null;
  private staticBackupWrapper: THREE.Group | null = null;

  // Model bounds in normalized rig space
  private modelBoundsMin = new THREE.Vector3(-0.5, 0, -0.4);
  private modelBoundsMax = new THREE.Vector3(0.5, 2.0, 0.4);

  // Auto-rigging pins, bone lines, undo history, and active SkinnedMesh skeleton
  private rigOverlayGroup: THREE.Group;
  private jointPositions: JointPositionMap | null = null;
  private jointUndoStack: JointPositionMap[] = [];
  private jointRedoStack: JointPositionMap[] = [];
  private dragStartJointSnapshot: JointPositionMap | null = null;
  private jointPinMeshes = new Map<JointId, THREE.Mesh>();
  private jointHitMeshes: THREE.Mesh[] = [];
  private selectedJointLabelSprite: THREE.Sprite | null = null;
  private selectedJointLabelMat: THREE.SpriteMaterial | null = null;
  private selectedJointLabelTex: THREE.CanvasTexture | null = null;
  private selectedJointLabelCurrentId: JointId | null = null;
  private selectedJointLabelCurrentText: string | null = null;
  private boneLinesMesh: THREE.LineSegments | null = null;
  private boneLinesGeom: THREE.BufferGeometry | null = null;
  private selectedJointId: JointId | null = null;
  private selectedJointIds: JointId[] = [];
  private multiSelectMode = false;
  private lastPrimaryPinPos: THREE.Vector3 | null = null;
  private isRiggingMode = false;
  private symmetryEnabled = true;
  private isPanMode = false;

  private activeCameraPreset: CameraAxisPreset = 'free';
  private cameraTransition: SphericalCameraTransition | null = null;

  private activeRig: RigBuildResult | null = null;
  private isRigged = false;
  private armRestElevationRad = 0;
  private boneTestPose: BoneTestPoseDegrees = createZeroBoneTestPose();
  private currentSkeletalPose: SkeletalPoseMap = createNeutralSkeletalPose();

  private contactShadow: THREE.Mesh;
  private contactShadowMat: THREE.MeshBasicMaterial;
  private contactShadowTex: THREE.CanvasTexture;
  private envTexture: THREE.Texture | null = null;

  private gltfLoader = new GLTFLoader();
  private animatorState = createInitialAnimatorState();
  private inputState: CharacterInputState = { strafe: 0, forward: 0, sprint: false };
  private renderMode: RenderMode = 'textured';
  private lastReportedAnim: AnimationState = 'idle';

  private frameId = 0;
  private lastTickTime = performance.now();
  private disposed = false;

  // Pointer picking helpers for joint pins
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private pointerDownXY = { x: 0, y: 0 };
  private gizmoPointerActive = false;
  private gizmoWasDragging = false;
  private resizeObserver: ResizeObserver | null = null;

  // Scratch vectors to avoid GC inside render loop
  private readonly camForward = new THREE.Vector3();

  private handleResizeBound: () => void;
  private handleContextLostBound: (e: Event) => void;
  private handlePointerDownBound: (e: PointerEvent) => void;
  private handlePointerUpBound: (e: PointerEvent) => void;

  constructor(container: HTMLElement, callbacks: StageCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xffffff);

    const width = Math.max(container.clientWidth || window.innerWidth, 1);
    const height = Math.max(container.clientHeight || window.innerHeight, 1);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    this.camera.position.set(0, 1.65, 4.65);

    // Build 3-tier animation hierarchy
    this.rootGroup = new THREE.Group();
    this.rootGroup.name = 'CharacterRootGroup';

    this.pivotGroup = new THREE.Group();
    this.pivotGroup.name = 'CharacterPivotFeet';

    this.tiltGroup = new THREE.Group();
    this.tiltGroup.name = 'CharacterTiltGroup';

    this.rigOverlayGroup = new THREE.Group();
    this.rigOverlayGroup.name = 'RigJointsOverlay';
    this.rigOverlayGroup.visible = false;

    this.tiltGroup.add(this.rigOverlayGroup);
    this.pivotGroup.add(this.tiltGroup);
    this.rootGroup.add(this.pivotGroup);
    this.scene.add(this.rootGroup);

    // Subtle soft contact shadow disc directly beneath soles
    this.contactShadowTex = createContactShadowTexture();
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.45, 1.45),
      this.contactShadowMat,
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.002;
    this.scene.add(this.contactShadow);

    this.setupThreePointStudioLighting();

    this.handleResizeBound = this.onResize.bind(this);
    this.handleContextLostBound = (e: Event) => {
      e.preventDefault();
    };
    this.handlePointerDownBound = this.onCanvasPointerDown.bind(this);
    this.handlePointerUpBound = this.onCanvasPointerUp.bind(this);

    void this.initRendererAndAssets(width, height);
  }

  private setupThreePointStudioLighting(): void {
    const ambient = new THREE.AmbientLight(0xffffff, 0.55);
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0xf8faff, 0xe2e8f0, 0.85);
    hemi.position.set(0, 8, 0);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.45);
    keyLight.position.set(3.8, 6.8, 4.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 4;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xeef4ff, 0.6);
    rimLight.position.set(-4.0, 4.2, -4.8);
    this.scene.add(rimLight);
  }

  private async initRendererAndAssets(width: number, height: number): Promise<void> {
    this.isSoftwareGl = detectSoftwareWebGL();
    let initializedWebGPU = false;

    if (typeof navigator !== 'undefined' && 'gpu' in navigator && navigator.gpu) {
      try {
        const adapter = await navigator.gpu.requestAdapter();
        if (adapter && !this.disposed) {
          const threeWebGPU = await import('three/webgpu');
          const gpuRenderer = new threeWebGPU.WebGPURenderer({
            antialias: true,
            powerPreference: 'high-performance',
          });
          gpuRenderer.outputColorSpace = THREE.SRGBColorSpace;
          gpuRenderer.toneMapping = THREE.ACESFilmicToneMapping;
          gpuRenderer.toneMappingExposure = 1.05;
          gpuRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
          gpuRenderer.setSize(width, height);
          gpuRenderer.shadowMap.enabled = true;

          await gpuRenderer.init();

          if (this.disposed) {
            gpuRenderer.dispose();
            return;
          }

          this.renderer = gpuRenderer as unknown as GenericRenderer;
          this.backend = 'webgpu';
          initializedWebGPU = true;

          try {
            const pmrem = new threeWebGPU.PMREMGenerator(gpuRenderer);
            const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
            this.envTexture = envRT.texture;
            this.scene.environment = this.envTexture;
            pmrem.dispose();
          } catch {
            // Optional on experimental WebGPU adapters
          }
        }
      } catch {
        initializedWebGPU = false;
      }
    }

    if (!initializedWebGPU) {
      if (this.disposed) return;

      const glRenderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
        preserveDrawingBuffer: this.isSoftwareGl,
      });
      glRenderer.outputColorSpace = THREE.SRGBColorSpace;
      glRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      glRenderer.toneMappingExposure = 1.05;
      glRenderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      glRenderer.setSize(width, height);
      glRenderer.shadowMap.enabled = !this.isSoftwareGl;
      glRenderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const pmrem = new THREE.PMREMGenerator(glRenderer);
      this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = this.envTexture;
      pmrem.dispose();

      this.renderer = glRenderer as unknown as GenericRenderer;
      this.backend = 'webgl';
    }

    if (this.disposed || !this.renderer) return;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    canvas.addEventListener('webglcontextlost', this.handleContextLostBound);
    canvas.addEventListener('pointerdown', this.handlePointerDownBound);
    canvas.addEventListener('pointerup', this.handlePointerUpBound);
    this.container.appendChild(canvas);

    const controls = new OrbitControls(this.camera, canvas);
    controls.target.set(0, 0.95, 0);
    controls.enableDamping = !this.isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.panSpeed = 1.0;
    controls.minDistance = 0.6;
    controls.maxDistance = 18.0;
    controls.minPolarAngle = 0.05;
    controls.maxPolarAngle = Math.PI * 0.95;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.update();
    controls.addEventListener('start', () => {
      // Cancel scripted axis glide immediately if user manually orbits/zooms
      this.cameraTransition = null;
      if (this.activeCameraPreset !== 'free') {
        this.activeCameraPreset = 'free';
        this.callbacks.onCameraPresetChange?.('free');
      }
    });
    this.controls = controls;

    // Setup TransformControls gizmo for joint pins
    const tc = new TransformControls(this.camera, canvas);
    tc.setMode('translate');
    tc.setSize(0.62);
    tc.addEventListener('dragging-changed', (event) => {
      if (this.controls) {
        this.controls.enabled = !event.value;
      }
      if (event.value) {
        this.gizmoWasDragging = true;
        this.cameraTransition = null;
        this.dragStartJointSnapshot = this.jointPositions
          ? cloneJointPositions(this.jointPositions)
          : null;
        if (this.selectedJointId && this.jointPositions) {
          const p = this.jointPositions[this.selectedJointId];
          this.lastPrimaryPinPos = new THREE.Vector3(p.x, p.y, p.z);
        }
      } else if (this.dragStartJointSnapshot && this.jointPositions) {
        const nextUndo = pushJointSnapshot(
          this.jointUndoStack,
          this.dragStartJointSnapshot,
          this.jointPositions,
        );
        if (nextUndo !== this.jointUndoStack) {
          this.jointUndoStack = nextUndo;
          this.jointRedoStack = [];
        }
        this.dragStartJointSnapshot = null;
        if (this.selectedJointId) {
          const p = this.jointPositions[this.selectedJointId];
          this.lastPrimaryPinPos = new THREE.Vector3(p.x, p.y, p.z);
        } else {
          this.lastPrimaryPinPos = null;
        }
        this.emitHistoryStatus();
      }
    });
    tc.addEventListener('objectChange', () => {
      this.onGizmoObjectChanged();
    });
    const tcHelper = tc.getHelper();
    tcHelper.visible = false;
    this.scene.add(tcHelper);
    this.transformControls = tc;

    window.addEventListener('resize', this.handleResizeBound);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.onResize();
      });
      this.resizeObserver.observe(this.container);
    }
    this.onResize();
    this.callbacks.onRendererReady?.(this.backend);

    await this.loadDefaultModel();

    if (!this.disposed) {
      this.lastTickTime = performance.now();
      this.startLoop();
    }
  }

  private async loadDefaultModel(): Promise<void> {
    try {
      const response = await fetch('/karakter.glb');
      if (response.ok) {
        const buffer = await response.arrayBuffer();
        if (this.isValidGltfOrGlbBuffer(buffer)) {
          const gltf = await this.gltfLoader.parseAsync(buffer, '/');
          this.mountNormalizedModel(gltf.scene, 'karakter.glb', 'karakter');
          return;
        }
      }
    } catch {
      // Missing /karakter.glb falls back cleanly to composite Chibi mascot
    }

    if (!this.disposed) {
      const chibi = createChibiFallbackCharacter();
      this.mountNormalizedModel(chibi, 'Karakter Chibi (Default)', 'chibi-fallback');
    }
  }

  private isValidGltfOrGlbBuffer(buffer: ArrayBuffer): boolean {
    if (buffer.byteLength < 12) return false;
    const view = new DataView(buffer);
    if (view.getUint32(0, true) === 0x46546c67) {
      return true;
    }
    const head = new TextDecoder().decode(new Uint8Array(buffer.slice(0, 64))).trimStart();
    return head.startsWith('{');
  }

  public async loadFromFile(file: File): Promise<void> {
    if (this.disposed) return;

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.glb') && !lower.endsWith('.gltf')) {
      this.callbacks.onError?.('Format tidak didukung. Pilih file .GLB atau .GLTF.');
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      if (!this.isValidGltfOrGlbBuffer(buffer)) {
        this.callbacks.onError?.('File .GLB tidak valid atau rusak.');
        return;
      }

      const gltf = await this.gltfLoader.parseAsync(buffer, '');
      if (this.disposed) return;

      this.mountNormalizedModel(gltf.scene, file.name, 'uploaded');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat model .GLB.';
      this.callbacks.onError?.(`Gagal memproses model: ${msg}`);
    }
  }

  private mountNormalizedModel(
    rawModel: THREE.Object3D,
    name: string,
    source: ModelSource,
  ): void {
    // Clear any existing rig & model
    this.clearRigState();

    if (this.activeModelWrapper) {
      this.tiltGroup.remove(this.activeModelWrapper);
      disposeObject3D(this.activeModelWrapper);
      this.activeModelWrapper = null;
    }
    if (this.staticBackupWrapper) {
      disposeObject3D(this.staticBackupWrapper);
      this.staticBackupWrapper = null;
    }

    const { wrapper, meshCount, triangleCount } = normalizeModelToFeetPivot(rawModel, 2.0);
    this.activeModelWrapper = wrapper;
    this.staticBackupWrapper = wrapper.clone(true);
    this.tiltGroup.add(wrapper);

    // Measure normalized bounds in rig space
    wrapper.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(wrapper);
    if (!box.isEmpty()) {
      this.modelBoundsMin.copy(box.min);
      this.modelBoundsMax.copy(box.max);
    }

    // Build initial 23 joint pins based on normalized geometry
    this.jointUndoStack = [];
    this.jointRedoStack = [];
    this.emitHistoryStatus();
    this.resetJointPositions(false);

    applyRenderMode(wrapper, this.renderMode);
    this.snapToNeutralPose();

    if (this.controls) {
      this.camera.position.set(0, 1.65, 4.65);
      this.controls.target.set(0, 0.95, 0);
      this.controls.update();
    }

    this.callbacks.onModelLoaded?.({
      name,
      source,
      meshCount,
      triangleCount,
    });
  }

  private clearRigState(): void {
    this.isRigged = false;
    this.activeRig = null;
    this.boneTestPose = createZeroBoneTestPose();
    this.currentSkeletalPose = createNeutralSkeletalPose();
    this.callbacks.onRigStatusChange?.(false);

    if (this.transformControls) {
      this.transformControls.detach();
      this.transformControls.getHelper().visible = false;
    }
    this.selectedJointId = null;
    this.selectedJointIds = [];
    this.multiSelectMode = false;
    this.lastPrimaryPinPos = null;
    this.callbacks.onSelectedJointChange?.(null);
    this.callbacks.onSelectedJointsChange?.([]);
    this.callbacks.onMultiSelectModeChange?.(false);
  }

  private snapToNeutralPose(): void {
    this.animatorState = createInitialAnimatorState();
    this.rootGroup.position.set(0, 0, 0);
    this.rootGroup.rotation.set(0, 0, 0);
    this.pivotGroup.position.set(0, 0, 0);
    this.pivotGroup.rotation.set(0, 0, 0);
    this.pivotGroup.scale.set(1, 1, 1);
    this.tiltGroup.position.set(0, 0, 0);
    this.tiltGroup.rotation.set(0, 0, 0);

    this.contactShadow.position.set(0, 0.002, 0);
    this.contactShadow.scale.setScalar(1);
    this.contactShadowMat.opacity = 0.16;

    if (this.activeRig) {
      this.currentSkeletalPose = createNeutralSkeletalPose();
      for (const desc of JOINT_DESCRIPTORS) {
        this.activeRig.bonesById[desc.id].rotation.set(0, 0, 0);
      }
    }

    this.reportAnimStateIfChanged('idle');
  }

  private createJointLabelTexture(text: string): { tex: THREE.CanvasTexture; aspect: number } {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const font = '600 24px Inter, system-ui, -apple-system, sans-serif';
    let textWidth = 120;
    if (ctx) {
      ctx.font = font;
      textWidth = Math.ceil(ctx.measureText(text).width);
    }
    const padX = 18;
    const width = Math.max(64, textWidth + padX * 2);
    const height = 44;
    canvas.width = width;
    canvas.height = height;

    if (ctx) {
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.92)';
      ctx.lineWidth = 2.5;
      const r = 10;
      ctx.beginPath();
      ctx.moveTo(r, 2);
      ctx.lineTo(width - r, 2);
      ctx.quadraticCurveTo(width - 2, 2, width - 2, r);
      ctx.lineTo(width - 2, height - r);
      ctx.quadraticCurveTo(width - 2, height - 2, width - r, height - 2);
      ctx.lineTo(r, height - 2);
      ctx.quadraticCurveTo(2, height - 2, 2, height - r);
      ctx.lineTo(2, r);
      ctx.quadraticCurveTo(2, 2, r, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.font = font;
      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText(text, width / 2, height / 2 + 1);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return { tex, aspect: width / height };
  }

  private disposeSelectedJointLabel(): void {
    if (this.selectedJointLabelSprite) {
      this.rigOverlayGroup.remove(this.selectedJointLabelSprite);
      this.selectedJointLabelSprite = null;
    }
    this.selectedJointLabelTex?.dispose();
    this.selectedJointLabelTex = null;
    this.selectedJointLabelMat?.dispose();
    this.selectedJointLabelMat = null;
    this.selectedJointLabelCurrentId = null;
    this.selectedJointLabelCurrentText = null;
  }

  private updateSelectedJointLabel(jointId: JointId | null): void {
    const sprite = this.selectedJointLabelSprite;
    const mat = this.selectedJointLabelMat;
    if (!sprite || !mat) return;

    if (!this.isRiggingMode || !jointId) {
      sprite.visible = false;
      return;
    }

    const pin = this.jointPinMeshes.get(jointId);
    const desc = JOINT_DESCRIPTORS.find((d) => d.id === jointId);
    if (!pin || !desc) {
      sprite.visible = false;
      return;
    }

    const extraCount =
      this.selectedJointIds.length > 1 ? this.selectedJointIds.length - 1 : 0;
    const labelText = extraCount > 0 ? `${desc.label} (+${extraCount})` : desc.label;

    if (
      this.selectedJointLabelCurrentId !== jointId ||
      this.selectedJointLabelCurrentText !== labelText ||
      !this.selectedJointLabelTex
    ) {
      this.selectedJointLabelTex?.dispose();
      const { tex, aspect } = this.createJointLabelTexture(labelText);
      this.selectedJointLabelTex = tex;
      this.selectedJointLabelCurrentId = jointId;
      this.selectedJointLabelCurrentText = labelText;
      mat.map = tex;
      mat.needsUpdate = true;
      const labelHeight = 0.068;
      sprite.scale.set(labelHeight * aspect, labelHeight, 1);
    }

    sprite.position.copy(pin.position);
    sprite.visible = true;
  }

  private syncSelectedJointLabelPosition(): void {
    if (!this.selectedJointLabelSprite || !this.selectedJointId) return;
    const pin = this.jointPinMeshes.get(this.selectedJointId);
    if (pin) {
      this.selectedJointLabelSprite.position.copy(pin.position);
    }
  }

  private rebuildRigOverlay(): void {
    // Clear existing pins, hit proxies, label sprite & lines
    while (this.rigOverlayGroup.children.length > 0) {
      const child = this.rigOverlayGroup.children[0];
      this.rigOverlayGroup.remove(child);
    }
    this.jointPinMeshes.forEach((m) => {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
    this.jointPinMeshes.clear();
    this.jointHitMeshes.forEach((h) => {
      h.geometry.dispose();
      (h.material as THREE.Material).dispose();
    });
    this.jointHitMeshes = [];
    this.disposeSelectedJointLabel();

    if (this.boneLinesGeom) {
      this.boneLinesGeom.dispose();
      this.boneLinesGeom = null;
    }
    if (this.boneLinesMesh) {
      (this.boneLinesMesh.material as THREE.Material).dispose();
      this.boneLinesMesh = null;
    }

    if (!this.jointPositions) return;

    // 1. Color-coded Bone lines rendered on top of model (depthTest: false)
    const linePositions = new Float32Array(BONE_CONNECTIONS.length * 2 * 3);
    const lineColors = new Float32Array(BONE_CONNECTIONS.length * 2 * 3);
    const tmpColor = new THREE.Color();
    BONE_CONNECTIONS.forEach((conn, i) => {
      tmpColor.setHex(LINE_COLOR_BY_GROUP[conn.group]);
      const base = i * 6;
      lineColors[base] = tmpColor.r;
      lineColors[base + 1] = tmpColor.g;
      lineColors[base + 2] = tmpColor.b;
      lineColors[base + 3] = tmpColor.r;
      lineColors[base + 4] = tmpColor.g;
      lineColors[base + 5] = tmpColor.b;
    });

    const lineGeom = new THREE.BufferGeometry();
    lineGeom.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    lineGeom.setAttribute('color', new THREE.BufferAttribute(lineColors, 3));
    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.92,
    });
    const lines = new THREE.LineSegments(lineGeom, lineMat);
    lines.renderOrder = 999;
    lines.frustumCulled = false;
    this.boneLinesGeom = lineGeom;
    this.boneLinesMesh = lines;
    this.rigOverlayGroup.add(lines);

    // 2. 23 Smaller Color-Coded Joint Pins + Transparent Hit Proxies
    for (const desc of JOINT_DESCRIPTORS) {
      const pos = this.jointPositions[desc.id];
      const isFace = desc.group === 'face';
      const pinGeo = new THREE.SphereGeometry(isFace ? 0.013 : 0.021, 14, 12);
      const pinMat = new THREE.MeshBasicMaterial({
        color: PIN_COLOR_BY_GROUP[desc.group],
        depthTest: false,
        depthWrite: false,
        transparent: true,
        opacity: 0.96,
      });
      const pin = new THREE.Mesh(pinGeo, pinMat);
      pin.name = `JointPin_${desc.id}`;
      pin.userData.jointId = desc.id;
      pin.position.set(pos.x, pos.y, pos.z);
      pin.renderOrder = 1000;

      // Invisible enlarged hit-proxy sphere so small pins remain effortless to tap/click
      const hitGeo = new THREE.SphereGeometry(isFace ? 0.026 : 0.038, 10, 8);
      const hitMat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
      });
      const hitProxy = new THREE.Mesh(hitGeo, hitMat);
      hitProxy.userData.jointId = desc.id;
      pin.add(hitProxy);
      this.jointHitMeshes.push(hitProxy);

      this.rigOverlayGroup.add(pin);
      this.jointPinMeshes.set(desc.id, pin);
    }

    // 3. Floating label sprite anchored right beside the currently selected pin
    const labelMat = new THREE.SpriteMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const labelSprite = new THREE.Sprite(labelMat);
    labelSprite.name = 'SelectedJointLabelSprite';
    labelSprite.center.set(-0.16, -0.35);
    labelSprite.renderOrder = 1005;
    labelSprite.visible = false;
    this.selectedJointLabelMat = labelMat;
    this.selectedJointLabelSprite = labelSprite;
    this.rigOverlayGroup.add(labelSprite);

    this.updateBoneLinesGeometry();
    this.refreshJointPinColors();
    this.updateSelectedJointLabel(this.selectedJointId);
  }

  private updateBoneLinesGeometry(): void {
    if (!this.boneLinesGeom || !this.jointPositions) return;
    const attr = this.boneLinesGeom.getAttribute('position') as THREE.BufferAttribute;
    let idx = 0;
    for (const conn of BONE_CONNECTIONS) {
      const a = this.jointPositions[conn.from];
      const b = this.jointPositions[conn.to];
      attr.setXYZ(idx++, a.x, a.y, a.z);
      attr.setXYZ(idx++, b.x, b.y, b.z);
    }
    attr.needsUpdate = true;
  }

  private syncAllPinMeshesFromPositions(): void {
    if (!this.jointPositions) return;
    for (const desc of JOINT_DESCRIPTORS) {
      const pin = this.jointPinMeshes.get(desc.id);
      const pos = this.jointPositions[desc.id];
      if (pin && pos) {
        pin.position.set(pos.x, pos.y, pos.z);
      }
    }
  }

  private refreshJointPinColors(): void {
    const selectedSet = new Set<JointId>(this.selectedJointIds);
    for (const desc of JOINT_DESCRIPTORS) {
      const pin = this.jointPinMeshes.get(desc.id);
      if (!pin) continue;
      const mat = pin.material as THREE.MeshBasicMaterial;
      if (this.selectedJointId === desc.id) {
        mat.color.setHex(SELECTED_PIN_COLOR);
        pin.scale.setScalar(1.32);
      } else if (selectedSet.has(desc.id)) {
        mat.color.setHex(MULTI_SELECTED_PIN_COLOR);
        pin.scale.setScalar(1.22);
      } else {
        mat.color.setHex(PIN_COLOR_BY_GROUP[desc.group]);
        pin.scale.setScalar(1.0);
      }
    }
  }

  private onGizmoObjectChanged(): void {
    if (!this.selectedJointId || !this.jointPositions) return;
    const pin = this.jointPinMeshes.get(this.selectedJointId);
    if (!pin) return;

    const prevPos = this.lastPrimaryPinPos
      ? this.lastPrimaryPinPos
      : new THREE.Vector3(
          this.jointPositions[this.selectedJointId].x,
          this.jointPositions[this.selectedJointId].y,
          this.jointPositions[this.selectedJointId].z,
        );

    const delta = {
      x: pin.position.x - prevPos.x,
      y: pin.position.y - prevPos.y,
      z: pin.position.z - prevPos.z,
    };

    const activeSelection =
      this.selectedJointIds.length > 0 ? this.selectedJointIds : [this.selectedJointId];
    const centerX = (this.modelBoundsMin.x + this.modelBoundsMax.x) * 0.5;

    this.jointPositions = applyMultiJointDelta(
      this.jointPositions,
      activeSelection,
      delta,
      this.symmetryEnabled,
      centerX,
    );

    this.syncAllPinMeshesFromPositions();
    const updatedPrimary = this.jointPositions[this.selectedJointId];
    this.lastPrimaryPinPos = new THREE.Vector3(
      updatedPrimary.x,
      updatedPrimary.y,
      updatedPrimary.z,
    );

    this.updateBoneLinesGeometry();
    this.syncSelectedJointLabelPosition();
  }

  private onCanvasPointerDown(e: PointerEvent): void {
    this.pointerDownXY = { x: e.clientX, y: e.clientY };
    this.gizmoPointerActive = Boolean(
      this.transformControls?.dragging || this.transformControls?.axis,
    );
    this.gizmoWasDragging = false;
  }

  private onCanvasPointerUp(e: PointerEvent): void {
    const wasGizmo =
      this.gizmoPointerActive || this.gizmoWasDragging || this.transformControls?.dragging;
    this.gizmoPointerActive = false;
    this.gizmoWasDragging = false;

    if (!this.isRiggingMode || !this.renderer || wasGizmo) return;

    // Ignore drags (camera orbit) > 6px
    const moveDist = Math.hypot(
      e.clientX - this.pointerDownXY.x,
      e.clientY - this.pointerDownXY.y,
    );
    if (moveDist > 6) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.jointHitMeshes, false);

    if (hits.length > 0) {
      const hitJointId = hits[0].object.userData.jointId as JointId | undefined;
      if (hitJointId) {
        const additive = e.shiftKey || this.multiSelectMode;
        this.selectJoint(hitJointId, additive);
      }
    }
  }

  public setMultiSelectMode(enabled: boolean): void {
    this.multiSelectMode = enabled;
    this.callbacks.onMultiSelectModeChange?.(enabled);
  }

  public setSelectedJoints(jointIds: JointId[], primaryJointId?: JointId | null): void {
    const unique = Array.from(new Set(jointIds));
    if (unique.length === 0) {
      this.selectJoint(null, false);
      return;
    }

    const primary =
      primaryJointId && unique.includes(primaryJointId)
        ? primaryJointId
        : unique[unique.length - 1];

    this.selectedJointIds = unique;
    this.selectedJointId = primary;
    const primaryPos = this.jointPositions?.[primary];
    this.lastPrimaryPinPos = primaryPos
      ? new THREE.Vector3(primaryPos.x, primaryPos.y, primaryPos.z)
      : null;

    this.refreshJointPinColors();
    this.updateSelectedJointLabel(primary);
    this.callbacks.onSelectedJointChange?.(primary);
    this.callbacks.onSelectedJointsChange?.([...unique]);

    if (!this.transformControls) return;
    if (this.isRiggingMode) {
      const pin = this.jointPinMeshes.get(primary);
      if (pin) {
        this.transformControls.attach(pin);
        this.transformControls.getHelper().visible = true;
        return;
      }
    }

    this.transformControls.detach();
    this.transformControls.getHelper().visible = false;
  }

  public selectJoint(jointId: JointId | null, additive = false): void {
    if (!jointId) {
      this.selectedJointId = null;
      this.selectedJointIds = [];
      this.lastPrimaryPinPos = null;
      this.refreshJointPinColors();
      this.updateSelectedJointLabel(null);
      this.callbacks.onSelectedJointChange?.(null);
      this.callbacks.onSelectedJointsChange?.([]);
      if (this.transformControls) {
        this.transformControls.detach();
        this.transformControls.getHelper().visible = false;
      }
      return;
    }

    const res = toggleJointSelection(
      this.selectedJointIds,
      this.selectedJointId,
      jointId,
      additive,
    );
    this.selectedJointIds = res.selectedIds;
    this.selectedJointId = res.primaryId;

    const primaryPos = this.jointPositions?.[this.selectedJointId];
    this.lastPrimaryPinPos = primaryPos
      ? new THREE.Vector3(primaryPos.x, primaryPos.y, primaryPos.z)
      : null;

    this.refreshJointPinColors();
    this.updateSelectedJointLabel(this.selectedJointId);
    this.callbacks.onSelectedJointChange?.(this.selectedJointId);
    this.callbacks.onSelectedJointsChange?.([...this.selectedJointIds]);

    if (!this.transformControls) return;
    if (this.isRiggingMode && this.selectedJointId) {
      const pin = this.jointPinMeshes.get(this.selectedJointId);
      if (pin) {
        this.transformControls.attach(pin);
        this.transformControls.getHelper().visible = true;
        return;
      }
    }

    this.transformControls.detach();
    this.transformControls.getHelper().visible = false;
  }

  public setRiggingMode(enabled: boolean): void {
    this.isRiggingMode = enabled;
    this.rigOverlayGroup.visible = enabled;

    if (enabled) {
      // Pause animation and restore character to neutral rest pose
      this.snapToNeutralPose();
      this.boneTestPose = createZeroBoneTestPose();
      this.setCameraAxisPreset('free');
      if (this.selectedJointIds.length > 0) {
        this.setSelectedJoints(this.selectedJointIds, this.selectedJointId);
      } else {
        this.selectJoint(this.selectedJointId ?? 'hips', false);
      }
    } else {
      this.cameraTransition = null;
      this.activeCameraPreset = 'free';
      this.callbacks.onCameraPresetChange?.('free');
      this.setMultiSelectMode(false);
      this.updateSelectedJointLabel(null);
      if (this.transformControls) {
        this.transformControls.detach();
        this.transformControls.getHelper().visible = false;
      }
      if (this.controls) {
        this.controls.enabled = true;
      }
    }
  }

  public setSymmetryEnabled(enabled: boolean): void {
    this.symmetryEnabled = enabled;
  }

  public resetJointPositions(recordUndo = true): void {
    const sourceRoot = this.staticBackupWrapper ?? this.activeModelWrapper;
    let nextPositions: JointPositionMap;
    if (sourceRoot) {
      const analysis = analyzeCharacterAnatomy(
        sourceRoot,
        this.modelBoundsMin,
        this.modelBoundsMax,
      );
      nextPositions = analysis.joints;
      this.armRestElevationRad = analysis.armRestElevationRad;
    } else {
      nextPositions = computeAutoJointPositions(
        this.modelBoundsMin,
        this.modelBoundsMax,
      );
      this.armRestElevationRad = 0;
    }

    if (recordUndo && this.jointPositions) {
      const nextUndo = pushJointSnapshot(
        this.jointUndoStack,
        this.jointPositions,
        nextPositions,
      );
      if (nextUndo !== this.jointUndoStack) {
        this.jointUndoStack = nextUndo;
        this.jointRedoStack = [];
      }
      this.emitHistoryStatus();
    }

    this.jointPositions = nextPositions;
    this.rebuildRigOverlay();
    if (this.isRiggingMode) {
      if (this.selectedJointIds.length > 0) {
        this.setSelectedJoints(this.selectedJointIds, this.selectedJointId);
      } else {
        this.selectJoint(this.selectedJointId ?? 'hips', false);
      }
    }
  }

  private emitHistoryStatus(): void {
    this.callbacks.onCanUndoChange?.(this.jointUndoStack.length > 0);
    this.callbacks.onCanRedoChange?.(this.jointRedoStack.length > 0);
  }

  private applyRestoredJointSnapshot(snapshot: JointPositionMap): void {
    this.jointPositions = snapshot;
    this.syncAllPinMeshesFromPositions();
    this.updateBoneLinesGeometry();
    this.refreshJointPinColors();

    if (this.isRiggingMode) {
      if (this.selectedJointIds.length > 0) {
        this.setSelectedJoints(this.selectedJointIds, this.selectedJointId);
      } else {
        this.selectJoint(this.selectedJointId ?? 'hips', false);
      }
    }

    this.emitHistoryStatus();
  }

  public undoJointEdit(): boolean {
    if (!this.jointPositions) return false;
    const result = applyJointUndo(
      { undoStack: this.jointUndoStack, redoStack: this.jointRedoStack },
      this.jointPositions,
    );
    if (!result.nextPositions) return false;

    this.jointUndoStack = result.history.undoStack;
    this.jointRedoStack = result.history.redoStack;
    this.applyRestoredJointSnapshot(result.nextPositions);
    return true;
  }

  public redoJointEdit(): boolean {
    if (!this.jointPositions) return false;
    const result = applyJointRedo(
      { undoStack: this.jointUndoStack, redoStack: this.jointRedoStack },
      this.jointPositions,
    );
    if (!result.nextPositions) return false;

    this.jointUndoStack = result.history.undoStack;
    this.jointRedoStack = result.history.redoStack;
    this.applyRestoredJointSnapshot(result.nextPositions);
    return true;
  }

  public setCameraAxisPreset(preset: CameraAxisPreset): void {
    this.activeCameraPreset = preset;
    this.callbacks.onCameraPresetChange?.(preset);
    if (!this.controls) return;

    const { worldX, worldZ } = this.animatorState.pose;
    const height = Math.max(this.modelBoundsMax.y - this.modelBoundsMin.y, 0.5);
    const centerY = this.modelBoundsMin.y + height * 0.49;

    let distance = 4.45;
    let targetX = worldX;
    let targetY = centerY;
    let targetZ = worldZ;

    if (preset !== 'free' && this.controls) {
      const currentTarget = this.cameraTransition
        ? this.cameraTransition.endTarget
        : this.controls.target;
      const currentDist = this.cameraTransition
        ? this.cameraTransition.endRadius
        : this.camera.position.distanceTo(this.controls.target);
      distance = Math.max(currentDist, 0.6);
      targetX = currentTarget.x;
      targetY = currentTarget.y;
      targetZ = currentTarget.z;
    }

    const viewPose = computeCameraPresetPose(preset, targetX, targetZ, targetY, distance);

    // Flush any residual OrbitControls inertia before rotating to the selected perspective
    const prevDamping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = prevDamping;

    const startPose = {
      position: {
        x: this.camera.position.x,
        y: this.camera.position.y,
        z: this.camera.position.z,
      },
      target: {
        x: this.controls.target.x,
        y: this.controls.target.y,
        z: this.controls.target.z,
      },
    };

    const transition = createSphericalCameraTransition(startPose, viewPose, 0.26);
    if (transition.duration <= 0) {
      this.camera.position.set(viewPose.position.x, viewPose.position.y, viewPose.position.z);
      this.controls.target.set(viewPose.target.x, viewPose.target.y, viewPose.target.z);
      this.cameraTransition = null;
      this.controls.update();
      return;
    }
    this.cameraTransition = transition;
  }

  public setPanMode(enabled: boolean): void {
    this.isPanMode = enabled;
    if (this.controls) {
      this.controls.mouseButtons.LEFT = enabled ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
      this.controls.touches.ONE = enabled ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    }
    if (this.renderer) {
      this.renderer.domElement.style.cursor = enabled ? 'grab' : 'default';
    }
    this.callbacks.onPanModeChange?.(enabled);
  }

  public getIsPanMode(): boolean {
    return this.isPanMode;
  }

  public panCamera(dx: number, dy: number): void {
    if (!this.controls) return;
    this.cameraTransition = null;
    if (this.activeCameraPreset !== 'free') {
      this.activeCameraPreset = 'free';
      this.callbacks.onCameraPresetChange?.('free');
    }
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const panOffset = new THREE.Vector3()
      .addScaledVector(right, dx)
      .addScaledVector(up, dy);
    this.camera.position.add(panOffset);
    this.controls.target.add(panOffset);
    this.controls.update();
  }

  public zoomCamera(factor: number): void {
    if (!this.controls) return;
    this.cameraTransition = null;
    const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const dist = offset.length();
    const newDist = Math.max(0.6, Math.min(18.0, dist * factor));
    offset.setLength(newDist);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  public nudgeSelectedJoint(screenDx: number, screenDy: number): boolean {
    if (!this.selectedJointId || !this.jointPositions) return false;
    const pin = this.jointPinMeshes.get(this.selectedJointId);
    if (!pin) return false;

    const snapshot = cloneJointPositions(this.jointPositions);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const offset = new THREE.Vector3()
      .addScaledVector(right, screenDx)
      .addScaledVector(up, screenDy);

    const activeSelection =
      this.selectedJointIds.length > 0 ? this.selectedJointIds : [this.selectedJointId];
    const centerX = (this.modelBoundsMin.x + this.modelBoundsMax.x) * 0.5;

    this.jointPositions = applyMultiJointDelta(
      this.jointPositions,
      activeSelection,
      { x: offset.x, y: offset.y, z: offset.z },
      this.symmetryEnabled,
      centerX,
    );

    this.syncAllPinMeshesFromPositions();
    const updatedPrimary = this.jointPositions[this.selectedJointId];
    this.lastPrimaryPinPos = new THREE.Vector3(
      updatedPrimary.x,
      updatedPrimary.y,
      updatedPrimary.z,
    );

    const nextUndo = pushJointSnapshot(this.jointUndoStack, snapshot, this.jointPositions);
    if (nextUndo !== this.jointUndoStack) {
      this.jointUndoStack = nextUndo;
      this.jointRedoStack = [];
    }
    this.emitHistoryStatus();

    this.updateBoneLinesGeometry();
    this.syncSelectedJointLabelPosition();

    if (this.transformControls && this.transformControls.object === pin) {
      this.transformControls.attach(pin);
    }
    return true;
  }

  public async downloadRiggedModel(baseName = 'karakter'): Promise<ExportResult> {
    if (!this.activeRig) {
      throw new Error('Karakter belum di-rig. Terapkan rig terlebih dahulu sebelum mengunduh.');
    }
    return exportRiggedGLB(this.activeRig.rigRoot, baseName);
  }

  public applyAutoRig(): void {
    if (!this.staticBackupWrapper || !this.jointPositions) return;

    this.snapToNeutralPose();

    const j = this.jointPositions;
    const armElevL = Math.atan2(
      Math.max(0, j.wristL.x - j.shoulderL.x),
      Math.max(0.01, j.shoulderL.y - j.wristL.y),
    );
    const armElevR = Math.atan2(
      Math.max(0, j.shoulderR.x - j.wristR.x),
      Math.max(0.01, j.shoulderR.y - j.wristR.y),
    );
    this.armRestElevationRad = (armElevL + armElevR) * 0.5;

    const rigResult = buildSkinnedRigFromStaticGroup(
      this.staticBackupWrapper,
      this.jointPositions,
      this.modelBoundsMin.y,
      this.modelBoundsMax.y,
    );

    if (this.activeModelWrapper) {
      this.tiltGroup.remove(this.activeModelWrapper);
      disposeObject3D(this.activeModelWrapper);
    }

    this.activeModelWrapper = rigResult.rigRoot;
    this.activeRig = rigResult;
    this.isRigged = true;
    this.currentSkeletalPose = createNeutralSkeletalPose();
    this.tiltGroup.add(rigResult.rigRoot);

    // Re-apply current visual mode (Textured Asli or Wireframe Solid) onto SkinnedMeshes
    applyRenderMode(rigResult.rigRoot, this.renderMode);

    // Exit rigging gizmo mode so user can immediately animate or test bones
    this.setRiggingMode(false);
    this.callbacks.onRigStatusChange?.(true);
  }

  public setBoneTestPose(pose: BoneTestPoseDegrees): void {
    this.boneTestPose = { ...pose };
  }

  public setRenderMode(mode: RenderMode): void {
    this.renderMode = mode;
    if (this.activeModelWrapper) {
      applyRenderMode(this.activeModelWrapper, mode);
    }
  }

  public setInput(input: Partial<CharacterInputState>): void {
    if (input.strafe !== undefined) this.inputState.strafe = input.strafe;
    if (input.forward !== undefined) this.inputState.forward = input.forward;
    if (input.sprint !== undefined) this.inputState.sprint = input.sprint;
  }

  public triggerAnimation(state: AnimationState): void {
    if (this.isRiggingMode) return;
    triggerAnimationState(this.animatorState, state);
    this.reportAnimStateIfChanged(this.animatorState.activeState);
  }

  public resetCameraView(): void {
    if (!this.controls) return;
    this.cameraTransition = null;
    this.activeCameraPreset = 'free';
    this.callbacks.onCameraPresetChange?.('free');
    const { worldX, worldZ } = this.animatorState.pose;
    this.camera.position.set(worldX, 1.65, worldZ + 4.65);
    this.controls.target.set(worldX, 0.95, worldZ);
    this.controls.update();
  }

  private reportAnimStateIfChanged(nextState: AnimationState): void {
    if (nextState !== this.lastReportedAnim) {
      this.lastReportedAnim = nextState;
      this.callbacks.onAnimStateChange?.(nextState);
    }
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed || !this.renderer) return;

      const now = performance.now();
      const dt = Math.min((now - this.lastTickTime) / 1000, 0.05);
      this.lastTickTime = now;

      if (!this.isRiggingMode) {
        if (this.isRigged && this.activeRig && hasNonZeroBoneTestPose(this.boneTestPose)) {
          // Live Bone Test Slider inspection mode
          const targetPose = computeBoneTestTargetPose(this.boneTestPose);
          dampSkeletalPose(this.currentSkeletalPose, targetPose, 22, dt);
          this.applyCurrentSkeletalPoseToBones();

          this.pivotGroup.position.y = 0;
          this.pivotGroup.rotation.y = 0;
          this.pivotGroup.scale.set(1, 1, 1);
          this.tiltGroup.position.y = 0;
          this.tiltGroup.rotation.set(0, 0, 0);
        } else {
          this.camera.getWorldDirection(this.camForward);
          this.camForward.y = 0;

          const prevX = this.animatorState.pose.worldX;
          const prevZ = this.animatorState.pose.worldZ;

          const activeState = stepProceduralAnimator(
            this.animatorState,
            dt,
            this.inputState,
            this.camForward.x,
            this.camForward.z,
          );
          this.reportAnimStateIfChanged(activeState);

          const pose = this.animatorState.pose;
          const dx = pose.worldX - prevX;
          const dz = pose.worldZ - prevZ;

          this.rootGroup.position.set(pose.worldX, 0, pose.worldZ);
          this.rootGroup.rotation.y = pose.facingYaw;

          if (this.isRigged && this.activeRig) {
            // Human-like Skeletal Kinematics on SkinnedMesh
            const oneShotDuration =
              activeState === 'jump' ? JUMP_DURATION : ACTION_DURATION;
            const oneShotProgress =
              oneShotDuration > 0
                ? this.animatorState.oneShotTime / oneShotDuration
                : 0;

            const targetSkeletal = computeSkeletalAnimTargetPose(
              activeState,
              this.animatorState.cycleTime,
              oneShotProgress,
            );
            compensateBindPoseArmElevation(targetSkeletal, this.armRestElevationRad);
            dampSkeletalPose(this.currentSkeletalPose, targetSkeletal, 18, dt);
            this.applyCurrentSkeletalPoseToBones();

            this.pivotGroup.position.y = pose.jumpY;
            this.pivotGroup.rotation.y = pose.spinYaw;
            this.pivotGroup.scale.set(1, 1, 1);

            this.tiltGroup.position.y = pose.bounceY * 0.55;
            this.tiltGroup.rotation.set(0, 0, pose.rollZ * 0.25);
          } else {
            // Unrigged procedural kinematics & squash-stretch fallback
            this.pivotGroup.position.y = pose.jumpY;
            this.pivotGroup.rotation.y = pose.spinYaw;
            this.pivotGroup.scale.set(pose.scaleX, pose.scaleY, pose.scaleZ);

            this.tiltGroup.position.y = pose.bounceY;
            this.tiltGroup.rotation.set(pose.pitchX, pose.twistY, pose.rollZ);
          }

          this.contactShadow.position.set(pose.worldX, 0.002, pose.worldZ);
          this.contactShadow.scale.setScalar(pose.shadowScale);
          this.contactShadowMat.opacity = pose.shadowOpacity;

          if (this.controls) {
            if (Math.abs(dx) > 1e-6 || Math.abs(dz) > 1e-6) {
              this.camera.position.x += dx;
              this.camera.position.z += dz;
              this.controls.target.x += dx;
              this.controls.target.z += dz;
            }
          }
        }
      }

      if (this.controls) {
        if (this.cameraTransition) {
          this.cameraTransition.elapsed += dt;
          const progress = this.cameraTransition.elapsed / this.cameraTransition.duration;
          const sampled = sampleSphericalCameraTransition(this.cameraTransition, progress);
          this.camera.position.set(sampled.position.x, sampled.position.y, sampled.position.z);
          this.controls.target.set(sampled.target.x, sampled.target.y, sampled.target.z);
          if (progress >= 1) {
            this.cameraTransition = null;
          }
          const prevDamping = this.controls.enableDamping;
          this.controls.enableDamping = false;
          this.controls.update();
          this.controls.enableDamping = prevDamping;
        } else {
          this.controls.update();
        }
      }

      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl && this.backend === 'webgl') {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  private applyCurrentSkeletalPoseToBones(): void {
    if (!this.activeRig) return;
    for (const desc of JOINT_DESCRIPTORS) {
      const e = this.currentSkeletalPose[desc.id];
      this.activeRig.bonesById[desc.id].rotation.set(e.x, e.y, e.z);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer?.getContext?.() as WebGL2RenderingContext | undefined;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }

    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private onResize(): void {
    if (this.disposed || !this.renderer) return;
    const rect = this.container.getBoundingClientRect();
    const width = Math.round(rect.width || this.container.clientWidth || window.innerWidth);
    const height = Math.round(rect.height || this.container.clientHeight || window.innerHeight);
    if (width < 2 || height < 2) return;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResizeBound);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    if (this.transformControls) {
      this.scene.remove(this.transformControls.getHelper());
      this.transformControls.dispose();
      this.transformControls = null;
    }

    if (this.controls) {
      this.controls.dispose();
      this.controls = null;
    }

    if (this.activeModelWrapper) {
      disposeObject3D(this.activeModelWrapper);
      this.activeModelWrapper = null;
    }
    if (this.staticBackupWrapper) {
      disposeObject3D(this.staticBackupWrapper);
      this.staticBackupWrapper = null;
    }

    this.jointPinMeshes.forEach((m) => {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
    this.jointPinMeshes.clear();
    this.jointHitMeshes.forEach((h) => {
      h.geometry.dispose();
      (h.material as THREE.Material).dispose();
    });
    this.jointHitMeshes = [];
    this.disposeSelectedJointLabel();
    this.boneLinesGeom?.dispose();
    if (this.boneLinesMesh) {
      (this.boneLinesMesh.material as THREE.Material).dispose();
    }

    this.contactShadow.geometry.dispose();
    this.contactShadowMat.dispose();
    this.contactShadowTex.dispose();
    this.envTexture?.dispose();

    if (this.renderer) {
      const canvas = this.renderer.domElement;
      canvas.removeEventListener('webglcontextlost', this.handleContextLostBound);
      canvas.removeEventListener('pointerdown', this.handlePointerDownBound);
      canvas.removeEventListener('pointerup', this.handlePointerUpBound);
      canvas.remove();
      this.renderer.dispose();
      this.renderer = null;
    }
  }
}
