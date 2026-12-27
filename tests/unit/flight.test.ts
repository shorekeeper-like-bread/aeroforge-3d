import { describe, expect, it } from 'vitest';
import { IN, OUT } from '../../src/engine/firmware/fcFrame.ts';
import type { FirmwareModule } from '../../src/engine/firmware/runtime.ts';
import { DEG } from '../../src/engine/math/index.ts';
import type { SimSession } from '../../src/engine/sim/simSession.ts';
import type { DroneBuild } from '../../src/engine/workbench/build.ts';
import { padKey, placePart, updateConfig, wireId } from '../../src/engine/workbench/build.ts';
import { PRESETS, getPreset } from '../../src/engine/workbench/presets.ts';
import { Flight, mission } from '../support/flight.ts';

const build = (id: string): DroneBuild => getPreset(id).build;
/** The cinewhoop has no GPS: it holds its position with optical flow, close to the ground. */
const ceiling = (id: string): number => (id === 'cinewhoop-3' ? 2.5 : 20);
const rms = (a: readonly number[]): number => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
const spread = (a: readonly number[]): number => {
  const m = a.reduce((s, x) => s + x, 0) / a.length;
  return rms(a.map((x) => x - m));
};
const tilt = (s: SimSession): number => {
  const { x, z } = s.drone.quat;
  return Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (x * x + z * z)))) / DEG;
};
const horizontal = (s: SimSession, from: { x: number; z: number }): number => Math.hypot(s.drone.pos.x - from.x, s.drone.pos.z - from.z);
const kinds = (f: Flight): string[] => f.events.map((e) => e.kind);
const resets = (f: Flight): string[] => f.events.flatMap((e) => (e.kind === 'reset' ? [e.reason] : []));

/** Autonomy firmware that takes off once and then follows `command`. */
const pilot = (altM: number, command: (nav: Autopilot, t: number) => void = () => {}, init?: FirmwareModule['init']): (() => FirmwareModule) =>
  mission((_, sensors, rc, nav) => {
    if (!rc.armed) return;
    if (!nav.airborne && sensors.timeS < 4) nav.takeoff(altM);
    command(nav, sensors.timeS);
  }, init);

/** Runs `act` a single time once `t` seconds have passed. */
const once = (t: number, act: (nav: Autopilot) => void): ((nav: Autopilot, now: number) => void) => {
  let done = false;
  return (nav, now) => {
    if (done || now < t) return;
    done = true;
    act(nav);
  };
};

describe('closed-loop hover with the stock stabilizer', () => {
  it.each(PRESETS.map((p) => p.id))('%s: 10 000 ticks of turbulence and gusts, no NaN, tight convergence', (id) => {
    const h = ceiling(id);
    const f = new Flight({ build: build(id), firmware: pilot(h), wind: { speed: 6, fromDeg: 240, turbulence: 0.6 }, seed: 11 });
    f.arm().run(8);
    const { session: s } = f;
    const start = s.drone.pos.clone();
    let worst = 0;
    let ticks = 0;
    const check = (x: SimSession): void => {
      const d = x.drone;
      ticks++;
      if (!(d.pos.isFinite() && d.vel.isFinite() && d.omega.isFinite() && d.quat.isFinite() && Number.isFinite(d.busV + d.busA))) throw new Error(`state is not finite at tick ${ticks}`);
      if (Math.abs(d.quat.norm() - 1) > 1e-9) throw new Error('quaternion drifted off the unit sphere');
      for (let i = 0; i < d.model.sites.length; i++) if (!Number.isFinite(d.rotorSpeed[i]! + d.thrust[i]! + d.escTemp[i]! + x.pins[i]!)) throw new Error('propulsion state is not finite');
      worst = Math.max(worst, horizontal(x, start));
    };
    f.run(2, check);
    s.wind.gust(12);
    f.run(7, check);
    s.wind.gust(12, 0.9, 20);
    f.run(7, check);
    const y: number[] = [];
    const v: number[] = [];
    const e: number[] = [];
    f.run(4, (x) => {
      check(x);
      y.push(x.drone.pos.y);
      v.push(Math.hypot(x.drone.vel.x, x.drone.vel.z));
      e.push(horizontal(x, start));
    });
    expect(ticks).toBe(10_000);
    expect(s.drone.nanTrips).toBe(0);
    expect(kinds(f)).not.toContain('damage');
    expect(f.link.errors).toEqual([]);
    expect(worst).toBeLessThan(4);
    expect(spread(y)).toBeLessThan(0.15);
    expect(Math.abs(y.reduce((a, b) => a + b, 0) / y.length - h)).toBeLessThan(1);
    expect(rms(v)).toBeLessThan(0.7);
    expect(rms(e)).toBeLessThan(2);
  });

  it.each(PRESETS.map((p) => p.id))('%s flies 72 m, stops without overshoot and lands softly', (id) => {
    const h = ceiling(id);
    const f = new Flight({ build: build(id), firmware: pilot(h, (nav, t) => (t > 8 && t < 28 ? once(8, (n) => n.goTo(60, 40))(nav, t) : t > 28 && nav.land())) });
    f.arm().run(7);
    let far = 0;
    let steep = 0;
    f.run(20, (x) => {
      far = Math.max(far, (-x.drone.pos.z * 60 + x.drone.pos.x * 40) / Math.hypot(60, 40));
      steep = Math.max(steep, tilt(x));
    });
    const { drone } = f.session;
    expect(Math.hypot(-drone.pos.z - 60, drone.pos.x - 40)).toBeLessThan(1.5);
    expect(far - Math.hypot(60, 40)).toBeLessThan(1);
    expect(steep).toBeLessThan(40);
    let touch = NaN;
    f.run(25, (x) => {
      if (Number.isNaN(touch) && x.drone.contacts > 0) touch = x.drone.vel.y;
    });
    expect(touch).toBeGreaterThan(-1.2);
    expect(kinds(f)).not.toContain('damage');
    // Landed: idling on the ground, not fighting it.
    expect(drone.vel.length()).toBeLessThan(0.05);
    expect(tilt(f.session)).toBeLessThan(5);
    expect(Math.max(...f.session.pins)).toBeLessThan(0.06);
  });

  it('is deterministic: the same seed gives the same flight, bit for bit', () => {
    const fly = (seed: number): number[] => {
      const f = new Flight({ build: build('lidar-delivery-7'), firmware: pilot(10), wind: { speed: 7, fromDeg: 30, turbulence: 0.8 }, seed });
      f.arm().run(9);
      const { pos, quat, omega, busV } = f.session.drone;
      return [pos.x, pos.y, pos.z, quat.x, quat.y, quat.z, quat.w, omega.x, omega.y, omega.z, busV];
    };
    expect(fly(5)).toEqual(fly(5));
    expect(fly(5)).not.toEqual(fly(6));
  });
});

describe('hardware mistakes show up in flight', () => {
  const crashes = (b: DroneBuild, init?: FirmwareModule['init']): { broken: boolean; steep: number; y: number } => {
    const f = new Flight({ build: b, firmware: pilot(5, () => {}, init) });
    f.arm();
    let steep = 0;
    f.run(6, (x) => (steep = Math.max(steep, tilt(x))));
    expect(f.session.drone.nanTrips).toBe(0);
    return { broken: kinds(f).includes('damage'), steep, y: f.session.drone.pos.y };
  };

  it.each([90, 180, 270] as const)('a board turned by %i° only flies when the firmware knows', (yawDeg) => {
    const b = updateConfig(build('freestyle-5'), 'fc', { yawDeg });
    expect(crashes(b).steep).toBeGreaterThan(50);
    const good = crashes(b, (hw) => {
      hw.config.boardYawDeg = yawDeg;
    });
    expect(good.steep).toBeLessThan(6);
    expect(Math.abs(good.y - 5)).toBeLessThan(0.4);
  });

  it('swapped motor signal wires tumble the drone, and the pilot may take off with them', () => {
    const b = build('freestyle-5');
    // Exchange the signals of motors 1 and 2 at the FC end.
    const wires = b.wires.map((w) => {
      const swap = (r: typeof w.a): typeof w.a => (r.part === 'fc' && (r.pad === 'M1' || r.pad === 'M2') ? { part: 'fc', pad: r.pad === 'M1' ? 'M2' : 'M1' } : r);
      const a = swap(w.a);
      const c = swap(w.b);
      return padKey(a) === padKey(w.a) && padKey(c) === padKey(w.b) ? w : { ...w, id: wireId(a, c), a, b: c };
    });
    const r = crashes({ ...b, wires });
    expect(r.steep).toBeGreaterThan(60);
  });

  it('a propeller of the wrong hand flips the drone on take-off', () => {
    const r = crashes(updateConfig(build('freestyle-5'), 'prop:1', { hand: 'CCW' }));
    expect(r.steep).toBeGreaterThan(60);
  });

  it('a battery slid 4 cm back is trimmed out by the integrators', () => {
    const base = build('freestyle-5');
    const mean = (b: DroneBuild): number[] => {
      const f = new Flight({ build: b, firmware: pilot(5) });
      f.arm().run(6);
      const sum = [0, 0, 0, 0];
      f.run(4, (x) => sum.forEach((_, i) => (sum[i]! += x.pins[i]! / 2000)));
      expect(Math.abs(f.session.drone.pos.y - 5)).toBeLessThan(0.4);
      expect(tilt(f.session)).toBeLessThan(4);
      return sum;
    };
    const slide = base.parts.find((p) => p.socketId === 'battery')!.config.slideM ?? 0;
    const shifted = mean(updateConfig(base, 'battery', { slideM: slide + 0.04 }));
    const normal = mean(base);
    // Rear motors are 1 and 3, front motors 2 and 4.
    const rear = (p: number[]): number => p[0]! + p[2]! - p[1]! - p[3]!;
    expect(rear(shifted) - rear(normal)).toBeGreaterThan(0.05);
  });
});

describe('faults in the air', () => {
  it('dropping the parcel kicks the drone up by Δm and the stabilizer catches it', () => {
    const f = new Flight({ build: build('lidar-delivery-7'), firmware: pilot(12) });
    f.arm().run(9);
    const { drone } = f.session;
    const before = drone.model.mass;
    let lift = 0;
    for (let i = 0; i < 6; i++) lift += drone.thrust[i]!;
    const y0 = drone.pos.y;
    expect(drone.releasePayload()).toBe(true);
    const after = drone.model.mass;
    expect(before - after).toBeCloseTo(0.4, 3);
    f.run(0.002);
    expect(drone.accel.y).toBeCloseTo((lift / after) - 9.80665, 0);
    expect(drone.accel.y).toBeGreaterThan(1.5);
    let hi = 0;
    f.run(5, (x) => (hi = Math.max(hi, x.drone.pos.y - y0)));
    expect(hi).toBeGreaterThan(0.05);
    expect(hi).toBeLessThan(0.8);
    expect(Math.abs(drone.pos.y - y0)).toBeLessThan(0.3);
    expect(kinds(f)).toContain('released');
  });

  it.each(['freestyle-5', 'lidar-delivery-7', 'hex-8'])('%s survives an exception in mid-air', (id) => {
    let boom = false;
    const f = new Flight({
      build: build(id),
      firmware: () => ({
        missionLoop: (_, sensors, rc, nav) => {
          if (boom) {
            boom = false;
            throw new Error('user bug');
          }
          if (rc.armed && !nav.airborne && sensors.timeS < 4) nav.takeoff(40);
        },
      }),
    });
    f.arm().run(14);
    const y0 = f.session.drone.pos.y;
    boom = true;
    f.run(0.1);
    expect(f.session.phase).toBe('booting');
    expect(Math.max(...f.session.pins)).toBe(0);
    let lowest = Infinity;
    f.run(8, (x) => (lowest = Math.min(lowest, x.drone.pos.y)));
    expect(resets(f)).toEqual(['EXCEPTION']);
    expect(f.session.bootCount).toBe(2);
    expect(f.session.armed).toBe(true);
    // 0.75 s of free fall plus the time to stop.
    expect(y0 - lowest).toBeGreaterThan(3);
    expect(y0 - lowest).toBeLessThan(12);
    expect(f.session.drone.vel.length()).toBeLessThan(1);
    expect(kinds(f)).not.toContain('damage');
  });

  it('GPS jamming lets the wind carry the drone, and it returns when the fix comes back', () => {
    const f = new Flight({ build: build('freestyle-5'), firmware: pilot(20), wind: { speed: 3, fromDeg: 90, turbulence: 0.3 } });
    f.arm().run(10);
    const home = f.session.drone.pos.clone();
    f.session.sensors.faults.gpsJam = true;
    f.run(12);
    const drift = horizontal(f.session, home);
    expect(drift).toBeGreaterThan(10);
    expect(tilt(f.session)).toBeLessThan(10);
    f.session.sensors.faults.gpsJam = false;
    f.run(18);
    expect(horizontal(f.session, home)).toBeLessThan(2.5);
  });

  it('a spoofed GPS drags the drone away while the firmware believes it is standing still', () => {
    const f = new Flight({ build: build('freestyle-5'), firmware: pilot(20) });
    f.arm().run(10);
    const p = f.session.drone.pos.clone();
    f.session.sensors.faults.gpsSpoof = true;
    f.run(20);
    expect(horizontal(f.session, p)).toBeGreaterThan(12);
    const believed = Math.hypot(f.link.frame[OUT.estimate + 1]! - p.x, -f.link.frame[OUT.estimate]! - p.z);
    expect(believed).toBeLessThan(6);
  });

  it('without a quad motor nothing can be saved, but the simulation stays sane', () => {
    const f = new Flight({ build: build('freestyle-5'), firmware: pilot(20) });
    f.arm().run(8);
    f.session.drone.killMotor(0);
    let steep = 0;
    f.run(10, (x) => (steep = Math.max(steep, tilt(x))));
    expect(steep).toBeGreaterThan(60);
    expect(f.session.drone.nanTrips).toBe(0);
    expect(f.session.drone.pos.y).toBeLessThan(1);
    expect(f.session.drone.pos.y).toBeGreaterThan(-0.05);
  });

  it('losing the radio link keeps the autopilot flying and reports it to the firmware', () => {
    let heard = true;
    const f = new Flight({
      build: build('freestyle-5'),
      firmware: mission((_, sensors, rc, nav) => {
        if (rc.armed && !nav.airborne && sensors.timeS < 4) nav.takeoff(10);
        heard = rc.linkOk;
      }),
    });
    f.arm().run(6);
    f.session.radio.jammed = true;
    f.run(3);
    expect(heard).toBe(false);
    expect(f.session.armed).toBe(true);
    expect(Math.abs(f.session.drone.pos.y - 10)).toBeLessThan(0.7);
  });

  it('an empty battery makes the ESCs cut power: the drone comes down with a live flight controller', () => {
    const f = new Flight({ build: build('freestyle-5'), firmware: pilot(10) });
    f.arm().run(6);
    const { drone } = f.session;
    drone.usedAh = (drone.model.battery!.capacityMah / 1000) * 1.02;
    f.run(5);
    expect(drone.cutoff).toBeCloseTo(0.3, 6);
    expect(drone.pos.y).toBeLessThan(0.5);
    expect(f.session.phase).toBe('running');
    expect(resets(f)).toEqual([]);
  });

  it('a collapsing 3S pack browns out the flight controller, which stays off instead of boot-looping', () => {
    const f = new Flight({ build: placePart(build('freestyle-5'), 'bat-3s-1500', 'battery'), firmware: pilot(10) });
    f.arm().run(6);
    const { drone } = f.session;
    expect(Math.abs(drone.pos.y - 10)).toBeLessThan(1.5);
    drone.usedAh = (drone.model.battery!.capacityMah / 1000) * 1.05;
    f.run(6);
    expect(resets(f)).toEqual(['BROWNOUT']);
    expect(f.session.phase).toBe('off');
    expect(f.session.armed).toBe(false);
    expect(f.link.frame[IN.rcArmed]).toBe(0);
    expect(Math.max(...f.session.pins)).toBe(0);
    expect(drone.pos.y).toBeLessThan(1);
  });
});
