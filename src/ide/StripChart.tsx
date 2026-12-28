import { useEffect, useRef, useState } from 'react';
import type { RecordRing } from '../engine/sim/telemetry.ts';
import { TEL_HZ } from '../engine/sim/telemetry.ts';
import { t } from '../i18n/index.ts';
import { PlotCanvas, ticks } from '../ui/plot.ts';
import { useStand } from './standStore.ts';

export interface StripLine {
  readonly label: string;
  readonly color: string;
  /** Slot of the flight record, and what turns it into the unit of the chart. */
  readonly slot: number;
  readonly factor: number;
}

interface StripChartProps {
  title: string;
  unit: string;
  lines: readonly StripLine[];
  /** Largest values the axis may end at, smallest first. */
  ranges: readonly number[];
  digits: number;
}

const WINDOW_S = 4;
const SAMPLES = WINDOW_S * TEL_HZ;
const X_TICKS = ticks(-WINDOW_S, 0, 5);
/** The numbers in the legend change this often. */
const READ_MS = 110;

/**
 * The last seconds of a few channels, drawn outside React. It holds still while the pointer or the keyboard focus is on
 * it, so that a moment can be read off.
 */
export const StripChart = ({ title, unit, lines, ranges, digits }: StripChartProps) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const legend = useRef<HTMLUListElement>(null);
  const when = useRef<HTMLSpanElement>(null);
  /** Newest record at the moment the chart was stopped, and the place of the crosshair, 0 to 1. */
  const held = useRef<{ newest: number; share: number } | null>(null);
  const plot = useRef<PlotCanvas | null>(null);
  const [holding, setHolding] = useState(false);

  useEffect(() => {
    let raf = 0;
    let drawn = -1;
    let read = 0;
    let shared = NaN;
    const surface = (plot.current = new PlotCanvas(canvas.current!, () => (drawn = -1)));
    const draw = (now: number): void => {
      raf = requestAnimationFrame(draw);
      const ring: RecordRing | null = useStand.getState().ring;
      const h = held.current;
      const newest = h ? h.newest : ring ? ring.count - 1 : -1;
      const share = h ? h.share : NaN;
      if (!ring || newest < 1 || (newest === drawn && Object.is(share, shared))) return;
      drawn = newest;
      shared = share;
      const from = Math.max(ring.first, newest - SAMPLES);
      const cursor = h ? Math.min(newest, Math.max(from, Math.round(newest - SAMPLES + h.share * SAMPLES))) : null;
      const { data } = ring;
      const value = (l: StripLine, k: number): number => data[ring.offset(k) + l.slot]! * l.factor;
      let top = 0;
      for (const l of lines) for (let k = from; k <= newest; k++) top = Math.max(top, Math.abs(value(l, k)));
      const limit = ranges.find((r) => r >= top) ?? ranges.at(-1)!;
      surface.draw({
        from, to: newest + 1, x: (k) => (k - newest) / TEL_HZ, cursor,
        xRange: [-WINDOW_S, 0], yRange: [-limit, limit], xTicks: X_TICKS, yTicks: [-limit, 0, limit],
        xLabel: (x) => (x === 0 ? t('now') : `${x} s`.replace('-', '−')), yLabel: (y) => String(y).replace('-', '−'),
        lines: lines.map((l) => ({ color: l.color, at: (k) => value(l, k) })),
      });
      if (now - read < READ_MS && !h) return;
      read = now;
      lines.forEach((l, i) => {
        const v = value(l, cursor ?? newest);
        legend.current!.children[i]!.lastElementChild!.textContent = (Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v).toFixed(digits).replace('-', '−');
      });
      when.current!.textContent = cursor === null ? '' : t('{s} s before', { s: ((newest - cursor) / TEL_HZ).toFixed(2) });
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      surface.dispose();
    };
  }, [lines, ranges, digits]);

  const hold = (share: number): void => {
    const ring = useStand.getState().ring;
    if (!ring) return;
    held.current = { newest: held.current?.newest ?? ring.count - 1, share: Math.min(1, Math.max(0, share)) };
    setHolding(true);
  };
  const release = (): void => {
    held.current = null;
    setHolding(false);
  };

  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
        <span className="font-medium text-ink-100">{title} <span className="font-normal text-ink-400">{unit}</span></span>
        <ul ref={legend} className="flex gap-x-4">
          {lines.map((l) => (
            <li key={l.label} className="flex items-baseline gap-1.5">
              <span aria-hidden="true" className="w-3 self-center border-t-2" style={{ borderColor: l.color }} />
              <span className="text-[13px] text-ink-300">{l.label}</span>
              <span className="min-w-[5ch] text-right font-mono text-[13px] text-ink-100 tabular-nums">0</span>
            </li>
          ))}
        </ul>
        <span ref={when} className={`ml-auto font-mono text-[12px] text-ink-400 ${holding ? '' : 'invisible'}`} />
      </figcaption>
      <canvas
        ref={canvas}
        tabIndex={0}
        role="img"
        aria-label={t('{title} during the last {s} seconds. The chart stops while it has the focus; the arrow keys read earlier values.', { title, s: WINDOW_S })}
        className="block h-24 w-full cursor-crosshair touch-pan-y"
        onPointerMove={(e) => hold(plot.current!.share(e.clientX - e.currentTarget.getBoundingClientRect().left))}
        onPointerLeave={release}
        onPointerCancel={release}
        onBlur={release}
        onKeyDown={(e) => {
          const step = (e.shiftKey ? 0.2 : 0.02) / WINDOW_S;
          const at = held.current?.share ?? 1;
          if (e.key === 'ArrowLeft') hold(at - step);
          else if (e.key === 'ArrowRight') hold(at + step);
          else if (e.key === 'Escape') release();
          else return;
          e.preventDefault();
        }}
      />
    </figure>
  );
};
