import React, { useRef, useState } from 'react';
import { Zap, Wind, Sparkles } from 'lucide-react';
import { CHARACTERS, CharacterId, SpecialPhase } from '../types';

interface TouchControlsProps {
  visible: boolean;
  characterId: CharacterId;
  spirit: number;
  specialPhase: SpecialPhase;
  windupRemaining: number;
  specialsUsed: number;
  maxSpecialUses: number;
  dashReady: boolean;
  touchMoveRef: React.MutableRefObject<{ x: number; y: number }>;
  triggerSpecialRef: React.MutableRefObject<boolean>;
  triggerDashRef: React.MutableRefObject<boolean>;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  visible,
  characterId,
  spirit,
  specialPhase,
  windupRemaining,
  specialsUsed,
  maxSpecialUses,
  dashReady,
  touchMoveRef,
  triggerSpecialRef,
  triggerDashRef,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const activePointerId = useRef<number | null>(null);

  if (!visible) return null;

  const cfg = CHARACTERS[characterId];
  const usesLeft = Math.max(0, maxSpecialUses - specialsUsed);
  const nextIsUltimate = specialsUsed === maxSpecialUses - 1;
  const ready = spirit >= 100 && specialPhase === 'idle' && usesLeft > 0;

  const updateVector = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.38;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({ x: dx, y: dy });
    touchMoveRef.current = { x: dx / maxR, y: dy / maxR };
  };

  const resetStick = () => {
    activePointerId.current = null;
    setKnob({ x: 0, y: 0 });
    touchMoveRef.current = { x: 0, y: 0 };
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex items-end justify-between px-4 sm:bottom-20 sm:px-6">
      {/* Virtual Thumbstick */}
      <div
        ref={padRef}
        onPointerDown={(e) => {
          activePointerId.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateVector(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (activePointerId.current === e.pointerId) {
            updateVector(e.clientX, e.clientY);
          }
        }}
        onPointerUp={resetStick}
        onPointerCancel={resetStick}
        className="pointer-events-auto relative flex h-32 w-32 items-center justify-center rounded-full border-2 border-amber-200/35 bg-black/50 shadow-2xl backdrop-blur-md"
      >
        <span className="pointer-events-none absolute top-2 text-[9px] font-bold tracking-widest text-amber-200/40">
          MOVE
        </span>
        <div
          className="h-14 w-14 rounded-full border-2 border-amber-200/90 bg-amber-300/40 shadow-lg"
          style={{
            transform: `translate(${knob.x}px, ${knob.y}px)`,
          }}
        />
      </div>

      {/* Dash & Special Action Buttons */}
      <div className="pointer-events-auto flex items-end gap-3">
        <button
          onPointerDown={(e) => {
            e.preventDefault();
            triggerDashRef.current = true;
          }}
          className={`flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 text-[10px] font-extrabold shadow-lg backdrop-blur-md transition active:scale-95 ${
            dashReady
              ? 'border-sky-300/70 bg-sky-500/35 text-sky-100'
              : 'border-white/15 bg-black/45 text-white/40'
          }`}
        >
          <Wind className="h-5 w-5" />
          DASH
        </button>

        <button
          onPointerDown={(e) => {
            e.preventDefault();
            triggerSpecialRef.current = true;
          }}
          disabled={!ready}
          className={`flex h-24 w-24 flex-col items-center justify-center rounded-full border-2 text-[10px] font-extrabold shadow-2xl backdrop-blur-md transition active:scale-95 ${
            specialPhase === 'windup'
              ? 'animate-pulse border-yellow-300 bg-amber-500/40 text-yellow-100'
              : specialPhase === 'active'
              ? 'border-amber-200 bg-amber-400/35 text-amber-50'
              : ready
              ? nextIsUltimate
                ? 'animate-pulse border-yellow-200 bg-gradient-to-br from-yellow-300 via-orange-500 to-rose-600 text-stone-950'
                : 'animate-pulse border-amber-200 bg-gradient-to-br from-amber-400 to-rose-500 text-stone-950'
              : 'border-white/15 bg-black/55 text-white/45'
          }`}
        >
          {nextIsUltimate && ready ? <Sparkles className="h-6 w-6" /> : <Zap className="h-6 w-6" />}
          <span className="mt-0.5 text-xs font-black">
            {specialPhase === 'windup'
              ? `${windupRemaining.toFixed(1)}s`
              : specialPhase === 'active'
              ? 'LIVE!'
              : usesLeft === 0
              ? 'USED'
              : ready
              ? nextIsUltimate
                ? 'ULT 3/3'
                : 'READY!'
              : `${Math.floor(spirit)}%`}
          </span>
          <span className="max-w-[78px] truncate text-[8px] opacity-90">{cfg.abilityName}</span>
          {/* 3-Use Charge Pips */}
          <div className="mt-1 flex gap-1">
            {Array.from({ length: maxSpecialUses }).map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 w-1.5 rounded-full ${
                  idx < specialsUsed
                    ? 'bg-black/45'
                    : idx === maxSpecialUses - 1
                    ? 'bg-yellow-200'
                    : 'bg-white'
                }`}
              />
            ))}
          </div>
        </button>
      </div>
    </div>
  );
};
