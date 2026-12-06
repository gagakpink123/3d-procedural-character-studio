import React from 'react';
import type { AnimationState } from '../three/types';

interface AnimationBarProps {
  activeState: AnimationState;
  onSelect: (state: AnimationState) => void;
}

const ANIMATION_ITEMS: Array<{ id: AnimationState; label: string }> = [
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Walk' },
  { id: 'run', label: 'Run' },
  { id: 'jump', label: 'Jump' },
  { id: 'action', label: 'Action' },
];

export const AnimationBar: React.FC<AnimationBarProps> = ({ activeState, onSelect }) => {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <nav
        aria-label="Pilihan animasi karakter"
        className="flex items-center gap-1 p-1 bg-white/95 border border-slate-200 rounded-xl shadow-sm"
      >
        {ANIMATION_ITEMS.map((item) => {
          const isActive = activeState === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-pressed={isActive}
              className={`min-h-[38px] md:min-h-[40px] px-3 md:px-4 py-1.5 rounded-lg text-xs md:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                isActive
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
      <p className="hidden md:block text-[11px] text-slate-500 select-none whitespace-nowrap">
        WASD / Panah gerak · Shift lari · Spasi lompat · E aksi · Seret untuk putar kamera
      </p>
    </div>
  );
};
