import { describe, expect, it } from 'vitest';
import { NO_MISSION, describeHardware } from '../../src/engine/firmware/hardwareInfo.ts';
import { DirectLink, SILENT_HOST } from '../../src/engine/firmware/link.ts';
import { Program } from '../../src/engine/firmware/program.ts';
import { NO_LOOP } from '../../src/engine/firmware/runtime.ts';
import type { FirmwareModule } from '../../src/engine/firmware/runtime.ts';
import { getComponent } from '../../src/engine/catalog/registry.ts';
import { DEG } from '../../src/engine/math/index.ts';
import { compileDrone } from '../../src/engine/physics/droneModel.ts';
import { computeMassProperties } from '../../src/engine/physics/massProperties.ts';
import type { SimSession } from '../../src/engine/sim/simSession.ts';
import type { DroneBuild } from '../../src/engine/workbench/build.ts';
import { addWire, findPart, removeWire } from '../../src/engine/workbench/build.ts';
import { getPreset } from '../../src/engine/workbench/presets.ts';
import { Flight } from '../support/flight.ts';
import { compile, compileOk } from '../support/nodeThread.ts';
import { template } from '../support/template.ts';

const quad = getPreset('freestyle-5').build;
const hex = getPreset('hex-8').build;

/** Passes the throttle stick on to all pins. */
const plain = (): FirmwareModule => ({
  loop: (_dt, _s, rc, _state, api) => {
    for (let pin = 1; pin <= 6; pin++) api.writeMotor(pin, rc.armed ? rc.throttle : 0);
  },
});

const allFinite = (d: SimSession['drone']): boolean =>
  d.pos.isFinite() && d.vel.isFinite() && d.quat.isFinite() && d.omega.isFinite()
  && [d.busV, d.busA, d.usedAh, d.vibration, ...d.rotorSpeed, ...d.thrust, ...d.current, ...d.escTemp].every(Number.isFinite);

describe('programs written by people in a hurry', () => {
  const run = async (source: string): Promise<unknown> => {
    const m = new Program(await compileOk(source)).load();
    return (m.loop as unknown as () => unknown)();
  };

  it('runs functions that were never exported, and still finds the right line', async () => {
    const p = new Program(await compileOk(`
      interface Leg { north: number }
      const route: Leg[] = [];
      function init() {}
      function loop() {
        const next = route[3] as Leg;
        return next.north;
      }`));
    const m = p.load();
    expect(typeof m.init).toBe('function');
    try {
      (m.loop as unknown as () => void)();
      expect.unreachable();
    } catch (e) {
      const seen = p.explain(e);
      expect(seen.line).toBe(7);
      expect(seen.trace[0]!.fn).toBe('loop');
      expect(seen.message).toMatch(/north/);
    }
  });

  it('does not mind names that the loader uses itself', async () => {
    expect(await run('const module = 1, exports = 2, require = 3;\nfunction loop() { return module * 100 + exports * 10 + require; }')).toBe(123);
    expect(await run('export const loop = () => 4;\nconst init = 5;')).toBe(4);
    expect(await run('module.exports = null;\nfunction loop() { return 6; }')).toBe(6);
    expect(await run('Object.freeze(module.exports);\nfunction loop() { return 7; }')).toBe(7);
    expect(await run('function loop() { return 8; } // no line end')).toBe(8);
  });

  it.each([
    ['function loop() {}\nreturn;', 2, /return/i],
    ['function loop() {}\nwith (Math) { }', 2, /with/i],
    ['const x = 010;\nfunction loop() {}', 1, /octal/i],
    ['function loop() {}\nfunction loop() {}', 2, /already been declared/],
    ['function loop() {} /* no end', 1, /\*\//],
    ['function loop() {\n  if (true) {\n}', 3, /end of file/],
    ['function loop() {\r\n  if (true) {\r\n}\r\n', 4, /end of file/],
    ['function loop() {}\nconst s = `no end\n', 3, /string literal/],
    ['function loop() {}\nMath.max(1,', 2, /end of file/],
    ['function loop() {}\nhere:', 2, /end of file/],
    ['function loop() {}\nconst s = "no end\n// a comment', 2, /string literal/],
  ])('finds in the editor what the flight controller could not parse: %s', async (source, line, message) => {
    const r = await compile(source);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors[0]!.line).toBe(line);
    expect(r.errors[0]!.message).toMatch(message);
  });

  it('refuses a program without a loop before it is flashed, or at the latest when it boots', async () => {
    const r = await compile('// my loop() comes later\nexport function init() {}');
    expect(r).toMatchObject({ ok: false, errors: [{ message: NO_LOOP, line: 1 }] });

    const p = new Program(await compileOk('const loop = 5;'));
    const f = new Flight({ build: quad, firmware: p.load }).run(6);
    expect(f.events.filter((e) => e.kind === 'reset')).toHaveLength(5);
    expect(f.session.phase).toBe('halted');
    // A better program brings the controller back.
    f.session.flash(new DirectLink(plain, describeHardware(compileDrone(quad), NO_MISSION), SILENT_HOST));
    f.arm();
    expect(f.session.armed).toBe(true);
  });
});

describe('nobody is surprised by turning propellers', () => {
  it('after flashing with the arm switch on: one refusal, and no motor until the switch was off', () => {
    const f = new Flight({ build: quad, firmware: plain, rig: 'clamp' });
    f.arm().session.sticks.throttle = 0.4;
    f.run(0.5);
    expect(f.session.pins[0]).toBeCloseTo(0.4, 6);
    f.events.length = 0;

    f.session.flash(new DirectLink(plain, describeHardware(compileDrone(quad), NO_MISSION), SILENT_HOST));
    f.run(4, (s) => expect(s.pins.every((p) => p === 0)).toBe(true));
    expect(f.events.filter((e) => e.kind === 'refused')).toEqual([{ kind: 'refused', why: 'SWITCH' }]);
    expect(f.events.some((e) => e.kind === 'armed')).toBe(false);

    f.session.sticks.throttle = 0;
    f.session.sticks.arm = false;
    f.run(0.2);
    f.session.sticks.arm = true;
    f.run(0.2);
    expect(f.session.armed).toBe(true);
  });

  it('a tested motor stops for good when the controller restarts, for whatever reason', () => {
    let hang = false;
    const f = new Flight({ build: quad, rig: 'clamp', firmware: () => ({ loop: () => { if (hang) throw new Error('boom'); } }) }).run(1);
    const spin = (): void => {
      f.session.motorTest.fill(0.5, 0, 4);
      f.run(0.5);
      expect(f.session.drone.rotorSpeed[0]).toBeGreaterThan(500);
    };
    spin();
    hang = true;
    f.run(0.01);
    hang = false;
    f.run(3);
    expect(f.session.phase).toBe('running');
    expect(f.session.drone.rotorSpeed[0]).toBeLessThan(5);

    spin();
    f.session.sticks.arm = true;
    f.run(0.1);
    f.session.sticks.arm = false;
    f.run(2);
    expect(f.session.pins.every((p) => p === 0)).toBe(true);

    spin();
    f.session.setRig('tether');
    f.run(2);
    expect(f.session.pins.every((p) => p === 0)).toBe(true);
  });

  it('a flat battery browns out once, instead of flapping for ever between full power and reset', () => {
    const f = new Flight({ build: quad, firmware: plain, rig: 'clamp' }).run(1);
    const { drone } = f.session;
    drone.usedAh = (drone.model.battery!.capacityMah / 1000) * 0.995;
    f.session.motorTest.fill(1, 0, 4);
    f.run(8);
    const resets = f.events.filter((e) => e.kind === 'reset');
    expect(resets.length).toBeLessThanOrEqual(1);
    expect(allFinite(drone)).toBe(true);
  });
});

describe('a minute at full power on the clamp', () => {
  it.each(['freestyle-5', 'hex-8'])('%s empties its battery without a single wrong number', (id) => {
    const f = new Flight({ build: getPreset(id).build, firmware: plain, rig: 'clamp' }).run(1);
    const { drone } = f.session;
    f.session.motorTest.fill(1);
    let lastV = Infinity;
    let hottest = 0;
    f.run(60, (s) => {
      if (s.tick % 500 === 0) {
        expect(allFinite(s.drone)).toBe(true);
        // The voltage only ever falls while the load stays on.
        if (s.motorTest[0] === 1) expect(s.drone.busV).toBeLessThan(lastV + 0.5);
        lastV = s.drone.busV;
      }
      hottest = Math.max(hottest, ...s.drone.escTemp);
    });
    expect(drone.nanTrips).toBe(0);
    expect(hottest).toBeGreaterThan(40);
    expect(hottest).toBeLessThan(151);
    expect(drone.usedAh).toBeGreaterThan(0.3);
    expect(drone.pos.y).toBeGreaterThan(1);
  });
});

describe('what breaks together', () => {
  const gone = (...ids: string[]) => ({ detached: new Set(ids), payloadReleased: false });

  it('a broken arm takes its ESC along, and stops the motor that this ESC was feeding', () => {
    // Somebody crossed two motor leads: ESC 1 drives motor 2 and the other way round.
    const cross = (b: DroneBuild): DroneBuild => {
      const lead = (n: number) => b.wires.find((w) => w.id.includes(`motor:${n}.`))!;
      const [one, two] = [lead(1), lead(2)];
      const escOf = (w: typeof one) => (w.a.part.startsWith('esc') ? w.a : w.b);
      const motorOf = (w: typeof one) => (w.a.part.startsWith('motor') ? w.a : w.b);
      const bare = removeWire(removeWire(b, one.id), two.id);
      return addWire(addWire(bare, escOf(two), motorOf(one)), escOf(one), motorOf(two));
    };
    const build = cross(hex);
    const whole = compileDrone(build);
    expect(whole.circuit.motorRoutes[1]!.esc).toBe('esc:1');
    const hurt = compileDrone(build, gone('motor:1', 'prop:1', 'esc:1'));
    expect(hurt.sites[1]!.hasMotor).toBe(true);
    expect(hurt.sites[1]!.rotor).toBeNull();
    expect(hurt.sites[2]!.rotor).not.toBeNull();
    const weight = ['motor:1', 'prop:1', 'esc:1'].reduce((m, id) => m + getComponent(findPart(build, id)!.componentId).massG / 1000, 0);
    expect(whole.mass - hurt.mass).toBeCloseTo(weight, 9);
  });

  it('the airframe that comes out of a crash weighs what is left on it', () => {
    const f = new Flight({ build: hex, firmware: plain }).run(1);
    const { drone } = f.session;
    // On its side into the ground at 25 m/s: at least one arm goes.
    drone.pos.y = 3;
    drone.quat.setEulerFrd(90 * DEG, 0, 0);
    drone.vel.set(0, -25, 0);
    f.run(2);
    const arms = f.events.flatMap((e) => (e.kind === 'damage' && e.what === 'arm' ? [e.index + 1] : []));
    expect(arms.length).toBeGreaterThan(0);
    const { detached } = drone.model.losses;
    for (const n of arms) for (const id of [`motor:${n}`, `prop:${n}`, `esc:${n}`]) expect(detached.has(id)).toBe(true);
    expect(drone.model.mass).toBeCloseTo(computeMassProperties(hex, drone.model.losses).mass, 12);
    expect(drone.nanTrips).toBe(0);
    expect(allFinite(drone)).toBe(true);
  });

  it('comes back from poisoned numbers in every state variable', () => {
    const f = new Flight({ build: quad, firmware: plain }).run(1);
    const { drone } = f.session;
    const poison: (() => void)[] = [
      () => { drone.usedAh = NaN; }, () => { drone.vel.x = NaN; }, () => { drone.omega.y = Infinity; }, () => { drone.rotorSpeed[2] = NaN; },
      () => { drone.escTemp[1] = NaN; }, () => { drone.propDamage[0] = NaN; }, () => { drone.quat.w = NaN; }, () => { drone.busV = NaN; },
    ];
    for (const spoil of poison) {
      f.session.respawn();
      f.session.motorTest.fill(0);
      f.run(1);
      spoil();
      f.run(0.1);
      drone.vel.x = NaN;
      f.run(0.1);
      expect(allFinite(drone), spoil.toString()).toBe(true);
      expect(drone.soc).toBeGreaterThan(0.9);
    }
  });
});

describe('templates on stands they were not made for', () => {
  it.each(['01_Blank_Starter.ts', '02_Stabilized_Quad_PID.ts', '04_Altitude_GPS_Hold.ts'])('%s survives a hand that shakes the drone', async (name) => {
    const f = new Flight({ build: quad, firmware: await template(name), rig: 'tether' }).arm();
    f.session.sticks.throttle = 0.5;
    f.run(6, (s) => {
      if (s.tick % 100 === 0) s.grab(Math.sin(s.tick) * 3, Math.cos(s.tick * 1.7) * 3, s.tick);
      if (s.tick % 700 === 0) s.letGo();
    });
    expect(f.events.filter((e) => e.kind === 'reset')).toEqual([]);
    expect(allFinite(f.session.drone)).toBe(true);
    expect(f.session.drone.nanTrips).toBe(0);
  });
});
