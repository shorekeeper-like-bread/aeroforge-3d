import type { V3 } from './vec3.ts';
import type { Q4 } from './quat.ts';
import { Vec3 } from './vec3.ts';

export interface EigenResult {
  values: [number, number, number];
  /** Unit eigenvectors, in the order of `values` (ascending). */
  vectors: [Vec3, Vec3, Vec3];
}

/** Row-major 3×3 matrix. */
export class Mat3 {
  readonly m: Float64Array;

  constructor() {
    this.m = new Float64Array(9);
    this.identity();
  }

  static diagonal(x: number, y: number, z: number): Mat3 {
    const r = new Mat3();
    r.m[0] = x;
    r.m[4] = y;
    r.m[8] = z;
    return r;
  }

  identity(): this {
    this.m.fill(0);
    this.m[0] = this.m[4] = this.m[8] = 1;
    return this;
  }

  zero(): this {
    this.m.fill(0);
    return this;
  }

  copy(o: Mat3): this {
    this.m.set(o.m);
    return this;
  }

  clone(): Mat3 {
    return new Mat3().copy(this);
  }

  get(r: number, c: number): number {
    return this.m[r * 3 + c]!;
  }

  add(o: Mat3): this {
    for (let i = 0; i < 9; i++) this.m[i]! += o.m[i]!;
    return this;
  }

  setFromQuat(q: Q4): this {
    const { x, y, z, w } = q;
    const m = this.m;
    m[0] = 1 - 2 * (y * y + z * z);
    m[1] = 2 * (x * y - w * z);
    m[2] = 2 * (x * z + w * y);
    m[3] = 2 * (x * y + w * z);
    m[4] = 1 - 2 * (x * x + z * z);
    m[5] = 2 * (y * z - w * x);
    m[6] = 2 * (x * z - w * y);
    m[7] = 2 * (y * z + w * x);
    m[8] = 1 - 2 * (x * x + y * y);
    return this;
  }

  /** this = a · b. Not aliasing-safe. */
  multiplyMatrices(a: Mat3, b: Mat3): this {
    const p = a.m;
    const q = b.m;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        this.m[r * 3 + c] = p[r * 3]! * q[c]! + p[r * 3 + 1]! * q[3 + c]! + p[r * 3 + 2]! * q[6 + c]!;
      }
    }
    return this;
  }

  transpose(): this {
    const m = this.m;
    let t = m[1]!;
    m[1] = m[3]!;
    m[3] = t;
    t = m[2]!;
    m[2] = m[6]!;
    m[6] = t;
    t = m[5]!;
    m[5] = m[7]!;
    m[7] = t;
    return this;
  }

  /** out = M v. Safe when `out === v`. */
  transform<T extends V3>(v: V3, out: T): T {
    const m = this.m;
    const x = m[0]! * v.x + m[1]! * v.y + m[2]! * v.z;
    const y = m[3]! * v.x + m[4]! * v.y + m[5]! * v.z;
    const z = m[6]! * v.x + m[7]! * v.y + m[8]! * v.z;
    out.x = x;
    out.y = y;
    out.z = z;
    return out;
  }

  determinant(): number {
    const m = this.m;
    return (
      m[0]! * (m[4]! * m[8]! - m[5]! * m[7]!) -
      m[1]! * (m[3]! * m[8]! - m[5]! * m[6]!) +
      m[2]! * (m[3]! * m[7]! - m[4]! * m[6]!)
    );
  }

  /** this = o⁻¹. Throws on a singular matrix, which for an inertia tensor means corrupt input. */
  setInverse(o: Mat3): this {
    const [a, b, c, d, e, f, g, h, i] = o.m as unknown as [
      number, number, number, number, number, number, number, number, number,
    ];
    const A = e * i - f * h;
    const B = f * g - d * i;
    const C = d * h - e * g;
    const det = a * A + b * B + c * C;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-300) throw new Error('Mat3 is singular');
    const s = 1 / det;
    const m = this.m;
    m[0] = A * s;
    m[1] = (c * h - b * i) * s;
    m[2] = (b * f - c * e) * s;
    m[3] = B * s;
    m[4] = (a * i - c * g) * s;
    m[5] = (c * d - a * f) * s;
    m[6] = C * s;
    m[7] = (b * g - a * h) * s;
    m[8] = (a * e - b * d) * s;
    return this;
  }

  /** Eigen-decomposition of a symmetric matrix by cyclic Jacobi rotations. */
  eigenSymmetric(): EigenResult {
    const a = Array.from(this.m);
    const v = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    for (let sweep = 0; sweep < 32; sweep++) {
      const off = Math.abs(a[1]!) + Math.abs(a[2]!) + Math.abs(a[5]!);
      if (off < 1e-14 * (Math.abs(a[0]!) + Math.abs(a[4]!) + Math.abs(a[8]!))) break;
      for (const [p, q] of [[0, 1], [0, 2], [1, 2]] as const) {
        const apq = a[p * 3 + q]!;
        if (apq === 0) continue;
        const theta = (a[q * 4]! - a[p * 4]!) / (2 * apq);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < 3; k++) {
          const akp = a[k * 3 + p]!;
          const akq = a[k * 3 + q]!;
          a[k * 3 + p] = c * akp - s * akq;
          a[k * 3 + q] = s * akp + c * akq;
        }
        for (let k = 0; k < 3; k++) {
          const apk = a[p * 3 + k]!;
          const aqk = a[q * 3 + k]!;
          a[p * 3 + k] = c * apk - s * aqk;
          a[q * 3 + k] = s * apk + c * aqk;
          const vkp = v[k * 3 + p]!;
          const vkq = v[k * 3 + q]!;
          v[k * 3 + p] = c * vkp - s * vkq;
          v[k * 3 + q] = s * vkp + c * vkq;
        }
      }
    }
    const order = [0, 1, 2].sort((i, j) => a[i * 4]! - a[j * 4]!);
    const val = (i: number): number => a[order[i]! * 4]!;
    const vec = (i: number): Vec3 => new Vec3(v[order[i]!]!, v[3 + order[i]!]!, v[6 + order[i]!]!).normalize();
    return { values: [val(0), val(1), val(2)], vectors: [vec(0), vec(1), vec(2)] };
  }
}
