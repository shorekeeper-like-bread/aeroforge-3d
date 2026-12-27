import v8 from 'node:v8';
import { describe, expect, it } from 'vitest';
import { getComponent } from '../../src/engine/catalog/registry.ts';
import { IN, OUT } from '../../src/engine/firmware/fcFrame.ts';
import { NO_MISSION, describeHardware } from '../../src/engine/firmware/hardwareInfo.ts';
import type { FcLink, TickResult } from '../../src/engine/firmware/link.ts';
import { DirectLink } from '../../src/engine/firmware/link.ts';
import type { FirmwareModule } from '../../src/engine/firmware/runtime.ts';
import { DEG } from '../../src/engine/math/index.ts';
import { PrimitiveBuilder } from '../../src/engine/physics/bvh.ts';
import { compileDrone } from '../../src/engine/physics/droneModel.ts';
import { CollisionWorld } from '../../src/engine/physics/world.ts';
import { BOOT_TIME_S, DT, SimSession } from '../../src/engine/sim/simSession.ts';
import { FC_PHASES, LOST_BATTERY, LOST_PAYLOAD, RecordRing, TEL, TEL_STRIDE } from '../../src/engine/sim/telemetry.ts';
import { addWire, placePart, removePart } from '../../src/engine/workbench/build.ts';
import { getPreset } from '../../src/engine/workbench/presets.ts';
import { CALM, Flight, mission } from '../support/flight.ts';

const quad = getPreset('freestyle-5').build;
const delivery = getPreset('lidar-delivery-7').build;

/** Low-level firmware that drives every motor with the throttle stick. */
const manual = (): FirmwareModule => ({
  loop: (_, __, rc, ___, api) => {
    for (let pin = 1; pin <= 4; pin++) api.writeMotor(pin, rc.armed ? Math.max(0.05, rc.throttle) : 0);
  },
});
const hover = (altM: number): (() => FirmwareModule) => mission((_, s, rc, nav) => {
  if (rc.armed && !nav.airborne && s.timeS < 4) nav.takeoff(altM);
});
const of = <K extends string>(f: Flight, kind: K): unknown[] => f.events.filter((e) => e.kind === kind);

describe('power-up and arming', () => {
  it('boots 0.75 s after power, then runs', () => {
    const f = new Flight({ build: quad, firmware: manual });
    const { session: s } = f;
    expect(s.phase).toBe('off');
    f.run(DT);
    expect(s.phase).toBe('booting');
    expect(s.armBlock()).toBe('BOOTING');
    f.run(BOOT_TIME_S - 2 * DT);
    expect(s.phase).toBe('booting');
    f.run(3 * DT);
    expect(s.phase).toBe('running');
    expect(of(f, 'boot')).toEqual([{ kind: 'boot', count: 1 }]);
  });

  it('refuses with the throttle up, once per flick of the switch', () => {
    const f = new Flight({ build: quad, firmware: manual });
    f.run(1);
    f.session.sticks.throttle = 0.3;
    f.session.sticks.arm = true;
    f.run(1);
    expect(of(f, 'refused')).toEqual([{ kind: 'refused', why: 'THROTTLE' }]);
    // Lowering the stick alone must not start the motors in someone's hands.
    f.session.sticks.throttle = 0;
    f.run(1);
    expect(f.session.armed).toBe(false);
    f.session.sticks.arm = false;
    f.run(0.1);
    f.session.sticks.arm = true;
    f.run(0.1);
    expect(f.session.armed).toBe(true);
    expect(f.session.drone.rotorSpeed[0]).toBeGreaterThan(20);
  });

  it('refuses on its side', () => {
    const f = new Flight({ build: quad, firmware: manual });
    f.run(1);
    f.session.drone.quat.setEulerFrd(70 * DEG, 0, 0);
    f.session.drone.pos.y = 2;
    f.session.sticks.arm = true;
    f.run(0.05);
    expect(of(f, 'refused')).toEqual([{ kind: 'refused', why: 'ANGLE' }]);
  });

  it('never arms a shorted drone', () => {
    const [plus, minus] = getComponent(quad.parts.find((p) => p.socketId === 'battery')!.componentId).pads;
    const short = addWire(quad, { part: 'battery', pad: plus!.id }, { part: 'battery', pad: minus!.id });
    const f = new Flight({ build: short, firmware: manual });
    f.arm().run(1);
    expect(f.session.armed).toBe(false);
    expect(f.session.phase).toBe('off');
    expect(f.session.drone.rotorSpeed.every((w) => w === 0)).toBe(true);
  });

  it('without a receiver there is nothing to arm with', () => {
    const f = new Flight({ build: removePart(quad, 'rx'), firmware: manual });
    f.arm().run(1);
    expect(f.session.armed).toBe(false);
    expect(f.session.armBlock()).not.toBeNull();
  });

  it('disarming in the air stops every motor', () => {
    const f = new Flight({ build: quad, firmware: hover(15) });
    f.arm().run(6);
    f.session.sticks.arm = false;
    f.run(0.3);
    expect(f.session.armed).toBe(false);
    expect(Math.max(...f.session.pins)).toBe(0);
    expect(f.session.drone.vel.y).toBeLessThan(-1.5);
    expect(of(f, 'disarmed')).toHaveLength(1);
  });
});

describe('flight controller supervision', () => {
  /** A link that wraps the real one and can be told to misbehave. */
  class Faulty implements FcLink {
    readonly inner = new DirectLink(manual, describeHardware(compileDrone(quad), NO_MISSION));
    readonly frame = this.inner.frame;
    next: TickResult = 'ok';
    slowTicks = 0;
    ticks = 0;
    boots = 0;
    halts = 0;
    boot(...a: Parameters<FcLink['boot']>): TickResult {
      this.boots++;
      return this.inner.boot(...a);
    }
    halt(): void {
      this.halts++;
    }
    tick(): TickResult {
      this.ticks++;
      const r = this.inner.tick();
      this.frame[OUT.loopMs] = this.slowTicks-- > 0 ? 50 : 0.02;
      const out = this.next === 'ok' ? r : this.next;
      this.next = 'ok';
      return out;
    }
  }
  const rig = (): { link: Faulty; s: SimSession; events: string[]; run: (t: number) => void } => {
    const link = new Faulty();
    const s = new SimSession({ build: quad, world: new CollisionWorld(), home: { x: 0, y: 0, z: 0 }, mission: NO_MISSION, seed: 3, wind: CALM, link });
    const events: string[] = [];
    s.onEvent = (e) => events.push(e.kind === 'reset' ? `reset ${e.reason}` : e.kind);
    const run = (t: number): void => {
      for (let i = 0; i < Math.round(t / DT); i++) void s.advance();
    };
    run(1.2);
    s.sticks.arm = true;
    run(0.1);
    s.sticks.throttle = 0.5;
    run(1);
    return { link, s, events, run };
  };

  it('a hang reboots the controller in mid-air: motors stop at once and come back after the boot', () => {
    const { link, s, events, run } = rig();
    expect(s.drone.pos.y).toBeGreaterThan(3);
    link.next = 'hang';
    run(DT);
    expect(events.at(-1)).toBe('reset WATCHDOG');
    expect(Math.max(...s.pins)).toBe(0);
    expect(s.armed).toBe(false);
    run(BOOT_TIME_S - 4 * DT);
    expect(Math.max(...s.pins)).toBe(0);
    expect(s.drone.rotorSpeed[0]!).toBeLessThan(900);
    run(0.05);
    expect(s.phase).toBe('running');
    expect(s.armed).toBe(true);
    expect(s.pins[0]).toBeCloseTo(0.5, 2);
    expect(link.boots).toBe(2);
  });

  it('forgives a hiccup of the host but not a slow program', () => {
    const { link, events, run } = rig();
    link.slowTicks = 2;
    run(0.2);
    expect(events).not.toContain('reset WATCHDOG');
    link.slowTicks = 4;
    run(0.02);
    expect(events.at(-1)).toBe('reset WATCHDOG');
  });

  it('gives up after five crashes in a row, and a respawn starts over', () => {
    const f = new Flight({ build: quad, firmware: () => ({ loop: () => { throw new Error('always'); } }) });
    f.run(8);
    expect(of(f, 'reset')).toHaveLength(5);
    expect(of(f, 'halted')).toHaveLength(1);
    expect(f.session.phase).toBe('halted');
    f.session.respawn();
    f.run(1);
    expect(f.session.bootCount).toBe(1);
  });

  it('one crash per flight is not a boot loop', () => {
    const { link, s, events, run } = rig();
    s.respawn();
    run(1);
    for (let k = 0; k < 7; k++) {
      link.next = 'error';
      run(2.5);
    }
    expect(events.filter((e) => e === 'reset EXCEPTION')).toHaveLength(7);
    expect(s.phase).toBe('running');
  });

  it('runs a 1000 Hz board twice per step, with fresh samples flagged once', () => {
    let ticks = 0;
    let fixes = 0;
    const dts = new Set<number>();
    const f = new Flight({
      build: placePart(delivery, 'fc-h743', 'fc'),
      firmware: () => ({
        loop: (dt, s) => {
          ticks++;
          dts.add(dt);
          if (s.gps.fresh) fixes++;
        },
      }),
    });
    f.run(BOOT_TIME_S + 0.1);
    ticks = fixes = 0;
    f.run(2);
    expect(ticks).toBe(2000);
    expect([...dts]).toEqual([0.001]);
    expect(fixes).toBeGreaterThanOrEqual(19);
    expect(fixes).toBeLessThanOrEqual(21);
  });

  it('flashing in the air power-cycles the controller but not the drone', () => {
    const f = new Flight({ build: quad, firmware: hover(15) });
    f.arm().run(6);
    const y = f.session.drone.pos.y;
    const link = new DirectLink(manual, describeHardware(compileDrone(quad), NO_MISSION));
    f.session.flash(link);
    f.run(0.3);
    expect(f.session.armed).toBe(false);
    expect(f.session.drone.pos.y).toBeLessThan(y - 0.2);
    f.run(1);
    expect(f.session.phase).toBe('running');
    expect(f.session.bootCount).toBe(1);
  });

  it('answers through promises give the same flight as direct answers', async () => {
    const wind = { speed: 5, fromDeg: 40, turbulence: 0.7 };
    const base = new Flight({ build: delivery, firmware: hover(8), wind, seed: 9 });
    const inner = new DirectLink(hover(8), describeHardware(compileDrone(delivery), NO_MISSION));
    const slow: FcLink = {
      frame: inner.frame,
      boot: (r, n) => Promise.resolve(inner.boot(r, n)),
      halt: () => inner.halt(),
      tick: () => Promise.resolve(inner.tick()),
    };
    const s = new SimSession({ build: delivery, world: new CollisionWorld(), home: { x: 0, y: 0, z: 0 }, mission: NO_MISSION, seed: 9, wind, link: slow });
    const step = async (n: number): Promise<void> => {
      for (let i = 0; i < n; i++) await s.advance();
    };
    base.arm().run(5);
    await step(600);
    s.sticks.arm = true;
    await step(25 + 2500);
    expect(s.tick).toBe(base.session.tick);
    expect([s.drone.pos.x, s.drone.pos.y, s.drone.pos.z]).toEqual([base.session.drone.pos.x, base.session.drone.pos.y, base.session.drone.pos.z]);
    expect(s.drone.pos.y).toBeGreaterThan(7);
  });
});

describe('delivery', () => {
  const zone = { name: 'Rooftop A', north: 0, east: 0, altM: 12, radiusM: 4 };
  const roof = (): CollisionWorld => {
    const b = new PrimitiveBuilder();
    b.box(0, 6, 0, 8, 6, 8);
    return new CollisionWorld(b.build());
  };
  const drop = (zones: (typeof zone)[]): Flight => {
    const f = new Flight({
      build: delivery, world: roof(), home: { x: 0, y: 12, z: 0 }, mission: { home: { ...zone, name: 'Home' }, zones: zones.map((z) => ({ ...z, altM: z.altM - 12 })) },
      firmware: mission((_, s, rc, nav, api) => {
        if (rc.armed && !nav.airborne && s.timeS < 4) nav.takeoff(3);
        if (s.timeS > 7) api.releasePayload();
      }),
    });
    f.arm().run(12);
    return f;
  };

  it('reports the zone, the miss distance and the touchdown speed', () => {
    const f = drop([zone]);
    expect(of(f, 'released')).toHaveLength(1);
    const d = f.events.find((e) => e.kind === 'delivered');
    expect(d).toBeDefined();
    if (d?.kind !== 'delivered') return;
    expect(d.zone).toBe('Rooftop A');
    expect(d.missM).toBeLessThan(1.5);
    // Three metres of free fall.
    expect(d.speed).toBeGreaterThan(5.5);
    expect(d.speed).toBeLessThan(8);
    expect(f.session.parcel.asleep).toBe(true);
    expect(f.session.parcel.pos.y).toBeGreaterThan(12);
  });

  it('a parcel outside every zone is a miss', () => {
    expect(of(drop([{ ...zone, north: 40 }]), 'missed')).toHaveLength(1);
  });
});

describe('flight record', () => {
  it('writes the true state into the slots', () => {
    const f = new Flight({ build: delivery, firmware: hover(6) });
    f.arm().run(5);
    const { session: s } = f;
    const r = new Float32Array(TEL_STRIDE * 2).fill(-999);
    s.record(r, TEL_STRIDE);
    expect(r.subarray(0, TEL_STRIDE).every((v) => v === -999)).toBe(true);
    const at = (slot: number): number => r[TEL_STRIDE + slot]!;
    expect(at(TEL.pos + 1)).toBeCloseTo(s.drone.pos.y, 4);
    expect(at(TEL.busV)).toBeCloseTo(s.drone.busV, 3);
    expect(at(TEL.pins + 5)).toBeCloseTo(s.pins[5]!, 5);
    expect(at(TEL.armed)).toBe(1);
    expect(FC_PHASES[at(TEL.phase)]).toBe('running');
    expect(at(TEL.load)).toBeCloseTo(1, 0);
    expect(at(TEL.lost)).toBe(0);
    expect(Math.abs(at(TEL.gps + 1) - s.drone.pos.y)).toBeLessThan(4);
    expect(Math.abs(at(TEL.belief + 1) - s.drone.pos.y)).toBeLessThan(1);
    expect(at(TEL.parcel)).toBeNaN();
    expect(r.subarray(TEL_STRIDE).filter((v) => v === -999)).toHaveLength(0);
    s.drone.releasePayload();
    f.run(0.1);
    s.record(r, TEL_STRIDE);
    expect(at(TEL.lost) & LOST_PAYLOAD).toBe(LOST_PAYLOAD);
    expect(at(TEL.lost) & LOST_BATTERY).toBe(0);
    expect(at(TEL.parcel + 1)).toBeLessThan(at(TEL.pos + 1));
  });

  it('keeps the newest records when the ring wraps', () => {
    const ring = new RecordRing(3, 8, RecordRing.allocate(3, 8, true));
    expect([ring.count, ring.first]).toEqual([0, 0]);
    for (let k = 0; k < 21; k++) {
      ring.data.fill(k, ring.offset(ring.count), ring.offset(ring.count) + 3);
      ring.commit();
    }
    expect([ring.count, ring.first]).toEqual([21, 14]);
    for (let k = ring.first; k < ring.count; k++) expect(ring.data[ring.offset(k)]).toBe(k);
    ring.clear();
    expect(ring.count).toBe(0);
  });

  it('two sessions with the same seed write identical records', () => {
    const fly = (): Float32Array => {
      const f = new Flight({ build: getPreset('hex-8').build, firmware: hover(5), wind: { speed: 6, fromDeg: 10, turbulence: 1 }, seed: 77 });
      const out = new Float32Array(TEL_STRIDE * 60);
      let k = 0;
      f.arm().run(6, (s) => {
        if (s.tick % 50 === 0 && k < 60) s.record(out, TEL_STRIDE * k++);
      });
      return out;
    };
    expect(Buffer.compare(Buffer.from(fly().buffer), Buffer.from(fly().buffer))).toBe(0);
  });

  it('allocates only short-lived numbers in the 500 Hz loop', () => {
    const total = (): number => (v8.getHeapStatistics() as unknown as { total_allocated_bytes: number }).total_allocated_bytes;
    const f = new Flight({ build: delivery, firmware: hover(6), wind: { speed: 5, fromDeg: 0, turbulence: 0.5 } });
    const out = new Float32Array(TEL_STRIDE);
    f.arm().run(16, (s) => s.record(out, 0));
    const before = total();
    const n = 5000;
    for (let i = 0; i < n; i++) {
      void f.session.advance();
      f.session.record(out, 0);
    }
    // 5 kB per step is 2.5 MB/s: one scavenge of a fraction of a millisecond every few seconds.
    expect((total() - before) / n).toBeLessThan(5000);
    expect(f.link.frame[IN.time]).toBeGreaterThan(20);
  });
});
