import { AABB, len3 } from '../math/index.ts';

export const SHAPE_BOX = 0;
export const SHAPE_SPHERE = 1;

const STRIDE = 8; // cx cy cz hx hy hz cos sin

/** Static collision solids: boxes turned about the vertical axis, and spheres. Struct of arrays, shared with the renderer. */
export class PrimitiveSet {
  readonly count: number;
  readonly data: Float64Array;
  readonly shape: Uint8Array;
  /** Surface class, meaning defined by the producer (the city generator). */
  readonly tag: Uint8Array;

  constructor(data: Float64Array, shape: Uint8Array, tag: Uint8Array) {
    this.count = shape.length;
    this.data = data;
    this.shape = shape;
    this.tag = tag;
  }

  bounds(i: number, out: AABB): AABB {
    const d = this.data;
    const o = i * STRIDE;
    const hx = d[o + 3]!;
    const hz = d[o + 5]!;
    const c = Math.abs(d[o + 6]!);
    const s = Math.abs(d[o + 7]!);
    const ex = this.shape[i] === SHAPE_SPHERE ? hx : c * hx + s * hz;
    const ez = this.shape[i] === SHAPE_SPHERE ? hx : s * hx + c * hz;
    out.min.set(d[o]! - ex, d[o + 1]! - d[o + 4]!, d[o + 2]! - ez);
    out.max.set(d[o]! + ex, d[o + 1]! + d[o + 4]!, d[o + 2]! + ez);
    return out;
  }
}

export class PrimitiveBuilder {
  private readonly data: number[] = [];
  private readonly shape: number[] = [];
  private readonly tag: number[] = [];

  get count(): number {
    return this.shape.length;
  }

  /** What has been built so far, eight numbers per primitive. */
  get view(): readonly number[] {
    return this.data;
  }

  /** `yaw` turns the box counter-clockwise seen from above. Returns the primitive index. */
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yaw = 0, tag = 0): number {
    this.data.push(cx, cy, cz, hx, hy, hz, Math.cos(yaw), Math.sin(yaw));
    this.shape.push(SHAPE_BOX);
    this.tag.push(tag);
    return this.shape.length - 1;
  }

  sphere(cx: number, cy: number, cz: number, r: number, tag = 0): number {
    this.data.push(cx, cy, cz, r, r, r, 1, 0);
    this.shape.push(SHAPE_SPHERE);
    this.tag.push(tag);
    return this.shape.length - 1;
  }

  build(): PrimitiveSet {
    return new PrimitiveSet(Float64Array.from(this.data), Uint8Array.from(this.shape), Uint8Array.from(this.tag));
  }
}

export interface RayHit {
  t: number;
  /** Primitive index, or -1 for the ground plane. */
  prim: number;
  nx: number;
  ny: number;
  nz: number;
}

export const makeHit = (): RayHit => ({ t: Infinity, prim: -1, nx: 0, ny: 1, nz: 0 });

/** Deepest-face or closest-point contact between a small sphere and a primitive. */
export interface Penetration {
  depth: number;
  nx: number;
  ny: number;
  nz: number;
}

const LEAF_SIZE = 4;
const BINS = 12;

/** Bounding volume hierarchy with a binned surface-area heuristic. Queries never allocate. */
export class Bvh {
  readonly prims: PrimitiveSet;
  /** min xyz, max xyz per node; the left child of node i is i + 1. */
  private readonly nodes: Float64Array;
  /** Right child for inner nodes, first primitive slot for leaves. */
  private readonly link: Int32Array;
  private readonly leafCount: Int32Array;
  private readonly order: Int32Array;
  readonly nodeCount: number;
  private readonly stack = new Int32Array(96);

  constructor(prims: PrimitiveSet) {
    this.prims = prims;
    const n = prims.count;
    const box = new AABB();
    const bounds = new Float64Array(n * 6);
    const centre = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      prims.bounds(i, box);
      bounds.set([box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z], i * 6);
      for (let k = 0; k < 3; k++) centre[i * 3 + k] = (bounds[i * 6 + k]! + bounds[i * 6 + 3 + k]!) / 2;
    }
    const order = Int32Array.from({ length: n }, (_, i) => i);
    const nodes: number[] = [];
    const link: number[] = [];
    const leaf: number[] = [];

    const grow = (into: Float64Array, i: number): void => {
      for (let k = 0; k < 3; k++) {
        into[k] = Math.min(into[k]!, bounds[i * 6 + k]!);
        into[k + 3] = Math.max(into[k + 3]!, bounds[i * 6 + 3 + k]!);
      }
    };
    const empty = (): Float64Array => Float64Array.of(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
    const area = (b: Float64Array): number => {
      const x = b[3]! - b[0]!;
      const y = b[4]! - b[1]!;
      const z = b[5]! - b[2]!;
      return x < 0 ? 0 : 2 * (x * y + y * z + z * x);
    };

    const split = (from: number, to: number): void => {
      const me = link.length;
      const b = empty();
      const c = empty();
      for (let s = from; s < to; s++) {
        const i = order[s]!;
        grow(b, i);
        for (let k = 0; k < 3; k++) {
          c[k] = Math.min(c[k]!, centre[i * 3 + k]!);
          c[k + 3] = Math.max(c[k + 3]!, centre[i * 3 + k]!);
        }
      }
      nodes.push(...b);
      link.push(from);
      leaf.push(to - from);
      if (to - from <= LEAF_SIZE) return;

      let best = Infinity;
      let bestAxis = -1;
      let bestBin = 0;
      for (let k = 0; k < 3; k++) {
        const span = c[k + 3]! - c[k]!;
        if (span < 1e-9) continue;
        const bins = Array.from({ length: BINS }, empty);
        const counts = new Int32Array(BINS);
        for (let s = from; s < to; s++) {
          const i = order[s]!;
          const bin = Math.min(BINS - 1, Math.floor(((centre[i * 3 + k]! - c[k]!) / span) * BINS));
          grow(bins[bin]!, i);
          counts[bin]!++;
        }
        const right = new Float64Array(BINS);
        const acc = empty();
        let cnt = 0;
        const merge = (o: Float64Array): void => {
          for (let q = 0; q < 3; q++) {
            acc[q] = Math.min(acc[q]!, o[q]!);
            acc[q + 3] = Math.max(acc[q + 3]!, o[q + 3]!);
          }
        };
        for (let j = BINS - 1; j > 0; j--) {
          merge(bins[j]!);
          cnt += counts[j]!;
          right[j] = area(acc) * cnt;
        }
        acc.set(empty());
        cnt = 0;
        for (let j = 0; j < BINS - 1; j++) {
          merge(bins[j]!);
          cnt += counts[j]!;
          if (cnt === 0 || cnt === to - from) continue;
          const cost = area(acc) * cnt + right[j + 1]!;
          if (cost < best) {
            best = cost;
            bestAxis = k;
            bestBin = j;
          }
        }
      }
      let mid = (from + to) >> 1;
      if (bestAxis >= 0) {
        const lo = c[bestAxis]!;
        const span = c[bestAxis + 3]! - lo;
        let l = from;
        let r = to - 1;
        while (l <= r) {
          const i = order[l]!;
          const bin = Math.min(BINS - 1, Math.floor(((centre[i * 3 + bestAxis]! - lo) / span) * BINS));
          if (bin <= bestBin) l++;
          else {
            order[l] = order[r]!;
            order[r--] = i;
          }
        }
        mid = l;
      }
      leaf[me] = 0;
      split(from, mid);
      link[me] = link.length;
      split(mid, to);
    };
    if (n > 0) split(0, n);
    this.nodes = Float64Array.from(nodes);
    this.link = Int32Array.from(link);
    this.leafCount = Int32Array.from(leaf);
    this.order = order;
    this.nodeCount = link.length;
  }

  /** Distance to one primitive along a unit ray, or Infinity. Fills the normal of `hit` when it improves on `hit.t`. */
  private hitPrim(i: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, hit: RayHit): boolean {
    const d = this.prims.data;
    const o = i * STRIDE;
    const px = ox - d[o]!;
    const py = oy - d[o + 1]!;
    const pz = oz - d[o + 2]!;
    if (this.prims.shape[i] === SHAPE_SPHERE) {
      const r = d[o + 3]!;
      const b = px * dx + py * dy + pz * dz;
      const c = px * px + py * py + pz * pz - r * r;
      if (c <= 0) {
        if (hit.t <= 0) return false;
        const l = len3(px, py, pz) || 1;
        hit.t = 0;
        hit.prim = i;
        hit.nx = px / l;
        hit.ny = py / l;
        hit.nz = pz / l;
        return true;
      }
      const disc = b * b - c;
      if (b > 0 || disc < 0) return false;
      const t = -b - Math.sqrt(disc);
      if (t < 0 || t >= hit.t) return false;
      hit.t = t;
      hit.prim = i;
      hit.nx = (px + dx * t) / r;
      hit.ny = (py + dy * t) / r;
      hit.nz = (pz + dz * t) / r;
      return true;
    }
    const cs = d[o + 6]!;
    const sn = d[o + 7]!;
    const lx = px * cs - pz * sn;
    const lz = px * sn + pz * cs;
    const vx = dx * cs - dz * sn;
    const vz = dx * sn + dz * cs;
    const hx = d[o + 3]!;
    const hy = d[o + 4]!;
    const hz = d[o + 5]!;
    let t0 = 0;
    let t1 = hit.t;
    let axis = -1;
    // x slab
    if (vx !== 0) {
      const inv = 1 / vx;
      const a = (-Math.sign(vx) * hx - lx) * inv;
      const b = (Math.sign(vx) * hx - lx) * inv;
      if (a > t0) { t0 = a; axis = 0; }
      if (b < t1) t1 = b;
    } else if (Math.abs(lx) > hx) return false;
    if (dy !== 0) {
      const inv = 1 / dy;
      const a = (-Math.sign(dy) * hy - py) * inv;
      const b = (Math.sign(dy) * hy - py) * inv;
      if (a > t0) { t0 = a; axis = 1; }
      if (b < t1) t1 = b;
    } else if (Math.abs(py) > hy) return false;
    if (vz !== 0) {
      const inv = 1 / vz;
      const a = (-Math.sign(vz) * hz - lz) * inv;
      const b = (Math.sign(vz) * hz - lz) * inv;
      if (a > t0) { t0 = a; axis = 2; }
      if (b < t1) t1 = b;
    } else if (Math.abs(lz) > hz) return false;
    if (t0 > t1 || t0 >= hit.t) return false;
    hit.t = t0;
    hit.prim = i;
    if (axis === 1 || axis === -1) {
      hit.nx = 0;
      hit.ny = axis === -1 || dy < 0 ? 1 : -1;
      hit.nz = 0;
    } else {
      const nlx = axis === 0 ? -Math.sign(vx) : 0;
      const nlz = axis === 2 ? -Math.sign(vz) : 0;
      hit.nx = nlx * cs + nlz * sn;
      hit.ny = 0;
      hit.nz = -nlx * sn + nlz * cs;
    }
    return true;
  }

  /** Nearest hit closer than `hit.t` (set it to the maximum range first). Direction must be a unit vector. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, hit: RayHit, anyHit = false): boolean {
    if (this.nodeCount === 0) return false;
    const { nodes, link, leafCount, order, stack } = this;
    const ix = 1 / dx;
    const iy = 1 / dy;
    const iz = 1 / dz;
    let found = false;
    let sp = 0;
    stack[sp++] = 0;
    while (sp > 0) {
      const n = stack[--sp]!;
      const b = n * 6;
      let t0 = 0;
      let t1 = hit.t;
      const x0 = (nodes[b]! - ox) * ix;
      const x1 = (nodes[b + 3]! - ox) * ix;
      if (x0 < x1) { if (x0 > t0) t0 = x0; if (x1 < t1) t1 = x1; } else { if (x1 > t0) t0 = x1; if (x0 < t1) t1 = x0; }
      const y0 = (nodes[b + 1]! - oy) * iy;
      const y1 = (nodes[b + 4]! - oy) * iy;
      if (y0 < y1) { if (y0 > t0) t0 = y0; if (y1 < t1) t1 = y1; } else { if (y1 > t0) t0 = y1; if (y0 < t1) t1 = y0; }
      const z0 = (nodes[b + 2]! - oz) * iz;
      const z1 = (nodes[b + 5]! - oz) * iz;
      if (z0 < z1) { if (z0 > t0) t0 = z0; if (z1 < t1) t1 = z1; } else { if (z1 > t0) t0 = z1; if (z0 < t1) t1 = z0; }
      if (t0 > t1) continue;
      const count = leafCount[n]!;
      if (count > 0) {
        const first = link[n]!;
        for (let s = first; s < first + count; s++) {
          if (this.hitPrim(order[s]!, ox, oy, oz, dx, dy, dz, hit)) {
            found = true;
            if (anyHit) return true;
          }
        }
      } else {
        // Visit the child on the near side first.
        const l = n + 1;
        const r = link[n]!;
        const cl = (nodes[l * 6]! + nodes[l * 6 + 3]!) * dx + (nodes[l * 6 + 1]! + nodes[l * 6 + 4]!) * dy + (nodes[l * 6 + 2]! + nodes[l * 6 + 5]!) * dz;
        const cr = (nodes[r * 6]! + nodes[r * 6 + 3]!) * dx + (nodes[r * 6 + 1]! + nodes[r * 6 + 4]!) * dy + (nodes[r * 6 + 2]! + nodes[r * 6 + 5]!) * dz;
        if (cl < cr) {
          stack[sp++] = r;
          stack[sp++] = l;
        } else {
          stack[sp++] = l;
          stack[sp++] = r;
        }
      }
    }
    return found;
  }

  /** Writes the indices of primitives whose bounds overlap the box into `out`; returns how many fitted. */
  overlap(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, out: Int32Array): number {
    if (this.nodeCount === 0) return 0;
    const { nodes, link, leafCount, order, stack } = this;
    let found = 0;
    let sp = 0;
    stack[sp++] = 0;
    while (sp > 0) {
      const n = stack[--sp]!;
      const b = n * 6;
      if (nodes[b]! > x1 || nodes[b + 3]! < x0 || nodes[b + 1]! > y1 || nodes[b + 4]! < y0 || nodes[b + 2]! > z1 || nodes[b + 5]! < z0) continue;
      const count = leafCount[n]!;
      if (count === 0) {
        stack[sp++] = link[n]!;
        stack[sp++] = n + 1;
        continue;
      }
      const first = link[n]!;
      for (let s = first; s < first + count && found < out.length; s++) out[found++] = order[s]!;
    }
    return found;
  }

  /** Tests a sphere of radius `r` at p against primitive `i`. */
  penetration(i: number, x: number, y: number, z: number, r: number, out: Penetration): boolean {
    const d = this.prims.data;
    const o = i * STRIDE;
    const px = x - d[o]!;
    const py = y - d[o + 1]!;
    const pz = z - d[o + 2]!;
    if (this.prims.shape[i] === SHAPE_SPHERE) {
      const l = len3(px, py, pz);
      const depth = d[o + 3]! + r - l;
      if (depth <= 0) return false;
      out.depth = depth;
      if (l > 1e-9) {
        out.nx = px / l;
        out.ny = py / l;
        out.nz = pz / l;
      } else {
        out.nx = 0;
        out.ny = 1;
        out.nz = 0;
      }
      return true;
    }
    const cs = d[o + 6]!;
    const sn = d[o + 7]!;
    const lx = px * cs - pz * sn;
    const lz = px * sn + pz * cs;
    const hx = d[o + 3]!;
    const hy = d[o + 4]!;
    const hz = d[o + 5]!;
    const gx = Math.abs(lx) - hx;
    const gy = Math.abs(py) - hy;
    const gz = Math.abs(lz) - hz;
    if (gx >= r || gy >= r || gz >= r) return false;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    if (gx <= 0 && gy <= 0 && gz <= 0) {
      // Centre inside: push out through the nearest face.
      if (gy >= gx && gy >= gz) ny = py >= 0 ? 1 : -1;
      else if (gx >= gz) nx = lx >= 0 ? 1 : -1;
      else nz = lz >= 0 ? 1 : -1;
      out.depth = r - Math.max(gx, gy, gz);
    } else {
      const qx = gx > 0 ? gx * Math.sign(lx) : 0;
      const qy = gy > 0 ? gy * Math.sign(py) : 0;
      const qz = gz > 0 ? gz * Math.sign(lz) : 0;
      const l = len3(qx, qy, qz);
      if (l >= r) return false;
      out.depth = r - l;
      nx = qx / l;
      ny = qy / l;
      nz = qz / l;
    }
    out.nx = nx * cs + nz * sn;
    out.ny = ny;
    out.nz = -nx * sn + nz * cs;
    return true;
  }
}
