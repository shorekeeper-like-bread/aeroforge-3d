import { describe, expect, it } from 'vitest';
import { Quat, Vec3 } from '../../src/engine/math/index.ts';
import { RenderClock, sampleRing } from '../../src/engine/sim/renderClock.ts';
import { RecordRing, TEL, TEL_HZ, TEL_STRIDE } from '../../src/engine/sim/telemetry.ts';

const ring = (capacity = 4096): RecordRing => new RecordRing(TEL_STRIDE, capacity, RecordRing.allocate(TEL_STRIDE, capacity, false));

const push = (r: RecordRing, set: (put: (slot: number, ...v: number[]) => void) => void): void => {
  const o = r.offset(r.count);
  r.data.fill(0, o, o + TEL_STRIDE);
  for (const q of [TEL.quat, TEL.parcel + 3, TEL.pack + 3]) r.data[o + q + 3] = 1;
  set((slot, ...v) => v.forEach((x, i) => (r.data[o + slot + i] = x)));
  r.commit();
};

describe('render clock', () => {
  it('shows steady motion although records arrive in uneven bursts', () => {
    const r = ring();
    const clock = new RenderClock();
    const out = new Float32Array(TEL_STRIDE);
    let owed = 0;
    let sent = 0;
    let seed = 7;
    let last = NaN;
    const speeds: number[] = [];
    for (let frame = 0; frame < 600; frame++) {
      const dt = 1 / 60;
      owed += dt * TEL_HZ;
      // The simulation thread delivers up to 6 ms late.
      seed = (seed * 16807) % 2147483647;
      const n = Math.max(0, Math.floor(owed - (seed / 2147483647) * 3) - sent);
      for (let i = 0; i < n; i++) push(r, (put) => put(TEL.pos, sent++ / TEL_HZ));
      if (!clock.follow(r, dt)) continue;
      sampleRing(r, clock.at, out);
      if (frame > 120) speeds.push((out[TEL.pos]! - last) / dt);
      last = out[TEL.pos]!;
    }
    // One metre per second, whatever the bursts look like.
    expect(Math.min(...speeds)).toBeGreaterThan(0.85);
    expect(Math.max(...speeds)).toBeLessThan(1.15);
  });

  it('never runs ahead of the newest record nor behind the oldest', () => {
    const r = ring(64);
    const clock = new RenderClock();
    expect(clock.follow(r, 0.016)).toBe(false);
    for (let i = 0; i < 500; i++) push(r, () => {});
    clock.follow(r, 0.016);
    expect(clock.at).toBeGreaterThanOrEqual(r.first);
    for (let i = 0; i < 200; i++) clock.follow(r, 0.5);
    expect(clock.at).toBeLessThanOrEqual(r.count - 1);
  });

  it('stands still while the simulation is paused, and moves slowly in slow motion', () => {
    const r = ring();
    const clock = new RenderClock();
    for (let i = 0; i < 1000; i++) push(r, () => {});
    clock.sync(r);
    clock.setTimeScale(0);
    for (let i = 0; i < 120; i++) clock.follow(r, 1 / 60);
    const rest = clock.at;
    clock.follow(r, 1 / 60);
    expect(Math.abs(clock.at - rest)).toBeLessThan(0.01);
    clock.setTimeScale(0.05);
    let owed = 0;
    let sent = 0;
    for (let i = 0; i < 120; i++) {
      owed += (0.05 * TEL_HZ) / 60;
      while (sent < Math.floor(owed)) {
        push(r, () => {});
        sent++;
      }
      clock.follow(r, 1 / 60);
    }
    expect(clock.at - rest).toBeGreaterThan(44);
    expect(clock.at - rest).toBeLessThan(52);
  });

  it('jumps after a long pause of the page instead of racing after the simulation', () => {
    const r = ring();
    const clock = new RenderClock();
    for (let i = 0; i < 100; i++) push(r, () => {});
    clock.sync(r);
    for (let i = 0; i < 3000; i++) push(r, () => {});
    clock.follow(r, 1 / 60);
    expect(r.count - clock.at).toBeLessThan(10);
  });
});

describe('interpolation of records', () => {
  it('turns on the short way and keeps unit quaternions', () => {
    const r = ring();
    const a = new Quat().setAxisAngle(new Vec3(0, 1, 0), 3.0);
    const b = new Quat().setAxisAngle(new Vec3(0, 1, 0), 3.3);
    push(r, (put) => {
      put(TEL.quat, a.x, a.y, a.z, a.w);
      put(TEL.att + 2, 3.1);
      put(TEL.boots, 1);
    });
    push(r, (put) => {
      // The same rotation with the other sign.
      put(TEL.quat, -b.x, -b.y, -b.z, -b.w);
      put(TEL.att + 2, -3.1);
      put(TEL.boots, 2);
    });
    const out = new Float32Array(TEL_STRIDE);
    sampleRing(r, 0.5, out);
    const q = [0, 1, 2, 3].map((i) => out[TEL.quat + i]!);
    expect(Math.hypot(...q)).toBeCloseTo(1, 6);
    const angle = 2 * Math.atan2(q[1]!, q[3]!);
    expect(angle < 0 ? angle + 2 * Math.PI : angle).toBeCloseTo(3.15, 3);
    expect(Math.abs(out[TEL.att + 2]!)).toBeCloseTo(Math.PI, 2);
    expect(out[TEL.boots]).toBe(1);
  });

  it('does not fly the drone through the city when it respawns', () => {
    const r = ring();
    push(r, (put) => put(TEL.pos, 200, 5, 80));
    push(r, (put) => put(TEL.pos, 0, 0.1, 0));
    const out = new Float32Array(TEL_STRIDE);
    sampleRing(r, 0.3, out);
    expect(out[TEL.pos]).toBe(200);
    sampleRing(r, 0.7, out);
    expect(out[TEL.pos]).toBe(0);
  });

  it('reads the newest record at the very end, also after the ring has wrapped', () => {
    const r = ring(32);
    for (let i = 0; i < 100; i++) push(r, (put) => put(TEL.agl, i));
    const out = new Float32Array(TEL_STRIDE);
    sampleRing(r, r.count - 1, out);
    expect(out[TEL.agl]).toBe(99);
    sampleRing(r, -50, out);
    expect(out[TEL.agl]).toBe(r.first);
  });
});
