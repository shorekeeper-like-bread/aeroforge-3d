import type { BaroSpec, FlowSpec, GpsSpec, LidarSpec, SonarSpec } from '../catalog/types.ts';
import { getComponent, getSpec } from '../catalog/registry.ts';
import { DEG, GRAVITY, Rng, TAU, Vec3, clamp, wrapPi } from '../math/index.ts';
import type { EulerFrd, V3 } from '../math/index.ts';
import { IN, MAX_AZ, MAX_EL, MAX_PINS } from '../firmware/fcFrame.ts';
import { findPart, getSocket } from '../workbench/build.ts';
import { partPose, sonarHeads } from '../workbench/pose.ts';
import type { RayHit } from './bvh.ts';
import { makeHit } from './bvh.ts';
import type { DronePhysics } from './dronePhysics.ts';
import type { DroneModel } from './droneModel.ts';
import type { CollisionWorld } from './world.ts';

const GYRO_LIMIT = 2000 * DEG;
const ACCEL_LIMIT = 16 * GRAVITY;
/** Horizontal component of the Earth's field, tesla. */
const EARTH_FIELD = 30e-6;
/** Effective spacing of the two battery leads. Their fields cancel except for this gap. */
const LEAD_GAP = 0.6e-3;
const BARO_PERIOD = 0.02;
const COMPASS_PERIOD = 0.02;
const FLOW_PERIOD = 0.01;
const SONAR_PERIOD = 0.05;
const LIDAR_TICKS = 25;
const GPS_QUEUE = 4;

/** 26 directions spread over the sky above a 12° mask, golden-angle spiral. */
export const SKY: readonly V3[] = Array.from({ length: 26 }, (_, i) => {
  const y = 0.21 + (0.97 - 0.21) * ((i + 0.5) / 26);
  const r = Math.sqrt(1 - y * y);
  const a = i * 2.399963229728653;
  return { x: r * Math.cos(a), y, z: r * Math.sin(a) };
});

export interface SensorFaults {
  gpsJam: boolean;
  gpsSpoof: boolean;
}

interface Fitted {
  gps: { spec: GpsSpec; pos: Vec3 } | null;
  extBaro: BaroSpec | null;
  flow: { spec: FlowSpec; pos: Vec3 } | null;
  lidar: { spec: LidarSpec; pos: Vec3; azimuths: number } | null;
  sonar: { spec: SonarSpec; heads: Vec3[] } | null;
}

const NOTHING: Fitted = { gps: null, extBaro: null, flow: null, lidar: null, sonar: null };

/** Reads the simulated truth, spoils it like real parts would, and writes it into the firmware frame. */
export class SensorSim {
  readonly faults: SensorFaults = { gpsJam: false, gpsSpoof: false };
  /** Ambient light, 0 to 1. Optical flow is blind in the dark. */
  light = 1;
  /** Share of the sky the GPS antenna can see. */
  skyView = 1;
  /** World hit points of the last complete LiDAR scan, NaN where nothing came back. */
  readonly scanHits = new Float32Array(MAX_AZ * MAX_EL * 3).fill(NaN);
  scanRays = 0;
  scanCount = 0;

  private readonly world: CollisionWorld;
  private readonly home: Vec3;
  private readonly rng: Rng;
  private readonly hit: RayHit = makeHit();
  private fitted: Fitted = NOTHING;
  private model: DroneModel | null = null;

  private readonly gyroBias = new Vec3();
  private readonly accelBias = new Vec3();
  private baroDrift = 0;
  private temp = 25;
  private readonly gpsError = new Vec3();
  private readonly spoof = new Vec3();
  private readonly gpsQueue = new Float64Array(GPS_QUEUE * 9);
  private gpsHead = 0;
  private gpsCount = 0;
  private reacquire = 0;
  private lastRange = 0;
  private nextBaro = 0;
  private nextGps = 0;
  private nextCompass = 0;
  private nextFlow = 0;
  private nextSonar = 0;
  private lidarTick = 0;
  private readonly ranges = new Float64Array(MAX_AZ * MAX_EL).fill(Infinity);
  private readonly hits = new Float32Array(MAX_AZ * MAX_EL * 3).fill(NaN);

  private readonly f = new Vec3();
  private readonly w = new Vec3();
  private readonly lastW = new Vec3();
  private readonly t = new Vec3();
  private readonly p = new Vec3();
  private readonly euler: EulerFrd = { roll: 0, pitch: 0, yaw: 0 };

  constructor(world: CollisionWorld, seed: number, home: V3) {
    this.world = world;
    this.rng = new Rng(seed);
    this.home = Vec3.from(home);
    this.powerOn();
  }

  /** New turn-on biases. */
  powerOn(): void {
    const { rng } = this;
    this.gyroBias.set(rng.gauss(), rng.gauss(), rng.gauss()).scale(0.007);
    this.accelBias.set(rng.gauss(), rng.gauss(), rng.gauss()).scale(0.05);
    this.baroDrift = 0;
    this.temp = 25;
    this.gpsError.set(rng.gauss(), rng.gauss(), rng.gauss()).scale(0.3);
    this.spoof.set(0, 0, 0);
    this.gpsHead = this.gpsCount = 0;
    this.reacquire = 0;
    this.nextBaro = this.nextGps = this.nextCompass = this.nextFlow = this.nextSonar = 0;
    this.lidarTick = 0;
    this.scanRays = 0;
    this.scanHits.fill(NaN);
    this.lastW.set(0, 0, 0);
  }

  /** Looks up which sensors are mounted and wired. Runs again whenever the airframe changes. */
  private refit(m: DroneModel): void {
    this.model = m;
    const at = (socket: string, lift = 0): Vec3 => {
      const part = findPart(m.build, socket)!;
      const { pos } = partPose(m.build, part);
      pos.y += getSocket(m.frame, socket).inverted ? -getComponent(part.componentId).size[1] : lift;
      return pos;
    };
    const spec = <K extends 'gps' | 'baro' | 'flow' | 'lidar' | 'sonar'>(kind: K): ReturnType<typeof getSpec<K>> | null => {
      const part = findPart(m.build, kind);
      return part && m.circuit.devices[kind]?.ok ? getSpec(part.componentId, kind) : null;
    };
    const gps = spec('gps');
    const flow = spec('flow');
    const lidar = spec('lidar');
    const sonar = spec('sonar');
    this.fitted = {
      gps: gps && { spec: gps, pos: at('gps', gps.size[1]) },
      extBaro: spec('baro'),
      flow: flow && { spec: flow, pos: at('flow') },
      lidar: lidar && { spec: lidar, pos: at('lidar', lidar.size[1] * 0.62), azimuths: findPart(m.build, 'lidar')!.config.lidarAzimuths ?? 48 },
      sonar: sonar && { spec: sonar, heads: sonarHeads(m.frame).map(([x, y, z]) => new Vec3(x, y + 0.012, z)) },
    };
    if (!lidar) {
      this.scanRays = 0;
      this.scanHits.fill(NaN);
    }
  }

  /**
   * Inertial sample in flight-controller axes. `phase` 1 is the present, 0.5 the middle of the last step:
   * the 1 kHz board reads both.
   */
  imu(d: DronePhysics, phase: number, out: Float64Array): void {
    const m = d.model;
    const { rng, f, w } = this;
    w.copy(this.lastW).lerp(d.omega, phase);
    if (phase === 1) this.lastW.copy(d.omega);
    // Specific force at the IMU, not at the centre of mass.
    d.quat.rotateInverse(f.set(d.accel.x, d.accel.y + GRAVITY, d.accel.z), f);
    f.add(this.t.crossVectors(d.alpha, m.imu));
    f.add(this.t.crossVectors(w, this.p.crossVectors(w, m.imu)));
    const fc = m.fc;
    const vib = d.vibration;
    const sg = (fc?.gyroNoise ?? 0.01) + 0.12 * vib;
    const sa = (fc?.accelNoise ?? 0.15) + 6 * vib;
    const c = Math.cos(m.fcYaw);
    const s = Math.sin(m.fcYaw);
    // Body axes to FRD (−z, x, −y), then into the axes of a board turned clockwise by fcYaw.
    const gx = -w.z * c + w.x * s;
    const gy = w.z * s + w.x * c;
    const ax = -f.z * c + f.x * s;
    const ay = f.z * s + f.x * c;
    const b = this.gyroBias;
    const a = this.accelBias;
    out[IN.gyro] = clamp(gx + b.x + rng.gauss() * sg, -GYRO_LIMIT, GYRO_LIMIT);
    out[IN.gyro + 1] = clamp(gy + b.y + rng.gauss() * sg, -GYRO_LIMIT, GYRO_LIMIT);
    out[IN.gyro + 2] = clamp(-w.y + b.z + rng.gauss() * sg, -GYRO_LIMIT, GYRO_LIMIT);
    out[IN.accel] = clamp(ax + a.x + rng.gauss() * sa, -ACCEL_LIMIT, ACCEL_LIMIT);
    out[IN.accel + 1] = clamp(ay + a.y + rng.gauss() * sa, -ACCEL_LIMIT, ACCEL_LIMIT);
    out[IN.accel + 2] = clamp(-f.y + a.z + rng.gauss() * sa, -ACCEL_LIMIT, ACCEL_LIMIT);
    out[IN.imuTemp] = this.temp;
  }

  /** Everything slower than the gyro. Call once per physics step, before the firmware runs. */
  update(d: DronePhysics, time: number, dt: number, out: Float64Array): void {
    if (d.model !== this.model) this.refit(d.model);
    const { rng } = this;
    const k = Math.sqrt(dt);
    this.gyroBias.x += rng.gauss() * 6e-5 * k;
    this.gyroBias.y += rng.gauss() * 6e-5 * k;
    this.gyroBias.z += rng.gauss() * 6e-5 * k;
    this.temp += (25 + 14 - this.temp) * (dt / 70);
    this.baro(d, time, out);
    this.gps(d, time, out);
    this.compass(d, time, out);
    this.flow(d, time, out);
    this.sonar(d, time, out);
    this.lidar(d, out);
    this.power(d, out);
  }

  private baro(d: DronePhysics, time: number, out: Float64Array): void {
    const ext = this.fitted.extBaro;
    const ok = ext !== null || d.model.fc?.hasBaro === true;
    out[IN.baroOk] = ok ? 1 : 0;
    out[IN.baroFresh] = 0;
    if (!ok || time < this.nextBaro) return;
    this.nextBaro = time + BARO_PERIOD - 1e-9;
    const { rng } = this;
    // Warming up shifts the reading; on-board sensors sit next to the hot processor.
    const thermal = (this.temp - 25) * (ext ? 0.012 : 0.05);
    const K = Math.exp(-BARO_PERIOD / 200);
    this.baroDrift = this.baroDrift * K + rng.gauss() * (ext ? 0.1 : 0.35) * Math.sqrt(1 - K * K);
    // Moving air lowers the pressure at the sensor. Foam hides most of it.
    const v2 = d.air.lengthSq();
    const dynamic = ((ext ? 0.03 : 0.09) * v2) / (2 * GRAVITY);
    const noise = ext ? ext.noiseM : d.model.fc!.imuCount === 2 ? 0.1 : 0.14;
    const alt = d.pos.y - this.home.y + thermal + this.baroDrift + dynamic + rng.gauss() * noise;
    out[IN.baroAlt] = alt;
    out[IN.baroPressure] = 101325 * (1 - (alt + 12) / 44330) ** 5.2559;
    out[IN.baroTemp] = this.temp;
    out[IN.baroFresh] = 1;
  }

  private gps(d: DronePhysics, time: number, out: Float64Array): void {
    const g = this.fitted.gps;
    out[IN.gpsOk] = g ? 1 : 0;
    out[IN.gpsFresh] = 0;
    if (!g) {
      out[IN.gpsFix] = 0;
      out[IN.gpsSats] = 0;
      return;
    }
    const { rng, gpsQueue: q } = this;
    if (time >= this.nextGps) {
      const h = 1 / g.spec.rateHz;
      this.nextGps = time + h - 1e-9;
      const p = d.bodyPoint(g.pos, this.p);
      let open = 0;
      for (const s of SKY) {
        this.hit.t = 500;
        if (!this.world.bvh.raycast(p.x, p.y, p.z, s.x, s.y, s.z, this.hit, true)) open++;
      }
      const sky = open / SKY.length;
      this.skyView = sky;
      // Reflections between facades pull the solution towards the walls: slow, large, correlated errors.
      const sigma = g.spec.openSkySigmaM + 14 * (1 - sky) ** 2.2;
      const K = Math.exp(-h / 9);
      const s = sigma * Math.sqrt(1 - K * K);
      const e = this.gpsError;
      e.set(e.x * K + rng.gauss() * s, e.y * K + rng.gauss() * s * 1.6, e.z * K + rng.gauss() * s);
      if (this.faults.gpsSpoof) this.spoof.addScaled({ x: 0.94, y: 0, z: 0.34 }, 1.6 * h);
      else this.spoof.scale(Math.exp(-h / 0.3));
      const sats = this.faults.gpsJam ? 0 : Math.round(4 + 16 * sky);
      this.reacquire = sats < 5 ? 2 : Math.max(0, this.reacquire - h);
      const sv = 0.04 + 0.045 * sigma;
      const at = ((this.gpsHead + this.gpsCount) % GPS_QUEUE) * 9;
      if (this.gpsCount < GPS_QUEUE) this.gpsCount++;
      q[at] = time + g.spec.latencyS;
      q[at + 1] = sats;
      q[at + 2] = 0.7 / Math.max(sky, 0.06) ** 0.9;
      q[at + 3] = -(d.pos.z - this.home.z + e.z + this.spoof.z);
      q[at + 4] = d.pos.x - this.home.x + e.x + this.spoof.x;
      q[at + 5] = d.pos.y - this.home.y + e.y;
      q[at + 6] = -d.vel.z + rng.gauss() * sv;
      q[at + 7] = d.vel.x + rng.gauss() * sv;
      q[at + 8] = d.vel.y + rng.gauss() * sv * 1.5;
    }
    if (this.gpsCount > 0 && time >= q[this.gpsHead * 9]!) {
      const at = this.gpsHead * 9;
      this.gpsHead = (this.gpsHead + 1) % GPS_QUEUE;
      this.gpsCount--;
      const fix = q[at + 1]! >= 5 && this.reacquire === 0;
      out[IN.gpsFresh] = 1;
      out[IN.gpsFix] = fix ? 1 : 0;
      out[IN.gpsSats] = q[at + 1]!;
      out[IN.gpsHdop] = q[at + 1]! > 0 ? q[at + 2]! : 99;
      // Without a fix the receiver repeats its last solution.
      if (fix) for (let i = 0; i < 6; i++) out[IN.gpsPos + i] = q[at + 3 + i]!;
    }
  }

  private compass(d: DronePhysics, time: number, out: Float64Array): void {
    const ok = this.fitted.gps !== null && d.model.circuit.devices.compass?.ok === true;
    out[IN.compassOk] = ok ? 1 : 0;
    if (!ok || time < this.nextCompass) return;
    this.nextCompass = time + COMPASS_PERIOD - 1e-9;
    const yaw = d.quat.toEulerFrd(this.euler).yaw;
    const r = d.model.compassToPower;
    // The leads run up and forward, so their field points across the airframe.
    const stray = (2e-7 * d.busA * LEAD_GAP) / (r * r);
    const noise = 0.4e-6;
    const mx = EARTH_FIELD * Math.cos(yaw) + 0.35 * stray + this.rng.gauss() * noise;
    const my = -EARTH_FIELD * Math.sin(yaw) + 0.94 * stray + this.rng.gauss() * noise;
    out[IN.compassHeading] = Math.atan2(-my, mx);
  }

  private flow(d: DronePhysics, time: number, out: Float64Array): void {
    const g = this.fitted.flow;
    out[IN.flowOk] = g ? 1 : 0;
    if (!g || time < this.nextFlow) return;
    this.nextFlow = time + FLOW_PERIOD - 1e-9;
    const { rng, hit } = this;
    const p = d.bodyPoint(g.pos, this.p);
    const dir = d.quat.rotate(this.t.set(0, -1, 0), this.t);
    const reach = g.spec.maxFlowHeightM * 2;
    const seen = this.world.raycast(p.x, p.y, p.z, dir.x, dir.y, dir.z, reach, hit);
    const dist = seen ? hit.t : reach;
    const slant = seen ? Math.abs(dir.x * hit.nx + dir.y * hit.ny + dir.z * hit.nz) : 0;
    const rangeOk = seen && dist < g.spec.maxRangeM && slant > 0.35 && !rng.chance(0.004);
    if (rangeOk) this.lastRange = Math.max(0, dist * (1 + rng.gauss() * 0.006) + rng.gauss() * 0.008);
    out[IN.flowRange] = this.lastRange;
    out[IN.flowRangeOk] = rangeOk ? 1 : 0;
    const tilt = clamp(-dir.y, 0, 1);
    const near = clamp((dist - 0.03) / 0.05, 0, 1);
    const quality = near * clamp(1.15 * (1 - dist / g.spec.maxFlowHeightM), 0, 1) * clamp((tilt - 0.6) / 0.25, 0, 1) * clamp(this.light * 4, 0, 1);
    out[IN.flowQuality] = quality;
    // The chip sees an angular rate; metres per second only come from the measured height.
    const yaw = d.quat.toEulerFrd(this.euler).yaw;
    const vn = -d.vel.z;
    const ve = d.vel.x;
    const height = Math.max(dist, 0.05);
    const scale = quality > 0.02 ? this.lastRange / height : 0;
    const s = (0.012 + 0.09 * (1 - quality)) * Math.max(this.lastRange, 0.2);
    out[IN.flowVx] = (vn * Math.cos(yaw) + ve * Math.sin(yaw)) * scale + rng.gauss() * s;
    out[IN.flowVy] = (-vn * Math.sin(yaw) + ve * Math.cos(yaw)) * scale + rng.gauss() * s;
  }

  private sonar(d: DronePhysics, time: number, out: Float64Array): void {
    const g = this.fitted.sonar;
    out[IN.sonarOk] = g ? 1 : 0;
    if (!g || time < this.nextSonar) return;
    this.nextSonar = time + SONAR_PERIOD - 1e-9;
    for (let i = 0; i < 4; i++) {
      const p = d.bodyPoint(g.heads[i]!, this.p);
      const dir = this.t.set(i === 1 ? 1 : i === 3 ? -1 : 0, 0, i === 0 ? -1 : i === 2 ? 1 : 0);
      d.quat.rotate(dir, dir);
      let r = Infinity;
      if (this.world.raycast(p.x, p.y, p.z, dir.x, dir.y, dir.z, g.spec.maxRangeM, this.hit)) {
        const face = Math.abs(dir.x * this.hit.nx + dir.y * this.hit.ny + dir.z * this.hit.nz);
        // A slanted wall mirrors the ping away.
        if (face > 0.55) r = Math.max(0.02, this.hit.t + this.rng.gauss() * 0.012);
      }
      out[IN.sonar + i] = r;
    }
  }

  /** Rolling scan: the rays of one 20 Hz sweep are spread over 25 physics ticks. */
  private lidar(d: DronePhysics, out: Float64Array): void {
    const g = this.fitted.lidar;
    out[IN.lidarOk] = g ? 1 : 0;
    out[IN.lidarFresh] = 0;
    if (!g) return;
    const nAz = g.azimuths;
    const el = g.spec.elevationsDeg;
    const total = nAz * el.length;
    const from = Math.floor((this.lidarTick * total) / LIDAR_TICKS);
    const to = Math.floor(((this.lidarTick + 1) * total) / LIDAR_TICKS);
    const { rng, hit, ranges, hits, t } = this;
    const p = d.bodyPoint(g.pos, this.p);
    for (let k = from; k < to; k++) {
      // Sweep column by column so that one moment in time covers one bearing.
      const az = Math.floor(k / el.length);
      const e = k % el.length;
      const a = (az / nAz) * TAU;
      const ce = Math.cos(el[e]! * DEG);
      t.set(Math.sin(a) * ce, Math.sin(el[e]! * DEG), -Math.cos(a) * ce);
      d.quat.rotate(t, t);
      const i = e * nAz + az;
      let r = Infinity;
      if (this.world.raycast(p.x, p.y, p.z, t.x, t.y, t.z, g.spec.maxRangeM, hit)) {
        const face = Math.abs(t.x * hit.nx + t.y * hit.ny + t.z * hit.nz);
        const lost = 0.003 + (face < 0.12 ? 0.6 * (1 - face / 0.12) : 0);
        if (!rng.chance(lost)) r = Math.max(0.05, hit.t + rng.gauss() * g.spec.rangeNoiseM);
      }
      ranges[i] = r;
      const back = r < Infinity;
      hits[i * 3] = back ? p.x + t.x * r : NaN;
      hits[i * 3 + 1] = back ? p.y + t.y * r : NaN;
      hits[i * 3 + 2] = back ? p.z + t.z * r : NaN;
    }
    if (++this.lidarTick < LIDAR_TICKS) return;
    this.lidarTick = 0;
    for (let i = 0; i < total; i++) out[IN.lidarRanges + i] = ranges[i]!;
    out[IN.lidarFresh] = 1;
    this.scanHits.set(hits);
    this.scanRays = total;
    this.scanCount++;
  }

  private power(d: DronePhysics, out: Float64Array): void {
    const m = d.model;
    const { rng } = this;
    out[IN.batCells] = m.battery?.cells ?? 0;
    out[IN.batVolts] = m.circuit.voltageSense ? d.busV + rng.gauss() * 0.02 : 0;
    out[IN.batAmps] = m.circuit.currentSense ? Math.max(0, d.busA * 1.015 + rng.gauss() * 0.12) : 0;
    out[IN.batUsed] = m.circuit.currentSense ? d.usedAh * 1000 * 1.015 : 0;
    let telemetry = 0;
    for (let i = 0; i < MAX_PINS; i++) out[IN.escRpm + i] = out[IN.escTemp + i] = 0;
    for (let i = 0; i < m.sites.length; i++) {
      const s = m.sites[i]!;
      if (s.pin === 0 || s.esc?.protocol !== 'DShot600' || d.escDead[i]) continue;
      telemetry = 1;
      out[IN.escRpm + s.pin - 1] = Math.round((d.rotorSpeed[i]! * 60) / TAU / 10) * 10;
      out[IN.escTemp + s.pin - 1] = Math.round(d.escTemp[i]!);
    }
    out[IN.escOk] = telemetry;
  }

  /** Heading error the compass currently suffers, for the debugger. */
  compassError(d: DronePhysics, out: Float64Array): number {
    return out[IN.compassOk] ? wrapPi(out[IN.compassHeading]! - d.quat.toEulerFrd(this.euler).yaw) : 0;
  }
}
