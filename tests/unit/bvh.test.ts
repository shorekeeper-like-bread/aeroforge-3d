import { describe, expect, it } from 'vitest';
import { AABB, OBB, Quat, Ray, Rng, Vec3 } from '../../src/engine/math/index.ts';
import { Bvh, PrimitiveBuilder, makeHit } from '../../src/engine/physics/bvh.ts';
import { CollisionWorld } from '../../src/engine/physics/world.ts';

interface Shape { kind: 'box' | 'sphere'; c: Vec3; h: Vec3; yaw: number }

const scene = (seed: number, n: number): { shapes: Shape[]; bvh: Bvh } => {
  const r = new Rng(seed);
  const b = new PrimitiveBuilder();
  const shapes: Shape[] = [];
  for (let i = 0; i < n; i++) {
    const c = new Vec3(r.range(-100, 100), r.range(0, 60), r.range(-100, 100));
    if (r.chance(0.25)) {
      const h = r.range(0.5, 6);
      shapes.push({ kind: 'sphere', c, h: new Vec3(h, h, h), yaw: 0 });
      b.sphere(c.x, c.y, c.z, h);
    } else {
      const h = new Vec3(r.range(0.1, 9), r.range(0.1, 20), r.range(0.1, 9));
      const yaw = r.chance(0.5) ? 0 : r.range(-3, 3);
      shapes.push({ kind: 'box', c, h, yaw });
      b.box(c.x, c.y, c.z, h.x, h.y, h.z, yaw);
    }
  }
  return { shapes, bvh: new Bvh(b.build()) };
};

/** Independent reference: linear scan with the OBB class and the quadratic formula. */
const brute = (shapes: readonly Shape[], ray: Ray, maxT: number): number => {
  let best = maxT;
  for (const s of shapes) {
    if (s.kind === 'box') {
      const t = new OBB().set(s.c, s.h, new Quat().setAxisAngle({ x: 0, y: 1, z: 0 }, s.yaw)).raycast(ray, best);
      if (t >= 0 && t < best) best = t;
    } else {
      const m = new Vec3().subVectors(ray.origin, s.c);
      const b = m.dot(ray.dir);
      const c = m.lengthSq() - s.h.x * s.h.x;
      if (c <= 0) best = 0;
      else if (b * b - c >= 0 && b < 0) best = Math.min(best, -b - Math.sqrt(b * b - c));
    }
  }
  return best;
};

describe('BVH', () => {
  it('5000 random rays agree with a linear scan, and normals face the ray', () => {
    const { shapes, bvh } = scene(1, 700);
    const r = new Rng(2);
    const hit = makeHit();
    let hits = 0;
    for (let i = 0; i < 5000; i++) {
      const ray = new Ray().set(new Vec3(r.range(-130, 130), r.range(-10, 90), r.range(-130, 130)), new Vec3(r.gauss(), r.gauss() * 0.5, r.gauss()));
      hit.t = 150;
      const found = bvh.raycast(ray.origin.x, ray.origin.y, ray.origin.z, ray.dir.x, ray.dir.y, ray.dir.z, hit);
      const ref = brute(shapes, ray, 150);
      expect(found).toBe(ref < 150);
      expect(hit.t).toBeCloseTo(ref, 7);
      if (found && hit.t > 0) {
        hits++;
        expect(hit.nx * ray.dir.x + hit.ny * ray.dir.y + hit.nz * ray.dir.z).toBeLessThanOrEqual(1e-9);
        expect(Math.hypot(hit.nx, hit.ny, hit.nz)).toBeCloseTo(1, 9);
      }
    }
    expect(hits).toBeGreaterThan(1500);
  });

  it('axis-parallel rays, including ones that graze faces, never return NaN', () => {
    const b = new PrimitiveBuilder();
    b.box(0, 5, 0, 5, 5, 5);
    const w = new CollisionWorld(b.build());
    const hit = makeHit();
    for (const [o, d] of [
      [[20, 5, 0], [-1, 0, 0]], [[20, 5, 5], [-1, 0, 0]], [[0, 50, 0], [0, -1, 0]], [[5, 50, 5], [0, -1, 0]], [[0, 5, 20], [0, 0, -1]], [[0, 10, 20], [0, 0, -1]],
    ] as const) {
      w.raycast(o[0], o[1], o[2], d[0], d[1], d[2], 100, hit);
      expect(Number.isNaN(hit.t)).toBe(false);
    }
    expect(w.distance(20, 5, 0, -1, 0, 0, 100)).toBeCloseTo(15, 12);
    expect(w.heightAbove(0, 50, 0)).toBeCloseTo(40, 12);
    expect(w.heightAbove(30, 50, 0)).toBeCloseTo(50, 12);
  });

  it('box queries return a superset of the true overlaps', () => {
    const { shapes, bvh } = scene(4, 500);
    const r = new Rng(8);
    const out = new Int32Array(512);
    for (let i = 0; i < 400; i++) {
      const q = AABB.fromCenter(new Vec3(r.range(-100, 100), r.range(0, 60), r.range(-100, 100)), r.range(0.1, 12), r.range(0.1, 12), r.range(0.1, 12));
      const n = bvh.overlap(q.min.x, q.min.y, q.min.z, q.max.x, q.max.y, q.max.z, out);
      const got = new Set(out.subarray(0, n));
      const box = new AABB();
      shapes.forEach((_, k) => {
        if (bvh.prims.bounds(k, box).overlaps(q)) expect(got.has(k)).toBe(true);
      });
    }
  });

  it('penetration depth: outside faces, edges, inside and rotated boxes', () => {
    const b = new PrimitiveBuilder();
    b.box(0, 0, 0, 1, 2, 3);
    b.box(10, 0, 0, 1, 1, 4, Math.PI / 4);
    b.sphere(20, 0, 0, 2);
    const bvh = new Bvh(b.build());
    const p = { depth: 0, nx: 0, ny: 0, nz: 0 };
    expect(bvh.penetration(0, 1.05, 0, 0, 0.1, p)).toBe(true);
    expect(p).toMatchObject({ nx: 1, ny: 0 });
    expect(p.depth).toBeCloseTo(0.05, 12);
    expect(bvh.penetration(0, 1.2, 0, 0, 0.1, p)).toBe(false);
    expect(bvh.penetration(0, 0, 1.9, 0, 0.1, p)).toBe(true);
    expect(p.ny).toBe(1);
    expect(p.depth).toBeCloseTo(0.2, 12);
    // The long axis of the turned box points along (sin 45°, cos 45°) in xz.
    const s = Math.SQRT1_2;
    expect(bvh.penetration(1, 10 + s * 3.9, 0, s * 3.9, 0.2, p)).toBe(true);
    expect(p.nx).toBeCloseTo(s, 9);
    expect(p.nz).toBeCloseTo(s, 9);
    expect(bvh.penetration(1, 10 - s * 3.9, 0, s * 3.9, 0.2, p)).toBe(false);
    expect(bvh.penetration(2, 20, 2.1, 0, 0.2, p)).toBe(true);
    expect(p.depth).toBeCloseTo(0.1, 12);
  });

  it('an empty world and coincident primitives do not break the builder', () => {
    expect(new CollisionWorld().distance(0, 5, 0, 1, 0, 0, 70)).toBe(70);
    const b = new PrimitiveBuilder();
    for (let i = 0; i < 300; i++) b.box(1, 1, 1, 0.5, 0.5, 0.5);
    const w = new CollisionWorld(b.build());
    expect(w.distance(-5, 1, 1, 1, 0, 0, 70)).toBeCloseTo(5.5, 12);
  });

  it('one ray through 3000 solids costs microseconds, not milliseconds', () => {
    const { bvh } = scene(6, 3000);
    const r = new Rng(1);
    const dirs = Array.from({ length: 1000 }, () => new Vec3(r.gauss(), r.gauss() * 0.3, r.gauss()).normalize());
    const hit = makeHit();
    const N = 100_000;
    const t0 = performance.now();
    for (let i = 0; i < N; i++) {
      const d = dirs[i % 1000]!;
      hit.t = 60;
      bvh.raycast((i % 97) - 48, 20, (i % 89) - 44, d.x, d.y, d.z, hit);
    }
    const perRay = ((performance.now() - t0) * 1000) / N;
    expect(perRay).toBeLessThan(6);
  });
});
