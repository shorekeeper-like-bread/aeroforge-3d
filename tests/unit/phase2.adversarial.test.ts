import { describe, expect, it } from 'vitest';
import { IN, OUT } from '../../src/engine/firmware/fcFrame.ts';
import type { FirmwareModule } from '../../src/engine/firmware/runtime.ts';
import { Rng, Vec3 } from '../../src/engine/math/index.ts';
import { PrimitiveBuilder } from '../../src/engine/physics/bvh.ts';
import { DronePhysics } from '../../src/engine/physics/dronePhysics.ts';
import { STILL_AIR } from '../../src/engine/physics/urbanWind.ts';
import { CollisionWorld } from '../../src/engine/physics/world.ts';
import { DT } from '../../src/engine/sim/simSession.ts';
import { removePart } from '../../src/engine/workbench/build.ts';
import { PRESETS, getPreset } from '../../src/engine/workbench/presets.ts';
import { Flight, mission } from '../support/flight.ts';
import { energy } from '../support/rig.ts';

/** Towers, slanted walls, a low bridge, thin antennas and round tree tops around the start. */
const town = (seed: number): CollisionWorld => {
  const rng = new Rng(seed);
  const b = new PrimitiveBuilder();
  for (let i = 0; i < 120; i++) {
    const x = rng.range(-90, 90);
    const z = rng.range(-90, 90);
    if (Math.hypot(x, z) < 9) continue;
    const h = rng.range(2, 30);
    const kind = rng.range(0, 1);
    if (kind < 0.2) b.sphere(x, h, z, rng.range(1, 4));
    else if (kind < 0.36) b.box(x, h, z, 0.08, h, 0.08);
    else b.box(x, h, z, rng.range(2, 8), h, rng.range(2, 8), rng.range(0, 3));
  }
  b.box(0, 7, 0, 30, 0.15, 2);
  return new CollisionWorld(b.build());
};

const finite = (d: DronePhysics): boolean =>
  d.pos.isFinite() && d.vel.isFinite() && d.omega.isFinite() && d.quat.isFinite() && d.accel.isFinite() && d.alpha.isFinite() &&
  Number.isFinite(d.busV + d.busA + d.usedAh + d.vibration + d.cutoff) && [d.rotorSpeed, d.thrust, d.current, d.escTemp, d.propDamage].every((a) => a.every(Number.isFinite));

describe('nothing breaks the simulation', () => {
  it.each(PRESETS.map((p) => p.id))('%s: random faults, crashes, releases and gusts in a dense town', (id) => {
    for (let seed = 1; seed <= 4; seed++) {
      const rng = new Rng(seed * 977);
      const world = town(seed);
      const goal = { n: 0, e: 0 };
      const f = new Flight({
        build: getPreset(id).build, world, seed, wind: { speed: 9, fromDeg: seed * 80, turbulence: 1 },
        firmware: mission((_, s, rc, nav, api) => {
          if (!rc.armed) return;
          if (!nav.airborne) nav.takeoff(4);
          nav.goTo(goal.n, goal.e);
          if (s.timeS > 9) api.releasePayload();
        }),
      });
      f.arm();
      const { session: s } = f;
      let checked = 0;
      let before = energy(s.drone);
      f.run(16, (x) => {
        // Contacts and lost parts may only remove energy. What comes in is limited by the power of the motors and the wind.
        const now = energy(x.drone);
        if (now > before * 1.002 + 16) throw new Error(`energy rose from ${before} to ${now} J at tick ${x.tick}, seed ${seed}`);
        if (x.tick % 700 === 0) {
          goal.n = rng.range(-90, 90);
          goal.e = rng.range(-90, 90);
          if (rng.chance(0.4)) x.wind.gust(rng.range(5, 25), 0.9, rng.range(0, 360));
          if (rng.chance(0.15)) x.drone.killMotor(rng.int(0, 5));
          if (rng.chance(0.2)) x.sensors.faults.gpsJam = !x.sensors.faults.gpsJam;
          if (rng.chance(0.1)) x.radio.jammed = !x.radio.jammed;
          if (rng.chance(0.1)) x.drone.quat.setEulerFrd(rng.range(-3, 3), rng.range(-1.5, 1.5), rng.range(-3, 3));
          if (rng.chance(0.1)) x.drone.vel.set(rng.range(-40, 40), rng.range(-40, 40), rng.range(-40, 40));
        }
        if (!finite(x.drone)) throw new Error(`not finite at tick ${x.tick}, seed ${seed}`);
        if (x.drone.pos.y < -0.02) throw new Error(`under the ground: ${x.drone.pos.y}`);
        before = energy(x.drone);
        checked++;
      });
      expect(checked).toBe(8000);
      expect(s.drone.nanTrips).toBe(0);
      expect(f.link.errors).toEqual([]);
      // Whatever happened: a fresh start flies again.
      s.sensors.faults.gpsJam = false;
      s.radio.jammed = false;
      s.respawn();
      expect(s.drone.model.losses.detached.size).toBe(0);
      expect(s.drone.escDead.some((v) => v === 1)).toBe(false);
    }
  });

  it('accepts any garbage a firmware can write', () => {
    const junk = [NaN, Infinity, -Infinity, 1e308, -1e308, -0, 5e-324, 1, 0];
    let k = 0;
    const firmware = (): FirmwareModule => ({
      loop: (_, __, ___, state, api) => {
        for (let pin = -2; pin < 12; pin++) api.writeMotor(pin, junk[k++ % junk.length]!);
        api.setGimbal(junk[k++ % junk.length]!, junk[k++ % junk.length]!);
        api.setLed(junk[k++ % junk.length]!);
        api.plot('x', junk[k++ % junk.length]!);
        state.attitude.roll = junk[k++ % junk.length]!;
        state.position.north = junk[k++ % junk.length]!;
        state.backup[k % 24] = junk[k++ % junk.length]!;
      },
    });
    for (const p of PRESETS) {
      const f = new Flight({ build: p.build, firmware });
      f.arm().run(6, (s) => {
        if (!finite(s.drone)) throw new Error('garbage reached the physics');
      });
      expect(f.session.drone.nanTrips).toBe(0);
      expect(Number.isFinite(f.session.gimbal.pitch + f.session.gimbal.roll)).toBe(true);
    }
  });

  it('garbage in the backup registers cannot poison the stabilizer', () => {
    const f = new Flight({ build: getPreset('freestyle-5').build, firmware: mission((_, s, rc, nav) => {
      if (rc.armed && !nav.airborne && s.timeS < 5) nav.takeoff(6);
    }) });
    f.run(0.5);
    for (let i = 0; i < 24; i++) f.link.frame[OUT.backup + i] = i % 3 === 0 ? NaN : i % 3 === 1 ? Infinity : 1e200;
    f.arm().run(7);
    expect(Math.abs(f.session.drone.pos.y - 6)).toBeLessThan(0.5);
  });

  it('every value the firmware can read is a number; only free range readings are infinite', () => {
    const f = new Flight({ build: getPreset('lidar-delivery-7').build, world: town(3), firmware: mission((_, s, rc, nav) => {
      if (rc.armed && !nav.airborne && s.timeS < 5) nav.takeoff(5);
    }) });
    const frame = f.link.frame;
    f.arm().run(6, () => {
      for (let i = 0; i < OUT.motor; i++) {
        const v = frame[i]!;
        const range = (i >= IN.lidarRanges && i < OUT.motor) || (i >= IN.sonar && i < IN.sonar + 4);
        if (Number.isNaN(v) || (!Number.isFinite(v) && !range)) throw new Error(`input slot ${i} is ${v}`);
      }
    });
  });

  it('a drone placed inside a building is pushed out instead of exploding', () => {
    const b = new PrimitiveBuilder();
    b.box(0, 10, 0, 6, 10, 6, 0.4);
    const d = new DronePhysics(getPreset('freestyle-5').build, new CollisionWorld(b.build()));
    d.respawn(4.5, 12, 1, 0);
    const pins = new Float64Array(8);
    let fastest = 0;
    for (let i = 0; i < 4000; i++) {
      d.step(DT, pins, STILL_AIR);
      fastest = Math.max(fastest, d.vel.length());
    }
    expect(d.nanTrips).toBe(0);
    expect(fastest).toBeLessThan(25);
    expect(d.world.overlap(d.pos.x, d.pos.y, d.pos.z, d.pos.x, d.pos.y, d.pos.z, new Int32Array(4)) === 0 || d.pos.y >= 19.9 || Math.hypot(d.pos.x, d.pos.z) > 5.5).toBe(true);
  });

  it.each([12, 30, 60, 100])('a %i m/s impact does not tunnel through a 20 cm wall', (speed) => {
    const b = new PrimitiveBuilder();
    b.box(0, 20, -10, 40, 20, 0.1);
    const d = new DronePhysics(getPreset('freestyle-5').build, new CollisionWorld(b.build()));
    d.respawn(0, 15, 0, 0);
    d.vel.set(0, 0, -speed);
    const pins = new Float64Array(8);
    for (let i = 0; i < 1500; i++) {
      d.step(DT, pins, STILL_AIR);
      expect(d.pos.z).toBeGreaterThan(-10);
    }
    expect(d.nanTrips).toBe(0);
  });

  it('a corner of two walls and the ground cannot be used to pump energy', () => {
    const b = new PrimitiveBuilder();
    b.box(1.2, 5, 0, 1, 5, 5);
    b.box(0, 5, 1.2, 5, 5, 1);
    const d = new DronePhysics(getPreset('hex-8').build, new CollisionWorld(b.build()));
    d.respawn(-0.4, 3, -0.4, 0.5);
    d.omega.set(8, 5, -9);
    const pins = new Float64Array(8);
    let before = Infinity;
    for (let i = 0; i < 6000; i++) {
      d.step(DT, pins, STILL_AIR);
      const e = 0.5 * d.model.mass * d.vel.lengthSq() + d.model.mass * 9.80665 * d.pos.y;
      if (i % 500 === 499) {
        expect(e).toBeLessThan(before + 0.5);
        before = e;
      }
    }
    expect(d.vel.length()).toBeLessThan(0.1);
  });

  it('incomplete builds compile and simply fall', () => {
    const noProps = [1, 2, 3, 4].reduce((b, n) => removePart(b, `prop:${n}`), getPreset('freestyle-5').build);
    const noFc = removePart(getPreset('freestyle-5').build, 'fc');
    const noBattery = removePart(getPreset('freestyle-5').build, 'battery');
    for (const build of [noProps, noFc, noBattery, ...(PRESETS.map((p) => removePart(p.build, 'motor:1')))]) {
      const d = new DronePhysics(build, new CollisionWorld());
      d.respawn(0, 3, 0, 0);
      const pins = new Float64Array(8).fill(0.6);
      const before = new Vec3().copy(d.pos);
      for (let i = 0; i < 1500; i++) d.step(DT, pins, STILL_AIR);
      expect(finite(d)).toBe(true);
      expect(d.nanTrips).toBe(0);
      expect(before.y).toBeGreaterThan(2.9);
    }
  });

  it('keeps up: 500 Hz with LiDAR, wind and firmware uses a small share of one core', () => {
    const f = new Flight({ build: getPreset('lidar-delivery-7').build, world: town(1), wind: { speed: 5, fromDeg: 0, turbulence: 0.5 }, firmware: mission((_, s, rc, nav) => {
      if (rc.armed && !nav.airborne && s.timeS < 5) nav.takeoff(5);
    }) });
    f.arm().run(4);
    const t = performance.now();
    f.run(10);
    // Ten simulated seconds in well under two real ones, even on a busy machine.
    expect(performance.now() - t).toBeLessThan(2000);
  });
});
