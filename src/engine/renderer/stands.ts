import { Group, Mesh } from 'three';
import { getFrame } from '../catalog/registry.ts';
import type { RigMode } from '../physics/testRig.ts';
import { SEESAW_LIMIT } from '../physics/testRig.ts';
import type { DroneBuild } from '../workbench/build.ts';
import { footY, reach } from '../workbench/pose.ts';
import { Disposer } from './disposer.ts';
import type { HardwareLibrary } from './hardwareLibrary.ts';
import type { Piece } from './kit.ts';
import { Kit, polygon } from './kit.ts';

const DARK = 0x2f353a;
const ALU = 0xb4bbc1;
const STEEL = 0x8d959c;
const RUBBER = 0x17191b;
const LIME = 0xb9d23c;
const DIAL = 0x1d2225;

const T = Math.PI / 2;

/** Everything on a stand is measured from the pivot, which lies this far above the mat. */
export const standHeight = (build: DroneBuild): number => reach(build) + 0.11;

/** Radius of the pitch ring: the whole drone turns inside it. */
const ringRadius = (R: number): number => R + 0.042;

/** Upright triangular plate with a window. `points` are (across, height) pairs; the plate faces +z. */
const gable = (k: Kit, half: number, low: number, high: number, tip: number, t: number, z: number, color: number): void => {
  const span = high - low;
  const at = (x: number, y: number): readonly [number, number] => [x, -y];
  const window = polygon([at(0, low + span * 0.72), at(-half * 0.66, low + span * 0.14), at(half * 0.66, low + span * 0.14)], 0.004);
  k.group([0, 0, z - t / 2], [T, 0, 0], () => void k.plate('metal', polygon([at(tip, high), at(-tip, high), at(-half, low), at(half, low)], 0.005), span > 0.05 ? [window] : [], t, [0, 0, 0], color, 0.0005));
};

/** Bearing with a pin along z. `out` is +1 when it faces +z. */
const bearing = (k: Kit, y: number, z: number, out: number): void => {
  k.cyl('metal', 0.0125, 0.0125, 0.012, [0, y, z], DARK, 28, [T, 0, 0]);
  k.ring('metal', 0.0098, 0.0012, [0, y, z + out * 0.006], ALU, [0, 0, 0], 28);
  k.cyl('metal', 0.0046, 0.0046, 0.004, [0, y, z + out * 0.0072], STEEL, 18, [T, 0, 0]);
};

/** Holds the drone by its feet and carries the pins of the free axis. Drawn in the axes of the airframe. */
const cradle = (build: DroneBuild, mode: RigMode, pivot: number): Piece[] => {
  const k = new Kit();
  const foot = footY(build);
  const R = reach(build);
  // Rear right, front right, rear left, front left: the two pairs are symmetrical on every airframe.
  const [rear, front] = getFrame(build.frameId).arms.slice(0, 2).map((a) => [a.tip[0] * 0.97, a.tip[1] * 0.97] as const) as [readonly [number, number], readonly [number, number]];
  const end = R + 0.02;
  const y = foot - 0.0042;
  for (const [x, z] of [front, rear]) {
    k.soft('metal', [2 * (mode === 'pitch' ? end : x + 0.018), 0.008, 0.013], 0.0014, [0, y, z], ALU);
    for (const s of [-1, 1]) {
      // A cup takes the foot, a thumb screw holds it.
      k.lathe('plastic', [[0, foot - 0.0002], [0.0112, foot - 0.0002], [0.0124, foot + 0.0012], [0.0124, foot + 0.0062], [0.0106, foot + 0.0062], [0.0106, foot + 0.0012], [0, foot + 0.0002]], [s * x, 0, z], RUBBER, 28);
      k.cyl('metal', 0.0016, 0.0016, 0.011, [s * (x + 0.0165), foot + 0.0034, z], STEEL, 10, [0, 0, T]);
      k.cyl('plastic', 0.0044, 0.0044, 0.0052, [s * (x + 0.0232), foot + 0.0034, z], LIME, 10, [0, 0, T]);
    }
  }
  const low = y - 0.004;
  if (mode === 'clamp') {
    k.soft('metal', [0.034, 0.008, rear[1] - front[1] + 0.026], 0.0014, [0, low - 0.004, (rear[1] + front[1]) / 2], DARK);
    return k.finish();
  }
  if (mode === 'pitch') {
    // The cross bars reach out to the sides, where the pins are.
    for (const s of [-1, 1]) {
      k.group([0, 0, (front[1] + rear[1]) / 2], [0, s * T, 0], () => {
        gable(k, (rear[1] - front[1]) / 2 + 0.011, low, pivot + 0.013, 0.013, 0.006, end, DARK);
        k.cyl('metal', 0.0046, 0.0046, 0.018, [0, pivot, end + 0.008], STEEL, 18, [T, 0, 0]);
      });
    }
    return k.finish();
  }
  const b = Math.min(front[0], rear[0]) * 0.62;
  for (const s of [-1, 1]) {
    k.soft('metal', [0.011, 0.008, 2 * end], 0.0014, [s * b, low - 0.004, 0], ALU);
    gable(k, b + 0.012, low - 0.008, pivot + 0.013, 0.013, 0.006, s * end, DARK);
    const reachOut = mode === 'tether' ? ringRadius(R) - end : 0.018;
    k.cyl('metal', 0.0046, 0.0046, reachOut, [0, pivot, s * (end + reachOut / 2)], STEEL, 18, [T, 0, 0]);
  }
  return k.finish();
};

/** Dial with a mark every 15°, seen from outside. The pointer turns with the drone. */
const dial = (k: Kit, y: number, z: number): void => {
  k.group([0, y, z], [T, 0, 0], () => {
    k.cyl('plastic', 0.0345, 0.0345, 0.0018, [0, 0, 0], DIAL, 48);
    k.cyl('metal', 0.0062, 0.0062, 0.0026, [0, 0.0004, 0], ALU, 20);
  });
  const limit = Math.round((SEESAW_LIMIT * 180) / Math.PI / 15);
  for (let i = -limit; i <= limit; i++) {
    const a = (i * 15 * Math.PI) / 180;
    const long = i % 2 === 0;
    const r = long ? 0.0285 : 0.0302;
    k.box('plastic', [i === 0 ? 0.0016 : 0.0009, long ? 0.0066 : 0.0034, 0.0004], [Math.sin(a) * r, y + Math.cos(a) * r, z + 0.0011], i === 0 ? LIME : 0xc9d0d4, [0, 0, -a]);
  }
};

const pointer = (k: Kit, y: number, z: number): void => {
  k.box('plastic', [0.0017, 0.0225, 0.0008], [0, y + 0.0112, z], LIME);
  k.cyl('plastic', 0.0042, 0.0042, 0.0014, [0, y, z], LIME, 18, [T, 0, 0]);
};

const pads = (k: Kit, x: number, z: number): void => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl('plastic', 0.0085, 0.0095, 0.004, [sx * x, 0.002, sz * z], RUBBER, 18);
};

/** Two uprights with bearings. The free axis is z. */
const seesaw = (R: number, H: number): Piece[] => {
  const k = new Kit();
  const d = R + 0.036;
  const wide = 0.055 + R * 0.24;
  k.soft('metal', [0.044, 0.011, 2 * d + 0.05], 0.002, [0, 0.0095, 0], DARK);
  for (const s of [-1, 1]) {
    k.soft('metal', [2 * wide + 0.02, 0.011, 0.036], 0.002, [0, 0.0095, s * d], DARK);
    gable(k, wide * 0.62, 0.015, H + 0.014, 0.0135, 0.007, s * d, 0x3a4147);
    bearing(k, H, s * d, s);
    for (const x of [-1, 1]) k.screw([x * wide * 0.82, 0.015, s * d], 0.0036, 0.0022);
  }
  dial(k, H, d + 0.0052);
  pads(k, wide - 0.006, d);
  return k.finish();
};

/** Heavy foot with a column. */
const pillar = (R: number, top: number): Piece[] => {
  const k = new Kit();
  const r = 0.075 + R * 0.24;
  k.lathe('metal', [[0, 0.004], [r - 0.003, 0.004], [r, 0.007], [r, 0.013], [r - 0.003, 0.016], [0.034, 0.018], [0, 0.018]], [0, 0, 0], DARK, 72);
  k.ring('plastic', r - 0.004, 0.0028, [0, 0.0028, 0], RUBBER, [T, 0, 0], 72);
  k.lathe('metal', [[0.03, 0.018], [0.03, 0.026], [0.024, 0.032], [0.0175, 0.036]], [0, 0, 0], ALU, 40);
  k.cyl('metal', 0.0155, 0.0155, top - 0.03, [0, 0.03 + (top - 0.03) / 2, 0], ALU, 32);
  k.soft('metal', [0.044, 0.024, 0.05], 0.003, [0, top - 0.012, 0], DARK);
  // Clamping lever.
  k.cyl('metal', 0.003, 0.003, 0.034, [0.036, top - 0.012, 0], STEEL, 12, [0, 0, T]);
  k.cyl('plastic', 0.0056, 0.0074, 0.028, [0.055, top - 0.0005, 0], LIME, 16);
  return k.finish();
};

/** Turntable of the ring stand with a mark every 15°. */
export const turntableRadius = (R: number): number => 0.09 + R * 0.28;

const turntable = (R: number, beam: number): Piece[] => {
  const k = new Kit();
  const r = turntableRadius(R);
  k.lathe('metal', [[0, 0.004], [r - 0.003, 0.004], [r, 0.007], [r, 0.012], [r - 0.003, 0.015], [0, 0.015]], [0, 0, 0], DARK, 72);
  k.ring('plastic', r - 0.004, 0.0028, [0, 0.0028, 0], RUBBER, [T, 0, 0], 72);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const long = i % 6 === 0;
    const at = r - (long ? 0.012 : 0.0095);
    k.box('plastic', [i === 0 ? 0.0024 : 0.0012, 0.0004, long ? 0.011 : 0.006], [Math.sin(a) * at, 0.0152, -Math.cos(a) * at], i === 0 ? LIME : 0xb4bfc4, [0, -a, 0]);
  }
  k.cyl('metal', 0.026, 0.03, Math.max(0.004, beam - 0.021), [0, 0.015 + Math.max(0.004, beam - 0.021) / 2, 0], ALU, 40);
  return k.finish();
};

/** Fork that turns with the heading. Origin in the pivot. */
const fork = (R: number, depth: number): Piece[] => {
  const k = new Kit();
  const x = ringRadius(R) + 0.018;
  k.soft('metal', [2 * x + 0.012, 0.012, 0.036], 0.002, [0, -depth, 0], 0x3a4147);
  for (const s of [-1, 1]) {
    k.group([0, 0, 0], [0, s * T, 0], () => {
      gable(k, 0.026, -depth - 0.002, 0.0145, 0.0135, 0.008, x, 0x3a4147);
      bearing(k, 0, x, 1);
    });
  }
  // Pointer on the turntable.
  k.box('plastic', [0.0022, 0.002, 0.03], [0, -depth - 0.005, -0.031], LIME);
  return k.finish();
};

/** Hoop that turns with the pitch angle. Origin in the pivot. */
const hoop = (R: number): Piece[] => {
  const k = new Kit();
  const r = ringRadius(R);
  k.lathe('metal', [[r, -0.0075], [r + 0.0045, -0.0075], [r + 0.0052, -0.006], [r + 0.0052, 0.006], [r + 0.0045, 0.0075], [r, 0.0075], [r, -0.0075]], [0, 0, 0], ALU, 120);
  for (let i = 0; i < 4; i++) {
    k.group([0, 0, 0], [0, i * T, 0], () => {
      k.cyl('metal', 0.0105, 0.0105, 0.011, [0, 0, r + 0.0032], DARK, 26, [T, 0, 0]);
      k.cyl('metal', 0.0046, 0.0046, 0.003, [0, 0, r + 0.0098], STEEL, 18, [T, 0, 0]);
    });
  }
  return k.finish();
};

/**
 * One of the four test stands. The pivot of the simulated stand is a point in the airframe, so the parts that move
 * follow from the attitude alone.
 */
export class Stand {
  /** World space, origin on the mat below the pivot. */
  readonly root = new Group();
  /** Body axes of the drone. */
  readonly cradle = new Group();
  readonly mode: RigMode;
  /** Pivot above the mat. */
  readonly height: number;
  /** From the pivot down to the beam of the fork. */
  readonly depth: number;
  /** Turns with the heading. Its origin is the pivot. */
  readonly fork = new Group();
  private readonly hoop = new Group();
  private readonly own = new Disposer();

  /** `pivot` is the height of the pivot above the origin of the airframe. */
  constructor(library: HardwareLibrary, build: DroneBuild, mode: RigMode, pivot: number) {
    this.mode = mode;
    this.height = standHeight(build);
    const R = reach(build);
    const H = this.height;
    const depth = (this.depth = ringRadius(R) + 0.026);
    const add = (to: Group, pieces: readonly Piece[]): void => {
      for (const p of pieces) {
        const m = new Mesh(this.own.own(p.geo), library.materials[p.mat]);
        m.castShadow = m.receiveShadow = true;
        to.add(m);
      }
    };
    add(this.cradle, cradle(build, mode, pivot));
    this.fork.position.y = H;
    this.fork.add(this.hoop);
    const still = new Group();
    this.root.add(still);
    if (mode === 'clamp') add(still, pillar(R, H - pivot + footY(build) - 0.0162));
    else if (mode === 'tether') {
      add(still, turntable(R, H - depth));
      add(this.fork, fork(R, depth));
      add(this.hoop, hoop(R));
      this.root.add(this.fork);
    } else {
      add(still, seesaw(R, H));
      const k = new Kit();
      pointer(k, 0, R + 0.036 + 0.0066);
      add(this.hoop, k.finish());
      this.root.add(this.fork);
      // The dial of the seesaw faces +z: turned to the front for roll and to the right for pitch, where the camera is.
      this.root.rotation.y = mode === 'pitch' ? T : 2 * T;
    }
  }

  /** Turns the moving parts to an attitude. */
  turn(roll: number, pitch: number, yaw: number): void {
    if (this.mode === 'tether') {
      this.fork.rotation.y = -yaw;
      this.hoop.rotation.x = pitch;
    } else if (this.mode === 'roll') this.hoop.rotation.z = roll;
    // With the stand turned to the right its axis is +x: positive pitch lifts the nose.
    else if (this.mode === 'pitch') this.hoop.rotation.z = pitch;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.cradle.removeFromParent();
    this.own.dispose();
  }
}
