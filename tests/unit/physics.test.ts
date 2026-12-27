import { describe, expect, it } from 'vitest';
import { getSpec } from '../../src/engine/catalog/registry.ts';
import { AIR_DENSITY, GRAVITY, Vec3 } from '../../src/engine/math/index.ts';
import { openCircuitVoltage, packResistance } from '../../src/engine/physics/battery.ts';
import { PrimitiveBuilder } from '../../src/engine/physics/bvh.ts';
import { ESC_BURN_C } from '../../src/engine/physics/dronePhysics.ts';
import { makeRotor, steadySpeed } from '../../src/engine/physics/propulsion.ts';
import { STILL_AIR } from '../../src/engine/physics/urbanWind.ts';
import { CollisionWorld } from '../../src/engine/physics/world.ts';
import { changeFrame, placePart, updateConfig } from '../../src/engine/workbench/build.ts';
import { getPreset } from '../../src/engine/workbench/presets.ts';
import { autoWire } from '../../src/engine/workbench/autoWire.ts';
import { DT, all, energy, freestyle, onStand, spawn, spinMomentum, sum } from '../support/rig.ts';

const OFF = all(0);

describe('rigid body', () => {
  it('free fall with drag follows v = v_t tanh(g t / v_t)', () => {
    const d = spawn(freestyle(), new CollisionWorld(), 500);
    d.model = { ...d.model, pressureCentre: new Vec3() };
    const vt = Math.sqrt((2 * d.model.mass * GRAVITY) / (AIR_DENSITY * d.model.cda.y));
    for (let i = 1; i <= 2000; i++) {
      d.step(DT, OFF, STILL_AIR);
      if (i % 250 === 0) expect(-d.vel.y / (vt * Math.tanh((GRAVITY * i * DT) / vt))).toBeCloseTo(1, 2);
    }
  });

  it('torque-free tumbling keeps angular momentum and energy over 50,000 ticks', () => {
    const d = spawn(freestyle(), new CollisionWorld(), 0);
    d.model = { ...d.model, cda: new Vec3(), spinDrag: 0 };
    d.pos.y = 1e6;
    d.omega.set(7, 1.5, -4);
    const L0 = spinMomentum(d);
    const spin = (): number => 0.5 * d.omega.dot(d.model.inertia.transform(d.omega, new Vec3()));
    const E0 = spin();
    for (let i = 0; i < 50_000; i++) {
      d.vel.set(0, 0, 0);
      d.step(DT, OFF, STILL_AIR);
    }
    expect(spinMomentum(d).distanceTo(L0) / L0.length()).toBeLessThan(2e-3);
    expect(spin() / E0).toBeCloseTo(1, 5);
    expect(d.quat.norm()).toBeCloseTo(1, 12);
  });

  it('rotor momentum couples a roll rate into pitch, with the sign and size of ω × h', () => {
    // Motors 2 and 3 only. The twin craft has them spinning the other way, so aerodynamic effects cancel in the difference.
    const rate = (spin: 'CW' | 'CCW'): { alpha: number; h: number; I: number } => {
      let b = freestyle();
      for (const n of [2, 3]) b = updateConfig(updateConfig(b, `motor:${n}`, { spin }), `prop:${n}`, { hand: spin });
      const d = spawn(b);
      d.killMotor(0);
      d.killMotor(3);
      onStand(d, all(0.6), 1500);
      const h = sum(d.model.sites.map((s) => s.rotor!.inertia * s.spin * d.rotorSpeed[s.index]!));
      d.omega.set(0, 0, -5);
      d.step(DT / 100, all(0.6), STILL_AIR);
      return { alpha: d.alpha.x, h, I: d.model.inertia.get(0, 0) };
    };
    const ccw = rate('CCW');
    const cw = rate('CW');
    expect(ccw.h).toBeGreaterThan(0.01);
    expect(cw.h).toBeCloseTo(-ccw.h, 9);
    // I ω̇ = −ω × h, x component: ω_z h.
    expect((ccw.alpha - cw.alpha) / 2 / ((-5 * ccw.h) / ccw.I)).toBeCloseTo(1, 2);
  });

  it('two runs are bit-identical', () => {
    const run = (): number[] => {
      const d = spawn();
      const pins = Float64Array.from([0.3, 0.31, 0.29, 0.3, 0, 0, 0, 0]);
      for (let i = 0; i < 3000; i++) d.step(DT, pins, STILL_AIR);
      return [d.pos.x, d.pos.y, d.pos.z, d.quat.w, d.omega.y, d.busV, d.usedAh];
    };
    expect(run()).toEqual(run());
  });
});

describe('propulsion and electrics', () => {
  it('motor speed settles where motor torque equals air torque', () => {
    const r = makeRotor(getSpec('motor-2207-1950', 'motor'), getSpec('prop-5x43x3', 'prop'), getSpec('esc-45a-4in1', 'esc'), 1, true);
    for (const emf of [2, 6, 12, 18, 24]) {
      const w = steadySpeed(r, r.cq, emf, 500);
      const i = (r.cq * w * w) / r.ke + r.i0;
      expect(r.ke * w + i * (r.rw + r.ron) + i * r.lc * w).toBeCloseTo(emf, 5);
    }
    expect(steadySpeed(r, r.cq, 0.01, 500)).toBe(0);
  });

  it('spools as a first-order lag: 63 % of a small step after one time constant', () => {
    const d = spawn();
    onStand(d, all(0.4), 600);
    const r = d.model.sites[0]!.rotor!;
    const w0 = d.rotorSpeed[0]!;
    const track: number[] = [];
    onStand(d, all(0.44), 600, STILL_AIR, () => track.push(d.rotorSpeed[0]!));
    const w1 = track[track.length - 1]!;
    const at = track.findIndex((w) => w >= w0 + (w1 - w0) * (1 - Math.exp(-1)));
    expect((at + 1) * DT).toBeGreaterThan(r.tau * 0.8);
    expect((at + 1) * DT).toBeLessThan(r.tau * 1.25);
  });

  it('a heavier propeller spools slower', () => {
    const light = spawn();
    let b = freestyle();
    b = placePart(b, 'motor-2207-1950', 'motor:1');
    const heavy = spawn({ ...changeFrame(b, 'frame-7-hframe'), parts: b.parts.map((p) => (p.componentId === 'prop-5x43x3' ? { ...p, componentId: 'prop-7x4x3' } : p)) });
    expect(heavy.model.sites[0]!.rotor!.tau).toBeGreaterThan(light.model.sites[0]!.rotor!.tau * 1.8);
  });

  it('bus voltage obeys V = Voc − I R at every load, for LiPo and for a sagging Li-ion pack', () => {
    const liion = placePart(getPreset('lidar-delivery-7').build, 'bat-6s-4000-liion', 'battery');
    for (const build of [freestyle(), liion]) {
      const d = spawn(build);
      for (const u of [0.1, 0.35, 0.7, 1]) {
        onStand(d, all(u), 400);
        const b = d.model.battery!;
        const expected = openCircuitVoltage(b, d.soc) - d.busA * packResistance(b, d.soc);
        expect(d.busV).toBeCloseTo(expected, 2);
      }
    }
  });

  it('the bus does not ring on a full-throttle step with a high-resistance pack', () => {
    const d = spawn(placePart(getPreset('lidar-delivery-7').build, 'bat-6s-4000-liion', 'battery'));
    onStand(d, all(0.2), 300);
    const v: number[] = [];
    onStand(d, all(1), 500, STILL_AIR, () => v.push(d.busV));
    let flips = 0;
    for (let i = 2; i < v.length; i++) {
      const a = v[i]! - v[i - 1]!;
      const b = v[i - 1]! - v[i - 2]!;
      if (a * b < 0 && Math.abs(a) > 0.02) flips++;
    }
    expect(flips).toBeLessThanOrEqual(1);
    expect(Math.min(...v)).toBeLessThan(21);
  });

  it('sag costs thrust: a worn-out charge lifts less than a fresh one', () => {
    const d = spawn();
    onStand(d, all(1), 300);
    const fresh = sum(d.thrust);
    d.usedAh = (d.model.battery!.capacityMah / 1000) * 0.85;
    onStand(d, all(1), 300);
    expect(sum(d.thrust)).toBeLessThan(fresh * 0.86);
  });

  it('an empty pack cannot keep flying', () => {
    const d = spawn();
    d.usedAh = (d.model.battery!.capacityMah / 1000) * 1.0;
    onStand(d, all(0.5), 30_000);
    expect(d.soc).toBeLessThan(-0.005);
    expect(sum(d.thrust) / GRAVITY).toBeLessThan(d.model.mass);
  });

  it('ESC temperature approaches T_amb + I² R / h', () => {
    const d = spawn();
    const esc = d.model.sites[0]!.esc!;
    for (let k = 0; k < 160; k++) {
      d.usedAh = 0;
      onStand(d, all(0.55), 1000);
    }
    const heat = d.current[0]! ** 2 * esc.onResistanceOhm;
    expect(heat).toBeGreaterThan(1);
    expect((d.escTemp[0]! - 25) / (heat / esc.coolingCoeff)).toBeCloseTo(1, 1);
  });

  it('a DShot ESC throttles back when hot, a PWM ESC burns out and stops its motor', () => {
    const d = spawn();
    d.escTemp.fill(125);
    onStand(d, all(1), 300);
    expect(sum(d.thrust)).toBeLessThan(sum((() => { const c = spawn(); onStand(c, all(1), 300); return c.thrust; })()) * 0.55);

    // 35 A PWM ESCs swinging 7 inch propellers: no sensor, no mercy.
    let b = getPreset('lidar-delivery-7').build;
    b = { ...b, wires: [], parts: b.parts.filter((p) => p.socketId !== 'esc:stack') };
    for (let n = 1; n <= 4; n++) {
      b = placePart(b, 'motor-2306-2450', `motor:${n}`);
      b = placePart(b, 'esc-35a-arm', `esc:${n}`);
    }
    b = autoWire(placePart(b, 'bat-4s-1550', 'battery'));
    const hot = spawn(b);
    let burned = -1;
    for (let k = 0; k < 40 && burned < 0; k++) {
      hot.usedAh = 0;
      onStand(hot, all(1), 500);
      if (hot.escDead[0]) burned = k;
    }
    expect(burned).toBeGreaterThan(3);
    expect(hot.escTemp[0]!).toBeGreaterThan(ESC_BURN_C - 30);
    onStand(hot, all(1), 1500);
    expect(hot.rotorSpeed[0]!).toBeLessThan(5);
    expect(hot.events.some((e) => e.kind === 'esc')).toBe(true);
  });

  it('ground effect adds thrust close to a surface and vanishes above two diameters', () => {
    const at = (h: number): number => {
      const d = spawn();
      const pins = all(0.4);
      for (let i = 0; i < 600; i++) {
        d.pos.set(0, h, 0);
        d.vel.set(0, 0, 0);
        d.omega.set(0, 0, 0);
        d.quat.identity();
        d.step(DT, pins, STILL_AIR);
      }
      return sum(d.thrust);
    };
    const far = at(20);
    expect(at(0.04) / far).toBeGreaterThan(1.05);
    expect(at(0.04) / far).toBeLessThan(1.35);
    expect(at(0.6) / far).toBeCloseTo(1, 3);
    // A rooftop works exactly like the ground.
    const b = new PrimitiveBuilder();
    b.box(0, 10, 0, 20, 10, 20);
    const roof = spawn(freestyle(), new CollisionWorld(b.build()), 20);
    for (let i = 0; i < 600; i++) {
      roof.pos.set(0, 20.04, 0);
      roof.vel.set(0, 0, 0);
      roof.omega.set(0, 0, 0);
      roof.quat.identity();
      roof.step(DT, all(0.4), STILL_AIR);
    }
    expect(sum(roof.thrust) / far).toBeCloseTo(at(0.04) / far, 2);
  });
});

describe('hardware mistakes fly like they should', () => {
  it('a reversed propeller pushes down and the drone flips towards that corner', () => {
    const d = spawn(updateConfig(freestyle(), 'prop:2', { hand: 'CW' }), new CollisionWorld(), 30);
    const pins = all(0.4);
    onStand(d, pins, 400);
    expect(d.thrust[1]!).toBeLessThan(0);
    expect(d.thrust[0]!).toBeGreaterThan(2);
    d.pos.y = 200;
    for (let i = 0; i < 150; i++) d.step(DT, pins, STILL_AIR);
    const up = d.quat.rotate({ x: 0, y: 1, z: 0 }, new Vec3());
    expect(up.y).toBeLessThan(0.3);
  });

  it('four CW propellers on CCW motors cannot lift at all', () => {
    let b = freestyle();
    for (let n = 1; n <= 4; n++) b = updateConfig(b, `prop:${n}`, { hand: b.parts.find((p) => p.socketId === `motor:${n}`)!.config.spin === 'CW' ? 'CCW' : 'CW' });
    const d = spawn(b);
    for (let i = 0; i < 1000; i++) d.step(DT, all(1), STILL_AIR);
    expect(d.pos.y).toBeLessThan(0.3);
  });

  it('same spin on all motors adds their reaction torques into a violent yaw', () => {
    let b = freestyle();
    for (let n = 1; n <= 4; n++) b = updateConfig(updateConfig(b, `motor:${n}`, { spin: 'CW' }), `prop:${n}`, { hand: 'CW' });
    const good = spawn(freestyle(), new CollisionWorld(), 60);
    const bad = spawn(b, new CollisionWorld(), 60);
    for (const d of [good, bad]) {
      onStand(d, all(0.35), 400);
      for (let i = 0; i < 250; i++) d.step(DT, all(0.35), STILL_AIR);
    }
    // Clockwise propellers push the frame counter-clockwise: positive about +y.
    expect(bad.omega.y).toBeGreaterThan(10);
    expect(Math.abs(good.omega.y)).toBeLessThan(0.2);
  });

  it('an ESC output wired to the wrong pin listens to that pin', () => {
    const base = freestyle();
    // Swap the signal wires of motors 1 and 3.
    const swapped = {
      ...base,
      wires: base.wires.map((w) => {
        const flip = (r: { part: string; pad: string }): { part: string; pad: string } =>
          r.part === 'fc' && r.pad === 'M1' ? { ...r, pad: 'M3' } : r.part === 'fc' && r.pad === 'M3' ? { ...r, pad: 'M1' } : r;
        return { ...w, a: flip(w.a), b: flip(w.b) };
      }),
    };
    const d = spawn(swapped);
    const pins = all(0);
    pins[2] = 0.5; // esc.write(3, …)
    onStand(d, pins, 300);
    expect(d.rotorSpeed[0]!).toBeGreaterThan(500);
    expect(d.rotorSpeed[2]!).toBe(0);
  });

  it('a battery slid backwards pitches the nose up under equal thrust', () => {
    const pitchRate = (slideM: number): number => {
      const d = spawn(updateConfig(freestyle(), 'battery', { slideM }), new CollisionWorld(), 60);
      onStand(d, all(0.3), 300);
      for (let i = 0; i < 50; i++) d.step(DT, all(0.3), STILL_AIR);
      return d.omega.x; // +x axis rotation is nose up
    };
    const back = pitchRate(0.04);
    const front = pitchRate(-0.04);
    expect(back).toBeGreaterThan(0.5);
    expect(front).toBeLessThan(-0.5);
  });
});

describe('payload', () => {
  it('dropping 400 g adds exactly T/m′ − T/m of upward acceleration and moves the centre of mass', () => {
    const d = spawn(getPreset('lidar-delivery-7').build);
    let u = 0.3;
    for (let k = 0; k < 40; k++) {
      onStand(d, all(u), 150);
      u *= Math.sqrt((d.model.mass * GRAVITY) / sum(d.thrust));
    }
    onStand(d, all(u), 500);
    d.step(DT, all(u), STILL_AIR);
    const T = sum(d.thrust);
    const m0 = d.model.mass;
    const com0 = d.model.com.clone();
    expect(Math.abs(d.accel.y)).toBeLessThan(0.1);
    const p0 = d.bodyPoint({ x: 0, y: 0, z: 0 }, new Vec3());
    expect(d.releasePayload()).toBe(true);
    // The airframe itself must not jump when the reference point moves.
    expect(d.bodyPoint({ x: 0, y: 0, z: 0 }, new Vec3()).distanceTo(p0)).toBeLessThan(1e-12);
    expect(m0 - d.model.mass).toBeCloseTo(0.4, 9);
    expect(d.model.com.y).toBeGreaterThan(com0.y + 0.01);
    d.step(DT, all(u), STILL_AIR);
    expect(d.accel.y).toBeCloseTo(T / d.model.mass - GRAVITY, 1);
    expect(d.accel.y).toBeGreaterThan(2);
    expect(d.releasePayload()).toBe(false);
  });
});

describe('contact', () => {
  it('rests on its feet without creeping, sinking or jittering', () => {
    for (const id of ['freestyle-5', 'cinewhoop-3', 'lidar-delivery-7', 'hex-8']) {
      const d = spawn(getPreset(id).build);
      const p0 = d.pos.clone();
      for (let i = 0; i < 10_000; i++) d.step(DT, OFF, STILL_AIR);
      expect(d.pos.distanceTo(p0)).toBeLessThan(4e-4);
      expect(d.vel.length()).toBeLessThan(2e-3);
      expect(d.events).toHaveLength(0);
    }
  });

  it('a drop never gains energy while bouncing and ends at rest', () => {
    const d = spawn(freestyle(), new CollisionWorld(), 1.2);
    d.quat.setEulerFrd(0.4, -0.3, 1);
    let last = energy(d);
    for (let i = 0; i < 6000; i++) {
      d.step(DT, OFF, STILL_AIR);
      const e = energy(d);
      // Positional correction may lift the body by a fraction of a millimetre.
      expect(e).toBeLessThan(last + 0.02);
      last = e;
    }
    expect(d.vel.length()).toBeLessThan(0.02);
    expect(d.nanTrips).toBe(0);
  });

  it('friction stops a sliding landing', () => {
    const d = spawn();
    d.vel.set(3, 0, 0);
    for (let i = 0; i < 2000; i++) d.step(DT, OFF, STILL_AIR);
    expect(d.vel.length()).toBeLessThan(0.01);
    expect(d.pos.x).toBeGreaterThan(0.2);
    expect(d.pos.x).toBeLessThan(2.5);
  });

  it('a hard wall hit snaps propellers, a brutal one tears off the battery and cuts the power', () => {
    const wall = new PrimitiveBuilder();
    wall.box(20, 25, 0, 5, 25, 30);
    const world = new CollisionWorld(wall.build());
    const fly = (v: number): ReturnType<typeof spawn> => {
      const d = spawn(freestyle(), world, 20);
      onStand(d, all(0.24), 200);
      d.pos.set(10, 20, 0);
      d.vel.set(v, 0, 0);
      for (let i = 0; i < 1500; i++) d.step(DT, all(0.24), STILL_AIR);
      return d;
    };
    const gentle = fly(0.3);
    expect(gentle.model.battery).not.toBeNull();
    const hard = fly(7);
    expect(hard.events.some((e) => e.kind === 'prop')).toBe(true);
    const i = hard.events.find((e) => e.kind === 'prop')!.index;
    expect(hard.thrust[i]!).toBe(0);
    const brutal = fly(25);
    expect(brutal.events.some((e) => e.kind === 'battery')).toBe(true);
    expect(brutal.busV).toBe(0);
    expect(brutal.nanTrips).toBe(0);
    expect(brutal.pos.x).toBeLessThan(15.2);
  });
});
