import { Box3, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CATALOG, getFrame, getSpec } from '../../src/engine/catalog/registry.ts';
import type { ComponentSpec, Triple } from '../../src/engine/catalog/types.ts';
import { ATLAS_SIZE, REGIONS } from '../../src/engine/renderer/decalLayout.ts';
import { PAINTED } from '../../src/engine/renderer/decals.ts';
import type { PartMesh } from '../../src/engine/renderer/hardware/index.ts';
import { buildPartMesh, meshKey } from '../../src/engine/renderer/hardware/index.ts';
import type { Piece } from '../../src/engine/renderer/kit.ts';
import { Kit, mergePieces } from '../../src/engine/renderer/kit.ts';

const frame = getFrame('frame-5-truex');
const all = CATALOG.map((spec) => ({ spec, mesh: buildPartMesh(spec, { frame }) }));

const pieces = (m: PartMesh): { piece: Piece; at: Triple }[] => [
  ...m.body.map((piece) => ({ piece, at: [0, 0, 0] as Triple })),
  ...m.moving.flatMap((g) => g.pieces.map((piece) => ({ piece, at: g.pivot }))),
];

const box = (m: PartMesh): Box3 => {
  const b = new Box3();
  for (const { piece, at } of pieces(m)) {
    piece.geo.computeBoundingBox();
    b.union(piece.geo.boundingBox!.clone().translate(new Vector3(...at)));
  }
  return b;
};

const triangles = (m: PartMesh): number => pieces(m).reduce((n, { piece }) => n + piece.geo.getIndex()!.count / 3, 0);

/** Volume enclosed by a triangle soup; negative when the faces look inwards. */
const volume = (p: Piece): number => {
  const P = p.geo.getAttribute('position');
  const I = p.geo.getIndex()!;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  let v = 0;
  for (let i = 0; i < I.count; i += 3) {
    a.fromBufferAttribute(P, I.getX(i));
    b.fromBufferAttribute(P, I.getX(i + 1));
    c.fromBufferAttribute(P, I.getX(i + 2));
    v += a.dot(b.cross(c)) / 6;
  }
  return v;
};

/** Share of triangles whose winding disagrees with their shading normals. */
const inverted = (p: Piece): number => {
  const P = p.geo.getAttribute('position');
  const N = p.geo.getAttribute('normal');
  const I = p.geo.getIndex()!;
  const [a, b, c, n] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  let bad = 0;
  let count = 0;
  for (let i = 0; i < I.count; i += 3) {
    const [x, y, z] = [I.getX(i), I.getX(i + 1), I.getX(i + 2)];
    a.fromBufferAttribute(P, x);
    b.fromBufferAttribute(P, y).sub(a);
    c.fromBufferAttribute(P, z).sub(a);
    b.cross(c);
    if (b.length() < 1e-14) continue;
    n.fromBufferAttribute(N, x);
    n.add(new Vector3().fromBufferAttribute(N, y)).add(new Vector3().fromBufferAttribute(N, z));
    count++;
    if (b.dot(n) < 0) bad++;
  }
  return count ? bad / count : 0;
};

/** How far a mesh may leave the catalogue bounding box, in millimetres: [x, y, z]. */
const slack = (s: ComponentSpec): Triple => {
  switch (s.kind) {
    case 'battery': return [8, 3.5, 22];
    case 'frame': return [12, 34, 60];
    case 'rx': return s.link === 'CRSF' ? [28, 9, 30] : [1, 1, 1];
    case 'sonar': return [80, 2, 140];
    case 'motor': return [2, 14, 5];
    case 'prop': return [1.5, 6, 1.5];
    case 'fc': return [1, 4, 1];
    case 'esc': return [2, 2, 2];
    case 'gps': case 'lidar': return [3, 1.5, 5];
    case 'camera': return [1.5, 1, 6];
    default: return [2.5, 2, 4.5];
  }
};

describe('procedural hardware meshes', () => {
  it('covers all ten categories with at least 35 different parts', () => {
    expect(all.length).toBeGreaterThanOrEqual(35);
    expect(new Set(all.map((x) => x.spec.group)).size).toBe(10);
  });

  it.each(all.map((x) => [x.spec.id, x] as const))('%s is a clean, closed-looking mesh inside its budget', (_, { spec, mesh }) => {
    const tris = triangles(mesh);
    expect(tris).toBeGreaterThan(60);
    expect(tris).toBeLessThan(spec.kind === 'frame' ? 32_000 : 14_000);
    for (const { piece } of pieces(mesh)) {
      const P = piece.geo.getAttribute('position');
      for (const name of ['position', 'normal', 'uv', 'color']) expect(Array.from(piece.geo.getAttribute(name).array).every(Number.isFinite), `${name} of ${piece.mat}`).toBe(true);
      expect(Math.max(...Array.from(piece.geo.getIndex()!.array as Uint16Array).slice(0, 5000))).toBeLessThan(P.count);
      // The tiny blade tip caps are shaded like the blade around them. A mirrored or inside-out part disagrees a lot.
      expect(inverted(piece), `${piece.mat} of ${spec.id} is inside out`).toBeLessThan(piece.mat === 'prop' ? 0.06 : 0.02);
    }
    const solid = pieces(mesh).filter(({ piece }) => piece.mat === 'plastic' || piece.mat === 'metal' || piece.mat === 'carbon' || piece.mat === 'prop');
    expect(solid.reduce((v, { piece }) => v + volume(piece), 0)).toBeGreaterThan(0);
  });

  it.each(all.map((x) => [x.spec.id, x] as const))('%s fills its catalogue bounding box and does not outgrow it', (_, { spec, mesh }) => {
    const b = box(mesh);
    const [w, h, d] = spec.size;
    const s = slack(spec).map((mm) => mm / 1000) as unknown as Triple;
    const min = spec.kind === 'frame' ? -spec.size[1] / 2 : 0;
    expect(b.max.x).toBeLessThan(w / 2 + s[0]);
    expect(b.min.x).toBeGreaterThan(-w / 2 - s[0]);
    expect(b.max.z).toBeLessThan(d / 2 + s[2]);
    expect(b.min.z).toBeGreaterThan(-d / 2 - s[2]);
    expect(b.max.y).toBeLessThan(h + s[1]);
    expect(b.min.y).toBeGreaterThan(min - s[1]);
    expect(b.max.x - b.min.x).toBeGreaterThan(w * 0.72);
    expect(b.max.y - b.min.y).toBeGreaterThan(h * 0.7);
    expect(b.max.z - b.min.z).toBeGreaterThan(d * (spec.kind === 'prop' ? 0.1 : 0.72));
  });

  it('gives every component its own shape', () => {
    const prints = all.map(({ mesh }) => pieces(mesh).map(({ piece }) => `${piece.mat}:${piece.geo.getAttribute('position').count}:${volume(piece).toExponential(3)}`).join('|'));
    expect(new Set(prints).size).toBe(all.length);
  });

  it('models what makes each part recognisable', () => {
    const mats = (id: string): Set<string> => new Set(pieces(all.find((x) => x.spec.id === id)!.mesh).map((p) => p.piece.mat));
    for (const { spec } of all) {
      const m = mats(spec.id);
      if (spec.kind === 'frame') expect(m.has('carbon')).toBe(true);
      if (spec.kind === 'prop') expect(m.has('prop')).toBe(true);
      if (spec.kind === 'camera' || spec.kind === 'lidar' || spec.kind === 'flow') expect(m.has('glass')).toBe(true);
      if (spec.kind === 'fc' || spec.kind === 'esc' || spec.kind === 'pdb' || spec.kind === 'rx' || spec.kind === 'battery') expect(m.has('decal')).toBe(true);
      if (spec.kind === 'led') expect(m.has('led')).toBe(true);
    }
    expect(all.find((x) => x.spec.kind === 'motor')!.mesh.moving.map((g) => g.name)).toEqual(['bell']);
    expect(all.find((x) => x.spec.kind === 'prop')!.mesh.moving.map((g) => g.name)).toEqual(['blades']);
    expect(all.find((x) => x.spec.id === 'cam-gimbal')!.mesh.moving.map((g) => g.name)).toEqual(['yoke', 'head']);
    expect(all.find((x) => x.spec.id === 'cargo-magnet')!.mesh.moving.map((g) => g.name)).toEqual(['parcel']);
  });
});

describe('propeller handedness is visible', () => {
  const lean = (id: string, hand: 'CW' | 'CCW'): number => {
    // Covariance of height and -z on the blade that points along +x: positive when the edge that leads a CCW rotation is the raised one.
    const P = buildPartMesh(getSpec(id, 'prop'), { frame, hand }).moving[0]!.pieces[0]!.geo.getAttribute('position');
    const R = getSpec(id, 'prop').diameterM / 2;
    let n = 0;
    let [my, mz, c] = [0, 0, 0];
    const pick: [number, number][] = [];
    for (let i = 0; i < P.count; i++) if (P.getX(i) > R * 0.4) pick.push([P.getY(i), -P.getZ(i)]);
    for (const [y, z] of pick) {
      my += y;
      mz += z;
      n++;
    }
    for (const [y, z] of pick) c += (y - my / n) * (z - mz / n);
    return c;
  };

  it.each(CATALOG.filter((c) => c.kind === 'prop').map((c) => c.id))('%s: CW is the mirror image of CCW', (id) => {
    expect(lean(id, 'CCW')).toBeGreaterThan(0);
    expect(lean(id, 'CW')).toBeLessThan(0);
    expect(lean(id, 'CW')).toBeCloseTo(-lean(id, 'CCW'), 9);
    expect(meshKey(getSpec(id, 'prop'), { frame, hand: 'CW' })).not.toBe(meshKey(getSpec(id, 'prop'), { frame, hand: 'CCW' }));
  });

  it('sweeps exactly the catalogue diameter', () => {
    for (const { spec, mesh } of all) {
      if (spec.kind !== 'prop') continue;
      const P = mesh.moving[0]!.pieces[0]!.geo.getAttribute('position');
      let r = 0;
      for (let i = 0; i < P.count; i++) r = Math.max(r, Math.hypot(P.getX(i), P.getZ(i)));
      expect(r / (spec.diameterM / 2)).toBeCloseTo(1, 1);
    }
  });
});

describe('decal atlas', () => {
  it('paints every region exactly once, and every region stays inside the sheet without touching another', () => {
    expect([...PAINTED].toSorted()).toEqual([...REGIONS.keys()].toSorted());
    const list = [...REGIONS.values()];
    for (const a of list) {
      expect(a.x).toBeGreaterThan(0);
      expect(a.x + a.w).toBeLessThan(ATLAS_SIZE);
      expect(a.y + a.h).toBeLessThan(ATLAS_SIZE);
      for (const b of list) if (a !== b) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    }
  });
});

describe('Kit', () => {
  it('keeps mirrored groups facing outwards', () => {
    const k = new Kit().group([0.1, 0, 0], [0.3, 0.2, 0], () => void 0);
    k.group([0, 0, 0], [0, 0.4, 0], () => k.box('metal', [0.01, 0.02, 0.03], [0.05, 0, 0], 0xffffff), [1, 1, -1]);
    const [p] = k.finish();
    expect(volume(p!)).toBeCloseTo(0.01 * 0.02 * 0.03, 10);
    expect(inverted(p!)).toBe(0);
  });

  it('merges posed pieces per material without losing volume', () => {
    const a = new Kit().box('metal', [0.01, 0.01, 0.01], [0, 0, 0], 0xffffff).box('plastic', [0.02, 0.01, 0.01], [0, 0, 0], 0xffffff).finish();
    const items = [0, 1, 2].flatMap((i) => a.map((piece) => ({ piece, matrix: new Matrix4().makeRotationY(i).setPosition(i, 0, 0) })));
    const out = mergePieces(items);
    expect(out.map((p) => p.mat).toSorted()).toEqual(['metal', 'plastic']);
    expect(volume(out.find((p) => p.mat === 'metal')!)).toBeCloseTo(3e-6, 10);
    expect(volume(out.find((p) => p.mat === 'plastic')!)).toBeCloseTo(6e-6, 10);
  });
});
