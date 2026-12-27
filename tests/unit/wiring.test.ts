import { describe, expect, it } from 'vitest';
import type { DroneBuild, PadRef } from '../../src/engine/workbench/build.ts';
import { addWire, padKey, parseBuild, removeWire, wireId } from '../../src/engine/workbench/build.ts';
import { solveCircuit } from '../../src/engine/workbench/circuitGraph.ts';
import { PRESETS, getPreset } from '../../src/engine/workbench/presets.ts';
import { allPads, assignMotorPin, signalPad, wiresAt } from '../../src/engine/workbench/wiring.ts';
import { getComponent } from '../../src/engine/catalog/registry.ts';

const pad = (part: string, id: string): PadRef => ({ part, pad: id });
const quad = getPreset('freestyle-5').build;
const pins = (b: DroneBuild): (number | null)[] => solveCircuit(b).motorRoutes.map((r) => r?.pin ?? null);
const move = (b: DroneBuild, motor: number, pin: number): DroneBuild => assignMotorPin(b, solveCircuit(b), motor, pin);
const sorted = (b: DroneBuild): string[] => b.wires.map((w) => w.id).sort();

describe('looking up wires', () => {
  it('finds a wire from both of its ends', () => {
    const [w] = quad.wires;
    expect(wiresAt(quad, w!.a).find((x) => x.wire.id === w!.id)).toMatchObject({ end: 'a', other: w!.b });
    expect(wiresAt(quad, w!.b).find((x) => x.wire.id === w!.id)).toMatchObject({ end: 'b', other: w!.a });
    expect(wiresAt(quad, pad('fc', 'NOPE'))).toEqual([]);
  });

  it.each(PRESETS.map((p) => [p.name, p.build] as const))('%s lists every pad of every part once', (_, build) => {
    const keys = allPads(build).map((p) => padKey(p.ref));
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBe(build.parts.reduce((n, p) => n + getComponent(p.componentId).pads.length, 0));
  });
});

describe('moving a motor to another pin', () => {
  it.each(PRESETS.map((p) => [p.name, p.build] as const))('%s: any two motors trade places and trade back', (_, build) => {
    const n = pins(build).length;
    for (let a = 1; a <= n; a++) {
      for (let b = 1; b <= n; b++) {
        if (a === b) continue;
        const swapped = move(build, a, b);
        const want = pins(build);
        want[a - 1] = b;
        want[b - 1] = a;
        expect(pins(swapped)).toEqual(want);
        expect(swapped.wires.length).toBe(build.wires.length);
        expect(sorted(move(swapped, a, a))).toEqual(sorted(build));
      }
    }
  });

  it('uses a free pin without touching the other motors', () => {
    const b = move(quad, 2, 6);
    expect(pins(b)).toEqual([1, 6, 3, 4]);
    expect(b.wires.length).toBe(quad.wires.length);
  });

  it('does nothing when the motor is already there', () => {
    expect(move(quad, 3, 3)).toBe(quad);
  });

  it('follows the phase leads, not the numbers printed on the board', () => {
    // Motors 1 and 2 swapped at the ESC outputs: motor 1 now listens to channel 2.
    let b = quad;
    for (const [m, out] of [[1, 'OUT1'], [2, 'OUT2']] as const) b = removeWire(b, wireId(pad(`motor:${m}`, 'PH'), pad('esc:stack', out)));
    b = addWire(addWire(b, pad('motor:1', 'PH'), pad('esc:stack', 'OUT2')), pad('motor:2', 'PH'), pad('esc:stack', 'OUT1'));
    expect(signalPad(solveCircuit(b), 1)).toEqual(pad('esc:stack', 'S2'));
    expect(pins(b).slice(0, 2)).toEqual([2, 1]);
    expect(pins(move(b, 1, 1)).slice(0, 2)).toEqual([1, 2]);
  });

  it('a motor without a signal wire joins the pin and the check says so', () => {
    const b = removeWire(quad, wireId(pad('fc', 'M1'), pad('esc:stack', 'S1')));
    expect(solveCircuit(b).issues.map((i) => i.code)).toContain('ESC_NO_SIGNAL');
    const both = move(b, 1, 3);
    expect(pins(both)).toEqual([3, 2, 3, 4]);
    expect(solveCircuit(both).issues.map((i) => i.code)).toContain('PIN_SHARED');
  });

  it('cannot move a motor that hangs on no ESC', () => {
    const b = removeWire(quad, wireId(pad('motor:1', 'PH'), pad('esc:stack', 'OUT1')));
    expect(signalPad(solveCircuit(b), 1)).toBeNull();
    expect(move(b, 1, 3)).toBe(b);
  });

  it('survives saving and loading', () => {
    const b = move(quad, 1, 3);
    const back = parseBuild(JSON.stringify(b));
    expect(back.problems).toEqual([]);
    expect(pins(back.build!)).toEqual([3, 2, 1, 4]);
  });
});

describe('one fault, one diagnosis', () => {
  it.each(PRESETS.map((p) => [p.name, p.build] as const))('%s: a shorted pack is not reported as an open video link', (_, build) => {
    const c = solveCircuit(addWire(build, pad('fc', 'VBAT'), pad('fc', 'GND')));
    expect(c.shorted).toBe(true);
    expect(c.video.live).toBe(false);
    expect(c.video.osd).toBe(false);
    expect(c.issues.map((i) => i.code)).toEqual(['SHORT_VBAT_GND']);
  });

  it('an unpowered flight controller takes the picture with it, but the video wires are fine', () => {
    let b = quad;
    for (const w of wiresAt(quad, pad('fc', 'VBAT'))) b = removeWire(b, w.wire.id);
    const c = solveCircuit(b);
    expect(c.powered.fc).toBe(false);
    expect(c.video.live).toBe(false);
    expect(c.issues.map((i) => i.code)).not.toContain('VIDEO_OPEN');
  });
});
