import type { Path } from 'three';
import { Shape } from 'three';
import type { ArmSpec, FrameSpec, PlateSpec } from '../../catalog/types.ts';
import { getSocket } from '../../workbench/build.ts';
import type { Piece } from '../kit.ts';
import { Kit, circle, polygon, rect } from '../kit.ts';
import type { PartMesh } from './partMesh.ts';
import { C } from './partMesh.ts';

const ANODISED: Record<FrameSpec['style'], number> = { cinewhoop: 0x2f9fb3, truex: 0xd4571f, deadcat: 0x4e7fd0, hframe: 0xa8aeb5, hex: 0xc99a2e };

const armOutline = (a: ArmSpec, L: number, rm: number, flare: number): Shape => {
  const w = a.width / 2;
  const s = new Shape();
  const lift = Math.sqrt(rm * rm - w * w);
  s.moveTo(-w * flare, 0);
  s.lineTo(-w, -L * 0.26);
  s.lineTo(-w, -L + lift);
  s.absarc(0, -L, rm, Math.PI - Math.acos(w / rm), Math.PI * 2 + Math.acos(w / rm), false);
  s.lineTo(w, -L * 0.26);
  s.lineTo(w * flare, 0);
  s.closePath();
  return s;
};

/** Share of an arm that stays on the drone when it snaps: the part that carries its speed controller. */
const STUMP = 0.7;

/** Splintered end of a snapped arm. */
const stumpOutline = (a: ArmSpec, L: number, flare: number): Shape => {
  const w = a.width / 2;
  const end = L * STUMP;
  return polygon([[w * flare, 0], [w, L * 0.26], [w, end - 0.004], [w * 0.62, end + 0.003], [w * 0.3, end - 0.006], [-w * 0.1, end + 0.001], [-w * 0.45, end - 0.005], [-w, end + 0.002], [-w, L * 0.26], [-w * flare, 0]], 0.0004);
};

const arm = (k: Kit, f: FrameSpec, a: ArmSpec, accent: number, broken = false): void => {
  const dx = a.tip[0] - a.root[0];
  const dz = a.tip[1] - a.root[1];
  const L = Math.hypot(dx, dz);
  const t = a.thickness;
  const w = a.width / 2;
  const rm = w * 1.82;
  if (broken) {
    k.group([a.root[0], -t / 2, a.root[1]], [0, Math.atan2(dx, dz), 0], () => void k.plate('carbon', stumpOutline(a, L, f.style === 'hframe' ? 1 : 1.35), [], t, [0, 0, 0], C.white, 0.0002));
    return;
  }
  const holes: Path[] = [circle(rm * 0.27, 0, L)];
  for (let i = 0; i < 4; i++) {
    const q = Math.PI / 4 + (i * Math.PI) / 2;
    holes.push(circle(0.0015, Math.cos(q) * rm * 0.64, L + Math.sin(q) * rm * 0.64));
  }
  // Weight-saving slots, a different pattern per airframe.
  if (f.style === 'truex') holes.push(rect(w * 0.72, L * 0.2, w * 0.3, 0, L * 0.36), rect(w * 0.72, L * 0.12, w * 0.3, 0, L * 0.72));
  else if (f.style === 'deadcat') holes.push(rect(w * 0.7, L * 0.3, w * 0.3, 0, L * 0.45));
  else if (f.style === 'hframe') for (let i = 0; i < 3; i++) holes.push(circle(w * 0.5, 0, L * (0.34 + i * 0.17)));
  else if (f.style === 'hex') for (let i = 0; i < 4; i++) holes.push(rect(w * 0.9, L * 0.075, w * 0.35, 0, L * (0.44 + i * 0.105)));
  k.group([a.root[0], -t / 2, a.root[1]], [0, Math.atan2(dx, dz), 0], () => {
    k.plate('carbon', armOutline(a, L, rm, f.style === 'hframe' ? 1 : 1.35), holes, t, [0, 0, 0], C.white, 0.0004);
    // Motor screws come through from below.
    for (let i = 0; i < 4; i++) {
      const q = Math.PI / 4 + (i * Math.PI) / 2;
      k.cyl('metal', 0.0021, 0.0025, 0.0014, [Math.cos(q) * rm * 0.64, -0.0007, L + Math.sin(q) * rm * 0.64], C.dark, 10);
    }
    if (f.style === 'hex') {
      // Folding-arm clamps with a thumb screw.
      k.soft('metal', [a.width * 1.35, t + 0.009, 0.018], 0.002, [0, t / 2, L * 0.31], 0x3d4349);
      k.cyl('metal', 0.0048, 0.0048, 0.005, [0, t + 0.0068, L * 0.31], accent, 8);
      k.cyl('metal', 0.0024, 0.0024, 0.0016, [0, t + 0.0099, L * 0.31], C.steel, 10);
    }
  });
};

const plateOutline = (p: PlateSpec, chamfer: number, waist: number): Shape => {
  const x = p.w / 2;
  const z0 = p.z - p.d / 2;
  const z1 = p.z + p.d / 2;
  const mid = x * waist;
  const pts: [number, number][] = [
    [-x + chamfer, z0], [x - chamfer, z0], [x, z0 + chamfer], [x, p.z - p.d * 0.22], [mid, p.z - p.d * 0.12], [mid, p.z + p.d * 0.12], [x, p.z + p.d * 0.22],
    [x, z1 - chamfer], [x - chamfer, z1], [-x + chamfer, z1], [-x, z1 - chamfer], [-x, p.z + p.d * 0.22], [-mid, p.z + p.d * 0.12], [-mid, p.z - p.d * 0.12],
    [-x, p.z - p.d * 0.22], [-x, z0 + chamfer],
  ];
  return polygon(pts, 0.003);
};

const octagon = (p: PlateSpec): Shape => {
  const x = p.w / 2;
  const z = p.d / 2;
  const q = 0.55;
  return polygon([[-x * q, p.z - z], [x * q, p.z - z], [x, p.z - z * q], [x, p.z + z * q], [x * q, p.z + z], [-x * q, p.z + z], [-x, p.z + z * q], [-x, p.z - z * q]], 0.006);
};

const topCutouts = (f: FrameSpec): Path[] => {
  const p = f.topPlate;
  const holes: Path[] = f.standoffs.map(([x, z]) => circle(0.0016, x, z));
  // Slots for the battery straps.
  const sx = p.w / 2 - 0.0038;
  const spread = f.style === 'hframe' || f.style === 'hex' ? [-0.032, 0.032] : [0];
  for (const z of spread) holes.push(rect(0.0026, 0.02, 0.0012, sx, p.z + z), rect(0.0026, 0.02, 0.0012, -sx, p.z + z));
  const windows: Record<FrameSpec['style'], () => void> = {
    cinewhoop: () => {
      for (const z of [-0.024, 0, 0.024]) holes.push(rect(0.011, 0.014, 0.003, 0, p.z + z));
    },
    truex: () => {
      for (const z of [-0.047, -0.021, 0.021, 0.047]) {
        holes.push(polygon([[-0.0085, p.z + z - 0.007], [0.0085, p.z + z - 0.007], [0.0085, p.z + z + 0.007], [-0.0085, p.z + z + 0.007]].map(([x, q], i) => [x! * (i < 2 === z < 0 ? 0.55 : 1), q!] as const), 0.002));
      }
    },
    deadcat: () => {
      for (const z of [-0.056, -0.028, 0, 0.028, 0.056]) holes.push(polygon([[0, p.z + z - 0.011], [0.0075, p.z + z], [0, p.z + z + 0.011], [-0.0075, p.z + z]], 0.002));
    },
    hframe: () => {
      for (const z of [-0.086, -0.0625, 0, 0.0625, 0.086]) holes.push(rect(0.024, Math.abs(z) < 0.01 ? 0.03 : 0.014, 0.004, 0, p.z + z));
    },
    hex: () => {
      for (const s of [-1, 1]) {
        holes.push(polygon([[s * 0.012, -0.044], [s * 0.034, -0.03], [s * 0.034, -0.008], [s * 0.012, -0.008]], 0.004));
        holes.push(polygon([[s * 0.012, 0.044], [s * 0.034, 0.03], [s * 0.034, 0.008], [s * 0.012, 0.008]], 0.004));
      }
    },
  };
  windows[f.style]();
  return holes;
};

const duct = (k: Kit, f: FrameSpec, x: number, z: number, accent: number): void => {
  const d = f.duct!;
  const r = d.radius;
  const h = d.height;
  // Bell-mouth inlet, thin wall, rounded exit: the section that makes ducts lift.
  k.lathe('plastic', [
    [r, -h / 2], [r + 0.0018, -h / 2], [r + 0.0022, -h * 0.2], [r + 0.0032, h * 0.12], [r + 0.0044, h * 0.3], [r + 0.0041, h * 0.44], [r + 0.0024, h * 0.5],
    [r + 0.0008, h * 0.42], [r, h * 0.28], [r - 0.0003, 0], [r, -h / 2],
  ], [x, d.y, z], 0x23272b, 56);
  k.ring('plastic', r + 0.0041, 0.0012, [x, d.y + h * 0.2, z], accent, [Math.PI / 2, 0, 0], 56);
  // Stator vanes carry the motor inside the duct.
  const a0 = Math.atan2(x, z);
  for (let i = 0; i < 3; i++) {
    const a = a0 + Math.PI / 2 + (i * Math.PI) / 2;
    k.group([x, 0, z], [0, a, 0], () => k.soft('plastic', [0.0028, 0.0048, r - 0.006], 0.0008, [0, 0.0022, r / 2 + 0.003], 0x23272b));
  }
};

/** Printed bracket behind the rear standoffs. It carries the video antenna and, where the plate is too short, the GPS mast. */
const tailMount = (k: Kit, f: FrameSpec): void => {
  const top = f.topPlate;
  const rear = top.z + top.d / 2;
  const antenna = getSocket(f, 'antenna').position;
  const gps = getSocket(f, 'gps').position;
  const under = top.y - top.t / 2;
  const w = f.style === 'cinewhoop' ? 0.02 : 0.024;
  const reach = antenna[2] + 0.0062;
  const block = rear - 0.009;
  k.soft('plastic', [w, under - antenna[1] + 0.0004, 0.0042], 0.0012, [0, (under + antenna[1]) / 2 - 0.0002, block], C.tpuOrange, undefined, 2);
  // Shelf with a socket for the SMA nut.
  k.plate('plastic', polygon([[-w / 2, block - 0.002], [w / 2, block - 0.002], [0.0068, reach], [-0.0068, reach]], 0.0024), [], 0.0024, [0, antenna[1] - 0.0024, 0], C.tpuOrange, 0.0004);
  k.cyl('plastic', 0.0062, 0.0062, 0.0016, [antenna[0], antenna[1] - 0.0004, antenna[2]], C.tpuOrange, 22);
  for (const s of [-1, 1]) k.box('plastic', [0.0016, 0.0062, reach - block - 0.006], [s * 0.0058, antenna[1] - 0.005, (reach + block) / 2 - 0.003], C.tpuOrange);
  if (gps[2] + 0.008 > rear) {
    k.plate('plastic', polygon([[-w / 2, rear - 0.014], [w / 2, rear - 0.014], [0.0098, gps[2] + 0.0104], [-0.0098, gps[2] + 0.0104]], 0.004), [], 0.0022, [0, under - 0.0022, 0], C.tpuOrange, 0.0004);
    k.cyl('plastic', 0.0094, 0.0094, gps[1] - under + 0.0004, [0, (gps[1] + under) / 2 - 0.0002, gps[2]], C.tpuOrange, 24);
  }
};

/** One arm with its duct, for scenes in which it can break off. */
export const armMesh = (f: FrameSpec, i: number, broken: boolean): Piece[] => {
  const k = new Kit();
  const a = f.arms[i]!;
  arm(k, f, a, ANODISED[f.style], broken);
  if (f.duct && !broken) duct(k, f, a.tip[0], a.tip[1], ANODISED[f.style]);
  return k.finish();
};

export const frameMesh = (f: FrameSpec, withArms = true): PartMesh => {
  const k = new Kit();
  // The top plate lifts off in the exploded view, together with everything bolted to it.
  const lid = new Kit();
  const accent = ANODISED[f.style];
  const { topPlate: top, bottomPlate: low } = f;
  const stackZ = getSocket(f, 'fc').position[2];

  if (withArms) for (const a of f.arms) arm(k, f, a, accent);

  const lowHoles: Path[] = [...f.standoffs.map(([x, z]) => circle(0.0016, x, z)), circle(0.006, 0, stackZ)];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) lowHoles.push(circle(0.0016, sx * 0.01525, stackZ + sz * 0.01525));
  if (f.style === 'hframe') for (const z of [-0.074, 0.074]) lowHoles.push(rect(0.03, 0.034, 0.006, 0, z));
  if (f.style === 'hex') for (const s of [-1, 1]) lowHoles.push(rect(0.018, 0.05, 0.006, s * 0.04, 0));
  const waist = { cinewhoop: 0.9, truex: 0.88, deadcat: 0.92, hframe: 1, hex: 1 }[f.style];
  k.plate('carbon', f.style === 'hex' ? octagon(low) : plateOutline(low, 0.009, waist), lowHoles, low.t, [0, low.y - low.t / 2, 0], C.white);
  lid.plate('carbon', f.style === 'hex' ? octagon(top) : plateOutline(top, 0.008, waist), topCutouts(f), top.t, [0, top.y - top.t / 2, 0], C.white);

  const y0 = low.y + low.t / 2;
  const y1 = top.y - top.t / 2;
  for (const [x, z] of f.standoffs) {
    k.cyl('metal', 0.0024, 0.0024, y1 - y0, [x, (y0 + y1) / 2, z], accent, 6);
    for (const y of [0.18, 0.5, 0.82]) k.cyl('metal', 0.00265, 0.00265, 0.0022, [x, y0 + (y1 - y0) * y, z], accent, 14);
    lid.screw([x, top.y + top.t / 2, z], 0.0028, 0.0015);
    k.group([x, low.y - low.t / 2, z], [Math.PI, 0, 0], () => k.screw([0, 0, 0], 0.0028, 0.0015));
  }

  // M3 bolts of the electronics stack.
  const boltTop = f.arms[0]!.thickness / 2 + 0.0225;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const at = [sx * 0.01525, stackZ + sz * 0.01525] as const;
      k.cyl('metal', 0.0014, 0.0014, boltTop - low.y, [at[0], (boltTop + low.y) / 2, at[1]], C.steel, 8);
      k.cyl('plastic', 0.0027, 0.0027, 0.0022, [at[0], boltTop - 0.0018, at[1]], 0x2b2f33, 6);
    }
  }

  if (f.duct && withArms) for (const a of f.arms) duct(k, f, a.tip[0], a.tip[1], accent);
  if (f.style === 'hframe') {
    // Square carbon longerons tie the two booms together.
    for (const s of [-1, 1]) {
      const zs = f.arms[0]!.tip[1];
      k.soft('carbon', [0.0085, 0.0085, zs * 2 + 0.03], 0.0009, [s * 0.0285, 0.0074, 0], C.white);
      for (const e of [-1, 1]) {
        k.soft('metal', [0.0125, 0.0125, 0.014], 0.0012, [s * 0.0285, 0.0074, e * zs], 0x3d4349);
        k.screw([s * 0.0285, 0.0136, e * zs], 0.0024, 0.0012);
        k.soft('plastic', [0.0095, 0.0095, 0.003], 0.0012, [s * 0.0285, 0.0074, e * (zs + 0.0155)], C.tpuOrange);
      }
    }
  }
  if (f.style === 'deadcat') {
    // Bumper that protects the camera.
    k.soft('plastic', [0.034, 0.006, 0.006], 0.0024, [0, low.y + 0.006, low.z - low.d / 2 - 0.001], C.tpuOrange);
  }
  tailMount(lid, f);
  lid.label(`frame:${f.id}`, 0.026, 0.0069, [0, top.y + top.t / 2 + 0.00008, top.z - top.d / 2 + (f.style === 'hex' ? 0.012 : 0.0085)]);
  return { body: k.finish(), moving: [{ name: 'lid', pivot: [0, 0, 0], pieces: lid.finish() }] };
};
