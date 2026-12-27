import type { V3 } from './vec3.ts';
import { Vec3 } from './vec3.ts';
import type { Quat } from './quat.ts';

export class Ray {
  readonly origin = new Vec3();
  /** Unit direction. */
  readonly dir = new Vec3(0, 0, -1);

  set(origin: V3, dir: V3): this {
    this.origin.copy(origin);
    this.dir.copy(dir).normalize();
    return this;
  }
}

export class AABB {
  readonly min = new Vec3(Infinity, Infinity, Infinity);
  readonly max = new Vec3(-Infinity, -Infinity, -Infinity);

  static fromCenter(c: V3, hx: number, hy: number, hz: number): AABB {
    const b = new AABB();
    b.min.set(c.x - hx, c.y - hy, c.z - hz);
    b.max.set(c.x + hx, c.y + hy, c.z + hz);
    return b;
  }

  expandPoint(p: V3): this {
    this.min.set(Math.min(this.min.x, p.x), Math.min(this.min.y, p.y), Math.min(this.min.z, p.z));
    this.max.set(Math.max(this.max.x, p.x), Math.max(this.max.y, p.y), Math.max(this.max.z, p.z));
    return this;
  }

  union(b: AABB): this {
    return this.expandPoint(b.min).expandPoint(b.max);
  }

  overlaps(b: AABB): boolean {
    return (
      this.min.x <= b.max.x && this.max.x >= b.min.x &&
      this.min.y <= b.max.y && this.max.y >= b.min.y &&
      this.min.z <= b.max.z && this.max.z >= b.min.z
    );
  }

  contains(p: V3): boolean {
    return (
      p.x >= this.min.x && p.x <= this.max.x &&
      p.y >= this.min.y && p.y <= this.max.y &&
      p.z >= this.min.z && p.z <= this.max.z
    );
  }

  /** Entry distance of the ray, 0 when it starts inside, or -1 for a miss. */
  raycast(ray: Ray, maxT = Infinity): number {
    let t0 = 0;
    let t1 = maxT;
    for (const k of ['x', 'y', 'z'] as const) {
      const inv = 1 / ray.dir[k];
      let a = (this.min[k] - ray.origin[k]) * inv;
      let b = (this.max[k] - ray.origin[k]) * inv;
      if (inv < 0) [a, b] = [b, a];
      // NaN appears when the origin lies on a slab plane of a parallel ray; those comparisons are false and leave t as is.
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) return -1;
    }
    return t0;
  }
}

/** Oriented box with a full rotation. */
export class OBB {
  readonly center = new Vec3();
  readonly half = new Vec3();
  readonly axes: [Vec3, Vec3, Vec3] = [new Vec3(1, 0, 0), new Vec3(0, 1, 0), new Vec3(0, 0, 1)];

  set(center: V3, half: V3, q: Quat): this {
    this.center.copy(center);
    this.half.copy(half);
    q.rotate({ x: 1, y: 0, z: 0 }, this.axes[0]);
    q.rotate({ x: 0, y: 1, z: 0 }, this.axes[1]);
    q.rotate({ x: 0, y: 0, z: 1 }, this.axes[2]);
    return this;
  }

  bounds(out: AABB): AABB {
    const [a, b, c] = this.axes;
    const h = this.half;
    const ex = Math.abs(a.x) * h.x + Math.abs(b.x) * h.y + Math.abs(c.x) * h.z;
    const ey = Math.abs(a.y) * h.x + Math.abs(b.y) * h.y + Math.abs(c.y) * h.z;
    const ez = Math.abs(a.z) * h.x + Math.abs(b.z) * h.y + Math.abs(c.z) * h.z;
    out.min.set(this.center.x - ex, this.center.y - ey, this.center.z - ez);
    out.max.set(this.center.x + ex, this.center.y + ey, this.center.z + ez);
    return out;
  }

  /** Projection radius on a unit axis. */
  private radius(l: V3): number {
    const [a, b, c] = this.axes;
    return Math.abs(a.dot(l)) * this.half.x + Math.abs(b.dot(l)) * this.half.y + Math.abs(c.dot(l)) * this.half.z;
  }

  /** Separating-axis test against another box. */
  overlaps(o: OBB): boolean {
    const d = new Vec3().subVectors(o.center, this.center);
    const l = new Vec3();
    const separated = (axis: Vec3): boolean => {
      if (axis.lengthSq() < 1e-12) return false;
      axis.normalize();
      return Math.abs(d.dot(axis)) > this.radius(axis) + o.radius(axis);
    };
    for (const a of this.axes) if (separated(l.copy(a))) return false;
    for (const b of o.axes) if (separated(l.copy(b))) return false;
    for (const a of this.axes) for (const b of o.axes) if (separated(l.crossVectors(a, b))) return false;
    return true;
  }

  raycast(ray: Ray, maxT = Infinity): number {
    const d = new Vec3().subVectors(ray.origin, this.center);
    const local = new Ray();
    const [a, b, c] = this.axes;
    local.origin.set(a.dot(d), b.dot(d), c.dot(d));
    local.dir.set(a.dot(ray.dir), b.dot(ray.dir), c.dot(ray.dir));
    return AABB.fromCenter({ x: 0, y: 0, z: 0 }, this.half.x, this.half.y, this.half.z).raycast(local, maxT);
  }
}
