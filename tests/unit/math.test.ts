import { describe, expect, it } from 'vitest';
import { AABB, Mat3, Mat4, OBB, Quat, Ray, Rng, Vec3, wrapPi } from '../../src/engine/math/index.ts';

const randomQuat = (r: Rng): Quat => new Quat(r.gauss(), r.gauss(), r.gauss(), r.gauss()).normalize();
const randomVec = (r: Rng, s = 1): Vec3 => new Vec3(r.range(-s, s), r.range(-s, s), r.range(-s, s));

describe('quaternions', () => {
  it('one million integration steps at a changing rate do not drift off the unit sphere', () => {
    const q = new Quat();
    const w = new Vec3();
    for (let i = 0; i < 1_000_000; i++) {
      w.set(35 * Math.sin(i * 0.01), 20 * Math.cos(i * 0.007), 12 * Math.sin(i * 0.003 + 1));
      q.integrateBodyRate(w, 0.002);
    }
    expect(Math.abs(q.norm() - 1)).toBeLessThan(1e-12);
  });

  it('a constant rate is integrated exactly, whatever the step size', () => {
    const w = new Vec3(3, -7, 2);
    const exact = new Quat().setAxisAngle(w.clone().normalize(), w.length() * 0.8);
    for (const n of [1, 10, 400]) {
      const q = new Quat();
      for (let i = 0; i < n; i++) q.integrateBodyRate(w, 0.8 / n);
      expect(Math.abs(q.x * exact.x + q.y * exact.y + q.z * exact.z + q.w * exact.w)).toBeCloseTo(1, 12);
    }
  });

  it('rotate agrees with the matrix form, and rotateInverse undoes it, in place too', () => {
    const r = new Rng(3);
    for (let i = 0; i < 200; i++) {
      const q = randomQuat(r);
      const v = randomVec(r, 5);
      const a = q.rotate(v, new Vec3());
      const b = new Mat3().setFromQuat(q).transform(v, new Vec3());
      expect(a.distanceTo(b)).toBeLessThan(1e-12);
      expect(q.rotateInverse(a, a).distanceTo(v)).toBeLessThan(1e-12);
    }
  });

  it('aerospace Euler angles: signs and round trip', () => {
    const e = { roll: 0, pitch: 0, yaw: 0 };
    // Nose up: the forward axis −z must gain height.
    const up = new Quat().setEulerFrd(0, 0.3, 0).rotate({ x: 0, y: 0, z: -1 }, new Vec3());
    expect(up.y).toBeCloseTo(Math.sin(0.3), 12);
    // Right wing down: the right axis +x must lose height.
    const wing = new Quat().setEulerFrd(0.3, 0, 0).rotate({ x: 1, y: 0, z: 0 }, new Vec3());
    expect(wing.y).toBeCloseTo(-Math.sin(0.3), 12);
    // Clockwise from above: north turns towards east.
    const nose = new Quat().setEulerFrd(0, 0, 0.3).rotate({ x: 0, y: 0, z: -1 }, new Vec3());
    expect(nose.x).toBeCloseTo(Math.sin(0.3), 12);
    const r = new Rng(5);
    for (let i = 0; i < 300; i++) {
      const roll = r.range(-3.1, 3.1);
      const pitch = r.range(-1.5, 1.5);
      const yaw = r.range(-3.1, 3.1);
      new Quat().setEulerFrd(roll, pitch, yaw).toEulerFrd(e);
      expect(e.roll).toBeCloseTo(roll, 9);
      expect(e.pitch).toBeCloseTo(pitch, 9);
      expect(e.yaw).toBeCloseTo(yaw, 9);
    }
  });

  it('slerp takes the short way round and hits both ends', () => {
    const a = new Quat().setAxisAngle({ x: 0, y: 1, z: 0 }, 0.2);
    const b = new Quat().setAxisAngle({ x: 0, y: 1, z: 0 }, 1.0);
    const neg = new Quat(-b.x, -b.y, -b.z, -b.w);
    const mid = a.clone().slerp(neg, 0.5);
    expect(2 * Math.atan2(Math.abs(mid.y), Math.abs(mid.w))).toBeCloseTo(0.6, 12);
    expect(Math.abs(a.clone().slerp(b, 1).w)).toBeCloseTo(b.w, 12);
  });
});

describe('matrices', () => {
  it('inverse, determinant and Jacobi eigenvectors on random symmetric positive matrices', () => {
    const r = new Rng(9);
    for (let i = 0; i < 100; i++) {
      const R = new Mat3().setFromQuat(randomQuat(r));
      const d = [r.range(0.001, 1), r.range(0.001, 1), r.range(0.001, 1)] as const;
      const S = new Mat3().multiplyMatrices(new Mat3().multiplyMatrices(R, Mat3.diagonal(...d)), R.clone().transpose());
      const I = new Mat3().multiplyMatrices(S, new Mat3().setInverse(S));
      for (let k = 0; k < 9; k++) expect(I.m[k]!).toBeCloseTo(k % 4 === 0 ? 1 : 0, 9);
      const e = S.eigenSymmetric();
      const sorted = [...d].sort((a, b) => a - b);
      e.values.forEach((v, k) => {
        expect(v).toBeCloseTo(sorted[k]!, 12);
        expect(S.transform(e.vectors[k]!, new Vec3()).distanceTo(e.vectors[k]!.clone().scale(v))).toBeLessThan(1e-10);
      });
    }
    expect(() => new Mat3().setInverse(new Mat3().zero())).toThrow();
  });

  it('rigid inverse of a 4×4 transform', () => {
    const r = new Rng(2);
    const m = new Mat4().compose(randomVec(r, 9), randomQuat(r), { x: 1, y: 1, z: 1 });
    const inv = new Mat4().setInverseRigid(m);
    const p = randomVec(r, 4);
    expect(inv.transformPoint(m.transformPoint(p, new Vec3()), new Vec3()).distanceTo(p)).toBeLessThan(1e-12);
  });
});

describe('shapes', () => {
  it('ray versus box: hits, misses, inside, parallel and on the slab plane', () => {
    const b = AABB.fromCenter({ x: 0, y: 0, z: -5 }, 1, 1, 1);
    const ray = new Ray();
    expect(b.raycast(ray.set({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }))).toBeCloseTo(4, 12);
    expect(b.raycast(ray.set({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }))).toBe(-1);
    expect(b.raycast(ray.set({ x: 0, y: 0, z: -5 }, { x: 0, y: 1, z: 0 }))).toBe(0);
    expect(b.raycast(ray.set({ x: 1.0001, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }))).toBe(-1);
    expect(Number.isNaN(b.raycast(ray.set({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: -1 })))).toBe(false);
    expect(b.raycast(ray.set({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }), 3.9)).toBe(-1);
  });

  it('oriented boxes: separating axes agree with dense point sampling', () => {
    const r = new Rng(21);
    let hits = 0;
    for (let i = 0; i < 150; i++) {
      const a = new OBB().set(randomVec(r, 0.6), new Vec3(r.range(0.1, 0.5), r.range(0.1, 0.5), r.range(0.1, 0.5)), randomQuat(r));
      const b = new OBB().set(randomVec(r, 0.6), new Vec3(r.range(0.1, 0.5), r.range(0.1, 0.5), r.range(0.1, 0.5)), randomQuat(r));
      const N = 14;
      let sampled = false;
      for (let x = 0; x <= N && !sampled; x++) for (let y = 0; y <= N && !sampled; y++) for (let z = 0; z <= N; z++) {
        const p = b.center.clone()
          .addScaled(b.axes[0], b.half.x * ((2 * x) / N - 1))
          .addScaled(b.axes[1], b.half.y * ((2 * y) / N - 1))
          .addScaled(b.axes[2], b.half.z * ((2 * z) / N - 1))
          .sub(a.center);
        if (Math.abs(p.dot(a.axes[0])) <= a.half.x && Math.abs(p.dot(a.axes[1])) <= a.half.y && Math.abs(p.dot(a.axes[2])) <= a.half.z) {
          sampled = true;
          break;
        }
      }
      if (sampled) {
        hits++;
        expect(a.overlaps(b)).toBe(true);
        expect(b.overlaps(a)).toBe(true);
      }
    }
    expect(hits).toBeGreaterThan(20);
    const far = new OBB().set({ x: 5, y: 0, z: 0 }, new Vec3(1, 1, 1), new Quat());
    expect(far.overlaps(new OBB().set({ x: 0, y: 0, z: 0 }, new Vec3(1, 1, 1), new Quat()))).toBe(false);
  });
});

describe('scalars and random numbers', () => {
  it('wrapPi maps to (−π, π]', () => {
    for (const a of [0, 3, -3, 7, -7, 1e4, Math.PI, -Math.PI, 5 * Math.PI]) {
      const w = wrapPi(a);
      expect(w).toBeGreaterThan(-Math.PI);
      expect(w).toBeLessThanOrEqual(Math.PI);
      expect(Math.cos(w)).toBeCloseTo(Math.cos(a), 9);
      expect(Math.sin(w)).toBeCloseTo(Math.sin(a), 9);
    }
  });

  it('the generator is reproducible, uniform and has unit variance normals', () => {
    const a = new Rng(1);
    const b = new Rng(1);
    const c = new Rng(2);
    expect(Array.from({ length: 8 }, () => a.next())).toEqual(Array.from({ length: 8 }, () => b.next()));
    expect(c.next()).not.toBe(new Rng(1).next());
    const r = new Rng(123);
    let sum = 0;
    let sq = 0;
    const N = 200_000;
    for (let i = 0; i < N; i++) {
      const g = r.gauss();
      sum += g;
      sq += g * g;
    }
    expect(Math.abs(sum / N)).toBeLessThan(0.01);
    expect(sq / N).toBeCloseTo(1, 1);
  });
});
