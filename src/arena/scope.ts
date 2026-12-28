import type { RecordRing } from '../engine/sim/telemetry.ts';
import { TEL_HZ } from '../engine/sim/telemetry.ts';
import type { Playback } from '../engine/sim/playback.ts';
import { t } from '../i18n/index.ts';
import { PlotCanvas, ticks } from '../ui/plot.ts';
import type { Chart } from './blackbox.ts';
import { oldest, windowEnd } from './blackbox.ts';

interface Mounted {
  readonly chart: Chart;
  readonly surface: PlotCanvas;
  readonly legend: Element;
  seen: boolean;
}

/** One chart on the page. */
export interface ScopeChart {
  /** Where a point in CSS pixels from the left edge of the canvas lies on the time axis, 0 to 1. */
  share(x: number): number;
  dispose(): void;
}

/** The numbers next to the names change this often while the flight goes on. */
const READ_MS = 110;
/** Long stretches of time move by less than a pixel per picture. */
const SLOW_MS = 66;

const number = (v: number, digits: number): string => (Number.isFinite(v) ? (Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v).toFixed(digits).replace('-', '−') : '–');
const short = (v: number): string => String(Math.round(v * 1000) / 1000).replace('-', '−');

/** Draws all charts of the flight recorder from one loop. They share the stretch of time and the moment that is read. */
export class Scope {
  private readonly charts = new Set<Mounted>();
  private readonly playback: Playback;
  private readonly ring: () => RecordRing | null;
  private span: number;
  private hovered: number | null = null;
  private end = 0;
  private stale = true;
  private drawnAt = -1;
  private drawnTime = 0;
  private readTime = 0;

  constructor(playback: Playback, ring: () => RecordRing | null, span: number) {
    this.playback = playback;
    this.ring = ring;
    this.span = span;
  }

  setSpan(seconds: number): void {
    this.span = seconds;
    this.stale = true;
  }

  /** Pointer over the charts, or null when it left them. */
  hover(share: number | null): void {
    this.hovered = share;
    this.stale = true;
  }

  /** Pauses the flight at a point of the time axis. */
  seek(share: number): void {
    const size = this.span * TEL_HZ;
    this.playback.seek(Math.round(this.end - size + share * size));
  }

  mount(chart: Chart, canvas: HTMLCanvasElement, legend: Element): ScopeChart {
    const surface = new PlotCanvas(canvas, () => (this.stale = true));
    const mounted: Mounted = { chart, surface, legend, seen: true };
    this.charts.add(mounted);
    this.stale = true;
    const watch = new IntersectionObserver((entries) => {
      mounted.seen = entries.at(-1)!.isIntersecting;
      this.stale = true;
    });
    watch.observe(canvas);
    return {
      share: (x) => surface.share(x),
      dispose: () => {
        watch.disconnect();
        this.charts.delete(mounted);
        surface.dispose();
      },
    };
  }

  /** Starts drawing. `when` shows the time that the numbers belong to. Returns the way to stop. */
  run(when: Element): () => void {
    let raf = 0;
    const next = (now: number): void => {
      raf = requestAnimationFrame(next);
      this.draw(now, when);
    };
    raf = requestAnimationFrame(next);
    return () => cancelAnimationFrame(raf);
  }

  private draw(now: number, when: Element): void {
    const ring = this.ring();
    if (!ring || ring.count < 2) return;
    const { playback, span } = this;
    const live = playback.state === 'live';
    const last = ring.count - 1;
    const here = live ? last : Math.round(playback.at);
    if (!this.stale && (here === this.drawnAt || (span > 5 && live && now - this.drawnTime < SLOW_MS))) return;
    this.stale = false;
    this.drawnAt = here;
    this.drawnTime = now;

    const size = span * TEL_HZ;
    const { data } = ring;
    // Paused, nothing is overwritten and the last picture of the record can be reached.
    const first = live ? oldest(ring) : ring.first;
    const end = (this.end = windowEnd(this.end, here, size, first, last, live));
    const from = Math.max(first, end - size);
    const inside = (k: number): number => Math.min(end, Math.max(from, k));
    const cursor = this.hovered !== null ? inside(Math.round(end - size + this.hovered * size)) : live ? null : inside(here);

    const extent = new Map<string, [number, number]>();
    for (const { chart, seen } of this.charts) {
      if (!seen) continue;
      const e = extent.get(chart.scale) ?? [Infinity, -Infinity];
      for (const { read } of chart.lines) {
        for (let k = from; k <= end; k++) {
          const y = read(data, ring.offset(k));
          if (y < e[0]) e[0] = y;
          if (y > e[1]) e[1] = y;
        }
      }
      extent.set(chart.scale, e);
    }

    const numbers = cursor !== null || now - this.readTime >= READ_MS;
    if (numbers) this.readTime = now;
    const x1 = end / TEL_HZ;
    const x0 = x1 - span;
    // Live the axis counts back from now. In the past it shows the clock of the flight, as the console does.
    const xTicks = live ? ticks(-span, 0, 5).map((t) => x1 + t) : ticks(Math.max(0, x0), x1, 5);
    const xLabel = (x: number): string => (live ? (Math.abs(x - x1) < 1e-6 ? t('now') : `−${short(x1 - x)} s`) : `${short(x)} s`);
    for (const { chart, surface, legend, seen } of this.charts) {
      if (!seen) continue;
      const e = extent.get(chart.scale)!;
      const yRange = chart.limits(e[0], e[1]);
      surface.draw({
        from, to: end + 1, x: (k) => k / TEL_HZ, xRange: [x0, x1], yRange, xTicks, yTicks: chart.group === 'attitude' ? [yRange[0], 0, yRange[1]] : ticks(yRange[0], yRange[1], 4), xLabel, yLabel: short, cursor,
        lines: chart.lines.map(({ color, dash, read }) => ({ color, width: 1.5, wraps: chart.group === 'attitude' && yRange[1] === 180, ...(dash ? { dash } : {}), at: (k) => read(data, ring.offset(k)) })),
      });
      if (numbers) chart.lines.forEach((l, i) => (legend.children[i]!.lastElementChild!.textContent = number(l.read(data, ring.offset(cursor ?? last)), chart.digits)));
    }
    when.textContent = cursor === null ? '' : t('at {time} s', { time: (cursor / TEL_HZ).toFixed(3) });
  }
}
