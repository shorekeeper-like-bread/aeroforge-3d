import type { KeyboardEvent, PointerEvent } from 'react';
import { useRef } from 'react';
import { clamp } from '../engine/math/index.ts';
import { t } from '../i18n/index.ts';

interface SplitterProps {
  label: string;
  /** `x` stands between two columns, `y` between two rows. */
  axis: 'x' | 'y';
  /** Share of the parent that belongs to the pane before the splitter, 0 to 1. */
  value: number;
  min: number;
  max: number;
  /** A click without dragging steps through these. */
  stops: readonly number[];
  onChange: (value: number) => void;
  className?: string;
}

const KEY_STEP = 0.02;
/** Movement that turns a press into a drag, CSS pixels. */
const SLACK = 4;

/** Border between two panes that can be moved: by dragging, with the arrow keys, or with plain clicks. */
export const Splitter = ({ label, axis, value, min, max, stops, onChange, className }: SplitterProps) => {
  const press = useRef<{ at: number; grip: number; moved: boolean } | null>(null);
  const flat = axis === 'x';
  const set = (v: number): void => onChange(clamp(v, min, max));

  const place = (e: PointerEvent): number => (flat ? e.clientX : e.clientY);
  const share = (e: PointerEvent<HTMLElement>, grip: number): number => {
    const r = e.currentTarget.parentElement!.getBoundingClientRect();
    return flat ? (e.clientX - grip - r.left) / r.width : (e.clientY - grip - r.top) / r.height;
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    const back = flat ? 'ArrowLeft' : 'ArrowUp';
    const on = flat ? 'ArrowRight' : 'ArrowDown';
    if (e.key === back) set(value - KEY_STEP);
    else if (e.key === on) set(value + KEY_STEP);
    else if (e.key === 'Home') set(min);
    else if (e.key === 'End') set(max);
    else if (e.key === 'Enter') step();
    else return;
    e.preventDefault();
  };
  const step = (): void => set(stops.find((s) => s > value + 0.01) ?? stops[0]!);

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={flat ? 'vertical' : 'horizontal'}
      aria-valuenow={Math.round(value * 100)}
      aria-valuemin={Math.round(min * 100)}
      aria-valuemax={Math.round(max * 100)}
      title={t('{label}: drag, or click for the next size', { label })}
      data-axis={axis}
      className={`splitter ${className ?? ''}`}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const r = e.currentTarget.getBoundingClientRect();
        press.current = { at: place(e), grip: flat ? e.clientX - r.left : e.clientY - r.top, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (!p) return;
        p.moved ||= Math.abs(place(e) - p.at) >= SLACK;
        if (p.moved) set(share(e, p.grip));
      }}
      onPointerUp={() => {
        if (press.current && !press.current.moved) step();
      }}
      onLostPointerCapture={() => (press.current = null)}
    />
  );
};
