import React, { useRef, useState } from 'react';

interface VirtualJoystickProps {
  onChange: (strafe: number, forward: number) => void;
}

const MAX_RADIUS = 34;
const DEADZONE = 0.12;

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({ onChange }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const updateFromClientPos = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);

    if (dist > MAX_RADIUS) {
      dx = (dx / dist) * MAX_RADIUS;
      dy = (dy / dist) * MAX_RADIUS;
    }

    setKnobOffset({ x: dx, y: dy });

    const normX = dx / MAX_RADIUS;
    const normY = -dy / MAX_RADIUS; // screen-up is positive forward
    const mag = Math.hypot(normX, normY);

    if (mag < DEADZONE) {
      onChange(0, 0);
    } else {
      onChange(normX, normY);
    }
  };

  const resetStick = () => {
    activePointerId.current = null;
    setIsDragging(false);
    setKnobOffset({ x: 0, y: 0 });
    onChange(0, 0);
  };

  return (
    <div
      ref={baseRef}
      data-testid="virtual-joystick"
      role="application"
      aria-label="Joystick virtual untuk menggerakkan karakter"
      onPointerDown={(e) => {
        if (activePointerId.current !== null) return;
        e.preventDefault();
        e.stopPropagation();
        activePointerId.current = e.pointerId;
        setIsDragging(true);
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClientPos(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (activePointerId.current !== e.pointerId) return;
        e.preventDefault();
        updateFromClientPos(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (activePointerId.current !== e.pointerId) return;
        e.preventDefault();
        resetStick();
      }}
      onPointerCancel={(e) => {
        if (activePointerId.current !== e.pointerId) return;
        resetStick();
      }}
      className="relative w-24 h-24 rounded-full bg-slate-900/10 border border-slate-900/20 flex items-center justify-center select-none touch-none"
    >
      {/* Subtle crosshairs */}
      <div className="absolute inset-3 rounded-full border border-dashed border-slate-900/15 pointer-events-none" />
      <div
        style={{
          transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
          transition: isDragging ? 'none' : 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className={`w-10 h-10 rounded-full shadow-sm border border-white/60 pointer-events-none ${
          isDragging ? 'bg-slate-900/85' : 'bg-slate-900/65'
        }`}
      />
    </div>
  );
};
