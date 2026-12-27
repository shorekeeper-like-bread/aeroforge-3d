import { afterEach, describe, expect, it } from 'vitest';
import type { FirmwareImage } from '../../src/engine/firmware/compile.ts';
import type { RigMode } from '../../src/engine/physics/testRig.ts';
import { neutralSticks } from '../../src/engine/physics/radio.ts';
import type { SimCommand, SimNote } from '../../src/engine/sim/simHost.ts';
import { SimHost } from '../../src/engine/sim/simHost.ts';
import { RecordRing, TEL, TEL_STRIDE } from '../../src/engine/sim/telemetry.ts';
import { getPreset } from '../../src/engine/workbench/presets.ts';
import { CALM } from '../support/flight.ts';
import { compileOk, living, nodeThread } from '../support/nodeThread.ts';
import { templateImage } from '../support/template.ts';

const BUILD = getPreset('freestyle-5').build;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

type NoteOf<T extends SimNote['type']> = SimNote & { type: T };

/** The simulation thread as the page sees it: commands in, notes out, real time. */
class Remote {
  readonly notes: SimNote[] = [];
  readonly ring: RecordRing;
  readonly host: SimHost;

  private readonly shared: boolean;
  private readonly buffers: ReturnType<typeof RecordRing.allocate>;

  constructor(shared: boolean) {
    this.shared = shared;
    const buffers = RecordRing.allocate(TEL_STRIDE, 8192, shared);
    this.ring = new RecordRing(TEL_STRIDE, 8192, buffers);
    this.buffers = buffers;
    this.host = new SimHost({
      spawnFirmware: nodeThread,
      post: (n) => {
        this.notes.push(n);
        if (n.type !== 'records') return;
        for (let i = 0; i < n.data.length; i += TEL_STRIDE) {
          this.ring.data.set(n.data.subarray(i, i + TEL_STRIDE), this.ring.offset(this.ring.count));
          this.ring.commit();
        }
      },
    });
  }

  start(image: FirmwareImage, rig: RigMode = 'clamp'): void {
    this.send({ type: 'start', setup: { build: BUILD, image, scene: { kind: 'bench', rig }, seed: 5, wind: CALM, records: this.shared ? { buffers: this.buffers, capacity: 8192 } : null } });
  }

  send(c: SimCommand): void {
    this.host.receive(c);
  }

  of<T extends SimNote['type']>(type: T): NoteOf<T>[] {
    return this.notes.filter((n): n is NoteOf<T> => n.type === type);
  }

  get last(): (slot: number) => number {
    const o = this.ring.offset(this.ring.count - 1);
    return (slot) => this.ring.data[o + slot]!;
  }

  async until(what: string, ok: () => boolean, ms = 6000): Promise<void> {
    const end = performance.now() + ms;
    while (!ok()) {
      if (performance.now() > end) throw new Error(`Waited in vain for: ${what}\n${JSON.stringify(this.notes.filter((n) => n.type !== 'records').slice(-6))}`);
      await sleep(5);
    }
  }
}

const open: Remote[] = [];
const remote = (shared: boolean): Remote => {
  const r = new Remote(shared);
  open.push(r);
  return r;
};

afterEach(async () => {
  for (const r of open.splice(0)) r.host.stop();
  for (let i = 0; i < 100 && living.size > 0; i++) await sleep(10);
  expect(living.size).toBe(0);
});

describe.each([['shared memory', true], ['messages', false]] as const)('simulation host over %s', (_, shared) => {
  it('keeps real time, pauses, and runs in slow motion', async () => {
    const r = remote(shared);
    r.start(await templateImage('02_Stabilized_Quad_PID.ts'));
    expect(r.of('started')).toHaveLength(1);
    await r.until('boot', () => r.last(TEL.phase) === 2);
    const rate = async (ms: number): Promise<number> => {
      const [n, t] = [r.ring.count, performance.now()];
      await sleep(ms);
      return (r.ring.count - n) / ((performance.now() - t) / 1000);
    };
    expect(await rate(400)).toBeGreaterThan(440);
    r.send({ type: 'run', timeScale: 0 });
    await sleep(20);
    expect(await rate(100)).toBe(0);
    r.send({ type: 'run', timeScale: 0.1 });
    const slow = await rate(400);
    expect(slow).toBeGreaterThan(35);
    expect(slow).toBeLessThan(60);
  });

  it('reports a hanging program, reboots, and takes a better one', async () => {
    const r = remote(shared);
    r.start(await compileOk('let n = 0;\nexport function loop() {\n  if (++n > 200) {\n    while (true) {}\n  }\n}'));
    await r.until('a watchdog reset', () => r.of('event').some((e) => e.event.kind === 'reset' && e.event.reason === 'WATCHDOG'));
    await r.until('the second boot', () => r.of('event').filter((e) => e.event.kind === 'boot').length >= 2);
    r.send({ type: 'flash', image: await compileOk('export function init(hw) { }\nexport function loop(dt, s, rc, st, api) { api.log("fine"); }') });
    await r.until('the new program', () => r.of('log').some((l) => l.text === 'fine'));
    expect(r.of('broken')).toEqual([]);
  });

  it('passes a crash on with the line it happened in', async () => {
    const r = remote(shared);
    r.start(await compileOk('let n = 0;\nexport function loop() {\n  if (++n === 50) {\n    const none: number[] = [];\n    none[3]!.toFixed(2);\n  }\n}'));
    await r.until('the crash', () => r.of('crash').length > 0);
    expect(r.of('crash')[0]!.error).toMatchObject({ line: 5 });
    expect(r.of('crash')[0]!.error.message).toMatch(/undefined/);
  });

  it('runs a step test on the seesaw and does not let the pilot interfere', async () => {
    const r = remote(shared);
    r.start(await templateImage('02_Stabilized_Quad_PID.ts'), 'roll');
    r.send({ type: 'run', timeScale: 4 });
    r.send({ type: 'step', plan: { axis: 'roll', input: 'stick', size: 0.5, throttle: 0.5 } });
    const meddle = setInterval(() => r.send({ type: 'sticks', sticks: { ...neutralSticks(), arm: false } }), 5);
    try {
      await r.until('the result', () => r.of('step').length > 0, 8000);
    } finally {
      clearInterval(meddle);
    }
    expect(r.of('step')[0]!.result).toMatchObject({ ok: true, verdict: 'good' });
  });

  it('survives a step test with broken numbers', async () => {
    const r = remote(shared);
    r.start(await templateImage('02_Stabilized_Quad_PID.ts'), 'roll');
    r.send({ type: 'run', timeScale: 4 });
    r.send({ type: 'step', plan: { axis: 'roll', input: 'knock', size: NaN, throttle: Infinity } });
    await r.until('the result', () => r.of('step').length > 0, 8000);
    const { plan } = r.of('step')[0]!.result;
    expect(plan).toMatchObject({ size: 0.05, throttle: 0 });
  });

  it('turns motors from the test page only while disarmed', async () => {
    const r = remote(shared);
    r.start(await templateImage('02_Stabilized_Quad_PID.ts'));
    await r.until('boot', () => r.last(TEL.phase) === 2);
    r.send({ type: 'motors', duty: [0, 0.3, 0, 0] });
    await r.until('motor 2', () => r.last(TEL.rotor + 1) > 200);
    expect(r.last(TEL.rotor)).toBeLessThan(1);
    r.send({ type: 'motors', duty: [NaN, 9, -4] });
    await r.until('full power', () => r.last(TEL.pins + 1) === 1);
    expect(r.last(TEL.pins)).toBe(0);
    expect(r.last(TEL.pins + 2)).toBe(0);
  });
});

describe('simulation host', () => {
  it('stops without a trace, also in the middle of a boot or of a hang', async () => {
    const image = await compileOk('export function loop() { while (true) {} }');
    for (const delay of [0, 3, 40, 900]) {
      const r = remote(true);
      r.start(image);
      await sleep(delay);
      r.send({ type: 'stop' });
      const n = r.notes.length;
      await sleep(30);
      expect(r.notes.length).toBe(n);
    }
  });

  it('says what broke instead of dying silently', () => {
    const r = remote(true);
    const bad = { name: 'x', code: '', map: '' } as unknown as FirmwareImage;
    r.start(bad);
    r.start(bad);
    expect(r.of('broken')[0]?.message).toMatch(/already running/);
  });
});
