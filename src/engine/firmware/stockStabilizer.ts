import { DEG, GRAVITY, clamp, len2, len3, wrapPi } from '../math/index.ts';

const G = GRAVITY;
/** 10 ms slots of past states, for comparing late GPS samples with what we believed back then. */
const SLOTS = 32;
const SLOT_S = 0.01;
const GPS_LAG_SLOTS = 12;
const IDLE = 0.045;

type Horizontal = 'none' | 'velocity' | 'body' | 'position';
type Vertical = 'none' | 'altitude' | 'climb' | 'land';
type Phase = 'ground' | 'flying';

type SharedState = Pick<FcState, 'attitude' | 'setpoint' | 'position' | 'backup' | 'bootCount'>;

/** Layout of the backup RAM: time (0 = empty), attitude, rates, position, velocity, rate integrals, flying. */
const B = { time: 0, quat: 1, rate: 5, pos: 8, vel: 11, trim: 14, flying: 17 } as const;
/** Older memories are not worth trusting. */
const MAX_OUTAGE_S = 3;

/**
 * The built-in flight stack behind autonomy mode: strapdown estimator aided by GPS, flow, barometer and compass,
 * and a position → velocity → attitude → rate cascade. All gains follow from the airframe data the Workbench computed.
 */
export class StockStabilizer {
  readonly nav: Autopilot;
  private readonly hw: Hardware;
  private readonly state: SharedState;

  // ── Estimator ───────────────────────────────────────────────────────────────────────────────
  /** Body FRD to north-east-down. */
  private qw = 1;
  private qx = 0;
  private qy = 0;
  private qz = 0;
  private readonly R = new Float64Array(9);
  private readonly bias = new Float64Array(3);
  private readonly w = new Float64Array(3);
  private readonly wf = new Float64Array(3);
  private readonly dw = new Float64Array(3);
  private north = 0;
  private east = 0;
  private alt = 0;
  private vN = 0;
  private vE = 0;
  private vU = 0;
  private accBias = 0;
  private yaw = 0;
  private agl = Infinity;
  private readonly past = new Float64Array(SLOTS * 4);
  private pastAt = 0;
  private pastClock = 0;
  private started = false;
  private age = 0;
  private stillTime = 0;
  private gpsAge = Infinity;
  private gpsReady = false;
  private gpsRejects = 0;
  private flowAge = Infinity;
  private baroReady = false;
  private volts = 0;

  // ── Commands ────────────────────────────────────────────────────────────────────────────────
  private phase: Phase = 'ground';
  private hMode: Horizontal = 'none';
  private vMode: Vertical = 'none';
  private cN = 0;
  private cE = 0;
  private climb = 0;
  private altTarget = 0;
  private altGoal = 0;
  private yawTarget = 0;
  private yawGoal: number | null = null;
  private groundAlt = 0;
  private airTime = 0;
  private touchTime = 0;
  private wasArmed = false;

  // ── Controller ──────────────────────────────────────────────────────────────────────────────
  private readonly vCmd = new Float64Array(2);
  private readonly vInt = new Float64Array(2);
  private zInt = 0;
  private readonly rInt = new Float64Array(3);
  private readonly n: number = 0;
  private readonly pins: Float64Array;
  /** n × 4: motor thrust per unit of total thrust, roll, pitch and yaw torque. */
  private readonly mix: Float64Array;
  private readonly rateP: readonly [number, number, number];
  private readonly rateLimit: readonly [number, number, number];
  private readonly attP: number = 0;
  private readonly velP: number = 0;
  private readonly posP: number = 0;
  private readonly t = new Float64Array(8);
  private readonly tmp = new Float64Array(8);
  private saturated = false;
  private yawTorque = 0;

  constructor(hw: Hardware, state: SharedState) {
    this.hw = hw;
    this.state = state;
    const motors = hw.motors.filter((m) => m.wired);
    this.n = motors.length;
    this.pins = Float64Array.from(motors.map((m) => m.pin));
    const flip = hw.config.propsOut ? -1 : 1;
    this.mix = pseudoInverse(motors.map((m) => [1, -m.y, m.x, m.yaw * flip * hw.airframe.yawPerThrust]));

    // Closed rate loop: J s² τ + (1 + Kd) J s + Kp J. Kp is chosen for 75 % damping with the given motor lag.
    const tau = hw.airframe.motorTauS + 0.004;
    const kp = 1.96 / (4 * 0.5625 * tau);
    this.rateP = [kp, kp, kp * 0.55];
    this.attP = kp / 4;
    this.velP = this.attP / 3.2;
    this.posP = this.velP / 2.4;
    const reach = (k: 1 | 2 | 3): number => {
      let sum = 0;
      for (const m of motors) sum += Math.abs(k === 1 ? m.y : k === 2 ? m.x : hw.airframe.yawPerThrust);
      return (sum * hw.airframe.maxThrustN * 0.5) / hw.airframe.inertia[k - 1]!;
    };
    this.rateLimit = [reach(1) * 0.4, reach(2) * 0.4, reach(3) * 0.4];

    this.nav = StockStabilizer.makeNav(this);
  }

  /** The mission's view of the autopilot. Static, so that the getters can reach the private fields of `s`. */
  private static makeNav(s: StockStabilizer): Autopilot {
    const num = (v: number): number => (Number.isFinite(v) ? v : 0);
    return {
      get north() { return s.north; },
      get east() { return s.east; },
      get altM() { return s.alt; },
      get aglM() { return s.agl; },
      get velN() { return s.vN; },
      get velE() { return s.vE; },
      get velU() { return s.vU; },
      get roll() { return s.state.attitude.roll; },
      get pitch() { return s.state.attitude.pitch; },
      get yaw() { return s.yaw; },
      get armed() { return s.wasArmed; },
      get airborne() { return s.phase === 'flying' && s.airTime > 0.3; },
      get positionOk() { return s.positionOk; },
      setVelocity(north, east) {
        s.hMode = 'velocity';
        s.cN = num(north);
        s.cE = num(east);
      },
      setBodyVelocity(forward, right) {
        s.hMode = 'body';
        s.cN = num(forward);
        s.cE = num(right);
      },
      goTo(north, east) {
        s.hMode = 'position';
        s.cN = num(north);
        s.cE = num(east);
      },
      setAltitude(altM) {
        s.vMode = 'altitude';
        s.altGoal = num(altM);
      },
      setClimbRate(up) {
        if (s.vMode !== 'climb') s.altTarget = s.alt;
        s.vMode = 'climb';
        s.climb = num(up);
      },
      setYaw(rad) {
        s.yawGoal = wrapPi(num(rad));
      },
      faceTo(north, east) {
        if (len2(north - s.north, east - s.east) > 0.5) s.yawGoal = Math.atan2(num(east) - s.east, num(north) - s.north);
      },
      hold() {
        s.holdHere();
      },
      takeoff(altM) {
        s.holdHere();
        s.altGoal = num(altM);
      },
      land() {
        if (s.phase === 'flying') s.vMode = 'land';
        if (s.hMode !== 'position') s.stopHere();
      },
    };
  }

  get positionOk(): boolean {
    return this.gpsAge < 1 || this.flowAge < 0.6;
  }

  private stopHere(): void {
    // Aim where we would come to rest, not where we are.
    const v = len2(this.vN, this.vE);
    const k = v > 0.1 ? Math.min(1.2, v / 5 + 0.3) : 0;
    this.hMode = 'position';
    this.cN = this.north + this.vN * k;
    this.cE = this.east + this.vE * k;
  }

  private holdHere(): void {
    this.stopHere();
    this.vMode = 'altitude';
    this.altGoal = this.alt + clamp(this.vU * 0.5, -2, 2);
  }

  // ── Attitude helpers ────────────────────────────────────────────────────────────────────────

  private setAttitude(roll: number, pitch: number, yaw: number): void {
    const cr = Math.cos(roll / 2);
    const sr = Math.sin(roll / 2);
    const cp = Math.cos(pitch / 2);
    const sp = Math.sin(pitch / 2);
    const cy = Math.cos(yaw / 2);
    const sy = Math.sin(yaw / 2);
    this.qw = cr * cp * cy + sr * sp * sy;
    this.qx = sr * cp * cy - cr * sp * sy;
    this.qy = cr * sp * cy + sr * cp * sy;
    this.qz = cr * cp * sy - sr * sp * cy;
    this.refresh();
  }

  private refresh(): void {
    const k = 1 / Math.sqrt(this.qw * this.qw + this.qx * this.qx + this.qy * this.qy + this.qz * this.qz);
    const w = (this.qw *= k);
    const x = (this.qx *= k);
    const y = (this.qy *= k);
    const z = (this.qz *= k);
    const { R } = this;
    R[0] = 1 - 2 * (y * y + z * z);
    R[1] = 2 * (x * y - w * z);
    R[2] = 2 * (x * z + w * y);
    R[3] = 2 * (x * y + w * z);
    R[4] = 1 - 2 * (x * x + z * z);
    R[5] = 2 * (y * z - w * x);
    R[6] = 2 * (x * z - w * y);
    R[7] = 2 * (y * z + w * x);
    R[8] = 1 - 2 * (x * x + y * y);
    this.yaw = Math.atan2(R[3]!, R[0]!);
  }

  /** Small rotation about body axes (gyro). */
  private turnBody(x: number, y: number, z: number): void {
    const a = x / 2;
    const b = y / 2;
    const c = z / 2;
    const { qw, qx, qy, qz } = this;
    this.qw = qw - qx * a - qy * b - qz * c;
    this.qx = qx + qw * a + qy * c - qz * b;
    this.qy = qy + qw * b - qx * c + qz * a;
    this.qz = qz + qw * c + qx * b - qy * a;
  }

  /** Small rotation about north, east, down (corrections). */
  private turnWorld(x: number, y: number, z: number): void {
    const a = x / 2;
    const b = y / 2;
    const c = z / 2;
    const { qw, qx, qy, qz } = this;
    this.qw = qw - a * qx - b * qy - c * qz;
    this.qx = qx + a * qw + b * qz - c * qy;
    this.qy = qy - a * qz + b * qw + c * qx;
    this.qz = qz + a * qy - b * qx + c * qw;
  }

  // ── Estimation ──────────────────────────────────────────────────────────────────────────────

  estimate(dt: number, sensors: Sensors, rc: RcInput): void {
    const { imu } = sensors;
    const { w, bias, R } = this;
    this.age += dt;
    // Undo the mounting angle of the board.
    const m = this.hw.config.boardYawDeg * DEG;
    const c = Math.cos(m);
    const s = Math.sin(m);
    const gx = c * imu.gx - s * imu.gy;
    const gy = s * imu.gx + c * imu.gy;
    const ax = c * imu.ax - s * imu.ay;
    const ay = s * imu.ax + c * imu.ay;
    const az = imu.az;
    const force = len3(ax, ay, az);

    if (!this.started) {
      this.started = true;
      this.volts = this.hw.airframe.nominalV;
      if (!this.resume(sensors.timeS, gx, gy, imu.gz, force)) {
        if (force > 5) this.setAttitude(Math.atan2(-ay, -az), Math.atan2(ax, len2(ay, az)), 0);
        if (sensors.compass.ok) this.turnWorld(0, 0, wrapPi(sensors.compass.headingRad - this.yaw));
      }
      this.refresh();
      this.yawTarget = this.yaw;
    }

    // Gyro bias: the mean while standing still.
    const still = !rc.armed && len3(gx, gy, imu.gz) < 0.12 && Math.abs(force - G) < 0.8;
    this.stillTime = still ? this.stillTime + dt : 0;
    if (still) {
      const k = Math.max(dt / Math.max(this.stillTime, dt), dt / 3);
      bias[0]! += (gx - bias[0]!) * k;
      bias[1]! += (gy - bias[1]!) * k;
      bias[2]! += (imu.gz - bias[2]!) * k;
    }
    w[0] = gx - bias[0]!;
    w[1] = gy - bias[1]!;
    w[2] = imu.gz - bias[2]!;
    this.turnBody(w[0] * dt, w[1] * dt, w[2] * dt);
    this.refresh();

    // Strapdown integration.
    const fN = R[0]! * ax + R[1]! * ay + R[2]! * az;
    const fE = R[3]! * ax + R[4]! * ay + R[5]! * az;
    const fD = R[6]! * ax + R[7]! * ay + R[8]! * az;
    const aided = this.positionOk;
    const aU = -(fD + G) + this.accBias;
    if (aided) {
      this.vN += fN * dt;
      this.vE += fE * dt;
    } else {
      this.vN *= 1 - 0.3 * dt;
      this.vE *= 1 - 0.3 * dt;
    }
    this.vU += aU * dt;
    this.north += this.vN * dt;
    this.east += this.vE * dt;
    this.alt += this.vU * dt;

    // Levelling with the accelerometer: only trustworthy when the total force is about 1 g.
    const boost = this.age < 1.5 ? 12 : 1;
    const gate = clamp(1 - Math.abs(force / G - 1) / 0.12, 0, 1);
    const level = gate * (aided && this.age > 1.5 ? 0.03 : 0.12) * boost * dt;
    if (level > 0 && force > 0.3) this.turnWorld((-fE / force) * level, (fN / force) * level, 0);

    if (sensors.compass.ok) {
      // Motor current bends the reading, so trust it less under load.
      const amps = sensors.battery.amps / 45;
      this.turnWorld(0, 0, wrapPi(sensors.compass.headingRad - this.yaw) * clamp((this.age < 1.5 ? 6 : 0.35) * dt / (1 + amps * amps), 0, 1));
    }

    this.gpsAge += dt;
    this.flowAge += dt;
    this.pastClock += dt;
    if (this.pastClock >= SLOT_S - 1e-9) {
      this.pastClock -= SLOT_S;
      this.pastAt = (this.pastAt + 1) % SLOTS;
      this.mark(this.pastAt, this.north, this.east, this.vN, this.vE);
    }
    if (sensors.gps.ok && sensors.gps.fresh && sensors.gps.fix) this.useGps(sensors);
    if (sensors.flow.ok) this.useFlow(sensors, dt);
    this.useHeight(sensors, dt);
    this.refresh();

    const { attitude, position } = this.state;
    attitude.roll = Math.atan2(R[7]!, R[8]!);
    attitude.pitch = Math.asin(clamp(-R[6]!, -1, 1));
    attitude.yaw = this.yaw;
    position.north = aided ? this.north : NaN;
    position.east = aided ? this.east : NaN;
    position.altM = this.alt;
    if (sensors.battery.volts > 5) this.volts += (sensors.battery.volts - this.volts) * Math.min(1, dt / 0.06);
    this.remember(sensors.timeS);
  }

  private mark(slot: number, north: number, east: number, vN: number, vE: number): void {
    const { past } = this;
    past[slot * 4] = north;
    past[slot * 4 + 1] = east;
    past[slot * 4 + 2] = vN;
    past[slot * 4 + 3] = vE;
  }

  private remember(time: number): void {
    const { backup } = this.state;
    const { w, rInt } = this;
    backup[B.time] = time;
    backup[B.quat] = this.qw;
    backup[B.quat + 1] = this.qx;
    backup[B.quat + 2] = this.qy;
    backup[B.quat + 3] = this.qz;
    backup[B.pos] = this.north;
    backup[B.pos + 1] = this.east;
    backup[B.pos + 2] = this.alt;
    backup[B.vel] = this.vN;
    backup[B.vel + 1] = this.vE;
    backup[B.vel + 2] = this.vU;
    for (let i = 0; i < 3; i++) {
      backup[B.rate + i] = w[i]!;
      backup[B.trim + i] = rInt[i]!;
    }
    backup[B.flying] = this.phase === 'flying' ? 1 : 0;
  }

  /** Picks up where the last run stopped. The motors were off meanwhile: a weightless drone has been falling freely. */
  private resume(time: number, gx: number, gy: number, gz: number, force: number): boolean {
    const { backup } = this.state;
    const gap = time - backup[B.time]!;
    if (this.state.bootCount <= 1 || !(backup[B.time]! > 0) || !(gap >= 0 && gap < MAX_OUTAGE_S)) return false;
    this.qw = backup[B.quat]!;
    this.qx = backup[B.quat + 1]!;
    this.qy = backup[B.quat + 2]!;
    this.qz = backup[B.quat + 3]!;
    // Nobody integrated the gyro during the outage. The mean of the rates before and after is a fair guess.
    const n = Math.ceil(gap / 0.01);
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n;
      const mix = (a: number, b: number): number => ((a + (b - a) * k) * gap) / n;
      this.turnBody(mix(backup[B.rate]!, gx), mix(backup[B.rate + 1]!, gy), mix(backup[B.rate + 2]!, gz));
      this.refresh();
    }
    const falling = force < 0.7 * G;
    const gone = falling ? gap : 0;
    this.vN = falling ? backup[B.vel]! : 0;
    this.vE = falling ? backup[B.vel + 1]! : 0;
    this.vU = falling ? backup[B.vel + 2]! - G * gone : 0;
    this.north = backup[B.pos]! + this.vN * gone;
    this.east = backup[B.pos + 1]! + this.vE * gone;
    this.alt = backup[B.pos + 2]! + backup[B.vel + 2]! * gone - 0.5 * G * gone * gone;
    this.baroReady = true;
    this.gpsAge = Math.min(gap, 0.9);
    for (let i = 0; i < SLOTS; i++) this.mark(i, this.north, this.east, this.vN, this.vE);
    this.gpsReady = true;
    this.age = 2;
    if (falling && backup[B.flying] === 1) {
      this.phase = 'flying';
      this.airTime = 1;
      for (let i = 0; i < 3; i++) this.rInt[i] = backup[B.trim + i]!;
    }
    return true;
  }

  /** Shifts the present and the remembered past together, so one innovation is not counted twice. */
  private correct(dN: number, dE: number, dvN: number, dvE: number, tilt: number): void {
    this.north += dN;
    this.east += dE;
    this.vN += dvN;
    this.vE += dvE;
    for (let i = 0; i < SLOTS * 4; i += 4) {
      this.past[i]! += dN;
      this.past[i + 1]! += dE;
      this.past[i + 2]! += dvN;
      this.past[i + 3]! += dvE;
    }
    // A velocity that keeps running away means the attitude is tilted.
    this.turnWorld((tilt * dvE) / G, (-tilt * dvN) / G, 0);
  }

  private useGps(sensors: Sensors): void {
    const { gps } = sensors;
    const lag = GPS_LAG_SLOTS * SLOT_S;
    const o = ((this.pastAt - GPS_LAG_SLOTS + SLOTS) % SLOTS) * 4;
    const rN = gps.north - this.past[o]!;
    const rE = gps.east - this.past[o + 1]!;
    const x = (Math.max(gps.hdop, 0.7) - 0.7) / 0.8;
    const trust = 1 / (1 + x * x);
    const wild = len2(rN, rE) > 8 + 6 * gps.hdop;
    if (!this.gpsReady || this.gpsAge > 3 || (wild && ++this.gpsRejects > 25)) {
      this.gpsReady = true;
      this.gpsRejects = 0;
      this.vN = gps.velN;
      this.vE = gps.velE;
      this.north = gps.north + gps.velN * lag;
      this.east = gps.east + gps.velE * lag;
      for (let i = 0; i < SLOTS; i++) this.mark(i, gps.north, gps.east, gps.velN, gps.velE);
      if (this.phase === 'flying' && this.hMode === 'none') this.stopHere();
    } else {
      const wanted = wild ? 0 : 1;
      if (!wild) this.gpsRejects = 0;
      const kp = (0.02 + 0.12 * trust) * wanted;
      const kv = 0.1 + 0.25 * trust;
      const leak = 0.03 * trust * wanted;
      this.correct(rN * kp, rE * kp, (gps.velN - this.past[o + 2]!) * kv + rN * leak, (gps.velE - this.past[o + 3]!) * kv + rE * leak, 0.6);
    }
    this.gpsAge = 0;
  }

  private useFlow(sensors: Sensors, dt: number): void {
    const { flow } = sensors;
    this.agl = flow.rangeOk ? flow.rangeM * Math.max(0, this.R[8]!) : Infinity;
    if (!flow.rangeOk || flow.quality < 0.3) return;
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const k = clamp(6 * flow.quality * dt, 0, 0.2);
    if (this.flowAge > 1 && this.gpsAge > 1) {
      this.vN = flow.vx * c - flow.vy * s;
      this.vE = flow.vx * s + flow.vy * c;
    }
    this.correct(0, 0, (flow.vx * c - flow.vy * s - this.vN) * k, (flow.vx * s + flow.vy * c - this.vE) * k, 0.4);
    this.flowAge = 0;
  }

  private useHeight(sensors: Sensors, dt: number): void {
    const { baro, gps } = sensors;
    let r = 0;
    let T = 0;
    if (baro.ok) {
      if (!baro.fresh) return;
      r = baro.altM - this.alt;
      T = 0.02;
    } else if (gps.ok && gps.fix && gps.fresh) {
      r = gps.altM - this.alt;
      T = 0.1 / (1 + gps.hdop);
    } else {
      this.vU *= 1 - 0.2 * dt;
      return;
    }
    if (!this.baroReady) {
      this.baroReady = true;
      this.alt += r;
      this.vU = 0;
      this.altTarget = this.alt;
      this.groundAlt = this.alt;
      return;
    }
    const W = 1.4;
    this.alt += 3 * W * T * r;
    this.vU += 3 * W * W * T * r;
    this.accBias = clamp(this.accBias + W * W * W * T * r, -1.5, 1.5);
  }

  // ── Control ─────────────────────────────────────────────────────────────────────────────────

  private reset(): void {
    this.vInt.fill(0);
    this.rInt.fill(0);
    this.vCmd.fill(0);
    this.zInt = 0;
    this.yawTorque = 0;
    this.airTime = 0;
    this.touchTime = 0;
  }

  control(dt: number, rc: RcInput, api: FcApi): void {
    const { R, w, state, n, hw } = this;
    if (!rc.armed) {
      this.wasArmed = false;
      this.phase = 'ground';
      this.hMode = 'none';
      this.vMode = 'none';
      this.yawGoal = null;
      this.yawTarget = this.yaw;
      this.groundAlt = this.alt;
      this.reset();
      for (let i = 0; i < n; i++) api.writeMotor(this.pins[i]!, 0);
      state.setpoint.roll = state.setpoint.pitch = 0;
      state.setpoint.yaw = this.yaw;
      return;
    }
    if (!this.wasArmed) {
      this.wasArmed = true;
      // Falling after a reset: catch the drone and stay there until the mission says otherwise.
      if (this.phase === 'flying') {
        this.altTarget = this.alt;
        if (this.vMode === 'none') this.holdHere();
      }
    }
    if (this.phase === 'ground') {
      const up = (this.vMode === 'altitude' && this.altGoal > this.alt + 0.3) || (this.vMode === 'climb' && this.climb > 0.05);
      if (!up) {
        for (let i = 0; i < n; i++) api.writeMotor(this.pins[i]!, IDLE);
        this.yawTarget = this.yaw;
        this.groundAlt = this.alt;
        return;
      }
      this.phase = 'flying';
      this.reset();
      this.altTarget = this.alt;
      this.groundAlt = this.alt;
    }
    const lifted = this.airTime > 0 || this.alt - this.groundAlt > 0.3 || (this.agl < Infinity && this.agl > 0.25);
    if (lifted) this.airTime += dt;

    // ── Height ────────────────────────────────────────────────────────────────────────────────
    const { maxClimb, maxSpeed, maxTiltDeg } = hw.config;
    // Sinking faster than this drops the rotors into their own wake.
    const maxSink = Math.min(maxClimb, 2.5);
    let vz = 0;
    if (this.vMode === 'land') {
      const h = this.agl < Infinity ? this.agl : 1.4;
      vz = -clamp(0.35 + 0.45 * h, 0.35, maxSink);
      this.altTarget = this.alt;
    } else {
      let rate = 0;
      if (this.vMode === 'climb') rate = clamp(this.climb, -maxSink, maxClimb);
      else {
        const e = this.altGoal - this.altTarget;
        rate = clamp(e * 1.6, -maxSink, maxClimb);
      }
      this.altTarget = clamp(this.altTarget + rate * dt, this.alt - 2, this.alt + 2);
      vz = clamp(rate + 1.3 * (this.altTarget - this.alt), -maxSink * 1.3, maxClimb * 1.3);
    }
    const ez = vz - this.vU;
    if (!this.saturated || ez * this.zInt < 0) this.zInt = clamp(this.zInt + ez * 2.8 * dt, -5, 6);
    const aZ = clamp(4 * ez + this.zInt, -6, 7);
    const tiltCos = clamp(R[8]!, 0.5, 1);
    const mass = hw.airframe.massKg;
    let thrust = (mass * (G + aZ)) / tiltCos;

    if (this.vMode === 'land' && Math.abs(this.vU) < 0.25 && aZ < -1.6) {
      this.touchTime += dt;
      if (this.touchTime > 0.3) {
        this.phase = 'ground';
        this.vMode = 'none';
        this.hMode = 'none';
        this.reset();
        for (let i = 0; i < n; i++) api.writeMotor(this.pins[i]!, 0);
        return;
      }
    } else this.touchTime = 0;

    // ── Horizontal ────────────────────────────────────────────────────────────────────────────
    let aN = 0;
    let aE = 0;
    if (this.positionOk && this.hMode !== 'none' && lifted) {
      let tN = this.cN;
      let tE = this.cE;
      if (this.hMode === 'position') {
        const eN = this.cN - this.north;
        const eE = this.cE - this.east;
        const d = len2(eN, eE);
        const v = Math.min(this.posP * d, Math.sqrt(2 * 1.8 * d), maxSpeed);
        tN = d > 1e-6 ? (eN / d) * v : 0;
        tE = d > 1e-6 ? (eE / d) * v : 0;
      } else if (this.hMode === 'body') {
        const c = Math.cos(this.yaw);
        const s = Math.sin(this.yaw);
        tN = this.cN * c - this.cE * s;
        tE = this.cN * s + this.cE * c;
      }
      const v = len2(tN, tE);
      if (v > maxSpeed) {
        tN *= maxSpeed / v;
        tE *= maxSpeed / v;
      }
      const dN = tN - this.vCmd[0]!;
      const dE = tE - this.vCmd[1]!;
      const step = len2(dN, dE);
      const k = step > 5 * dt ? (5 * dt) / step : 1;
      this.vCmd[0]! += dN * k;
      this.vCmd[1]! += dE * k;
      const eN = this.vCmd[0]! - this.vN;
      const eE = this.vCmd[1]! - this.vE;
      const limit = G * Math.tan(maxTiltDeg * DEG);
      this.vInt[0] = clamp(this.vInt[0]! + eN * this.velP * 0.5 * dt, -limit * 0.7, limit * 0.7);
      this.vInt[1] = clamp(this.vInt[1]! + eE * this.velP * 0.5 * dt, -limit * 0.7, limit * 0.7);
      aN = eN * this.velP + this.vInt[0];
      aE = eE * this.velP + this.vInt[1];
      const a = len2(aN, aE);
      if (a > limit) {
        aN *= limit / a;
        aE *= limit / a;
      }
    }

    // ── Attitude ──────────────────────────────────────────────────────────────────────────────
    if (this.yawGoal !== null) {
      const e = wrapPi(this.yawGoal - this.yawTarget);
      this.yawTarget = wrapPi(this.yawTarget + clamp(e, -1.6 * dt, 1.6 * dt));
    }
    // Wanted thrust axis in body axes, z down.
    const len = len3(aN, aE, G);
    const zN = -aN / len;
    const zE = -aE / len;
    const zD = G / len;
    const bx = R[0]! * zN + R[3]! * zE + R[6]! * zD;
    const by = R[1]! * zN + R[4]! * zE + R[7]! * zD;
    const bz = R[2]! * zN + R[5]! * zE + R[8]! * zD;
    const sin = len2(bx, by);
    const angle = Math.atan2(sin, bz);
    const rx = sin > 1e-9 ? (-by / sin) * angle : angle > 1 ? angle : 0;
    const ry = sin > 1e-9 ? (bx / sin) * angle : 0;
    const spin = clamp(wrapPi(this.yawTarget - this.yaw) * 2.2, -1.8, 1.8) * clamp(R[8]!, 0, 1);
    const MAX_RATE = 7;
    const want0 = clamp(rx * this.attP, -MAX_RATE, MAX_RATE) + spin * R[6]!;
    const want1 = clamp(ry * this.attP, -MAX_RATE, MAX_RATE) + spin * R[7]!;
    const want2 = spin * R[8]!;

    // The setpoint in Euler angles, for the horizon and the Blackbox.
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);
    state.setpoint.pitch = Math.atan2(-(aN * cy + aE * sy), G);
    state.setpoint.roll = Math.atan2((-aN * sy + aE * cy) * Math.cos(state.setpoint.pitch), G);
    state.setpoint.yaw = this.yawTarget;

    // ── Rates ─────────────────────────────────────────────────────────────────────────────────
    const J = hw.airframe.inertia;
    const lp = 1 - Math.exp(-dt * 2 * Math.PI * 75);
    const { wf, dw, rInt, rateP, rateLimit } = this;
    const torque = this.tmp;
    for (let i = 0; i < 3; i++) {
      const old = wf[i]!;
      wf[i]! += (w[i]! - old) * lp;
      dw[i]! += ((wf[i]! - old) / dt - dw[i]!) * lp;
      const e = (i === 0 ? want0 : i === 1 ? want1 : want2) - w[i]!;
      if (lifted && !this.saturated) rInt[i] = clamp(rInt[i]! + e * rateP[i]! * 2.5 * dt, -rateLimit[i]!, rateLimit[i]!);
      torque[i] = J[i]! * (rateP[i]! * e + rInt[i]! - (i < 2 ? 0.4 * dw[i]! : 0));
    }
    // A motor that speeds up twists the frame at once, its drag follows later. The low-pass cancels that kick.
    this.yawTorque += (torque[2]! - this.yawTorque) * Math.min(1, dt / Math.max(hw.airframe.yawLeadS, dt));
    torque[2] = this.yawTorque;
    const t0 = torque[0]! + (J[2] - J[1]) * w[1]! * w[2]!;
    const t1 = torque[1]! + (J[0] - J[2]) * w[2]! * w[0]!;
    const t2 = torque[2]! + (J[1] - J[0]) * w[0]! * w[1]!;
    // Upside down, thrust only makes things worse.
    if (R[8]! < 0.2) thrust = Math.min(thrust, mass * G * 0.4);
    this.allocate(thrust, t0, t1, t2, api);
  }

  /** Splits thrust and torques over the motors. Roll and pitch win over thrust, thrust wins over yaw. */
  private allocate(thrust: number, roll: number, pitch: number, yaw: number, api: FcApi): void {
    const { n, mix, t, pins, hw } = this;
    const { maxThrustN, nominalV, throttleCurve: c } = hw.airframe;
    const ratio = nominalV > 0 ? this.volts / nominalV : 1;
    const top = maxThrustN * clamp(ratio, 0.6, 1.25);
    const floor = top * 0.012;
    let hi = -Infinity;
    let lo = Infinity;
    for (let i = 0; i < n; i++) {
      const v = mix[i * 4 + 1]! * roll + mix[i * 4 + 2]! * pitch;
      t[i] = v;
      hi = Math.max(hi, v);
      lo = Math.min(lo, v);
    }
    this.saturated = false;
    if (hi - lo > top - floor) {
      const k = (top - floor) / (hi - lo);
      for (let i = 0; i < n; i++) t[i]! *= k;
      this.saturated = true;
    }
    hi = -Infinity;
    lo = Infinity;
    for (let i = 0; i < n; i++) {
      t[i]! += mix[i * 4]! * thrust;
      hi = Math.max(hi, t[i]!);
      lo = Math.min(lo, t[i]!);
    }
    const shift = hi > top ? top - hi : lo < floor ? Math.min(floor - lo, top - hi) : 0;
    if (Math.abs(shift) > top * 0.02) this.saturated = true;
    let k = 1;
    for (let i = 0; i < n; i++) {
      t[i]! += shift;
      const y = mix[i * 4 + 3]! * yaw;
      if (y > 1e-12) k = Math.min(k, (top - t[i]!) / y);
      else if (y < -1e-12) k = Math.min(k, (floor - t[i]!) / y);
    }
    k = clamp(k, 0, 1);
    for (let i = 0; i < n; i++) {
      const T = t[i]! + mix[i * 4 + 3]! * yaw * k;
      const w = Math.sqrt(Math.max(T, 0) / maxThrustN);
      api.writeMotor(pins[i]!, (c[0] + w * (c[1] + w * (c[2] + w * c[3]))) / ratio);
    }
  }
}

/** Bᵀ(BBᵀ)⁻¹ for rows of [thrust, roll, pitch, yaw] effectiveness per motor. Rows of the result belong to motors. */
export const pseudoInverse = (rows: readonly (readonly [number, number, number, number])[]): Float64Array => {
  const n = rows.length;
  const a = Array.from({ length: 4 }, (_, i) => Array.from({ length: 8 }, (__, j) => (j < 4 ? rows.reduce((s, r) => s + r[i]! * r[j]!, 0) : j - 4 === i ? 1 : 0)));
  for (let i = 0; i < 4; i++) {
    // Scale-free pivoting: an axis without any authority gets no output instead of a division by zero.
    const best = a.slice(i).reduce((b, _, k) => (Math.abs(a[i + k]![i]!) > Math.abs(a[b]![i]!) ? i + k : b), i);
    [a[i], a[best]] = [a[best]!, a[i]!];
    const p = a[i]![i]!;
    if (Math.abs(p) < 1e-12) {
      for (let j = 0; j < 8; j++) a[i]![j] = 0;
      continue;
    }
    for (let j = 0; j < 8; j++) a[i]![j]! /= p;
    for (let r = 0; r < 4; r++) {
      if (r === i) continue;
      const f = a[r]![i]!;
      for (let j = 0; j < 8; j++) a[r]![j]! -= f * a[i]![j]!;
    }
  }
  const out = new Float64Array(n * 4);
  rows.forEach((r, m) => {
    for (let k = 0; k < 4; k++) for (let i = 0; i < 4; i++) out[m * 4 + k]! += r[i]! * a[i]![4 + k]!;
  });
  return out;
};
