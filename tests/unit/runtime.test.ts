import { describe, expect, it } from 'vitest';
import { FRAME_SIZE, IN, MAX_AZ, MAX_PLOTS, OUT, clearOutputs } from '../../src/engine/firmware/fcFrame.ts';
import { describeHardware } from '../../src/engine/firmware/hardwareInfo.ts';
import type { FirmwareModule } from '../../src/engine/firmware/runtime.ts';
import { FirmwareRuntime } from '../../src/engine/firmware/runtime.ts';
import { pseudoInverse } from '../../src/engine/firmware/stockStabilizer.ts';
import { GRAVITY, Quat, Vec3 } from '../../src/engine/math/index.ts';
import { PrimitiveBuilder } from '../../src/engine/physics/bvh.ts';
import { compileDrone } from '../../src/engine/physics/droneModel.ts';
import { FreeBody } from '../../src/engine/physics/freeBody.ts';
import { computePerformance, staticPoint } from '../../src/engine/physics/performance.ts';
import { CollisionWorld } from '../../src/engine/physics/world.ts';
import { updateConfig } from '../../src/engine/workbench/build.ts';
import { PRESETS, getPreset } from '../../src/engine/workbench/presets.ts';

const hardware = describeHardware(compileDrone(getPreset('freestyle-5').build));
const mapper = describeHardware(compileDrone(getPreset('lidar-delivery-7').build));

const bench = (load: () => FirmwareModule, hw: Hardware = hardware): { rt: FirmwareRuntime; f: Float64Array; logs: string[]; warnings: string[]; plots: string[]; tick: (n?: number, dt?: number) => void } => {
  const f = new Float64Array(FRAME_SIZE);
  clearOutputs(f);
  const logs: string[] = [];
  const warnings: string[] = [];
  const plots: string[] = [];
  const rt = new FirmwareRuntime(load, hw, f, { log: (t) => logs.push(t), warn: (t) => warnings.push(t), plotName: (i, n) => plots.push(`${i}:${n}`) });
  return {
    rt, f, logs, warnings, plots,
    tick: (n = 1, dt = 0.002) => {
      for (let i = 0; i < n; i++) {
        f[IN.dt] = dt;
        rt.tick();
        f[IN.time]! += dt;
      }
    },
  };
};

describe('firmware runtime', () => {
  it('chooses the mode from the exported functions', () => {
    const low = bench(() => ({ loop: () => {} }));
    low.rt.boot('POWER_ON', 1);
    expect(low.rt.mode).toBe('lowlevel');
    const high = bench(() => ({ missionLoop: () => {} }));
    high.rt.boot('POWER_ON', 1);
    expect(high.rt.mode).toBe('autonomy');
    expect(() => bench(() => ({ loop: () => {}, missionLoop: () => {} })).rt.boot('POWER_ON', 1)).toThrow(/not both/);
    expect(() => bench(() => ({})).rt.boot('POWER_ON', 1)).toThrow(/needs a function loop/);
  });

  it('refuses functions that do not return when the flight controller needs them to', () => {
    const boot = (m: unknown): (() => void) => () => bench(() => m as FirmwareModule).rt.boot('POWER_ON', 1);
    expect(boot({ loop: async () => {} })).toThrow(/^loop\(\) must be an ordinary function, not async/);
    expect(boot({ missionLoop: function* () {} })).toThrow(/not a generator/);
    expect(boot({ loop: 42 })).toThrow(/must be a function/);
    expect(boot({ init: 'x', loop: () => {} })).toThrow(/^init must be a function/);
  });

  it('protects the motor pins from wrong numbers and says so once', () => {
    const b = bench(() => ({
      loop: (_, __, ___, ____, api) => {
        api.writeMotor(1, 1.7);
        api.writeMotor(2, -3);
        api.writeMotor(3, NaN);
        api.writeMotor(9, 0.5);
        api.writeMotor(1.5, 0.5);
      },
    }));
    b.rt.boot('POWER_ON', 1);
    b.f[OUT.motor + 2] = 0.8;
    b.tick(50);
    expect([...b.f.subarray(OUT.motor, OUT.motor + 4)]).toEqual([1, 0, 0, 0]);
    expect(b.warnings).toHaveLength(3);
    expect(b.warnings.join('\n')).toContain('NaN');
  });

  it('limits the log and reports what it dropped', () => {
    const b = bench(() => ({ loop: (_, __, ___, ____, api) => api.log('tick', 1 / 3, { a: 0.123456789 }) }));
    b.rt.boot('POWER_ON', 1);
    b.tick(500);
    expect(b.logs).toHaveLength(40);
    expect(b.logs[0]).toBe('tick 0.33333 {"a":0.12346}');
    b.tick(2);
    expect(b.warnings).toEqual(['460 log lines dropped (limit 40 per second).']);
  });

  it('keeps numbers that a 32-bit record cannot hold finite', () => {
    const b = bench(() => ({
      loop: (_dt, _s, _rc, state, api) => {
        api.plot('huge', 1e300);
        api.plot('low', -1e300);
        api.plot('nan', NaN);
        state.attitude.roll = 1e200;
        state.setpoint.pitch = -Infinity;
      },
    }));
    b.rt.boot('POWER_ON', 1);
    b.tick(3);
    const at32 = Float32Array.from(b.f);
    for (const k of [OUT.plots, OUT.plots + 1, OUT.plots + 2, OUT.attitude, OUT.setpoint + 1]) expect(Number.isFinite(at32[k])).toBe(true);
    expect(b.f[OUT.plots]).toBeGreaterThan(1e38);
    expect(b.f[OUT.plots + 1]).toBeLessThan(-1e38);
    expect(b.f[OUT.plots + 2]).toBe(0);
  });

  it('names every plot once and stops at the limit', () => {
    const b = bench(() => ({
      loop: (_, __, ___, ____, api) => {
        for (let i = 0; i < MAX_PLOTS + 3; i++) api.plot(`ch${i}`, i === 2 ? Infinity : i);
      },
    }));
    b.rt.boot('POWER_ON', 1);
    b.tick(20);
    expect(b.plots).toHaveLength(MAX_PLOTS);
    expect(b.warnings).toHaveLength(1);
    expect(b.f[OUT.plots + 5]).toBe(5);
    expect(b.f[OUT.plots + 2]).toBe(0);
  });

  it('survives hostile log arguments', () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    const b = bench(() => ({ loop: (_, __, ___, ____, api) => api.log(loop, Symbol('x'), null, undefined, 'y'.repeat(5000)) }));
    b.rt.boot('POWER_ON', 1);
    b.tick();
    expect(b.logs[0]!.startsWith('[object] Symbol(x) null undefined yyy')).toBe(true);
    expect(b.logs[0]).toHaveLength(400);
  });

  it('gives every boot fresh RAM, a private hardware copy and the old backup registers', () => {
    const seen: number[] = [];
    const b = bench(() => {
      let ram = 0;
      return {
        init: (hw) => {
          seen.push(hw.config.maxTiltDeg);
          hw.config.maxTiltDeg = 5;
        },
        loop: (_, __, ___, state, api) => {
          ram++;
          state.backup[0]!++;
          api.plot('ram', ram);
        },
      };
    });
    b.rt.boot('POWER_ON', 1);
    b.tick(10);
    b.f[OUT.motor] = 0.7;
    b.rt.boot('WATCHDOG', 2);
    expect(b.f[OUT.motor]).toBe(0);
    b.tick(3);
    expect(b.f[OUT.plots]).toBe(3);
    expect(b.f[OUT.backup]).toBe(13);
    expect(seen).toEqual([32, 32]);
  });

  it('calls missionLoop at 50 Hz and never loses a sensor flag in between', () => {
    let calls = 0;
    let fixes = 0;
    const dts: number[] = [];
    const b = bench(() => ({
      missionLoop: (dt, s) => {
        calls++;
        dts.push(dt);
        if (s.gps.fresh) fixes++;
      },
    }));
    b.rt.boot('POWER_ON', 1);
    b.f[IN.accel + 2] = -GRAVITY;
    for (let i = 0; i < 500; i++) {
      b.f[IN.gpsFresh] = i % 50 === 3 ? 1 : 0;
      b.tick();
    }
    expect(calls).toBe(50);
    expect(dts.every((d) => Math.abs(d - 0.02) < 1e-9)).toBe(true);
    expect(fixes).toBe(10);
  });

  it('indexes the LiDAR scan by azimuth and elevation, wrapping around', () => {
    let read = [0, 0, 0, 0];
    const b = bench(() => ({
      loop: (_, s) => {
        read = [s.lidar.at(0, 1), s.lidar.at(-1, 1), s.lidar.at(0, 99), s.lidar.sector(-10, 10)];
      },
    }), mapper);
    const { azimuths } = mapper.lidar!;
    expect(azimuths).toBeLessThanOrEqual(MAX_AZ);
    b.f.fill(50, IN.lidarRanges, IN.lidarRanges + azimuths * mapper.lidar!.elevationsDeg.length);
    b.f[IN.lidarRanges + azimuths] = 7;
    b.f[IN.lidarRanges + 2 * azimuths - 1] = 3;
    b.rt.boot('POWER_ON', 1);
    b.tick();
    expect(read).toEqual([7, 3, Infinity, 3]);
  });
});

describe('hardware description', () => {
  it('matches the drone', () => {
    expect(hardware.fc.model).toBe('F722');
    expect(hardware.motors.map((m) => [m.pin, m.wired, m.spin])).toEqual([[1, true, 'CW'], [2, true, 'CCW'], [3, true, 'CCW'], [4, true, 'CW']]);
    // M1 rear right: behind and to the right in FRD.
    expect(hardware.motors[0]!.x).toBeLessThan(0);
    expect(hardware.motors[0]!.y).toBeGreaterThan(0);
    expect(mapper.sensors).toMatchObject({ gps: true, compass: true, flow: true, lidar: true });
  });

  it('its throttle curve inverts the motor model', () => {
    for (const p of PRESETS) {
      const m = compileDrone(p.build);
      const hw = describeHardware(m);
      const [a, b, c, d] = hw.airframe.throttleCurve;
      const weight = m.mass * GRAVITY;
      const share = Math.sqrt(weight / m.sites.length / hw.airframe.maxThrustN);
      const duty = ((a + b * share + c * share * share + d * share ** 3) * hw.airframe.nominalV) / staticPoint(m, hw.airframe.hoverThrottle, 0.6).busV;
      expect(duty).toBeGreaterThan(hw.airframe.hoverThrottle * 0.93);
      expect(duty).toBeLessThan(hw.airframe.hoverThrottle * 1.07);
    }
  });

  it('performance figures agree with each other', () => {
    for (const p of PRESETS) {
      const m = compileDrone(p.build);
      const f = computePerformance(m);
      const hover = staticPoint(m, f.hoverThrottle!, 0.6);
      expect(hover.thrustN / (m.mass * GRAVITY)).toBeCloseTo(1, 2);
      expect(f.twr).toBeGreaterThan(2);
      expect(f.hoverMinutes).toBeCloseTo(((m.battery!.capacityMah / 1000) * 48) / f.hoverCurrentA, 4);
      expect(f.hoverMinutes).toBeGreaterThan(3);
      expect(f.hoverMinutes).toBeLessThan(60);
    }
    const heavy = computePerformance(compileDrone(updateConfig(getPreset('lidar-delivery-7').build, 'battery', { slideM: 0.03 })));
    expect(heavy.twr).toBeCloseTo(computePerformance(compileDrone(getPreset('lidar-delivery-7').build)).twr, 6);
  });
});

describe('mixer', () => {
  it('pseudo-inverse solves every wrench a rank-4 mixer can reach', () => {
    for (const hw of [hardware, mapper, describeHardware(compileDrone(getPreset('hex-8').build))]) {
      // One row per motor: what a newton of its thrust adds to lift, roll, pitch and yaw.
      const rows = hw.motors.map((m): [number, number, number, number] => [1, -m.y, m.x, m.yaw * 0.016]);
      const inv = pseudoInverse(rows);
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          const v = rows.reduce((s, row, k) => s + row[r]! * inv[k * 4 + c]!, 0);
          expect(v).toBeCloseTo(r === c ? 1 : 0, 9);
        }
      }
    }
  });

  it('an axis without authority gets no output instead of infinity', () => {
    const inv = pseudoInverse([[1, 0, 1, 0], [1, 0, -1, 0]]);
    expect([...inv].every(Number.isFinite)).toBe(true);
    expect(inv[1]).toBe(0);
  });
});

describe('free bodies', () => {
  const air = new Vec3();
  const box: [number, number, number] = [0.08, 0.05, 0.06];

  it('falls with drag, lands at the speed of the drop and goes to sleep on its face', () => {
    const b = new FreeBody(new CollisionWorld());
    b.launch(box, 0.4, new Vec3(0, 20, 0), new Quat().setEulerFrd(0.4, 0.2, 0), new Vec3(2, 0, 0), new Vec3(1, 2, 3));
    let t = 0;
    while (!b.asleep && t < 30) {
      b.step(0.002, air);
      t += 0.002;
      if (!b.pos.isFinite() || !b.quat.isFinite()) throw new Error('not finite');
    }
    const vacuum = Math.sqrt(2 * GRAVITY * 20);
    expect(b.impact).toBeLessThan(vacuum);
    expect(b.impact).toBeGreaterThan(vacuum * 0.85);
    expect(b.asleep).toBe(true);
    const half = [...box].map((x) => x / 2).sort((x, y) => x - y);
    expect(half.some((h) => Math.abs(b.pos.y - h) < 0.002)).toBe(true);
  });

  it('does not tunnel through a thin roof at 90 m/s', () => {
    const w = new PrimitiveBuilder();
    w.box(0, 30, 0, 20, 0.05, 20);
    const b = new FreeBody(new CollisionWorld(w.build()));
    b.launch(box, 0.4, new Vec3(0.3, 60, 0.2), new Quat(), new Vec3(0, -90, 0), new Vec3());
    let low = Infinity;
    for (let i = 0; i < 3000; i++) {
      b.step(0.002, air);
      low = Math.min(low, b.pos.y);
    }
    expect(low).toBeGreaterThan(30);
  });

  it('never gains energy from contacts', () => {
    const b = new FreeBody(new CollisionWorld());
    b.launch(box, 0.4, new Vec3(0, 3, 0), new Quat().setEulerFrd(0.7, 0.5, 1), new Vec3(4, 0, 1), new Vec3(10, -6, 4));
    let e = Infinity;
    for (let i = 0; i < 4000 && !b.asleep; i++) {
      b.step(0.002, air);
      const now = 0.5 * b.vel.lengthSq() + GRAVITY * b.pos.y;
      // Spin may turn into linear motion, so compare against the start with the spin included.
      if (i === 0) e = now + 0.5 * (0.08 ** 2 / 6) * 152 + 0.05;
      expect(now).toBeLessThan(e);
    }
  });
});
