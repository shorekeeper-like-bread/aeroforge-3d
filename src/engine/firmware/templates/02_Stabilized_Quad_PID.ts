/**
 * 02 · STABILIZED QUAD, PID
 *
 * A complete flight controller, from the raw gyro to the motor pins:
 *
 *   gyro + accelerometer ─► Madgwick filter ─► attitude
 *   sticks ─► wanted attitude ─► wanted rates ─► torques ─► mixer ─► motors
 *
 * All quantities are physical: radians, newtons, newton metres. The Workbench knows the mass, the inertia and the thrust
 * of what you built, so the same gains fly a cinewhoop and a 7-inch long-range quad.
 *
 * Sticks: throttle (half = hover), roll and pitch angle, yaw rate. Without a radio link the drone levels out and sinks.
 *
 * Tuning: bench ─► Roll seesaw ─► Step response. Change P, flash, run it again and compare the curves.
 */

const DEG = Math.PI / 180;
const G = 9.80665;

// ── Settings ──────────────────────────────────────────────────────────────────────────────────

/** Attitude at full stick. */
const MAX_ANGLE = 40 * DEG;
/** Turn rate at full stick, rad/s. */
const MAX_YAW_RATE = 200 * DEG;
/** Clockwise mounting angle of the flight controller. It must match the Workbench. */
const BOARD_YAW = 0 * DEG;

/**
 * Gains of the rate loop and of the attitude loop around it. P and ANGLE are multiples of how fast the motors react:
 * a motor that needs 30 ms to spin up cannot follow harder gains, however you set them.
 */
const P = 0.85;
const I = 2.2;
const D = 0.35;
const ANGLE = 0.2;
/** Propeller drag turns the nose, and drag is weak: yaw gets softer gains and no D. */
const YAW = 0.5;

/**
 * How strongly the accelerometer corrects the gyro. A drone that speeds up feels its thrust and not gravity, so a strong
 * correction calls a long sprint "level". The gyro is good enough for a gentle one.
 */
const MADGWICK_BETA = 0.01;

/** Motors never stop in flight. */
const IDLE = 0.045;

// ── What init() learns about the drone ────────────────────────────────────────────────────────

let air: Hardware['airframe'];
let motors: readonly MotorPin[] = [];
let sumX2 = 1;
let sumY2 = 1;
let rateP = 0;
let angleP = 0;

export function init(hw: Hardware): void {
  air = hw.airframe;
  motors = hw.motors;
  sumX2 = motors.reduce((s, m) => s + m.x * m.x, 0);
  sumY2 = motors.reduce((s, m) => s + m.y * m.y, 0);
  const bandwidth = 1 / (air.motorTauS + 0.004);
  rateP = P * bandwidth;
  angleP = ANGLE * bandwidth;
}

// ── Attitude ──────────────────────────────────────────────────────────────────────────────────

/** Attitude as a quaternion: turns body axes (forward, right, down) into north, east, down. */
let q0 = 1;
let q1 = 0;
let q2 = 0;
let q3 = 0;
let roll = 0;
let pitch = 0;
let yaw = 0;
/** What the gyro reads at rest, learned while disarmed. */
const bias = [0, 0, 0];

function setAttitude(r: number, p: number, y: number): void {
  const [cr, sr, cp, sp, cy, sy] = [Math.cos(r / 2), Math.sin(r / 2), Math.cos(p / 2), Math.sin(p / 2), Math.cos(y / 2), Math.sin(y / 2)];
  q0 = cr * cp * cy + sr * sp * sy;
  q1 = sr * cp * cy - cr * sp * sy;
  q2 = cr * sp * cy + sr * cp * sy;
  q3 = cr * cp * sy - sr * sp * cy;
}

/** S. Madgwick's filter: integrate the gyro, then step down the gradient towards what the accelerometer calls down. */
function updateAttitude(dt: number, gx: number, gy: number, gz: number, ax: number, ay: number, az: number, beta: number): void {
  let d0 = 0.5 * (-q1 * gx - q2 * gy - q3 * gz);
  let d1 = 0.5 * (q0 * gx + q2 * gz - q3 * gy);
  let d2 = 0.5 * (q0 * gy - q1 * gz + q3 * gx);
  let d3 = 0.5 * (q0 * gz + q1 * gy - q2 * gx);

  // The accelerometer feels thrust, not gravity. Both agree only when the total is close to 1 g.
  const a = Math.sqrt(ax * ax + ay * ay + az * az);
  if (Math.abs(a - G) < 0.15 * G) {
    const f1 = 2 * (q1 * q3 - q0 * q2) + ax / a;
    const f2 = 2 * (q0 * q1 + q2 * q3) + ay / a;
    const f3 = 1 - 2 * (q1 * q1 + q2 * q2) + az / a;
    const s0 = -2 * q2 * f1 + 2 * q1 * f2;
    const s1 = 2 * q3 * f1 + 2 * q0 * f2 - 4 * q1 * f3;
    const s2 = -2 * q0 * f1 + 2 * q3 * f2 - 4 * q2 * f3;
    const s3 = 2 * q1 * f1 + 2 * q2 * f2;
    const s = Math.sqrt(s0 * s0 + s1 * s1 + s2 * s2 + s3 * s3);
    if (s > 1e-9) {
      // Close to the target the step shrinks, or the attitude would rattle around it.
      const k = beta * Math.min(1, s * 20) / s;
      d0 -= k * s0;
      d1 -= k * s1;
      d2 -= k * s2;
      d3 -= k * s3;
    }
  }
  q0 += d0 * dt;
  q1 += d1 * dt;
  q2 += d2 * dt;
  q3 += d3 * dt;
  const n = 1 / Math.sqrt(q0 * q0 + q1 * q1 + q2 * q2 + q3 * q3);
  q0 *= n;
  q1 *= n;
  q2 *= n;
  q3 *= n;
  roll = Math.atan2(2 * (q0 * q1 + q2 * q3), 1 - 2 * (q1 * q1 + q2 * q2));
  pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (q0 * q2 - q3 * q1))));
  yaw = Math.atan2(2 * (q0 * q3 + q1 * q2), 1 - 2 * (q2 * q2 + q3 * q3));
}

// ── PID ───────────────────────────────────────────────────────────────────────────────────────

/** Rate controller of one axis. Its output is an angular acceleration, rad/s². */
class RateLoop {
  integral = 0;
  private last = 0;
  private slope = 0;
  private readonly softness: number;

  /** 1 for full gains. A softer loop also integrates more slowly, or it would swing. */
  constructor(softness = 1) {
    this.softness = softness;
  }

  run(dt: number, wanted: number, rate: number, integrate: boolean): number {
    const gain = rateP * this.softness;
    const error = wanted - rate;
    // The integral is for small errors that last: a heavy battery, a bent arm. Large ones are over soon and must not
    // wind it up, or the drone would swing back too far.
    const patience = Math.max(0, 1 - Math.abs(error) / 1.5);
    this.integral = integrate ? limit(this.integral + error * patience * gain * I * this.softness ** 2 * dt, 12 * gain) : 0;
    // The derivative is taken from the gyro, not from the error: a stick flick must not kick the motors. 60 Hz low-pass.
    this.slope += ((rate - this.last) / dt - this.slope) * Math.min(1, dt * 2 * Math.PI * 60);
    this.last = rate;
    return gain * error + this.integral - (this.softness < 1 ? 0 : D * this.slope);
  }
}

const rollLoop = new RateLoop();
const pitchLoop = new RateLoop();
const yawLoop = new RateLoop(YAW);

const limit = (v: number, max: number): number => Math.max(-max, Math.min(max, v));
const wrap = (a: number): number => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

// ── Height, only for the failsafe ─────────────────────────────────────────────────────────────

let height = 0;
let climb = 0;
let grounded = 0;

function updateClimb(dt: number, sensors: Sensors, ax: number, ay: number, az: number): void {
  const down = 2 * (q1 * q3 - q0 * q2) * ax + 2 * (q0 * q1 + q2 * q3) * ay + (1 - 2 * (q1 * q1 + q2 * q2)) * az;
  climb += (-down - G) * dt;
  height += climb * dt;
  if (sensors.baro.fresh) {
    const error = sensors.baro.altM - height;
    height += 0.08 * error;
    climb += 0.08 * error;
  }
}

/** Total lift for a gentle descent. Returns 0 once the drone has stopped sinking, because then it stands on something. */
function landingLift(dt: number, sensors: Sensors, weight: number): number {
  if (!sensors.baro.ok) return weight * 0.92;
  grounded = climb > -0.25 ? grounded + dt : 0;
  return grounded > 1.5 ? 0 : weight * (1 + limit(0.35 * (-1.2 - climb), 0.35));
}

// ── Main loop ─────────────────────────────────────────────────────────────────────────────────

let started = false;
let yawSet = 0;
let yawTorque = 0;
let volts = 0;
const thrusts = [0, 0, 0, 0, 0, 0, 0, 0];

export function loop(dt: number, sensors: Sensors, rc: RcInput, state: FcState, api: FcApi): void {
  // Sensor axes ─► drone axes, for a board that is not mounted straight ahead.
  const { imu } = sensors;
  const c = Math.cos(BOARD_YAW);
  const s = Math.sin(BOARD_YAW);
  const rawX = c * imu.gx - s * imu.gy;
  const rawY = s * imu.gx + c * imu.gy;
  const ax = c * imu.ax - s * imu.ay;
  const ay = s * imu.ax + c * imu.ay;
  const az = imu.az;

  if (!started) {
    started = true;
    volts = air.nominalV;
    height = sensors.baro.altM;
    // On the ground the accelerometer shows which way is down. After a crash in mid-air the drone falls and feels
    // nothing: then the last estimate, which survives a reset, is the better guess.
    if (Math.sqrt(ax * ax + ay * ay + az * az) > 0.7 * G) setAttitude(Math.atan2(-ay, -az), Math.atan2(ax, Math.sqrt(ay * ay + az * az)), state.attitude.yaw);
    else setAttitude(state.attitude.roll, state.attitude.pitch, state.attitude.yaw);
  }

  if (!rc.armed && Math.abs(rawX) + Math.abs(rawY) + Math.abs(imu.gz) < 0.2) {
    bias[0]! += (rawX - bias[0]!) * dt * 2;
    bias[1]! += (rawY - bias[1]!) * dt * 2;
    bias[2]! += (imu.gz - bias[2]!) * dt * 2;
  }
  const gx = rawX - bias[0]!;
  const gy = rawY - bias[1]!;
  const gz = imu.gz - bias[2]!;
  updateAttitude(dt, gx, gy, gz, ax, ay, az, state.uptimeS < 0.5 ? 1 : MADGWICK_BETA);
  updateClimb(dt, sensors, ax, ay, az);
  if (sensors.battery.volts > 5) volts += (sensors.battery.volts - volts) * Math.min(1, dt / 0.05);
  state.attitude.roll = roll;
  state.attitude.pitch = pitch;
  state.attitude.yaw = yaw;

  if (!rc.armed) {
    for (const m of motors) api.writeMotor(m.pin, 0);
    rollLoop.integral = pitchLoop.integral = yawLoop.integral = yawTorque = 0;
    yawSet = yaw;
    grounded = 0;
    state.setpoint.roll = state.setpoint.pitch = 0;
    state.setpoint.yaw = yaw;
    return;
  }

  // ── Wanted attitude and lift ──
  const weight = air.massKg * G;
  const strongest = (air.maxThrustN * motors.length) / weight;
  let rollSet = rc.roll * MAX_ANGLE;
  let pitchSet = rc.pitch * MAX_ANGLE;
  let yawRate = rc.yaw * MAX_YAW_RATE;
  let lift = 0;
  if (rc.linkOk) {
    // Half stick carries the weight. The upper half reaches for full power, gently at first.
    const up = Math.max(0, rc.throttle - 0.5) * 2;
    lift = weight * (Math.min(1, rc.throttle * 2) + (strongest - 1) * up * up);
    grounded = 0;
  } else {
    rollSet = pitchSet = yawRate = 0;
    lift = landingLift(dt, sensors, weight);
  }
  const flying = lift > 0.15 * weight;
  yawSet = flying ? wrap(yawSet + yawRate * dt) : yaw;
  // The nose may lag behind the stick, but not by more than this.
  yawSet = wrap(yaw + limit(wrap(yawSet - yaw), 30 * DEG));
  // Tilted thrust carries less: add what is missing.
  lift /= Math.max(0.6, Math.cos(roll) * Math.cos(pitch));

  // ── Attitude ─► rates ─► torques ──
  const rollRate = angleP * (rollSet - roll);
  const pitchRate = angleP * (pitchSet - pitch);
  const turnRate = yawRate + angleP * YAW * wrap(yawSet - yaw);
  const [Jx, Jy, Jz] = air.inertia;
  const rollTorque = Jx * rollLoop.run(dt, rollRate, gx, flying);
  const pitchTorque = Jy * pitchLoop.run(dt, pitchRate, gy, flying);
  // A motor that speeds up twists the frame the other way at once, long before its drag has grown. This low-pass cancels
  // the kick. Without it the yaw loop is about five times stronger than intended, and all motors rattle.
  yawTorque += (Jz * yawLoop.run(dt, turnRate, gz, flying) - yawTorque) * Math.min(1, dt / air.yawLeadS);

  // ── Mixer ──
  // Lift spreads evenly. Roll right needs more thrust on the left, pitch up more in front, yaw right more from the
  // counter-clockwise motors. In standard order, for a quad:
  //
  //      M4 CW   roll +  pitch +  yaw −     M2 CCW  roll −  pitch +  yaw +
  //      M3 CCW  roll +  pitch −  yaw +     M1 CW   roll −  pitch −  yaw −
  const n = motors.length;
  let low = Infinity;
  let high = -Infinity;
  motors.forEach((m, i) => {
    const t = (-rollTorque * m.y) / sumY2 + (pitchTorque * m.x) / sumX2 + limit((yawTorque * m.yaw) / (n * air.yawPerThrust), 0.12 * air.maxThrustN);
    thrusts[i] = t;
    low = Math.min(low, t);
    high = Math.max(high, t);
  });
  // Keep the differences between the motors, they balance the drone. The lift gives way when a motor hits its limit.
  const top = air.maxThrustN * Math.min(1.1, volts / air.nominalV);
  const shrink = Math.min(1, top / Math.max(high - low, 1e-9));
  const base = Math.max(-low * shrink, Math.min(lift / n, top - high * shrink));
  motors.forEach((m, i) => {
    api.writeMotor(m.pin, flying ? Math.max(IDLE, throttleFor(base + thrusts[i]! * shrink)) : lift > 0 ? IDLE : 0);
  });

  state.setpoint.roll = rollSet;
  state.setpoint.pitch = pitchSet;
  state.setpoint.yaw = yawSet;
  api.plot('roll rate', gx);
  api.plot('roll rate wanted', rollRate);
  api.plot('pitch rate', gy);
  api.plot('pitch rate wanted', pitchRate);
  api.plot('roll I', rollLoop.integral);
  api.plot('pitch I', pitchLoop.integral);
}

/** Throttle that makes one motor push with this force, at the present battery voltage. */
function throttleFor(newton: number): number {
  const w = Math.sqrt(Math.max(0, newton) / air.maxThrustN);
  const [c0, c1, c2, c3] = air.throttleCurve;
  return ((c0 + w * (c1 + w * (c2 + w * c3))) * air.nominalV) / Math.max(volts, 5);
}
