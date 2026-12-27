import { getComponent, getSpec } from '../catalog/registry.ts';
import { IN, MAX_PINS, OUT, clearOutputs, resetPins } from '../firmware/fcFrame.ts';
import type { MissionInfo } from '../firmware/hardwareInfo.ts';
import type { FcLink, TickResult } from '../firmware/link.ts';
import type { ResetReason } from '../firmware/runtime.ts';
import { DEG, GRAVITY, Quat, Vec3, clamp, len2, len3 } from '../math/index.ts';
import type { EulerFrd } from '../math/index.ts';
import type { DamageKind } from '../physics/dronePhysics.ts';
import { DronePhysics } from '../physics/dronePhysics.ts';
import { FreeBody } from '../physics/freeBody.ts';
import type { Sticks } from '../physics/radio.ts';
import { RadioLink, neutralSticks } from '../physics/radio.ts';
import { SensorSim } from '../physics/sensorSim.ts';
import type { RigMode } from '../physics/testRig.ts';
import { TestRig } from '../physics/testRig.ts';
import type { WindSettings } from '../physics/urbanWind.ts';
import { UrbanWind } from '../physics/urbanWind.ts';
import type { CollisionWorld } from '../physics/world.ts';
import { auditBuild } from '../workbench/audit.ts';
import type { DroneBuild } from '../workbench/build.ts';
import { findPart } from '../workbench/build.ts';
import { partPose } from '../workbench/pose.ts';
import type { FcPhase } from './telemetry.ts';
import { FC_PHASES, LOST_BATTERY, LOST_PAYLOAD, TEL } from './telemetry.ts';

export const DT = 0.002;
/** Simulated time a flight controller needs from reset to its first loop. Motors stand still meanwhile. */
export const BOOT_TIME_S = 0.75;
/** A program that crashes this often within a second of booting is not started again. */
const MAX_FAST_CRASHES = 5;
/** The FC supply must exceed the brown-out level by this much before it starts again. */
const BROWNOUT_HYSTERESIS_V = 0.6;
const ARM_MAX_THROTTLE = 0.05;
const ARM_MAX_TILT = 25 * DEG;
const GIMBAL_RATE = 4;
/** Height of a test stand above the pad. */
export const RIG_HEIGHT_M = 1.1;

/** Why arming was refused. */
export type ArmBlock = 'BUILD' | 'POWER' | 'SWITCH' | 'BOOTING' | 'LINK' | 'THROTTLE' | 'ANGLE';

export type SimEvent =
  | { kind: 'armed' | 'disarmed' | 'halted' }
  | { kind: 'refused'; why: ArmBlock }
  | { kind: 'boot'; count: number }
  | { kind: 'reset'; reason: ResetReason }
  | { kind: 'damage'; what: DamageKind; index: number }
  | { kind: 'released' }
  | { kind: 'delivered'; zone: string; missM: number; speed: number }
  | { kind: 'missed'; speed: number };

export interface SessionOptions {
  build: DroneBuild;
  world: CollisionWorld;
  /** World position of the pad surface. The drone always starts facing north. */
  home: { x: number; y: number; z: number };
  mission: MissionInfo;
  seed: number;
  wind: WindSettings;
  link: FcLink;
  /** Mounts the drone on a test stand instead of putting it on the pad. */
  rig?: RigMode;
}

/**
 * One drone in one world. Advances everything in fixed 2 ms steps and knows nothing about threads or wall-clock time.
 */
export class SimSession {
  readonly drone: DronePhysics;
  readonly wind: UrbanWind;
  readonly sensors: SensorSim;
  readonly radio: RadioLink;
  readonly parcel: FreeBody;
  readonly pack: FreeBody;
  readonly sticks: Sticks = neutralSticks();
  onEvent: (e: SimEvent) => void = () => {};

  /** Steps since the session started. Keeps counting through respawns. */
  tick = 0;
  phase: FcPhase = 'off';
  armed = false;
  bootCount = 0;
  readonly pins = new Float64Array(MAX_PINS);
  readonly gimbal = { pitch: 0, roll: 0 };
  /** Outputs of the motor sliders. They reach the pins only while the drone is disarmed, and every restart clears them. */
  readonly motorTest = new Float64Array(MAX_PINS);

  private readonly home: Vec3;
  private readonly mission: MissionInfo;
  private readonly ready: boolean;
  private link: FcLink;
  private f: Float64Array;
  private reason: ResetReason = 'POWER_ON';
  private bootTimer = 0;
  private uptime = 0;
  private overrun = 0;
  private fastCrashes = 0;
  /** Armed when the reset hit: motors come back without the pilot. */
  private hot = false;
  /** One refusal per flick of the switch. */
  private refused = false;
  /** The arm switch has not been seen off since power-on: nobody wants a drone that starts by itself after flashing. */
  private stale = true;
  /** The verdict on the current parcel is out. */
  private judged = true;
  private grabbed = false;
  private readonly euler: EulerFrd = { roll: 0, pitch: 0, yaw: 0 };
  private readonly t = new Vec3();

  constructor(o: SessionOptions) {
    this.drone = new DronePhysics(o.build, o.world);
    this.wind = new UrbanWind(o.world, o.seed, o.wind);
    this.sensors = new SensorSim(o.world, o.seed ^ 0x5bd1e995, o.home);
    this.radio = new RadioLink(o.world, { x: o.home.x, y: o.home.y + 1.7, z: o.home.z + 4 });
    this.parcel = new FreeBody(o.world);
    this.pack = new FreeBody(o.world);
    this.home = Vec3.from(o.home);
    this.mission = o.mission;
    this.ready = auditBuild(o.build).ready;
    this.link = o.link;
    this.f = o.link.frame;
    if (o.rig) this.drone.rig = new TestRig(o.rig);
    this.respawn();
  }

  /** Moves the drone to another stand and switches it off and on again. */
  setRig(mode: RigMode): void {
    this.drone.rig = new TestRig(mode);
    this.respawn();
  }

  /** Takes the drone on the stand by hand and turns it to an attitude. */
  grab(roll: number, pitch: number, yaw: number): void {
    const { rig } = this.drone;
    if (!rig || !Number.isFinite(roll + pitch + yaw)) return;
    rig.hand.roll = roll;
    rig.hand.pitch = pitch;
    rig.hand.yaw = yaw;
    this.grabbed = true;
  }

  letGo(): void {
    this.grabbed = false;
  }

  /** Hits the airframe: it gains `rate` rad/s about the roll (0), pitch (1) or yaw (2) axis at once. */
  knock(axis: 0 | 1 | 2, rate: number): void {
    const { omega } = this.drone;
    if (axis === 0) omega.z -= rate;
    else if (axis === 1) omega.x += rate;
    else omega.y -= rate;
  }

  /** True attitude after the last step. The object is reused. */
  attitude(): Readonly<EulerFrd> {
    return this.drone.quat.toEulerFrd(this.euler);
  }

  /** Attitude the firmware is aiming for: roll (0), pitch (1) or yaw (2). */
  setpoint(axis: 0 | 1 | 2): number {
    return this.f[OUT.setpoint + axis]!;
  }

  get time(): number {
    return this.tick * DT;
  }

  private get powered(): boolean {
    const { drone } = this;
    const { model } = drone;
    if (!model.battery || !model.fc || !model.circuit.powered.fc) return false;
    return drone.busV > model.brownoutV + (this.phase === 'off' ? BROWNOUT_HYSTERESIS_V : 0);
  }

  /** Repaired drone, full battery, on the pad, everything switched off and on again. Wind and faults stay as they are. */
  respawn(): void {
    const { drone, home, f } = this;
    drone.respawn(home.x, home.y, home.z, 0);
    drone.rig?.mount(drone, { x: home.x, y: home.y + RIG_HEIGHT_M, z: home.z });
    this.grabbed = false;
    this.wind.reset();
    this.sensors.powerOn();
    this.radio.reset();
    this.parcel.active = this.pack.active = false;
    f.fill(0);
    this.sticks.arm = false;
    this.sticks.throttle = 0;
    this.gimbal.pitch = this.gimbal.roll = 0;
    this.powerCycle();
  }

  private powerCycle(): void {
    clearOutputs(this.f);
    this.link.halt();
    if (this.armed) this.onEvent({ kind: 'disarmed' });
    this.armed = this.hot = this.refused = false;
    this.stale = true;
    this.motorTest.fill(0);
    this.phase = 'off';
    this.bootCount = 0;
    this.fastCrashes = 0;
    this.reason = 'POWER_ON';
  }

  /** Newly flashed firmware. The flight controller restarts, wherever the drone is. */
  flash(link: FcLink): void {
    link.frame.set(this.f);
    this.link = link;
    this.f = link.frame;
    this.powerCycle();
  }

  /** One physics step. Returns a promise only when the flight controller answers asynchronously. */
  advance(): void | Promise<void> {
    const { drone, f } = this;
    const { time } = this;
    f[IN.time] = time;
    drone.world.movers?.update(time, drone.pos.x, drone.pos.y, drone.pos.z);
    this.wind.update(DT, drone.pos);
    this.sensors.update(drone, time, DT, f);
    this.radio.update(time, DT, drone.model, drone.pos, this.sticks, this.powered, f);
    if (this.supervise()) {
      this.bootCount++;
      const r = this.link.boot(this.reason, this.bootCount);
      if (typeof r !== 'string') {
        return r.then((x) => {
          this.booted(x);
          return this.runFirmware(0);
        });
      }
      this.booted(r);
    }
    return this.runFirmware(0);
  }

  private runFirmware(from: number): void | Promise<void> {
    const n = (this.drone.model.fc?.loopHz ?? 500) * DT;
    const { f } = this;
    for (let k = from; k < n && this.phase === 'running'; k++) {
      f[IN.dt] = DT / n;
      this.sensors.imu(this.drone, (k + 1) / n, f);
      // A sample is new only once, also on boards that loop twice per step.
      if (k > 0) f[IN.baroFresh] = f[IN.gpsFresh] = f[IN.lidarFresh] = 0;
      const r = this.link.tick();
      if (typeof r !== 'string') {
        return r.then((x) => {
          this.ticked(x);
          return this.runFirmware(k + 1);
        });
      }
      this.ticked(r);
    }
    this.finish();
  }

  // ── Flight controller supervision ───────────────────────────────────────────────────────────

  /** Supply, boot timer and arming. Returns true when the program must be started now. */
  private supervise(): boolean {
    if (!this.powered) {
      if (this.phase !== 'off') {
        this.reset('BROWNOUT');
        this.phase = 'off';
      }
      return false;
    }
    if (this.phase === 'off') {
      this.phase = 'booting';
      this.bootTimer = BOOT_TIME_S;
    }
    if (this.phase === 'booting') {
      this.bootTimer -= DT;
      if (this.bootTimer <= 0) return true;
    }
    this.arming();
    return false;
  }

  private booted(r: TickResult): void {
    this.uptime = 0;
    this.overrun = 0;
    if (r === 'ok') {
      this.phase = 'running';
      this.onEvent({ kind: 'boot', count: this.bootCount });
      this.arming();
    } else this.reset(r === 'hang' ? 'WATCHDOG' : 'EXCEPTION');
  }

  private ticked(r: TickResult): void {
    this.uptime += this.f[IN.dt]!;
    if (r !== 'ok') return this.reset(r === 'hang' ? 'WATCHDOG' : 'EXCEPTION');
    // Leaky bucket: one slow tick is a hiccup of the host computer, a series of them is slow firmware.
    const slow = this.f[OUT.loopMs]! > this.drone.model.fc!.watchdogMs;
    this.overrun = slow ? this.overrun + 1 : Math.max(0, this.overrun - 0.25);
    if (this.overrun >= 4) this.reset('WATCHDOG');
  }

  private reset(reason: ResetReason): void {
    resetPins(this.f);
    this.link.halt();
    this.hot ||= this.armed;
    this.armed = false;
    this.motorTest.fill(0);
    this.f[IN.rcArmed] = 0;
    this.reason = reason;
    this.phase = 'booting';
    this.bootTimer = BOOT_TIME_S;
    if (reason !== 'BROWNOUT') {
      this.fastCrashes = this.uptime < 1 ? this.fastCrashes + 1 : 1;
      if (this.fastCrashes >= MAX_FAST_CRASHES) this.phase = 'halted';
    }
    this.uptime = 0;
    this.onEvent({ kind: 'reset', reason });
    if (this.phase === 'halted') this.onEvent({ kind: 'halted' });
  }

  /** What keeps the drone from arming right now, or null. */
  armBlock(): ArmBlock | null {
    const { f, drone } = this;
    if (!this.ready) return 'BUILD';
    if (!this.powered) return 'POWER';
    if (this.stale) return 'SWITCH';
    if (this.phase !== 'running') return 'BOOTING';
    if (f[IN.rcLink] !== 1) return 'LINK';
    if (f[IN.rc]! > ARM_MAX_THROTTLE) return 'THROTTLE';
    const up = drone.quat.rotate(this.t.set(0, 1, 0), this.t).y;
    return up < Math.cos(ARM_MAX_TILT) ? 'ANGLE' : null;
  }

  private arming(): void {
    if (!this.radio.armSwitch) {
      this.hot = this.refused = this.stale = false;
      if (this.armed) {
        this.armed = false;
        this.onEvent({ kind: 'disarmed' });
      }
    } else if (!this.armed && !this.refused) {
      if (this.hot) {
        if (this.phase !== 'running') return;
        this.hot = false;
        this.armed = true;
        this.motorTest.fill(0);
      } else {
        const why = this.armBlock();
        if (why) {
          this.refused = true;
          this.onEvent({ kind: 'refused', why });
        } else {
          this.armed = true;
          // Otherwise the sliders would take over again right after disarming.
          this.motorTest.fill(0);
          this.onEvent({ kind: 'armed' });
        }
      }
    }
    this.f[IN.rcArmed] = this.armed ? 1 : 0;
  }

  // ── Outputs and world ───────────────────────────────────────────────────────────────────────

  private finish(): void {
    const { drone, f, pins } = this;
    const live = this.phase === 'running' && this.armed;
    const test = !this.armed && this.phase !== 'off';
    for (let i = 0; i < MAX_PINS; i++) pins[i] = live ? f[OUT.motor + i]! : test ? this.motorTest[i]! : 0;
    if (f[OUT.release] === 1) {
      f[OUT.release] = 0;
      if (drone.model.circuit.devices.cargo?.ok) drone.releasePayload();
    }
    this.moveGimbal();
    // A stand is locked until the motors are armed: a drone without power would just fall over on it.
    if (drone.rig) drone.rig.held = this.grabbed || !(this.armed || this.hot);
    drone.step(DT, pins, this.wind, this.powered);
    if (drone.events.length > 0) this.reportDamage();
    this.parcel.step(DT, this.wind.velocity);
    this.pack.step(DT, this.wind.velocity);
    if (this.parcel.active && this.parcel.asleep && !this.judged) this.judgeDelivery();
    this.tick++;
  }

  /** The gimbal keeps its target angles against the horizon, inside its mechanical range. */
  private moveGimbal(): void {
    const { drone, f, gimbal } = this;
    if (!drone.model.circuit.devices.gimbal?.ok || this.phase === 'off') return;
    const e = drone.quat.toEulerFrd(this.euler);
    const step = GIMBAL_RATE * DT;
    const pitch = f[OUT.gimbalPitch]!;
    const roll = f[OUT.gimbalRoll]!;
    if (Number.isFinite(pitch)) gimbal.pitch += clamp(clamp(pitch - e.pitch, -110 * DEG, 45 * DEG) - gimbal.pitch, -step, step);
    if (Number.isFinite(roll)) gimbal.roll += clamp(clamp(roll - e.roll, -45 * DEG, 45 * DEG) - gimbal.roll, -step, step);
  }

  private reportDamage(): void {
    const { drone } = this;
    for (const e of drone.events) {
      if (e.kind === 'payload') {
        this.detach('cargo', this.parcel);
        this.judged = false;
        this.onEvent({ kind: 'released' });
      } else {
        if (e.kind === 'battery') this.detach('battery', this.pack);
        this.onEvent({ kind: 'damage', what: e.kind, index: e.index });
      }
    }
    drone.events.length = 0;
  }

  /** Gives a part that left the drone its own body, with the velocity it had at that point of the airframe. */
  private detach(socketId: 'cargo' | 'battery', body: FreeBody): void {
    const { drone } = this;
    const part = findPart(drone.model.build, socketId)!;
    const spec = getComponent(part.componentId);
    const { pos, quat } = partPose(drone.model.build, part);
    let size = spec.size;
    let mass = spec.massG / 1000;
    let centre = new Vec3(0, size[1] / 2, 0);
    if (spec.kind === 'cargo') {
      const box = spec.solids.at(-1)!;
      if (box.shape === 'box') size = box.size;
      centre = new Vec3(...box.at);
      mass = getSpec(part.componentId, 'cargo').payloadMassG / 1000;
    }
    const at = quat.rotate(centre, new Vec3()).add(pos);
    const arm = new Vec3().subVectors(at, drone.model.com);
    const vel = drone.quat.rotate(new Vec3().crossVectors(drone.omega, arm), new Vec3()).add(drone.vel);
    const omega = quat.rotateInverse(drone.omega, new Vec3());
    body.launch(size, mass, drone.bodyPoint(at, new Vec3()), new Quat().multiplyQuats(drone.quat, quat), vel, omega);
  }

  private judgeDelivery(): void {
    this.judged = true;
    const { parcel, home } = this;
    const speed = parcel.impact;
    for (const z of this.mission.zones) {
      const miss = len2(home.x + z.east - parcel.pos.x, home.z - z.north - parcel.pos.z);
      if (miss <= z.radiusM && Math.abs(home.y + z.altM - parcel.pos.y) < 1) {
        this.onEvent({ kind: 'delivered', zone: z.name, missM: miss, speed });
        return;
      }
    }
    this.onEvent({ kind: 'missed', speed });
  }

  // ── Flight record ───────────────────────────────────────────────────────────────────────────

  /** Writes the state after the last step. Allocates nothing. */
  record(out: Float32Array, o: number): void {
    const { drone: d, f, sensors, wind, home } = this;
    const { model } = d;
    out[o + TEL.pos] = d.pos.x;
    out[o + TEL.pos + 1] = d.pos.y;
    out[o + TEL.pos + 2] = d.pos.z;
    out[o + TEL.quat] = d.quat.x;
    out[o + TEL.quat + 1] = d.quat.y;
    out[o + TEL.quat + 2] = d.quat.z;
    out[o + TEL.quat + 3] = d.quat.w;
    out[o + TEL.vel] = d.vel.x;
    out[o + TEL.vel + 1] = d.vel.y;
    out[o + TEL.vel + 2] = d.vel.z;
    out[o + TEL.rate] = -d.omega.z;
    out[o + TEL.rate + 1] = d.omega.x;
    out[o + TEL.rate + 2] = -d.omega.y;
    const e = d.quat.toEulerFrd(this.euler);
    out[o + TEL.att] = e.roll;
    out[o + TEL.att + 1] = e.pitch;
    out[o + TEL.att + 2] = e.yaw;
    let escDead = 0;
    let lost = (model.battery ? 0 : LOST_BATTERY) | (model.losses.payloadReleased ? LOST_PAYLOAD : 0);
    for (let i = 0; i < 8; i++) {
      out[o + TEL.rotor + i] = d.rotorSpeed[i]!;
      out[o + TEL.thrust + i] = d.thrust[i]!;
      out[o + TEL.amps + i] = d.current[i]!;
      out[o + TEL.escTemp + i] = d.escTemp[i]!;
      out[o + TEL.pins + i] = this.pins[i]!;
      if (d.escDead[i]) escDead |= 1 << i;
      const s = model.sites[i];
      if (s && !s.hasProp) lost |= 1 << i;
      if (s && !s.hasMotor) lost |= 256 << i;
    }
    out[o + TEL.escDead] = escDead;
    out[o + TEL.lost] = lost;
    for (let i = 0; i < 3; i++) {
      out[o + TEL.est + i] = f[OUT.attitude + i]!;
      out[o + TEL.set + i] = f[OUT.setpoint + i]!;
    }
    for (let i = 0; i < 4; i++) out[o + TEL.rc + i] = f[IN.rc + i]!;
    for (let i = 0; i < 16; i++) out[o + TEL.plots + i] = f[OUT.plots + i]!;
    out[o + TEL.busV] = d.busV;
    out[o + TEL.busA] = d.busA;
    out[o + TEL.usedMah] = d.usedAh * 1000;
    out[o + TEL.soc] = d.soc;
    out[o + TEL.vibration] = d.vibration;
    out[o + TEL.load] = len3(d.accel.x, d.accel.y + GRAVITY, d.accel.z) / GRAVITY;
    for (let i = 0; i < 3; i++) {
      out[o + TEL.gyro + i] = f[IN.gyro + i]!;
      out[o + TEL.accel + i] = f[IN.accel + i]!;
    }
    out[o + TEL.wrench] = d.lift;
    out[o + TEL.wrench + 1] = -d.torque.z;
    out[o + TEL.wrench + 2] = d.torque.x;
    out[o + TEL.wrench + 3] = -d.torque.y;
    out[o + TEL.armed] = this.armed ? 1 : 0;
    out[o + TEL.phase] = FC_PHASES.indexOf(this.phase);
    out[o + TEL.boots] = this.bootCount;
    out[o + TEL.linkOk] = f[IN.rcLink]!;
    out[o + TEL.rssi] = f[IN.rcRssi]!;
    out[o + TEL.video] = this.radio.video;
    out[o + TEL.agl] = d.world.heightAbove(d.pos.x, d.pos.y, d.pos.z) - (model.com.y - model.footY);
    out[o + TEL.baroAlt] = f[IN.baroOk] ? f[IN.baroAlt]! : NaN;
    out[o + TEL.heading] = f[IN.compassOk] ? f[IN.compassHeading]! : NaN;
    const fix = f[IN.gpsFix] === 1;
    out[o + TEL.gps] = fix ? home.x + f[IN.gpsPos + 1]! : NaN;
    out[o + TEL.gps + 1] = fix ? home.y + f[IN.gpsPos + 2]! : NaN;
    out[o + TEL.gps + 2] = fix ? home.z - f[IN.gpsPos]! : NaN;
    out[o + TEL.gpsSats] = f[IN.gpsSats]!;
    out[o + TEL.gpsHdop] = f[IN.gpsHdop]!;
    out[o + TEL.skyView] = sensors.skyView;
    out[o + TEL.belief] = home.x + f[OUT.estimate + 1]!;
    out[o + TEL.belief + 1] = home.y + f[OUT.estimate + 2]!;
    out[o + TEL.belief + 2] = home.z - f[OUT.estimate]!;
    out[o + TEL.wind] = wind.velocity.x;
    out[o + TEL.wind + 1] = wind.velocity.y;
    out[o + TEL.wind + 2] = wind.velocity.z;
    // Untouched strips show the state of the drone: blue on the ground, green when armed, red after a reset.
    let led = f[OUT.led]!;
    if (led < 0) led = this.armed ? 0x18ff70 : this.phase === 'running' ? 0x2a6cff : 0xff2a1a;
    const lit = this.phase !== 'off' && model.circuit.devices.led?.ok === true;
    out[o + TEL.led] = lit ? ((led >> 16) & 255) / 255 : 0;
    out[o + TEL.led + 1] = lit ? ((led >> 8) & 255) / 255 : 0;
    out[o + TEL.led + 2] = lit ? (led & 255) / 255 : 0;
    out[o + TEL.buzzer] = this.phase === 'running' && model.circuit.devices.buzzer?.ok === true ? f[OUT.buzzer]! : 0;
    out[o + TEL.gimbal] = this.gimbal.pitch;
    out[o + TEL.gimbal + 1] = this.gimbal.roll;
    this.recordBody(this.parcel, out, o + TEL.parcel);
    this.recordBody(this.pack, out, o + TEL.pack);
    out[o + TEL.scan] = sensors.scanCount;
    out[o + TEL.loopMs] = f[OUT.loopMs]!;
    out[o + TEL.contacts] = d.contacts;
  }

  private recordBody(b: FreeBody, out: Float32Array, o: number): void {
    if (!b.active) {
      out.fill(NaN, o, o + 7);
      return;
    }
    out[o] = b.pos.x;
    out[o + 1] = b.pos.y;
    out[o + 2] = b.pos.z;
    out[o + 3] = b.quat.x;
    out[o + 4] = b.quat.y;
    out[o + 5] = b.quat.z;
    out[o + 6] = b.quat.w;
  }
}
