import { Group, Mesh, Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { ComponentKind, ComponentSpec, FrameSpec } from '../catalog/types.ts';
import { getComponent, getFrame } from '../catalog/registry.ts';
import type { DroneBuild, PadRef } from '../workbench/build.ts';
import { getSocket } from '../workbench/build.ts';
import { LID_EXPLODE, footY, partPose } from '../workbench/pose.ts';
import type { CableEnd } from './cables.ts';
import { CableHarness, padExit } from './cables.ts';
import type { HardwareLibrary } from './hardwareLibrary.ts';
import { meshKey } from './hardware/index.ts';
import { gearKey } from './hardware/landingGear.ts';
import type { Mat, Piece } from './kit.ts';

export const FRAME_NODE = 'frame';

export interface PartNode {
  readonly id: string;
  readonly key: string;
  readonly spec: ComponentSpec;
  readonly group: Group;
  /** Pose in the closed drone: shown value and where it is heading. */
  readonly pos: Vector3;
  readonly quat: Quaternion;
  readonly toPos: Vector3;
  readonly toQuat: Quaternion;
  readonly explode: Vector3;
  /** Height above the seat while a freshly placed part settles, metres. */
  drop: number;
}

/** What turns into a glass hull while wiring, because it hides the electronics. */
const HULL = new Set<ComponentKind>(['frame', 'prop', 'battery', 'cargo']);

const approach = (dt: number, rate: number): number => 1 - Math.exp(-dt * rate);

/** The drone on the bench: one node per part, spring-loaded towards its mount, plus every cable. */
export class Assembly {
  readonly root = new Group();
  readonly nodes = new Map<string, PartNode>();
  readonly harness = new CableHarness();
  /** 0 assembled, 1 fully exploded; approaches `explodeTo`. */
  explode = 0;
  explodeTo = 0;
  reducedMotion = false;

  private readonly library: HardwareLibrary;
  private readonly cables: Mesh;
  private readonly lid = new Group();
  private readonly gear = new Group();
  private gearId = '';
  private frame: FrameSpec | null = null;
  private wires: DroneBuild['wires'] | null = null;
  private faults: ReadonlySet<string> = new Set();
  private belly = false;
  private foot = 0;
  private xray = false;
  private openLid = false;
  private stale = true;

  constructor(library: HardwareLibrary) {
    this.library = library;
    this.cables = new Mesh(this.harness.tubes.geometry, library.materials.plastic);
    this.cables.frustumCulled = false;
    this.cables.castShadow = true;
    this.root.add(this.cables, this.gear);
  }

  private add(parent: Object3D, id: string, pieces: readonly Piece[]): void {
    for (const p of pieces) {
      const m = new Mesh(p.geo, this.library.materials[p.mat]);
      m.castShadow = p.mat !== 'glass' && p.mat !== 'glow';
      m.receiveShadow = p.mat !== 'glow' && p.mat !== 'led';
      m.userData = { node: id, mat: p.mat };
      parent.add(m);
    }
  }

  private makeNode(id: string, key: string, spec: ComponentSpec, frame: FrameSpec, hand?: 'CW' | 'CCW'): PartNode {
    const group = new Group();
    const mesh = this.library.part(spec, hand ? { frame, hand } : { frame });
    this.add(group, id, mesh.body);
    for (const g of mesh.moving) {
      const sub = g.name === 'lid' ? this.lid : new Group();
      if (g.name === 'lid') sub.clear();
      sub.position.set(...g.pivot);
      this.add(sub, id, g.pieces);
      group.add(sub);
    }
    this.root.add(group);
    return { id, key, spec, group, pos: new Vector3(), quat: new Quaternion(), toPos: new Vector3(), toQuat: new Quaternion(), explode: new Vector3(), drop: 0 };
  }

  /** Brings the 3D drone in line with the build; untouched parts keep their nodes. */
  setBuild(build: DroneBuild, faults: ReadonlySet<string> = new Set()): void {
    const frame = getFrame(build.frameId);
    const fresh = this.frame === null;
    const newFrame = this.frame?.id !== frame.id;
    const seen = new Set<string>([FRAME_NODE]);
    if (newFrame) {
      this.nodes.get(FRAME_NODE)?.group.removeFromParent();
      this.nodes.set(FRAME_NODE, this.makeNode(FRAME_NODE, frame.id, frame, frame));
      this.frame = frame;
    }
    this.belly = false;
    for (const part of build.parts) {
      const spec = getComponent(part.componentId);
      const socket = getSocket(frame, part.socketId);
      const hand = spec.kind === 'prop' ? (part.config.hand ?? 'CCW') : undefined;
      const key = meshKey(spec, hand ? { frame, hand } : { frame });
      seen.add(part.socketId);
      this.belly ||= socket.inverted === true;
      const { pos, quat } = partPose(build, part);
      let node = this.nodes.get(part.socketId);
      const isNew = !node || node.key !== key;
      if (!node || isNew) {
        node?.group.removeFromParent();
        const drop = !fresh && !newFrame && !this.reducedMotion ? 0.03 : 0;
        node = this.makeNode(part.socketId, key, spec, frame, hand);
        node.drop = drop;
        this.nodes.set(part.socketId, node);
      }
      node.toPos.set(pos.x, pos.y, pos.z);
      node.toQuat.set(quat.x, quat.y, quat.z, quat.w);
      node.explode.set(...socket.explode);
      if (isNew || newFrame || this.reducedMotion) {
        node.pos.copy(node.toPos);
        node.quat.copy(node.toQuat);
      }
    }
    for (const [id, node] of this.nodes) {
      if (seen.has(id)) continue;
      node.group.removeFromParent();
      this.nodes.delete(id);
    }
    this.foot = footY(build);
    const gear = gearKey(build);
    if (gear !== this.gearId) {
      this.gearId = gear;
      this.gear.clear();
      this.add(this.gear, FRAME_NODE, this.library.gear(build));
    }
    // Moving a battery keeps the wire list; only real rewiring rebuilds the harness.
    const sameFaults = faults.size === this.faults.size && [...faults].every((f) => this.faults.has(f));
    if (this.wires !== build.wires || !sameFaults) {
      this.wires = build.wires;
      this.faults = faults;
      this.harness.setWires(build, faults);
    }
    this.dress();
    this.stale = true;
  }

  /** Glass hull for wiring; `lidOnly` just opens the top plate so that a mount inside the cage can be seen. */
  setXray(on: boolean, lidOnly = false): void {
    if (on === this.xray && lidOnly === this.openLid) return;
    this.xray = on;
    this.openLid = lidOnly;
    this.dress();
    this.stale = true;
  }

  private dress(): void {
    const paint = (o: Object3D, glass: boolean): void => {
      for (const c of o.children) {
        if (c instanceof Mesh && c.userData.mat) {
          const mat = c.userData.mat as Mat;
          c.material = glass ? this.library.xray : this.library.materials[mat];
          c.castShadow = !glass && mat !== 'glass' && mat !== 'glow';
        } else paint(c, glass || (c === this.lid && this.openLid));
      }
    };
    for (const node of this.nodes.values()) paint(node.group, this.xray && HULL.has(node.spec.kind));
    paint(this.gear, this.xray);
  }

  /** Advances every animation. Returns true while something still moves. */
  update(dt: number): boolean {
    let moving = this.stale;
    this.stale = false;
    if (this.explode !== this.explodeTo) {
      this.explode += (this.explodeTo - this.explode) * (this.reducedMotion ? 1 : approach(dt, 13));
      if (Math.abs(this.explodeTo - this.explode) < 5e-4) this.explode = this.explodeTo;
      moving = true;
    }
    const k = this.reducedMotion ? 1 : approach(dt, 22);
    for (const n of this.nodes.values()) {
      if (n.pos.distanceToSquared(n.toPos) > 1e-10 || n.quat.angleTo(n.toQuat) > 1e-4) {
        n.pos.lerp(n.toPos, k);
        n.quat.slerp(n.toQuat, k);
        moving = true;
      }
      if (n.drop > 0) {
        n.drop = n.drop < 2e-4 ? 0 : n.drop * (1 - approach(dt, 14));
        moving = true;
      }
    }
    if (!moving) return false;
    const t = this.explode;
    for (const n of this.nodes.values()) {
      n.group.position.copy(n.pos).addScaledVector(n.explode, t);
      n.group.position.y += n.drop;
      n.group.quaternion.copy(n.quat);
    }
    this.lid.position.set(LID_EXPLODE[0] * t, LID_EXPLODE[1] * t, LID_EXPLODE[2] * t);
    this.root.position.y = this.lift(t);
    this.harness.update(this.locate);
    return true;
  }

  /** Height of the drone's origin above the mat when exploded by `t`. */
  lift(t: number): number {
    return -this.foot + (this.belly ? 0.095 : 0.02) * t;
  }

  /** Current position of a pad in root space. */
  readonly locate = (ref: PadRef, out: CableEnd): boolean => {
    const node = this.nodes.get(ref.part);
    const pad = node?.spec.pads.find((p) => p.id === ref.pad);
    if (!node || !pad) return false;
    out.pos.set(...pad.pos).applyQuaternion(node.group.quaternion).add(node.group.position);
    padExit(node.spec, pad, out.dir).applyQuaternion(node.group.quaternion);
    return true;
  };

  dispose(): void {
    this.root.removeFromParent();
    this.nodes.clear();
    this.harness.dispose();
  }
}
