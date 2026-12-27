import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Quaternion, Vector3 } from 'three';
import type { ComponentSpec, PadSpec } from '../catalog/types.ts';
import { getComponent } from '../catalog/registry.ts';
import { clamp } from '../math/index.ts';
import type { DroneBuild, PadRef, Wire } from '../workbench/build.ts';
import { findPart } from '../workbench/build.ts';
import { NET_STYLE, wireClass } from '../workbench/netStyle.ts';
import { partPose } from '../workbench/pose.ts';
import type { Piece } from './kit.ts';

const SEG = 20;
const SIDES = 6;
const STRAND_VERTS = (SEG + 1) * SIDES;
const STRAND_INDEX = SEG * SIDES * 6;
/** Points along the centre line that are kept for picking. */
export const CENTRE_POINTS = SEG + 1;

export interface Gauge {
  readonly radius: number;
  readonly strands: 1 | 3;
}

/** One end of a cable: where it is soldered and in which direction it leaves the pad. */
export interface CableEnd {
  readonly pos: Vector3;
  readonly dir: Vector3;
}

export const cableEnd = (): CableEnd => ({ pos: new Vector3(), dir: new Vector3() });

/** Wires leave a board over its nearest edge and slightly upwards; plugs and masts have their own habits. */
export const padExit = (spec: ComponentSpec, pad: PadSpec, out: Vector3): Vector3 => {
  if (spec.kind === 'antenna') return out.set(0, -0.35, -1).normalize();
  const [x, , z] = pad.pos;
  const rx = Math.abs(x) / spec.size[0];
  const rz = Math.abs(z) / spec.size[2];
  const lift = spec.kind === 'battery' || spec.kind === 'gps' ? 0.08 : spec.kind === 'motor' ? -0.08 : 0.5;
  if (rx > rz) out.set(Math.sign(x), lift, 0);
  else out.set(0, lift, Math.sign(z) || 1);
  return out.normalize();
};

const HEAVY = new Set<ComponentSpec['kind']>(['esc', 'pdb']);

export const cableGauge = (build: DroneBuild, wire: Wire): Gauge => {
  const net = wireClass(build, wire);
  if (net === 'phase') return { radius: 0.0006, strands: 3 };
  if (net === 'vbat' || net === 'gnd') {
    const kinds = [wire.a, wire.b].map((r) => getComponent(findPart(build, r.part)!.componentId).kind);
    if (kinds.includes('battery')) return { radius: 0.0015, strands: 1 };
    if (kinds.every((k) => HEAVY.has(k))) return { radius: 0.001, strands: 1 };
    return { radius: 0.00052, strands: 1 };
  }
  return { radius: net === 'rf' ? 0.0006 : 0.00042, strands: 1 };
};

const hash = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 500 - 1;
};

const UP = new Vector3(0, 1, 0);
const p1 = new Vector3();
const p2 = new Vector3();
const side = new Vector3();
const c = new Vector3();
const t = new Vector3();
const n = new Vector3();
const b = new Vector3();

/** Tube mesh for any number of cables. Storage is reused, so moving the ends writes numbers and allocates nothing. */
export class CableTubes {
  readonly geometry = new BufferGeometry();
  private pos = new Float32Array(0);
  private nor = new Float32Array(0);
  private col = new Float32Array(0);
  private strands = 0;

  /** Makes room for this many strands and restarts writing at the first one. */
  reserve(strands: number): void {
    if (strands * STRAND_VERTS * 3 > this.pos.length) {
      const verts = Math.ceil(strands * 1.25 + 2) * STRAND_VERTS;
      this.pos = new Float32Array(verts * 3);
      this.nor = new Float32Array(verts * 3);
      this.col = new Float32Array(verts * 3);
      const index = new Uint32Array((verts / STRAND_VERTS) * STRAND_INDEX);
      let k = 0;
      for (let s = 0; s < verts / STRAND_VERTS; s++) {
        for (let i = 0; i < SEG; i++) {
          for (let j = 0; j < SIDES; j++) {
            const a = s * STRAND_VERTS + i * SIDES + j;
            const e = s * STRAND_VERTS + i * SIDES + ((j + 1) % SIDES);
            index[k++] = a;
            index[k++] = e;
            index[k++] = a + SIDES;
            index[k++] = e;
            index[k++] = e + SIDES;
            index[k++] = a + SIDES;
          }
        }
      }
      // A geometry that outgrew its buffers gives the old ones back to the GPU first.
      this.geometry.dispose();
      const attribute = (data: Float32Array): BufferAttribute => new BufferAttribute(data, 3).setUsage(DynamicDrawUsage);
      this.geometry.setAttribute('position', attribute(this.pos));
      this.geometry.setAttribute('normal', attribute(this.nor));
      this.geometry.setAttribute('color', attribute(this.col));
      this.geometry.setIndex(new BufferAttribute(index, 1));
    }
    this.strands = strands;
    this.geometry.setDrawRange(0, strands * STRAND_INDEX);
  }

  paint(first: number, gauge: Gauge, color: Color): void {
    const end = (first + gauge.strands) * STRAND_VERTS;
    for (let i = first * STRAND_VERTS; i < end; i++) {
      // The three phase leads are told apart by brightness.
      const k = gauge.strands === 1 ? 1 : 0.62 + 0.3 * (Math.floor(i / STRAND_VERTS) - first);
      this.col[i * 3] = color.r * k;
      this.col[i * 3 + 1] = color.g * k;
      this.col[i * 3 + 2] = color.b * k;
    }
  }

  /** Sweeps one cable along a cubic Bezier curve between two ends. `centre` receives the middle line. */
  write(first: number, a: CableEnd, e: CableEnd, gauge: Gauge, jitter: number, centre?: Float32Array): void {
    const dist = a.pos.distanceTo(e.pos);
    const h = clamp(dist * 0.4, 0.004, 0.045);
    const sag = Math.min(dist * 0.08, 0.01);
    side.subVectors(e.pos, a.pos).cross(UP);
    if (side.lengthSq() < 1e-10) side.set(1, 0, 0);
    side.normalize().multiplyScalar(jitter * Math.min(dist * 0.1, 0.0035));
    p1.copy(a.pos).addScaledVector(a.dir, h).add(side);
    p2.copy(e.pos).addScaledVector(e.dir, h).add(side);
    p1.y -= sag;
    p2.y -= sag;
    const { pos, nor } = this;
    const r = gauge.radius;
    for (let i = 0; i <= SEG; i++) {
      const u = i / SEG;
      const w = 1 - u;
      c.copy(a.pos).multiplyScalar(w * w * w).addScaledVector(p1, 3 * w * w * u).addScaledVector(p2, 3 * w * u * u).addScaledVector(e.pos, u * u * u);
      t.copy(a.pos).multiplyScalar(-3 * w * w).addScaledVector(p1, 3 * w * w - 6 * w * u).addScaledVector(p2, 6 * w * u - 3 * u * u).addScaledVector(e.pos, 3 * u * u);
      if (t.lengthSq() < 1e-14) t.subVectors(e.pos, a.pos);
      if (t.lengthSq() < 1e-14) t.set(0, 0, 1);
      t.normalize();
      if (i === 0) n.crossVectors(t, UP);
      // Parallel transport keeps the tube from twisting.
      n.addScaledVector(t, -n.dot(t));
      if (n.lengthSq() < 1e-8) n.set(1, 0, 0).addScaledVector(t, -t.x);
      n.normalize();
      b.crossVectors(t, n);
      if (centre) c.toArray(centre, i * 3);
      for (let s = 0; s < gauge.strands; s++) {
        const off = gauge.strands === 1 ? 0 : (s - 1) * r * 2.15;
        const cx = c.x + n.x * off;
        const cy = c.y + n.y * off;
        const cz = c.z + n.z * off;
        let k = ((first + s) * STRAND_VERTS + i * SIDES) * 3;
        for (let j = 0; j < SIDES; j++) {
          const ang = (j / SIDES) * Math.PI * 2;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const nx = n.x * ca + b.x * sa;
          const ny = n.y * ca + b.y * sa;
          const nz = n.z * ca + b.z * sa;
          pos[k] = cx + nx * r;
          pos[k + 1] = cy + ny * r;
          pos[k + 2] = cz + nz * r;
          nor[k++] = nx;
          nor[k++] = ny;
          nor[k++] = nz;
        }
      }
    }
  }

  commit(colors = false): void {
    if (this.strands === 0) return;
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.getAttribute('normal').needsUpdate = true;
    if (colors) this.geometry.getAttribute('color').needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

/** Finds a pad in the space the harness is drawn in. Returns false when the part is not there. */
export type PadLocator = (ref: PadRef, out: CableEnd) => boolean;

interface Run {
  readonly wire: Wire;
  readonly gauge: Gauge;
  readonly first: number;
  readonly jitter: number;
  readonly a: CableEnd;
  readonly b: CableEnd;
  readonly centre: Float32Array;
}

/** A wire that carries a fault current glows. */
const FAULT = new Color().setRGB(3.4, 0.22, 0.12);

/** All wires of a drone as one mesh. */
export class CableHarness {
  readonly tubes = new CableTubes();
  readonly runs: Run[] = [];

  /** `faults` holds the ids of wires to be shown as damaged. */
  setWires(build: DroneBuild, faults: ReadonlySet<string> = new Set()): void {
    this.runs.length = 0;
    let first = 0;
    for (const wire of build.wires) {
      const gauge = cableGauge(build, wire);
      this.runs.push({ wire, gauge, first, jitter: hash(wire.id), a: cableEnd(), b: cableEnd(), centre: new Float32Array(CENTRE_POINTS * 3) });
      first += gauge.strands;
    }
    this.tubes.reserve(first);
    const color = new Color();
    for (const r of this.runs) this.tubes.paint(r.first, r.gauge, faults.has(r.wire.id) ? FAULT : color.set(NET_STYLE[wireClass(build, r.wire)].color));
    this.tubes.commit(true);
  }

  /** Moves every cable to where its pads are now. */
  update(locate: PadLocator): void {
    for (const r of this.runs) if (locate(r.wire.a, r.a) && locate(r.wire.b, r.b)) this.tubes.write(r.first, r.a, r.b, r.gauge, r.jitter, r.centre);
    this.tubes.commit();
  }

  dispose(): void {
    this.runs.length = 0;
    this.tubes.dispose();
  }
}

/** Pads of an assembled drone in the body frame. */
export const bodyLocator = (build: DroneBuild): PadLocator => {
  const q = new Quaternion();
  const poses = new Map(build.parts.map((p) => [p.socketId, { spec: getComponent(p.componentId), pose: partPose(build, p) }]));
  return (ref, out) => {
    const part = poses.get(ref.part);
    const pad = part?.spec.pads.find((p) => p.id === ref.pad);
    if (!part || !pad) return false;
    const { pos, quat } = part.pose;
    q.set(quat.x, quat.y, quat.z, quat.w);
    out.pos.set(...pad.pos).applyQuaternion(q);
    out.pos.x += pos.x;
    out.pos.y += pos.y;
    out.pos.z += pos.z;
    padExit(part.spec, pad, out.dir).applyQuaternion(q);
    return true;
  };
};

/** Wires as a fixed piece of the airframe, for scenes in which nothing slides any more. */
export const bakeCables = (build: DroneBuild, wires: readonly Wire[] = build.wires): Piece[] => {
  if (wires.length === 0) return [];
  const harness = new CableHarness();
  harness.setWires({ ...build, wires: [...wires] });
  harness.update(bodyLocator(build));
  const strands = harness.runs.reduce((s, r) => s + r.gauge.strands, 0);
  const verts = strands * STRAND_VERTS;
  const geo = new BufferGeometry();
  for (const name of ['position', 'normal', 'color'] as const) {
    geo.setAttribute(name, new BufferAttribute((harness.tubes.geometry.getAttribute(name).array as Float32Array).slice(0, verts * 3), 3));
  }
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(verts * 2), 2));
  geo.setIndex(new BufferAttribute((harness.tubes.geometry.getIndex()!.array as Uint32Array).slice(0, strands * STRAND_INDEX), 1));
  geo.computeBoundingSphere();
  harness.dispose();
  return [{ mat: 'plastic', geo }];
};
