import { describe, expect, it } from 'vitest';
import type { StickValues } from '../../src/arena/gamepad.ts';
import { Calibration, defaultProfile, parseProfile, readAxis, readPad } from '../../src/arena/gamepad.ts';
import { Pilot, throttleModeFor } from '../../src/arena/pilot.ts';
import { templateImage } from '../support/template.ts';

const DT = 1 / 60;
const run = (p: Pilot, seconds: number): void => {
  for (let i = 0; i < seconds * 60; i++) p.update(DT, null);
};
const zero = (): StickValues => ({ throttle: 0, yaw: 0, pitch: 0, roll: 0 });

describe('throttle that suits a program', () => {
  it('is found from the code, whatever the program is called', async () => {
    for (const name of ['02_Stabilized_Quad_PID', '03_Hexacopter_Fault_Tolerant', '04_Altitude_GPS_Hold', '05_City_Autonomous_LiDAR_Delivery']) expect(throttleModeFor((await templateImage(`${name}.ts`)).code), name).toBe('spring');
    expect(throttleModeFor((await templateImage('01_Blank_Starter.ts')).code)).toBe('stay');
    expect(throttleModeFor('api.writeMotor(1, rc.throttle * 0.8)')).toBe('stay');
    expect(throttleModeFor('climb((rc.throttle * 2 - 1) * 3)')).toBe('spring');
  });
});

describe('keyboard sticks', () => {
  it('keeps the throttle at zero until Q is pressed, then springs to half stick', () => {
    const p = new Pilot();
    run(p, 1);
    expect(p.out.throttle).toBe(0);
    p.press('KeyE');
    run(p, 1);
    p.release('KeyE');
    run(p, 1);
    expect(p.out.throttle).toBe(0);
    p.press('KeyQ');
    run(p, 1);
    expect(p.out.throttle).toBeCloseTo(0.75, 6);
    p.release('KeyQ');
    run(p, 1);
    expect(p.out.throttle).toBeCloseTo(0.5, 6);
    p.cut();
    run(p, 1);
    expect(p.out.throttle).toBe(0);
  });

  it('flies forward with W, turns with the arrows and doubles the travel with Shift', () => {
    const p = new Pilot();
    p.press('KeyW');
    p.press('ArrowRight');
    run(p, 1);
    expect(p.out.pitch).toBeCloseTo(-0.5, 6);
    expect(p.out.yaw).toBeCloseTo(0.5, 6);
    p.full = true;
    run(p, 1);
    expect(p.out.pitch).toBeCloseTo(-1, 6);
  });

  it('moves with W A S D and climbs or sinks with Q and E', () => {
    const after = (code: string): StickValues => {
      const p = new Pilot();
      p.press('KeyQ');
      run(p, 0.5);
      p.release('KeyQ');
      p.press(code);
      run(p, 1);
      return p.out;
    };
    const rest = { throttle: 0.5, yaw: 0, pitch: 0, roll: 0 };
    expect(after('KeyW')).toEqual({ ...rest, pitch: -0.5 });
    expect(after('KeyS')).toEqual({ ...rest, pitch: 0.5 });
    expect(after('KeyA')).toEqual({ ...rest, roll: -0.5 });
    expect(after('KeyD')).toEqual({ ...rest, roll: 0.5 });
    expect(after('ArrowLeft')).toEqual({ ...rest, yaw: -0.5 });
    expect(after('KeyQ')).toEqual({ ...rest, throttle: 0.75 });
    expect(after('KeyE')).toEqual({ ...rest, throttle: 0.25 });
  });

  it('cancels opposite keys and forgets everything when the window loses the keyboard', () => {
    const p = new Pilot();
    p.press('KeyA');
    p.press('KeyD');
    run(p, 1);
    expect(p.out.roll).toBe(0);
    p.release('KeyA');
    run(p, 1);
    expect(p.out.roll).toBeGreaterThan(0.4);
    p.releaseAll();
    run(p, 1);
    expect(p.out.roll).toBe(0);
  });

  it('leaves the throttle where it is in the other mode and never leaves 0 to 1', () => {
    const p = new Pilot();
    p.mode = 'stay';
    p.press('KeyQ');
    run(p, 1);
    const at = p.out.throttle;
    expect(at).toBeGreaterThan(0.15);
    p.release('KeyQ');
    run(p, 2);
    expect(p.out.throttle).toBeCloseTo(at, 9);
    p.press('KeyQ');
    run(p, 20);
    expect(p.out.throttle).toBe(1);
  });

  it('lets an on-screen stick win over keys and gives back control', () => {
    const p = new Pilot();
    p.press('KeyD');
    p.hold('roll', -0.8);
    run(p, 0.5);
    expect(p.out.roll).toBe(-0.8);
    p.hold('roll', null);
    run(p, 1);
    expect(p.out.roll).toBeCloseTo(0.5, 6);
  });
});

describe('gamepads and transmitters', () => {
  it('reads a standard controller: left stick up climbs, right stick up lowers the nose', () => {
    const v = readPad([0, -1, 0, -1], defaultProfile(true), zero());
    expect(v).toEqual({ throttle: 1, yaw: 0, pitch: -1, roll: 0 });
    // At rest: half throttle, everything else centred, noise swallowed.
    expect(readPad([0.05, -0.05, 0.07, 0.01], defaultProfile(true), zero())).toEqual({ throttle: 0.5, yaw: 0, pitch: 0, roll: 0 });
  });

  it('reads a transmitter in AETR order with the throttle at the bottom', () => {
    expect(readPad([0.5, 1, -1, 0], defaultProfile(false), zero())).toMatchObject({ throttle: 0, pitch: -1, yaw: 0 });
  });

  it('is continuous at the edge of the deadband and reaches both ends', () => {
    const m = { axis: 0, min: -0.8, centre: 0.1, max: 0.9, invert: false };
    expect(readAxis(0.1 + 0.8 * 0.0999, m, 0.1)).toBe(0);
    expect(readAxis(0.1 + 0.8 * 0.1001, m, 0.1)).toBeLessThan(0.001);
    expect(readAxis(0.9, m, 0.1)).toBeCloseTo(1, 9);
    expect(readAxis(-0.8, m, 0.1)).toBeCloseTo(-1, 9);
    expect(readAxis(-3, m, 0.1)).toBe(-1);
    for (const bad of [NaN, Infinity, undefined]) expect(readAxis(bad, m, 0.1)).toBe(0);
    expect(readAxis(1, { ...m, max: 0.1 }, 0.1)).toBe(0);
  });

  it('measures the travel and keeps axes nobody moved', () => {
    const start = defaultProfile(true);
    const c = new Calibration([0.03, 0, 0, 0]);
    for (let i = 0; i <= 40; i++) c.feed([0.03 + 0.7 * Math.sin(i), 0, 0, NaN]);
    const p = c.apply(start);
    expect(c.missing(start)).toEqual(['throttle', 'pitch', 'roll']);
    expect(p.axes.yaw.max).toBeGreaterThan(0.7);
    expect(p.axes.yaw.centre).toBeCloseTo(0.03, 9);
    expect(p.axes.pitch).toEqual(start.axes.pitch);
    expect(readAxis(0.03 - 0.7, p.axes.yaw, 0)).toBeCloseTo(-1, 2);
  });

  it('does not take the resting place of a transmitter throttle for its middle', () => {
    const start = defaultProfile(false);
    const c = new Calibration([0, 0, -1, 0]);
    for (const t of [-1, 0, 0.9]) c.feed([0, 0, t, 0]);
    expect(c.apply(start).axes.throttle.centre).toBeCloseTo(-0.05, 9);
  });

  it('refuses damaged profiles from storage', () => {
    expect(parseProfile(JSON.parse(JSON.stringify(defaultProfile(true))))).toEqual(defaultProfile(true));
    for (const bad of [null, 3, {}, { axes: {} }, { ...defaultProfile(true), deadband: 2 }, { ...defaultProfile(true), axes: { ...defaultProfile(true).axes, yaw: { axis: -1 } } }]) expect(parseProfile(bad)).toBeNull();
  });

  it('holds the throttle of a game controller at zero until the stick was pushed up', () => {
    const p = new Pilot();
    const pad = { ...zero(), throttle: 0.5, sprung: true };
    for (let i = 0; i < 60; i++) p.update(DT, pad);
    expect(p.out.throttle).toBe(0);
    p.update(DT, { ...pad, throttle: 0.8 });
    expect(p.out.throttle).toBeCloseTo(0.8, 6);
    for (let i = 0; i < 60; i++) p.update(DT, pad);
    expect(p.out.throttle).toBeCloseTo(0.5, 6);
  });
});
