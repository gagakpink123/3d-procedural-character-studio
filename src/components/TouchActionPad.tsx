import React, { useState } from 'react';
import { ArrowUp, Sparkles, Zap } from 'lucide-react';

interface TouchActionPadProps {
  onJump: () => void;
  onAction: () => void;
  onSprintChange: (sprinting: boolean) => void;
}

export const TouchActionPad: React.FC<TouchActionPadProps> = ({
  onJump,
  onAction,
  onSprintChange,
}) => {
  const [sprintHeld, setSprintHeld] = useState(false);

  return (
    <div
      data-testid="touch-action-pad"
      className="flex items-end gap-2.5 select-none touch-none"
    >
      {/* Lari (Hold to Sprint) */}
      <button
        type="button"
        aria-label="Lari"
        aria-pressed={sprintHeld}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          setSprintHeld(true);
          onSprintChange(true);
        }}
        onPointerUp={(e) => {
          e.preventDefault();
          setSprintHeld(false);
          onSprintChange(false);
        }}
        onPointerCancel={() => {
          setSprintHeld(false);
          onSprintChange(false);
        }}
        className={`w-12 h-12 rounded-full border flex flex-col items-center justify-center text-[11px] font-semibold transition-transform active:scale-95 touch-none ${
          sprintHeld
            ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
            : 'bg-white/90 text-slate-800 border-slate-300 shadow-sm'
        }`}
      >
        <Zap className="w-3.5 h-3.5 mb-0.5" aria-hidden="true" />
        <span>Lari</span>
      </button>

      {/* Aksi (Spin Attack) */}
      <button
        type="button"
        aria-label="Aksi"
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onAction();
        }}
        className="w-12 h-12 rounded-full bg-white/90 text-slate-800 border border-slate-300 shadow-sm flex flex-col items-center justify-center text-[11px] font-semibold transition-transform active:scale-95 active:bg-slate-900 active:text-white touch-none"
      >
        <Sparkles className="w-3.5 h-3.5 mb-0.5" aria-hidden="true" />
        <span>Aksi</span>
      </button>

      {/* Lompat (Jump) */}
      <button
        type="button"
        aria-label="Lompat"
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onJump();
        }}
        className="w-14 h-14 rounded-full bg-slate-900 text-white border border-slate-900 shadow-md flex flex-col items-center justify-center text-xs font-semibold transition-transform active:scale-95 touch-none"
      >
        <ArrowUp className="w-4 h-4 mb-0.5" aria-hidden="true" />
        <span>Lompat</span>
      </button>
    </div>
  );
};
