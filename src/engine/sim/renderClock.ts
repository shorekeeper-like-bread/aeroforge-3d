import { lerp } from '../math/index.ts';
import type { RecordRing } from './telemetry.ts';
import { TEL, TEL_HZ } from './telemetry.ts';

/** The picture runs this far behind the newest record, so that there is always one to interpolate towards. */
const LAG_S = 0.012;

/**
 * Turns records that arrive in bursts into steady motion: a clock of its own that follows the simulation without
 * jumping. Positions are fractional record numbers.
 */
export class RenderClock {
  /** The moment on display, in records. */
  at = 0;
  private timeScale = 1;

  setTimeScale(k: number): void {
    this.timeScale = k;
  }

  /** Jumps to the newest record. */
  sync(ring: RecordRing): void {
    this.at = Math.max(ring.first, ring.count - 1);
  }

  /** Moves the display on by `dt` seconds of wall-clock time. Returns false while there is nothing to show. */
  follow(ring: RecordRing, dt: number): boolean {
    const newest = ring.count - 1;
    if (newest < 1) return false;
    const goal = Math.max(ring.first, newest - Math.max(1, LAG_S * TEL_HZ * this.timeScale));
    this.at += dt * TEL_HZ * this.timeScale;
    const error = goal - this.at;
    // Far off (a pause, a tab in the background): jump. Otherwise close the gap over a few frames.
    if (Math.abs(error) > TEL_HZ * 0.25) this.at = goal;
    else this.at += error * Math.min(1, dt * 6);
    this.at = Math.min(newest, Math.max(ring.first, this.at));
    return true;
  }
}

/** Slots that turn: everything else is interpolated linearly or taken as it is. */
const QUATS = [TEL.quat, TEL.parcel + 3, TEL.pack + 3];
/** Values that mean nothing half-way. */
const DISCRETE = [TEL.armed, TEL.phase, TEL.boots, TEL.linkOk, TEL.lost, TEL.escDead, TEL.scan, TEL.contacts, TEL.gpsSats, TEL.buzzer];
const ANGLES = [TEL.att, TEL.att + 1, TEL.att + 2, TEL.est, TEL.est + 1, TEL.est + 2, TEL.set, TEL.set + 1, TEL.set + 2, TEL.heading];

const mixAngle = (a: number, b: number, t: number): number => {
  let d = b - a;
  d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
  return a + d * t;
};

/** Writes the state between two records into `out`. */
export const sampleRing = (ring: RecordRing, at: number, out: Float32Array): void => {
  const { data, stride } = ring;
  const k = Math.min(Math.max(Math.floor(at), ring.first), ring.count - 1);
  const next = Math.min(k + 1, ring.count - 1);
  const t = Math.min(1, Math.max(0, at - k));
  const a = ring.offset(k);
  const b = ring.offset(next);
  for (let i = 0; i < stride; i++) out[i] = lerp(data[a + i]!, data[b + i]!, t);
  for (const i of DISCRETE) out[i] = data[a + i]!;
  for (const i of ANGLES) out[i] = mixAngle(data[a + i]!, data[b + i]!, t);
  for (const q of QUATS) {
    let dot = 0;
    for (let i = q; i < q + 4; i++) dot += data[a + i]! * data[b + i]!;
    const sign = dot < 0 ? -1 : 1;
    let len = 0;
    for (let i = q; i < q + 4; i++) {
      out[i] = data[a + i]! * (1 - t) + sign * data[b + i]! * t;
      len += out[i]! * out[i]!;
    }
    const n = 1 / Math.sqrt(len);
    for (let i = q; i < q + 4; i++) out[i]! *= n;
  }
  // A drone that respawned between two records did not fly from one place to the other.
  const dx = data[b + TEL.pos]! - data[a + TEL.pos]!;
  const dy = data[b + TEL.pos + 1]! - data[a + TEL.pos + 1]!;
  const dz = data[b + TEL.pos + 2]! - data[a + TEL.pos + 2]!;
  if (dx * dx + dy * dy + dz * dz > 1) for (let i = 0; i < stride; i++) out[i] = data[(t < 0.5 ? a : b) + i]!;
};
