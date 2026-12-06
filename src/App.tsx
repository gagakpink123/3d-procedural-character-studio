import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bone,
  Box,
  Grid,
  Maximize,
  Minimize,
  Download,
  RotateCcw,
  Sliders,
  Upload,
} from 'lucide-react';
import { AnimationBar } from './components/AnimationBar';
import { CameraPresetBar } from './components/CameraPresetBar';
import { RiggingPanel } from './components/RiggingPanel';
import { TouchActionPad } from './components/TouchActionPad';
import { VirtualJoystick } from './components/VirtualJoystick';
import { CharacterStage } from './three/CharacterStage';
import {
  JOINT_DESCRIPTORS,
  createZeroBoneTestPose,
  type BoneTestPoseDegrees,
  type CameraAxisPreset,
  type JointId,
} from './three/riggingTypes';
import type {
  AnimationState,
  ModelInfo,
  RenderMode,
  RendererBackend,
} from './three/types';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<CharacterStage | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [animState, setAnimState] = useState<AnimationState>('idle');
  const [renderMode, setRenderMode] = useState<RenderMode>('textured');
  const [rendererBackend, setRendererBackend] = useState<RendererBackend>('webgl');
  const [modelInfo, setModelInfo] = useState<ModelInfo>({
    name: 'Karakter Chibi (Default)',
    source: 'chibi-fallback',
    meshCount: 0,
    triangleCount: 0,
  });
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isTouchDetected, setIsTouchDetected] = useState(false);

  // Auto-rigging, Undo history, Camera axis preset & Bone Test state
  const [isRiggingMode, setIsRiggingMode] = useState(false);
  const [isRiggingPanelHidden, setIsRiggingPanelHidden] = useState(false);
  const [isRigged, setIsRigged] = useState(false);
  const [symmetryEnabled, setSymmetryEnabled] = useState(true);
  const [multiSelectEnabled, setMultiSelectEnabled] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraAxisPreset>('free');
  const [isPanMode, setIsPanMode] = useState(false);
  const [selectedJoint, setSelectedJoint] = useState<JointId | null>(null);
  const [selectedJointIds, setSelectedJointIds] = useState<JointId[]>([]);
  const [boneTestPose, setBoneTestPose] = useState<BoneTestPoseDegrees>(
    createZeroBoneTestPose,
  );
  const [isDownloading, setIsDownloading] = useState(false);
  const [successNotification, setSuccessNotification] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const handlePanCamera = useCallback((dx: number, dy: number) => {
    stageRef.current?.panCamera(dx, dy);
  }, []);

  const handleZoomCamera = useCallback((factor: number) => {
    stageRef.current?.zoomCamera(factor);
  }, []);

  const handleNudgeJoint = useCallback((dx: number, dy: number) => {
    stageRef.current?.nudgeSelectedJoint(dx, dy);
  }, []);

  // Track active keyboard movement keys without triggering React re-renders per keydown
  const keysPressedRef = useRef<Set<string>>(new Set());
  const joystickInputRef = useRef<{ strafe: number; forward: number }>({
    strafe: 0,
    forward: 0,
  });
  const touchSprintRef = useRef<boolean>(false);

  const resetBoneTestSliders = useCallback(() => {
    const zero = createZeroBoneTestPose();
    setBoneTestPose(zero);
    stageRef.current?.setBoneTestPose(zero);
  }, []);

  const syncCombinedInput = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const keys = keysPressedRef.current;
    let kbStrafe = 0;
    let kbForward = 0;

    if (keys.has('KeyA') || keys.has('ArrowLeft')) kbStrafe -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) kbStrafe += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) kbForward += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) kbForward += 1;

    const joy = joystickInputRef.current;
    const strafe = Math.max(-1, Math.min(1, kbStrafe + joy.strafe));
    const forward = Math.max(-1, Math.min(1, kbForward + joy.forward));
    const sprint =
      keys.has('ShiftLeft') || keys.has('ShiftRight') || touchSprintRef.current;

    if (Math.abs(strafe) > 0.05 || Math.abs(forward) > 0.05) {
      resetBoneTestSliders();
    }

    stage.setInput({ strafe, forward, sprint });
  }, [resetBoneTestSliders]);

  // Mount Three.js stage once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const stage = new CharacterStage(mount, {
      onAnimStateChange: (next) => setAnimState(next),
      onModelLoaded: (info) => {
        setModelInfo(info);
        setIsLoadingFile(false);
        setErrorMessage(null);
        setIsRiggingMode(false);
        setIsRiggingPanelHidden(false);
        setBoneTestPose(createZeroBoneTestPose());
      },
      onRendererReady: (backend) => setRendererBackend(backend),
      onRigStatusChange: (rigged) => setIsRigged(rigged),
      onSelectedJointChange: (jointId) => setSelectedJoint(jointId),
      onSelectedJointsChange: (jointIds) => setSelectedJointIds(jointIds),
      onMultiSelectModeChange: (enabled) => setMultiSelectEnabled(enabled),
      onCanUndoChange: (nextCanUndo) => setCanUndo(nextCanUndo),
      onCanRedoChange: (nextCanRedo) => setCanRedo(nextCanRedo),
      onCameraPresetChange: (preset) => setCameraPreset(preset),
      onPanModeChange: (pan) => setIsPanMode(pan),
      onError: (msg) => {
        setIsLoadingFile(false);
        setErrorMessage(msg);
      },
    });
    stageRef.current = stage;

    return () => {
      stage.dispose();
      stageRef.current = null;
    };
  }, []);

  // Detect coarse pointer / touch input automatically
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) {
      setIsTouchDetected(true);
    }
    const onFirstTouch = () => setIsTouchDetected(true);
    window.addEventListener('touchstart', onFirstTouch, { passive: true, once: true });
    return () => window.removeEventListener('touchstart', onFirstTouch);
  }, []);

  // Desktop keyboard controls (WASD, Arrows, Shift, Space, E)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) {
        if (isRiggingMode) {
          e.preventDefault();
          stageRef.current?.undoJointEdit();
        }
        return;
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey))
      ) {
        if (isRiggingMode) {
          e.preventDefault();
          stageRef.current?.redoJointEdit();
        }
        return;
      }

      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          resetBoneTestSliders();
          stageRef.current?.triggerAnimation('jump');
        }
        return;
      }

      if (e.code === 'KeyE') {
        e.preventDefault();
        if (!e.repeat) {
          resetBoneTestSliders();
          stageRef.current?.triggerAnimation('action');
        }
        return;
      }

      if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight'
      ) {
        if (e.code.startsWith('Arrow')) {
          e.preventDefault();
        }
        keysPressedRef.current.add(e.code);
        syncCombinedInput();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (keysPressedRef.current.delete(e.code)) {
        syncCombinedInput();
      }
    };

    const onBlur = () => {
      keysPressedRef.current.clear();
      touchSprintRef.current = false;
      syncCombinedInput();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [isRiggingMode, resetBoneTestSliders, syncCombinedInput]);

  const handleToggleRenderMode = () => {
    const next: RenderMode =
      renderMode === 'textured' ? 'wireframe-solid' : 'textured';
    setRenderMode(next);
    stageRef.current?.setRenderMode(next);
  };

  const handleToggleRiggingMode = () => {
    const next = !isRiggingMode;
    setIsRiggingMode(next);
    if (next) {
      setIsRiggingPanelHidden(false);
      resetBoneTestSliders();
    }
    stageRef.current?.setRiggingMode(next);
  };

  const handleApplyRig = () => {
    stageRef.current?.applyAutoRig();
    setIsRiggingMode(false);
    setIsRiggingPanelHidden(false);
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsLoadingFile(true);
    setErrorMessage(null);
    await stageRef.current?.loadFromFile(file);
  };

  const handleJoystickChange = useCallback(
    (strafe: number, forward: number) => {
      joystickInputRef.current = { strafe, forward };
      syncCombinedInput();
    },
    [syncCombinedInput],
  );

  const handleSprintChange = useCallback(
    (sprinting: boolean) => {
      touchSprintRef.current = sprinting;
      syncCombinedInput();
    },
    [syncCombinedInput],
  );

  const handleTriggerAnim = (next: AnimationState) => {
    if (isRiggingMode) {
      setIsRiggingMode(false);
      stageRef.current?.setRiggingMode(false);
    }
    resetBoneTestSliders();
    stageRef.current?.triggerAnimation(next);
  };

  const handleDownloadRiggedModel = async () => {
    if (!stageRef.current) return;
    try {
      setIsDownloading(true);
      setErrorMessage(null);
      const res = await stageRef.current.downloadRiggedModel(modelInfo.name);
      setIsDownloading(false);
      setSuccessNotification(
        `Model ${res.fileName} (${(res.sizeBytes / 1024).toFixed(1)} KB) siap digunakan di game engine!`,
      );
      setTimeout(() => setSuccessNotification(null), 6000);
    } catch (err) {
      setIsDownloading(false);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal mengunduh file .GLB.');
    }
  };

  const handleSelectPosePreset = (presetPose: Partial<BoneTestPoseDegrees>) => {
    const next = { ...boneTestPose, ...presetPose };
    setBoneTestPose(next);
    stageRef.current?.setBoneTestPose(next);
  };

  const isDesktopRiggingPanelOpen = isRiggingMode && !isRiggingPanelHidden;
  const isMobileBoneSheetOpen = !isRiggingMode && isRigged && !isRiggingPanelHidden;

  const selectedJointDesc = JOINT_DESCRIPTORS.find((j) => j.id === selectedJoint);
  const selectedJointLabel = selectedJointDesc
    ? selectedJointDesc.label.replace(/\s*\(.*?\)/, '').trim()
    : 'Titik';

  return (
    <main
      data-testid="studio-viewport"
      data-anim-state={animState}
      data-render-mode={renderMode}
      data-renderer={rendererBackend}
      data-model-source={modelInfo.source}
      data-rigging-mode={isRiggingMode}
      data-rigging-hidden={isRiggingPanelHidden}
      data-rigged={isRigged}
      data-can-undo={canUndo}
      data-can-redo={canRedo}
      data-camera-preset={cameraPreset}
      data-pan-mode={isPanMode}
      data-selected-joint={selectedJoint ?? ''}
      data-selected-joint-count={selectedJointIds.length}
      data-multi-select={multiSelectEnabled}
      className="relative w-screen h-screen overflow-hidden bg-white select-none"
    >
      {/* Isolated 3D Canvas Container - Expands to full width when panel is hidden */}
      <div
        ref={canvasMountRef}
        data-testid="three-canvas-container"
        className={`absolute inset-y-0 left-0 ${
          isDesktopRiggingPanelOpen ? 'right-0 md:right-[324px]' : 'right-0'
        }`}
      />

      {/* Hidden File Input for .GLB / .GLTF */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
        aria-label="Pilih file model 3D berformat GLB atau GLTF"
        onChange={handleFileSelected}
        className="hidden"
      />

      {/* Top Studio Header Bar - Aligned, Ultra-Compact & Edge-to-Edge in 1 Single Row */}
      <header
        className={`fixed top-1 left-1 right-1 md:top-2 md:left-3 z-20 flex flex-row flex-nowrap items-center justify-between pointer-events-none gap-0.5 sm:gap-1 ${
          isDesktopRiggingPanelOpen ? 'md:right-[336px]' : 'md:right-3'
        }`}
      >
        {/* Left Side: Upload, Mode Tampilan, Mode Rigging, Reset Kamera */}
        <div className="flex flex-row flex-nowrap items-center gap-0.5 sm:gap-1 pointer-events-auto shrink-0 overflow-x-auto scrollbar-none">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoadingFile}
            className="h-7 px-1.5 sm:px-2 rounded-md bg-slate-900 text-white text-[10px] sm:text-xs font-semibold shadow-xs hover:bg-slate-800 active:scale-[0.98] transition-all flex items-center gap-0.5 sm:gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Upload className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            <span>{isLoadingFile ? '...' : 'Upload'}</span>
          </button>

          {isRigged && (
            <button
              type="button"
              disabled={isDownloading}
              onClick={handleDownloadRiggedModel}
              title="Unduh File .GLB (Rigged)"
              aria-label="Unduh File .GLB (Rigged)"
              className="h-7 px-1.5 sm:px-2 rounded-md bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-[10px] sm:text-xs font-bold transition-all shadow-xs flex items-center gap-0.5 sm:gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
              <span>{isDownloading ? '...' : '.GLB'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleRenderMode}
            aria-pressed={renderMode === 'wireframe-solid'}
            className={`h-7 px-1.5 sm:px-2 rounded-md border text-[10px] sm:text-xs font-medium shadow-xs transition-colors flex items-center gap-0.5 sm:gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
              renderMode === 'wireframe-solid'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {renderMode === 'wireframe-solid' ? (
              <Grid className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Box className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{renderMode === 'wireframe-solid' ? 'Wire' : 'Tekstur'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleRiggingMode}
            aria-pressed={isRiggingMode}
            className={`h-7 px-1.5 sm:px-2 rounded-md border text-[10px] sm:text-xs font-medium shadow-xs transition-colors flex items-center gap-0.5 sm:gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
              isRiggingMode
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Bone className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            <span>Rigging</span>
          </button>

          <button
            type="button"
            onClick={() => stageRef.current?.resetCameraView()}
            aria-label="Reset posisi kamera"
            title="Reset posisi kamera"
            className="h-7 w-7 p-1 rounded-md bg-white text-slate-700 border border-slate-200 shadow-xs hover:bg-slate-50 hover:text-slate-900 transition-colors flex items-center justify-center shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Right Side: Minimized Menu Pengaturan Rigging / Uji Sendi + Fullscreen Toggle */}
        <div className="flex flex-row flex-nowrap items-center gap-0.5 sm:gap-1 pointer-events-auto shrink-0 overflow-x-auto scrollbar-none">
          {/* Menu Pengaturan Rigging Manual (Saat tampil mengecil / toggle di mode rigging) */}
          {isRiggingMode && (
            <button
              type="button"
              onClick={() => setIsRiggingPanelHidden((v) => !v)}
              title={isRiggingPanelHidden ? 'Buka Pengaturan Rigging Manual' : 'Sembunyikan Pengaturan Rigging'}
              aria-label={isRiggingPanelHidden ? 'Buka Pengaturan Rigging Manual' : 'Sembunyikan Pengaturan Rigging'}
              className={`h-7 px-1.5 sm:px-2 rounded-md border text-[10px] sm:text-xs font-semibold shadow-xs transition-colors flex items-center gap-0.5 sm:gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
                isRiggingPanelHidden
                  ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                  : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Sliders className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
              <span>{isRiggingPanelHidden ? 'Atur' : 'Sembunyi'}</span>
            </button>
          )}

          {/* Menu Uji Sendi (Saat tampil mengecil / toggle di mode Rigged) */}
          {!isRiggingMode && isRigged && (
            <button
              type="button"
              onClick={() => setIsRiggingPanelHidden((v) => !v)}
              title={isRiggingPanelHidden ? 'Buka Menu Uji Sendi (Bone Test)' : 'Sembunyikan Menu Uji Sendi'}
              aria-label={isRiggingPanelHidden ? 'Buka Menu Uji Sendi' : 'Sembunyikan Menu Uji Sendi'}
              className={`h-7 px-1.5 sm:px-2 rounded-md border text-[10px] sm:text-xs font-semibold shadow-xs transition-colors flex items-center gap-0.5 sm:gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
                isRiggingPanelHidden
                  ? 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                  : 'bg-slate-900 text-white border-slate-900'
              }`}
            >
              <Sliders className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
              <span>Uji Sendi</span>
            </button>
          )}

          {/* Tombol Fullscreen (Layar Penuh) */}
          <button
            type="button"
            onClick={handleToggleFullscreen}
            title={isFullscreen ? 'Keluar Layar Penuh (ESC)' : 'Tampilan Layar Penuh (Fullscreen)'}
            aria-label={isFullscreen ? 'Keluar Layar Penuh' : 'Tampilan Layar Penuh'}
            className="h-7 w-7 p-1 rounded-md bg-white text-slate-700 border border-slate-200 shadow-xs hover:bg-slate-50 hover:text-slate-900 transition-colors flex items-center justify-center shrink-0 cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Maximize className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Quiet Unboxed Model Caption (Top-Right on Desktop, only when rigging panel is not occupying right side) */}
      {!isRiggingMode && !isRigged && (
        <div className="hidden md:flex fixed top-16 right-5 z-10 items-center gap-2 text-xs text-slate-500 pointer-events-none">
          <span className="font-medium text-slate-700 truncate max-w-[200px]">
            {modelInfo.name}
          </span>
          <span aria-hidden="true">·</span>
          <span>{rendererBackend === 'webgpu' ? 'WebGPU' : 'WebGL'}</span>
        </div>
      )}

      {/* Docked & Edge-Collapsible Rigging & Bone Test Side Panel */}
      <RiggingPanel
        isRiggingMode={isRiggingMode}
        isRigged={isRigged}
        isHidden={isRiggingPanelHidden}
        multiSelectEnabled={multiSelectEnabled}
        selectedJoint={selectedJoint}
        selectedJointIds={selectedJointIds}
        boneTestPose={boneTestPose}
        onToggleHidden={() => setIsRiggingPanelHidden((v) => !v)}
        onCloseRiggingMode={handleToggleRiggingMode}
        onSelectJoint={(jointId) =>
          stageRef.current?.selectJoint(jointId, multiSelectEnabled)
        }
        onUpdateSelectedJoints={(jointIds, primaryId) =>
          stageRef.current?.setSelectedJoints(jointIds, primaryId)
        }
        onResetJoints={() => stageRef.current?.resetJointPositions(true)}
        onApplyRig={handleApplyRig}
        onChangeBoneTestPose={(next) => {
          setBoneTestPose(next);
          stageRef.current?.setBoneTestPose(next);
        }}
        onSelectPosePreset={handleSelectPosePreset}
        onResetPose={resetBoneTestSliders}
      />

      {/* Inline Success Banner */}
      {successNotification && (
        <div
          role="status"
          className="fixed top-12 left-2.5 md:top-15 md:left-4 z-30 flex items-center gap-2.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs shadow-md max-w-[calc(100vw-1.25rem)]"
        >
          <span>{successNotification}</span>
          <button
            type="button"
            onClick={() => setSuccessNotification(null)}
            className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 underline shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Inline Error Banner */}
      {errorMessage && (
        <div
          role="alert"
          className="fixed top-12 left-2.5 md:top-15 md:left-4 z-30 flex items-center gap-2.5 px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs shadow-sm max-w-[calc(100vw-1.25rem)]"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-xs font-semibold text-red-700 hover:text-red-900 underline shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Touch Controls: Hidden in Rigging Mode or when Bone Test bottom sheet is open on mobile */}
      {!isRiggingMode && !isMobileBoneSheetOpen && (
        <>
          <div
            className={`fixed bottom-16 left-3 z-20 ${
              isTouchDetected ? 'block' : 'block md:hidden'
            }`}
          >
            <VirtualJoystick onChange={handleJoystickChange} />
          </div>

          <div
            className={`fixed bottom-16 right-3 z-20 ${
              isTouchDetected ? 'block' : 'block md:hidden'
            }`}
          >
            <TouchActionPad
              onJump={() => handleTriggerAnim('jump')}
              onAction={() => handleTriggerAnim('action')}
              onSprintChange={handleSprintChange}
            />
          </div>
        </>
      )}

      {/* Camera Navigation, Zoom, Rigging Pin Nudge & Presets Dock */}
      {isRiggingMode && (
        <div
          className={`fixed z-20 transition-all duration-300 ${
            isRiggingPanelHidden
              ? 'bottom-2 sm:bottom-4 left-1/2 -translate-x-1/2 max-w-[calc(100vw-0.5rem)]'
              : 'bottom-[calc(38vh+6px)] md:bottom-4 left-1/2 -translate-x-1/2 md:left-[calc((100vw-324px)/2)] max-w-[calc(100vw-0.5rem)] md:max-w-[calc(100vw-336px)]'
          }`}
        >
          <CameraPresetBar
            activePreset={cameraPreset}
            isPanMode={isPanMode}
            symmetryEnabled={symmetryEnabled}
            multiSelectEnabled={multiSelectEnabled}
            canUndo={canUndo}
            canRedo={canRedo}
            selectedJointLabel={selectedJointLabel}
            selectedJointCount={selectedJointIds.length}
            onSelectPreset={(preset) => stageRef.current?.setCameraAxisPreset(preset)}
            onTogglePanMode={(pan) => stageRef.current?.setPanMode(pan)}
            onToggleSymmetry={(enabled) => {
              setSymmetryEnabled(enabled);
              stageRef.current?.setSymmetryEnabled(enabled);
            }}
            onToggleMultiSelect={(enabled) => {
              setMultiSelectEnabled(enabled);
              stageRef.current?.setMultiSelectMode(enabled);
            }}
            onUndo={() => stageRef.current?.undoJointEdit()}
            onRedo={() => stageRef.current?.redoJointEdit()}
            onPanCamera={handlePanCamera}
            onZoomCamera={handleZoomCamera}
            onNudgeJoint={handleNudgeJoint}
          />
        </div>
      )}

      {/* Bottom Animation Selector Bar (Hidden in Rigging Mode, and hidden on mobile when Bone Test sheet is open) */}
      {!isRiggingMode && (
        <div
          className={`fixed bottom-2.5 md:bottom-4 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100vw-0.75rem)] ${
            isMobileBoneSheetOpen ? 'hidden md:block' : 'block'
          }`}
        >
          <AnimationBar
            activeState={animState}
            onSelect={handleTriggerAnim}
          />
        </div>
      )}
    </main>
  );
}
