import { describe, expect, it } from 'vitest';
import { daylight, skyRadiance, sunDirection } from '../../src/engine/city/sky.ts';
import { Playback } from '../../src/engine/sim/playback.ts';
import { RecordRing, TEL_STRIDE } from '../../src/engine/sim/telemetry.ts';

describe('sky', () => {
  it('has a blue zenith at noon and a red horizon under the setting sun', () => {
    const noon = skyRadiance([0, 1, 0], sunDirection(12), 1);
    expect(noon[2]).toBeGreaterThan(noon[0] * 1.8);
    const s = sunDirection(18);
    const n = Math.hypot(s[0], s[2]);
    const low = skyRadiance([(s[0] / n) * 0.998, 0.06, (s[2] / n) * 0.998], s, 2);
    expect(low[0]).toBeGreaterThan(low[2]);
  });

  it('stays finite and never negative at any hour, haze and cloud', () => {
    for (let h = 0; h < 24; h += 0.25) {
      for (const haze of [0.5, 2, 8]) {
        for (const cloud of [0, 0.5, 1]) {
          const d = daylight(h, haze, cloud);
          const all = [...d.light, ...d.color, ...d.ambient.flat(), d.lamps, ...d.rooms, d.level, d.exposure];
          expect(all.every(Number.isFinite)).toBe(true);
          expect(Math.min(...d.color, d.lamps, ...d.rooms, d.level, d.exposure)).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('lights lamps and rooms at night only and opens the aperture', () => {
    const [day, night] = [daylight(12, 2, 0), daylight(0, 2, 0)];
    expect(day.lamps).toBe(0);
    expect(night.lamps).toBeGreaterThan(0.9);
    expect(night.rooms[1]).toBeGreaterThan(day.rooms[1]);
    expect(night.exposure).toBeGreaterThan(day.exposure * 4);
    // Full moon.
    expect(night.level).toBeLessThan(0.2);
    expect(day.level).toBeGreaterThan(0.9);
  });
});

const ringWith = (records: number, room = 1000): RecordRing => {
  const ring = new RecordRing(TEL_STRIDE, room, RecordRing.allocate(TEL_STRIDE, room, false));
  for (let i = 0; i < records; i++) ring.commit();
  return ring;
};

describe('playback', () => {
  it('pauses the simulation, moves inside the record only and runs back to the present', () => {
    const states: string[] = [];
    const ring = ringWith(2500);
    const p = new Playback(() => states.push(p.state));
    p.follow(ring);
    expect(p.simSpeed).toBe(1);
    p.pause();
    expect(p.simSpeed).toBe(0);
    p.seek(-50);
    expect(p.at).toBe(ring.first);
    p.seek(1e9);
    expect(p.at).toBe(2499);
    p.seek(NaN);
    expect(p.at).toBe(2499);
    p.seek(2400.4);
    p.step(1);
    expect(p.at).toBe(2401);
    p.step(-2);
    expect(p.at).toBe(2399);
    p.play();
    expect(p.state).toBe('replay');
    expect(p.simSpeed).toBe(0);
    p.advance(0.1);
    expect(p.at).toBeCloseTo(2449, 6);
    p.advance(0.2);
    expect(p.state).toBe('live');
    expect(states).toEqual(['paused', 'replay', 'live']);
  });

  it('replays at a twentieth of the speed', () => {
    const p = new Playback(() => undefined);
    p.follow(ringWith(900));
    p.setSpeed(0.05);
    p.setSpeed(0);
    p.setSpeed(NaN);
    p.seek(100);
    p.play();
    for (let i = 0; i < 60; i++) p.advance(1 / 60);
    expect(p.at).toBeCloseTo(125, 5);
  });

  it('goes straight on when there is nothing left to replay, and shows nothing without a record', () => {
    const p = new Playback(() => undefined);
    expect(p.advance(0.1)).toBe(false);
    p.follow(ringWith(500));
    p.pause();
    p.play();
    expect(p.state).toBe('live');
  });
});
