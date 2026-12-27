import { clamp } from '../engine/math/index.ts';
import type { Channel, StickValues } from './gamepad.ts';

/** Turns key presses, on-screen sticks and a gamepad into one pair of sticks. Knows nothing about the DOM. */

/** `spring`: the throttle returns to half stick, where the programs of the studio hold the height. `stay`: it stays where it is put. */
export type ThrottleMode = 'spring' | 'stay';

/**
 * What suits a program, read from its code: one that compares or offsets the throttle by half its travel hovers there.
 * One that hands the throttle to the motors would rush upwards at half stick.
 */
export const throttleModeFor = (code: string): ThrottleMode => (/\.throttle\b/.test(code) && !/\.throttle\s*(?:[-<>]=?\s*0?\.5\b|\*\s*2\b)/.test(code) ? 'stay' : 'spring');

/** Stick travel of a pressed key, without and with Shift. */
const GENTLE = 0.5;
const FULL = 1;
/** Speed at which a key moves the stick, per second. */
const PUSH = 5;
const RETURN = 8;
/** The same for a throttle that stays where it is. */
const CLIMB = 0.45;

const PAIRS: Readonly<Record<Channel, readonly [minus: string, plus: string]>> = {
  throttle: ['KeyS', 'KeyW'], yaw: ['KeyA', 'KeyD'], pitch: ['ArrowUp', 'ArrowDown'], roll: ['ArrowLeft', 'ArrowRight'],
};

export const STICK_KEYS: ReadonlySet<string> = new Set(Object.values(PAIRS).flat());

const toward = (x: number, goal: number, step: number): number => (x < goal ? Math.min(goal, x + step) : Math.max(goal, x - step));

export interface PadInput extends StickValues {
  /** The throttle stick has a spring. */
  readonly sprung: boolean;
}

export class Pilot {
  mode: ThrottleMode = 'spring';
  /** Positions after `update`. Throttle 0 to 1. */
  readonly out: StickValues = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
  /** Shift is down. */
  full = false;
  private readonly down = new Set<string>();
  private readonly held: Partial<Record<Channel, number>> = {};
  private lifted = false;

  press(code: string): void {
    if (STICK_KEYS.has(code)) this.down.add(code);
  }

  release(code: string): void {
    this.down.delete(code);
  }

  /** The window lost the keyboard: no key may hang. */
  releaseAll(): void {
    this.down.clear();
    this.full = false;
    for (const c of Object.keys(this.held) as Channel[]) delete this.held[c];
  }

  /** A finger moves an on-screen stick; null when it lets go. */
  hold(channel: Channel, value: number | null): void {
    if (value === null) delete this.held[channel];
    else {
      this.held[channel] = value;
      if (channel === 'throttle' && value > 0.05) this.lifted = true;
    }
  }

  /** Throttle to zero until somebody pushes it: nothing arms with an open throttle. */
  cut(): void {
    this.lifted = false;
    this.out.throttle = 0;
  }

  private key(c: Channel): number {
    const [minus, plus] = PAIRS[c];
    return (this.down.has(plus) ? 1 : 0) - (this.down.has(minus) ? 1 : 0);
  }

  update(dt: number, pad: PadInput | null): StickValues {
    const { out, held } = this;
    const reach = this.full ? FULL : GENTLE;
    for (const c of ['yaw', 'pitch', 'roll'] as const) {
      const key = this.key(c);
      if (held[c] !== undefined) out[c] = held[c];
      else if (key !== 0) out[c] = toward(out[c], key * reach, PUSH * dt);
      else if (pad && pad[c] !== 0) out[c] = pad[c];
      else out[c] = toward(out[c], 0, RETURN * dt);
    }
    this.throttle(dt, pad, reach);
    return out;
  }

  private throttle(dt: number, pad: PadInput | null, reach: number): void {
    const { out, held } = this;
    const key = this.key('throttle');
    if (held.throttle !== undefined) {
      out.throttle = held.throttle;
      return;
    }
    if (pad && !pad.sprung) {
      // A real transmitter says where its throttle is, always.
      out.throttle = pad.throttle;
      return;
    }
    const push = key !== 0 ? key * reach : pad ? pad.throttle * 2 - 1 : 0;
    if (push > 0.05) this.lifted = true;
    if (this.mode === 'stay') {
      out.throttle = clamp(out.throttle + push * CLIMB * (reach === FULL ? 2 : 1) * dt, 0, 1);
      return;
    }
    const goal = this.lifted ? (push + 1) / 2 : 0;
    out.throttle = key === 0 && pad && push !== 0 && this.lifted ? goal : toward(out.throttle, goal, (push === 0 ? RETURN : PUSH) * 0.5 * dt);
  }
}
