import { describe, expect, it } from 'vitest';
import { getSpec } from '../../src/engine/catalog/registry.ts';
import { FRAME_SIZE, IN } from '../../src/engine/firmware/fcFrame.ts';
import { DEG, GRAVITY, wrapPi } from '../../src/engine/math/index.ts';
import { PrimitiveBuilder } from '../../src/engine/physics/bvh.ts';
import type { DronePhysics } from '../../src/engine/physics/dronePhysics.ts';
import { RadioLink, neutralSticks } from '../../src/engine/physics/radio.ts';
import { SensorSim } from '../../src/engine/physics/sensorSim.ts';
import type { WindSettings } from '../../src/engine/physics/urbanWind.ts';
import { UrbanWind } from '../../src/engine/physics/urbanWind.ts';
import { CollisionWorld } from '../../src/engine/physics/world.ts';
import type { DroneBuild } from '../../src/engine/workbench/build.ts';
import { autoWire } from '../../src/engine/workbench/autoWire.ts';
import { placePart, removePart, updateConfig } from '../../src/engine/workbench/build.ts';
import { getPreset } from '../../src/engine/workbench/presets.ts';
import { DT, spawn } from '../support/rig.ts';

const HOME = { x: 0, y: 0, z: 0 };
const delivery = (): DroneBuild => getPreset('lidar-delivery-7').build;
const mean = (a: readonly number[]): number => a.reduce((s, x) => s + x, 0) / a.length;
const sd = (a: readonly number[]): number => {
  const m = mean(a);
  return Math.sqrt(mean(a.map((x) => (x - m) ** 2)));
};

/** Two rows of blocks along a north-south street of the given width. */
const street = (width: number, height = 60): CollisionWorld => {
  const b = new PrimitiveBuilder();
  for (const side of [-1, 1]) b.box(side * (width / 2 + 15), height / 2, 0, 15, height / 2, 400);
  return new CollisionWorld(b.build());
};

interface Rig {
  d: DronePhysics;
  s: SensorSim;
  f: Float64Array;
  /** Keeps the pose fixed and samples every sensor for the given time. */
  hold(seconds: number, each?: (t: number) => void): void;
  time: number;
}

const rig = (build: DroneBuild, world = new CollisionWorld(), seed = 3): Rig => {
  const d = spawn(build, world);
  const s = new SensorSim(world, seed, HOME);
  const f = new Float64Array(FRAME_SIZE);
  const r: Rig = {
    d, s, f, time: 0,
    hold(seconds, each) {
      const n = Math.round(seconds / DT);
      for (let i = 0; i < n; i++) {
        s.update(d, r.time, DT, f);
        s.imu(d, 1, f);
        each?.(r.time);
        r.time += DT;
      }
    },
  };
  return r;
};

describe('inertial sensor', () => {
  it('reads −g on the z axis at rest, with bias and noise of the right size', () => {
    const r = rig(getPreset('freestyle-5').build);
    const az: number[] = [];
    const gx: number[] = [];
    r.hold(4, () => {
      az.push(r.f[IN.accel + 2]!);
      gx.push(r.f[IN.gyro]!);
    });
    expect(Math.abs(mean(az) + GRAVITY)).toBeLessThan(0.2);
    expect(sd(gx)).toBeCloseTo(r.d.model.fc!.gyroNoise, 3);
    expect(Math.abs(mean(gx))).toBeLessThan(0.03);
  });

  it.each([0, 90, 180, 270] as const)('a board turned by %i° reports rotated axes', (yawDeg) => {
    const r = rig(updateConfig(getPreset('freestyle-5').build, 'fc', { yawDeg }));
    // Roll rate 2, pitch rate −1, yaw rate 0.5 in FRD.
    r.d.omega.set(-1, -0.5, -2);
    r.d.accel.set(3, 0, -5); // forward 5, right 3
    const sum = [0, 0, 0, 0, 0];
    const n = 2000;
    for (let i = 0; i < n; i++) {
      r.s.imu(r.d, 1, r.f);
      [IN.gyro, IN.gyro + 1, IN.gyro + 2, IN.accel, IN.accel + 1].forEach((k, j) => (sum[j]! += r.f[k]! / n));
    }
    const [c, s] = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] }[yawDeg] as [number, number];
    expect(sum[0]).toBeCloseTo(2 * c - s, 1);
    expect(sum[1]).toBeCloseTo(-2 * s - c, 1);
    expect(sum[2]).toBeCloseTo(0.5, 1);
    expect(Math.abs(sum[3]! - (5 * c + 3 * s))).toBeLessThan(0.3);
    expect(Math.abs(sum[4]! - (-5 * s + 3 * c))).toBeLessThan(0.3);
  });

  it('feels centripetal acceleration away from the centre of mass and clips at full scale', () => {
    const r = rig(delivery());
    const arm = r.d.model.imu;
    r.d.omega.set(30, 0, 0); // pitching about x: a = −ω² r towards the axis
    let up = 0;
    for (let i = 0; i < 3000; i++) {
      r.s.imu(r.d, 1, r.f);
      up -= r.f[IN.accel + 2]! / 3000;
    }
    expect(Math.abs(up - (GRAVITY - 900 * arm.y))).toBeLessThan(0.4);
    r.d.omega.set(0, 0, -60);
    r.s.imu(r.d, 1, r.f);
    expect(r.f[IN.gyro]).toBeCloseTo(2000 * DEG, 9);
  });

  it('vibration raises the noise floor', () => {
    const noise = (v: number): number => {
      const r = rig(getPreset('freestyle-5').build);
      r.d.vibration = v;
      const a: number[] = [];
      for (let i = 0; i < 2000; i++) {
        r.s.imu(r.d, 1, r.f);
        a.push(r.f[IN.gyro]!);
      }
      return sd(a);
    };
    expect(noise(0.5)).toBeGreaterThan(4 * noise(0));
  });
});

describe('barometer, GPS and compass', () => {
  it('baro follows height, updates at 50 Hz and reads high in a head wind', () => {
    const r = rig(getPreset('freestyle-5').build);
    let fresh = 0;
    r.d.pos.y = 40;
    const still: number[] = [];
    r.hold(4, () => {
      if (r.f[IN.baroFresh]) fresh++;
      still.push(r.f[IN.baroAlt]!);
    });
    expect(fresh / 4).toBeCloseTo(50, 0);
    expect(Math.abs(mean(still) - 40)).toBeLessThan(1);
    r.d.air.set(0, 0, -20);
    const windy: number[] = [];
    r.hold(4, () => windy.push(r.f[IN.baroAlt]!));
    expect(mean(windy) - mean(still)).toBeGreaterThan(1.2);
    expect(mean(windy) - mean(still)).toBeLessThan(2.6);
  });

  it('GPS samples arrive at 10 Hz and describe the past', () => {
    const r = rig(getPreset('freestyle-5').build);
    r.d.pos.y = 50;
    r.d.vel.set(0, 0, -20);
    const lag: number[] = [];
    let fresh = 0;
    r.hold(20, () => {
      r.d.pos.z -= 20 * DT;
      if (!r.f[IN.gpsFresh]) return;
      fresh++;
      lag.push(-r.d.pos.z - r.f[IN.gpsPos]!);
    });
    expect(fresh / 20).toBeCloseTo(10, 0);
    // 120 ms at 20 m/s, plus the slow error of the receiver.
    expect(Math.abs(mean(lag) - 2.4)).toBeLessThan(0.7);
    expect(r.f[IN.gpsVel]).toBeCloseTo(20, 0);
  });

  it('a street canyon hides satellites, raises HDOP and bends the solution', () => {
    const run = (world: CollisionWorld): { err: number; hdop: number; sats: number } => {
      const r = rig(getPreset('freestyle-5').build, world);
      r.d.pos.set(0, 3, 0);
      const e: number[] = [];
      r.hold(60, () => {
        if (r.f[IN.gpsFresh]) e.push(Math.hypot(r.f[IN.gpsPos]!, r.f[IN.gpsPos + 1]!));
      });
      return { err: Math.sqrt(mean(e.map((x) => x * x))), hdop: r.f[IN.gpsHdop]!, sats: r.f[IN.gpsSats]! };
    };
    const open = run(new CollisionWorld());
    const canyon = run(street(18));
    expect(open.sats).toBeGreaterThanOrEqual(18);
    expect(open.err).toBeLessThan(1);
    expect(canyon.sats).toBeLessThan(12);
    expect(canyon.hdop).toBeGreaterThan(open.hdop * 1.8);
    expect(canyon.err).toBeGreaterThan(open.err * 4);
  });

  it('jamming drops the fix, recovery takes about two seconds, spoofing walks the position away', () => {
    const r = rig(getPreset('freestyle-5').build);
    r.d.pos.y = 30;
    r.hold(2);
    expect(r.f[IN.gpsFix]).toBe(1);
    r.s.faults.gpsJam = true;
    r.hold(0.4);
    expect(r.f[IN.gpsFix]).toBe(0);
    const frozen = r.f[IN.gpsPos + 1];
    r.hold(1);
    expect(r.f[IN.gpsPos + 1]).toBe(frozen);
    r.s.faults.gpsJam = false;
    let back = 0;
    r.hold(4, (t) => {
      if (!back && r.f[IN.gpsFix]) back = t;
    });
    expect(back - 3.4).toBeGreaterThan(1.5);
    expect(back - 3.4).toBeLessThan(2.6);
    r.s.faults.gpsSpoof = true;
    r.hold(20);
    expect(Math.hypot(r.f[IN.gpsPos]!, r.f[IN.gpsPos + 1]!)).toBeGreaterThan(25);
    expect(r.f[IN.gpsFix]).toBe(1);
  });

  it('compass reads the heading and bends with the battery current', () => {
    const r = rig(getPreset('freestyle-5').build);
    r.d.quat.setEulerFrd(0, 0, 1.1);
    const error = (amps: number): number => {
      r.d.busA = amps;
      const e: number[] = [];
      r.hold(3, () => e.push(wrapPi(r.f[IN.compassHeading]! - 1.1)));
      return mean(e);
    };
    expect(Math.abs(error(0))).toBeLessThan(0.01);
    const at40 = error(40);
    const at80 = error(80);
    expect(Math.abs(at40)).toBeGreaterThan(0.03);
    expect(at80 / at40).toBeGreaterThan(1.6);
    expect(at80 / at40).toBeLessThan(2.4);
  });
});

describe('optical flow and rangers', () => {
  it('flow measures ground speed in body axes and goes blind when high or dark', () => {
    const r = rig(delivery());
    r.d.pos.y = 2;
    r.d.quat.setEulerFrd(0, 0, 90 * DEG); // facing east
    r.d.vel.set(3, 0, -1); // 3 east, 1 north
    const vx: number[] = [];
    const vy: number[] = [];
    r.hold(2, () => {
      vx.push(r.f[IN.flowVx]!);
      vy.push(r.f[IN.flowVy]!);
    });
    expect(mean(vx)).toBeCloseTo(3, 1);
    expect(mean(vy)).toBeCloseTo(-1, 1);
    expect(r.f[IN.flowQuality]).toBeGreaterThan(0.6);
    expect(Math.abs(r.f[IN.flowRange]! - 2)).toBeLessThan(0.2);
    r.s.light = 0.02;
    r.hold(0.1);
    expect(r.f[IN.flowQuality]).toBeLessThan(0.1);
    r.s.light = 1;
    r.d.pos.y = 25;
    r.hold(0.1);
    expect(r.f[IN.flowQuality]).toBe(0);
    expect(r.f[IN.flowRangeOk]).toBe(0);
  });

  it('LiDAR ranges match the walls and azimuth 90° is the right-hand side', () => {
    const b = new PrimitiveBuilder();
    b.box(13, 20, 0, 1, 20, 50); // east wall, face at x = 12
    b.box(0, 20, -21, 50, 20, 1); // north wall, face at z = −20
    const r = rig(delivery(), new CollisionWorld(b.build()));
    r.d.pos.set(0, 10, 0);
    let scans = 0;
    r.hold(2, () => {
      if (r.f[IN.lidarFresh]) scans++;
    });
    expect(scans).toBe(40);
    const part = r.d.model.build.parts.find((p) => p.socketId === 'lidar')!;
    const nAz = part.config.lidarAzimuths ?? 48;
    const el = r.s.scanRays / nAz;
    const mid = Math.floor(el / 2) * nAz;
    const at = (deg: number): number => r.f[IN.lidarRanges + mid + Math.round((deg / 360) * nAz)]!;
    // The head sits a few centimetres in front of the centre of mass.
    expect(Math.abs(at(0) - 20)).toBeLessThan(0.3);
    expect(Math.abs(at(90) - 12)).toBeLessThan(0.3);
    expect(Math.abs(at(45) - 12 * Math.SQRT2)).toBeLessThan(0.6);
    expect(at(180)).toBe(Infinity);
    // Every reported hit lies on a wall or on the ground.
    let hits = 0;
    for (let i = 0; i < r.s.scanRays; i++) {
      const [x, y, z] = [r.s.scanHits[i * 3]!, r.s.scanHits[i * 3 + 1]!, r.s.scanHits[i * 3 + 2]!];
      if (Number.isNaN(x)) continue;
      hits++;
      expect(Math.min(Math.abs(x - 12), Math.abs(z + 20), Math.abs(y))).toBeLessThan(0.25);
    }
    expect(hits).toBeGreaterThan(r.s.scanRays / 4);
  });

  it('LiDAR sees obstacles where they are after the drone has turned', () => {
    const b = new PrimitiveBuilder();
    b.box(13, 20, 0, 1, 20, 50);
    const r = rig(delivery(), new CollisionWorld(b.build()));
    r.d.pos.set(0, 10, 0);
    r.d.quat.setEulerFrd(0, 0, 90 * DEG);
    r.hold(0.2);
    const nAz = r.d.model.build.parts.find((p) => p.socketId === 'lidar')!.config.lidarAzimuths ?? 48;
    const mid = Math.floor(r.s.scanRays / nAz / 2) * nAz;
    expect(Math.abs(r.f[IN.lidarRanges + mid]! - 12)).toBeLessThan(0.3);
  });

  it('ultrasound measures square walls and loses slanted ones', () => {
    const build = autoWire(placePart(getPreset('freestyle-5').build, 'sonar-quad', 'sonar'));
    const b = new PrimitiveBuilder();
    b.box(0, 5, -4, 10, 5, 1); // face 3 m ahead
    b.box(6, 5, 0, 1, 5, 1, 45 * DEG);
    const world = new CollisionWorld(b.build());
    const d = spawn(build, world);
    expect(d.model.circuit.devices.sonar?.ok).toBe(true);
    d.pos.set(0, 4, 0);
    const s = new SensorSim(world, 1, HOME);
    const f = new Float64Array(FRAME_SIZE);
    for (let i = 0; i < 50; i++) s.update(d, i * DT, DT, f);
    expect(Math.abs(f[IN.sonar]! - 3)).toBeLessThan(0.12);
    expect(f[IN.sonar + 2]).toBe(Infinity);
    expect(f[IN.sonarOk]).toBe(1);
  });

  it('a missing or unwired device never reports data', () => {
    const r = rig(removePart(delivery(), 'lidar'));
    r.hold(0.2);
    expect(r.f[IN.lidarOk]).toBe(0);
    expect(r.s.scanRays).toBe(0);
    const cut = { ...delivery(), wires: delivery().wires.filter((w) => w.a.part !== 'gps' && w.b.part !== 'gps') };
    const u = rig(cut);
    u.hold(1);
    expect(u.f[IN.gpsOk]).toBe(0);
    expect(u.f[IN.gpsFix]).toBe(0);
    expect(u.f[IN.compassOk]).toBe(0);
  });
});

describe('urban wind', () => {
  const wind = (world: CollisionWorld, s: Partial<WindSettings> = {}): UrbanWind => new UrbanWind(world, 5, { speed: 8, fromDeg: 0, turbulence: 0, ...s });
  const settle = (w: UrbanWind, x: number, y: number, z: number, seconds = 3): { mean: number[]; sd: number } => {
    const p = { x, y, z };
    const v: number[][] = [];
    const pos = spawn().pos.set(p.x, p.y, p.z);
    for (let i = 0; i < seconds / DT; i++) {
      w.update(DT, pos);
      if (i * DT > 1) v.push([w.velocity.x, w.velocity.y, w.velocity.z]);
    }
    const m = [0, 1, 2].map((k) => mean(v.map((q) => q[k]!)));
    return { mean: m, sd: sd(v.map((q) => q[2]!)) };
  };

  it('follows the power law with height and blows from the given direction', () => {
    const w = wind(new CollisionWorld());
    const low = settle(w, 0, 10, 0).mean;
    // From the north means towards +z.
    expect(low[2]).toBeGreaterThan(7);
    expect(Math.abs(low[0]!)).toBeLessThan(0.6);
    const high = settle(wind(new CollisionWorld()), 0, 80, 0).mean;
    expect(high[2]! / low[2]!).toBeCloseTo(8 ** 0.22, 1);
  });

  it('accelerates along a street and turns with it', () => {
    const world = street(20);
    const w = wind(world);
    const inside = settle(w, 0, 10, 0).mean;
    expect(w.channel).toBeGreaterThan(1.3);
    expect(inside[2]).toBeGreaterThan(9.5);
    // A slanted wind is bent along the walls.
    const slant = settle(wind(world, { fromDeg: 30 }), 0, 10, 0).mean;
    expect(Math.abs(slant[0]!)).toBeLessThan(0.15 * Math.abs(slant[2]!));
  });

  it('is weaker but rougher behind a building', () => {
    const b = new PrimitiveBuilder();
    b.box(0, 20, 0, 15, 20, 15);
    const world = new CollisionWorld(b.build());
    const free = settle(wind(new CollisionWorld(), { turbulence: 0.3 }), 0, 10, 30, 40);
    const wake = settle(wind(world, { turbulence: 0.3 }), 0, 10, 30, 40);
    expect(wake.mean[2]).toBeLessThan(0.5 * free.mean[2]!);
    expect(wake.sd).toBeGreaterThan(1.5 * free.sd);
  });

  it('a gust reaches its peak and dies out', () => {
    const w = wind(new CollisionWorld(), { speed: 0 });
    const pos = spawn().pos;
    w.gust(15, 0.9, 90);
    let peak = 0;
    for (let i = 0; i < 3 / DT; i++) {
      w.update(DT, pos);
      peak = Math.max(peak, w.velocity.x);
    }
    expect(peak).toBeCloseTo(15, 1);
    expect(w.velocity.length()).toBeLessThan(1e-9);
  });

  it('dead calm is exactly zero', () => {
    const w = wind(street(20), { speed: 0, turbulence: 1 });
    const pos = spawn().pos;
    for (let i = 0; i < 500; i++) w.update(DT, pos);
    expect(w.velocity.length()).toBe(0);
    expect(w.swirl.length()).toBe(0);
  });
});

describe('radio link', () => {
  const make = (world = new CollisionWorld(), preset = 'freestyle-5'): { link: RadioLink; d: DronePhysics; f: Float64Array; run(n: number, x?: number): void; sticks: ReturnType<typeof neutralSticks>; powered: boolean } => {
    const d = spawn(getPreset(preset).build, world);
    const link = new RadioLink(world, { x: 0, y: 1.7, z: 4 });
    const f = new Float64Array(FRAME_SIZE);
    const sticks = neutralSticks();
    let t = 0;
    const o = {
      link, d, f, sticks, powered: true,
      run(n: number, x = 0) {
        for (let i = 0; i < n; i++) {
          link.update(t, DT, d.model, { x, y: 20, z: 0 }, sticks, o.powered, f);
          t += DT;
        }
      },
    };
    return o;
  };

  it('delays the sticks by the latency of the receiver', () => {
    const r = make();
    r.run(50);
    r.sticks.roll = 1;
    let steps = 0;
    while (r.f[IN.rc + 1] !== 1 && steps < 50) {
      r.run(1);
      steps++;
    }
    // The first pass through the loop already counts as one step; the delay is rounded to whole steps.
    const { latencyMs } = getSpec('rx-elrs-24', 'rx');
    expect(latencyMs).toBeGreaterThan(2);
    expect(Math.abs((steps - 1) * DT * 1000 - latencyMs)).toBeLessThanOrEqual(1);
  });

  it('holds the last sticks for 250 ms, then reports a lost link', () => {
    const r = make();
    r.sticks.throttle = 0.6;
    r.run(100);
    r.link.jammed = true;
    r.run(100);
    expect(r.f[IN.rcLink]).toBe(1);
    r.run(100);
    expect(r.f[IN.rcLink]).toBe(0);
    expect(r.f[IN.rc]).toBe(0.6);
    r.link.jammed = false;
    r.run(100);
    expect(r.f[IN.rcLink]).toBe(1);
  });

  it('buildings and distance weaken the signal', () => {
    const b = new PrimitiveBuilder();
    b.box(50, 30, 0, 5, 30, 30);
    const r = make(new CollisionWorld(b.build()));
    r.run(60, 20);
    const near = r.link.rssi;
    r.run(60, 90);
    const behind = r.link.rssi;
    expect(near).toBeGreaterThan(0.9);
    expect(behind).toBeLessThan(near - 0.2);
    r.run(60, 1e5);
    expect(r.link.rssi).toBe(0);
  });

  it('a drone without a receiver hears nothing, and no antenna means almost no video', () => {
    const base = getPreset('freestyle-5').build;
    const deaf = spawn(removePart(base, 'rx'));
    const link = new RadioLink(new CollisionWorld(), { x: 0, y: 1.7, z: 4 });
    const f = new Float64Array(FRAME_SIZE);
    const sticks = { ...neutralSticks(), throttle: 1, arm: true };
    for (let i = 0; i < 300; i++) link.update(i * DT, DT, deaf.model, { x: 0, y: 2, z: 0 }, sticks, true, f);
    expect(f[IN.rcLink]).toBe(0);
    expect(f[IN.rc]).toBe(0);
    expect(link.armSwitch).toBe(false);
    const video = (build: DroneBuild, x: number): number => {
      const l = new RadioLink(new CollisionWorld(), { x: 0, y: 1.7, z: 4 });
      l.update(0, DT, spawn(build).model, { x, y: 20, z: 0 }, neutralSticks(), true, f);
      return l.video;
    };
    expect(video(base, 200)).toBe(1);
    expect(video(removePart(base, 'antenna'), 200)).toBeLessThan(0.2);
  });
});
