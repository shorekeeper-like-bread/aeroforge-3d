/** Line plots on a canvas: sharp on any screen and cheap enough to be drawn every frame. */

const INK = { grid: '#262d31', axis: '#455056', text: '#8e9ba2', cursor: '#b4bfc4', surface: '#14181a' } as const;
const FONT = '11px "JetBrains Mono", ui-monospace, monospace';

export interface PlotLine {
  readonly color: string;
  readonly width?: number;
  /** Lengths of dashes and gaps. */
  readonly dash?: readonly number[];
  /** Value of sample k. NaN leaves a gap. */
  readonly at: (k: number) => number;
  /** An angle that jumps from one end of the axis to the other: the jump is no line. */
  readonly wraps?: boolean;
}

export interface Plot {
  /** Samples to draw, `to` excluded. */
  readonly from: number;
  readonly to: number;
  /** Position of sample k on the x axis. */
  readonly x: (k: number) => number;
  readonly xRange: readonly [number, number];
  readonly yRange: readonly [number, number];
  readonly xTicks: readonly number[];
  readonly yTicks: readonly number[];
  readonly xLabel: (x: number) => string;
  readonly yLabel: (y: number) => string;
  readonly lines: readonly PlotLine[];
  /** Shaded range of values, for example a tolerance. */
  readonly band?: readonly [number, number];
  /** Moment that everything else is measured from. */
  readonly mark?: number;
  /** Sample under the crosshair. */
  readonly cursor: number | null;
}

const LEFT = 42;
const RIGHT = 6;
const TOP = 6;
const BOTTOM = 18;

/** Evenly spaced round numbers inside a range, at most `most` of them. */
export const ticks = (lo: number, hi: number, most: number): number[] => {
  const span = hi - lo;
  if (!(span > 0) || !Number.isFinite(span)) return [];
  const raw = span / Math.max(1, most - 1);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw * 0.999)!;
  const out: number[] = [];
  for (let i = Math.ceil(lo / step - 1e-6); i * step <= hi + step * 1e-6; i++) out.push(i * step || 0);
  return out;
};

/** The canvas of one plot. Follows the size of its element. */
export class PlotCanvas {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly watch: ResizeObserver;
  private w = 0;
  private h = 0;

  /** `onResize` runs after the size changed: the canvas is empty then. */
  constructor(canvas: HTMLCanvasElement, onResize: () => void) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.watch = new ResizeObserver(([e]) => {
      this.w = e!.contentRect.width;
      this.h = e!.contentRect.height;
      onResize();
    });
    this.watch.observe(canvas);
  }

  dispose(): void {
    this.watch.disconnect();
  }

  /** Share of the plot area, 0 to 1, at a horizontal position in CSS pixels. */
  share(x: number): number {
    return Math.min(1, Math.max(0, (x - LEFT) / Math.max(1, this.w - LEFT - RIGHT)));
  }

  draw(p: Plot): void {
    const { canvas, ctx, w, h } = this;
    if (w < LEFT + 20 || h < TOP + BOTTOM + 10) return;
    const scale = window.devicePixelRatio || 1;
    const pw = Math.round(w * scale);
    const ph = Math.round(h * scale);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(pw / w, 0, 0, ph / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const aw = w - LEFT - RIGHT;
    const ah = h - TOP - BOTTOM;
    const [x0, x1] = p.xRange;
    const [y0, y1] = p.yRange;
    const X = (x: number): number => LEFT + ((x - x0) / (x1 - x0)) * aw;
    const Y = (y: number): number => TOP + ((y1 - y) / (y1 - y0)) * ah;
    const sharp = (v: number): number => Math.round(v * scale) / scale + 0.5 / scale;

    if (p.band) {
      ctx.fillStyle = INK.grid;
      ctx.fillRect(LEFT, Y(p.band[1]), aw, Math.max(1, Y(p.band[0]) - Y(p.band[1])));
    }
    ctx.lineWidth = 1 / scale;
    ctx.font = FONT;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    for (const y of p.yTicks) {
      ctx.strokeStyle = y === 0 ? INK.axis : INK.grid;
      ctx.beginPath();
      ctx.moveTo(LEFT, sharp(Y(y)));
      ctx.lineTo(LEFT + aw, sharp(Y(y)));
      ctx.stroke();
      ctx.fillStyle = INK.text;
      ctx.fillText(p.yLabel(y), LEFT - 6, Y(y));
    }
    ctx.textBaseline = 'alphabetic';
    for (const x of p.xTicks) {
      const at = X(x);
      const text = p.xLabel(x);
      const half = ctx.measureText(text).width / 2;
      ctx.textAlign = at + half > w ? 'right' : 'center';
      ctx.fillStyle = INK.text;
      ctx.fillText(text, ctx.textAlign === 'right' ? w : at, h - 4);
    }
    if (p.mark !== undefined) this.rule(sharp(X(p.mark)), ah, INK.axis);

    ctx.save();
    ctx.beginPath();
    ctx.rect(LEFT, TOP - 2, aw, ah + 4);
    ctx.clip();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const line of p.lines) this.trace(p, line, X, Y, aw);
    ctx.restore();

    if (p.cursor === null || p.cursor < p.from || p.cursor >= p.to) return;
    const cx = X(p.x(p.cursor));
    this.rule(sharp(cx), ah, INK.cursor);
    for (const line of p.lines) {
      const y = line.at(p.cursor);
      if (!Number.isFinite(y)) continue;
      ctx.beginPath();
      ctx.arc(cx, Math.min(TOP + ah, Math.max(TOP, Y(y))), 4, 0, 2 * Math.PI);
      ctx.fillStyle = line.color;
      ctx.strokeStyle = INK.surface;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fill();
    }
  }

  private rule(x: number, height: number, color: string): void {
    const { ctx } = this;
    ctx.lineWidth = 1 / (window.devicePixelRatio || 1);
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, TOP);
    ctx.lineTo(x, TOP + height);
    ctx.stroke();
  }

  /**
   * With more samples than pixels, every group of them becomes one vertical stroke from its lowest to its highest value:
   * no spike gets lost. The groups are tied to sample numbers, so a scrolling plot does not flicker.
   */
  private trace(p: Plot, line: PlotLine, X: (x: number) => number, Y: (y: number) => number, width: number): void {
    const { ctx } = this;
    const { at } = line;
    const group = Math.max(1, Math.ceil((p.to - p.from) / (width * 1.5)));
    ctx.beginPath();
    let pen = false;
    let before = NaN;
    const half = Math.abs(p.yRange[1] - p.yRange[0]) / 2;
    for (let g = Math.floor(p.from / group); g * group < p.to; g++) {
      let lo = Infinity;
      let hi = -Infinity;
      let rising = true;
      const stop = Math.min(p.to, (g + 1) * group);
      for (let k = line.wraps ? stop - 1 : Math.max(p.from, g * group); k < stop; k++) {
        const v = at(k);
        if (v < lo) {
          lo = v;
          rising = false;
        }
        if (v > hi) {
          hi = v;
          rising = true;
        }
      }
      if (lo > hi) {
        pen = false;
        continue;
      }
      if (line.wraps && Math.abs(lo - before) > half) pen = false;
      before = lo;
      const x = X(p.x(Math.min(p.to - 1, (g + 0.5) * group)));
      const a = Y(rising ? lo : hi);
      if (pen) ctx.lineTo(x, a);
      else ctx.moveTo(x, a);
      pen = true;
      if (lo !== hi) ctx.lineTo(x, Y(rising ? hi : lo));
    }
    ctx.setLineDash(line.dash ? [...line.dash] : []);
    ctx.lineWidth = line.width ?? 1.75;
    ctx.strokeStyle = line.color;
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
