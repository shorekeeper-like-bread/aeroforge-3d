import type { V3 } from './vec3.ts';

export interface Q4 {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface EulerFrd {
  roll: number;
  pitch: number;
  yaw: number;
}

/** Mutable unit quaternion (x, y, z, w), compatible with THREE.Quaternion's layout. */
export class Quat implements Q4 {
  // Initialised for the same reason as in Vec3.
  x = 0;
  y = 0;
  z = 0;
  w = 1;

  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
  }

  set(x: number, y: number, z: number, w: number): this {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
    return this;
  }

  copy(q: Q4): this {
    return this.set(q.x, q.y, q.z, q.w);
  }

  clone(): Quat {
    return new Quat(this.x, this.y, this.z, this.w);
  }

  identity(): this {
    return this.set(0, 0, 0, 1);
  }

  setAxisAngle(axis: V3, angle: number): this {
    const h = angle / 2;
    const s = Math.sin(h);
    return this.set(axis.x * s, axis.y * s, axis.z * s, Math.cos(h));
  }

  /** this = a ⊗ b. Safe when `a` or `b` is `this`. */
  multiplyQuats(a: Q4, b: Q4): this {
    return this.set(
      a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
      a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
      a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
      a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    );
  }

  multiply(b: Q4): this {
    return this.multiplyQuats(this, b);
  }

  conjugate(): this {
    return this.set(-this.x, -this.y, -this.z, this.w);
  }

  norm(): number {
    return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z + this.w * this.w);
  }

  normalize(): this {
    const n = this.norm();
    if (n < 1e-300) return this.identity();
    const s = 1 / n;
    return this.set(this.x * s, this.y * s, this.z * s, this.w * s);
  }

  /** out = q v q*, body to world. Safe when `out === v`. */
  rotate<T extends V3>(v: V3, out: T): T {
    const { x, y, z, w } = this;
    const tx = 2 * (y * v.z - z * v.y);
    const ty = 2 * (z * v.x - x * v.z);
    const tz = 2 * (x * v.y - y * v.x);
    const ox = v.x + w * tx + y * tz - z * ty;
    const oy = v.y + w * ty + z * tx - x * tz;
    const oz = v.z + w * tz + x * ty - y * tx;
    out.x = ox;
    out.y = oy;
    out.z = oz;
    return out;
  }

  /** out = q* v q, world to body. Safe when `out === v`. */
  rotateInverse<T extends V3>(v: V3, out: T): T {
    const x = -this.x;
    const y = -this.y;
    const z = -this.z;
    const w = this.w;
    const tx = 2 * (y * v.z - z * v.y);
    const ty = 2 * (z * v.x - x * v.z);
    const tz = 2 * (x * v.y - y * v.x);
    const ox = v.x + w * tx + y * tz - z * ty;
    const oy = v.y + w * ty + z * tx - x * tz;
    const oz = v.z + w * tz + x * ty - y * tx;
    out.x = ox;
    out.y = oy;
    out.z = oz;
    return out;
  }

  /** Exact integration of a constant body rate over `dt`: q ← q ⊗ exp(ω dt / 2). */
  integrateBodyRate(omega: V3, dt: number): this {
    const angle = Math.sqrt(omega.x * omega.x + omega.y * omega.y + omega.z * omega.z) * dt;
    const half = angle / 2;
    // sin(half)/angle, with its series near zero so the axis is never normalised by a tiny number.
    const k = angle > 1e-6 ? Math.sin(half) / angle : 0.5 - (half * half) / 12;
    const s = k * dt;
    const dx = omega.x * s;
    const dy = omega.y * s;
    const dz = omega.z * s;
    const dw = Math.cos(half);
    const { x, y, z, w } = this;
    return this.set(
      w * dx + x * dw + y * dz - z * dy,
      w * dy - x * dz + y * dw + z * dx,
      w * dz + x * dy - y * dx + z * dw,
      w * dw - x * dx - y * dy - z * dz,
    ).normalize();
  }

  slerp(b: Q4, t: number): this {
    let bx = b.x;
    let by = b.y;
    let bz = b.z;
    let bw = b.w;
    let cos = this.x * bx + this.y * by + this.z * bz + this.w * bw;
    if (cos < 0) {
      cos = -cos;
      bx = -bx;
      by = -by;
      bz = -bz;
      bw = -bw;
    }
    let ka = 1 - t;
    let kb = t;
    if (cos < 0.9995) {
      const th = Math.acos(cos);
      const s = Math.sin(th);
      ka = Math.sin((1 - t) * th) / s;
      kb = Math.sin(t * th) / s;
    }
    return this.set(this.x * ka + bx * kb, this.y * ka + by * kb, this.z * ka + bz * kb, this.w * ka + bw * kb).normalize();
  }

  /**
   * Aerospace Euler angles of the body in NED/FRD terms: roll right wing down, pitch nose up,
   * yaw clockwise from north. The (x,y,z) → (−z,x,−y) axis change applies to both frames, so the
   * FRD quaternion is just this one with permuted components.
   */
  toEulerFrd(out: EulerFrd): EulerFrd {
    const w = this.w;
    const x = -this.z;
    const y = this.x;
    const z = -this.y;
    out.roll = Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y));
    out.pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (w * y - z * x))));
    out.yaw = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z));
    return out;
  }

  setEulerFrd(roll: number, pitch: number, yaw: number): this {
    const cr = Math.cos(roll / 2);
    const sr = Math.sin(roll / 2);
    const cp = Math.cos(pitch / 2);
    const sp = Math.sin(pitch / 2);
    const cy = Math.cos(yaw / 2);
    const sy = Math.sin(yaw / 2);
    const w = cr * cp * cy + sr * sp * sy;
    const x = sr * cp * cy - cr * sp * sy;
    const y = cr * sp * cy + sr * cp * sy;
    const z = cr * cp * sy - sr * sp * cy;
    return this.set(y, -z, -x, w);
  }

  isFinite(): boolean {
    return Number.isFinite(this.x) && Number.isFinite(this.y) && Number.isFinite(this.z) && Number.isFinite(this.w);
  }
}
