import React from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Hand,
  Redo2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CameraAxisPreset } from '../three/riggingTypes';

interface CameraPresetBarProps {
  activePreset: CameraAxisPreset;
  isPanMode: boolean;
  symmetryEnabled: boolean;
  multiSelectEnabled: boolean;
  canUndo: boolean;
  canRedo: boolean;
  selectedJointLabel?: string;
  selectedJointCount?: number;
  onSelectPreset: (preset: CameraAxisPreset) => void;
  onTogglePanMode: (pan: boolean) => void;
  onToggleSymmetry: (enabled: boolean) => void;
  onToggleMultiSelect: (enabled: boolean) => void;
  onUndo: () => void;
  onRedo: () => void;
  onPanCamera: (dx: number, dy: number) => void;
  onZoomCamera: (factor: number) => void;
  onNudgeJoint: (dx: number, dy: number) => void;
}

const PRESETS: Array<{ id: CameraAxisPreset; label: string; title: string }> = [
  { id: 'front', label: 'Depan', title: 'Pandangan depan' },
  { id: 'back', label: 'Belakang', title: 'Pandangan belakang' },
  { id: 'right', label: 'Kanan', title: 'Pandangan kanan' },
  { id: 'left', label: 'Kiri', title: 'Pandangan kiri' },
];

export const CameraPresetBar: React.FC<CameraPresetBarProps> = ({
  activePreset,
  isPanMode,
  symmetryEnabled,
  multiSelectEnabled,
  canUndo,
  canRedo,
  selectedJointLabel,
  selectedJointCount = 1,
  onSelectPreset,
  onTogglePanMode,
  onToggleSymmetry,
  onToggleMultiSelect,
  onUndo,
  onRedo,
  onPanCamera,
  onZoomCamera,
  onNudgeJoint,
}) => {
  const baseName = selectedJointLabel || 'Titik Aktif';
  const jointName = selectedJointCount > 1 ? `${baseName} (+${selectedJointCount - 1})` : baseName;

  return (
    <div
      aria-label="Kontrol Navigasi dan Rigging"
      className="flex flex-col items-center gap-1 p-1 sm:p-1.5 rounded-xl bg-white/98 border border-slate-200 shadow-xl w-[calc(100vw-0.5rem)] sm:w-auto sm:min-w-[440px] lg:min-w-[600px] max-w-full select-none text-slate-800 overflow-hidden"
    >
      {/* Baris 1: Pan Layar, Zoom, Mode Geser, Preset Arah */}
      <div className="flex flex-row flex-nowrap items-center justify-between gap-0.5 sm:gap-1.5 w-full">
        {/* Pan Layar */}
        <div
          role="group"
          aria-label="Geser layar kamera"
          className="flex flex-row flex-nowrap items-center gap-px sm:gap-0.5 p-0.5 bg-slate-100 rounded-lg shrink-0"
        >
          <button
            type="button"
            onClick={() => onPanCamera(-0.15, 0)}
            title="Geser layar ke kiri"
            aria-label="Geser layar ke kiri"
            className="w-5 h-5 sm:w-7 sm:h-7 rounded flex items-center justify-center text-slate-700 hover:bg-white active:scale-90 cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onPanCamera(0, 0.15)}
            title="Geser layar ke atas"
            aria-label="Geser layar ke atas"
            className="w-5 h-5 sm:w-7 sm:h-7 rounded flex items-center justify-center text-slate-700 hover:bg-white active:scale-90 cursor-pointer"
          >
            <ArrowUp className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onPanCamera(0, -0.15)}
            title="Geser layar ke bawah"
            aria-label="Geser layar ke bawah"
            className="w-5 h-5 sm:w-7 sm:h-7 rounded flex items-center justify-center text-slate-700 hover:bg-white active:scale-90 cursor-pointer"
          >
            <ArrowDown className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onPanCamera(0.15, 0)}
            title="Geser layar ke kanan"
            aria-label="Geser layar ke kanan"
            className="w-5 h-5 sm:w-7 sm:h-7 rounded flex items-center justify-center text-slate-700 hover:bg-white active:scale-90 cursor-pointer"
          >
            <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Zoom */}
        <div
          role="group"
          aria-label="Perbesar atau perkecil layar"
          className="flex flex-row flex-nowrap items-center gap-px sm:gap-0.5 p-0.5 bg-slate-100 rounded-lg shrink-0"
        >
          <button
            type="button"
            onClick={() => onZoomCamera(0.85)}
            title="Perbesar layar (Zoom In)"
            aria-label="Zoom In"
            className="w-5 h-5 sm:w-7 sm:h-7 rounded flex items-center justify-center text-slate-700 hover:bg-white active:scale-90 cursor-pointer"
          >
            <ZoomIn className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onZoomCamera(1.18)}
            title="Perkecil layar (Zoom Out)"
            aria-label="Zoom Out"
            className="w-5 h-5 sm:w-7 sm:h-7 rounded flex items-center justify-center text-slate-700 hover:bg-white active:scale-90 cursor-pointer"
          >
            <ZoomOut className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Pan Mode Toggle */}
        <button
          type="button"
          onClick={() => onTogglePanMode(!isPanMode)}
          aria-pressed={isPanMode}
          aria-label={isPanMode ? 'Mode Geser Aktif' : 'Aktifkan Mode Geser'}
          title="Mode Geser Layar (On/Off)"
          className={`h-6 sm:h-7 px-1 sm:px-2 rounded-lg text-[9.5px] sm:text-xs font-semibold flex items-center gap-0.5 cursor-pointer shrink-0 whitespace-nowrap ${
            isPanMode
              ? 'bg-amber-600 text-white'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
          }`}
        >
          <Hand className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
          <span>{isPanMode ? 'Geser On' : 'Geser'}</span>
        </button>

        {/* Axis Presets */}
        <div
          role="group"
          aria-label="Arah hadap kamera"
          className="flex flex-row flex-nowrap items-center gap-px sm:gap-0.5 p-0.5 bg-slate-100 rounded-lg shrink-0"
        >
          {PRESETS.map((preset) => {
            const isActive = activePreset === preset.id && !isPanMode;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  if (isPanMode) onTogglePanMode(false);
                  onSelectPreset(preset.id);
                }}
                aria-pressed={isActive}
                title={preset.title}
                className={`h-5 sm:h-7 px-1 sm:px-2 rounded text-[9.5px] sm:text-xs font-medium cursor-pointer shrink-0 whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Baris 2: Undo/Redo Icon (kiri) + Bilah Geser Titik Rigging ringkas (tengah) + Tombol On/Off Simetri & Multi (kanan) */}
      <div className="flex flex-row flex-nowrap items-center justify-between gap-1 sm:gap-1.5 w-full pt-1 border-t border-slate-100">
        {/* Tombol Icon Undo & Redo di sebelah kiri */}
        <div
          role="group"
          aria-label="Riwayat perubahan titik rigging"
          className="flex flex-row flex-nowrap items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg shrink-0"
        >
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo perubahan titik rigging (Ctrl+Z)"
            aria-label="Undo perubahan titik rigging"
            className="w-6 h-7 sm:w-8 sm:h-8 rounded-md bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 border border-slate-200 flex items-center justify-center active:scale-95 transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed shrink-0"
          >
            <Undo2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo perubahan titik rigging (Ctrl+Y)"
            aria-label="Redo perubahan titik rigging"
            className="w-6 h-7 sm:w-8 sm:h-8 rounded-md bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 border border-slate-200 flex items-center justify-center active:scale-95 transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed shrink-0"
          >
            <Redo2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Bilah Geser Titik Rigging ringkas di tengah */}
        <div
          role="group"
          aria-label="Geser posisi titik rigging"
          className="flex-1 min-w-0 flex flex-row flex-nowrap items-center justify-between px-1.5 sm:px-2 py-1 rounded-lg bg-cyan-50 border border-cyan-300 text-cyan-950 gap-1 sm:gap-1.5"
        >
          <span
            className="inline-flex items-center gap-1 text-[9.5px] sm:text-xs font-bold text-cyan-950 whitespace-nowrap shrink-0"
            title={`Titik aktif: ${jointName}`}
          >
            <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-cyan-600 shrink-0" aria-hidden="true" />
            <span>{jointName}</span>
          </span>

          <div className="flex flex-row flex-nowrap items-center justify-end sm:justify-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onNudgeJoint(-0.018, 0)}
              title={`Geser ${jointName} ke kiri`}
              aria-label={`Geser titik ${jointName} ke kiri`}
              className="w-[22px] h-[22px] sm:w-8 sm:h-8 rounded-full bg-cyan-600 hover:bg-cyan-700 text-white shadow-sm flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNudgeJoint(0, 0.018)}
              title={`Geser ${jointName} ke atas`}
              aria-label={`Geser titik ${jointName} ke atas`}
              className="w-[22px] h-[22px] sm:w-8 sm:h-8 rounded-full bg-cyan-600 hover:bg-cyan-700 text-white shadow-sm flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <ArrowUp className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNudgeJoint(0, -0.018)}
              title={`Geser ${jointName} ke bawah`}
              aria-label={`Geser titik ${jointName} ke bawah`}
              className="w-[22px] h-[22px] sm:w-8 sm:h-8 rounded-full bg-cyan-600 hover:bg-cyan-700 text-white shadow-sm flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <ArrowDown className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNudgeJoint(0.018, 0)}
              title={`Geser ${jointName} ke kanan`}
              aria-label={`Geser titik ${jointName} ke kanan`}
              className="w-[22px] h-[22px] sm:w-8 sm:h-8 rounded-full bg-cyan-600 hover:bg-cyan-700 text-white shadow-sm flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Tombol On/Off Simetri & Multi di sebelah kanan */}
        <div
          role="group"
          aria-label="Pengaturan mode simetri dan pilihan banyak titik"
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-0.5 sm:gap-1 shrink-0"
        >
          <button
            type="button"
            onClick={() => onToggleSymmetry(!symmetryEnabled)}
            aria-pressed={symmetryEnabled}
            aria-label={symmetryEnabled ? 'Simetri On' : 'Simetri Off'}
            title="Cerminkan pergerakan kiri & kanan (On/Off)"
            className={`h-[18px] sm:h-8 px-1 sm:px-2.5 rounded sm:rounded-lg text-[9px] sm:text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center border ${
              symmetryEnabled
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
            }`}
          >
            {symmetryEnabled ? 'Simetri On' : 'Simetri Off'}
          </button>

          <button
            type="button"
            onClick={() => onToggleMultiSelect(!multiSelectEnabled)}
            aria-pressed={multiSelectEnabled}
            aria-label={multiSelectEnabled ? 'Multi On' : 'Multi Off'}
            title="Pilih banyak titik sekaligus / seperti tahan Shift (On/Off)"
            className={`h-[18px] sm:h-8 px-1 sm:px-2.5 rounded sm:rounded-lg text-[9px] sm:text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center border ${
              multiSelectEnabled
                ? 'bg-cyan-600 text-white border-cyan-600'
                : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
            }`}
          >
            {multiSelectEnabled ? 'Multi On' : 'Multi Off'}
          </button>
        </div>
      </div>
    </div>
  );
};
