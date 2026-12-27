import { BufferAttribute, BufferGeometry } from 'three';
import type { EscSpec, MotorSpec, PropSpec, Rotation } from '../../catalog/types.ts';
import { INCH, lerp, smoothstep } from '../../math/index.ts';
import type { Piece } from '../kit.ts';
import { Kit, circle } from '../kit.ts';
import type { PartMesh } from './partMesh.ts';
import { C } from './partMesh.ts';

/** Outrunner: laminated stator with wound teeth inside a rotating bell with magnets. */
export const motorMesh = (m: MotorSpec): PartMesh => {
  const R = m.size[0] / 2;
  const H = m.size[1];
  const rs = m.statorDiameterMm / 2000;
  const hs = m.statorHeightMm / 1000;
  const teeth = m.statorDiameterMm < 18 ? 9 : 12;
  const poles = teeth === 9 ? 12 : 14;
  const k = new Kit();
  // Mounting base with four lugs and a bearing tube.
  const base = 0.0022;
  k.cyl('metal', R * 0.6, R * 0.66, base, [0, base / 2, 0], C.dark, 28);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    k.group([0, 0, 0], [0, a, 0], () => k.soft('metal', [R * 0.42, base, R * 0.52], base * 0.3, [0, base / 2, R * 0.66], C.dark));
  }
  k.cyl('metal', R * 0.3, R * 0.3, H * 0.62, [0, H * 0.31, 0], C.alu, 18);
  // Lamination stack and copper windings.
  const y0 = base + 0.0006;
  const mid = y0 + hs / 2 + 0.0008;
  k.cyl('metal', rs * 0.5, rs * 0.5, hs, [0, mid, 0], 0x4a5057, 24);
  const wt = ((2 * Math.PI * rs) / teeth) * 0.3;
  for (let i = 0; i < teeth; i++) {
    k.group([0, mid, 0], [0, (i / teeth) * Math.PI * 2, 0], () => {
      k.box('metal', [wt, hs, rs * 0.5], [0, 0, rs * 0.72], 0x59616a);
      k.box('metal', [wt * 2.7, hs, rs * 0.07], [0, 0, rs * 0.955], 0x59616a);
      // Every turn of enamelled wire is a separate band, so the coil reads as wound copper.
      const turns = 5;
      for (let j = 0; j < turns; j++) {
        const z = rs * (0.52 + 0.38 * ((j + 0.5) / turns));
        const grow = 1 + 0.16 * (j % 2) + 0.3 * (j / turns);
        k.box('metal', [wt * 1.75 * grow, hs + wt * 1.1 * (1 + 0.12 * (j % 2)), (rs * 0.38) / turns], [0, 0, z], j % 2 ? 0xb9622c : 0xd98548);
      }
    });
  }
  // Phase wires leave at local +z.
  for (const x of [-1, 0, 1]) k.lead('plastic', [[x * R * 0.18, base + 0.0006, R * 0.5], [x * R * 0.2, 0.0021, R * 0.8], [x * R * 0.2, 0.0025, R * 1.12]], 0.00075, C.rubber, 6);

  const b = new Kit();
  const low = H * 0.27;
  const top = H - 0.0009;
  b.lathe('metal', [[R * 0.9, low], [R, low + 0.0004], [R, H * 0.72], [R * 0.965, H * 0.8], [R * 0.9, H * 0.86], [R * 0.84, H * 0.86], [R * 0.87, H * 0.7], [R * 0.9, low]], [0, 0, 0], m.bellColor, 44);
  b.lathe('metal', [[R * 1.001, H * 0.7], [R * 1.004, H * 0.725], [R * 0.966, H * 0.803]], [0, 0, 0], C.alu, 44);
  for (let i = 0; i < poles; i++) {
    b.group([0, 0, 0], [0, (i / poles) * Math.PI * 2, 0], () => b.box('metal', [((2 * Math.PI * R) / poles) * 0.78, H * 0.4, R * 0.05], [0, low + H * 0.21, R * 0.865], i % 2 ? 0x8d959c : 0x767e85));
  }
  // Spoked top: the gaps show the windings underneath.
  const spokes = teeth === 9 ? 4 : 5;
  for (let i = 0; i < spokes; i++) {
    b.group([0, 0, 0], [0, (i / spokes) * Math.PI * 2, 0], () => {
      b.soft('metal', [R * 0.27, H * 0.075, R * 0.62], 0.0004, [0, H * 0.86, R * 0.6], m.bellColor, [0.12, 0, 0]);
    });
  }
  b.cyl('metal', R * 0.34, R * 0.42, H * 0.16, [0, top - H * 0.08, 0], m.bellColor, 24);
  b.ring('metal', R * 0.34, 0.0003, [0, top, 0], C.alu);
  if (m.hub === 'M5') b.cyl('metal', 0.0025, 0.0025, 0.0135, [0, H + 0.0058, 0], C.steel, 14);
  else b.cyl('metal', 0.00075, 0.00075, 0.004, [0, H + 0.002, 0], C.steel, 10);
  return { body: k.finish(), moving: [{ name: 'bell', pivot: [0, 0, 0], pieces: b.finish() }] };
};

const STATIONS = 15;
const SIDE = 7;

const hubRadius = (p: PropSpec): number => (p.hub === 'M5' ? 0.0066 : 0.0048);

/** Outline and twist of a blade at the share `q` of its span: 0 at the hub, 1 at the tip. */
export const bladeSection = (p: PropSpec, q: number): { r: number; chord: number; sweep: number; beta: number } => {
  const R = p.diameterM / 2;
  const r = lerp(hubRadius(p) * 0.8, R, q);
  let chord = lerp(p.chord[0], p.chord[1], q ** 1.3) * (0.62 + 0.5 * smoothstep(0, 0.28, q));
  let sweep = 0;
  if (p.tip === 'swept') {
    chord *= 1 - 0.55 * smoothstep(0.82, 1, q);
    sweep = 0.0042 * smoothstep(0.62, 1, q) ** 1.5;
  } else if (p.tip === 'rounded') chord *= Math.sqrt(Math.max(0.03, 1 - smoothstep(0.86, 1, q) ** 2 * 0.98));
  else chord *= 1 - 0.06 * smoothstep(0.94, 1, q);
  return { r, chord, sweep, beta: Math.atan2(p.pitchInch * INCH, 2 * Math.PI * Math.max(r, R * 0.2)) };
};

/** One blade as a loft of cambered airfoil sections; the twist follows the pitch of the propeller. `keep` below 1 is a stump. */
const bladeGeometry = (p: PropSpec, keep: number): BufferGeometry => {
  const ring = SIDE * 2;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let s = 0; s < STATIONS; s++) {
    const t = s / (STATIONS - 1);
    // Stations crowd towards the tip, where the outline changes fastest.
    const q = (1 - (1 - t) ** 1.35) * keep;
    const { r, chord, sweep, beta } = bladeSection(p, q);
    const thick = Math.max(0.0005, chord * lerp(0.17, 0.075, q));
    const camber = chord * lerp(0.03, 0.055, Math.sin(Math.PI * q));
    const cb = Math.cos(beta);
    const sb = Math.sin(beta);
    for (let i = 0; i < ring; i++) {
      const upper = i < SIDE;
      const f = upper ? i / (SIDE - 1) : 1 - (i - SIDE + 0.5) / SIDE;
      // Chordwise position from the leading (0) to the trailing edge (1), denser at the nose.
      const x = f * f * (3 - 2 * f) * 0.5 + f * 0.5;
      const half = thick * 0.5 * (1.4845 * Math.sqrt(x) - 0.63 * x - 1.758 * x * x + 1.4215 * x ** 3 - 0.5075 * x ** 4) * 2;
      const line = camber * 4 * x * (1 - x);
      const h = line + (upper ? half : -half * 0.75);
      const along = (0.3 - x) * chord - sweep;
      // Broken plastic ends in teeth.
      const tear = keep < 1 && s === STATIONS - 1 ? (Math.sin(x * 19) + Math.sin(x * 47)) * 0.0016 : 0;
      // The leading edge (along > 0) points to −z, the way a counter-clockwise blade at +x travels.
      pos.push(r + tear, along * sb + h * cb, -along * cb + h * sb);
    }
  }
  for (let s = 0; s < STATIONS - 1; s++) {
    for (let i = 0; i < ring; i++) {
      const a = s * ring + i;
      const b = s * ring + ((i + 1) % ring);
      idx.push(a, b, a + ring, b, b + ring, a + ring);
    }
  }
  for (let i = 1; i < ring - 1; i++) {
    const last = (STATIONS - 1) * ring;
    idx.push(last, last + i, last + i + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};

/** Height of the blades above the mounting face of the propeller. */
export const BLADE_Y = 0.0032;
/** Share of the span that survives when a propeller breaks. */
const STUMP = 0.34;

const blades = (p: PropSpec, hand: Rotation, keep: number): Piece[] => {
  const k = new Kit();
  const blade = bladeGeometry(p, keep);
  // A clockwise propeller is the mirror image of the counter-clockwise one.
  k.group([0, 0, 0], [0, 0, 0], () => {
    for (let i = 0; i < p.bladeCount; i++) k.add('prop', blade, p.color, [0, BLADE_Y, 0], [0, (i / p.bladeCount) * Math.PI * 2, 0]);
  }, [1, 1, hand === 'CW' ? -1 : 1]);
  return k.finish();
};

/** What is left of the blades after a crash. */
export const propStumps = (p: PropSpec, hand: Rotation): Piece[] => blades(p, hand, STUMP);

export const propMesh = (p: PropSpec, hand: Rotation): PartMesh => {
  const k = new Kit();
  const m5 = p.hub === 'M5';
  const rh = hubRadius(p);
  const hh = 0.0062;
  k.lathe('prop', [[rh * 0.42, 0], [rh * 0.96, 0], [rh, 0.0006], [rh, hh - 0.0009], [rh * 0.9, hh], [rh * 0.42, hh]], [0, 0, 0], p.color, 26);
  if (m5) {
    k.cyl('metal', 0.0039, 0.0041, 0.0038, [0, hh + 0.0019, 0], hand === 'CW' ? 0x2a2d31 : 0xb8bec4, 6);
    k.cyl('plastic', 0.0033, 0.0033, 0.001, [0, hh + 0.0042, 0], 0x3f6fb5, 14);
  } else {
    for (const s of [-1, 1]) k.screw([s * 0.0025, hh - 0.0001, 0], 0.0011, 0.0009);
  }
  return { body: k.finish(), moving: [{ name: 'blades', pivot: [0, 0, 0], pieces: blades(p, hand, 1) }] };
};

const mosfet = (k: Kit, x: number, y: number, z: number, s = 0.0034): void => {
  k.box('metal', [s * 1.12, 0.0003, s * 0.86], [x, y + 0.00015, z], C.tin);
  k.box('plastic', [s, 0.0009, s * 0.92], [x, y + 0.00055, z], C.chip);
};

export const escMesh = (e: EscSpec): PartMesh => {
  const k = new Kit();
  const [w, h, d] = e.size;
  if (e.id === 'esc-35a-arm') {
    k.board('esc-35a-arm', w, d, 0.0011, [0, 0.0009, 0], 0.0012);
    for (const x of [-0.0035, 0.0035]) for (const z of [-0.0105, 0.0105]) mosfet(k, x, 0.002, z, 0.0032);
    // Shrink tube over the middle, ends and pads stay open.
    k.soft('plastic', [w + 0.0008, h - 0.0008, 0.0195], 0.0014, [0, h / 2 + 0.0001, 0], 0x17202b);
    k.label('esc-35a-sleeve', 0.0128, 0.0174, [0, h - 0.00022, 0]);
    return { body: k.finish(), moving: [] };
  }
  if (e.id === 'esc-60a-arm') {
    k.board('esc-60a-arm', w, d, 0.0013, [0, 0.0008, 0], 0.0015);
    for (const x of [-0.0052, 0, 0.0052]) for (const z of [-0.007, 0.0005, 0.008]) mosfet(k, x, 0.0021, z, 0.0042);
    k.box('metal', [w * 0.9, 0.0009, 0.0245], [0, 0.0036, 0.0005], C.alu);
    for (let i = 0; i < 7; i++) k.box('metal', [0.0011, 0.0043, 0.0245], [(i - 3) * 0.0026, 0.0062, 0.0005], C.alu);
    k.soft('plastic', [w + 0.0006, 0.0014, 0.0034], 0.0005, [0, h - 0.0001, 0.0005], 0xe2591c);
    for (const x of [-0.0045, 0.0045]) {
      k.cyl('metal', 0.0024, 0.0024, 0.0052, [x, 0.0047, -0.0152], 0x20242b, 16);
      k.cyl('metal', 0.002, 0.002, 0.0002, [x, 0.0074, -0.0152], C.alu, 16);
    }
    return { body: k.finish(), moving: [] };
  }
  const pro = e.id === 'esc-65a-4in1';
  const y = 0.0012;
  const holes = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => circle(0.0022, sx * 0.01525, sz * 0.01525)));
  k.board(pro ? 'esc-65a-4in1' : 'esc-45a-4in1', w, d, 0.0013, [0, y, 0], 0.003, holes);
  const top = y + 0.0013;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.lathe('plastic', [[0.0016, -0.0012], [0.0029, -0.0012], [0.0024, 0.0006], [0.0029, 0.0024], [0.0016, 0.0024]], [sx * 0.01525, y, sz * 0.01525], pro ? C.rubber : 0xb63a2a, 16);
  if (pro) {
    for (const x of [-0.013, -0.0087, 0.0087, 0.013]) for (const z of [-0.0085, -0.0043, 0, 0.0043, 0.0085]) mosfet(k, x, top, z, 0.0038);
    k.soft('metal', [0.0345, 0.0017, 0.0265], 0.0006, [0, top + 0.0021, 0], 0x6f7880);
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) k.box('metal', [0.0062, 0.0017, 0.0012], [s * 0.0136, top + 0.0036, (i - 4) * 0.0028], 0x6f7880);
    k.label('esc-65a-plate', 0.0195, 0.0172, [0, top + 0.00302, 0]);
  } else {
    for (const x of [-0.0148, -0.0107, 0.0107, 0.0148]) for (const z of [-0.0092, -0.0055, -0.0018, 0.0018, 0.0055, 0.0092]) mosfet(k, x, top, z, 0.0034);
    for (const [x, z] of [[-0.0042, -0.006], [0.0042, -0.006], [-0.0042, 0.004], [0.0042, 0.004]] as const) k.box('plastic', [0.0042, 0.0009, 0.0042], [x, top + 0.00045, z], C.chip);
    k.box('metal', [0.0064, 0.0009, 0.0032], [0, top + 0.00045, 0.0115], 0x8c949b);
  }
  k.soft('plastic', [0.0105, 0.0021, 0.0036], 0.0004, [0, top + 0.001, -d / 2 + 0.0062], C.paper);
  for (const x of [-0.0128, 0.0128]) {
    k.cyl('metal', 0.0022, 0.0022, 0.0034, [x, top + 0.0017, d / 2 - 0.0052], 0x252b33, 16);
    k.cyl('metal', 0.0018, 0.0018, 0.0002, [x, top + 0.0035, d / 2 - 0.0052], C.alu, 16);
  }
  return { body: k.finish(), moving: [] };
};
