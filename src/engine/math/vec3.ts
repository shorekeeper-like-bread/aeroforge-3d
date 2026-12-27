import { len3 } from './scalar.ts';

/** Structural vector type, compatible with THREE.Vector3. */
export interface V3 {
  x: number;
  y: number;
  z: number;
}

/** Mutable 3-vector. Methods write into `this` and return it, so hot loops never allocate. */
export class Vec3 implements V3 {
  // Initialised on purpose. A bare `x: number;` starts as `undefined`, and V8 then boxes every number stored here.
  x = 0;
  y = 0;
  z = 0;

  constructor(x = 0, y = 0, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  static from(v: V3): Vec3 {
    return new Vec3(v.x, v.y, v.z);
  }

  set(x: number, y: number, z: number): this {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }

  copy(v: V3): this {
    return this.set(v.x, v.y, v.z);
  }

  clone(): Vec3 {
    return new Vec3(this.x, this.y, this.z);
  }

  add(v: V3): this {
    return this.set(this.x + v.x, this.y + v.y, this.z + v.z);
  }

  addScaled(v: V3, s: number): this {
    return this.set(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s);
  }

  sub(v: V3): this {
    return this.set(this.x - v.x, this.y - v.y, this.z - v.z);
  }

  subVectors(a: V3, b: V3): this {
    return this.set(a.x - b.x, a.y - b.y, a.z - b.z);
  }

  scale(s: number): this {
    return this.set(this.x * s, this.y * s, this.z * s);
  }

  negate(): this {
    return this.set(-this.x, -this.y, -this.z);
  }

  dot(v: V3): number {
    return this.x * v.x + this.y * v.y + this.z * v.z;
  }

  /** this = a × b. Safe when `a` or `b` is `this`. */
  crossVectors(a: V3, b: V3): this {
    return this.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  }

  lengthSq(): number {
    return this.x * this.x + this.y * this.y + this.z * this.z;
  }

  length(): number {
    return Math.sqrt(this.lengthSq());
  }

  distanceTo(v: V3): number {
    return len3(this.x - v.x, this.y - v.y, this.z - v.z);
  }

  /** Normalises in place. A zero vector stays zero. */
  normalize(): this {
    const l = this.length();
    return l > 1e-300 ? this.scale(1 / l) : this.set(0, 0, 0);
  }

  lerp(v: V3, t: number): this {
    return this.set(this.x + (v.x - this.x) * t, this.y + (v.y - this.y) * t, this.z + (v.z - this.z) * t);
  }

  isFinite(): boolean {
    return Number.isFinite(this.x) && Number.isFinite(this.y) && Number.isFinite(this.z);
  }
}
