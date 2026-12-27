import { Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Plane, Raycaster, Sphere, SphereGeometry, Vector2, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { getComponent } from '../catalog/registry.ts';
import { clamp } from '../math/index.ts';
import { staticPoint } from '../physics/performance.ts';
import type { RigMode } from '../physics/testRig.ts';
import { SEESAW_LIMIT, TETHER_LIMIT } from '../physics/testRig.ts';
import { RenderClock, sampleRing } from '../sim/renderClock.ts';
import { RIG_HEIGHT_M } from '../sim/simSession.ts';
import type { RecordRing } from '../sim/telemetry.ts';
import { TEL, TEL_HZ, TEL_STRIDE } from '../sim/telemetry.ts';
import type { DroneBuild } from '../workbench/build.ts';
import { findPart } from '../workbench/build.ts';
import { reach } from '../workbench/pose.ts';
import { Arrows } from './arrows.ts';
import { Disposer } from './disposer.ts';
import { DroneRig } from './droneRig.ts';
import { fitCamera } from './framing.ts';
import type { RenderHost, View } from './host.ts';
import { SpinOverlay } from './overlays.ts';
import { Stage } from './stage.ts';
import { Stand, standHeight, turntableRadius } from './stands.ts';

/** What the hand does with the drone on the stand. Angles in radians. */
export interface StandEvents {
  grab(roll: number, pitch: number, yaw: number): void;
  letGo(): void;
}

/** Time the shutter of the imaginary camera stays open. */
const EXPOSURE_S = 1 / 120;
/** A propeller at full throttle gets an arrow this many times as long as the drone reaches from the middle. */
const FULL_ARROW = 1.15;
const LIFT = new Color(0xd6f04a);
const SINK = new Color(0xff5a4d);
const CLEAR = new Color(0x14181a);
/** Direction of the first view: from the front, slightly to the right and above. */
const VIEW = new Vector3().setFromSphericalCoords(1, (66 * Math.PI) / 180, (146 * Math.PI) / 180);
const MARGINS = { side: 0.05, top: 0.05, bottom: 0.05 };
/** The handles react this far around their picture, CSS pixels. */
const SLOP = 15;

const v = new Vector3();
const w = new Vector3();
const ndc = new Vector2();
const deg = (rad: number): string => `${Math.round((rad * 180) / Math.PI)}°`;

type Grip = 'tilt' | 'turn';

/** Test bench: the running drone on a stand, thrust arrows and handles to tilt it by hand. */
export class StandScene implements View {
  readonly labels = document.createElement('div');
  private readonly own = new Disposer();
  private readonly host: RenderHost;
  private readonly events: StandEvents;
  private readonly stage: Stage;
  private readonly camera = new PerspectiveCamera(30, 1, 0.02, 12);
  private readonly controls: OrbitControls;
  private readonly spin: SpinOverlay;
  private readonly arrows: Arrows;
  private readonly tilt = new Group();
  private readonly turn = new Group();
  private readonly knobs: Record<Grip, Mesh<SphereGeometry, MeshBasicMaterial>>;
  private readonly rods: Record<Grip, Mesh>;
  private readonly ray = new Raycaster();

  private build: DroneBuild | null = null;
  private mode: RigMode = 'clamp';
  private drone: DroneRig | null = null;
  private stand: Stand | null = null;
  private ring: RecordRing | null = null;
  private readonly clock = new RenderClock();
  private readonly rec = new Float32Array(TEL_STRIDE);
  private readonly shown = new Float32Array(TEL_STRIDE);
  private radius = 0.2;
  private fullThrust = 1;

  private width = 1;
  private height = 1;
  private dirty = true;
  /** The user has chosen a view of their own. */
  private turned = false;
  private sinceText = 1;
  private readonly pointer = { x: 0, y: 0, offX: 0, offY: 0, id: -1 };
  private hot: Grip | null = null;
  private drag: Grip | null = null;
  private moved = false;
  private readonly hand = { roll: 0, pitch: 0, yaw: 0 };
  private readonly readout = document.createElement('span');
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(host: RenderHost, events: StandEvents) {
    this.host = host;
    this.events = events;
    const { own } = this;
    const { canvas } = host;
    this.stage = new Stage(host, own);
    this.spin = new SpinOverlay(own);
    this.arrows = new Arrows(own, 8);

    const ball = own.own(new SphereGeometry(1, 24, 16));
    const rod = own.own(new CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0));
    const skin = (): MeshBasicMaterial => own.own(new MeshBasicMaterial({ color: 0xd6f04a }));
    const stick = skin();
    const make = (g: Group, way: Vector3): [Mesh<SphereGeometry, MeshBasicMaterial>, Mesh] => {
      const knob = new Mesh(ball, skin());
      const r = new Mesh(rod, stick);
      r.quaternion.setFromUnitVectors(v.set(0, 1, 0), way);
      g.add(knob, r);
      return [knob, r];
    };
    const [tiltKnob, tiltRod] = make(this.tilt, new Vector3(0, 1, 0));
    const [turnKnob, turnRod] = make(this.turn, new Vector3(0, 0, -1));
    this.knobs = { tilt: tiltKnob, turn: turnKnob };
    this.rods = { tilt: tiltRod, turn: turnRod };

    // Registered in the capture phase: a drag of ours switches the orbit controls off before they see the event.
    own.listen(canvas, 'pointerdown', this.onDown, { capture: true });
    own.listen(canvas, 'pointermove', this.onMove);
    own.listen(canvas, 'pointerup', this.onUp);
    own.listen(canvas, 'lostpointercapture', this.onUp);
    own.listen(canvas, 'pointerleave', () => this.hover(null));
    this.controls = own.own(new OrbitControls(this.camera, canvas));
    this.controls.enableDamping = !this.calm.matches;
    this.controls.dampingFactor = 0.14;
    this.controls.rotateSpeed = 0.8;
    this.controls.enablePan = false;
    this.controls.minDistance = 0.25;
    this.controls.maxDistance = 4;
    // Not from below the mat.
    this.controls.maxPolarAngle = Math.PI * 0.497;
    this.controls.addEventListener('change', this.invalidate);
    this.controls.addEventListener('start', () => (this.turned = true));
    own.defer(() => {
      canvas.style.cursor = '';
      this.drone?.dispose();
      this.stand?.dispose();
      host.library.setLed(0, 0, 0);
    });
    this.labels.className = 'pointer-events-none absolute inset-0 overflow-hidden';
    this.labels.ariaHidden = 'true';
    this.readout.className = 'absolute left-0 top-0 rounded-sm bg-accent px-1.5 font-mono text-[12px] leading-5 whitespace-nowrap text-ink-950';
    this.readout.hidden = true;
  }

  mount(container: HTMLElement): void {
    const { post, gl } = this.host;
    post.defaults();
    post.exposure = 1.12;
    post.threshold = 2.6;
    post.vignette = 0.16;
    gl.shadowMap.autoUpdate = false;
    this.own.defer(this.host.attach(container, this));
    this.own.defer(() => {
      gl.shadowMap.autoUpdate = true;
      this.labels.remove();
    });
    container.append(this.labels);
  }

  // ── State from the interface ────────────────────────────────────────────────────────────────

  show(build: DroneBuild, mode: RigMode): void {
    const other = build !== this.build;
    if (!other && mode === this.mode && this.stand) return;
    this.endDrag();
    if (other) this.turned = false;
    this.build = build;
    this.mode = mode;
    const { scene } = this.stage;
    const { library } = this.host;
    if (other) {
      this.drone?.dispose();
      const drone = (this.drone = new DroneRig(library, build));
      drone.root.position.y = standHeight(build) - RIG_HEIGHT_M;
      scene.add(drone.root);
      drone.body.add(this.spin.group, this.arrows.mesh, this.tilt);
      const R = (this.radius = reach(build));
      this.stage.fit(R * 1.25, standHeight(build));
      const { sites } = drone.model;
      this.fullThrust = Math.max(0.1, staticPoint(drone.model, 1).thrustN / Math.max(1, sites.filter((s) => s.rotor && s.pin > 0).length));
      this.spin.set(sites.flatMap((s) => {
        if (!s.hasMotor) return [];
        const prop = findPart(build, `prop:${s.index + 1}`);
        const spin = s.spin === 1 ? 'CCW' : 'CW';
        const r = prop ? getComponent(prop.componentId).size[0] / 2 : 0.026;
        return [{ at: { x: s.hub.x, y: s.hub.y + 0.007, z: s.hub.z }, radius: r * 0.62, spin, ok: !prop || (prop.config.hand ?? spin) === spin }];
      }));
      this.makeLabels(sites.length);
    }
    this.stand?.dispose();
    const pivot = this.drone!.model.com.y;
    const stand = (this.stand = new Stand(library, build, mode, pivot));
    scene.add(stand.root);
    this.drone!.body.add(stand.cradle);
    this.placeHandles(pivot);
    if (!this.turned) this.look();
    this.settle();
    this.dirty = true;
  }

  /** Level and at rest, until the simulation says otherwise. */
  private settle(): void {
    const { rec } = this;
    const { com } = this.drone!.model;
    rec.fill(0);
    rec[TEL.pos] = com.x;
    rec[TEL.pos + 1] = RIG_HEIGHT_M;
    rec[TEL.pos + 2] = com.z;
    rec[TEL.quat + 3] = 1;
    // Nothing has come off.
    rec.fill(NaN, TEL.parcel, TEL.parcel + 7);
    rec.fill(NaN, TEL.pack, TEL.pack + 7);
    this.pose(0);
    this.shown.fill(NaN);
  }

  /** Flight record to show. A new simulation brings a new one. */
  follow(ring: RecordRing | null): void {
    this.ring = ring;
    if (ring) this.clock.sync(ring);
  }

  setSpin(on: boolean): void {
    this.spin.group.visible = on;
    this.dirty = true;
  }

  /** Shows the whole stand with its handles and with room for the arrows. */
  look(): void {
    if (!this.stand) return;
    const { radius: R, mode, stand } = this;
    const H = stand.height;
    const points: Vector3[] = [new Vector3(0, H + (mode === 'clamp' ? 0 : this.reachUp), 0)];
    const arrow = R * FULL_ARROW * (mode === 'clamp' ? 1 : 0.5);
    for (let i = 0; i < 8; i++) {
      const [x, z] = [Math.sin((i * Math.PI) / 4), Math.cos((i * Math.PI) / 4)];
      points.push(new Vector3(x * R, H, z * R), new Vector3(x * R * 0.6, H + arrow, z * R * 0.6), new Vector3(x * 0.09, 0, z * 0.09));
    }
    // The yaw handle, wherever it is turned to on this side.
    if (mode === 'tether') for (let a = -2; a <= 6; a++) points.push(new Vector3(Math.sin((a * Math.PI) / 6), 0, -Math.cos((a * Math.PI) / 6)).multiplyScalar(this.reachOut + 0.01).setY(H - stand.depth));
    fitCamera(this.camera, points, VIEW, new Vector3(0, H, 0), MARGINS, this.controls.target);
    this.turned = false;
    this.controls.update();
    this.dirty = true;
  }

  readonly invalidate = (): void => {
    this.dirty = true;
  };

  // ── Handles ─────────────────────────────────────────────────────────────────────────────────

  /** Distance of the tilt handle from the pivot. */
  private reachUp = 0.1;
  private reachOut = 0.2;

  private placeHandles(pivot: number): void {
    const { mode } = this;
    const stand = this.stand!;
    const size = 0.0075 + this.radius * 0.018;
    this.tilt.visible = mode !== 'clamp';
    this.tilt.position.set(0, pivot, 0);
    this.reachUp = this.drone!.top - pivot + 0.035 + this.radius * 0.22;
    this.knobs.tilt.position.set(0, this.reachUp, 0);
    this.rods.tilt.scale.set(size * 0.17, this.reachUp, size * 0.17);
    this.turn.visible = mode === 'tether';
    stand.fork.add(this.turn);
    this.turn.position.set(0, -stand.depth, 0);
    this.reachOut = turntableRadius(this.radius) + 0.045;
    this.knobs.turn.position.set(0, 0, -this.reachOut);
    this.rods.turn.scale.set(size * 0.17, this.reachOut, size * 0.17);
    for (const k of Object.values(this.knobs)) k.scale.setScalar(size);
  }

  private knobAt(grip: Grip, out: Vector3): Vector3 {
    this.knobs[grip].getWorldPosition(out).project(this.camera);
    return out.set((out.x * 0.5 + 0.5) * this.width, (0.5 - out.y * 0.5) * this.height, out.z);
  }

  /** Handle under a point of the canvas. */
  private gripAt(x: number, y: number): Grip | null {
    if (this.mode === 'clamp') return null;
    let best: Grip | null = null;
    let near = SLOP;
    for (const grip of this.mode === 'tether' ? (['tilt', 'turn'] as const) : (['tilt'] as const)) {
      this.knobAt(grip, w);
      const d = Math.hypot(w.x - x, w.y - y);
      if (w.z < 1 && d < near) [best, near] = [grip, d];
    }
    return best;
  }

  private hover(grip: Grip | null): void {
    if (this.drag) return;
    this.host.canvas.style.cursor = grip ? 'grab' : '';
    if (grip === this.hot) return;
    this.hot = grip;
    this.paint();
  }

  private paint(): void {
    for (const g of ['tilt', 'turn'] as const) this.knobs[g].material.color.set(this.drag === g ? 0xffffff : this.hot === g ? 0xf0ffa0 : 0xd6f04a);
    this.dirty = true;
  }

  private locate(e: PointerEvent): void {
    const box = this.host.canvas.getBoundingClientRect();
    this.pointer.x = e.clientX - box.left;
    this.pointer.y = e.clientY - box.top;
  }

  private readonly onDown = (e: PointerEvent): void => {
    if (e.button !== 0 || !e.isPrimary || !this.ring) return;
    this.locate(e);
    const grip = this.gripAt(this.pointer.x, this.pointer.y);
    if (!grip) return;
    this.controls.enabled = false;
    // No text selection along the way.
    e.preventDefault();
    this.host.canvas.setPointerCapture(e.pointerId);
    this.pointer.id = e.pointerId;
    // The handle keeps its place under the pointer.
    this.knobAt(grip, w);
    this.pointer.offX = w.x - this.pointer.x;
    this.pointer.offY = w.y - this.pointer.y;
    this.drag = grip;
    this.moved = true;
    this.hand.roll = this.rec[TEL.att]!;
    this.hand.pitch = this.rec[TEL.att + 1]!;
    this.hand.yaw = this.rec[TEL.att + 2]!;
    this.host.canvas.style.cursor = 'grabbing';
    this.paint();
  };

  private readonly onMove = (e: PointerEvent): void => {
    this.locate(e);
    if (this.drag) this.moved = true;
    else if (e.buttons === 0) this.hover(this.gripAt(this.pointer.x, this.pointer.y));
  };

  private readonly onUp = (e: PointerEvent): void => {
    if (this.drag && e.pointerId === this.pointer.id) this.endDrag();
  };

  private endDrag(): void {
    if (!this.drag) return;
    this.drag = null;
    this.controls.enabled = true;
    const { canvas } = this.host;
    if (canvas.hasPointerCapture(this.pointer.id)) canvas.releasePointerCapture(this.pointer.id);
    canvas.style.cursor = '';
    this.readout.hidden = true;
    this.paint();
    this.events.letGo();
  }

  /** Turns the pointer into an attitude. */
  private pull(): void {
    const stand = this.stand!;
    const x = clamp(this.pointer.x + this.pointer.offX, 4, this.width - 4);
    const y = clamp(this.pointer.y + this.pointer.offY, 4, this.height - 4);
    this.ray.setFromCamera(ndc.set((x / this.width) * 2 - 1, 1 - (y / this.height) * 2), this.camera);
    const { ray } = this.ray;
    const { hand } = this;
    if (this.drag === 'turn') {
      if (ray.intersectPlane(floor.set(v.set(0, 1, 0), stand.depth - stand.height), w)) hand.yaw = Math.atan2(w.x, -w.z);
    } else {
      const pivot = v.set(0, stand.height, 0);
      // Beside the sphere: its nearest point on the outline.
      const u = ray.intersectSphere(ball.set(pivot, this.reachUp), w) ?? ray.closestPointToPoint(pivot, w);
      u.sub(pivot).normalize();
      if (u.y < 0.05) u.setY(0.05).normalize();
      const s = Math.sin(hand.yaw);
      const c = Math.cos(hand.yaw);
      const ahead = this.mode === 'roll' ? 0 : u.x * s - u.z * c;
      const right = this.mode === 'pitch' ? 0 : u.x * c + u.z * s;
      const limit = this.mode === 'tether' ? TETHER_LIMIT * 0.97 : SEESAW_LIMIT;
      const lean = Math.sqrt(ahead * ahead + right * right);
      const k = lean > 0 ? Math.min(Math.atan2(lean, u.y), limit) : 0;
      const side = lean > 0 ? (Math.sin(k) * right) / lean : 0;
      hand.roll = Math.asin(side);
      hand.pitch = lean > 0 ? Math.atan2((-Math.sin(k) * ahead) / lean, Math.cos(k)) : 0;
    }
    this.events.grab(hand.roll, hand.pitch, hand.yaw);
  }

  // ── Labels ──────────────────────────────────────────────────────────────────────────────────

  private makeLabels(count: number): void {
    const spans = Array.from({ length: count }, (_, i) => {
      const s = document.createElement('span');
      s.className = 'absolute left-0 top-0 rounded-sm bg-ink-950/75 px-1 font-mono text-[11px] leading-4 whitespace-pre text-ink-200';
      s.textContent = `M${i + 1}`;
      return s;
    });
    this.labels.replaceChildren(...spans, this.readout);
  }

  private drawLabels(dt: number): void {
    const { rec } = this;
    const { sites } = this.drone!.model;
    this.sinceText += dt;
    // Numbers that change all the time cannot be read; the last one must be right.
    let still = true;
    for (let i = TEL.rotor; i < TEL.rotor + 8; i++) if (rec[i]! > 0.5) still = false;
    const text = still || this.sinceText > 0.12;
    if (text) this.sinceText = 0;
    const { body } = this.drone!;
    sites.forEach((s, i) => {
      const el = this.labels.children[i] as HTMLElement;
      const out = 1 + 0.024 / Math.max(0.05, Math.hypot(s.hub.x, s.hub.z));
      body.localToWorld(v.set(s.hub.x * out, s.hub.y - 0.004, s.hub.z * out)).project(this.camera);
      const f = rec[TEL.thrust + i]!;
      if (text) el.textContent = Math.abs(f) > 0.005 ? `M${i + 1} ${f.toFixed(2)} N` : `M${i + 1}`;
      el.style.transform = `translate(calc(${((v.x * 0.5 + 0.5) * this.width).toFixed(1)}px - 50%), ${((0.5 - v.y * 0.5) * this.height - 8).toFixed(1)}px)`;
    });
    const { drag, hand } = this;
    this.readout.hidden = !drag;
    if (!drag) return;
    this.readout.textContent = drag === 'turn' ? `Yaw ${deg(hand.yaw)}` : [this.mode !== 'pitch' && `Roll ${deg(hand.roll)}`, this.mode !== 'roll' && `Pitch ${deg(hand.pitch)}`].filter(Boolean).join('  ');
    this.knobAt(drag, w);
    this.readout.style.transform = `translate(calc(${w.x.toFixed(1)}px - 50%), ${(w.y - 38).toFixed(1)}px)`;
  }

  /** Where a handle ("tilt", "turn") or a motor ("M1") is on the canvas, in CSS pixels. */
  pointOf(id: string): { x: number; y: number } | null {
    if (id === 'tilt' || id === 'turn') {
      this.knobAt(id, v);
      return { x: v.x, y: v.y };
    }
    const site = this.drone?.model.sites[Number(id.slice(1)) - 1];
    if (!site) return null;
    this.drone!.body.localToWorld(v.set(site.hub.x, site.hub.y, site.hub.z)).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.width, y: (0.5 - v.y * 0.5) * this.height };
  }

  // ── Picture ─────────────────────────────────────────────────────────────────────────────────

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (!this.turned) this.look();
    this.dirty = true;
  }

  /** Is there anything in this record that the last picture did not show? */
  private changed(): boolean {
    const { rec, shown } = this;
    // One more picture after the last turn, or the arrows would stay.
    for (let i = TEL.rotor; i < TEL.rotor + 8; i++) if (rec[i]! > 0.5 || shown[i]! > 0.5) return true;
    for (let i = TEL.pos; i < TEL.pos + 7; i++) if (!(Math.abs(rec[i]! - shown[i]!) < 1e-5)) return true;
    for (const i of WATCHED) if (rec[i] !== shown[i]) return true;
    return false;
  }

  private pose(step: number): void {
    const { rec, arrows } = this;
    const drone = this.drone!;
    drone.update(rec, step, EXPOSURE_S);
    this.stand!.turn(rec[TEL.att]!, rec[TEL.att + 1]!, rec[TEL.att + 2]!);
    arrows.clear();
    const scale = (this.radius * FULL_ARROW) / this.fullThrust;
    for (const s of drone.model.sites) {
      const f = rec[TEL.thrust + s.index]!;
      if (Math.abs(f) < 0.005) continue;
      arrows.add(s.hub.x, s.hub.y + 0.006, s.hub.z, 0, f * scale, 0, this.radius * 0.014, f > 0 ? LIFT : SINK);
    }
    arrows.commit();
    this.shown.set(rec);
  }

  frame(dt: number): boolean {
    if (!this.drone || !this.stand) return false;
    this.controls.update(dt);
    if (this.drag && this.moved) {
      this.moved = false;
      this.pull();
    }
    const { ring, clock } = this;
    const before = clock.at;
    const live = ring !== null && clock.follow(ring, dt);
    if (live) sampleRing(ring, clock.at, this.rec);
    const moving = live && this.changed();
    if (!moving && !this.dirty) return false;
    if (live) this.pose((clock.at - before) / TEL_HZ);
    this.dirty = false;
    this.stage.scene.updateMatrixWorld();
    this.drawLabels(dt);
    const { gl, post } = this.host;
    gl.shadowMap.needsUpdate = true;
    post.begin();
    gl.setClearColor(CLEAR, 1);
    gl.render(this.stage.scene, this.camera);
    post.finish();
    return true;
  }

  dispose(): void {
    this.endDrag();
    this.own.dispose();
  }
}

const WATCHED = [TEL.lost, TEL.led, TEL.led + 1, TEL.led + 2, TEL.gimbal, TEL.gimbal + 1];
const floor = new Plane();
const ball = new Sphere();
