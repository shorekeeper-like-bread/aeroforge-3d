import type { BatterySpec, ComponentSpec, PadNet } from '../catalog/types.ts';
import { BATTERIES } from '../catalog/electronics.ts';
import { FRAMES } from '../catalog/frames.ts';
import { getComponent, getSpec } from '../catalog/registry.ts';
import { Rng } from '../math/index.ts';
import type { DecalId, Region } from './decalLayout.ts';
import { ATLAS_SIZE, DECAL_PADDING, REGIONS } from './decalLayout.ts';

type Ctx = CanvasRenderingContext2D;
type P2 = readonly [number, number];

const HEAD = '"Barlow Condensed", "Arial Narrow", sans-serif';
const MONO = '"JetBrains Mono", Consolas, monospace';
/** The surface map only carries roughness and metalness, half the resolution is plenty. */
const SURFACE = 0.5;

interface TextStyle {
  color?: string;
  font?: string;
  weight?: number;
  align?: CanvasTextAlign;
  /** Quarter turns clockwise. */
  turn?: number;
  rough?: number;
  metal?: number;
  /** Maximum width in millimetres; longer text is condensed. */
  fit?: number;
}

/** One picture of the atlas. Coordinates are millimetres from its centre: x to the right, y towards the tail. */
class Art {
  readonly w: number;
  readonly h: number;
  private readonly targets: readonly { x: Ctx; s: number; ox: number; oy: number }[];
  private readonly color: Ctx;
  private readonly surface: Ctx;

  constructor(color: Ctx, surface: Ctx, r: Region, w: number, h: number) {
    this.color = color;
    this.surface = surface;
    this.w = w;
    this.h = h;
    this.targets = [[color, 1] as const, [surface, SURFACE] as const].map(([x, k]) => ({ x, s: (r.w / w) * k, ox: (r.x + r.w / 2) * k, oy: (r.y + r.h / 2) * k }));
  }

  private each(css: string, rough: number, metal: number, draw: (x: Ctx) => void): this {
    for (const t of this.targets) {
      t.x.setTransform(t.s, 0, 0, t.s, t.ox, t.oy);
      const ink = t.x === this.color ? css : `rgb(0 ${Math.round(rough * 255)} ${Math.round(metal * 255)})`;
      t.x.fillStyle = ink;
      t.x.strokeStyle = ink;
      draw(t.x);
    }
    return this;
  }

  /** Fills the whole picture including the bleed around it. */
  base(css: string, rough = 0.5, metal = 0): this {
    const b = (DECAL_PADDING / this.targets[0]!.s) * 0.98;
    return this.each(css, rough, metal, (x) => x.fillRect(-this.w / 2 - b, -this.h / 2 - b, this.w + 2 * b, this.h + 2 * b));
  }

  rect(css: string, x: number, y: number, w: number, h: number, r = 0, rough = 0.5, metal = 0): this {
    return this.each(css, rough, metal, (c) => {
      c.beginPath();
      if (r > 0) c.roundRect(x - w / 2, y - h / 2, w, h, r);
      else c.rect(x - w / 2, y - h / 2, w, h);
      c.fill();
    });
  }

  disc(css: string, x: number, y: number, r: number, rough = 0.5, metal = 0): this {
    return this.each(css, rough, metal, (c) => {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    });
  }

  arc(css: string, x: number, y: number, r: number, width: number, from = 0, to = Math.PI * 2, rough = 0.5, metal = 0): this {
    return this.each(css, rough, metal, (c) => {
      c.lineWidth = width;
      c.lineCap = 'butt';
      c.beginPath();
      c.arc(x, y, r, from, to);
      c.stroke();
    });
  }

  line(css: string, width: number, pts: readonly P2[], rough = 0.5, metal = 0): this {
    return this.each(css, rough, metal, (c) => {
      c.lineWidth = width;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
      c.stroke();
    });
  }

  poly(css: string, pts: readonly P2[], rough = 0.5, metal = 0): this {
    return this.each(css, rough, metal, (c) => {
      c.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
      c.closePath();
      c.fill();
    });
  }

  text(str: string, x: number, y: number, size: number, o: TextStyle = {}): this {
    const { color = '#e9edf0', font = HEAD, weight = 600, align = 'center', turn = 0, rough = 0.55, metal = 0, fit } = o;
    for (const t of this.targets) {
      // Glyphs are laid out in device pixels: browsers clamp font sizes of a fraction of a pixel.
      const q = (turn * Math.PI) / 2;
      t.x.setTransform(Math.cos(q), Math.sin(q), -Math.sin(q), Math.cos(q), t.ox + x * t.s, t.oy + y * t.s);
      t.x.font = `${weight} ${size * t.s}px ${font}`;
      t.x.textAlign = align;
      t.x.textBaseline = 'middle';
      t.x.fillStyle = t.x === this.color ? color : `rgb(0 ${Math.round(rough * 255)} ${Math.round(metal * 255)})`;
      if (fit === undefined) t.x.fillText(str, 0, 0);
      else t.x.fillText(str, 0, 0, fit * t.s);
    }
    return this;
  }

  /** Clips to the picture while `fn` paints. */
  clipped(fn: () => void): void {
    const b = DECAL_PADDING / this.targets[0]!.s;
    for (const t of this.targets) {
      t.x.save();
      t.x.setTransform(t.s, 0, 0, t.s, t.ox, t.oy);
      t.x.beginPath();
      t.x.rect(-this.w / 2 - b, -this.h / 2 - b, this.w + 2 * b, this.h + 2 * b);
      t.x.clip();
    }
    fn();
    this.color.restore();
    this.surface.restore();
  }
}

const GOLD = '#d8a94c';
const TIN = '#c9ced2';
const SILK = '#e6ebee';

interface BoardStyle {
  mask: string;
  copper: string;
  silk?: string;
  traces: number;
  seed: number;
  /** Corner holes in millimetres from the centre. */
  holes?: number;
}

const walk = (a: Art, rng: Rng, css: string, from: P2, heading: number, steps: number, width: number): void => {
  const pts: P2[] = [from];
  let [x, y] = from;
  let q = heading;
  const mx = a.w / 2 - 1.1;
  const my = a.h / 2 - 1.1;
  for (let i = 0; i < steps; i++) {
    const l = rng.range(0.8, 3.6);
    const nx = x + Math.cos(q) * l;
    const ny = y + Math.sin(q) * l;
    if (Math.abs(nx) > mx || Math.abs(ny) > my) break;
    x = nx;
    y = ny;
    pts.push([x, y]);
    // Tracks bend by 45 degrees, never by 90.
    q += (rng.chance(0.5) ? 1 : -1) * (Math.PI / 4);
  }
  a.line(css, width, pts, 0.42, 0.08);
  a.disc(GOLD, x, y, width * 1.15, 0.35, 0.85);
  a.disc('#0c0d0f', x, y, width * 0.5);
};

/** Bare board: solder mask, ground pour, tracks fanning out from the real pads, vias and hole rings. */
const board = (a: Art, s: BoardStyle, spec?: ComponentSpec): void => {
  const rng = new Rng(s.seed);
  a.base(s.mask, 0.46, 0.04);
  for (let i = 0; i < 5; i++) {
    const x = rng.range(-0.4, 0.4) * a.w;
    const y = rng.range(-0.4, 0.4) * a.h;
    const r = rng.range(0.12, 0.28) * Math.min(a.w, a.h);
    a.poly(s.copper, Array.from({ length: 8 }, (_, k) => [x + Math.cos((k * Math.PI) / 4 + 0.39) * r * (k % 2 ? 1 : 1.5), y + Math.sin((k * Math.PI) / 4 + 0.39) * r] as const), 0.44, 0.1);
  }
  const pads = spec?.pads ?? [];
  for (const p of pads) {
    const x = p.pos[0] * 1000;
    const y = p.pos[2] * 1000;
    const vertical = Math.abs(y) / a.h > Math.abs(x) / a.w;
    walk(a, rng, s.copper, [x, y], vertical ? (y > 0 ? -Math.PI / 2 : Math.PI / 2) : x > 0 ? Math.PI : 0, 7, isPower(p.net) ? 0.55 : 0.2);
  }
  for (let i = 0; i < s.traces; i++) walk(a, rng, s.copper, [rng.range(-0.42, 0.42) * a.w, rng.range(-0.42, 0.42) * a.h], (rng.int(0, 7) * Math.PI) / 4, 8, rng.range(0.14, 0.26));
  for (let i = 0; i < s.traces * 1.5; i++) a.disc(rng.chance(0.4) ? GOLD : s.copper, rng.range(-0.44, 0.44) * a.w, rng.range(-0.44, 0.44) * a.h, 0.16, 0.35, 0.5);
  if (s.holes) for (const x of [-1, 1]) for (const y of [-1, 1]) a.arc(GOLD, x * s.holes, y * s.holes, 2.55, 0.7, 0, Math.PI * 2, 0.32, 0.9);
};

const isPower = (n: PadNet): boolean => n === 'VBAT' || n === 'GND' || n === '5V' || n === '12V';

/** Solder pads exactly where the wiring mode picks them up, each with its printed name. */
const pads = (a: Art, spec: ComponentSpec, w = 1.45, l = 2.1, silk = SILK): void => {
  for (const p of spec.pads) {
    const x = p.pos[0] * 1000;
    const y = p.pos[2] * 1000;
    if (Math.abs(x) > a.w / 2 + 0.6 || Math.abs(y) > a.h / 2 + 0.6) continue;
    const vertical = Math.abs(y) / a.h > Math.abs(x) / a.w;
    const [pw, ph] = vertical ? [w, l] : [l, w];
    a.rect(GOLD, x, y, pw + 0.28, ph + 0.28, 0.35, 0.34, 0.9).rect(TIN, x, y, pw - 0.1, ph - 0.1, 0.3, 0.28, 0.95);
    const inset = l / 2 + 1.35;
    if (vertical) a.text(p.id.replace(/_.*/, ''), x, y + (y > 0 ? -inset : inset), 1.15, { turn: -1, align: 'center', color: silk, fit: 2.4 });
    else a.text(p.id.replace(/_.*/, ''), x + (x > 0 ? -inset : inset), y, 1.15, { color: silk, fit: 2.4 });
  }
};

const barcode = (a: Art, x: number, y: number, w: number, h: number, seed: number, css = '#16181a'): void => {
  const rng = new Rng(seed);
  for (let at = 0; at < w; ) {
    const bar = rng.range(0.15, 0.7) * (w / 18);
    if (at + bar > w) break;
    a.rect(css, x - w / 2 + at + bar / 2, y, bar, h);
    at += bar + rng.range(0.15, 0.6) * (w / 18);
  }
};

const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;

const chipTop = (a: Art, name: string, lines: readonly string[]): void => {
  a.base('#1b1d20', 0.6);
  a.disc('#0f1012', -a.w * 0.36, a.h * 0.36, a.w * 0.045, 0.3);
  a.text(name, 0, -a.h * 0.2, a.h * 0.25, { color: '#b9c0c6', weight: 700 });
  lines.forEach((t, i) => a.text(t, 0, a.h * (0.05 + i * 0.17), a.h * 0.12, { color: '#8d959c', font: MONO, weight: 500, fit: a.w * 0.8 }));
};

const cardboard = (a: Art, seed: number): void => {
  const rng = new Rng(seed);
  a.base('#b98d5c', 0.92);
  for (let i = 0; i < 260; i++) {
    const x = rng.range(-0.5, 0.5) * a.w;
    const y = rng.range(-0.5, 0.5) * a.h;
    a.line(rng.chance(0.5) ? 'rgb(150 108 64 / 0.28)' : 'rgb(222 184 138 / 0.24)', 0.3, [[x, y], [x + rng.range(-5, 5), y + rng.range(-0.8, 0.8)]], 0.92);
  }
  // Corrugation telegraphs through the liner.
  for (let y = -a.h / 2; y < a.h / 2; y += 3.1) a.line('rgb(120 84 48 / 0.12)', 0.7, [[-a.w / 2, y], [a.w / 2, y]], 0.9);
};

/** Middle and width of the areas that the straps leave open, along the pack: nose, centre (long packs only), tail. */
const openAreas = (b: BatterySpec, w: number): { left: readonly [number, number]; main: readonly [number, number] } =>
  b.size[2] > 0.12 ? { left: [-w * 0.39, w * 0.19], main: [0, w * 0.33] } : { left: [-w * 0.31, w * 0.33], main: [w * 0.3, w * 0.36] };

const batteryTop = (a: Art, id: string): void => {
  const b = getSpec(id, 'battery');
  const { w, h } = a;
  const u = h / 30;
  const { left: [lx, lw], main: [mx, mw] } = openAreas(b, w);
  const cut = (lx + lw / 2 + mx - mw / 2) / 2;
  a.base(css(b.labelColor), 0.38);
  a.poly('#16181b', [[-w / 2 - 1, -h / 2 - 1], [cut + w * 0.04, -h / 2 - 1], [cut - w * 0.04, h / 2 + 1], [-w / 2 - 1, h / 2 + 1]], 0.42);
  a.text('AEROFORGE', lx, -h * 0.33, 4.2 * u, { color: css(b.labelColor), weight: 700, fit: lw });
  a.text(`${b.cells}S`, lx, h * 0.02, 13 * u, { color: '#f2f0ea', weight: 700, fit: lw });
  a.text(`${b.nominalV} V  ${b.chemistry === 'LiPo' ? 'LiPo' : 'Li-Ion'}`, lx, h * 0.35, 4.4 * u, { color: '#c3c9ce', weight: 500, fit: lw });
  const ink = b.labelColor === 0xe0a21b ? '#1a1510' : '#f6f4ee';
  a.text(String(b.capacityMah), mx - mw * 0.14, -h * 0.14, 13.5 * u, { color: ink, weight: 700, fit: mw * 0.7 });
  a.text('mAh', mx + mw * 0.37, -h * 0.05, 4.8 * u, { color: ink, weight: 600, fit: mw * 0.24 });
  a.rect('#16181b', mx, h * 0.3, mw, 7 * u, 1.2 * u, 0.42);
  a.text(`${b.cRating}C  ${((b.nominalV * b.capacityMah) / 1000).toFixed(1)} Wh`, mx, h * 0.305, 4.6 * u, { color: '#f2f0ea', weight: 600, fit: mw * 0.92 });
};

const batterySide = (a: Art, id: string): void => {
  const b = getSpec(id, 'battery');
  const { w, h } = a;
  const u = Math.min(h / 20, w / 60);
  const long = b.size[2] > 0.12;
  const at = long ? -w * 0.17 : -w * 0.4;
  const room = long ? w * 0.34 : w * 0.29;
  a.base('#17191c', 0.42);
  a.rect(css(b.labelColor), -w / 2 + 2 * u, 0, 4 * u, h + 2, 0, 0.38);
  a.rect(css(b.labelColor), 0, h / 2, w + 2, 1.6 * u, 0, 0.38);
  if (long) a.text(`${b.cells}S`, -w * 0.38, 0, 11 * u, { weight: 700, fit: w * 0.15 });
  a.text(`${b.capacityMah} mAh`, at, -h * 0.17, 6 * u, { align: 'left', weight: 700, fit: room });
  a.text(`${b.cells}S1P ${b.nominalV} V`, at, h * 0.14, 4.2 * u, { align: 'left', color: '#aeb6bd', weight: 500, fit: room });
  const bx = long ? w * 0.39 : w * 0.3;
  const bw = long ? w * 0.18 : w * 0.27;
  a.rect('#efece4', bx, -h * 0.04, bw, h * 0.52, 0.8 * u, 0.7);
  barcode(a, bx, -h * 0.1, bw * 0.82, h * 0.3, b.capacityMah);
  a.text('DO NOT PUNCTURE', bx, h * 0.15, 1.9 * u, { color: '#a3271f', weight: 700, fit: bw * 0.86 });
};

const PAINT: Partial<Record<DecalId, (a: Art) => void>> = {
  'fc-f405': (a) => {
    const spec = getComponent('fc-f405');
    board(a, { mask: '#15181b', copper: '#262c31', traces: 46, seed: 405, holes: 15.25 }, spec);
    pads(a, spec);
    a.text('CORE F405', -7.4, 5.2, 2.1, { weight: 700, align: 'left', turn: 0 }).poly(SILK, [[-10.2, -12.2], [-9.1, -10.4], [-11.3, -10.4]]);
  },
  'fc-f722': (a) => {
    const spec = getComponent('fc-f722');
    board(a, { mask: '#0f3059', copper: '#1d4c85', traces: 60, seed: 722, holes: 15.25 }, spec);
    pads(a, spec);
    a.text('F722 PRO', 4.6, 7.6, 2.0, { weight: 700, align: 'left', fit: 6.4 }).text('GYRO 1', 5.8, -10, 1, {}).text('GYRO 2', 9.8, -10, 1, {}).text('OSD', 11.2, 3.6, 1.1, { turn: 1 });
    a.poly(SILK, [[-10.6, -12.4], [-9.5, -10.6], [-11.7, -10.6]]);
  },
  'fc-h743': (a) => {
    const spec = getComponent('fc-h743');
    board(a, { mask: '#2a1840', copper: '#472a69', traces: 70, seed: 743, holes: 15.25 }, spec);
    pads(a, spec, 1.3, 2.1);
    // Milled slots isolate the gyro island from board flex.
    for (const [x, y, w, h] of [[8.2, -10.4, 9, 0.7], [3.1, -6.2, 0.7, 6.6]] as const) a.rect('#08090a', x, y, w, h, 0.35, 0.9);
    a.text('H743 AUTONOMY', -10.4, 10, 1.5, { weight: 700, align: 'left', fit: 9 }).poly(SILK, [[-11.2, -12.6], [-10.1, -10.8], [-12.3, -10.8]]);
  },
  'chip-F405': (a) => chipTop(a, 'F405', ['ARM M4F', '168 MHz']),
  'chip-F722': (a) => chipTop(a, 'F722', ['ARM M7F', '216 MHz']),
  'chip-H743': (a) => {
    a.base('#7d858d', 0.36, 0.9);
    a.text('H743', 0, -1.6, 4.4, { color: '#23272b', weight: 700, rough: 0.7, metal: 0.4 }).text('480 MHz', 0, 2.4, 1.9, { color: '#23272b', font: MONO, weight: 600, rough: 0.7, metal: 0.4 });
  },
  'esc-45a-4in1': (a) => {
    const spec = getComponent('esc-45a-4in1');
    board(a, { mask: '#101f17', copper: '#214233', traces: 44, seed: 45, holes: 15.25 }, spec);
    for (const [x, y] of [[-7, 19.6], [7, 19.6]] as const) a.rect(GOLD, x, y, 8.4, 5, 0.8, 0.34, 0.9).rect(TIN, x, y, 7.6, 4.2, 0.6, 0.26, 0.95);
    a.text('+', -7, 15.6, 3.6, { weight: 700, color: '#ff8a70' }).text('−', 7, 15.6, 3.6, { weight: 700 });
    pads(a, spec, 1.5, 2.2);
    for (const [n, y] of [[1, 11.4], [2, -11.4]] as const) phaseCorner(a, 1, y, `M${n}`);
    for (const [n, y] of [[3, 11.4], [4, -11.4]] as const) phaseCorner(a, -1, y, `M${n}`);
    a.text('45A 4in1', 0, 8.4, 2.3, { weight: 700 });
  },
  'esc-65a-4in1': (a) => {
    const spec = getComponent('esc-65a-4in1');
    board(a, { mask: '#17191c', copper: '#33312a', traces: 40, seed: 65, holes: 15.25 }, spec);
    for (const [x, y] of [[-7, 22], [7, 22]] as const) a.rect(GOLD, x, y, 9.4, 6, 0.8, 0.34, 0.9).rect(TIN, x, y, 8.6, 5.2, 0.6, 0.26, 0.95);
    a.text('+', -7, 17.4, 3.8, { weight: 700, color: '#ff8a70' }).text('−', 7, 17.4, 3.8, { weight: 700 });
    pads(a, spec, 1.5, 2.2);
    for (const [n, y] of [[1, 12.7], [2, -12.7]] as const) phaseCorner(a, 1, y, `M${n}`);
    for (const [n, y] of [[3, 12.7], [4, -12.7]] as const) phaseCorner(a, -1, y, `M${n}`);
  },
  'esc-65a-plate': (a) => {
    a.base('#6f7880', 0.42, 0.9);
    a.rect('#e2591c', 0, -10.6, 34, 3, 0, 0.5, 0.2);
    a.text('65A PRO', 0, -1.4, 8.6, { color: '#15171a', weight: 700, rough: 0.8, metal: 0.2 }).text('3-8S  HV  DSHOT600', 0, 7.4, 3.3, { color: '#23272b', weight: 600, rough: 0.8, metal: 0.2, fit: 30 });
  },
  'esc-35a-arm': (a) => {
    const spec = getComponent('esc-35a-arm');
    board(a, { mask: '#123a63', copper: '#1f5890', traces: 14, seed: 35 });
    singleEnds(a, spec);
  },
  'esc-35a-sleeve': (a) => {
    a.base('#17202b', 0.34);
    a.rect('#2f74c0', 0, -7.2, 15, 2.2, 0, 0.34).text('35A', 0, -1.6, 7.4, { weight: 700 }).text('PWM 2-4S', 0, 4.6, 2.8, { weight: 500, color: '#b8c4d0' });
  },
  'esc-60a-arm': (a) => {
    const spec = getComponent('esc-60a-arm');
    board(a, { mask: '#15171a', copper: '#34302a', traces: 18, seed: 60 });
    singleEnds(a, spec);
    a.text('60A HV', 0, 14.6, 2.4, { weight: 700 });
  },
  'pdb-filtered': (a) => {
    const spec = getComponent('pdb-filtered');
    board(a, { mask: '#571414', copper: '#7f2320', traces: 26, seed: 12, holes: 15.25 }, spec);
    pads(a, spec, 1.7, 2.4);
    for (const p of spec.pads.filter((q) => q.id.startsWith('BAT'))) a.rect(GOLD, p.pos[0] * 1000, 16.6, 7.6, 4.2, 0.6, 0.34, 0.9).rect(TIN, p.pos[0] * 1000, 16.6, 6.8, 3.4, 0.5, 0.26, 0.95).text(p.id === 'BAT+' ? '+' : '−', p.pos[0] * 1000, 13, 2.8, { weight: 700 });
    a.text('BEC 12V', -6.2, -9.6, 1.4, {}).text('BEC 5V', 6.6, -9.2, 1.4, {}).text('200A SHUNT', 0, 12.9, 1.2, {});
  },
  'rx-elrs-24': (a) => {
    const spec = getComponent('rx-elrs-24');
    board(a, { mask: '#14171a', copper: '#2a3036', traces: 14, seed: 24 }, spec);
    pads(a, spec, 1.5, 1.7);
    a.text('ELRS 2.4', 0, 4.4, 1.7, { weight: 700 });
  },
  'rx-crossfire-915': (a) => {
    const spec = getComponent('rx-crossfire-915');
    board(a, { mask: '#0f3a77', copper: '#1e5aa8', traces: 16, seed: 915 }, spec);
    pads(a, spec, 1.8, 2);
    a.text('CROSSFIRE 915', 0, 5.6, 1.5, { weight: 700, fit: 11 });
  },
  'vtx-1w': (a) => {
    const spec = getComponent('vtx-1w');
    board(a, { mask: '#111417', copper: '#262d33', traces: 24, seed: 58 }, spec);
    pads(a, spec, 2.4, 2.4);
    a.text('5.8 GHz', 9.4, 11.8, 1.7, { weight: 600 });
  },
  'vtx-plate': (a) => {
    a.base('#23507e', 0.42, 0.85);
    a.text('VTX 1W', 0, -2.4, 5.8, { weight: 700 }).text('ANTENNA FIRST', 0, 3.6, 2.6, { color: '#ffb48f', weight: 600 });
  },
  'baro-dps368': (a) => {
    const spec = getComponent('baro-dps368');
    board(a, { mask: '#3b1c57', copper: '#583080', traces: 8, seed: 368 }, spec);
    pads(a, spec, 1.8, 1.7);
  },
  'flow-pmw3901': (a) => {
    const spec = getComponent('flow-pmw3901');
    board(a, { mask: '#0d2b46', copper: '#1a4a73', traces: 22, seed: 39 }, spec);
    pads(a, spec, 2.2, 2.2);
    a.text('FLOW + ToF', 0, 7.8, 1.8, { weight: 700 }).poly(SILK, [[0, -13.6], [1.5, -11.4], [-1.5, -11.4]]);
  },
  'gps-top': (a) => {
    a.base('#1d2023', 0.5);
    a.rect('#b9a68a', 0, 1.6, 12.4, 12.4, 0.8, 0.62).disc('#cdd2d6', 0, 1.6, 2, 0.28, 0.9);
    a.arc('#8f7d63', 0, 1.6, 4.4, 0.35).text('M10', -4.2, 6.2, 2.4, { color: '#3b3226', weight: 700 }).text('GNSS', 4, 6.2, 1.7, { color: '#3b3226', weight: 600 });
    a.poly('#e2591c', [[0, -9.4], [2.2, -5.9], [0, -6.7], [-2.2, -5.9]]).text('N', 5.4, -7.6, 2.6, { weight: 700 });
  },
  'lidar-top': (a) => {
    a.base('#4a5158', 0.4, 0.85);
    for (const r of [21, 15.5]) a.arc('#2a2f34', 0, 0, r, 0.5, 0, Math.PI * 2, 0.6, 0.5);
    for (let i = 0; i < 72; i++) {
      const q = (i / 72) * Math.PI * 2;
      const l = i % 6 === 0 ? 3 : 1.5;
      a.line(i % 18 === 0 ? '#ff7a3d' : '#cfd5da', 0.35, [[Math.sin(q) * 20.4, -Math.cos(q) * 20.4], [Math.sin(q) * (20.4 - l), -Math.cos(q) * (20.4 - l)]], 0.6, 0.2);
    }
    a.poly('#ff7a3d', [[0, -14.4], [2.6, -9.8], [-2.6, -9.8]], 0.6, 0.1).text('SS-360', 0, 0.4, 7.2, { color: '#f0f2f4', weight: 700 }).text('SOLID STATE LIDAR', 0, 6.4, 2.5, { color: '#c5ccd2', weight: 500 });
  },
  'lidar-side': (a) => {
    a.base('#3b4147', 0.42, 0.8);
    a.text('SS-360   60 m   CLASS 1', 0, 0.2, 5.2, { weight: 600, fit: 37 });
  },
  'sonar-face': (a) => {
    board(a, { mask: '#0f3f7a', copper: '#1d5aa3', traces: 18, seed: 40 });
    a.text('T', -5.2, 6.4, 1.8, { weight: 700 }).text('R', 5.2, 6.4, 1.8, { weight: 700 }).text('4.5 m', 0, -6.8, 1.6, {});
  },
  'sonar-hub': (a) => {
    // The hub sits 6 mm behind the socket origin.
    board(a, { mask: '#0f3f7a', copper: '#1d5aa3', traces: 16, seed: 41 });
    for (const p of getComponent('sonar-quad').pads) a.rect(GOLD, p.pos[0] * 1000, 6, 1.9, 2.4, 0.3, 0.34, 0.9).text(p.id, p.pos[0] * 1000, 3.4, 1.2, { turn: -1 });
  },
  'led-rgb': (a) => {
    const spec = getComponent('led-rgb');
    a.base('#e4e3dc', 0.6);
    a.line('#c8c6bc', 0.7, [[-26, -3], [26, -3]]).line('#c8c6bc', 0.7, [[-26, 3], [26, 3]]);
    pads(a, spec, 2.6, 2.6, '#2a2d30');
    for (let i = 0; i < 7; i++) a.line('#8c8b84', 0.18, [[-8.7 + i * 4.9, -4.2], [-8.7 + i * 4.9, 4.2]]);
  },
  'parcel-top': (a) => {
    cardboard(a, 400);
    a.rect('rgb(214 176 122 / 0.85)', 0, 0, 15, a.h + 6, 0, 0.3).line('rgb(120 84 48 / 0.6)', 0.4, [[0, -a.h / 2], [0, a.h / 2]]);
    a.rect('#efece4', 17, -22, 32, 38, 0.8, 0.75).text('AERIAL DELIVERY', 17, -36.5, 4, { color: '#1a1c1e', weight: 700, fit: 28 });
    a.text('ROOFTOP', 17, -28, 6.4, { color: '#1a1c1e', weight: 700 }).text('ZONE', 17, -21.6, 6.4, { color: '#1a1c1e', weight: 700 });
    barcode(a, 17, -11.5, 27, 9, 4001);
    a.rect('#e2591c', -21, 30, 28, 22, 1.2, 0.7).text('400 g', -21, 26.4, 8, { weight: 700 }).text('MAX DROP 1 m', -21, 34.6, 3.8, { weight: 600, fit: 25 });
  },
  'parcel-side': (a) => {
    cardboard(a, 401);
    a.rect('rgb(214 176 122 / 0.85)', 0, -a.h / 2, a.w + 4, 15, 0, 0.3);
    for (const x of [-34, -24]) a.poly('#3a2a1a', [[x, -9], [x + 4, -2.5], [x + 1.6, -2.5], [x + 1.6, 7], [x - 1.6, 7], [x - 1.6, -2.5], [x - 4, -2.5]]);
    a.line('#3a2a1a', 1, [[-39, 9.6], [-19, 9.6]]).text('THIS SIDE UP', -29, 13.6, 4, { color: '#3a2a1a', weight: 700, fit: 22 });
    a.text('AEROFORGE AIR', 16, 2, 9, { color: '#3a2a1a', weight: 700, fit: 46 }).text('autonomous rooftop logistics', 16, 9.6, 4, { color: '#5a4128', weight: 500, fit: 46 });
  },
  'parcel-end': (a) => {
    cardboard(a, 402);
    a.rect('rgb(214 176 122 / 0.85)', 0, -8, 15, 40, 0, 0.3).text('FRAGILE', 20, 14, 6.6, { color: '#a3271f', weight: 700 });
  },
  'buzzer-top': (a) => {
    a.base('#efece4', 0.7);
    a.disc('#101113', 0, 0, 1.5, 0.9).text('REMOVE SEAL', 0, -2.75, 1.35, { color: '#1a1c1e', weight: 700, fit: 5.6 }).text('100 dB', 0, 2.9, 1.5, { color: '#1a1c1e', weight: 700 });
  },
  'strap': (a) => {
    a.base('#17191b', 0.95);
    for (let y = -a.h / 2; y < a.h / 2; y += 0.8) a.line('rgb(52 57 62 / 0.55)', 0.3, [[-a.w / 2, y], [a.w / 2, y + 0.4]], 0.95);
    a.line('#d9572a', 0.7, [[-6.6, -a.h / 2], [-6.6, a.h / 2]], 0.9).line('#d9572a', 0.7, [[6.6, -a.h / 2], [6.6, a.h / 2]], 0.9);
    a.text('AEROFORGE', 0, 0, 8.4, { turn: -1, weight: 700, color: '#e9edf0', rough: 0.85, fit: 40 });
  },
};

/** Three phase pads on the side of a 4-in-1 board. */
const phaseCorner = (a: Art, side: 1 | -1, y: number, name: string): void => {
  const x = side * (a.w / 2 - 1.9);
  for (const o of [-3.4, 0, 3.4]) a.rect(GOLD, x, y + o, 3.6, 2.8, 0.5, 0.34, 0.9).rect(TIN, x, y + o, 3, 2.2, 0.4, 0.26, 0.95);
  a.text(name, x - side * 3.4, y, 1.9, { weight: 700, turn: side });
};

/** Power pads in front and phase pads behind on the arm ESCs. */
const singleEnds = (a: Art, spec: ComponentSpec): void => {
  const x = a.w * 0.3;
  const y = a.h / 2 - 2;
  for (const [px, sign] of [[-x, '+'], [x, '−']] as const) a.rect(GOLD, px, -y, a.w * 0.3, 3.4, 0.4, 0.34, 0.9).text(sign, px, -y + 3.2, 2.6, { weight: 700 });
  for (const px of [-x, 0, x]) a.rect(GOLD, px, y, a.w * 0.24, 3.4, 0.4, 0.34, 0.9);
  const sig = spec.pads.find((p) => p.net === 'ESC_SIG')!;
  a.rect(GOLD, 0, sig.pos[2] * 1000, 1.8, 1.8, 0.3, 0.34, 0.9);
};

export interface DecalAtlas {
  color: HTMLCanvasElement;
  /** G = roughness, B = metalness. */
  surface: HTMLCanvasElement;
}

/** Paints every board, label and sticker. Load the UI fonts first, or the prints fall back to system faces. */
export const paintDecals = (): DecalAtlas => {
  const make = (size: number): [HTMLCanvasElement, Ctx] => {
    const el = document.createElement('canvas');
    el.width = size;
    el.height = size;
    const ctx = el.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    return [el, ctx];
  };
  const [color, cx] = make(ATLAS_SIZE);
  const [surface, sx] = make(ATLAS_SIZE * SURFACE);
  sx.fillStyle = 'rgb(0 128 0)';
  sx.fillRect(0, 0, surface.width, surface.height);
  const art = (id: DecalId, paint: (a: Art) => void): void => {
    const r = REGIONS.get(id)!;
    const a = new Art(cx, sx, r, r.mmW, r.mmH);
    a.clipped(() => paint(a));
  };
  for (const id of REGIONS.keys()) {
    const paint = PAINT[id as DecalId];
    if (paint) art(id as DecalId, paint);
  }
  for (const b of BATTERIES) {
    art(`pack-top:${b.id}`, (a) => batteryTop(a, b.id));
    art(`pack-side:${b.id}`, (a) => batterySide(a, b.id));
  }
  // Frame names are printed straight on the carbon: only the ink is opaque.
  const names = { cinewhoop: 'CINE 3', truex: 'TRUE-X 5', deadcat: 'DEADCAT 5', hframe: 'H-LIFT 7', hex: 'HEXA 8' };
  for (const f of FRAMES) art(`frame:${f.id}`, (a) => void a.text(names[f.style], 0, 0.4, 7.4, { weight: 700, color: '#f0f2f3', fit: 32 }));
  return { color, surface };
};

/** Ids that have a picture; the unit tests compare them with the layout. */
export const PAINTED: readonly string[] = [...Object.keys(PAINT), ...BATTERIES.flatMap((b) => [`pack-top:${b.id}`, `pack-side:${b.id}`]), ...FRAMES.map((f) => `frame:${f.id}`)];
