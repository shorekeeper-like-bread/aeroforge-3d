import {
  CircleGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Quaternion, Raycaster, RingGeometry, SphereGeometry, Spherical, Vector2, Vector3,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ComponentKind, FrameSpec, PadNet, Rotation, Triple } from '../catalog/types.ts';
import { getComponent, getFrame } from '../catalog/registry.ts';
import { clamp } from '../math/index.ts';
import type { DroneModel } from '../physics/droneModel.ts';
import type { DroneBuild, PadRef, PartInstance } from '../workbench/build.ts';
import { MAX_SLIDE_M, findPart, getSocket, padKey, placePart } from '../workbench/build.ts';
import type { Fit } from '../workbench/compat.ts';
import { checkFit } from '../workbench/compat.ts';
import { padNet } from '../workbench/netStyle.ts';
import { partPose, reach } from '../workbench/pose.ts';
import { Assembly, FRAME_NODE } from './assembly.ts';
import type { CableEnd, Gauge } from './cables.ts';
import { CENTRE_POINTS, CableTubes, cableEnd } from './cables.ts';
import { Disposer } from './disposer.ts';
import type { RenderHost, View } from './host.ts';
import { BalanceOverlay, Outline, PadCloud, Sparks, SpinOverlay, bracketSegments, railSegments } from './overlays.ts';
import { Stage } from './stage.ts';

export type BenchMode = 'assemble' | 'wire';
export type CameraPreset = 'iso' | 'rear' | 'top' | 'front' | 'side' | 'bottom';

export type Hover =
  | { readonly kind: 'part'; readonly id: string }
  | { readonly kind: 'socket'; readonly id: string; readonly fit: Fit; readonly reasons: readonly string[] }
  | { readonly kind: 'pad'; readonly ref: PadRef; readonly net: PadNet }
  | { readonly kind: 'wire'; readonly id: string };

/** What the scene tells the interface. It never edits the build itself. */
export interface WorkbenchEvents {
  select(id: string | null): void;
  selectWire(id: string | null): void;
  /** Position in CSS pixels from the upper left corner of the viewport. */
  hover(what: Hover | null, x: number, y: number): void;
  place(componentId: string, socketId: string): void;
  refuse(reasons: readonly string[]): void;
  slide(socketId: string, slideM: number): void;
  connect(a: PadRef, b: PadRef): void;
  rewire(id: string, end: 'a' | 'b', to: PadRef): void;
  /** A wire is being drawn from this pad. */
  drawing(from: PadRef | null): void;
}

export interface OverlayFlags {
  readonly balance: boolean;
  readonly spin: boolean;
  readonly labels: boolean;
}

interface Marker {
  readonly id: string;
  readonly fit: Fit;
  readonly reasons: readonly string[];
  readonly pos: Vector3;
  readonly quat: Quaternion;
  readonly explode: Vector3;
  readonly node: Group;
}

type Drag =
  | { readonly kind: 'slide'; readonly id: string; readonly startSlide: number; readonly startZ: number }
  | { readonly kind: 'wire'; readonly from: PadRef; moved: boolean }
  | { readonly kind: 'rewire'; readonly id: string; readonly end: 'a' | 'b'; readonly fixed: PadRef };

/** Mounts that sit between the plates. */
const INSIDE = new Set<ComponentKind>(['fc', 'esc', 'pdb', 'rx', 'baro', 'vtx']);
const FIT_COLOR: Record<Fit, number> = { ok: 0x3ddc97, warn: 0xf5a524, bad: 0xff5a4d };
const ACCENT = 0xd6f04a;

/** Camera directions as [azimuth from +z, polar angle], degrees. */
const VIEWS: Record<CameraPreset, readonly [number, number]> = { iso: [142, 57], rear: [28, 58], top: [0, 0.02], front: [180, 82], side: [90, 82], bottom: [142, 118] };

const v = new Vector3();
const w = new Vector3();
const spherical = new Spherical();

/** Assembly bench: shows the build, takes clicks and drags, and reports them. */
export class WorkbenchScene implements View {
  readonly labels = document.createElement('div');
  private readonly own = new Disposer();
  private readonly host: RenderHost;
  private readonly events: WorkbenchEvents;
  private readonly stage: Stage;
  private readonly camera = new PerspectiveCamera(30, 1, 0.01, 12);
  private readonly controls: OrbitControls;
  private readonly assembly: Assembly;
  private readonly ray = new Raycaster();

  private readonly balance: BalanceOverlay;
  private readonly spin: SpinOverlay;
  private readonly pads: PadCloud;
  private readonly sparks: Sparks;
  private readonly selectBox: Outline;
  private readonly hoverBox: Outline;
  private readonly rail: Outline;
  private readonly markers: Marker[] = [];
  private readonly markerRoot = new Group();
  private readonly ghost = new Group();
  private readonly ring = new RingGeometry(0.84, 1, 44).rotateX(-Math.PI / 2);
  private readonly disc = new CircleGeometry(0.84, 40).rotateX(-Math.PI / 2);
  private readonly ringSkin: Record<Fit, MeshBasicMaterial>;
  private readonly discSkin: Record<Fit, MeshBasicMaterial>;
  private readonly glowTube = new CableTubes();
  private readonly glowWire: Mesh;
  private readonly rubberTube = new CableTubes();
  private readonly rubberWire: Mesh;
  private readonly handles: readonly [Mesh, Mesh];

  private build: DroneBuild | null = null;
  private frameSpec: FrameSpec | null = null;
  private mode: BenchMode = 'assemble';
  private flags: OverlayFlags = { balance: true, spin: true, labels: true };
  private pending: string | null = null;
  private selection: string | null = null;
  private wire: string | null = null;
  private from: PadRef | null = null;
  private drag: Drag | null = null;
  private hovered: Hover | null = null;
  private faultWires: ReadonlySet<string> = new Set();
  private readonly faultPoints: Vector3[] = [];

  private readonly pointer = { x: 0, y: 0, inside: false, dirty: false, downX: 0, downY: 0, down: false, touch: false, dragging: false };
  private width = 1;
  private height = 1;
  private dirty = true;
  private clock = 0;
  private radius = 0.2;
  private flight: { readonly fromPos: Spherical; readonly toPos: Spherical; readonly fromTarget: Vector3; readonly toTarget: Vector3; t: number } | null = null;
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(host: RenderHost, events: WorkbenchEvents) {
    this.host = host;
    this.events = events;
    const { own } = this;
    this.stage = new Stage(host, own);
    this.assembly = new Assembly(host.library);
    this.assembly.reducedMotion = this.calm.matches;
    const { root } = this.assembly;
    this.stage.scene.add(root);

    this.balance = new BalanceOverlay(own);
    this.spin = new SpinOverlay(own);
    this.pads = new PadCloud(own);
    this.sparks = new Sparks(own);
    this.selectBox = new Outline(own, ACCENT, 2.2);
    this.hoverBox = new Outline(own, 0xb4bfc4, 1.4);
    this.rail = new Outline(own, ACCENT, 1.6);
    root.add(this.balance.group, this.spin.group, this.pads.group, this.sparks.points, this.rail.object, this.markerRoot, this.ghost);

    const skin = (color: number, opacity: number): MeshBasicMaterial => own.own(new MeshBasicMaterial({ color, transparent: true, opacity, side: DoubleSide, depthTest: false, depthWrite: false }));
    this.ringSkin = { ok: skin(FIT_COLOR.ok, 0.95), warn: skin(FIT_COLOR.warn, 0.95), bad: skin(FIT_COLOR.bad, 0.8) };
    this.discSkin = { ok: skin(FIT_COLOR.ok, 0.2), warn: skin(FIT_COLOR.warn, 0.18), bad: skin(FIT_COLOR.bad, 0.1) };
    own.own(this.ring);
    own.own(this.disc);

    const line = (tube: CableTubes, color: number): Mesh => {
      const m = new Mesh(tube.geometry, own.own(new MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false })));
      m.frustumCulled = false;
      m.renderOrder = 20;
      m.visible = false;
      root.add(m);
      own.own(tube);
      return m;
    };
    this.glowWire = line(this.glowTube, ACCENT);
    this.rubberWire = line(this.rubberTube, 0xeaeeef);
    const knob = own.own(new SphereGeometry(0.0016, 16, 12));
    const knobSkin = own.own(new MeshBasicMaterial({ color: ACCENT, transparent: true, depthTest: false, depthWrite: false }));
    this.handles = [new Mesh(knob, knobSkin), new Mesh(knob, knobSkin)];
    for (const h of this.handles) {
      h.renderOrder = 22;
      h.visible = false;
      root.add(h);
    }

    const { canvas } = host;
    // Registered in the capture phase: a drag of ours switches the orbit controls off before they see the event.
    own.listen(canvas, 'pointerdown', this.onDown, { capture: true });
    own.listen(canvas, 'pointermove', this.onMove);
    own.listen(canvas, 'pointerup', this.onUp);
    own.listen(canvas, 'pointercancel', this.onCancel);
    own.listen(canvas, 'pointerleave', this.onLeave);
    this.controls = own.own(new OrbitControls(this.camera, canvas));
    this.controls.enableDamping = !this.calm.matches;
    this.controls.dampingFactor = 0.14;
    this.controls.zoomToCursor = true;
    this.controls.minDistance = 0.05;
    this.controls.maxDistance = 3;
    this.controls.rotateSpeed = 0.8;
    // The wheel moves the camera inside the event handler, outside of `frame`.
    this.controls.addEventListener('change', () => {
      this.dirty = true;
      this.pointer.dirty = true;
    });
    own.defer(() => this.assembly.dispose());
    own.defer(() => (canvas.style.cursor = ''));

    this.labels.className = 'pointer-events-none absolute inset-0 overflow-hidden';
    this.labels.ariaHidden = 'true';
  }

  /** Shows the bench inside `container`. */
  mount(container: HTMLElement): void {
    const { post, gl } = this.host;
    post.defaults();
    post.exposure = 1.12;
    // Only what really emits light may glow here, not brightly lit plastic.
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

  setBuild(build: DroneBuild, model: DroneModel): void {
    const first = this.build === null;
    const newFrame = this.build?.frameId !== build.frameId;
    this.build = build;
    this.frameSpec = getFrame(build.frameId);
    const shorts = model.circuit.issues.filter((i) => i.severity === 'fatal' && i.wires.length > 0);
    this.faultWires = new Set(shorts.flatMap((i) => i.wires));
    this.assembly.setBuild(build, this.faultWires);
    this.pads.setBuild(build);

    const sites = model.sites;
    const centre = v.set(0, 0, 0);
    for (const s of sites) centre.add(w.set(s.hub.x, s.hub.y, s.hub.z));
    centre.divideScalar(Math.max(1, sites.length));
    const size = reach(build);
    this.balance.set(model, centre, size * 1.6);
    this.spin.set(sites.flatMap((s) => {
      if (!s.hasMotor) return [];
      const spin: Rotation = s.spin === 1 ? 'CCW' : 'CW';
      const prop = findPart(build, `prop:${s.index + 1}`);
      const r = prop ? getComponent(prop.componentId).size[0] / 2 : 0.026;
      return [{ at: { x: s.hub.x, y: s.hub.y + 0.007, z: s.hub.z }, radius: r * 0.62, spin, ok: !prop || (prop.config.hand ?? spin) === spin }];
    }));

    if (this.selection && this.selection !== FRAME_NODE && !findPart(build, this.selection)) this.selection = null;
    if (this.wire && !build.wires.some((x) => x.id === this.wire)) this.wire = null;
    if (this.from && !padNet(build, this.from)) this.setFrom(null);
    this.radius = size;
    if (newFrame) this.stage.fit(size * 1.15);
    if (first) this.look('iso', true);
    else if (newFrame) this.reframe();
    this.placeMarkers();
    this.dress();
  }

  setMode(mode: BenchMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.wire = null;
    this.setFrom(null);
    if (this.build) this.reframe();
    this.dress();
  }

  setExplode(t: number): void {
    if (this.assembly.explodeTo === t) return;
    this.assembly.explodeTo = t;
    this.reframe();
    this.invalidate();
  }

  setOverlays(flags: OverlayFlags): void {
    this.flags = flags;
    this.dress();
  }

  /** Component waiting to be mounted; its possible places light up. */
  setPending(componentId: string | null): void {
    if (componentId === this.pending) return;
    this.pending = componentId;
    this.placeMarkers();
    this.dress();
  }

  setSelection(id: string | null): void {
    if (id === this.selection) return;
    this.selection = id;
    this.dress();
  }

  setWire(id: string | null): void {
    if (id === this.wire) return;
    this.wire = id;
    this.dress();
  }

  /** Gives up whatever is half done. Returns true when there was something to give up. */
  cancel(): boolean {
    const busy = this.from !== null || this.drag !== null;
    this.drag = null;
    this.setFrom(null);
    this.controls.enabled = true;
    return busy;
  }

  // ── Camera ──────────────────────────────────────────────────────────────────────────────────

  /** What the camera should show: the whole drone, or the boards while wiring. */
  private subject(): { readonly target: Vector3; readonly distance: number } {
    const t = this.assembly.explodeTo;
    const build = this.build!;
    const half = Math.tan((this.camera.fov * Math.PI) / 360) * Math.min(1, this.camera.aspect * 0.96);
    const boards = this.mode === 'wire' ? build.parts.filter((p) => /^(fc|pdb|esc:stack|rx|vtx)$/.test(p.socketId)) : [];
    if (boards.length > 0) {
      const at = boards.map((p) => {
        const { pos } = partPose(build, p);
        const { explode } = getSocket(this.frameSpec!, p.socketId);
        return new Vector3(pos.x + explode[0] * t, pos.y + explode[1] * t + this.assembly.lift(t), pos.z + explode[2] * t);
      });
      const target = at.reduce((s, p) => s.add(p), new Vector3()).divideScalar(at.length);
      return { target, distance: (at.reduce((r, p) => Math.max(r, p.distanceTo(target)), 0) + 0.034) / half };
    }
    const y = 0.028 + 0.075 * t + (build.parts.some((p) => getSocket(this.frameSpec!, p.socketId).inverted) ? 0.03 + 0.045 * t : 0);
    return { target: new Vector3(0, y, 0), distance: (this.radius * (1 + t * 0.42) * 1.02) / half };
  }

  look(preset: CameraPreset, now = false): void {
    const [az, pol] = VIEWS[preset];
    const { target, distance } = this.subject();
    this.fly(new Spherical(distance, (pol * Math.PI) / 180, (az * Math.PI) / 180), target, now);
  }

  /** Same direction, distance adapted to the size of what is shown. */
  reframe(): void {
    const goal = this.flight?.toPos;
    const now = spherical.setFromVector3(v.copy(this.camera.position).sub(this.controls.target));
    const { target, distance } = this.subject();
    this.fly(new Spherical(distance, goal?.phi ?? now.phi, goal?.theta ?? now.theta), target);
  }

  private fly(to: Spherical, target: Vector3, now = false): void {
    if (now || this.calm.matches) {
      this.flight = null;
      this.controls.target.copy(target);
      this.camera.position.setFromSpherical(to).add(target);
      this.controls.update();
      this.invalidate();
      return;
    }
    const from = new Spherical().setFromVector3(v.copy(this.camera.position).sub(this.controls.target));
    // Shortest way round.
    to.theta = from.theta + Math.atan2(Math.sin(to.theta - from.theta), Math.cos(to.theta - from.theta));
    this.flight = { fromPos: from, toPos: to, fromTarget: this.controls.target.clone(), toTarget: target, t: 0 };
  }

  // ── Appearance ──────────────────────────────────────────────────────────────────────────────

  invalidate(): void {
    this.dirty = true;
  }

  /** Brings every helper in line with mode, selection and flags. */
  private dress(): void {
    const { build } = this;
    if (!build) return;
    const wiring = this.mode === 'wire';
    const kind = this.pending ? getComponent(this.pending).kind : this.selection && this.selection !== FRAME_NODE ? getComponent(findPart(build, this.selection)!.componentId).kind : null;
    const socket = this.selection && this.selection !== FRAME_NODE ? this.selection : null;
    const inside = kind !== null && INSIDE.has(kind) && !(kind === 'esc' && socket?.startsWith('esc:') && socket !== 'esc:stack');
    this.assembly.setXray(wiring, !wiring && inside);
    this.balance.group.visible = this.flags.balance;
    this.spin.group.visible = this.flags.spin && !wiring;
    this.pads.group.visible = wiring;
    this.labels.hidden = !this.flags.labels;
    this.attachBox(this.selectBox, this.selection);
    this.attachRail();
    this.lightPads();
    this.dirty = true;
    this.pointer.dirty = true;
  }

  private attachBox(box: Outline, id: string | null): void {
    const node = id ? this.assembly.nodes.get(id) : undefined;
    if (!node) {
      box.object.visible = false;
      return;
    }
    const f = this.frameSpec!;
    if (node.id === FRAME_NODE) box.set(bracketSegments(f.size, f.bottomPlate.y - f.bottomPlate.t, 0.003));
    else box.set(bracketSegments(node.spec.size));
    node.group.add(box.object);
  }

  private slidingPart(): PartInstance | undefined {
    const part = this.selection && this.build ? findPart(this.build, this.selection) : undefined;
    return part && getSocket(this.frameSpec!, part.socketId).slide ? part : undefined;
  }

  private attachRail(): void {
    const part = this.slidingPart();
    if (!part) {
      this.rail.object.visible = false;
      return;
    }
    const s = getSocket(this.frameSpec!, part.socketId);
    this.rail.set(railSegments(getComponent(part.componentId).size[0] / 2 + 0.006, s.position[1], s.position[2], MAX_SLIDE_M, part.config.slideM ?? 0));
  }

  private lightPads(): void {
    const lit = new Set<string>();
    if (this.selection) for (const p of this.pads.pads) if (p.ref.part === this.selection) lit.add(padKey(p.ref));
    const wire = this.build?.wires.find((x) => x.id === this.wire);
    if (wire) lit.add(padKey(wire.a)).add(padKey(wire.b));
    if (this.hovered?.kind === 'pad') lit.add(padKey(this.hovered.ref));
    if (this.from) lit.add(padKey(this.from));
    const drag = this.drag;
    const source = drag?.kind === 'rewire' ? drag.fixed : this.from;
    this.pads.emphasise(source && this.build ? padNet(this.build, source) : null, lit);
    this.pads.update(this.assembly.locate);
    this.dirty = true;
  }

  // ── Mounting places ─────────────────────────────────────────────────────────────────────────

  private placeMarkers(): void {
    for (const m of this.markers) m.node.removeFromParent();
    this.markers.length = 0;
    this.ghost.clear();
    this.ghost.visible = false;
    const { build, frameSpec: frame, pending } = this;
    this.dirty = true;
    if (!build || !frame || !pending) return;
    const spec = getComponent(pending);
    const { library } = this.host;
    for (const socket of frame.sockets) {
      if (socket.accepts !== spec.kind) continue;
      const { fit, reasons } = checkFit(build, pending, socket.id);
      const preview = placePart(build, pending, socket.id);
      const { pos, quat } = partPose(preview, findPart(preview, socket.id)!);
      const node = new Group();
      const size = clamp((Math.max(spec.size[0], spec.size[2]) / 2) * (spec.kind === 'prop' ? 0.5 : 0.85), 0.006, 0.042);
      const ring = new Mesh(this.ring, this.ringSkin[fit]);
      const disc = new Mesh(this.disc, this.discSkin[fit]);
      ring.renderOrder = 18;
      disc.renderOrder = 17;
      node.scale.setScalar(size);
      node.add(ring, disc);
      this.markerRoot.add(node);
      this.markers.push({ id: socket.id, fit, reasons, pos: new Vector3(pos.x, pos.y, pos.z), quat: new Quaternion(quat.x, quat.y, quat.z, quat.w), explode: new Vector3(...socket.explode), node });
    }
    const hand = spec.kind === 'prop' ? 'CCW' : undefined;
    const mesh = library.part(spec, hand ? { frame, hand } : { frame });
    const add = (parent: Group, at: Triple, pieces: (typeof mesh)['body']): void => {
      for (const p of pieces) {
        const m = new Mesh(p.geo, library.ghost.ok);
        m.position.set(...at);
        m.renderOrder = 16;
        parent.add(m);
      }
    };
    add(this.ghost, [0, 0, 0], mesh.body);
    for (const g of mesh.moving) add(this.ghost, g.pivot, g.pieces);
  }

  private nearestMarker(x: number, y: number, slop: number): Marker | null {
    let best: Marker | null = null;
    let score = slop;
    for (const m of this.markers) {
      const d = this.screenDistance(m.node.position, x, y);
      if (d < score) [best, score] = [m, d];
    }
    return best;
  }

  private showGhost(m: Marker | null): void {
    this.ghost.visible = m !== null;
    if (!m) return;
    this.ghost.position.copy(m.node.position);
    this.ghost.quaternion.copy(m.quat);
    const skin = this.host.library.ghost[m.fit];
    for (const c of this.ghost.children) (c as Mesh).material = skin;
  }

  /** A catalog card is dragged over the viewport. */
  dragOver(clientX: number, clientY: number): void {
    const r = this.host.canvas.getBoundingClientRect();
    this.pointer.x = clientX - r.left;
    this.pointer.y = clientY - r.top;
    this.pointer.inside = true;
    this.pointer.dragging = true;
    this.pointer.dirty = true;
  }

  dragLeave(): void {
    this.pointer.dragging = false;
    this.pointer.inside = false;
    this.pointer.dirty = true;
  }

  drop(clientX: number, clientY: number): void {
    this.dragOver(clientX, clientY);
    this.updateHover();
    this.pointer.dragging = false;
    this.tryPlace();
  }

  private tryPlace(): void {
    const h = this.hovered;
    if (h?.kind !== 'socket' || !this.pending) return;
    if (h.fit === 'bad') this.events.refuse(h.reasons);
    else this.events.place(this.pending, h.id);
  }

  // ── Picking ─────────────────────────────────────────────────────────────────────────────────

  private toScreen(p: Vector3, out: Vector3): Vector3 {
    out.copy(p).applyMatrix4(this.assembly.root.matrixWorld).project(this.camera);
    return out.set((out.x * 0.5 + 0.5) * this.width, (0.5 - out.y * 0.5) * this.height, out.z);
  }

  /** Where a mount, a part or a pad ("fc.M1") is on the canvas, in CSS pixels. Used by the end-to-end tests. */
  pointOf(id: string): { x: number; y: number } | null {
    const pad = this.pads.pads.find((p) => padKey(p.ref) === id);
    const marker = this.markers.find((m) => m.id === id);
    const node = this.assembly.nodes.get(id);
    const at = pad?.at ?? marker?.node.position ?? node?.group.position;
    if (!at) return null;
    this.toScreen(at, v);
    return { x: v.x, y: v.y };
  }

  private screenDistance(p: Vector3, x: number, y: number): number {
    this.toScreen(p, v);
    return v.z > 1 ? Infinity : Math.hypot(v.x - x, v.y - y);
  }

  private pickPad(x: number, y: number, slop: number): { ref: PadRef; net: PadNet; at: Vector3 } | null {
    let best: { ref: PadRef; net: PadNet; at: Vector3 } | null = null;
    let score = Infinity;
    for (const p of this.pads.pads) {
      const d = this.screenDistance(p.at, x, y);
      if (d > slop) continue;
      // Of two pads under the cursor the nearer one wins.
      const s = d + (w.copy(p.at).applyMatrix4(this.assembly.root.matrixWorld).distanceTo(this.camera.position) / this.radius) * 5;
      if (s < score) [best, score] = [p, s];
    }
    return best;
  }

  private pickWire(x: number, y: number, slop: number): string | null {
    let best: string | null = null;
    let score = slop;
    for (const r of this.assembly.harness.runs) {
      let px = 0;
      let py = 0;
      for (let i = 0; i < CENTRE_POINTS; i++) {
        this.toScreen(w.fromArray(r.centre, i * 3), v);
        if (i > 0 && v.z < 1) {
          const dx = v.x - px;
          const dy = v.y - py;
          const u = clamp(((x - px) * dx + (y - py) * dy) / Math.max(dx * dx + dy * dy, 1e-6), 0, 1);
          const d = Math.hypot(px + dx * u - x, py + dy * u - y);
          if (d < score) [best, score] = [r.wire.id, d];
        }
        px = v.x;
        py = v.y;
      }
    }
    return best;
  }

  private aim(x: number, y: number): void {
    this.ray.setFromCamera(new Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2), this.camera);
  }

  private pickPart(x: number, y: number): string | null {
    this.aim(x, y);
    let id: string | null = null;
    let near = Infinity;
    for (const node of this.assembly.nodes.values()) {
      if (this.mode === 'wire' && (node.id === FRAME_NODE || node.spec.kind === 'prop')) continue;
      const hit = this.ray.intersectObject(node.group, true).find((h) => h.object instanceof Mesh && h.object.userData.node === node.id);
      if (hit && hit.distance < near) [id, near] = [node.id, hit.distance];
    }
    return id;
  }

  private slop(px: number): number {
    return this.pointer.touch ? px * 1.8 : px;
  }

  private updateHover(): void {
    const { pointer: p } = this;
    p.dirty = false;
    let next: Hover | null = null;
    let cursor = '';
    const { canvas } = this.host;
    if (this.drag?.kind === 'slide') return;
    if (p.inside && !(p.down && !this.drag)) {
      if (this.pending) {
        const m = this.nearestMarker(p.x, p.y, this.slop(p.dragging ? 110 : 44));
        this.showGhost(m);
        if (m) {
          next = { kind: 'socket', id: m.id, fit: m.fit, reasons: m.reasons };
          cursor = m.fit === 'bad' ? 'not-allowed' : 'copy';
        }
      } else if (this.mode === 'wire') {
        const pad = this.pickPad(p.x, p.y, this.slop(13));
        if (pad) {
          next = { kind: 'pad', ref: pad.ref, net: pad.net };
          cursor = 'crosshair';
        } else if (!this.from && !this.drag) {
          const id = this.pickWire(p.x, p.y, this.slop(7));
          if (id) next = { kind: 'wire', id };
          cursor = id ? 'pointer' : '';
        }
      }
      if (!next && !this.pending && !this.from && !this.drag) {
        const id = this.pickPart(p.x, p.y);
        if (id) next = { kind: 'part', id };
        cursor = id ? (id === this.selection && this.slidingPart() ? 'ew-resize' : 'pointer') : '';
      }
    } else if (this.pending) this.showGhost(null);
    canvas.style.cursor = cursor;
    const before = this.hovered;
    const same = before?.kind === next?.kind && JSON.stringify(before) === JSON.stringify(next);
    this.hovered = next;
    if (!same) {
      this.attachBox(this.hoverBox, next?.kind === 'part' && next.id !== this.selection ? next.id : null);
      if (this.mode === 'wire') this.lightPads();
      this.dirty = true;
    }
    if (this.from || this.drag) this.dirty = true;
    this.events.hover(next, p.x, p.y);
  }

  // ── Pointer ─────────────────────────────────────────────────────────────────────────────────

  private track(e: PointerEvent): void {
    const r = this.host.canvas.getBoundingClientRect();
    this.pointer.x = e.clientX - r.left;
    this.pointer.y = e.clientY - r.top;
    this.pointer.touch = e.pointerType === 'touch';
    this.pointer.inside = true;
    this.pointer.dirty = true;
  }

  /** Position on the rail that lies closest to the pointer ray, metres along body z. */
  private railZ(id: string): number {
    this.aim(this.pointer.x, this.pointer.y);
    const node = this.assembly.nodes.get(id);
    if (!node) return 0;
    const { origin, direction: d } = this.ray.ray;
    const p = v.copy(node.group.position).applyMatrix4(this.assembly.root.matrixWorld);
    const denominator = Math.max(1 - d.z * d.z, 0.02);
    const r = w.copy(p).sub(origin);
    // Closest point of the line p + s·z to the ray.
    return p.z + (d.z * r.dot(d) - r.z) / denominator;
  }

  private readonly onDown = (e: PointerEvent): void => {
    if (e.button !== 0 || !e.isPrimary) return;
    this.flight = null;
    this.track(e);
    const p = this.pointer;
    p.down = true;
    p.downX = p.x;
    p.downY = p.y;
    const { build } = this;
    if (!build || this.pending) return;
    if (this.mode === 'wire') {
      const wire = build.wires.find((x) => x.id === this.wire);
      if (wire) {
        const ends = this.handles.map((h) => this.screenDistance(h.position, p.x, p.y));
        const end = ends[0]! <= ends[1]! ? 0 : 1;
        if (ends[end]! < this.slop(11)) this.drag = { kind: 'rewire', id: wire.id, end: end === 0 ? 'a' : 'b', fixed: end === 0 ? wire.b : wire.a };
      }
      const pad = this.drag ? null : this.pickPad(p.x, p.y, this.slop(13));
      if (pad && !this.from) this.drag = { kind: 'wire', from: pad.ref, moved: false };
    } else {
      const part = this.slidingPart();
      if (part && this.pickPart(p.x, p.y) === part.socketId) this.drag = { kind: 'slide', id: part.socketId, startSlide: part.config.slideM ?? 0, startZ: this.railZ(part.socketId) };
    }
    if (this.drag) {
      this.controls.enabled = false;
      this.host.canvas.setPointerCapture(e.pointerId);
      if (this.drag.kind !== 'slide') this.lightPads();
    }
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (!e.isPrimary) return;
    this.track(e);
    const { drag, pointer: p } = this;
    if (!drag) return;
    if (drag.kind === 'slide') {
      const mm = Math.round((drag.startSlide + this.railZ(drag.id) - drag.startZ) * 1000);
      this.events.slide(drag.id, clamp(mm / 1000, -MAX_SLIDE_M, MAX_SLIDE_M));
    } else if (drag.kind === 'wire' && !drag.moved && Math.hypot(p.x - p.downX, p.y - p.downY) > 5) {
      drag.moved = true;
      this.setFrom(drag.from);
    }
  };

  private readonly onUp = (e: PointerEvent): void => {
    if (!this.pointer.down) return;
    this.track(e);
    const p = this.pointer;
    p.down = false;
    const still = Math.hypot(p.x - p.downX, p.y - p.downY) <= 5;
    const { drag } = this;
    this.drag = null;
    this.controls.enabled = true;
    if (drag?.kind === 'slide' && !still) return;
    if (drag && drag.kind !== 'slide') {
      const pad = this.pickPad(p.x, p.y, this.slop(14));
      if (drag.kind === 'rewire') {
        if (pad && padKey(pad.ref) !== padKey(drag.fixed) && !still) this.events.rewire(drag.id, drag.end, pad.ref);
        this.lightPads();
        return;
      }
      if (drag.moved) {
        this.setFrom(null);
        if (pad && padKey(pad.ref) !== padKey(drag.from)) this.events.connect(drag.from, pad.ref);
        return;
      }
      // A click instead of a drag: the next click on a pad finishes the wire.
      this.setFrom(drag.from);
      return;
    }
    if (still) this.click();
  };

  private readonly onCancel = (): void => {
    this.pointer.down = false;
    this.cancel();
  };

  private readonly onLeave = (): void => {
    if (this.drag) return;
    this.pointer.inside = false;
    this.pointer.dirty = true;
  };

  private click(): void {
    this.updateHover();
    const h = this.hovered;
    if (this.pending) {
      if (h) this.tryPlace();
      return;
    }
    if (this.from) {
      const { from } = this;
      this.setFrom(null);
      if (h?.kind === 'pad' && padKey(h.ref) !== padKey(from)) this.events.connect(from, h.ref);
      return;
    }
    if (h?.kind === 'wire') this.events.selectWire(h.id);
    else this.events.select(h?.kind === 'part' ? h.id : null);
  }

  private setFrom(from: PadRef | null): void {
    if (from === this.from) return;
    this.from = from;
    this.events.drawing(from);
    this.lightPads();
  }

  // ── Drawing ─────────────────────────────────────────────────────────────────────────────────

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.build && this.host.stats.frames === 0) this.look('iso', true);
    this.dirty = true;
  }

  private followParts(): void {
    const t = this.assembly.explode;
    const prop = this.frameSpec!.sockets.find((s) => s.accepts === 'prop');
    if (prop) this.spin.group.position.set(...prop.explode).multiplyScalar(t);
    const part = this.slidingPart();
    if (part) this.rail.object.position.set(...getSocket(this.frameSpec!, part.socketId).explode).multiplyScalar(t);
    for (const m of this.markers) m.node.position.copy(m.pos).addScaledVector(m.explode, t);
    if (this.mode === 'wire') this.pads.update(this.assembly.locate);
    this.faultPoints.length = 0;
    for (const r of this.assembly.harness.runs) if (this.faultWires.has(r.wire.id)) this.faultPoints.push(r.a.pos, r.b.pos);
  }

  /** Bright copy of the selected wire with its two grips, and the loose wire that hangs on the cursor. */
  private drawWires(): void {
    const { drag } = this;
    const run = this.mode === 'wire' ? this.assembly.harness.runs.find((r) => r.wire.id === this.wire) : undefined;
    this.glowWire.visible = run !== undefined && drag?.kind !== 'rewire';
    for (const h of this.handles) h.visible = run !== undefined;
    if (run) {
      const gauge: Gauge = { radius: run.gauge.radius * (run.gauge.strands === 3 ? 2.6 : 1) + 0.00035, strands: 1 };
      this.glowTube.reserve(1);
      this.glowTube.write(0, run.a, run.b, gauge, run.jitter);
      this.glowTube.commit();
      this.handles[0].position.copy(run.a.pos);
      this.handles[1].position.copy(run.b.pos);
    }
    const start = drag?.kind === 'rewire' ? drag.fixed : this.from;
    this.rubberWire.visible = false;
    if (!start || !this.assembly.locate(start, this.loose[0])) return;
    const end = this.loose[1];
    const target = this.hovered?.kind === 'pad' ? this.hovered.ref : null;
    if (!target || padKey(target) === padKey(start) || !this.assembly.locate(target, end)) {
      // Free end: in the plane through the pad that faces the viewer.
      this.aim(this.pointer.x, this.pointer.y);
      const { root } = this.assembly;
      v.copy(this.loose[0].pos).applyMatrix4(root.matrixWorld);
      this.camera.getWorldDirection(w);
      const { origin, direction } = this.ray.ray;
      const depth = v.sub(origin).dot(w) / Math.max(direction.dot(w), 0.1);
      end.pos.copy(origin).addScaledVector(direction, depth).sub(root.position);
      end.dir.set(0, 0.4, 0);
    }
    this.rubberTube.reserve(1);
    this.rubberTube.write(0, this.loose[0], end, { radius: 0.0007, strands: 1 }, 0);
    this.rubberTube.commit();
    this.rubberWire.visible = true;
  }

  private readonly loose: readonly [CableEnd, CableEnd] = [cableEnd(), cableEnd()];

  private drawLabels(): void {
    const sites = this.frameSpec?.arms.length ?? 0;
    const box = this.labels;
    while (box.children.length > sites) box.lastChild!.remove();
    while (box.children.length < sites) {
      const s = document.createElement('span');
      s.className = 'absolute left-0 top-0 rounded-sm bg-ink-950/75 px-1 font-mono text-[11px] leading-4 text-ink-200';
      s.textContent = `M${box.children.length + 1}`;
      box.append(s);
    }
    for (let i = 0; i < sites; i++) {
      const el = box.children[i] as HTMLElement;
      const node = this.assembly.nodes.get(`motor:${i + 1}`);
      const [x, z] = this.frameSpec!.arms[i]!.tip;
      if (node) v.copy(node.group.position);
      else v.set(x, 0, z);
      v.y += 0.01;
      v.x += Math.sign(x) * 0.022;
      this.toScreen(v, w);
      el.style.transform = `translate(${(w.x - 9).toFixed(1)}px, ${(w.y - 8).toFixed(1)}px)`;
    }
  }

  frame(dt: number): boolean {
    if (!this.build) return false;
    const { flight } = this;
    if (flight) {
      flight.t = Math.min(1, flight.t + dt / 0.42);
      const k = 1 - (1 - flight.t) ** 3;
      const { fromPos: a, toPos: b } = flight;
      spherical.set(a.radius * (b.radius / a.radius) ** k, a.phi + (b.phi - a.phi) * k, a.theta + (b.theta - a.theta) * k).makeSafe();
      this.controls.target.lerpVectors(flight.fromTarget, flight.toTarget, k);
      this.camera.position.setFromSpherical(spherical).add(this.controls.target);
      if (flight.t === 1) this.flight = null;
      this.dirty = true;
    }
    this.controls.update(dt);
    const moved = this.assembly.update(dt);
    if (moved) {
      this.assembly.root.updateMatrixWorld(true);
      this.followParts();
    }
    if (this.pointer.dirty || (moved && this.pointer.inside)) this.updateHover();
    const sparking = this.faultPoints.length > 0 && !this.calm.matches;
    this.sparks.update(dt, sparking ? this.faultPoints : []);
    const pulsing = this.markers.length > 0 && !this.calm.matches;
    if (pulsing) {
      this.clock += dt;
      const s = 0.75 + 0.25 * Math.sin(this.clock * 5);
      this.ringSkin.ok.opacity = s;
      this.ringSkin.warn.opacity = s;
    }
    if (!this.dirty && !moved && !sparking && !pulsing) return false;
    this.dirty = false;
    this.drawWires();
    if (this.flags.labels) this.drawLabels();
    const { gl, post } = this.host;
    gl.shadowMap.needsUpdate = moved || gl.shadowMap.needsUpdate;
    post.begin();
    gl.setClearColor(CLEAR, 1);
    gl.render(this.stage.scene, this.camera);
    post.finish();
    return true;
  }

  dispose(): void {
    this.own.dispose();
  }
}

const CLEAR = new Color(0x14181a);
