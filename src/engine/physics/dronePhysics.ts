import { AIR_DENSITY, GRAVITY, Quat, Vec3, clamp } from '../math/index.ts';
import type { DroneBuild } from '../workbench/build.ts';
import { CUTOFF_V, loadedVoltage, openCircuitVoltage, packResistance } from './battery.ts';
import { ContactSolver, IMPACT_TIME } from './contact.ts';
import type { DroneModel, RotorSite } from './droneModel.ts';
import { compileDrone } from './droneModel.ts';
import type { RotorLoad } from './propulsion.ts';
import { H_FORCE_COEFF, motorCurrent, motorPower, rotorAero, steadySpeed } from './propulsion.ts';
import type { TestRig } from './testRig.ts';
import type { WindSample } from './urbanWind.ts';
import type { CollisionWorld } from './world.ts';

export const MAX_MOTORS = 8;
export const AMBIENT_C = 25;
/** DShot ESCs throttle back between these temperatures. A PWM ESC has no sensor and simply burns. */
const ESC_SOFT_C = 100;
const ESC_HARD_C = 130;
export const ESC_BURN_C = 150;
/** Command smoothing of an analogue PWM input. */
const PWM_LAG_S = 0.008;
/** Velocity change in one step that tears the battery strap or the payload magnet loose. */
const STRAP_LIMIT = 9;
const MAGNET_LIMIT = 5;
/** Share of its strength at which a part breaks. The contact solver never loads it with more than 1. */
const BROKEN = 0.999;
/** Advance ratio beyond which blade flapping saturates. */
const MAX_FLAP = 0.35;

export type DamageKind = 'prop' | 'arm' | 'battery' | 'payload' | 'esc';

export interface DamageEvent {
  kind: DamageKind;
  /** Motor index for props, arms and ESCs, else -1. */
  index: number;
}

const mend = (a: Float64Array, value: number): void => {
  for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i]!)) a[i] = value;
};

/** 6-DOF rigid body with its propulsion, battery and damage state. `step` allocates nothing. */
export class DronePhysics {
  model: DroneModel;
  readonly world: CollisionWorld;

  /** Centre of mass, world axes. */
  readonly pos = new Vec3();
  readonly quat = new Quat();
  readonly vel = new Vec3();
  /** Angular velocity, body axes. */
  readonly omega = new Vec3();
  /** Mean accelerations over the last step, contacts included: world axes and body axes. */
  readonly accel = new Vec3();
  readonly alpha = new Vec3();
  /** Velocity through the air, body axes. */
  readonly air = new Vec3();
  /** Test stand that carries the drone, or null when it flies. */
  rig: TestRig | null = null;
  /** Everything but weight and contacts in the last step: force along body up and the torque, body axes. */
  lift = 0;
  readonly torque = new Vec3();

  /** Per motor, index = motor number − 1. */
  readonly rotorSpeed = new Float64Array(MAX_MOTORS);
  readonly thrust = new Float64Array(MAX_MOTORS);
  readonly current = new Float64Array(MAX_MOTORS);
  readonly escTemp = new Float64Array(MAX_MOTORS).fill(AMBIENT_C);
  readonly propDamage = new Float64Array(MAX_MOTORS);
  /** 1 when the ESC burned out or was killed from the fault panel. */
  readonly escDead = new Uint8Array(MAX_MOTORS);

  busV = 0;
  busA = 0;
  usedAh = 0;
  /** 0 smooth, about 1 at full throttle with intact propellers, more with chipped ones. */
  vibration = 0;
  /** Output limit imposed by low-voltage protection. */
  cutoff = 1;
  /** Number of touching probes in the last step. */
  contacts = 0;
  /** Times the non-finite guard had to step in. Tests require this to stay zero. */
  nanTrips = 0;
  readonly events: DamageEvent[] = [];

  private readonly solver = new ContactSolver();
  private readonly duty = new Float64Array(MAX_MOTORS);
  private readonly cq = new Float64Array(MAX_MOTORS);
  private readonly spinUp = new Float64Array(MAX_MOTORS);
  private readonly target = new Float64Array(MAX_MOTORS);
  private readonly load: RotorLoad = { thrust: 0, cq: 0 };
  private readonly force = new Vec3();
  private readonly moment = new Vec3();
  private readonly momentum = new Vec3();
  private readonly t1 = new Vec3();
  private readonly t2 = new Vec3();
  private readonly k1 = new Vec3();
  private readonly k2 = new Vec3();
  private readonly k3 = new Vec3();
  private readonly k4 = new Vec3();
  private readonly oldPos = new Vec3();
  private readonly oldQuat = new Quat();
  private readonly oldVel = new Vec3();
  private readonly oldOmega = new Vec3();

  constructor(build: DroneBuild, world: CollisionWorld) {
    this.model = compileDrone(build);
    this.world = world;
    this.busV = this.openVoltage();
  }

  get soc(): number {
    const b = this.model.battery;
    return b ? 1 - (this.usedAh * 1000) / b.capacityMah : 0;
  }

  private openVoltage(): number {
    return this.model.battery ? openCircuitVoltage(this.model.battery, this.soc) : 0;
  }

  /** Puts a repaired, freshly charged drone on its feet at (x, y, z) facing `yaw` (clockwise from north). */
  respawn(x: number, y: number, z: number, yaw: number): void {
    this.model = compileDrone(this.model.build);
    this.quat.setEulerFrd(0, 0, yaw);
    this.pos.set(x, y + this.model.com.y - this.model.footY, z);
    this.quat.rotate(this.t1.set(this.model.com.x, 0, this.model.com.z), this.t1);
    this.pos.x += this.t1.x;
    this.pos.z += this.t1.z;
    this.vel.set(0, 0, 0);
    this.omega.set(0, 0, 0);
    this.accel.set(0, 0, 0);
    this.alpha.set(0, 0, 0);
    for (const a of [this.rotorSpeed, this.thrust, this.current, this.propDamage, this.duty, this.target, this.spinUp]) a.fill(0);
    this.escTemp.fill(AMBIENT_C);
    this.escDead.fill(0);
    this.usedAh = 0;
    this.busV = this.openVoltage();
    this.busA = 0;
    this.cutoff = 1;
    this.vibration = 0;
    this.contacts = 0;
    this.lift = 0;
    this.torque.set(0, 0, 0);
    this.events.length = 0;
  }

  /** World position of a point given in body axes from the body origin (not from the centre of mass). */
  bodyPoint(p: { x: number; y: number; z: number }, out: Vec3): Vec3 {
    const c = this.model.com;
    return this.quat.rotate(out.set(p.x - c.x, p.y - c.y, p.z - c.z), out).add(this.pos);
  }

  /** Rebuilds the numbers after losing parts. The state moves to the new centre of mass, a material point of what is left. */
  private lose(detached: readonly string[], payload = false): void {
    const old = this.model;
    this.model = compileDrone(old.build, {
      detached: new Set([...old.losses.detached, ...detached]),
      payloadReleased: old.losses.payloadReleased || payload,
    });
    const d = this.t1.subVectors(this.model.com, old.com);
    const w = this.t2.crossVectors(this.omega, d);
    this.pos.add(this.quat.rotate(d, d));
    this.vel.add(this.quat.rotate(w, w));
    if (!this.model.battery) {
      this.busV = 0;
      this.busA = 0;
    }
  }

  /** Opens the cargo magnet. Returns false when there is nothing to drop. */
  releasePayload(): boolean {
    if (this.model.losses.payloadReleased || !this.model.build.parts.some((p) => p.socketId === 'cargo')) return false;
    this.lose([], true);
    this.events.push({ kind: 'payload', index: -1 });
    return true;
  }

  /** Destroys one ESC. The motor coasts to a stop. */
  killMotor(index: number): void {
    if (!(index >= 0 && index < this.model.sites.length) || this.escDead[index]) return;
    this.escDead[index] = 1;
    this.events.push({ kind: 'esc', index });
  }

  /** Motor electrical load at bus voltage `v`. Fills `spinUp`, `current` and `target`; returns watts. */
  private motorLoad(v: number, dt: number): number {
    const sites = this.model.sites;
    let watts = 0;
    for (let i = 0; i < sites.length; i++) {
      const r = sites[i]!.rotor;
      if (!r) continue;
      const w = this.rotorSpeed[i]!;
      const q = this.cq[i]! * w * w;
      if (this.escDead[i] || v < 5) {
        // Freewheeling: only air and bearing drag slow the rotor.
        this.spinUp[i] = Math.max(-(q + r.ke * r.i0) / r.inertia, -w / dt);
        this.current[i] = 0;
        continue;
      }
      const goal = steadySpeed(r, this.cq[i]!, this.duty[i]! * v, this.target[i]! || w);
      this.target[i] = goal;
      const want = ((goal - w) * (1 - Math.exp(-dt / r.tau))) / dt;
      const alpha = clamp(want, -(r.ke * r.currentLimit + q) / r.inertia, Math.max(0, (r.ke * (r.currentLimit - r.i0) - q) / r.inertia));
      this.spinUp[i] = alpha;
      const amps = this.duty[i]! > 0 ? motorCurrent(r, q, alpha) : 0;
      this.current[i] = amps;
      watts += motorPower(r, w, amps);
    }
    return watts;
  }

  /** Solves bus voltage and motor load together. A one-step delay would oscillate with high-resistance packs. */
  private solveBus(dt: number, avionics: boolean): void {
    const b = this.model.battery;
    if (!b) {
      this.motorLoad(0, dt);
      return;
    }
    const soc = this.soc;
    const voc = openCircuitVoltage(b, soc);
    const r = packResistance(b, soc);
    const base = avionics ? this.model.avionicsW : 0;
    let v = this.busV > 5 ? this.busV : voc;
    let lastV = 0;
    let lastE = 0;
    let watts = 0;
    for (let k = 0; k < 6; k++) {
      watts = base + this.motorLoad(v, dt);
      const e = loadedVoltage(voc, r, watts) - v;
      if (Math.abs(e) < 1e-4) break;
      // The residual falls monotonically with v, so the secant step is safe; the first step is damped.
      const slope = k > 0 && Math.abs(v - lastV) > 1e-9 ? Math.min((e - lastE) / (v - lastV), -1) : -1.6;
      lastV = v;
      lastE = e;
      v = clamp(v - e / slope, voc * 0.4, voc);
    }
    this.busV = v;
    this.busA = watts / Math.max(v, 1);
    this.usedAh += (this.busA * dt) / 3600;
    const low = v / b.cells < CUTOFF_V[b.chemistry];
    this.cutoff = clamp(this.cutoff + dt * (low ? -0.5 : 0.15), 0.3, 1);
  }

  private updateDuty(i: number, site: RotorSite, pins: Float64Array, dt: number): void {
    const esc = site.esc;
    let u = site.pin > 0 && esc ? clamp(pins[site.pin - 1]!, 0, 1) : 0;
    if (!(u > 0)) u = 0; // also catches NaN
    if (esc?.protocol === 'DShot600') {
      const t = this.escTemp[i]!;
      if (t > ESC_SOFT_C) u *= 1 - 0.6 * clamp((t - ESC_SOFT_C) / (ESC_HARD_C - ESC_SOFT_C), 0, 1);
      this.duty[i] = u * this.cutoff;
    } else {
      this.duty[i]! += (u * this.cutoff - this.duty[i]!) * (1 - Math.exp(-dt / PWM_LAG_S));
      if (this.duty[i]! < 1e-3 && u === 0) this.duty[i] = 0;
    }
  }

  private heatEsc(i: number, site: RotorSite, airspeed: number, dt: number): void {
    const esc = site.esc;
    if (!esc) return;
    const amps = this.current[i]!;
    // An ESC on the arm sits in the wash of its own propeller.
    const wash = esc.pattern === 'arm' && site.rotor ? 0.6 * Math.sqrt(Math.max(0, this.thrust[i]!) / (2 * AIR_DENSITY * site.rotor.discArea)) : 0;
    const cooling = esc.coolingCoeff * (1 + 0.04 * (airspeed + wash));
    this.escTemp[i]! += ((amps * amps * esc.onResistanceOhm - cooling * (this.escTemp[i]! - AMBIENT_C)) / esc.thermalMass) * dt;
    if (this.escTemp[i]! > ESC_BURN_C && !this.escDead[i]) this.killMotor(i);
  }

  /** out = I⁻¹(τ − ω × (I ω + h)) */
  private eulerRate(w: Vec3, out: Vec3): Vec3 {
    const L = this.model.inertia.transform(w, this.t1).add(this.momentum);
    out.crossVectors(w, L).negate().add(this.moment);
    return this.model.inertiaInv.transform(out, out);
  }

  /**
   * Advances the airframe by `dt`. `pins` holds the FC motor outputs (index = pin − 1).
   * `avionics` is false while the flight controller has no supply.
   */
  step(dt: number, pins: Float64Array, wind: WindSample, avionics = true): void {
    const m = this.model;
    const { pos, quat, vel, omega, force, moment } = this;
    this.oldPos.copy(pos);
    this.oldQuat.copy(quat);
    this.oldVel.copy(vel);
    this.oldOmega.copy(omega);

    const air = this.air.subVectors(vel, wind.velocity);
    quat.rotateInverse(air, air);
    const airspeed = air.length();
    const down = quat.rotate(this.t2.set(0, -1, 0), this.t2);
    const swirl = wind.swirl;
    const wx = omega.x - swirl.x;
    const wy = omega.y - swirl.y;
    const wz = omega.z - swirl.z;
    force.set(0, 0, 0);
    moment.set(0, 0, 0);
    this.momentum.set(0, 0, 0);

    // ── Rotor aerodynamics at the current speed ───────────────────────────────────────────────
    const sites = m.sites;
    let shake = 0;
    for (let i = 0; i < sites.length; i++) {
      const s = sites[i]!;
      const r = s.rotor;
      if (!r) {
        this.rotorSpeed[i] = this.thrust[i] = this.current[i] = this.spinUp[i] = 0;
        continue;
      }
      this.updateDuty(i, s, pins, dt);
      const a = s.arm;
      const hx = air.x + wy * a.z - wz * a.y;
      const hy = air.y + wz * a.x - wx * a.z;
      const hz = air.z + wx * a.y - wy * a.x;
      const lateral = Math.sqrt(hx * hx + hz * hz);
      const w = this.rotorSpeed[i]!;
      let height = 1e3;
      if (s.hasProp && w > 50) {
        const p = quat.rotate(a, this.t1).add(pos);
        height = this.world.distance(p.x, p.y, p.z, down.x, down.y, down.z, 4 * r.radius);
      }
      rotorAero(r, w, hy, lateral, height, this.load);
      const chip = this.propDamage[i]!;
      const T = this.load.thrust * (1 - 0.35 * chip);
      this.thrust[i] = T;
      this.cq[i] = this.load.cq * (1 + 0.15 * chip);
      // Blade flapping and induced drag push against the in-plane velocity.
      const tip = Math.max(w * r.radius, 1);
      const h = lateral > 1e-6 ? (-H_FORCE_COEFF * Math.abs(T) * Math.min(lateral / tip, MAX_FLAP)) / lateral : 0;
      const fx = hx * h;
      const fz = hz * h;
      force.x += fx;
      force.y += T;
      force.z += fz;
      moment.x += a.y * fz - a.z * T;
      moment.y += a.z * fx - a.x * fz;
      moment.z += a.x * T - a.y * fx;
      const rel = (w * r.ke) / Math.max(this.busV, 8);
      shake += rel * rel * (1 + 9 * chip);
    }
    this.vibration = shake / Math.max(1, sites.length);

    // ── Electrical system, then motor reaction torque ─────────────────────────────────────────
    this.solveBus(dt, avionics);
    for (let i = 0; i < sites.length; i++) {
      const s = sites[i]!;
      const r = s.rotor;
      if (!r) continue;
      const w = this.rotorSpeed[i]!;
      moment.y -= s.spin * (this.cq[i]! * w * w + r.inertia * this.spinUp[i]!);
      this.momentum.y += s.spin * r.inertia * w;
      this.rotorSpeed[i] = Math.max(0, w + this.spinUp[i]! * dt);
      this.heatEsc(i, s, airspeed, dt);
    }

    // ── Airframe drag at the centre of pressure ───────────────────────────────────────────────
    const q = -0.5 * AIR_DENSITY * airspeed;
    const dx = q * m.cda.x * air.x;
    const dy = q * m.cda.y * air.y;
    const dz = q * m.cda.z * air.z;
    const cp = m.pressureCentre;
    force.x += dx;
    force.y += dy;
    force.z += dz;
    moment.x += cp.y * dz - cp.z * dy - m.spinDrag * omega.x * Math.abs(omega.x);
    moment.y += cp.z * dx - cp.x * dz - m.spinDrag * omega.y * Math.abs(omega.y);
    moment.z += cp.x * dy - cp.y * dx - m.spinDrag * omega.z * Math.abs(omega.z);

    this.lift = force.y;
    if (this.rig) {
      this.rig.move(this, dt, force, moment, this.momentum);
      this.contacts = 0;
    } else this.fly(dt, m);
    this.torque.copy(moment);
    this.accel.subVectors(vel, this.oldVel).scale(1 / dt);
    this.alpha.subVectors(omega, this.oldOmega).scale(1 / dt);

    if (!(pos.isFinite() && vel.isFinite() && omega.isFinite() && quat.isFinite() && Number.isFinite(this.busV))) this.recover();
    else if (this.contacts > 0) this.assessDamage(dt);
  }

  /** Free flight: turns the collected force and moment into motion and resolves contacts. */
  private fly(dt: number, m: DroneModel): void {
    const { quat, vel, omega, force, k1, k2, k3, k4, oldOmega } = this;
    quat.rotate(force, force);
    vel.addScaled(force, dt / m.mass);
    vel.y -= GRAVITY * dt;
    this.eulerRate(oldOmega, k1);
    this.eulerRate(this.t2.copy(oldOmega).addScaled(k1, dt / 2), k2);
    this.eulerRate(this.t2.copy(oldOmega).addScaled(k2, dt / 2), k3);
    this.eulerRate(this.t2.copy(oldOmega).addScaled(k3, dt), k4);
    omega.addScaled(k1, dt / 6).addScaled(k2, dt / 3).addScaled(k3, dt / 3).addScaled(k4, dt / 6);

    this.contacts = this.solver.detect(this, m.probes, m.boundRadius, this.world);
    if (this.contacts > 0) {
      this.solver.solve(this, m.mass, m.inertiaInv, m.frame.armStrengthN * IMPACT_TIME);
      this.advance(vel, dt);
      this.solver.project(this);
      quat.integrateBodyRate(omega, dt);
    } else {
      this.advance(this.t1.copy(this.oldVel).add(vel).scale(0.5), dt);
      quat.integrateBodyRate(this.t1.copy(oldOmega).add(omega).scale(0.5), dt);
    }
  }

  /** Moves the centre of mass, stopping at the first surface so that fast impacts cannot tunnel through thin walls. */
  private advance(v: Vec3, dt: number): void {
    const speed = v.length();
    let travel = speed * dt;
    if (speed > 5) {
      const p = this.pos;
      const hit = this.world.distance(p.x, p.y, p.z, v.x / speed, v.y / speed, v.z / speed, travel + 0.01);
      travel = Math.min(travel, Math.max(0, hit - 0.01));
    }
    if (speed > 0) this.pos.addScaled(v, travel / speed);
  }

  /** Last line of defence: back to the last good pose at rest, and nothing non-finite survives anywhere. */
  private recover(): void {
    this.nanTrips++;
    this.pos.copy(this.oldPos);
    this.quat.copy(this.oldQuat).normalize();
    if (!this.pos.isFinite()) this.pos.set(0, 1, 0);
    if (!this.quat.isFinite()) this.quat.identity();
    this.vel.set(0, 0, 0);
    this.omega.set(0, 0, 0);
    this.accel.set(0, 0, 0);
    this.alpha.set(0, 0, 0);
    for (const a of [this.rotorSpeed, this.thrust, this.current, this.propDamage, this.duty, this.target, this.spinUp, this.cq]) mend(a, 0);
    mend(this.escTemp, AMBIENT_C);
    if (!Number.isFinite(this.usedAh)) this.usedAh = 0;
    if (!Number.isFinite(this.cutoff)) this.cutoff = 1;
    if (!Number.isFinite(this.vibration)) this.vibration = 0;
    if (!Number.isFinite(this.busV + this.busA)) {
      this.busV = this.openVoltage();
      this.busA = 0;
    }
  }

  private assessDamage(dt: number): void {
    const m = this.model;
    let lost: string[] | null = null;
    const { probeImpulse, armImpulse, deltaV } = this.solver;
    for (let k = 0; k < m.probes.length; k++) {
      const { kind, index } = m.probes[k]!;
      const j = probeImpulse[k]!;
      if (kind !== 'prop' || j === 0) continue;
      const site = m.sites[index]!;
      let d = this.propDamage[index]!;
      if (d >= 1) continue;
      const ratio = j / IMPACT_TIME / site.propDurabilityN;
      if (ratio > 0.3) d += (ratio - 0.3) * 0.6;
      // A spinning blade that touches anything grinds itself away.
      const tip = this.rotorSpeed[index]! * (site.rotor?.radius ?? 0);
      if (tip > 15) d += (dt * tip) / 25;
      if (ratio > BROKEN) d = 1;
      this.propDamage[index] = Math.min(d, 1);
      if (d >= 1) {
        (lost ??= []).push(`prop:${index + 1}`);
        this.events.push({ kind: 'prop', index });
      }
    }
    for (let i = 0; i < m.sites.length; i++) {
      if (armImpulse[i]! / IMPACT_TIME < BROKEN * m.frame.armStrengthN || !m.sites[i]!.hasMotor) continue;
      // The arm breaks near its root and takes everything on it along, also an ESC that serves another motor.
      (lost ??= []).push(`motor:${i + 1}`, `prop:${i + 1}`, `esc:${i + 1}`);
      this.propDamage[i] = 1;
      this.events.push({ kind: 'arm', index: i });
    }
    const jolt = deltaV.length();
    if (jolt > STRAP_LIMIT && m.battery) {
      (lost ??= []).push('battery');
      this.events.push({ kind: 'battery', index: -1 });
    }
    const drop = jolt > MAGNET_LIMIT && !m.losses.payloadReleased && m.build.parts.some((p) => p.socketId === 'cargo');
    if (drop) this.events.push({ kind: 'payload', index: -1 });
    if (lost || drop) this.lose(lost ?? [], drop);
  }
}

