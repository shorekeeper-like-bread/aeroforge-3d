import type { BufferGeometry, Material, Object3D } from 'three';
import { InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { compileDrone } from '../../src/engine/physics/droneModel.ts';
import type { RigParts } from '../../src/engine/renderer/droneRig.ts';
import { DroneRig } from '../../src/engine/renderer/droneRig.ts';
import type { PartMesh } from '../../src/engine/renderer/hardware/index.ts';
import { buildPartMesh, meshKey } from '../../src/engine/renderer/hardware/index.ts';
import type { Mat } from '../../src/engine/renderer/kit.ts';
import { BLADE_LIMIT, coverage, discStrength } from '../../src/engine/renderer/rotorBlur.ts';
import { LOST_BATTERY, LOST_PAYLOAD, TEL, TEL_STRIDE } from '../../src/engine/sim/telemetry.ts';
import { PRESETS } from '../../src/engine/workbench/presets.ts';

/** The hardware library without its textures. */
const parts = new Map<string, PartMesh>();
const lit: number[][] = [];
const library: RigParts = {
  materials: Object.fromEntries((['carbon', 'plastic', 'metal', 'decal', 'glass', 'glow', 'led', 'prop'] as Mat[]).map((m) => [m, new MeshBasicMaterial() as Material])) as Record<Mat, Material>,
  part(spec, variant) {
    const key = meshKey(spec, variant);
    if (!parts.has(key)) parts.set(key, buildPartMesh(spec, variant));
    return parts.get(key)!;
  },
  setLed: (r, g, b) => void lit.push([r, g, b]),
} as RigParts;

const record = (change: (rec: Float32Array) => void = () => {}): Float32Array => {
  const rec = new Float32Array(TEL_STRIDE);
  rec[TEL.quat + 3] = 1;
  rec.fill(NaN, TEL.parcel, TEL.parcel + 7).fill(NaN, TEL.pack, TEL.pack + 7);
  change(rec);
  return rec;
};
const hurt = (lost: number, spin = 0): Float32Array => record((r) => { r[TEL.lost] = lost; r.fill(spin, TEL.rotor, TEL.rotor + 8); });
const arm = (i: number): number => (256 << i) | (1 << i);

const all = (o: Object3D): Mesh[] => {
  const out: Mesh[] = [];
  o.traverse((x) => x instanceof Mesh && out.push(x));
  return out;
};
const fixed = (rig: DroneRig): Mesh[] => rig.body.children.filter((x): x is Mesh => x instanceof Mesh && !(x instanceof InstancedMesh));
const swarms = (rig: DroneRig): InstancedMesh[] => rig.body.children.filter((x): x is InstancedMesh => x instanceof InstancedMesh);

/** Corners of every triangle of the fixed meshes that is still drawn, body axes. */
const drawn = function* (rig: DroneRig): Generator<Vector3> {
  for (const m of fixed(rig)) {
    const P = m.geometry.getAttribute('position');
    const I = m.geometry.getIndex()!;
    for (let k = 0; k < I.count; k += 3) {
      if (I.getX(k) === I.getX(k + 1) && I.getX(k) === I.getX(k + 2)) continue;
      for (let j = 0; j < 3; j++) yield new Vector3().fromBufferAttribute(P, I.getX(k + j));
    }
  }
};
const instancesShown = (rig: DroneRig): number => {
  const m = new Matrix4();
  let n = 0;
  for (const s of swarms(rig)) if (s.visible) for (let i = 0; i < s.count; i++) {
    s.getMatrixAt(i, m);
    if (m.determinant() !== 0) n++;
  }
  return n;
};

describe.each(PRESETS.map((p) => [p.id, p.build] as const))('the flying picture of %s', (_, build) => {
  const rig = new DroneRig(library, build);
  const whole = rig.model;

  it('loses with an arm everything the arm carries, and nothing else', () => {
    for (const site of whole.sites) {
      rig.update(hurt(arm(site.index)), 0.01, 0.01);
      const n = site.index + 1;
      const model = compileDrone(build, { detached: new Set([`motor:${n}`, `prop:${n}`, `esc:${n}`]), payloadReleased: false });
      // The picture turns about the same point as the physics.
      expect(rig.body.position.distanceTo(new Vector3(-model.com.x, -model.com.y, -model.com.z))).toBeLessThan(1e-9);
      // Nothing is left around the shaft of the lost motor, from the ground to the sky.
      let near = Infinity;
      for (const p of drawn(rig)) near = Math.min(near, Math.hypot(p.x - site.hub.x, p.z - site.hub.z));
      expect(near, `arm ${n}`).toBeGreaterThan(0.008);
      // The other motors are all there.
      for (const other of whole.sites) {
        if (other === site) continue;
        let close = Infinity;
        for (const p of drawn(rig)) close = Math.min(close, Math.hypot(p.x - other.hub.x, p.z - other.hub.z));
        expect(close).toBeLessThan(0.008);
      }
    }
  });

  it('is whole again when the replay goes back', () => {
    rig.update(hurt(0), 0.01, 0.01);
    const before = fixed(rig).map((m) => (m.geometry.getIndex()!.array as Uint32Array).slice());
    const shown = instancesShown(rig);
    let everything = LOST_BATTERY | LOST_PAYLOAD;
    for (const s of whole.sites) everything |= arm(s.index);
    rig.update(hurt(everything), 0.01, 0.01);
    expect(instancesShown(rig)).toBe(0);
    expect(fixed(rig).some((m, i) => (m.geometry.getIndex()!.array as Uint32Array).some((x, k) => x !== before[i]![k]))).toBe(true);
    rig.update(hurt(0), -0.01, 0.01);
    fixed(rig).forEach((m, i) => expect(m.geometry.getIndex()!.array).toEqual(before[i]));
    expect(instancesShown(rig)).toBe(shown);
    expect(rig.body.position.distanceTo(new Vector3(-whole.com.x, -whole.com.y, -whole.com.z))).toBeLessThan(1e-9);
  });

  it('shows blades at rest, discs at speed and stumps on a broken propeller', () => {
    const discs = swarms(rig).filter((m) => m.geometry.hasAttribute('iRotor'));
    const strengths = (): number[] => discs.flatMap((d) => [...(d.geometry.getAttribute('iRotor').array as Float32Array)].filter((_x, k) => k % 4 === 3));
    rig.update(hurt(0, 5), 1 / 60, 1 / 60);
    expect(discs.every((d) => !d.visible)).toBe(true);
    rig.update(hurt(0, 2500), 1 / 60, 1 / 60);
    expect(discs.every((d) => d.visible)).toBe(true);
    expect(strengths().every((x) => x === 1)).toBe(true);
    // All propellers broken: no disc is left, the motors still turn.
    let props = 0;
    for (const s of whole.sites) props |= 1 << s.index;
    rig.update(hurt(props, 2500), 1 / 60, 1 / 60);
    expect(discs.every((d) => !d.visible)).toBe(true);
    expect(instancesShown(rig)).toBeGreaterThanOrEqual(whole.sites.length * 2);
  });

  it('puts what fell off where the physics says, and takes it away again', () => {
    const seen = (): number => rig.root.children.filter((c) => c.visible).length;
    rig.update(hurt(0), 0, 0.01);
    const before = seen();
    const rec = hurt(LOST_BATTERY);
    rec.set([3, 4, 5, 0, 0, 0, 1], TEL.pack);
    rig.update(rec, 0.01, 0.01);
    expect(seen()).toBe(before + 1);
    expect(rig.root.children.at(-1)!.position.toArray()).toEqual([3, 4, 5]);
    rig.update(hurt(0), -0.01, 0.01);
    expect(seen()).toBe(before);
  });

  it('stays finite over long times at full speed, forwards and backwards', () => {
    for (let k = 0; k < 2000; k++) rig.update(hurt(0, 3000 + k), k % 3 ? 0.016 : -0.4, 0.016);
    const m = new Matrix4();
    for (const s of swarms(rig)) for (let i = 0; i < s.count; i++) {
      s.getMatrixAt(i, m);
      expect(m.elements.every(Number.isFinite)).toBe(true);
    }
    expect(lit.at(-1)).toEqual([0, 0, 0]);
  });

  it('frees what it made and leaves the shared parts alone', () => {
    const shared = new Set<BufferGeometry>([...parts.values()].flatMap((p) => [...p.body, ...p.moving.flatMap((g) => g.pieces)]).map((p) => p.geo));
    const mine = new Set(all(rig.root).map((m) => m.geometry).filter((g) => !shared.has(g)));
    const freed = new Set<BufferGeometry>();
    for (const g of [...mine, ...shared]) g.addEventListener('dispose', () => freed.add(g));
    rig.dispose();
    expect(mine.size).toBeGreaterThan(4);
    for (const g of mine) expect(freed.has(g)).toBe(true);
    for (const g of shared) expect(freed.has(g)).toBe(false);
  });
});

describe('the blur of a propeller', () => {
  it('covers exactly the time the blades are there', () => {
    // Mean over a full turn: blades times width over the circle, whatever the speed.
    for (const [lead, trail, blades, sweep] of [[0.1, 0.25, 3, 0.7], [0.05, 0.1, 2, 9.1], [0.2, 0.3, 3, 44]] as const) {
      let sum = 0;
      const N = 20000;
      for (let i = 0; i < N; i++) {
        const c = coverage((i / N) * Math.PI * 2, sweep, lead, trail, blades);
        expect(c).toBeGreaterThanOrEqual(-1e-9);
        expect(c).toBeLessThanOrEqual(1 + 1e-9);
        sum += c;
      }
      expect(sum / N).toBeCloseTo((blades * (lead + trail)) / (Math.PI * 2), 3);
    }
  });

  it('is at full strength before the solid blade goes', () => {
    expect(discStrength(BLADE_LIMIT)).toBe(1);
    expect(discStrength(0.05)).toBe(0);
  });
});
