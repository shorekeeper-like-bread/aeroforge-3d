import { len3 } from '../math/index.ts';
import type { Penetration, PrimitiveSet, RayHit } from './bvh.ts';
import { Bvh, PrimitiveBuilder, makeHit } from './bvh.ts';

/** Boxes that move along x or z: the road traffic around the drone. */
export interface Movers {
  /** Number of boxes that can matter right now. */
  readonly count: number;
  /** Per box: centre x, y, z, half extents x, y, z, velocity x, z. */
  readonly boxes: Float64Array;
  /** Brings the boxes near a point up to date. Called once per step. */
  update(time: number, x: number, y: number, z: number): void;
}

export const MOVER_STRIDE = 8;
/** `RayHit.prim` of a moving box. */
export const HIT_MOVER = -2;

/** Ground plane at y = 0 plus the static city. The single entry point for every ray and contact query. */
export class CollisionWorld {
  readonly bvh: Bvh;
  readonly movers: Movers | null;
  private readonly scratch: RayHit = makeHit();

  constructor(prims?: PrimitiveSet, movers: Movers | null = null) {
    this.bvh = new Bvh(prims ?? new PrimitiveBuilder().build());
    this.movers = movers;
  }

  /** Nearest hit within `maxT`. The direction must be a unit vector. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number, hit: RayHit): boolean {
    hit.t = maxT;
    let found = false;
    if (dy < 0 && oy >= 0) {
      const t = -oy / dy;
      if (t < hit.t) {
        hit.t = t;
        hit.prim = -1;
        hit.nx = 0;
        hit.ny = 1;
        hit.nz = 0;
        found = true;
      }
    }
    if (this.bvh.raycast(ox, oy, oz, dx, dy, dz, hit)) found = true;
    const { movers } = this;
    if (movers) for (let i = 0; i < movers.count; i++) if (this.hitMover(i, ox, oy, oz, dx, dy, dz, hit)) found = true;
    return found;
  }

  private hitMover(i: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, hit: RayHit): boolean {
    const b = this.movers!.boxes;
    const o = i * MOVER_STRIDE;
    let t0 = 0;
    let t1 = hit.t;
    let axis = 1;
    for (let k = 0; k < 3; k++) {
      const p = (k === 0 ? ox : k === 1 ? oy : oz) - b[o + k]!;
      const d = k === 0 ? dx : k === 1 ? dy : dz;
      const h = b[o + 3 + k]!;
      if (d === 0) {
        if (Math.abs(p) > h) return false;
        continue;
      }
      const near = ((d > 0 ? -h : h) - p) / d;
      const far = ((d > 0 ? h : -h) - p) / d;
      if (near > t0) {
        t0 = near;
        axis = k;
      }
      if (far < t1) t1 = far;
    }
    if (t0 > t1 || t0 >= hit.t) return false;
    hit.t = t0;
    hit.prim = HIT_MOVER;
    hit.nx = axis === 0 ? -Math.sign(dx) : 0;
    hit.ny = axis === 1 ? (dy <= 0 ? 1 : -1) : 0;
    hit.nz = axis === 2 ? -Math.sign(dz) : 0;
    return true;
  }

  /** Contact of a small sphere with moving box `i`. */
  touch(i: number, x: number, y: number, z: number, r: number, out: Penetration): boolean {
    const b = this.movers!.boxes;
    const o = i * MOVER_STRIDE;
    const px = x - b[o]!;
    const py = y - b[o + 1]!;
    const pz = z - b[o + 2]!;
    const hx = b[o + 3]!;
    const hy = b[o + 4]!;
    const hz = b[o + 5]!;
    const ex = px - Math.max(-hx, Math.min(hx, px));
    const ey = py - Math.max(-hy, Math.min(hy, py));
    const ez = pz - Math.max(-hz, Math.min(hz, pz));
    const d2 = ex * ex + ey * ey + ez * ez;
    if (d2 >= r * r) return false;
    if (d2 > 1e-12) {
      const d = Math.sqrt(d2);
      out.depth = r - d;
      out.nx = ex / d;
      out.ny = ey / d;
      out.nz = ez / d;
      return true;
    }
    // The centre is inside: out through the nearest face, never downwards into the road.
    const gx = hx - Math.abs(px);
    const gy = hy - py;
    const gz = hz - Math.abs(pz);
    const g = Math.min(gx, gy, gz);
    out.depth = g + r;
    out.nx = g === gx ? (px < 0 ? -1 : 1) : 0;
    out.ny = g === gy && g !== gx ? 1 : 0;
    out.nz = g !== gx && g !== gy ? (pz < 0 ? -1 : 1) : 0;
    return true;
  }

  /** Distance only; `maxT` when nothing is hit. */
  distance(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number): number {
    return this.raycast(ox, oy, oz, dx, dy, dz, maxT, this.scratch) ? this.scratch.t : maxT;
  }

  /** True when the straight line between two points is blocked. */
  blocked(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const l = len3(dx, dy, dz);
    if (l < 1e-9) return false;
    this.scratch.t = l;
    return this.bvh.raycast(ax, ay, az, dx / l, dy / l, dz / l, this.scratch, true);
  }

  /** Height above whatever is straight below. */
  heightAbove(x: number, y: number, z: number, maxT = 1000): number {
    return this.distance(x, y, z, 0, -1, 0, maxT);
  }

  overlap(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, out: Int32Array): number {
    return this.bvh.overlap(x0, y0, z0, x1, y1, z1, out);
  }

  penetration(prim: number, x: number, y: number, z: number, r: number, out: Penetration): boolean {
    return this.bvh.penetration(prim, x, y, z, r, out);
  }
}
