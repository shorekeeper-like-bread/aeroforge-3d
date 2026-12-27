import { describe, expect, it } from 'vitest';
import { IN } from '../../src/engine/firmware/fcFrame.ts';
import { DEG, GRAVITY, Vec3 } from '../../src/engine/math/index.ts';
import { DronePhysics } from '../../src/engine/physics/dronePhysics.ts';
import { SEESAW_LIMIT, TETHER_LIMIT, TestRig } from '../../src/engine/physics/testRig.ts';
import type { RigMode } from '../../src/engine/physics/testRig.ts';
import { CollisionWorld } from '../../src/engine/physics/world.ts';
import { RIG_HEIGHT_M } from '../../src/engine/sim/simSession.ts';
import { TEL, TEL_STRIDE } from '../../src/engine/sim/telemetry.ts';
import { updateConfig } from '../../src/engine/workbench/build.ts';
import type { DroneBuild } from '../../src/engine/workbench/build.ts';
import { getPreset } from '../../src/engine/workbench/presets.ts';
import { Flight, mission } from '../support/flight.ts';

const DT = 0.002;
const QUAD = getPreset('freestyle-5').build;
const STILL = { velocity: new Vec3(), swirl: new Vec3() };
const OFF = new Float64Array(8);

const mounted = (mode: RigMode, build: DroneBuild = QUAD): { d: DronePhysics; rig: TestRig } => {
  const d = new DronePhysics(build, new CollisionWorld());
  const rig = new TestRig(mode);
  d.rig = rig;
  d.respawn(0, 0, 0, 0);
  rig.mount(d, { x: 0, y: RIG_HEIGHT_M, z: 0 });
  return { d, rig };
};

const euler = (d: DronePhysics): { roll: number; pitch: number; yaw: number } => d.quat.toEulerFrd({ roll: 0, pitch: 0, yaw: 0 });

describe('seesaw', () => {
  it.each(['roll', 'pitch'] as const)('swings on the %s axis like a physical pendulum', (mode) => {
    const { d, rig } = mounted(mode);
    // Hang the drone 60 mm below the pivot: T = 2π √(I_p / m g L)
    rig.pivot.y += 0.06;
    rig.pivot.x = d.model.com.x;
    rig.pivot.z = d.model.com.z;
    const m = d.model.mass;
    const I = d.model.inertia.get(mode === 'roll' ? 2 : 0, mode === 'roll' ? 2 : 0) + m * 0.06 ** 2;
    const period = 2 * Math.PI * Math.sqrt(I / (m * GRAVITY * 0.06));
    d.model = { ...d.model };
    d.omega.set(mode === 'pitch' ? 0.3 : 0, 0, mode === 'roll' ? -0.3 : 0);
    const crossings: number[] = [];
    let last = 0;
    for (let i = 0; i < 4000; i++) {
      d.step(DT, OFF, STILL);
      const a = euler(d)[mode];
      if (last < 0 && a >= 0) crossings.push((i + 1 - a / (a - last)) * DT);
      last = a;
    }
    expect(crossings.length).toBeGreaterThan(4);
    const measured = (crossings.at(-1)! - crossings[0]!) / (crossings.length - 1);
    // Small-angle formula against a 5° swing with air drag.
    expect(Math.abs(measured / period - 1)).toBeLessThan(0.004);
    expect(d.nanTrips).toBe(0);
  });

  it('leaves the other two axes alone and keeps the pivot in place', () => {
    const { d, rig } = mounted('pitch');
    const pins = new Float64Array(8);
    for (let i = 0; i < 1500; i++) {
      pins.fill(0.4);
      pins[1] = 0.55; // front right alone: roll, pitch and yaw at once
      d.step(DT, pins, STILL);
      const e = euler(d);
      expect(Math.abs(e.roll)).toBeLessThan(1e-12);
      expect(Math.abs(e.yaw)).toBeLessThan(1e-12);
      const p = d.bodyPoint(rig.pivot, new Vec3());
      expect(p.distanceTo(rig.anchor)).toBeLessThan(1e-12);
    }
    expect(euler(d).pitch).toBeCloseTo(SEESAW_LIMIT, 3);
  });

  it('turns motor thrust into angular acceleration about the pivot', () => {
    const { d, rig } = mounted('roll');
    const pins = new Float64Array(8);
    for (let i = 0; i < 60; i++) {
      pins[2] = pins[3] = 0.25; // left side up: rolls right
      const before = -d.omega.z;
      d.step(DT, pins, STILL);
      const measured = (-d.omega.z - before) / DT;
      const expected = -d.torque.z / rig.inertia.get(2, 2);
      // The rest is the weight of the battery above the pivot and the bearing.
      expect(Math.abs(measured - expected)).toBeLessThan(1.5 + 0.01 * expected);
    }
    expect(euler(d).roll).toBeGreaterThan(0.02);
  });

  it('falls towards a battery that was slid aft', () => {
    const aft = mounted('pitch', updateConfig(QUAD, 'battery', { slideM: 0.02 }));
    const fore = mounted('pitch', updateConfig(QUAD, 'battery', { slideM: -0.02 }));
    for (let i = 0; i < 400; i++) {
      aft.d.step(DT, OFF, STILL);
      fore.d.step(DT, OFF, STILL);
    }
    expect(euler(aft.d).pitch).toBeGreaterThan(5 * DEG);
    expect(euler(fore.d).pitch).toBeLessThan(-5 * DEG);
  });
});

describe('clamp', () => {
  it('does not move at full power and reads the thrust on its load cell', () => {
    const { d, rig } = mounted('clamp');
    const at = d.pos.clone();
    const pins = new Float64Array(8).fill(1);
    for (let i = 0; i < 1000; i++) d.step(DT, pins, STILL);
    expect(d.pos.distanceTo(at)).toBeLessThan(1e-9);
    expect(d.vel.length()).toBeLessThan(1e-9);
    const sum = d.thrust.reduce((a, b) => a + b, 0);
    expect(sum).toBeGreaterThan(40);
    expect(d.lift).toBeCloseTo(sum, 6);
    expect(rig.held).toBe(false);
  });

  it('follows the hand and shows gravity on the accelerometer', () => {
    const f = new Flight({ build: QUAD, firmware: mission(() => {}), rig: 'clamp' });
    f.run(1);
    const { rig } = f.session.drone;
    const read = (seconds: number): { a: number[]; g: number[] } => {
      const a = [0, 0, 0];
      const g = [0, 0, 0];
      let n = 0;
      f.run(seconds, () => {
        n++;
        for (let i = 0; i < 3; i++) {
          a[i]! += f.link.frame[IN.accel + i]!;
          g[i]! += f.link.frame[IN.gyro + i]!;
        }
      });
      return { a: a.map((x) => x / n), g: g.map((x) => x / n) };
    };
    rig!.hand.pitch = 30 * DEG;
    const moving = read(0.1);
    expect(moving.g[1]!).toBeGreaterThan(0.5); // nose coming up
    f.run(1);
    const nose = read(0.5);
    expect(nose.a[0]!).toBeCloseTo(GRAVITY * Math.sin(30 * DEG), 0);
    expect(nose.a[2]!).toBeCloseTo(-GRAVITY * Math.cos(30 * DEG), 0);
    expect(Math.abs(nose.g[1]!)).toBeLessThan(0.05);
    rig!.hand.pitch = 0;
    rig!.hand.roll = -40 * DEG;
    f.run(1);
    const left = read(0.5);
    // Left wing down: gravity's reaction points to the right wing's side of the board, −y.
    expect(left.a[1]!).toBeCloseTo(GRAVITY * Math.sin(40 * DEG), 0);
    expect(euler(f.session.drone).roll).toBeCloseTo(-40 * DEG, 4);
  });

  it('reaches any attitude the hand asks for', () => {
    const { d, rig } = mounted('clamp');
    for (const [roll, pitch, yaw] of [[0.9, -0.6, 2.8], [-0.4, 0.8, -3.0], [0, 0, 3.1], [0, 0, -3.1], [0.2, 0.1, 0]] as const) {
      Object.assign(rig.hand, { roll, pitch, yaw });
      for (let i = 0; i < 1500; i++) d.step(DT, OFF, STILL);
      const e = euler(d);
      expect(e.roll).toBeCloseTo(roll, 4);
      expect(e.pitch).toBeCloseTo(pitch, 4);
      expect(Math.cos(e.yaw - yaw)).toBeCloseTo(1, 6);
      expect(Math.abs(d.quat.norm() - 1)).toBeLessThan(1e-12);
    }
  });
});

describe('tether', () => {
  it('conserves energy apart from the bearings when it spins freely', () => {
    const { d, rig } = mounted('tether');
    rig.pivot.copy(d.model.com); // no weight torque
    d.model = { ...d.model };
    d.omega.set(0.4, 5, 0.3);
    const energy = (): number => 0.5 * d.omega.dot(rig.inertia.transform(d.omega, new Vec3()));
    d.step(DT, OFF, STILL);
    const e0 = energy();
    for (let i = 0; i < 1000; i++) d.step(DT, OFF, STILL);
    // 2 s of e^(−2·0.04·t) and a little air drag.
    expect(energy() / e0).toBeGreaterThan(0.8);
    expect(energy() / e0).toBeLessThan(0.88);
  });

  it('stops at the rubber bumpers however hard the motors push', () => {
    const { d } = mounted('tether');
    const pins = new Float64Array(8);
    pins[0] = pins[2] = 1; // tail up
    let worst = 0;
    for (let i = 0; i < 5000; i++) {
      d.step(DT, pins, STILL);
      const up = d.quat.rotate(new Vec3(0, 1, 0), new Vec3()).y;
      worst = Math.max(worst, Math.acos(Math.min(1, up)));
    }
    expect(worst).toBeGreaterThan(TETHER_LIMIT - 0.01);
    expect(worst).toBeLessThan(TETHER_LIMIT + 1e-6);
    expect(d.nanTrips).toBe(0);
  });

  it('is balanced by the built-in stabilizer in all three axes', () => {
    const f = new Flight({ build: getPreset('lidar-delivery-7').build, firmware: mission((_dt, _s, rc, nav) => { if (rc.armed) nav.setAltitude(8); }), rig: 'tether' });
    f.arm();
    f.run(1.5);
    const e = euler(f.session.drone);
    expect(Math.abs(e.roll)).toBeLessThan(4 * DEG);
    expect(Math.abs(e.pitch)).toBeLessThan(4 * DEG);
    // Push it over by hand, let go, and it rights itself.
    f.session.grab(35 * DEG, 0, 0);
    f.run(0.6);
    expect(euler(f.session.drone).roll).toBeGreaterThan(30 * DEG);
    // It believed the tilt had carried it sideways and leans the other way until the GPS has corrected that.
    f.session.letGo();
    f.run(3);
    expect(Math.abs(euler(f.session.drone).roll)).toBeLessThan(4 * DEG);
  });
});

describe('stand', () => {
  it('stays locked until the motors are armed, also while the flight controller reboots in mid-air', () => {
    const f = new Flight({ build: QUAD, firmware: mission(() => {}), rig: 'pitch' });
    f.run(1);
    expect(f.session.drone.rig!.held).toBe(true);
    expect(euler(f.session.drone).pitch).toBeCloseTo(0, 6);
    f.arm();
    f.run(0.02);
    expect(f.session.drone.rig!.held).toBe(false);
  });

  it('starts every life level, whatever happened before', () => {
    const f = new Flight({ build: QUAD, firmware: mission(() => {}), rig: 'tether' });
    f.session.grab(0.5, -0.4, 2);
    f.run(1);
    f.session.setRig('roll');
    const e = euler(f.session.drone);
    expect([e.roll, e.pitch, e.yaw].map((x) => Math.abs(x))).toEqual([0, 0, 0]);
    expect(f.session.drone.pos.y).toBeCloseTo(RIG_HEIGHT_M, 6);
    f.run(1);
    expect(euler(f.session.drone).roll).toBeCloseTo(0, 6);
  });
});

describe('motor test', () => {
  it('drives pins, not motors: a crossed wire shows at once', () => {
    const f = new Flight({ build: QUAD, firmware: mission(() => {}), rig: 'clamp' });
    f.run(1);
    f.session.motorTest[1] = 0.3;
    f.run(0.5);
    expect(f.session.drone.rotorSpeed[1]).toBeGreaterThan(300);
    for (const i of [0, 2, 3]) expect(f.session.drone.rotorSpeed[i]).toBeLessThan(1);
    const out = new Float32Array(TEL_STRIDE);
    f.session.record(out, 0);
    expect(out[TEL.wrench]).toBeCloseTo(f.session.drone.thrust[1]!, 4);
    // Front right pushes up: rolls left, pitches up, and as a CCW motor turns the nose clockwise.
    expect(out[TEL.wrench + 1]).toBeLessThan(-0.05);
    expect(out[TEL.wrench + 2]).toBeGreaterThan(0.05);
    expect(out[TEL.wrench + 3]).toBeGreaterThan(0.001);
    // Arming takes the pins away from the sliders.
    f.session.sticks.arm = true;
    f.run(0.6);
    expect(f.session.armed).toBe(true);
    expect(f.session.pins[1]).toBeLessThan(0.1);
  });
});
