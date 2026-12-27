import { DEG, GRAVITY, Mat3, Vec3, clamp } from '../math/index.ts';
import type { EulerFrd } from '../math/index.ts';
import type { DroneModel } from './droneModel.ts';
import type { DronePhysics } from './dronePhysics.ts';

/** `clamp` holds the airframe rigidly, `roll` and `pitch` leave one axis free, `tether` leaves all three. */
export type RigMode = 'clamp' | 'roll' | 'pitch' | 'tether';

/** Mechanical stops of the seesaw and of the rings. */
export const SEESAW_LIMIT = 60 * DEG;
export const TETHER_LIMIT = 78 * DEG;
/** Damping of the bearings, relative to the inertia: motion dies out in about 25 s. */
const BEARING = 0.04;
/** Natural frequency, rad/s, with which a hand moves the drone. Critically damped. */
const HAND = 16;
/** Share of the speed that comes back from a mechanical stop. */
const BOUNCE = 0.25;

/**
 * A stand that carries the drone by a pivot in the middle of the frame, at the height of its centre of mass. The pivot
 * stays with the frame: slide the battery and the drone becomes nose-heavy on the stand, as it would in the air.
 */
export class TestRig {
  readonly mode: RigMode;
  /** The pivot in the world. */
  readonly anchor = new Vec3();
  /** The pivot from the body origin, body axes. */
  readonly pivot = new Vec3();
  /** Attitude the hand asks for. The clamp is always held, the other stands only while `held`. */
  readonly hand: EulerFrd = { roll: 0, pitch: 0, yaw: 0 };
  held = false;

  private angle = 0;
  private model: DroneModel | null = null;
  /** Centre of mass from the pivot, and the inertia about the pivot. */
  private readonly c = new Vec3();
  readonly inertia = new Mat3();
  readonly inertiaInv = new Mat3();
  private readonly weight = new Vec3();
  private readonly t = new Vec3();
  private readonly L = new Vec3();
  private readonly rate = new Vec3();
  private readonly k1 = new Vec3();
  private readonly k2 = new Vec3();
  private readonly k3 = new Vec3();
  private readonly k4 = new Vec3();
  private readonly euler: EulerFrd = { roll: 0, pitch: 0, yaw: 0 };

  constructor(mode: RigMode) {
    this.mode = mode;
  }

  /** Mounts a level drone with its frame centre above `at`. */
  mount(d: DronePhysics, at: { x: number; y: number; z: number }): void {
    this.anchor.set(at.x, at.y, at.z);
    this.pivot.set(0, d.model.com.y, 0);
    this.angle = 0;
    this.held = false;
    this.hand.roll = this.hand.pitch = this.hand.yaw = 0;
    this.fit(d.model);
    d.quat.identity();
    d.omega.set(0, 0, 0);
    this.place(d);
  }

  /** I_p = I + m (|c|² 1 − c cᵀ) */
  private fit(m: DroneModel): void {
    this.model = m;
    const c = this.c.subVectors(m.com, this.pivot);
    const I = this.inertia.copy(m.inertia).m;
    const cc = c.lengthSq();
    I[0]! += m.mass * (cc - c.x * c.x);
    I[4]! += m.mass * (cc - c.y * c.y);
    I[8]! += m.mass * (cc - c.z * c.z);
    I[1]! -= m.mass * c.x * c.y;
    I[3]! -= m.mass * c.x * c.y;
    I[2]! -= m.mass * c.x * c.z;
    I[6]! -= m.mass * c.x * c.z;
    I[5]! -= m.mass * c.y * c.z;
    I[7]! -= m.mass * c.y * c.z;
    this.inertiaInv.setInverse(this.inertia);
  }

  /** Position and speed of the centre of mass follow from attitude and rotation. */
  private place(d: DronePhysics): void {
    d.quat.rotate(this.c, d.pos).add(this.anchor);
    d.vel.crossVectors(d.omega, this.c);
    d.quat.rotate(d.vel, d.vel);
  }

  /**
   * One step on the stand. `force` (without weight) and `moment` about the centre of mass are in body axes, `momentum`
   * is that of the rotors. `moment` leaves as the torque about the pivot: what a load cell in the stand would show.
   */
  move(d: DronePhysics, dt: number, force: Vec3, moment: Vec3, momentum: Vec3): void {
    if (d.model !== this.model) this.fit(d.model);
    moment.add(this.t.crossVectors(this.c, force));
    d.quat.rotateInverse(this.weight.set(0, -GRAVITY * d.model.mass, 0), this.weight);
    const pull = this.t.crossVectors(this.c, this.weight);
    if (this.mode === 'roll' || this.mode === 'pitch') this.moveSeesaw(d, dt, moment, pull);
    else this.moveFree(d, dt, moment, pull, momentum);
    this.place(d);
  }

  private moveSeesaw(d: DronePhysics, dt: number, moment: Vec3, pull: Vec3): void {
    const roll = this.mode === 'roll';
    // Roll is a turn about −z, pitch about +x.
    let rate = roll ? -d.omega.z : d.omega.x;
    const before = rate;
    if (this.held) {
      const goal = clamp(roll ? this.hand.roll : this.hand.pitch, -SEESAW_LIMIT, SEESAW_LIMIT);
      rate += (HAND * HAND * (goal - this.angle) - 2 * HAND * rate) * dt;
    } else {
      const torque = roll ? -(moment.z + pull.z) : moment.x + pull.x;
      rate += (torque / this.inertia.get(roll ? 2 : 0, roll ? 2 : 0) - BEARING * rate) * dt;
    }
    this.angle += ((before + rate) / 2) * dt;
    if (Math.abs(this.angle) > SEESAW_LIMIT) {
      this.angle = Math.sign(this.angle) * SEESAW_LIMIT;
      if (rate * this.angle > 0) rate *= -BOUNCE;
    }
    if (roll) {
      d.omega.set(0, 0, -rate);
      d.quat.setEulerFrd(this.angle, 0, 0);
    } else {
      d.omega.set(rate, 0, 0);
      d.quat.setEulerFrd(0, this.angle, 0);
    }
  }

  private moveFree(d: DronePhysics, dt: number, moment: Vec3, pull: Vec3, momentum: Vec3): void {
    const { omega, quat } = d;
    const { rate, t } = this;
    rate.copy(omega);
    if (this.mode === 'clamp' || this.held) {
      // Rotation vector from here to the hand's attitude. The hand is stronger than any motor.
      const e = this.towardsHand(d);
      omega.scale(1 - 2 * HAND * dt).addScaled(e, HAND * HAND * dt);
    } else {
      const torque = this.weight.copy(moment).add(pull).addScaled(omega, -BEARING * this.inertia.get(1, 1));
      const { k1, k2, k3, k4 } = this;
      this.spinUp(rate, torque, momentum, k1);
      this.spinUp(t.copy(rate).addScaled(k1, dt / 2), torque, momentum, k2);
      this.spinUp(t.copy(rate).addScaled(k2, dt / 2), torque, momentum, k3);
      this.spinUp(t.copy(rate).addScaled(k3, dt), torque, momentum, k4);
      omega.addScaled(k1, dt / 6).addScaled(k2, dt / 3).addScaled(k3, dt / 3).addScaled(k4, dt / 6);
    }
    quat.integrateBodyRate(rate.add(omega).scale(0.5), dt);
    this.stop(d);
  }

  /** The rings end at a mechanical stop: whatever turns the drone further over comes back damped. */
  private stop(d: DronePhysics): void {
    const { t } = this;
    const up = d.quat.rotateInverse(t.set(0, 1, 0), t);
    const over = Math.acos(clamp(up.y, -1, 1)) - TETHER_LIMIT;
    if (over <= 0) return;
    // Horizontal axis, in body axes, that rights the drone.
    const s = Math.max(Math.sqrt(up.x * up.x + up.z * up.z), 1e-9);
    const righting = t.set(up.z / s, 0, -up.x / s);
    const speed = d.omega.dot(righting);
    if (speed < 0) d.omega.addScaled(righting, -(1 + BOUNCE) * speed);
    d.quat.integrateBodyRate(righting, over);
  }

  /** out = I_p⁻¹ (τ − ω × (I_p ω + h)) */
  private spinUp(w: Vec3, torque: Vec3, momentum: Vec3, out: Vec3): void {
    const L = this.inertia.transform(w, this.L).add(momentum);
    out.crossVectors(w, L).negate().add(torque);
    this.inertiaInv.transform(out, out);
  }

  /** Body-axes rotation vector that would bring the drone to the hand's attitude, taking the short way round. */
  private towardsHand(d: DronePhysics): Vec3 {
    const { hand } = this;
    const e = d.quat.toEulerFrd(this.euler);
    const dr = hand.roll - e.roll;
    const dp = hand.pitch - e.pitch;
    let dy = hand.yaw - e.yaw;
    dy -= Math.round(dy / (2 * Math.PI)) * 2 * Math.PI;
    // Euler rates to FRD body rates, then to body axes (y, −z, −x).
    const sr = Math.sin(e.roll);
    const cr = Math.cos(e.roll);
    const sp = Math.sin(e.pitch);
    const cp = Math.cos(e.pitch);
    const p = dr - sp * dy;
    const q = cr * dp + sr * cp * dy;
    const r = -sr * dp + cr * cp * dy;
    return this.t.set(q, -r, -p);
  }
}
