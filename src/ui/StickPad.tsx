import { useRef } from 'react';
import { clamp } from '../engine/math/index.ts';

interface StickPadProps {
  /** Shown under the pad. */
  label: string;
  /** −1 to 1; right and up are positive. */
  x: number;
  y: number;
  off?: boolean;
  onMove: (x: number, y: number) => void;
  /** The finger is gone: springs pull the stick back. */
  onRelease: () => void;
  className?: string;
}

/**
 * One gimbal of a transmitter for mouse and touch. It is a shortcut: the same values must also be reachable with
 * ordinary controls, because a stick needs two axes at once and has no equivalent on a keyboard.
 */
export const StickPad = ({ label, x, y, off, onMove, onRelease, className }: StickPadProps) => {
  const grip = useRef<{ dx: number; dy: number } | null>(null);
  const move = (e: React.PointerEvent<HTMLDivElement>): void => {
    const g = grip.current;
    if (!g) return;
    const r = e.currentTarget.getBoundingClientRect();
    const travel = r.width * 0.36;
    onMove(clamp((e.clientX - g.dx - r.left - r.width / 2) / travel, -1, 1), clamp((r.top + r.height / 2 - e.clientY + g.dy) / travel, -1, 1));
  };
  return (
    <div aria-hidden="true" className={`grid justify-items-center gap-1 ${off ? 'opacity-45' : ''} ${className ?? ''}`}>
      <div
        className={`relative aspect-square w-full touch-none rounded-lg border border-ink-600 bg-ink-950 select-none ${off ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'}`}
        data-testid={`stick-${label.split(' ')[0]!.toLowerCase()}`}
        onPointerDown={(e) => {
          if (off || e.button !== 0 || grip.current) return;
          const r = e.currentTarget.getBoundingClientRect();
          const travel = r.width * 0.36;
          const dx = e.clientX - (r.left + r.width / 2 + x * travel);
          const dy = e.clientY - (r.top + r.height / 2 - y * travel);
          // On the knob: keep the offset. Beside it: the knob jumps under the finger.
          const near = dx * dx + dy * dy < (r.width * 0.16) ** 2;
          grip.current = near ? { dx, dy } : { dx: 0, dy: 0 };
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={move}
        onLostPointerCapture={() => {
          grip.current = null;
          onRelease();
        }}
      >
        <span className="absolute inset-x-[14%] top-1/2 h-px bg-ink-700" />
        <span className="absolute inset-y-[14%] left-1/2 w-px bg-ink-700" />
        <span className="absolute top-1/2 left-1/2 aspect-square w-[24%] -translate-1/2 rounded-full border-2 border-ink-950 bg-accent" style={{ marginLeft: `${x * 36}%`, marginTop: `${-y * 36}%` }} />
      </div>
      <span className="text-[13px] text-ink-400">{label}</span>
    </div>
  );
};
