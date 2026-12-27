import { clamp } from '../engine/math/index.ts';

/** Reading of gamepads and of radio transmitters that show up as a joystick over USB. Knows nothing about the DOM. */

export const CHANNELS = ['throttle', 'yaw', 'pitch', 'roll'] as const;
export type Channel = (typeof CHANNELS)[number];

/** One stick axis: which raw axis, its measured travel and the direction. */
export interface AxisMap {
  readonly axis: number;
  readonly min: number;
  readonly centre: number;
  readonly max: number;
  readonly invert: boolean;
}

export interface PadProfile {
  readonly axes: Readonly<Record<Channel, AxisMap>>;
  /** Share of the travel around the centre that counts as centred. */
  readonly deadband: number;
  /** The throttle stick is pulled to its middle by a spring, as on every game controller. */
  readonly sprung: boolean;
  /** A switch on this axis arms the drone; −1 for controllers that arm with a button. */
  readonly armAxis: number;
}

const axis = (n: number, invert = false): AxisMap => ({ axis: n, min: -1, centre: 0, max: 1, invert });

/**
 * Browsers put known game controllers into a standard layout: left stick on axes 0 and 1, right stick on 2 and 3, up is −1.
 * Everything else is taken for a transmitter with the channel order AETR (aileron, elevator, throttle, rudder), up is +1.
 */
export const defaultProfile = (standard: boolean): PadProfile => standard
  ? { axes: { yaw: axis(0), throttle: axis(1, true), roll: axis(2), pitch: axis(3) }, deadband: 0.08, sprung: true, armAxis: -1 }
  : { axes: { roll: axis(0), pitch: axis(1, true), throttle: axis(2), yaw: axis(3) }, deadband: 0.02, sprung: false, armAxis: 4 };

/** −1 to 1, with each half of the travel stretched to its full range and nothing inside the deadband. */
export const readAxis = (raw: number | undefined, m: AxisMap, deadband: number): number => {
  if (raw === undefined || !Number.isFinite(raw)) return 0;
  const d = raw - m.centre;
  const half = d < 0 ? m.centre - m.min : m.max - m.centre;
  if (!(half > 0.05)) return 0;
  const x = clamp(d / half, -1, 1);
  const size = Math.abs(x);
  if (size <= deadband) return 0;
  const y = (Math.sign(x) * (size - deadband)) / (1 - deadband);
  return m.invert ? -y : y;
};

export type StickValues = Record<Channel, number>;

/** Stick positions as the simulation wants them: throttle 0 to 1, the rest −1 to 1, stick forward is a negative pitch. */
export const readPad = (raw: readonly number[], p: PadProfile, out: StickValues): StickValues => {
  const { axes, deadband } = p;
  // A transmitter has no centre for the throttle, so it has no deadband there either.
  out.throttle = (readAxis(raw[axes.throttle.axis], axes.throttle, p.sprung ? deadband : 0) + 1) / 2;
  out.yaw = readAxis(raw[axes.yaw.axis], axes.yaw, deadband);
  out.pitch = readAxis(raw[axes.pitch.axis], axes.pitch, deadband);
  out.roll = readAxis(raw[axes.roll.axis], axes.roll, deadband);
  return out;
};

/** Travel that an axis must show before it counts as moved. */
const MOVED = 0.5;

/** Watches the raw axes while the user moves the sticks to their ends. */
export class Calibration {
  readonly centre: readonly number[];
  private readonly min: number[];
  private readonly max: number[];

  /** Starts with the sticks at rest. */
  constructor(raw: readonly number[]) {
    this.centre = raw.map((x) => (Number.isFinite(x) ? x : 0));
    this.min = [...this.centre];
    this.max = [...this.centre];
  }

  feed(raw: readonly number[]): void {
    raw.forEach((x, i) => {
      if (!Number.isFinite(x) || i >= this.min.length) return;
      this.min[i] = Math.min(this.min[i]!, x);
      this.max[i] = Math.max(this.max[i]!, x);
    });
  }

  moved(i: number): boolean {
    return (this.max[i] ?? 0) - (this.min[i] ?? 0) > MOVED;
  }

  /** Channels whose axis has not been moved to both ends yet. */
  missing(p: PadProfile): Channel[] {
    return CHANNELS.filter((c) => !this.moved(p.axes[c].axis));
  }

  /** The profile with the measured travel. Axes that were not moved keep what they had. */
  apply(p: PadProfile): PadProfile {
    const measure = (c: Channel): AxisMap => {
      const m = p.axes[c];
      const i = m.axis;
      if (!this.moved(i)) return m;
      const [min, max] = [this.min[i]!, this.max[i]!];
      // A throttle without a spring may rest anywhere; so may a stick that was held while the calibration started.
      const middle = (min + max) / 2;
      const rest = this.centre[i]!;
      const trusted = !(c === 'throttle' && !p.sprung) && Math.abs(rest - middle) < (max - min) * 0.2;
      return { ...m, min, max, centre: trusted ? rest : middle };
    };
    return { ...p, axes: { throttle: measure('throttle'), yaw: measure('yaw'), pitch: measure('pitch'), roll: measure('roll') } };
  }
}

const isAxis = (x: unknown): x is AxisMap => {
  const m = x as Partial<AxisMap> | null;
  return !!m && Number.isInteger(m.axis) && m.axis! >= 0 && m.axis! < 64 && [m.min, m.centre, m.max].every(Number.isFinite) && typeof m.invert === 'boolean';
};

/** A profile from storage, or null when it is damaged. */
export const parseProfile = (x: unknown): PadProfile | null => {
  const p = x as Partial<PadProfile> | null;
  if (!p?.axes || !CHANNELS.every((c) => isAxis(p.axes![c]))) return null;
  if (typeof p.deadband !== 'number' || !(p.deadband >= 0 && p.deadband <= 0.3) || typeof p.sprung !== 'boolean' || !Number.isInteger(p.armAxis)) return null;
  return p as PadProfile;
};
