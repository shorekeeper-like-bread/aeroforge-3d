import { clamp } from '../math/index.ts';
import { RenderClock } from './renderClock.ts';
import type { RecordRing } from './telemetry.ts';
import { TEL_HZ } from './telemetry.ts';

export type PlaybackState = 'live' | 'paused' | 'replay';

/** Slowest and fastest speed of time. */
export const SPEEDS = [0.05, 0.1, 0.25, 0.5, 1] as const;

/**
 * Which moment of the flight is on display. Live, it follows the simulation. Paused, the simulation stands still and the
 * moment can be moved anywhere inside the record. A replay runs from there to the newest record and goes live again.
 */
export class Playback {
  state: PlaybackState = 'live';
  /** Speed of time, live and in a replay. */
  speed = 1;
  private readonly clock = new RenderClock();
  private ring: RecordRing | null = null;
  private readonly changed: () => void;

  /** `changed` is called when the state or the speed is another one. */
  constructor(changed: () => void) {
    this.changed = changed;
  }

  /** The moment on display: a fractional record number. */
  get at(): number {
    return this.clock.at;
  }

  /** What the simulation has to run at. */
  get simSpeed(): number {
    return this.state === 'live' ? this.speed : 0;
  }

  follow(ring: RecordRing | null): void {
    this.ring = ring;
    if (ring) this.clock.sync(ring);
    this.enter('live');
  }

  private enter(state: PlaybackState): void {
    if (state === this.state) return;
    this.state = state;
    this.changed();
  }

  setSpeed(speed: number): void {
    if (!(speed > 0) || speed === this.speed) return;
    this.speed = speed;
    this.clock.setTimeScale(speed);
    this.changed();
  }

  pause(): void {
    this.enter('paused');
  }

  /** On from the moment on display. At the end of the record there is nothing to replay: the flight goes on. */
  play(): void {
    if (this.state !== 'paused') return;
    this.enter(this.ring && this.at < this.ring.count - 2 ? 'replay' : 'live');
  }

  toggle(): void {
    if (this.state === 'paused') this.play();
    else this.pause();
  }

  /** Shows a moment of the past, paused. */
  seek(record: number): void {
    const { ring } = this;
    if (!ring || ring.count === 0 || !Number.isFinite(record)) return;
    this.enter('paused');
    this.clock.at = clamp(record, ring.first, ring.count - 1);
  }

  /** Moves by whole records; the first step lands on a record. */
  step(records: number): void {
    this.seek(Math.round(this.at) + records);
  }

  goLive(): void {
    if (this.ring) this.clock.sync(this.ring);
    this.enter('live');
  }

  /** Lets `dt` seconds of wall-clock time pass. Returns false while there is nothing to show. */
  advance(dt: number): boolean {
    const { ring, clock } = this;
    if (!ring || ring.count < 2) return false;
    if (this.state === 'live') return clock.follow(ring, dt);
    if (this.state === 'replay') {
      clock.at += dt * TEL_HZ * this.speed;
      if (clock.at >= ring.count - 1) {
        clock.at = ring.count - 1;
        this.enter('live');
      }
    }
    clock.at = clamp(clock.at, ring.first, ring.count - 1);
    return true;
  }
}
