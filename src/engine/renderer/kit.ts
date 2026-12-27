import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, Euler, ExtrudeGeometry, LatheGeometry, Matrix3, Matrix4,
  Path, Quaternion, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Triple } from '../catalog/types.ts';
import type { DecalId } from './decalLayout.ts';
import { decalRegion } from './decalLayout.ts';

/** The whole drone is drawn with these materials; everything of one material merges into one draw call. */
export type Mat = 'carbon' | 'plastic' | 'metal' | 'decal' | 'glass' | 'glow' | 'led' | 'prop';

export interface Piece {
  readonly mat: Mat;
  readonly geo: BufferGeometry;
}

export type Rot = readonly [number, number, number];

interface Sink {
  pos: number[];
  nor: number[];
  uv: number[];
  col: number[];
  idx: number[];
}

/** Texture tile sizes in metres: one repeat of the carbon twill and of the brushed metal. */
export const CARBON_TILE = 0.008;
const METAL_TILE = 0.03;

const v = new Vector3();
const n = new Vector3();
const c = new Color();
const nm = new Matrix3();

/** Outlines are drawn in the x-z plane; extrusion goes up along y. */
const flat = (x: number, z: number): Vector2 => new Vector2(x, -z);

export const rect = (w: number, d: number, r: number, cx = 0, cz = 0): Shape => {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const y0 = -cz - d / 2;
  const y1 = -cz + d / 2;
  const s = new Shape();
  s.moveTo(x0 + r, y0);
  s.lineTo(x1 - r, y0);
  s.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x1, y1 - r);
  s.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false);
  s.lineTo(x0 + r, y1);
  s.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x0, y0 + r);
  s.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
};

export const circle = (r: number, cx: number, cz: number): Shape => {
  const s = new Shape();
  s.absarc(cx, -cz, r, 0, Math.PI * 2, false);
  return s;
};

/** Polygon through (x, z) corners with rounded corners. */
export const polygon = (pts: readonly (readonly [number, number])[], r: number): Shape => {
  const s = new Shape();
  const count = pts.length;
  for (let i = 0; i < count; i++) {
    const p = flat(...pts[i]!);
    const a = flat(...pts[(i + count - 1) % count]!).sub(p);
    const b = flat(...pts[(i + 1) % count]!).sub(p);
    const cut = Math.min(r, a.length() * 0.45, b.length() * 0.45);
    const from = p.clone().addScaledVector(a.normalize(), cut);
    const to = p.clone().addScaledVector(b.normalize(), cut);
    if (i === 0) s.moveTo(from.x, from.y);
    else s.lineTo(from.x, from.y);
    s.quadraticCurveTo(p.x, p.y, to.x, to.y);
  }
  s.closePath();
  return s;
};

/** Collects primitives, bakes their transforms and colours, and merges them per material. */
export class Kit {
  private readonly sinks = new Map<Mat, Sink>();
  private frame = new Matrix4();

  /** Moves everything that is added inside `fn`. */
  group(at: Triple, rot: Rot, fn: () => void, scale: Triple = [1, 1, 1]): this {
    const outer = this.frame;
    this.frame = outer.clone().multiply(
      new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(...scale)),
    );
    fn();
    this.frame = outer;
    return this;
  }

  add(mat: Mat, geo: BufferGeometry, color: number, at: Triple = [0, 0, 0], rot: Rot = [0, 0, 0], decal?: { id: DecalId; planar?: readonly [number, number] }): this {
    let sink = this.sinks.get(mat);
    if (!sink) this.sinks.set(mat, (sink = { pos: [], nor: [], uv: [], col: [], idx: [] }));
    const local = new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(1, 1, 1));
    const m = this.frame.clone().multiply(local);
    nm.getNormalMatrix(m);
    c.set(color);
    const P = geo.getAttribute('position');
    const N = geo.getAttribute('normal');
    const U = geo.getAttribute('uv');
    const region = decal ? decalRegion(decal.id) : null;
    const base = sink.pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      let s = 0;
      let t = 0;
      if (region) {
        // Boards map their outline onto the picture; labels use the quad's own coordinates.
        const [a, b] = decal!.planar ? [v.x / decal!.planar[0] + 0.5, v.y / decal!.planar[1] + 0.5] : [U.getX(i), U.getY(i)];
        s = region.u0 + (region.u1 - region.u0) * a;
        t = region.v0 + (region.v1 - region.v0) * b;
      }
      v.applyMatrix4(m);
      n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      if (mat === 'carbon' || mat === 'metal') {
        const k = 1 / (mat === 'carbon' ? CARBON_TILE : METAL_TILE);
        const ax = Math.abs(n.x);
        const ay = Math.abs(n.y);
        const az = Math.abs(n.z);
        s = (ay >= ax && ay >= az ? v.x : ax > az ? v.z : v.x) * k;
        t = (ay >= ax && ay >= az ? v.z : v.y) * k;
      }
      sink.pos.push(v.x, v.y, v.z);
      sink.nor.push(n.x, n.y, n.z);
      sink.uv.push(s, t);
      sink.col.push(c.r, c.g, c.b);
    }
    const flip = m.determinant() < 0;
    const I = geo.getIndex();
    const total = I ? I.count : P.count;
    for (let i = 0; i < total; i += 3) {
      const a = I ? I.getX(i) : i;
      const b = I ? I.getX(i + 1) : i + 1;
      const d = I ? I.getX(i + 2) : i + 2;
      if (flip) sink.idx.push(base + a, base + d, base + b);
      else sink.idx.push(base + a, base + b, base + d);
    }
    return this;
  }

  box(mat: Mat, size: Triple, at: Triple, color: number, rot?: Rot): this {
    return this.add(mat, new BoxGeometry(...size), color, at, rot);
  }

  /** Box with rounded edges, centred on `at`. One segment is a smooth-shaded chamfer; big parts deserve more. */
  soft(mat: Mat, size: Triple, r: number, at: Triple, color: number, rot?: Rot, seg = 1): this {
    return this.add(mat, new RoundedBoxGeometry(...size, seg, r), color, at, rot);
  }

  /** Cylinder or cone along y, centred on `at`. */
  cyl(mat: Mat, top: number, bottom: number, h: number, at: Triple, color: number, seg = 20, rot?: Rot): this {
    return this.add(mat, new CylinderGeometry(top, bottom, h, seg), color, at, rot);
  }

  ball(mat: Mat, r: number, at: Triple, color: number, seg = 16): this {
    return this.add(mat, new SphereGeometry(r, seg, Math.max(6, seg >> 1)), color, at);
  }

  ring(mat: Mat, R: number, r: number, at: Triple, color: number, rot: Rot = [Math.PI / 2, 0, 0], seg = 28): this {
    return this.add(mat, new TorusGeometry(R, r, 8, seg), color, at, rot);
  }

  /** Solid of revolution about y through [radius, height] points. */
  lathe(mat: Mat, profile: readonly (readonly [number, number])[], at: Triple, color: number, seg = 32, rot?: Rot): this {
    return this.add(mat, new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), seg), color, at, rot);
  }

  /** Extrudes an x-z outline upwards; `at[1]` is the underside. */
  plate(mat: Mat, outline: Shape, holes: readonly Path[], t: number, at: Triple, color: number, bevel = 0.0003): this {
    outline.holes.push(...holes);
    const geo = new ExtrudeGeometry(outline, {
      depth: t - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 8,
    });
    return this.group([at[0], at[1] + bevel, at[2]], [-Math.PI / 2, 0, 0], () => void this.add(mat, geo, color));
  }

  /** Circuit board: an extruded outline that wears its artwork on both faces. */
  board(id: DecalId, w: number, d: number, t: number, at: Triple, r = 0.002, holes: readonly Path[] = []): this {
    const outline = rect(w, d, r);
    outline.holes.push(...holes);
    const geo = new ExtrudeGeometry(outline, { depth: t, bevelEnabled: false, curveSegments: 6 });
    return this.group(at, [-Math.PI / 2, 0, 0], () => void this.add('decal', geo, 0xffffff, [0, 0, 0], [0, 0, 0], { id, planar: [w, d] }));
  }

  /** Flat picture. Unrotated it lies face up with its top edge towards the nose. */
  label(id: DecalId, w: number, h: number, at: Triple, rot: Rot = [-Math.PI / 2, 0, 0]): this {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0]), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return this.add('decal', g, 0xffffff, at, rot, { id });
  }

  /** Round sticker: the circle that fits into the picture. */
  sticker(id: DecalId, r: number, at: Triple, rot: Rot = [-Math.PI / 2, 0, 0]): this {
    return this.add('decal', new CircleGeometry(r, 40), 0xffffff, at, rot, { id });
  }

  /** Round lead through a list of points. */
  lead(mat: Mat, pts: readonly Triple[], r: number, color: number, seg = 14): this {
    const curve = new CatmullRomCurve3(pts.map((p) => new Vector3(...p)), false, 'centripetal');
    return this.add(mat, new TubeGeometry(curve, seg, r, 6), color);
  }

  /** Hex nut or socket screw head standing on `at`. */
  screw(at: Triple, r: number, h: number, color = 0x9aa3ab): this {
    this.cyl('metal', r * 0.86, r, h, [at[0], at[1] + h / 2, at[2]], color, 12);
    return this.cyl('plastic', r * 0.48, r * 0.48, 0.0002, [at[0], at[1] + h + 0.00005, at[2]], 0x0b0c0d, 6);
  }

  finish(): Piece[] {
    const out: Piece[] = [];
    for (const [mat, s] of this.sinks) {
      const geo = new BufferGeometry();
      geo.setAttribute('position', new BufferAttribute(new Float32Array(s.pos), 3));
      geo.setAttribute('normal', new BufferAttribute(new Float32Array(s.nor), 3));
      geo.setAttribute('uv', new BufferAttribute(new Float32Array(s.uv), 2));
      geo.setAttribute('color', new BufferAttribute(new Float32Array(s.col), 3));
      geo.setIndex(s.idx);
      geo.computeBoundingSphere();
      out.push({ mat, geo });
    }
    this.sinks.clear();
    return out;
  }
}

export interface Posed {
  readonly piece: Piece;
  readonly matrix: Matrix4;
  /** Name of something that may have to disappear later. */
  readonly tag?: string;
}

export interface Merged extends Piece {
  /** Where the triangles of every tag are in the index, as pairs of start and count. */
  readonly ranges: ReadonlyMap<string, readonly (readonly [number, number])[]>;
}

/** Joins posed pieces into one geometry per material. */
export const mergePieces = (items: readonly Posed[]): Merged[] => {
  const byMat = new Map<Mat, Posed[]>();
  for (const it of items) {
    const list = byMat.get(it.piece.mat);
    if (list) list.push(it);
    else byMat.set(it.piece.mat, [it]);
  }
  const out: Merged[] = [];
  for (const [mat, list] of byMat) {
    const ranges = new Map<string, [number, number][]>();
    let verts = 0;
    let tris = 0;
    for (const { piece } of list) {
      verts += piece.geo.getAttribute('position').count;
      tris += piece.geo.getIndex()!.count;
    }
    const pos = new Float32Array(verts * 3);
    const nor = new Float32Array(verts * 3);
    const uv = new Float32Array(verts * 2);
    const col = new Float32Array(verts * 3);
    const idx = new Uint32Array(tris);
    let at = 0;
    let k = 0;
    for (const { piece, matrix, tag } of list) {
      const P = piece.geo.getAttribute('position');
      const N = piece.geo.getAttribute('normal');
      if (tag !== undefined) {
        const range: [number, number] = [k, piece.geo.getIndex()!.count];
        const known = ranges.get(tag);
        if (known) known.push(range);
        else ranges.set(tag, [range]);
      }
      nm.getNormalMatrix(matrix);
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(matrix).toArray(pos, (at + i) * 3);
        n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nor, (at + i) * 3);
      }
      uv.set(piece.geo.getAttribute('uv').array, at * 2);
      col.set(piece.geo.getAttribute('color').array, at * 3);
      const I = piece.geo.getIndex()!;
      for (let i = 0; i < I.count; i++) idx[k++] = at + I.getX(i);
      at += P.count;
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('normal', new BufferAttribute(nor, 3));
    geo.setAttribute('uv', new BufferAttribute(uv, 2));
    geo.setAttribute('color', new BufferAttribute(col, 3));
    geo.setIndex(new BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    out.push({ mat, geo, ranges });
  }
  return out;
};
