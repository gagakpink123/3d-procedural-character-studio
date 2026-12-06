import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import {
  JOINT_DESCRIPTORS,
  POSE_PRESETS,
  type BoneTestPoseDegrees,
  type JointId,
} from '../three/riggingTypes';

interface RiggingPanelProps {
  isRiggingMode: boolean;
  isRigged: boolean;
  isHidden: boolean;
  multiSelectEnabled: boolean;
  selectedJoint: JointId | null;
  selectedJointIds: JointId[];
  boneTestPose: BoneTestPoseDegrees;
  onToggleHidden: () => void;
  onCloseRiggingMode?: () => void;
  onSelectJoint: (jointId: JointId) => void;
  onUpdateSelectedJoints: (jointIds: JointId[], primaryId?: JointId | null) => void;
  onResetJoints: () => void;
  onApplyRig: () => void;
  onChangeBoneTestPose: (next: BoneTestPoseDegrees) => void;
  onSelectPosePreset: (presetPose: Partial<BoneTestPoseDegrees>) => void;
  onResetPose: () => void;
}

type BoneCategory = 'face' | 'arms' | 'legs';

interface SliderItem {
  key: keyof BoneTestPoseDegrees;
  label: string;
  min: number;
  max: number;
}

const FACE_SLIDERS: SliderItem[] = [
  { key: 'headPitch', label: 'Angguk Kepala', min: -90, max: 90 },
  { key: 'headYaw', label: 'Geleng Kepala', min: -90, max: 90 },
  { key: 'headRoll', label: 'Miring Kepala', min: -90, max: 90 },
  { key: 'mouthOpen', label: 'Buka Mulut', min: 0, max: 60 },
  { key: 'eyesLookX', label: 'Lirik Mata Kiri/Kanan', min: -45, max: 45 },
  { key: 'eyesLookY', label: 'Lirik Mata Atas/Bawah', min: -45, max: 45 },
  { key: 'noseTwitch', label: 'Gerak Hidung', min: -45, max: 45 },
  { key: 'earsWiggle', label: 'Goyang Telinga', min: -45, max: 45 },
];

const ARM_SLIDERS: SliderItem[] = [
  { key: 'shoulderLiftL', label: 'Angkat Bahu Kiri', min: -45, max: 110 },
  { key: 'shoulderLiftR', label: 'Angkat Bahu Kanan', min: -45, max: 110 },
  { key: 'shoulderSwingL', label: 'Ayun Bahu Kiri', min: -90, max: 90 },
  { key: 'shoulderSwingR', label: 'Ayun Bahu Kanan', min: -90, max: 90 },
  { key: 'elbowL', label: 'Tekuk Siku Kiri', min: 0, max: 140 },
  { key: 'elbowR', label: 'Tekuk Siku Kanan', min: 0, max: 140 },
  { key: 'wristPitchL', label: 'Tekuk Tangan Kiri', min: -70, max: 70 },
  { key: 'wristPitchR', label: 'Tekuk Tangan Kanan', min: -70, max: 70 },
  { key: 'wristYawL', label: 'Lambaian Tangan Kiri', min: -60, max: 60 },
  { key: 'wristYawR', label: 'Lambaian Tangan Kanan', min: -60, max: 60 },
];

const LEG_SLIDERS: SliderItem[] = [
  { key: 'chestPitch', label: 'Tekuk Dada / Badan', min: -60, max: 60 },
  { key: 'chestRoll', label: 'Miring Badan Samping', min: -45, max: 45 },
  { key: 'waistTwist', label: 'Putar Pinggang', min: -75, max: 75 },
  { key: 'hipSwingL', label: 'Ayun Paha Kiri', min: -80, max: 90 },
  { key: 'hipSwingR', label: 'Ayun Paha Kanan', min: -80, max: 90 },
  { key: 'hipSpreadL', label: 'Buka Paha Kiri', min: -20, max: 60 },
  { key: 'hipSpreadR', label: 'Buka Paha Kanan', min: -20, max: 60 },
  { key: 'kneeL', label: 'Tekuk Lutut Kiri', min: 0, max: 130 },
  { key: 'kneeR', label: 'Tekuk Lutut Kanan', min: 0, max: 130 },
  { key: 'anklePitchL', label: 'Pergelangan Kaki Kiri', min: -50, max: 50 },
  { key: 'anklePitchR', label: 'Pergelangan Kaki Kanan', min: -50, max: 50 },
];

export const RiggingPanel: React.FC<RiggingPanelProps> = ({
  isRiggingMode,
  isRigged,
  isHidden,
  multiSelectEnabled,
  selectedJoint,
  selectedJointIds,
  boneTestPose,
  onToggleHidden,
  onCloseRiggingMode,
  onSelectJoint,
  onUpdateSelectedJoints,
  onResetJoints,
  onApplyRig,
  onChangeBoneTestPose,
  onSelectPosePreset,
  onResetPose,
}) => {
  const [boneCategory, setBoneCategory] = useState<BoneCategory>('face');

  if (!isRiggingMode && !isRigged) {
    return null;
  }

  // When minimized/hidden, the reopen button is neatly placed in the top-right header aligned with Mode Rigging & Fullscreen
  if (isHidden) {
    return null;
  }

  const activeSliders =
    boneCategory === 'face'
      ? FACE_SLIDERS
      : boneCategory === 'arms'
      ? ARM_SLIDERS
      : LEG_SLIDERS;

  return (
    <aside
      aria-label="Panel Pengaturan Rigging dan Uji Sendi"
      className={`z-30 bg-white/98 text-slate-900 border-slate-200 shadow-xl flex flex-col ${
        isRiggingMode
          ? 'fixed bottom-0 left-0 right-0 max-h-[38vh] rounded-t-2xl border-t md:top-0 md:bottom-0 md:right-0 md:left-auto md:w-[324px] md:h-full md:max-h-full md:border-l md:border-t-0 md:rounded-none'
          : 'fixed bottom-0 left-0 right-0 max-h-[40vh] rounded-t-2xl border-t md:top-14 md:right-4 md:left-auto md:bottom-auto md:w-[290px] md:max-h-[calc(100vh-6rem)] md:rounded-2xl md:border md:shadow-lg'
      }`}
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-1.5 px-3 py-1.5 sm:py-2 border-b border-slate-100 shrink-0 bg-slate-50/90 rounded-t-2xl md:rounded-t-none">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sliders className="w-3.5 h-3.5 text-slate-700 shrink-0" aria-hidden="true" />
          <h2 className="text-xs font-bold text-slate-900 truncate">
            {isRiggingMode ? 'Pengaturan Rigging Manual' : 'Uji Sendi (Bone Test)'}
          </h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleHidden}
            title="Sembunyikan menu ke kanan atas"
            aria-label="Sembunyikan panel ke kanan atas"
            className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-slate-200/80 hover:bg-slate-200 text-[10px] sm:text-[11px] font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <span>Sembunyi</span>
            <ChevronDown className="w-3.5 h-3.5 md:hidden" aria-hidden="true" />
            <ChevronRight className="w-3.5 h-3.5 hidden md:inline" aria-hidden="true" />
          </button>

          {isRiggingMode && onCloseRiggingMode && (
            <button
              type="button"
              onClick={onCloseRiggingMode}
              title="Tutup Mode Rigging"
              aria-label="Tutup Mode Rigging"
              className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Compact Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {isRiggingMode ? (
          <>
            {/* Compact Color Legend */}
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-100 text-[10px] text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-yellow-400 shrink-0" />
                Badan
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                Wajah
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                Kiri
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-red-600 shrink-0" />
                Kanan
              </span>
            </div>

            {/* Active Joint Select */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="joint-select" className="block text-[11px] font-semibold text-slate-700">
                  Titik Sendi (23 Titik)
                </label>
                {selectedJointIds.length > 1 && (
                  <span className="text-[10px] font-bold text-cyan-800">
                    {selectedJointIds.length} terpilih
                  </span>
                )}
              </div>
              <select
                id="joint-select"
                value={selectedJoint ?? 'hips'}
                onChange={(e) => onSelectJoint(e.target.value as JointId)}
                className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-2 focus:outline-slate-900 cursor-pointer"
              >
                <optgroup label="Tulang Belakang & Kepala">
                  {JOINT_DESCRIPTORS.filter((j) => j.group === 'spine').map((j) => (
                    <option key={j.id} value={j.id}>
                      {selectedJointIds.length > 1 && selectedJointIds.includes(j.id)
                        ? `✓ ${j.label}`
                        : j.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Fitur Wajah">
                  {JOINT_DESCRIPTORS.filter((j) => j.group === 'face').map((j) => (
                    <option key={j.id} value={j.id}>
                      {selectedJointIds.length > 1 && selectedJointIds.includes(j.id)
                        ? `✓ ${j.label}`
                        : j.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Lengan & Tangan">
                  {JOINT_DESCRIPTORS.filter(
                    (j) =>
                      j.id.includes('shoulder') ||
                      j.id.includes('elbow') ||
                      j.id.includes('wrist'),
                  ).map((j) => (
                    <option key={j.id} value={j.id}>
                      {selectedJointIds.length > 1 && selectedJointIds.includes(j.id)
                        ? `✓ ${j.label}`
                        : j.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Kaki & Pergelangan Kaki">
                  {JOINT_DESCRIPTORS.filter(
                    (j) =>
                      j.id.includes('hip') ||
                      j.id.includes('knee') ||
                      j.id.includes('ankle'),
                  ).map((j) => (
                    <option key={j.id} value={j.id}>
                      {selectedJointIds.length > 1 && selectedJointIds.includes(j.id)
                        ? `✓ ${j.label}`
                        : j.label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            {/* Reset Joint Pins */}
            <button
              type="button"
              onClick={onResetJoints}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11px] font-medium hover:bg-slate-50 inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Reset Posisi Titik</span>
            </button>

            {/* Active Multi-Selection Chips */}
            {(multiSelectEnabled || selectedJointIds.length > 1) && (
              <div className="rounded-lg bg-cyan-50/90 border border-cyan-200 px-2 py-1.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold text-cyan-950">
                    Pilihan Ganda ({selectedJointIds.length} titik)
                  </span>
                  {selectedJointIds.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const keepId =
                          selectedJoint ?? selectedJointIds[selectedJointIds.length - 1];
                        if (keepId) onUpdateSelectedJoints([keepId], keepId);
                      }}
                      className="text-[10px] font-bold text-cyan-800 hover:text-cyan-950 underline cursor-pointer"
                    >
                      Sisakan 1
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1">
                  {selectedJointIds.map((id) => {
                    const desc = JOINT_DESCRIPTORS.find((j) => j.id === id);
                    const shortLabel = (desc?.label ?? id).replace(/\s*\(.*?\)/, '').trim();
                    const isPrimary = id === selectedJoint;
                    return (
                      <span
                        key={id}
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                          isPrimary
                            ? 'bg-cyan-600 text-white'
                            : 'bg-white text-cyan-950 border border-cyan-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onUpdateSelectedJoints(selectedJointIds, id)}
                          className="cursor-pointer"
                          title={`Jadikan ${shortLabel} titik utama`}
                        >
                          {shortLabel}
                        </button>
                        {selectedJointIds.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateSelectedJoints(
                                selectedJointIds.filter((item) => item !== id),
                              )
                            }
                            aria-label={`Hapus ${shortLabel} dari pilihan`}
                            className="ml-0.5 opacity-80 hover:opacity-100 cursor-pointer"
                          >
                            <X className="w-2.5 h-2.5" aria-hidden="true" />
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Primary Apply Rig CTA */}
            <button
              type="button"
              onClick={onApplyRig}
              className="w-full h-9 px-3 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer shadow-xs flex items-center justify-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Terapkan Rig (SkinnedMesh)</span>
            </button>

            <p className="text-[10px] text-slate-500 leading-snug">
              Klik titik di 3D lalu seret panah. Tahan Shift + klik atau aktifkan Multi untuk pilih &amp; geser banyak titik bareng.
            </p>
          </>
        ) : (
          <>
            {/* Quick Pose Presets */}
            <div className="space-y-1.5 pb-2 border-b border-slate-100">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-900 inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-amber-500" aria-hidden="true" />
                  Preset Pose
                </span>
                <button
                  type="button"
                  onClick={onResetPose}
                  className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Reset 0°
                </button>
              </div>

              <div className="flex flex-wrap gap-1">
                {POSE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectPosePreset(preset.pose)}
                    className="px-2 py-1 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer transition-colors"
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Category Tabs */}
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-100">
              <button
                type="button"
                onClick={() => setBoneCategory('face')}
                className={`py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                  boneCategory === 'face'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Wajah
              </button>
              <button
                type="button"
                onClick={() => setBoneCategory('arms')}
                className={`py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                  boneCategory === 'arms'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Lengan
              </button>
              <button
                type="button"
                onClick={() => setBoneCategory('legs')}
                className={`py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                  boneCategory === 'legs'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Badan & Kaki
              </button>
            </div>

            {/* Sliders */}
            <div className="space-y-2">
              {activeSliders.map((s) => {
                const value = boneTestPose[s.key];
                return (
                  <div key={s.key} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor={`bone-slider-${s.key}`} className="text-slate-700 font-medium">
                        {s.label}
                      </label>
                      <span className="font-mono tabular-nums text-slate-500 font-medium">
                        {value}°
                      </span>
                    </div>
                    <input
                      id={`bone-slider-${s.key}`}
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={1}
                      value={value}
                      onChange={(e) =>
                        onChangeBoneTestPose({
                          ...boneTestPose,
                          [s.key]: Number(e.target.value),
                        })
                      }
                      className="w-full h-1.5 accent-slate-900 cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>


          </>
        )}
      </div>
    </aside>
  );
};
