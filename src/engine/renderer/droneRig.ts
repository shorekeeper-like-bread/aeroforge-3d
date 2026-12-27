import {
  BufferAttribute, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3,
} from 'three';
import type { BufferGeometry, Material } from 'three';
import { getComponent, getFrame, getSpec } from '../catalog/registry.ts';
import type { PropSpec, Rotation } from '../catalog/types.ts';
import type { DroneModel } from '../physics/droneModel.ts';
import { compileDrone } from '../physics/droneModel.ts';
import { computeMassProperties } from '../physics/massProperties.ts';
import { LOST_BATTERY, LOST_PAYLOAD, TEL } from '../sim/telemetry.ts';
import type { DroneBuild, Wire } from '../workbench/build.ts';
import { findPart } from '../workbench/build.ts';
import { partPose } from '../workbench/pose.ts';
import { bakeCables } from './cables.ts';
import { Disposer } from './disposer.ts';
import { armMesh, frameMesh } from './hardware/frameMesh.ts';
import { landingGear } from './hardware/landingGear.ts';
import { propStumps } from './hardware/propulsionMesh.ts';
import type { HardwareLibrary } from './hardwareLibrary.ts';
import type { Mat, Merged, Piece, Posed } from './kit.ts';
import { mergePieces } from './kit.ts';
import { BLADE_LIMIT, discGeometry, discMaterial, discStrength } from './rotorBlur.ts';

const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const IDENTITY = new Matrix4();
const TURN = Math.PI * 2;

interface Rotor {
  readonly index: number;
  /** Mounting face of the motor and of the propeller, body axes. */
  readonly motor: Matrix4;
  readonly prop: Matrix4 | null;
  readonly spin: 1 | -1;
  readonly spec: PropSpec | null;
  /** +1 when the propeller is made for the direction in which the motor turns. */
  readonly forward: 1 | -1;
  /** Angle of the first blade. */
  angle: number;
}

/** Equal moving parts, drawn together. */
interface Swarm {
  readonly meshes: InstancedMesh[];
  readonly rotors: readonly Rotor[];
}

interface DiscSwarm {
  readonly mesh: InstancedMesh;
  readonly rotor: InstancedBufferAttribute;
  readonly rotors: readonly Rotor[];
}

/** What a drone takes from the library. */
export type RigParts = Pick<HardwareLibrary, 'materials' | 'part' | 'setLed'>;

/** From the front of a camera to the entrance pupil: the lens must not see its own housing. */
const PUPIL_M = 0.003;

const m4 = new Matrix4();
const spinM = new Matrix4();
const v = new Vector3();

const group = <T>(items: readonly T[], key: (item: T) => string | null): Map<string, T[]> => {
  const out = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    if (k === null) continue;
    const list = out.get(k);
    if (list) list.push(it);
    else out.set(k, [it]);
  }
  return out;
};

/**
 * The drone while the simulation runs. Everything that never moves against the airframe is one mesh per material, the
 * rotors are instanced, and whatever breaks or falls off disappears from the index buffer. Pose, rotor speeds, damage
 * and lights come from the flight record.
 */
export class DroneRig {
  /** World space: holds the drone and whatever fell off. */
  readonly root = new Group();
  /** Body axes with the origin in the centre of the frame. Overlays and stands hang on here. */
  readonly body = new Group();
  readonly model: DroneModel;
  /** Highest point of the airframe with everything on it, body axes. */
  top = 0;

  private readonly library: RigParts;
  private readonly build: DroneBuild;
  private readonly own = new Disposer();
  /** Turns with the drone about its centre of mass. */
  private readonly frame = new Group();
  private readonly fixed: { readonly merged: Merged; readonly index: BufferAttribute; readonly full: Uint32Array }[] = [];
  private readonly hidden = new Set<string>();
  private readonly rotors: Rotor[] = [];
  private readonly turning: Swarm[] = [];
  private readonly blades: Swarm[] = [];
  private stumps: Swarm[] | null = null;
  private readonly discs: DiscSwarm[] = [];
  private readonly yoke = new Group();
  private readonly head = new Group();
  /** Sits in the lens and looks along −z. */
  private readonly lens = new Group();
  private readonly loose: Record<'parcel' | 'pack', Group | null> = { parcel: null, pack: null };
  private readonly centres = new Map<number, { x: number; y: number; z: number }>();
  private lost = -1;

  constructor(library: RigParts, build: DroneBuild) {
    this.library = library;
    this.build = build;
    this.model = compileDrone(build);
    this.root.add(this.frame);
    this.frame.add(this.body);
    this.assemble();
    this.mountRotors();
    this.damage(0);
  }

  // ── Construction ────────────────────────────────────────────────────────────────────────────

  private pose(socketId: string): Matrix4 {
    const { pos, quat } = partPose(this.build, findPart(this.build, socketId)!);
    return new Matrix4().compose(new Vector3(pos.x, pos.y, pos.z), new Quaternion(quat.x, quat.y, quat.z, quat.w), new Vector3(1, 1, 1));
  }

  /** What a part goes away with: its arm, or the battery. */
  private carrier(socketId: string): string | undefined {
    const [, n] = /^(?:motor|esc):(\d)$/.exec(socketId) ?? [];
    // The arm of a motor that was never mounted cannot be torn off.
    if (n) return findPart(this.build, `motor:${n}`) && `arm${Number(n) - 1}`;
    return socketId === 'battery' ? 'battery' : undefined;
  }

  private assemble(): void {
    const { build, library } = this;
    const frame = getFrame(build.frameId);
    const items: Posed[] = [];
    const add = (pieces: readonly Piece[], matrix: Matrix4, tag?: string): void => {
      for (const piece of pieces) items.push(tag === undefined ? { piece, matrix } : { piece, matrix, tag });
    };
    const shell = frameMesh(frame, false);
    add(shell.body, IDENTITY);
    for (const g of shell.moving) add(g.pieces, IDENTITY);
    frame.arms.forEach((_, i) => {
      add(armMesh(frame, i, false), IDENTITY, `arm${i}`);
      add(landingGear(build, i), IDENTITY, `arm${i}`);
      add(armMesh(frame, i, true), IDENTITY, `stump${i}`);
      this.hidden.add(`stump${i}`);
    });
    for (const part of build.parts) {
      const spec = getComponent(part.componentId);
      if (spec.kind === 'prop') continue;
      const at = this.pose(part.socketId);
      const mesh = library.part(spec, { frame });
      add(mesh.body, at, this.carrier(part.socketId));
      if (spec.kind === 'camera') {
        // The head of a gimbal turns about the middle of its lens; a fixed camera stands on its mounting face.
        this.lens.position.set(0, spec.gimbal ? 0 : spec.size[1] / 2, spec.gimbal ? -0.024 : -spec.size[2] / 2 - PUPIL_M);
        if (spec.gimbal) this.head.add(this.lens);
        else {
          const mount = new Group();
          at.decompose(mount.position, mount.quaternion, mount.scale);
          mount.add(this.lens);
          this.body.add(mount);
        }
      }
      for (const g of mesh.moving) {
        if (g.name === 'parcel') add(g.pieces, at.clone().multiply(m4.makeTranslation(...g.pivot)), 'parcel');
        else if (g.name === 'yoke' || g.name === 'head') {
          const seat = new Group();
          at.clone().multiply(m4.makeTranslation(...g.pivot)).decompose(seat.position, seat.quaternion, seat.scale);
          this.dress(this[g.name], g.pieces);
          seat.add(this[g.name]);
          this.body.add(seat);
        }
      }
    }
    // A wire leaves together with the part at its end.
    const owner = (w: Wire): string => this.carrier(w.a.part) ?? this.carrier(w.b.part) ?? '';
    for (const [tag, wires] of group(build.wires, owner)) add(bakeCables(build, wires), IDENTITY, tag || undefined);

    for (const merged of mergePieces(items)) {
      this.own.own(merged.geo);
      merged.geo.computeBoundingBox();
      this.top = Math.max(this.top, merged.geo.boundingBox!.max.y);
      const index = merged.geo.getIndex()!;
      this.fixed.push({ merged, index, full: (index.array as Uint32Array).slice() });
      this.body.add(this.mesh(merged.geo, merged.mat));
    }
    for (const tag of this.hidden) this.write(tag, false);
  }

  private mesh(geo: BufferGeometry, mat: Mat): Mesh {
    const m = new Mesh(geo, this.library.materials[mat]);
    m.castShadow = mat !== 'glass' && mat !== 'glow';
    m.receiveShadow = mat !== 'glow' && mat !== 'led';
    return m;
  }

  private dress(node: Group, pieces: readonly Piece[]): void {
    for (const p of pieces) node.add(this.mesh(p.geo, p.mat));
  }

  private mountRotors(): void {
    const { build, library, model } = this;
    const frame = getFrame(build.frameId);
    for (const site of model.sites) {
      if (!site.hasMotor) continue;
      const n = site.index + 1;
      const part = findPart(build, `prop:${n}`);
      const hand: Rotation = part?.config.hand ?? 'CCW';
      this.rotors.push({
        index: site.index, motor: this.pose(`motor:${n}`), prop: part ? this.pose(`prop:${n}`) : null, spin: site.spin,
        spec: part ? getSpec(part.componentId, 'prop') : null, forward: (hand === 'CCW') === site.spin > 0 ? 1 : -1, angle: site.index * 1.3,
      });
    }
    const hand = (r: Rotor): Rotation => (r.spin * r.forward > 0 ? 'CCW' : 'CW');
    const motorOf = (r: Rotor): string => findPart(build, `motor:${r.index + 1}`)!.componentId;
    // Bell and propeller hub turn as one body.
    for (const rotors of group(this.rotors, (r) => `${motorOf(r)}|${r.spec?.id}|${hand(r)}`).values()) {
      const r = rotors[0]!;
      const items: Posed[] = [];
      for (const g of library.part(getSpec(motorOf(r), 'motor'), { frame }).moving) for (const piece of g.pieces) items.push({ piece, matrix: IDENTITY });
      if (r.spec && r.prop) {
        const seat = r.motor.clone().invert().multiply(r.prop);
        for (const piece of library.part(r.spec, { frame, hand: hand(r) }).body) items.push({ piece, matrix: seat });
      }
      this.turning.push(this.swarm(mergePieces(items), rotors, true));
    }
    const withProp = group(this.rotors, (r) => r.spec && `${r.spec.id}|${hand(r)}`);
    for (const rotors of withProp.values()) this.blades.push(this.swarm(library.part(rotors[0]!.spec!, { frame, hand: hand(rotors[0]!) }).moving[0]!.pieces, rotors, false));
    const material = this.own.own(discMaterial());
    for (const rotors of group(this.rotors, (r) => r.spec && r.spec.id).values()) {
      const geo = this.own.own(discGeometry(rotors[0]!.spec!));
      const rotor = new InstancedBufferAttribute(new Float32Array(rotors.length * 4), 4);
      rotor.setUsage(DynamicDrawUsage);
      geo.setAttribute('iRotor', rotor);
      const mesh = this.instances(geo, material, rotors.length);
      mesh.renderOrder = 6;
      rotors.forEach((r, i) => mesh.setMatrixAt(i, r.prop!));
      this.discs.push({ mesh, rotor, rotors });
    }
  }

  private instances(geo: BufferGeometry, material: Material, count: number): InstancedMesh {
    const mesh = this.own.own(new InstancedMesh(geo, material, count));
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    this.body.add(mesh);
    return mesh;
  }

  private swarm(pieces: readonly Piece[], rotors: readonly Rotor[], mine: boolean): Swarm {
    return {
      rotors,
      meshes: pieces.map((p) => {
        if (mine) this.own.own(p.geo);
        const mesh = this.instances(p.geo, this.library.materials[p.mat], rotors.length);
        mesh.castShadow = mesh.receiveShadow = true;
        return mesh;
      }),
    };
  }

  // ── Damage ──────────────────────────────────────────────────────────────────────────────────

  /** Shows or hides a tagged part of the fixed meshes by rewriting its triangles. */
  private write(tag: string, on: boolean): void {
    for (const { merged, index, full } of this.fixed) {
      for (const [start, count] of merged.ranges.get(tag) ?? []) {
        const to = index.array as Uint32Array;
        if (on) to.set(full.subarray(start, start + count), start);
        else to.fill(0, start, start + count);
        index.addUpdateRange(start, count);
        index.needsUpdate = true;
      }
    }
  }

  private show(tag: string, on: boolean): void {
    if (on !== this.hidden.has(tag)) return;
    if (on) this.hidden.delete(tag);
    else this.hidden.add(tag);
    this.write(tag, on);
  }

  /** Brings the picture in line with what the drone has lost: `lost` as in the flight record. */
  private damage(lost: number): void {
    if (lost === this.lost) return;
    this.lost = lost;
    for (const r of this.rotors) {
      const gone = (lost & (256 << r.index)) !== 0;
      this.show(`arm${r.index}`, !gone);
      this.show(`stump${r.index}`, gone);
    }
    this.show('battery', !(lost & LOST_BATTERY));
    this.show('parcel', !(lost & LOST_PAYLOAD));
    if (!this.stumps && this.rotors.some((r) => r.spec && lost & (1 << r.index))) {
      this.stumps = [...group(this.rotors, (r) => r.spec && `${r.spec.id}|${r.spin * r.forward}`).values()].map((rotors) => {
        const r = rotors[0]!;
        return this.swarm(propStumps(r.spec!, r.spin * r.forward > 0 ? 'CCW' : 'CW'), rotors, true);
      });
    }
    const c = this.centre(lost);
    this.body.position.set(-c.x, -c.y, -c.z);
  }

  /** Centre of mass of what is left of the drone, body axes. */
  private centre(lost: number): { x: number; y: number; z: number } {
    let c = this.centres.get(lost);
    if (!c) {
      const detached = new Set<string>();
      for (let i = 0; i < 8; i++) {
        if (lost & (1 << i)) detached.add(`prop:${i + 1}`);
        // Without a motor from the start nothing has been torn off.
        if (lost & (256 << i) && findPart(this.build, `motor:${i + 1}`)) detached.add(`motor:${i + 1}`).add(`esc:${i + 1}`);
      }
      if (lost & LOST_BATTERY) detached.add('battery');
      const { com } = computeMassProperties(this.build, { detached, payloadReleased: (lost & LOST_PAYLOAD) !== 0 });
      c = { x: com.x, y: com.y, z: com.z };
      this.centres.set(lost, c);
    }
    return c;
  }

  /** The parcel or the battery on its own, built when it falls off for the first time. */
  private fallen(what: 'parcel' | 'pack'): Group | null {
    const known = this.loose[what];
    if (known) return known;
    const part = findPart(this.build, what === 'parcel' ? 'cargo' : 'battery');
    if (!part) return null;
    const spec = getComponent(part.componentId);
    const mesh = this.library.part(spec, { frame: getFrame(this.build.frameId) });
    const node = new Group();
    if (what === 'parcel') this.dress(node, mesh.moving[0]!.pieces);
    else {
      this.dress(node, mesh.body);
      for (const m of node.children) m.position.y = -spec.size[1] / 2;
    }
    this.root.add(node);
    this.loose[what] = node;
    return node;
  }

  private drop(what: 'parcel' | 'pack', rec: Float32Array, at: number): void {
    const out = Number.isFinite(rec[at]!);
    if (!out && !this.loose[what]) return;
    const node = this.fallen(what);
    if (!node) return;
    node.visible = out;
    if (!out) return;
    node.position.fromArray(rec, at);
    node.quaternion.fromArray(rec, at + 3);
  }

  // ── Motion ──────────────────────────────────────────────────────────────────────────────────

  /**
   * Shows one flight record. `dt` is the simulated time since the last one shown (negative when going back) and
   * `exposure` the simulated time the shutter stays open: that is what blurs the propellers.
   */
  update(rec: Float32Array, dt: number, exposure: number): void {
    this.damage(rec[TEL.lost]!);
    this.frame.position.fromArray(rec, TEL.pos);
    this.frame.quaternion.fromArray(rec, TEL.quat);
    for (const r of this.rotors) {
      const a = r.angle + r.spin * rec[TEL.rotor + r.index]! * dt;
      r.angle = a - Math.floor(a / TURN) * TURN;
    }
    const gone = (r: Rotor): boolean => (this.lost & (256 << r.index)) !== 0;
    const broken = (r: Rotor): boolean => (this.lost & (1 << r.index)) !== 0;
    const sweep = (r: Rotor): number => rec[TEL.rotor + r.index]! * exposure;
    for (const s of this.turning) this.turn(s, (r) => !gone(r), false);
    for (const s of this.blades) this.turn(s, (r) => !gone(r) && !broken(r) && sweep(r) < BLADE_LIMIT, true);
    if (this.stumps) for (const s of this.stumps) this.turn(s, (r) => !gone(r) && broken(r), true);
    for (const { mesh, rotor, rotors } of this.discs) {
      let any = false;
      rotors.forEach((r, i) => {
        const s = sweep(r);
        const strength = gone(r) || broken(r) ? 0 : discStrength(s);
        any ||= strength > 0;
        rotor.setXYZW(i, r.angle, r.spin * s, r.spec!.bladeCount * r.forward, strength);
      });
      mesh.visible = any;
      rotor.needsUpdate = any;
    }
    this.yoke.rotation.set(0, 0, -rec[TEL.gimbal + 1]!);
    this.head.rotation.set(rec[TEL.gimbal]!, 0, -rec[TEL.gimbal + 1]!, 'ZXY');
    this.drop('parcel', rec, TEL.parcel);
    this.drop('pack', rec, TEL.pack);
    this.library.setLed(rec[TEL.led]!, rec[TEL.led + 1]!, rec[TEL.led + 2]!);
  }

  private turn(s: Swarm, visible: (r: Rotor) => boolean, prop: boolean): void {
    let any = false;
    s.rotors.forEach((r, i) => {
      const on = visible(r);
      any ||= on;
      const m = on ? m4.multiplyMatrices(prop ? r.prop! : r.motor, spinM.makeRotationY(r.angle)) : HIDDEN;
      for (const mesh of s.meshes) mesh.setMatrixAt(i, m);
    });
    for (const mesh of s.meshes) {
      mesh.visible = any;
      mesh.instanceMatrix.needsUpdate = any;
    }
  }

  /** Top of the propeller hub (or of the bare motor) `index` in body axes. */
  hub(index: number, out = v): Vector3 {
    const { hub } = this.model.sites[index]!;
    return out.set(hub.x, hub.y, hub.z);
  }

  /** Place and direction of the lens in the world. False on a drone without a camera. */
  eye(pos: Vector3, quat: Quaternion): boolean {
    if (!this.lens.parent) return false;
    this.lens.updateWorldMatrix(true, false);
    this.lens.matrixWorld.decompose(pos, quat, v);
    return true;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.own.dispose();
  }
}
