/**
 * 03 · HEXACOPTER, FAULT TOLERANT
 *
 * Six motors are two more than a drone needs. This program notices when one stops working and shares its load among
 * the others, in the air, within a tenth of a second:
 *
 *   sticks ─► attitude ─► wanted lift and torques ─► allocator ─► motors
 *                                                        ▲
 *   RPM telemetry ─► health check ───────────────────────┘ which motors still pull
 *
 * Try it: take off in the Flight arena, open Faults and kill any motor.
 *
 * What physics allows. The motors of a hexacopter turn CW and CCW in alternation. Without one of them the drone can still
 * hold roll, pitch and height, but its grip on yaw is almost gone: the motor opposite the dead one has to idle, and no
 * mix of the others turns the nose both ways without tipping the drone. So the allocator ranks its wishes: upright first,
 * then height, the nose last. Losing two opposite motors is survivable too.
 *
 * Sticks: throttle (half = hover), roll and pitch angle, yaw rate.
 */

const DEG = Math.PI / 180;
const G = 9.80665;

// ── Settings ──────────────────────────────────────────────────────────────────────────────────

const MAX_ANGLE = 30 * DEG;
const MAX_YAW_RATE = 120 * DEG;
/** Clockwise mounting angle of the flight controller. It must match the Workbench. */
const BOARD_YAW = 0 * DEG;

/** Loop gains as multiples of how fast the motors react, like in program 02. */
const RATE_P = 0.8;
const RATE_I = 1.8;
const RATE_D = 0.35;
const ANGLE_P = 0.2;
const YAW = 0.45;

/** A motor below this share of the speed it should have is not working. */
const DEAD_BELOW = 0.55;
/** One without a propeller races: far more speed than the throttle explains. */
const BARE_ABOVE = 1.35;
/** How long it must look broken before it counts. */
const VERDICT_S = 0.05;

/** How much a missed newton hurts: lift, roll, pitch, yaw. */
const PRIORITY = [0.2, 1, 1, 0.02] as const;
/** Slight preference for spreading the lift evenly. */
const EVEN = 0.002;
/** Motors in use never stop: least thrust as a share of the maximum. */
const IDLE = 0.004;

// ── What init() learns about the drone ────────────────────────────────────────────────────────

let air: Hardware['airframe'];
let motors: readonly MotorPin[] = [];
let arm = 0.1;
let rateP = 0;
let angleP = 0;
/** effect[i] = what one newton from motor i does: lift, roll, pitch, yaw. In newtons at the end of an arm. */
let effect: number[][] = [];

export function init(hw: Hardware): void {
  air = hw.airframe;
  motors = hw.motors;
  arm = Math.max(...motors.map((m) => Math.hypot(m.x, m.y)));
  effect = motors.map((m) => [1, -m.y / arm, m.x / arm, m.yaw]);
  const bandwidth = 1 / (air.motorTauS + 0.004);
  rateP = RATE_P * bandwidth;
  angleP = ANGLE_P * bandwidth;
}

// ── Motor health ──────────────────────────────────────────────────────────────────────────────

const alive = [true, true, true, true, true, true, true, true];
/** Speed each motor should have by now, as a share of its maximum. */
const expected = [0, 0, 0, 0, 0, 0, 0, 0];
const suspicious = [0, 0, 0, 0, 0, 0, 0, 0];
let lost = 0;

const pace = [0, 0, 0, 0, 0, 0, 0, 0];
const ranking: number[] = [];

function checkMotors(dt: number, sensors: Sensors, api: FcApi): void {
  if (!sensors.esc.ok) return;
  // RPM per expected speed is the same for all healthy motors, whatever its value. The one in the middle of the ranking
  // tells what is usual: even two motors that die at the same moment cannot shift it.
  ranking.length = 0;
  for (let i = 0; i < motors.length; i++) {
    if (!alive[i] || !motors[i]!.rpmTelemetry) continue;
    pace[i] = (sensors.esc.rpm[motors[i]!.pin - 1] ?? 0) / Math.max(expected[i]!, 0.05);
    ranking.push(pace[i]!);
  }
  if (ranking.length < 3) return;
  ranking.sort((a, b) => a - b);
  const usual = ranking[ranking.length >> 1]!;
  for (let i = 0; i < motors.length; i++) {
    if (!alive[i] || !motors[i]!.rpmTelemetry) continue;
    const own = pace[i]!;
    const odd = own < usual * DEAD_BELOW || own > usual * BARE_ABOVE;
    suspicious[i] = odd && expected[i]! > 0.12 ? suspicious[i]! + dt : 0;
    if (suspicious[i]! > VERDICT_S) {
      alive[i] = false;
      lost++;
      api.log(`MOTOR ${motors[i]!.pin} LOST: ${own < usual ? 'it stopped turning' : 'it spins without a propeller'}. ${motors.length - lost} motors left, land soon.`);
    }
  }
}

// ── Allocator ─────────────────────────────────────────────────────────────────────────────────

/** Thrust of every motor in newtons. Kept between ticks: the next answer is close to the last one. */
const thrust = [0, 0, 0, 0, 0, 0, 0, 0];
const missing = [0, 0, 0, 0];

/**
 * Finds the thrusts that come closest to the wanted lift and torques. A motor can only push, never harder than its
 * maximum, and a dead one not at all. The method is plain: visit one motor after the other, give each the thrust that
 * helps most with what is still missing, and go round again. PRIORITY settles conflicts.
 */
function allocate(lift: number, roll: number, pitch: number, yaw: number, top: number): void {
  const n = motors.length;
  const share = lift / Math.max(1, n - lost);
  missing[0] = lift;
  missing[1] = roll;
  missing[2] = pitch;
  missing[3] = yaw;
  for (let i = 0; i < n; i++) {
    if (!alive[i]) thrust[i] = 0;
    for (let k = 0; k < 4; k++) missing[k]! -= effect[i]![k]! * thrust[i]!;
  }
  for (let round = 0; round < 12; round++) {
    for (let i = 0; i < n; i++) {
      if (!alive[i]) continue;
      const e = effect[i]!;
      let gain = EVEN * (share - thrust[i]!);
      let cost = EVEN;
      for (let k = 0; k < 4; k++) {
        gain += PRIORITY[k]! * e[k]! * missing[k]!;
        cost += PRIORITY[k]! * e[k]! * e[k]!;
      }
      const next = Math.max(IDLE * top, Math.min(top, thrust[i]! + gain / cost));
      for (let k = 0; k < 4; k++) missing[k]! -= e[k]! * (next - thrust[i]!);
      thrust[i] = next;
    }
  }
}

// ── Attitude ──────────────────────────────────────────────────────────────────────────────────

/** Which way is down, in the drone's own axes (forward, right, down). Level: 0, 0, 1. */
let dx = 0;
let dy = 0;
let dz = 1;
let yaw = 0;
const bias = [0, 0, 0];

function updateAttitude(dt: number, gx: number, gy: number, gz: number, ax: number, ay: number, az: number, trust: number): void {
  // The world stands still, so in the drone's axes "down" turns against the gyro.
  const x = dx + (dy * gz - dz * gy) * dt;
  const y = dy + (dz * gx - dx * gz) * dt;
  const z = dz + (dx * gy - dy * gx) * dt;
  const a = Math.sqrt(ax * ax + ay * ay + az * az);
  // At rest the accelerometer points up. In a manoeuvre it does not, and the total differs from 1 g.
  const k = Math.abs(a - G) < 0.12 * G ? trust * dt : 0;
  dx = x + k * (-ax / Math.max(a, 1) - x);
  dy = y + k * (-ay / Math.max(a, 1) - y);
  dz = z + k * (-az / Math.max(a, 1) - z);
  const n = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
  dx *= n;
  dy *= n;
  dz *= n;
  yaw = wrap(yaw + ((gy * dy + gz * dz) / Math.max(0.1, dy * dy + dz * dz)) * dt);
}

const limit = (v: number, max: number): number => Math.max(-max, Math.min(max, v));
const wrap = (a: number): number => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

// ── Rate control ──────────────────────────────────────────────────────────────────────────────

const integral = [0, 0, 0];
const lastRate = [0, 0, 0];
const slope = [0, 0, 0];

/** Torque in N·m that brings one axis to the wanted rate. A softer loop also integrates more slowly, or it would swing. */
function rateLoop(axis: 0 | 1 | 2, dt: number, wanted: number, rate: number, softness: number, integrate: boolean): number {
  const gain = rateP * softness;
  const error = wanted - rate;
  const patience = Math.max(0, 1 - Math.abs(error) / 1.5);
  integral[axis] = integrate ? limit(integral[axis]! + error * patience * gain * RATE_I * softness ** 2 * dt, 10 * gain) : 0;
  slope[axis]! += ((rate - lastRate[axis]!) / dt - slope[axis]!) * Math.min(1, dt * 2 * Math.PI * 50);
  lastRate[axis] = rate;
  return air.inertia[axis] * (gain * error + integral[axis]! - (axis === 2 ? 0 : RATE_D * slope[axis]!));
}

// ── Failsafe descent ──────────────────────────────────────────────────────────────────────────

let height = 0;
let climb = 0;
let resting = 0;

function updateClimb(dt: number, sensors: Sensors, ax: number, ay: number, az: number): void {
  climb += (-(ax * dx + ay * dy + az * dz) - G) * dt;
  height += climb * dt;
  if (sensors.baro.fresh) {
    const error = sensors.baro.altM - height;
    height += 0.08 * error;
    climb += 0.08 * error;
  }
}

/** Lift for a gentle descent. 0 once the drone has stopped sinking, because then it stands on something. */
function landingLift(dt: number, sensors: Sensors, weight: number): number {
  if (!sensors.baro.ok) return weight * 0.92;
  resting = climb > -0.25 ? resting + dt : 0;
  return resting > 1.5 ? 0 : weight * (1 + limit(0.35 * (-1.2 - climb), 0.35));
}

// ── Main loop ─────────────────────────────────────────────────────────────────────────────────

let started = false;
let yawSet = 0;
let yawTorque = 0;
let volts = 0;
let clock = 0;

export function loop(dt: number, sensors: Sensors, rc: RcInput, state: FcState, api: FcApi): void {
  const { imu } = sensors;
  const c = Math.cos(BOARD_YAW);
  const s = Math.sin(BOARD_YAW);
  const rawX = c * imu.gx - s * imu.gy;
  const rawY = s * imu.gx + c * imu.gy;
  const ax = c * imu.ax - s * imu.ay;
  const ay = s * imu.ax + c * imu.ay;
  const { az } = imu;
  clock += dt;

  if (!started) {
    started = true;
    volts = air.nominalV;
    height = sensors.baro.altM;
    // After a reset in mid-air the last estimate is the best guess: a falling drone cannot feel which way is down.
    const a = state.attitude;
    dx = -Math.sin(a.pitch);
    dy = Math.sin(a.roll) * Math.cos(a.pitch);
    dz = Math.cos(a.roll) * Math.cos(a.pitch);
    yaw = a.yaw;
    if (motors.some((m) => !m.rpmTelemetry)) api.log('Some ESCs report no RPM: a failure of their motors cannot be detected.');
  }
  if (!rc.armed && Math.abs(rawX) + Math.abs(rawY) + Math.abs(imu.gz) < 0.2) {
    bias[0]! += (rawX - bias[0]!) * dt * 2;
    bias[1]! += (rawY - bias[1]!) * dt * 2;
    bias[2]! += (imu.gz - bias[2]!) * dt * 2;
  }
  const gx = rawX - bias[0]!;
  const gy = rawY - bias[1]!;
  const gz = imu.gz - bias[2]!;
  updateAttitude(dt, gx, gy, gz, ax, ay, az, state.uptimeS < 0.5 ? 10 : 0.15);
  updateClimb(dt, sensors, ax, ay, az);
  if (sensors.battery.volts > 5) volts += (sensors.battery.volts - volts) * Math.min(1, dt / 0.05);
  state.attitude.roll = Math.atan2(dy, dz);
  state.attitude.pitch = Math.asin(limit(-dx, 1));
  state.attitude.yaw = yaw;

  if (!rc.armed) {
    for (let i = 0; i < motors.length; i++) {
      api.writeMotor(motors[i]!.pin, 0);
      expected[i] = thrust[i] = 0;
    }
    integral.fill(0);
    yawTorque = 0;
    yawSet = yaw;
    resting = 0;
    state.setpoint.roll = state.setpoint.pitch = 0;
    state.setpoint.yaw = yaw;
    return;
  }

  // ── Wishes ──
  const weight = air.massKg * G;
  const strongest = (air.maxThrustN * motors.length) / weight;
  let rollSet = rc.roll * MAX_ANGLE;
  let pitchSet = rc.pitch * MAX_ANGLE;
  let yawRate = rc.yaw * MAX_YAW_RATE;
  let lift = 0;
  if (rc.linkOk) {
    const up = Math.max(0, rc.throttle - 0.5) * 2;
    lift = weight * (Math.min(1, rc.throttle * 2) + (strongest - 1) * up * up);
    resting = 0;
  } else {
    rollSet = pitchSet = yawRate = 0;
    lift = landingLift(dt, sensors, weight);
  }
  const flying = lift > 0.15 * weight;
  // With a motor missing the nose goes where it wants: only slow it down.
  yawSet = flying && lost === 0 ? wrap(yaw + limit(wrap(yawSet + yawRate * dt - yaw), 25 * DEG)) : yaw;
  lift /= Math.max(0.6, dz);

  // ── Attitude ─► rates ─► torques ──
  // The turn that carries the present "down" to the wanted one. Works at any attitude, also upside down.
  const wx = -Math.sin(pitchSet);
  const wy = Math.sin(rollSet) * Math.cos(pitchSet);
  const wz = Math.cos(rollSet) * Math.cos(pitchSet);
  const tx = wy * dz - wz * dy;
  const ty = wz * dx - wx * dz;
  const tz = wx * dy - wy * dx;
  const sin = Math.sqrt(tx * tx + ty * ty + tz * tz);
  const angle = Math.atan2(sin, wx * dx + wy * dy + wz * dz);
  const k = sin > 1e-6 ? (limit(angleP * angle, 6) / sin) : 0;
  const turn = yawRate + angleP * YAW * wrap(yawSet - yaw);
  const rollTorque = rateLoop(0, dt, k * tx, gx, 1, flying);
  const pitchTorque = rateLoop(1, dt, k * ty, gy, 1, flying);
  // Speeding a motor up twists the frame at once, its drag follows later: smooth the order, see program 02.
  yawTorque += (rateLoop(2, dt, k * tz + turn, gz, YAW, flying && lost === 0) - yawTorque) * Math.min(1, dt / air.yawLeadS);

  // ── Motors ──
  if (flying) checkMotors(dt, sensors, api);
  const top = air.maxThrustN * Math.min(1.1, volts / air.nominalV);
  if (flying) allocate(lift, rollTorque / arm, pitchTorque / arm, limit(yawTorque / air.yawPerThrust, top), top);
  for (let i = 0; i < motors.length; i++) {
    const w = !alive[i] || lift <= 0 ? 0 : flying ? Math.sqrt(thrust[i]! / air.maxThrustN) : 0.1;
    api.writeMotor(motors[i]!.pin, w > 0 ? throttleFor(w) : 0);
    expected[i]! += (w - expected[i]!) * Math.min(1, dt / air.motorTauS);
  }

  state.setpoint.roll = rollSet;
  state.setpoint.pitch = pitchSet;
  state.setpoint.yaw = yawSet;
  // Green: all well. Flashing red: land.
  api.setLed(lost === 0 ? 0x18ff70 : clock % 0.4 < 0.2 ? 0xff2010 : 0x200000);
  api.setBuzzer(lost > 0 && clock % 1 < 0.12);
  api.plot('motors alive', motors.length - lost);
  api.plot('missing roll N', missing[1]!);
  api.plot('missing yaw N', missing[3]!);
}

/** Throttle for a speed given as a share of the maximum, at the present battery voltage. */
function throttleFor(w: number): number {
  const [c0, c1, c2, c3] = air.throttleCurve;
  return ((c0 + w * (c1 + w * (c2 + w * c3))) * air.nominalV) / Math.max(volts, 5);
}
