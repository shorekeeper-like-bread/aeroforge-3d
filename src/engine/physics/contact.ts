import type { Mat3 } from '../math/index.ts';
import { Quat, Vec3, len2 } from '../math/index.ts';
import type { Penetration } from './bvh.ts';
import type { Probe, ProbeKind } from './droneModel.ts';
import type { CollisionWorld } from './world.ts';
import { MOVER_STRIDE } from './world.ts';

const MAX_CONTACTS = 48;
const ITERATIONS = 10;
const SLOP = 0.0004;
/** Share of the remaining overlap removed each step. */
const PUSH = 0.25;
const RESTITUTION = 0.22;
const BOUNCE_SPEED = 0.35;
/** Duration a stiff carbon frame takes to exchange an impulse; turns impulses into peak forces. */
export const IMPACT_TIME = 0.004;

const FRICTION: Record<ProbeKind, number> = { foot: 0.75, body: 0.45, motor: 0.4, prop: 0.25, duct: 0.35 };

interface Contact {
  probe: number;
  /** Lever arm from the centre of mass, world axes. */
  r: Vec3;
  n: Vec3;
  t1: Vec3;
  t2: Vec3;
  depth: number;
  mu: number;
  massN: number;
  mass1: number;
  mass2: number;
  /** Target separation speed. */
  bounce: number;
  /** Impulse at which the part gives way, N·s. */
  limit: number;
  /** Arm that carries the part, or -1. */
  arm: number;
  /** Velocity of the surface: not zero on the roof of a bus. */
  vx: number;
  vz: number;
  jn: number;
  j1: number;
  j2: number;
}

export interface BodyState {
  readonly pos: Vec3;
  readonly quat: Quat;
  readonly vel: Vec3;
  /** Body axes. */
  readonly omega: Vec3;
}

/** Sequential-impulse solver for one rigid body against the static world and the traffic. */
export class ContactSolver {
  count = 0;
  /** Largest normal impulse on each probe in the last step, N·s. */
  readonly probeImpulse = new Float64Array(128);
  /** Sum of the normal impulses on all parts of each arm in the last step, N·s. */
  readonly armImpulse = new Float64Array(8);
  /** Total velocity change caused by contacts in the last step. */
  readonly deltaV = new Vec3();
  private readonly contacts: Contact[] = Array.from({ length: MAX_CONTACTS }, () => ({
    probe: 0, r: new Vec3(), n: new Vec3(), t1: new Vec3(), t2: new Vec3(), depth: 0, mu: 0, massN: 0, mass1: 0, mass2: 0, bounce: 0, limit: 0, arm: -1, vx: 0, vz: 0, jn: 0, j1: 0, j2: 0,
  }));
  private readonly near = new Int32Array(256);
  private readonly pen: Penetration = { depth: 0, nx: 0, ny: 0, nz: 0 };
  private readonly r = new Vec3();
  private readonly tmp = new Vec3();
  private readonly tmp2 = new Vec3();
  private readonly w = new Vec3();

  private push(probe: number, p: Probe, r: Vec3, nx: number, ny: number, nz: number, depth: number, mu: number, vx = 0, vz = 0): void {
    if (this.count >= MAX_CONTACTS) return;
    const c = this.contacts[this.count++]!;
    c.probe = probe;
    c.limit = p.limit;
    c.arm = p.index;
    c.vx = vx;
    c.vz = vz;
    c.r.copy(r);
    c.n.set(nx, ny, nz);
    if (Math.abs(nx) > 0.7) c.t1.set(-ny, nx, 0).normalize();
    else c.t1.set(0, nz, -ny).normalize();
    c.t2.crossVectors(c.n, c.t1);
    c.depth = depth;
    c.mu = mu;
    c.jn = c.j1 = c.j2 = 0;
  }

  /** Collects every touching probe. Returns the number of contacts. */
  detect(body: BodyState, probes: readonly Probe[], boundRadius: number, world: CollisionWorld): number {
    this.count = 0;
    const { pos, quat } = body;
    const b = boundRadius + 0.01;
    const n = world.overlap(pos.x - b, pos.y - b, pos.z - b, pos.x + b, pos.y + b, pos.z + b, this.near);
    const { movers } = world;
    const moving = movers ? movers.count : 0;
    if (n === 0 && moving === 0 && pos.y > b) return 0;
    const r = this.r;
    for (let i = 0; i < probes.length; i++) {
      const p = probes[i]!;
      quat.rotate(p.pos, r);
      const x = pos.x + r.x;
      const y = pos.y + r.y;
      const z = pos.z + r.z;
      const mu = FRICTION[p.kind];
      if (y < p.radius) this.push(i, p, r, 0, 1, 0, p.radius - y, mu);
      for (let k = 0; k < n; k++) {
        if (world.penetration(this.near[k]!, x, y, z, p.radius, this.pen)) this.push(i, p, r, this.pen.nx, this.pen.ny, this.pen.nz, this.pen.depth, mu);
      }
      for (let k = 0; k < moving; k++) {
        if (!world.touch(k, x, y, z, p.radius, this.pen)) continue;
        const o = k * MOVER_STRIDE;
        this.push(i, p, r, this.pen.nx, this.pen.ny, this.pen.nz, this.pen.depth, mu, movers!.boxes[o + 6]!, movers!.boxes[o + 7]!);
      }
    }
    return this.count;
  }

  /** Velocity of a contact point against the surface it touches, world axes; `w` is the angular velocity in world axes. */
  private pointVelocity(vel: Vec3, c: Contact, out: Vec3): Vec3 {
    out.crossVectors(this.w, c.r).add(vel);
    out.x -= c.vx;
    out.z -= c.vz;
    return out;
  }

  private effectiveMass(r: Vec3, dir: Vec3, invMass: number, quat: Quat, inertiaInv: Mat3): number {
    const a = this.tmp.crossVectors(r, dir);
    quat.rotateInverse(a, a);
    const x = a.x;
    const y = a.y;
    const z = a.z;
    inertiaInv.transform(a, a);
    return 1 / (invMass + a.x * x + a.y * y + a.z * z);
  }

  private applyImpulse(body: BodyState, r: Vec3, dir: Vec3, j: number, invMass: number, inertiaInv: Mat3): void {
    body.vel.addScaled(dir, j * invMass);
    const a = this.tmp.crossVectors(r, dir).scale(j);
    body.quat.rotateInverse(a, a);
    inertiaInv.transform(a, a);
    body.omega.add(a);
    body.quat.rotate(a, a);
    this.w.add(a);
  }

  /**
   * Resolves velocities. Call after `detect` with the predicted velocities. `armLimit` is the impulse at which an arm
   * breaks. A part that breaks has taken all it can: the rest of the momentum goes on to whatever hits next.
   */
  solve(body: BodyState, mass: number, inertiaInv: Mat3, armLimit = Infinity): void {
    const invMass = 1 / mass;
    const load = this.armImpulse;
    this.probeImpulse.fill(0);
    load.fill(0);
    this.deltaV.copy(body.vel);
    body.quat.rotate(body.omega, this.w);
    const v = this.tmp2;
    for (let i = 0; i < this.count; i++) {
      const c = this.contacts[i]!;
      c.massN = this.effectiveMass(c.r, c.n, invMass, body.quat, inertiaInv);
      c.mass1 = this.effectiveMass(c.r, c.t1, invMass, body.quat, inertiaInv);
      c.mass2 = this.effectiveMass(c.r, c.t2, invMass, body.quat, inertiaInv);
      const vn = this.pointVelocity(body.vel, c, v).dot(c.n);
      c.bounce = vn < -BOUNCE_SPEED ? -RESTITUTION * vn : 0;
    }
    for (let it = 0; it < ITERATIONS; it++) {
      for (let i = 0; i < this.count; i++) {
        const c = this.contacts[i]!;
        this.pointVelocity(body.vel, c, v);
        const want = c.jn + (c.bounce - v.dot(c.n)) * c.massN;
        const room = c.arm < 0 ? Infinity : Math.min(c.limit, armLimit - load[c.arm]! + c.jn);
        const jn = Math.max(0, Math.min(want, room));
        if (c.arm >= 0) load[c.arm]! += jn - c.jn;
        this.applyImpulse(body, c.r, c.n, jn - c.jn, invMass, inertiaInv);
        c.jn = jn;
        const limit = c.mu * c.jn;
        this.pointVelocity(body.vel, c, v);
        let a = c.j1 - v.dot(c.t1) * c.mass1;
        let b = c.j2 - v.dot(c.t2) * c.mass2;
        const l = len2(a, b);
        if (l > limit) {
          a *= limit / l;
          b *= limit / l;
        }
        this.applyImpulse(body, c.r, c.t1, a - c.j1, invMass, inertiaInv);
        this.applyImpulse(body, c.r, c.t2, b - c.j2, invMass, inertiaInv);
        c.j1 = a;
        c.j2 = b;
      }
    }
    for (let i = 0; i < this.count; i++) {
      const c = this.contacts[i]!;
      if (c.jn > this.probeImpulse[c.probe]!) this.probeImpulse[c.probe] = c.jn;
    }
    this.deltaV.negate().add(body.vel);
  }

  /** Moves the body out of whatever it overlaps, deepest contact per direction. */
  project(body: BodyState): void {
    const push = this.tmp2.set(0, 0, 0);
    for (let i = 0; i < this.count; i++) {
      const c = this.contacts[i]!;
      const need = (c.depth - SLOP) * (c.depth > 0.03 ? 1 : PUSH) - push.dot(c.n);
      if (need > 0) push.addScaled(c.n, need);
    }
    body.pos.add(push);
  }

  touching(kind: ProbeKind, probes: readonly Probe[]): boolean {
    for (let i = 0; i < this.count; i++) if (probes[this.contacts[i]!.probe]!.kind === kind) return true;
    return false;
  }
}
