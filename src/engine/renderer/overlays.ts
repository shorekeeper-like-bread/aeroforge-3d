import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Points,
  PointsMaterial, Quaternion, RingGeometry, SphereGeometry, Vector3,
} from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { PadNet, Rotation, Triple } from '../catalog/types.ts';
import { getComponent } from '../catalog/registry.ts';
import type { V3 } from '../math/index.ts';
import type { MassProperties } from '../physics/massProperties.ts';
import { AXIS_COLOR } from '../workbench/axes.ts';
import type { DroneBuild, PadRef } from '../workbench/build.ts';
import { NET_STYLE, belongTogether, netClass } from '../workbench/netStyle.ts';
import type { PadLocator } from './cables.ts';
import { cableEnd } from './cables.ts';
import type { Disposer } from './disposer.ts';

const UP = new Vector3(0, 1, 0);

/** Draws on top of everything, so that it can be seen inside the drone. */
const inside = (own: Disposer, color: string | number, opacity = 1): MeshBasicMaterial =>
  own.own(new MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false }));

export interface PrincipalAxis {
  readonly name: 'roll' | 'pitch' | 'yaw';
  readonly dir: Vector3;
  /** Principal moment, kg·m², and radius of gyration, m. */
  readonly moment: number;
  readonly gyration: number;
}

/** Names the principal axes after the body axes they lie closest to and points them the usual way. */
export const principalAxes = (mass: MassProperties): PrincipalAxis[] => {
  const { values, vectors } = mass.inertia.eigenSymmetric();
  const free = new Set([0, 1, 2]);
  return ([['yaw', 0, 1, 0], ['roll', 0, 0, -1], ['pitch', 1, 0, 0]] as const).map(([name, x, y, z]) => {
    let best = -1;
    let score = -1;
    for (const i of free) {
      const v = vectors[i]!;
      const s = Math.abs(v.x * x + v.y * y + v.z * z);
      if (s > score) [best, score] = [i, s];
    }
    free.delete(best);
    const v = vectors[best]!;
    const sign = v.x * x + v.y * y + v.z * z < 0 ? -1 : 1;
    return { name, dir: new Vector3(v.x, v.y, v.z).multiplyScalar(sign), moment: values[best]!, gyration: Math.sqrt(Math.max(0, values[best]!) / mass.mass) };
  });
};

/** Centre-of-mass marker and the principal inertia axes, drawn as long as the radii of gyration. */
export class BalanceOverlay {
  readonly group = new Group();
  readonly ball: Mesh;
  readonly axes = new Group();
  private readonly ring: Mesh;
  private readonly arms = new Map<string, { shaft: Mesh; head: Mesh; tail: Mesh }>();

  constructor(own: Disposer) {
    // The usual centre-of-gravity symbol: quadrants in alternating black and white, continued around the ball.
    const g = own.own(new SphereGeometry(1, 32, 16).toNonIndexed());
    const P = g.getAttribute('position');
    const col = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i += 3) {
      const m = [0, 1, 2].map((a) => (P.getComponent(i, a) + P.getComponent(i + 1, a) + P.getComponent(i + 2, a) >= 0 ? 1 : -1));
      col.fill(m[0]! * m[1]! * m[2]! > 0 ? 0.92 : 0.012, i * 3, i * 3 + 9);
    }
    g.setAttribute('color', new BufferAttribute(col, 3));
    const skin = inside(own, 0xffffff);
    skin.vertexColors = true;
    this.ball = new Mesh(g, skin);
    this.ball.renderOrder = 32;
    const rim = new Mesh(own.own(new SphereGeometry(1.16, 24, 12)), inside(own, 0xd6f04a, 0.85));
    rim.renderOrder = 31;
    this.ball.add(rim);
    this.ring = new Mesh(own.own(new RingGeometry(0.0072, 0.0082, 40).rotateX(-Math.PI / 2)), inside(own, 0xeaeeef, 0.9));
    (this.ring.material as MeshBasicMaterial).side = DoubleSide;
    this.ring.renderOrder = 30;
    const shaft = own.own(new CylinderGeometry(1, 1, 1, 10));
    const head = own.own(new ConeGeometry(1, 1, 14));
    const dot = own.own(new SphereGeometry(1, 12, 8));
    for (const name of ['roll', 'pitch', 'yaw'] as const) {
      const m = inside(own, AXIS_COLOR[name], 0.95);
      const arm = { shaft: new Mesh(shaft, m), head: new Mesh(head, m), tail: new Mesh(dot, m) };
      for (const o of Object.values(arm)) o.renderOrder = 30;
      this.arms.set(name, arm);
      this.axes.add(arm.shaft, arm.head, arm.tail);
    }
    this.group.add(this.ball, this.ring, this.axes);
  }

  set(mass: MassProperties, thrustCentre: V3, size: number): void {
    const { com } = mass;
    this.ball.position.set(com.x, com.y, com.z);
    this.ball.scale.setScalar(size * 0.022);
    this.ring.position.set(thrustCentre.x, com.y, thrustCentre.z);
    this.axes.position.copy(this.ball.position);
    const r = size * 0.0042;
    for (const a of principalAxes(mass)) {
      const arm = this.arms.get(a.name)!;
      const L = a.gyration;
      const q = new Quaternion().setFromUnitVectors(UP, a.dir);
      arm.shaft.quaternion.copy(q);
      arm.shaft.scale.set(r, 2 * L, r);
      arm.head.quaternion.copy(q);
      arm.head.position.copy(a.dir).multiplyScalar(L + r * 2.4);
      arm.head.scale.set(r * 2.9, r * 6.4, r * 2.9);
      arm.tail.position.copy(a.dir).multiplyScalar(-L);
      arm.tail.scale.setScalar(r * 1.9);
    }
  }
}

/** Flat arrow that runs counter-clockwise (seen from above) around a unit circle. */
const arcArrow = (): BufferGeometry => {
  const pos: number[] = [];
  const idx: number[] = [];
  const from = 0.35;
  const to = 5.1;
  const n = 40;
  const put = (r: number, a: number): void => void pos.push(Math.cos(a) * r, 0, -Math.sin(a) * r);
  for (let i = 0; i <= n; i++) {
    const a = from + ((to - from) * i) / n;
    put(0.94, a);
    put(1.06, a);
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const k = pos.length / 3;
  put(0.8, to);
  put(1.2, to);
  put(1, to + 0.42);
  idx.push(k, k + 1, k + 2);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  return g;
};

/** Direction of rotation of every motor; red where the propeller is made for the other direction. */
export class SpinOverlay {
  readonly group = new Group();
  private readonly geometry: BufferGeometry;
  private readonly good: MeshBasicMaterial;
  private readonly wrong: MeshBasicMaterial;

  constructor(own: Disposer) {
    this.geometry = own.own(arcArrow());
    const make = (color: number): MeshBasicMaterial => own.own(new MeshBasicMaterial({ color, side: DoubleSide, transparent: true, opacity: 0.92, depthWrite: false }));
    this.good = make(0xd3dadd);
    this.wrong = make(0xff5a4d);
  }

  set(list: readonly { at: V3; radius: number; spin: Rotation; ok: boolean }[]): void {
    while (this.group.children.length > list.length) this.group.children.at(-1)!.removeFromParent();
    list.forEach((s, i) => {
      let m = this.group.children[i] as Mesh | undefined;
      if (!m) this.group.add((m = new Mesh(this.geometry, this.good)));
      m.material = s.ok ? this.good : this.wrong;
      m.position.set(s.at.x, s.at.y, s.at.z);
      m.scale.set(s.radius, 1, s.spin === 'CCW' ? s.radius : -s.radius);
      m.renderOrder = 12;
    });
  }
}

/** Corner brackets of a box that stands on its mounting face. */
export const bracketSegments = ([w, h, d]: Triple, y0 = 0, pad = 0.0012): Float32Array => {
  const out: number[] = [];
  const hx = w / 2 + pad;
  const hz = d / 2 + pad;
  const lo = y0 - pad * 0.5;
  const hi = y0 + h + pad;
  const arm = (s: number): number => Math.min(s * 0.3, 0.009);
  const [ax, ay, az] = [arm(hx * 2), arm(hi - lo), arm(hz * 2)];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (const [y, dy] of [[lo, ay], [hi, -ay]] as const) {
        const p = [sx * hx, y, sz * hz] as const;
        out.push(...p, p[0] - sx * ax, y, p[2], ...p, p[0], y + dy, p[2], ...p, p[0], y, p[2] - sz * az);
      }
    }
  }
  return new Float32Array(out);
};

/** Fat-line drawing whose segments can be replaced. */
export class Outline {
  readonly object: LineSegments2;
  readonly material: LineMaterial;

  constructor(own: Disposer, color: string | number, width: number, through = true) {
    this.material = own.own(new LineMaterial({ color, linewidth: width, transparent: true, depthTest: !through, depthWrite: false }));
    this.object = new LineSegments2(new LineSegmentsGeometry(), this.material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 25;
    this.object.visible = false;
    own.defer(() => this.object.geometry.dispose());
  }

  set(segments: Float32Array): void {
    this.object.geometry.dispose();
    this.object.geometry = new LineSegmentsGeometry();
    this.object.geometry.setPositions(segments);
    this.object.visible = segments.length > 0;
  }
}

/** Millimetre rule beside a part that slides: a tick every 10 mm over the full travel. */
export const railSegments = (x: number, y: number, z0: number, travel: number, current: number): Float32Array => {
  const out: number[] = [x, y, z0 - travel, x, y, z0 + travel];
  for (let mm = -Math.round(travel * 1000); mm <= Math.round(travel * 1000); mm += 10) {
    const z = z0 + mm / 1000;
    out.push(x, y, z, x + (mm === 0 ? 0.009 : mm % 50 === 0 ? 0.007 : 0.004), y, z);
  }
  const z = z0 + current;
  out.push(x - 0.0015, y, z, x - 0.0065, y, z - 0.0032, x - 0.0015, y, z, x - 0.0065, y, z + 0.0032, x - 0.0065, y, z - 0.0032, x - 0.0065, y, z + 0.0032);
  return new Float32Array(out);
};

export interface PadInfo {
  readonly ref: PadRef;
  readonly net: PadNet;
  readonly at: Vector3;
}

const m4 = new Matrix4();
const tint = new Color();

/** Every solder pad as a small dome in the colour of its net. Hidden pads shine through faintly. */
export class PadCloud {
  readonly group = new Group();
  readonly pads: PadInfo[] = [];
  private readonly own: Disposer;
  private readonly geometry: SphereGeometry;
  private readonly front: MeshBasicMaterial;
  private readonly behind: MeshBasicMaterial;
  private meshes: InstancedMesh[] = [];
  private from: PadNet | null = null;
  private lit: ReadonlySet<string> = new Set();

  constructor(own: Disposer) {
    this.own = own;
    this.geometry = own.own(new SphereGeometry(0.00085, 10, 8));
    this.front = own.own(new MeshBasicMaterial({ color: 0xffffff }));
    this.behind = own.own(new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, depthTest: false, depthWrite: false }));
    own.defer(() => this.clear());
  }

  private clear(): void {
    for (const m of this.meshes) {
      m.removeFromParent();
      m.dispose();
    }
    this.meshes = [];
  }

  setBuild(build: DroneBuild): void {
    this.pads.length = 0;
    for (const p of build.parts) for (const pad of getComponent(p.componentId).pads) this.pads.push({ ref: { part: p.socketId, pad: pad.id }, net: pad.net, at: new Vector3() });
    if (!this.meshes[0] || this.meshes[0].instanceMatrix.count < this.pads.length) {
      this.clear();
      const room = Math.ceil(this.pads.length * 1.3) + 16;
      this.meshes = [this.behind, this.front].map((mat, i) => {
        const m = new InstancedMesh(this.geometry, mat, room);
        m.frustumCulled = false;
        m.renderOrder = i === 0 ? 14 : 15;
        this.group.add(m);
        return m;
      });
    }
    for (const m of this.meshes) m.count = this.pads.length;
    this.color();
  }

  /** While a wire is being drawn, pads that would make sense stand out. `lit` pads are always emphasised. */
  emphasise(from: PadNet | null, lit: ReadonlySet<string>): void {
    this.from = from;
    this.lit = lit;
    this.color();
  }

  private color(): void {
    this.pads.forEach((p, i) => {
      tint.set(NET_STYLE[netClass(p.net)].color);
      const key = `${p.ref.part}.${p.ref.pad}`;
      const strong = this.lit.has(key) || (this.from !== null && belongTogether(this.from, p.net));
      if (strong) tint.multiplyScalar(1.7);
      else if (this.from !== null) tint.multiplyScalar(0.28);
      for (const m of this.meshes) m.setColorAt(i, tint);
    });
    for (const m of this.meshes) if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  update(locate: PadLocator): void {
    const end = cableEnd();
    this.pads.forEach((p, i) => {
      if (!locate(p.ref, end)) return;
      p.at.copy(end.pos);
      const s = this.lit.has(`${p.ref.part}.${p.ref.pad}`) ? 1.9 : this.from !== null && belongTogether(this.from, p.net) ? 1.5 : 1;
      m4.makeScale(s, s, s).setPosition(end.pos);
      for (const m of this.meshes) m.setMatrixAt(i, m4);
    });
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  get owner(): Disposer {
    return this.own;
  }
}

const SPARKS = 90;

/** Sparks at a dead short. */
export class Sparks {
  readonly points: Points;
  private readonly pos = new Float32Array(SPARKS * 3);
  private readonly vel = new Float32Array(SPARKS * 3);
  private readonly life = new Float32Array(SPARKS);
  private clock = 0;

  constructor(own: Disposer) {
    const g = own.own(new BufferGeometry());
    this.pos.fill(-99);
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    const mat = own.own(new PointsMaterial({ color: new Color(9, 5.2, 1.6), size: 0.0022, transparent: true, depthWrite: false, blending: AdditiveBlending }));
    this.points = new Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 28;
    this.points.visible = false;
  }

  /** Emits from `sources` and moves what is flying. Coordinates are those of the parent. */
  update(dt: number, sources: readonly Vector3[]): void {
    this.points.visible = sources.length > 0;
    if (sources.length === 0) return;
    this.clock -= dt;
    const burst = this.clock <= 0;
    if (burst) this.clock = 0.05 + Math.random() * 0.3;
    let budget = burst ? 16 : 0;
    const at = sources[Math.floor(Math.random() * sources.length)]!;
    for (let i = 0; i < SPARKS; i++) {
      const k = i * 3;
      if (this.life[i]! > 0) {
        this.life[i]! -= dt;
        this.vel[k + 1]! -= 1.6 * dt;
        for (let a = 0; a < 3; a++) this.pos[k + a]! += this.vel[k + a]! * dt;
        if (this.life[i]! <= 0) this.pos.fill(-99, k, k + 3);
      } else if (budget > 0) {
        budget--;
        this.life[i] = 0.12 + Math.random() * 0.3;
        at.toArray(this.pos, k);
        for (let a = 0; a < 3; a++) this.vel[k + a] = (Math.random() - (a === 1 ? 0.2 : 0.5)) * 0.42;
      }
    }
    this.points.geometry.getAttribute('position').needsUpdate = true;
  }
}
