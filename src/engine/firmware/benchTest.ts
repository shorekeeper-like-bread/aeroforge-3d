import { clamp, wrapPi } from '../math/index.ts';
import type { ArmBlock, SimSession } from '../sim/simSession.ts';

/**
 * Step-response tester of the bench. It flies the sticks by itself: boot, arm, spool up, disturb, watch. It runs inside
 * the simulation, so its timing is exact to one physics step.
 */
export type StepAxis = 'roll' | 'pitch' | 'yaw';
/** `stick`: the pilot asks for another attitude at once. `knock`: somebody hits the airframe. */
export type StepInput = 'stick' | 'knock';

export interface StepPlan {
  readonly axis: StepAxis;
  readonly input: StepInput;
  /** Stick deflection, or the strength of the knock as a share of `KNOCK_RATE`. 0 to 1. */
  readonly size: number;
  /** Stick position during the test. */
  readonly throttle: number;
}

/** Samples at the physics rate. Angles in radians; time 0 is the moment of the disturbance. */
export interface StepTrace {
  readonly dt: number;
  /** Seconds before time 0 that were recorded as well. */
  readonly lead: number;
  readonly setpoint: Float32Array;
  readonly actual: Float32Array;
}

export interface StepMetrics {
  /** 10 to 90 % of the step, seconds. */
  readonly riseS: number | null;
  /** Share of the step by which the response shot past its target. */
  readonly overshoot: number;
  /** From the disturbance until the response stays inside its band, seconds. */
  readonly settleS: number | null;
  /** What is left at the end, radians. */
  readonly errorRad: number;
  /** Height of the step, or the largest deflection after a knock, radians. */
  readonly sizeRad: number;
  /** Swings through the target after the first arrival. */
  readonly swings: number;
  /** Turning rate that is left at the end, root mean square, rad/s. A rate loop with too much gain shakes fast but not far. */
  readonly shake: number;
}

export type StepVerdict = 'good' | 'sluggish' | 'overshoot' | 'oscillating' | 'offset' | 'no-reaction' | 'lost';

export type StepResult =
  | { readonly ok: true; readonly plan: StepPlan; readonly trace: StepTrace; readonly metrics: StepMetrics; readonly verdict: StepVerdict }
  | { readonly ok: false; readonly plan: StepPlan; readonly why: 'no-boot' | 'crashed' | ArmBlock };

const DT = 0.002;
const LEAD_S = 0.2;
/** Propeller drag is a weak lever: everything about yaw takes longer. */
const HOLD_S: Record<StepAxis, number> = { roll: 1.6, pitch: 1.6, yaw: 3 };
/** Rate that the hardest knock gives to the airframe, rad/s. */
export const KNOCK_RATE: Record<StepAxis, number> = { roll: 10, pitch: 10, yaw: 4 };
const SPOOL_S = 0.5;
const REST_S = 1.3;
/** Settled means within this share of the step. */
const BAND: Record<StepAxis, number> = { roll: 0.08, pitch: 0.08, yaw: 0.2 };
/** A tuned drone rests at 0.01 to 0.1 rad/s, a rattling one at more than 1. */
const MAX_SHAKE = 0.35;
const AXIS: Record<StepAxis, 0 | 1 | 2> = { roll: 0, pitch: 1, yaw: 2 };

const mean = (a: Float32Array, from: number, to: number): number => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += a[i]!;
  return sum / Math.max(1, to - from);
};

/** Turns a recorded step into the numbers a control engineer asks for. */
export const analyseStep = (trace: StepTrace, input: StepInput, axis: StepAxis = 'roll'): { metrics: StepMetrics; verdict: StepVerdict } => {
  const { dt, setpoint: r, actual: y } = trace;
  const n = y.length;
  const at = Math.round(trace.lead / dt);
  const band = BAND[axis];
  const tail = Math.floor(n - (n - at) * 0.2);
  const y0 = mean(y, 0, at);
  const end = mean(y, tail, n);
  const target = input === 'stick' ? mean(r, tail, n) : y0;

  // The response on a scale from 0 (before) to 1 (target); after a knock from 0 (undisturbed) to 1 (peak).
  let size = target - y0;
  if (input === 'knock') for (let i = at; i < n; i++) if (Math.abs(y[i]! - y0) > Math.abs(size)) size = y[i]! - y0;
  // Nothing moved: there is no scale to measure on.
  if (Math.abs(size) < 1e-6) return { metrics: { riseS: null, overshoot: 0, settleS: null, errorRad: 0, sizeRad: 0, swings: 0, shake: 0 }, verdict: 'no-reaction' };
  const reached = (i: number): number => (y[i]! - y0) / size;
  const goal = input === 'stick' ? 1 : 0;

  let t10 = -1;
  let t90 = -1;
  let peak = -Infinity;
  let low = Infinity;
  let last = at;
  let swings = 0;
  let side = 0;
  for (let i = at; i < n; i++) {
    const v = reached(i);
    if (t10 < 0 && v >= 0.1) t10 = i;
    if (t90 < 0 && v >= 0.9) t90 = i;
    peak = Math.max(peak, v);
    low = Math.min(low, v);
    if (Math.abs(v - goal) > band) last = i + 1;
    // Count crossings with hysteresis, so that noise does not count.
    const s = v - goal > band ? 1 : v - goal < -band ? -1 : 0;
    if (s !== 0 && s !== side) {
      if (side !== 0) swings++;
      side = s;
    }
  }
  let shake = 0;
  for (let i = tail + 1; i < n; i++) shake += ((y[i]! - y[i - 1]!) / dt) ** 2;
  shake = Math.sqrt(shake / Math.max(1, n - tail - 1));
  const metrics: StepMetrics = {
    riseS: input === 'stick' && t10 >= 0 && t90 >= 0 ? (t90 - t10) * dt : null,
    overshoot: Math.max(0, input === 'stick' ? peak - 1 : -low),
    settleS: last < n - 0.1 / dt ? (last - at) * dt : null,
    errorRad: target - end,
    sizeRad: Math.abs(size),
    swings,
    shake,
  };

  const DEG = Math.PI / 180;
  let worst = 0;
  for (let i = at; i < n; i++) worst = Math.max(worst, Math.abs(y[i]!));
  // Short of the target but still on its way there is a matter of time, not of a missing integral.
  const half = Math.floor((tail + n) / 2);
  const creeping = Math.abs(target - mean(y, half, n)) < Math.abs(target - mean(y, tail, half)) - 0.02 * Math.abs(size);
  let verdict: StepVerdict = 'good';
  if (Math.abs(size) < 0.5 * DEG) verdict = 'no-reaction';
  else if (worst > Math.max(50 * DEG, 2.2 * Math.abs(target))) verdict = 'lost';
  else if (swings >= 4 || (metrics.settleS === null && swings >= 2) || shake > MAX_SHAKE) verdict = 'oscillating';
  else if (metrics.overshoot > (input === 'stick' ? 0.25 : 0.5)) verdict = 'overshoot';
  else if (Math.abs(metrics.errorRad) > Math.max(0.1 * Math.abs(size), (axis === 'yaw' ? 2 : 1) * DEG)) verdict = creeping ? 'sluggish' : 'offset';
  else if ((metrics.riseS ?? 0) > 0.55 || metrics.settleS === null || metrics.settleS > (axis === 'yaw' ? 2.4 : input === 'stick' ? 0.9 : 1.4)) verdict = 'sluggish';
  return { metrics, verdict };
};

/** One run of the tester. Call `tick` before every physics step until it returns a result. */
export class StepTest {
  readonly plan: StepPlan;
  private readonly setpoint: Float32Array;
  private readonly actual: Float32Array;
  private stage: 'boot' | 'arm' | 'spool' | 'record' = 'boot';
  private clock = 0;
  private at = 0;
  private bootCount = 0;
  private yaw0 = 0;

  /** Switches the drone off and on again, so that every test starts from the same state. */
  constructor(session: SimSession, plan: StepPlan) {
    this.plan = { ...plan, size: clamp(plan.size, 0.05, 1), throttle: clamp(plan.throttle, 0, 1) };
    const n = Math.round((LEAD_S + HOLD_S[plan.axis]) / DT);
    this.setpoint = new Float32Array(n);
    this.actual = new Float32Array(n);
    session.respawn();
  }

  /** Reads the attitude of the last step and moves the sticks for the next one. */
  tick(session: SimSession): StepResult | null {
    const { sticks } = session;
    const { plan } = this;
    this.clock += DT;
    if (this.stage === 'boot') {
      if (session.phase === 'running') {
        if (this.clock > 1.6) this.enter('arm');
      } else if (session.phase === 'halted' || this.clock > 6) return this.fail(session, 'no-boot');
      return null;
    }
    if (this.stage === 'arm') {
      sticks.arm = true;
      if (session.armed) {
        this.bootCount = session.bootCount;
        this.enter('spool');
      } else if (this.clock > 0.5) return this.fail(session, session.armBlock() ?? 'BOOTING');
      return null;
    }
    if (session.bootCount !== this.bootCount || !session.armed) return this.fail(session, 'crashed');
    if (this.stage === 'spool') {
      sticks.throttle = plan.throttle * Math.min(1, this.clock / SPOOL_S);
      if (this.clock > SPOOL_S + REST_S) this.enter('record');
      return null;
    }

    const attitude = session.attitude();
    const a = AXIS[plan.axis];
    const set = session.setpoint(a);
    const now = a === 0 ? attitude.roll : a === 1 ? attitude.pitch : attitude.yaw;
    if (this.at === 0) this.yaw0 = a === 2 ? now : 0;
    this.setpoint[this.at] = wrapPi(set - this.yaw0);
    this.actual[this.at] = wrapPi(now - this.yaw0);
    this.at++;
    if (this.at === Math.round(LEAD_S / DT)) {
      if (plan.input === 'stick') sticks[plan.axis] = plan.size;
      else session.knock(a, plan.size * KNOCK_RATE[plan.axis]);
    }
    if (this.at < this.actual.length) return null;
    this.release(session);
    const trace: StepTrace = { dt: DT, lead: LEAD_S, setpoint: this.setpoint, actual: this.actual };
    return { ok: true, plan, trace, ...analyseStep(trace, plan.input, plan.axis) };
  }

  /** Hands the sticks back, motors off. */
  release(session: SimSession): void {
    const { sticks } = session;
    sticks.arm = false;
    sticks.throttle = sticks.roll = sticks.pitch = sticks.yaw = 0;
  }

  private enter(stage: StepTest['stage']): void {
    this.stage = stage;
    this.clock = 0;
  }

  private fail(session: SimSession, why: Extract<StepResult, { ok: false }>['why']): StepResult {
    this.release(session);
    return { ok: false, plan: this.plan, why };
  }
}
