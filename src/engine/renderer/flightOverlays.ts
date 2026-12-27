import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Points, ShaderMaterial, Vector2, Vector3 } from 'three';
import type { DroneModel } from '../physics/droneModel.ts';
import type { RecordRing } from '../sim/telemetry.ts';
import { SCAN_STRIDE, TEL } from '../sim/telemetry.ts';
import { Arrows } from './arrows.ts';
import type { Disposer } from './disposer.ts';
import type { DroneRig } from './droneRig.ts';

export const OVERLAYS = ['thrust', 'motion', 'lidar', 'gps', 'trail', 'com'] as const;
export type Overlay = (typeof OVERLAYS)[number];

/** Colours of the overlays, for the legend as well. */
export const OVERLAY_COLOR = {
  thrust: '#d6f04a', reverse: '#ff5a4d', velocity: '#3fa2ff', wind: '#f2b13c', gps: '#ff7ab8', belief: '#c49bff', trail: '#d6f04a', near: '#ff5a4d', far: '#37c8e8',
} as const;

const LIDAR_POINTS = SCAN_STRIDE / 3;
/** The trail reaches this far back. */
const TRAIL_S = 24;
/** One point of the trail every so many records. */
const TRAIL_STEP = 25;
const TRAIL_SEGMENTS = Math.ceil((TRAIL_S * 500) / TRAIL_STEP) + 2;
const DASHES = 24;

const QUAD = new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]);

const quad = (): InstancedBufferGeometry => {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(QUAD, 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.instanceCount = 0;
  return g;
};

/** Turns two ends into a line of constant width on the screen. A line that passes the camera is cut at its near plane. */
const STRIP = /* glsl */ `
uniform vec2 uView;
vec4 strip(vec3 from, vec3 to, float width, vec2 corner) {
  vec4 a = modelViewMatrix * vec4(from, 1.0);
  vec4 b = modelViewMatrix * vec4(to, 1.0);
  const float near = -0.03;
  if (a.z > near && b.z > near) return vec4(2.0, 2.0, 2.0, 1.0);
  if (a.z > near) a = mix(b, a, (near - b.z) / (a.z - b.z));
  if (b.z > near) b = mix(a, b, (near - a.z) / (b.z - a.z));
  vec4 pa = projectionMatrix * a, pb = projectionMatrix * b;
  vec2 along = (pb.xy / pb.w - pa.xy / pa.w) * uView;
  along = length(along) > 1e-4 ? normalize(along) : vec2(1.0, 0.0);
  vec4 p = corner.x < 0.5 ? pa : pb;
  p.xy += vec2(-along.y, along.x) * corner.y * width / uView * p.w;
  return p;
}`;

interface Shared {
  readonly uView: { value: Vector2 };
  /** Brightness that makes colours come out right after the exposure. */
  readonly uGain: { value: number };
}

/** Coloured lines of any number in one draw call. */
class Lines {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly from: InstancedBufferAttribute;
  private readonly to: InstancedBufferAttribute;
  private readonly tint: InstancedBufferAttribute;
  private readonly alpha: InstancedBufferAttribute;
  private readonly room: number;
  private count = 0;

  constructor(own: Disposer, shared: Shared, room: number, through: boolean) {
    this.room = room;
    const g = own.own(quad());
    const make = (name: string, size: number): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(room * size), size);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.from = make('iFrom', 3);
    this.to = make('iTo', 3);
    this.tint = make('iTint', 4);
    this.alpha = make('iAlpha', 2);
    this.mesh = new Mesh(g, own.own(new ShaderMaterial({
      uniforms: { ...shared }, transparent: true, depthWrite: false, depthTest: !through,
      vertexShader: `${STRIP}
        attribute vec3 iFrom; attribute vec3 iTo; attribute vec4 iTint; attribute vec2 iAlpha; varying vec4 vC; varying float vEdge;
        void main() { vC = vec4(iTint.rgb, position.x < 0.5 ? iAlpha.x : iAlpha.y); vEdge = position.y; gl_Position = strip(iFrom, iTo, iTint.w, position.xy); }`,
      fragmentShader: /* glsl */ `
        uniform float uGain; varying vec4 vC; varying float vEdge;
        void main() { gl_FragColor = vec4(vC.rgb * uGain, vC.a * (1.0 - smoothstep(0.55, 1.0, abs(vEdge)))); }`,
    })));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = through ? 27 : 24;
    this.mesh.visible = false;
  }

  clear(): void {
    this.count = 0;
  }

  /** `width` in pixels; the opacity runs from `a0` to `a1`. */
  add(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Color, width: number, a0: number, a1: number): void {
    const i = this.count;
    if (i >= this.room) return;
    this.count++;
    this.from.setXYZ(i, x0, y0, z0);
    this.to.setXYZ(i, x1, y1, z1);
    this.tint.setXYZW(i, c.r, c.g, c.b, width);
    this.alpha.setXY(i, a0, a1);
  }

  commit(): void {
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.instanceCount = this.count;
    if (this.count === 0) return;
    for (const a of [this.from, this.to, this.tint, this.alpha]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

/** One LiDAR scan: the rays from the sensor and the points where they ended. */
class Cloud {
  readonly rays: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly at: InstancedBufferAttribute;
  private readonly dots: BufferAttribute;
  private readonly from = { value: new Vector3() };
  private shown = -1;

  constructor(own: Disposer, shared: Shared) {
    const data = new Float32Array(SCAN_STRIDE).fill(-1e6);
    const uniforms = { ...shared, uFrom: this.from, uNear: { value: new Color(OVERLAY_COLOR.near) }, uFar: { value: new Color(OVERLAY_COLOR.far) } };
    // Close is red, far is blue.
    const tint = /* glsl */ `
      uniform vec3 uFrom; uniform vec3 uNear; uniform vec3 uFar;
      vec3 tint(vec3 p) { return mix(uNear, uFar, smoothstep(2.0, 16.0, distance(p, uFrom))); }`;
    const g = own.own(quad());
    this.at = new InstancedBufferAttribute(data, 3);
    this.at.setUsage(DynamicDrawUsage);
    g.setAttribute('iTo', this.at);
    g.instanceCount = LIDAR_POINTS;
    this.rays = new Mesh(g, own.own(new ShaderMaterial({
      uniforms, transparent: true, depthWrite: false,
      vertexShader: `${STRIP}${tint}
        attribute vec3 iTo; varying vec4 vC;
        void main() {
          vC = vec4(tint(iTo), position.x < 0.5 ? 0.03 : 0.2);
          gl_Position = iTo.y < -1e5 ? vec4(2.0, 2.0, 2.0, 1.0) : strip(uFrom, iTo, 1.1, position.xy);
        }`,
      fragmentShader: 'uniform float uGain; varying vec4 vC; void main() { gl_FragColor = vec4(vC.rgb * uGain, vC.a); }',
    })));
    this.rays.renderOrder = 22;
    const p = own.own(new BufferGeometry());
    this.dots = new BufferAttribute(data, 3);
    this.dots.setUsage(DynamicDrawUsage);
    p.setAttribute('position', this.dots);
    this.points = new Points(p, own.own(new ShaderMaterial({
      uniforms, transparent: true, depthWrite: false,
      vertexShader: `${tint}
        varying vec3 vC; uniform vec2 uView;
        void main() {
          vC = tint(position);
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          // A little towards the eye, so that the wall does not swallow half of the dot.
          p.xyz *= 0.997;
          gl_Position = position.y < -1e5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * p;
          gl_PointSize = clamp(uView.y * 0.09 / max(-p.z, 0.1), uView.y * 0.0034, uView.y * 0.016);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uGain; varying vec3 vC;
        void main() { float r = length(gl_PointCoord - 0.5); if (r > 0.5) discard; gl_FragColor = vec4(vC * uGain, 1.0 - smoothstep(0.36, 0.5, r)); }`,
    })));
    this.points.renderOrder = 23;
    this.rays.frustumCulled = this.points.frustumCulled = false;
  }

  show(on: boolean, scans: RecordRing | null, scan: number, x: number, y: number, z: number): void {
    // Scan number n is record n − 1. The ring may have been overwritten where an old flight record still points.
    const k = scan - 1;
    const ok = on && scans !== null && k >= scans.first && k < scans.count;
    this.rays.visible = this.points.visible = ok;
    if (!ok) return;
    this.from.value.set(x, y, z);
    if (k === this.shown) return;
    this.shown = k;
    const from = scans.offset(k);
    const to = this.at.array as Float32Array;
    for (let i = 0; i < SCAN_STRIDE; i++) {
      const p = scans.data[from + i]!;
      to[i] = Number.isFinite(p) ? p : -1e6;
    }
    this.at.needsUpdate = this.dots.needsUpdate = true;
  }

  forget(): void {
    this.shown = -1;
  }
}

/** Marks of constant size that show through everything: centre of mass, GPS position, position the firmware believes in. */
class Marks {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly at: BufferAttribute;

  constructor(own: Disposer, shared: Shared) {
    const g = own.own(new BufferGeometry());
    this.at = new BufferAttribute(new Float32Array(9), 3);
    this.at.setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.at);
    g.setAttribute('aKind', new BufferAttribute(new Float32Array([0, 1, 2]), 1));
    this.points = new Points(g, own.own(new ShaderMaterial({
      uniforms: { ...shared, uGps: { value: new Color(OVERLAY_COLOR.gps) }, uBelief: { value: new Color(OVERLAY_COLOR.belief) } }, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float aKind; varying float vKind; uniform vec2 uView;
        void main() { vKind = aKind; gl_Position = position.y < -1e5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = uView.y * (aKind < 0.5 ? 0.021 : 0.026); }`,
      fragmentShader: /* glsl */ `
        uniform float uGain; uniform vec3 uGps; uniform vec3 uBelief; varying float vKind;
        void main() {
          vec2 p = (gl_PointCoord - 0.5) * 2.0; float r = length(p); vec3 c; float a;
          if (vKind < 0.5) { // Quartered disc, the sign for a centre of mass.
            c = r > 0.8 ? vec3(0.02) : vec3(p.x * p.y > 0.0 ? 0.02 : 0.95); a = 1.0 - smoothstep(0.9, 1.0, r);
          } else if (vKind < 1.5) { c = uGps; a = max(smoothstep(0.12, 0.0, abs(r - 0.78)), smoothstep(0.25, 0.15, r)); }
          else { c = uBelief; float d = abs(p.x) + abs(p.y); a = smoothstep(0.14, 0.02, abs(d - 0.8)); }
          if (a < 0.02) discard;
          gl_FragColor = vec4(c * uGain, a);
        }`,
    })));
    this.points.frustumCulled = false;
    this.points.renderOrder = 28;
  }

  /** NaN hides a mark. */
  set(kind: number, x: number, y: number, z: number): void {
    if (Number.isFinite(x + y + z)) this.at.setXYZ(kind, x, y, z);
    else this.at.setXYZ(kind, 0, -1e6, 0);
    this.at.needsUpdate = true;
  }
}

const slow = new Color('#7f8f2e');
const c = new Color();
const v = new Vector3();

/** What cannot be seen in reality: forces, wind, sensor rays, positions the computer believes in, and the way so far. */
export class FlightOverlays {
  readonly root = new Group();
  readonly on: Record<Overlay, boolean> = { thrust: false, motion: false, lidar: false, gps: false, trail: false, com: false };
  private readonly shared: Shared = { uView: { value: new Vector2(1, 1) }, uGain: { value: 1 } };
  /** Along the axes of the drone. */
  private readonly forces: Arrows;
  private readonly motion: Arrows;
  private readonly lines: Lines;
  private readonly links: Lines;
  private readonly cloud: Cloud;
  private readonly marks: Marks;
  private readonly tones = { thrust: new Color(), reverse: new Color(), velocity: new Color(), wind: new Color() };
  private readonly gpsColor = new Color(OVERLAY_COLOR.gps);
  private readonly beliefColor = new Color(OVERLAY_COLOR.belief);
  private readonly trailColor = new Color(OVERLAY_COLOR.trail);

  constructor(own: Disposer) {
    this.forces = new Arrows(own, 8, true);
    this.motion = new Arrows(own, 2, true);
    this.lines = new Lines(own, this.shared, TRAIL_SEGMENTS, false);
    this.links = new Lines(own, this.shared, DASHES * 2, true);
    this.cloud = new Cloud(own, this.shared);
    this.marks = new Marks(own, this.shared);
    this.root.add(this.motion.mesh, this.lines.mesh, this.links.mesh, this.cloud.rays, this.cloud.points, this.marks.points);
  }

  /** The thrust arrows ride on the drone. */
  mountOn(drone: DroneRig): void {
    drone.body.add(this.forces.mesh);
  }

  /** The scan numbers of another flight start again from one. */
  forget(): void {
    this.cloud.forget();
  }

  /** Before each pass: size of the picture in pixels, exposure, and whether it is the view of the camera on the drone, which sees none of this. */
  prepare(width: number, height: number, exposure: number, inside: boolean): void {
    this.shared.uView.value.set(width, height);
    this.shared.uGain.value = 1.15 / exposure;
    this.forces.mesh.visible = this.on.thrust && !inside;
    this.motion.mesh.visible = this.on.motion;
    if (inside) this.root.visible = false;
    this.marks.points.visible = (this.on.com || this.on.gps);
  }

  /**
   * `scale` enlarges the arrows when the drone is far away. `fullThrust` is the thrust of one motor at full throttle,
   * `reach` the size of the drone.
   */
  update(rec: Float32Array, model: DroneModel, ring: RecordRing, scans: RecordRing | null, at: number, reach: number, fullThrust: number, scale: number, exposure: number): void {
    const { on, tones, forces, motion, lines, links } = this;
    const gain = 1.15 / exposure;
    for (const k of ['thrust', 'reverse', 'velocity', 'wind'] as const) tones[k].set(OVERLAY_COLOR[k]).multiplyScalar(gain);
    const [x, y, z] = [rec[TEL.pos]!, rec[TEL.pos + 1]!, rec[TEL.pos + 2]!];
    const size = reach * scale;

    forces.clear();
    if (on.thrust) {
      for (const { index, hub } of model.sites) {
        const f = rec[TEL.thrust + index]!;
        const len = (f / fullThrust) * size * 1.3;
        if (Math.abs(len) > size * 0.01) forces.add(hub.x, hub.y, hub.z, 0, len, 0, size * 0.022, f > 0 ? tones.thrust : tones.reverse);
      }
    }
    forces.commit();

    motion.clear();
    if (on.motion) {
      const arrow = (slot: number, color: Color): void => {
        v.fromArray(rec, slot);
        const s = v.length();
        // Ten metres per second are three times the size of the drone; beyond that the arrow grows more slowly.
        if (s > 0.15) v.multiplyScalar((size * 3 * Math.min(s / 10, 1 + Math.log2(Math.max(s / 10, 1)) * 0.5)) / s);
        if (s > 0.15) motion.add(x, y, z, v.x, v.y, v.z, size * 0.026, color);
      };
      arrow(TEL.vel, tones.velocity);
      arrow(TEL.wind, tones.wind);
    }
    motion.commit();

    lines.clear();
    if (on.trail) this.trail(ring, at, x, y, z);
    lines.commit();

    links.clear();
    if (on.gps) {
      this.tether(x, y, z, rec, TEL.gps, this.gpsColor);
      this.tether(x, y, z, rec, TEL.belief, this.beliefColor);
    }
    links.commit();

    this.cloud.show(on.lidar, scans, rec[TEL.scan]!, x, y, z);
    this.marks.set(0, on.com ? x : NaN, y, z);
    this.marks.set(1, on.gps ? rec[TEL.gps]! : NaN, rec[TEL.gps + 1]!, rec[TEL.gps + 2]!);
    this.marks.set(2, on.gps ? rec[TEL.belief]! : NaN, rec[TEL.belief + 1]!, rec[TEL.belief + 2]!);
  }

  private tether(x: number, y: number, z: number, rec: Float32Array, slot: number, color: Color): void {
    const [dx, dy, dz] = [rec[slot]! - x, rec[slot + 1]! - y, rec[slot + 2]! - z];
    if (!Number.isFinite(dx + dy + dz)) return;
    for (let i = 0; i < DASHES; i++) {
      const a = i / DASHES;
      const b = (i + 0.6) / DASHES;
      this.links.add(x + dx * a, y + dy * a, z + dz * a, x + dx * b, y + dy * b, z + dz * b, color, 1.6, 0.95, 0.95);
    }
  }

  /** From the drone back along its records. The points lie on fixed records, so that the line does not crawl. */
  private trail(ring: RecordRing, at: number, x: number, y: number, z: number): void {
    const { data } = ring;
    const oldest = Math.max(ring.first + 1, at - TRAIL_S * 500);
    const boot = data[ring.offset(Math.floor(at)) + TEL.boots]!;
    let [px, py, pz] = [x, y, z];
    for (let k = Math.floor((at - 1) / TRAIL_STEP) * TRAIL_STEP; k >= oldest; k -= TRAIL_STEP) {
      const o = ring.offset(k);
      const [nx, ny, nz] = [data[o + TEL.pos]!, data[o + TEL.pos + 1]!, data[o + TEL.pos + 2]!];
      const step = Math.sqrt((nx - px) ** 2 + (ny - py) ** 2 + (nz - pz) ** 2);
      // Back on the pad after a repair: the way before that belongs to another flight.
      if (!(step < 6) || (data[o + TEL.boots]! !== boot && step > 1)) break;
      const age = (at - k) / (TRAIL_S * 500);
      const alpha = 0.85 * (1 - age) ** 1.5;
      c.lerpColors(slow, this.trailColor, Math.min(1, step / (TRAIL_STEP / 500) / 14));
      if (step > 1e-4) this.lines.add(nx, ny, nz, px, py, pz, c, 1.7, alpha * 0.96, alpha);
      [px, py, pz] = [nx, ny, nz];
    }
  }
}
