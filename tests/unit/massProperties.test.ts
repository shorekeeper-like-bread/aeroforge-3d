import { describe, expect, it } from 'vitest';
import { Mat3, Quat, Rng, Vec3 } from '../../src/engine/math/index.ts';
import type { MassElement } from '../../src/engine/physics/massProperties.ts';
import { combineMass, computeMassProperties } from '../../src/engine/physics/massProperties.ts';
import type { Solid, Triple } from '../../src/engine/catalog/types.ts';
import { CATALOG, getComponent } from '../../src/engine/catalog/registry.ts';
import { PRESETS, getPreset } from '../../src/engine/workbench/presets.ts';
import { findPart, removePart, updateConfig } from '../../src/engine/workbench/build.ts';

const box = (size: Triple): Solid => ({ shape: 'box', size, at: [0, 0, 0], massFrac: 1 });
const el = (solid: Solid, mass: number, pos: Triple = [0, 0, 0], quat = new Quat()): MassElement => ({ solid, mass, pos: new Vec3(...pos), quat });

describe('inertia tensor against closed forms', () => {
  it('solid box about its centre', () => {
    const { inertia } = combineMass([el(box([0.2, 0.3, 0.5]), 2)]);
    expect(inertia.get(0, 0)).toBeCloseTo((2 / 12) * (0.09 + 0.25), 12);
    expect(inertia.get(1, 1)).toBeCloseTo((2 / 12) * (0.04 + 0.25), 12);
    expect(inertia.get(2, 2)).toBeCloseTo((2 / 12) * (0.04 + 0.09), 12);
    expect(inertia.get(0, 1)).toBe(0);
  });

  it('cylinder and sphere', () => {
    const cyl = combineMass([el({ shape: 'cylinder', radius: 0.1, height: 0.4, at: [0, 0, 0], massFrac: 1 }, 3)]).inertia;
    expect(cyl.get(1, 1)).toBeCloseTo(0.5 * 3 * 0.01, 12);
    expect(cyl.get(0, 0)).toBeCloseTo((3 / 12) * (3 * 0.01 + 0.16), 12);
    const sph = combineMass([el({ shape: 'sphere', radius: 0.25, at: [0, 0, 0], massFrac: 1 }, 5)]).inertia;
    expect(sph.get(2, 2)).toBeCloseTo(0.4 * 5 * 0.0625, 12);
  });

  it('parallel axis theorem: a dumbbell of two spheres', () => {
    const s: Solid = { shape: 'sphere', radius: 0.05, at: [0, 0, 0], massFrac: 1 };
    const { com, inertia, mass } = combineMass([el(s, 1, [-0.3, 0, 0]), el(s, 3, [0.5, 0, 0])]);
    expect(mass).toBe(4);
    expect(com.x).toBeCloseTo(0.3, 12);
    const own = 0.4 * 4 * 0.0025;
    const reduced = (1 * 3) / 4;
    expect(inertia.get(0, 0)).toBeCloseTo(own, 12);
    expect(inertia.get(1, 1)).toBeCloseTo(own + reduced * 0.64, 12);
    expect(inertia.get(2, 2)).toBeCloseTo(own + reduced * 0.64, 12);
  });

  it('a box sawn into eight offset pieces has the tensor of the whole box', () => {
    const [a, b, c] = [0.24, 0.1, 0.4];
    const pieces: MassElement[] = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      pieces.push(el(box([a / 2, b / 2, c / 2]), 1.6 / 8, [(sx * a) / 4 + 1, (sy * b) / 4 - 2, (sz * c) / 4 + 3]));
    }
    const split = combineMass(pieces);
    const whole = combineMass([el(box([a, b, c]), 1.6, [1, -2, 3])]);
    for (let i = 0; i < 9; i++) expect(split.inertia.m[i]!).toBeCloseTo(whole.inertia.m[i]!, 12);
    expect(split.com.distanceTo(whole.com)).toBeLessThan(1e-12);
  });

  it('products of inertia carry the right sign: masses on the +x +y diagonal give a negative Ixy', () => {
    const s: Solid = { shape: 'sphere', radius: 1e-6, at: [0, 0, 0], massFrac: 1 };
    const { inertia } = combineMass([el(s, 1, [1, 1, 0]), el(s, 1, [-1, -1, 0])]);
    expect(inertia.get(0, 1)).toBeCloseTo(-2, 9);
    expect(inertia.get(1, 0)).toBeCloseTo(-2, 9);
    expect(inertia.get(0, 0)).toBeCloseTo(2, 9);
    expect(inertia.get(2, 2)).toBeCloseTo(4, 9);
  });

  it('rotating every element rotates the tensor: I_rotated = R I Rᵀ', () => {
    const rng = new Rng(11);
    const parts = Array.from({ length: 6 }, () =>
      el(box([rng.range(0.01, 0.2), rng.range(0.01, 0.2), rng.range(0.01, 0.2)]), rng.range(0.05, 1), [rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)]));
    const q = new Quat(0.3, -0.5, 0.2, 0.7).normalize();
    const turned = parts.map((e) => ({ ...e, pos: q.rotate(e.pos, new Vec3()), quat: new Quat().multiplyQuats(q, e.quat) }));
    const R = new Mat3().setFromQuat(q);
    const expected = new Mat3().multiplyMatrices(new Mat3().multiplyMatrices(R, combineMass(parts).inertia), R.clone().transpose());
    const got = combineMass(turned).inertia;
    for (let i = 0; i < 9; i++) expect(got.m[i]!).toBeCloseTo(expected.m[i]!, 12);
  });

  it('rejects corrupt input instead of producing NaN', () => {
    expect(() => combineMass([])).toThrow();
    expect(() => combineMass([el(box([1, 1, 1]), Number.NaN)])).toThrow();
    expect(() => combineMass([el(box([1, 1, 1]), 1, [Infinity, 0, 0])])).toThrow();
  });
});

describe('assembled drones', () => {
  it.each(PRESETS.map((p) => [p.name, p] as const))('%s: mass is the sum of its parts and the tensor is physical', (_, p) => {
    const m = computeMassProperties(p.build);
    const grams = getComponent(p.build.frameId).massG + p.build.parts.reduce((s, x) => s + getComponent(x.componentId).massG, 0);
    expect(m.mass * 1000).toBeCloseTo(grams, 9);
    const { values } = m.inertia.eigenSymmetric();
    expect(values[0]).toBeGreaterThan(0);
    expect(values[0] + values[1]).toBeGreaterThanOrEqual(values[2]);
    for (const [i, j] of [[0, 1], [0, 2], [1, 2]] as const) expect(m.inertia.get(i, j)).toBeCloseTo(m.inertia.get(j, i), 15);
  });

  it('every catalog part distributes exactly its own mass', () => {
    for (const c of CATALOG) expect(c.solids.reduce((s, x) => s + x.massFrac, 0), c.id).toBeCloseTo(1, 9);
  });

  it('sliding the battery shifts the centre of mass linearly by m_b Δ / M', () => {
    const base = updateConfig(getPreset('freestyle-5').build, 'battery', { slideM: 0 });
    const m0 = computeMassProperties(base);
    const ratio = getComponent(findPart(base, 'battery')!.componentId).massG / 1000 / m0.mass;
    for (const slide of [-0.05, -0.03, -0.01, 0.02, 0.05]) {
      const m = computeMassProperties(updateConfig(base, 'battery', { slideM: slide }));
      expect(m.com.z - m0.com.z).toBeCloseTo(ratio * slide, 12);
      expect(m.com.x).toBeCloseTo(m0.com.x, 12);
      expect(m.com.y).toBeCloseTo(m0.com.y, 12);
      expect(m.mass).toBeCloseTo(m0.mass, 12);
    }
  });

  it('slide is limited to the ±5 cm rail', () => {
    const b = updateConfig(getPreset('freestyle-5').build, 'battery', { slideM: 3 });
    expect(findPart(b, 'battery')!.config.slideM).toBe(0.05);
  });

  it('releasing the payload removes 400 g and moves the centre of mass up', () => {
    const b = getPreset('lidar-delivery-7').build;
    const before = computeMassProperties(b);
    const after = computeMassProperties(b, { detached: new Set(), payloadReleased: true });
    expect((before.mass - after.mass) * 1000).toBeCloseTo(400, 9);
    expect(after.com.y).toBeGreaterThan(before.com.y + 0.01);
  });

  it('removing one motor pulls the centre of mass away from that corner', () => {
    const b = getPreset('freestyle-5').build;
    const m = computeMassProperties(removePart(b, 'motor:1'));
    const m0 = computeMassProperties(b);
    expect(m.com.x).toBeLessThan(m0.com.x);
    expect(m.com.z).toBeLessThan(m0.com.z);
  });
});
