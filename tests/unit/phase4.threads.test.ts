import { afterAll, describe, expect, it } from 'vitest';
import { neutralSticks } from '../../src/engine/physics/radio.ts';
import type { SimNote } from '../../src/engine/sim/simHost.ts';
import { TEL } from '../../src/engine/sim/telemetry.ts';
import { getPreset } from '../../src/engine/workbench/presets.ts';
import { compileOk, living } from '../support/nodeThread.ts';
import { closePages, openPage, sleep } from '../support/simPage.ts';

const quad = getPreset('freestyle-5').build;
const isReset = (reason: string) => (n: SimNote): boolean => n.type === 'event' && n.event.kind === 'reset' && n.event.reason === reason;
const IDLE = 'function loop() {}';

const allGone = async (left: number): Promise<void> => {
  for (let i = 0; i < 200 && living.size > left; i++) await sleep(10);
  expect(living.size, 'firmware threads left behind').toBe(left);
};
afterAll(async () => {
  closePages();
  await allGone(0);
});

describe('nonsense from the page', () => {
  it('leaves the simulation standing: NaN, infinity and giants in every command', async () => {
    const p = await openPage(IDLE, quad);
    await p.until('boot', p.running);
    const bad = [NaN, Infinity, -Infinity, 1e300, -1e300];
    for (const x of bad) {
      p.send({ type: 'grab', roll: x, pitch: x, yaw: x });
      p.send({ type: 'grab', roll: 0.3, pitch: x, yaw: 0 });
      p.send({ type: 'motors', duty: [x, x, x, x, x, x, x, x, x, x, x] });
      p.send({ type: 'sticks', sticks: { ...neutralSticks(), throttle: x, roll: x, pitch: x, yaw: x, aux1: x } });
      await sleep(60);
    }
    // NaN stops the clock instead of breaking it.
    p.send({ type: 'run', timeScale: NaN });
    await sleep(40);
    const still = p.ring.count;
    await sleep(60);
    expect(p.ring.count).toBe(still);
    p.send({ type: 'run', timeScale: 1 });
    p.send({ type: 'motors', duty: [] });
    p.send({ type: 'letGo' });
    await p.until('time goes on', () => p.ring.count > still + 200);
    for (let k = p.ring.first; k < p.ring.count; k++) {
      const o = p.ring.offset(k);
      for (const slot of [TEL.pos, TEL.pos + 1, TEL.quat, TEL.quat + 3, TEL.rate, TEL.rc, TEL.rc + 1, TEL.busV, TEL.thrust, TEL.est]) {
        if (!Number.isFinite(p.ring.data[o + slot]!)) throw new Error(`slot ${slot} of record ${k} is ${p.ring.data[o + slot]}`);
      }
      const q = Math.hypot(...p.ring.data.subarray(o + TEL.quat, o + TEL.quat + 4));
      expect(Math.abs(q - 1)).toBeLessThan(1e-5);
    }
    expect(p.count((n) => n.type === 'broken')).toBe(0);
  });

  it('takes a hundred commands between two steps', async () => {
    const p = await openPage(IDLE, quad);
    await p.until('boot', p.running);
    for (let i = 0; i < 100; i++) {
      p.send({ type: 'rig', mode: (['clamp', 'roll', 'pitch', 'tether'] as const)[i % 4]! });
      p.send({ type: 'step', plan: { axis: 'roll', input: 'stick', size: 0.5, throttle: 0.5 } });
      p.send(i % 2 ? { type: 'respawn' } : { type: 'cancelStep' });
    }
    await p.until('boot', () => p.count((n) => n.type === 'event' && n.event.kind === 'boot') > 1 && p.running());
    expect(p.count((n) => n.type === 'broken')).toBe(0);
  });
});

describe.concurrent('programs that attack the supervisor', () => {
  it.each([
    ['an exports getter that never returns', 'Object.defineProperty(module.exports, "init", { enumerable: true, get() { for (;;); } });\nfunction loop() {}'],
    ['an endless loop outside every function', 'let i = 0;\nwhile (i >= 0) i = 1 - i;\nfunction loop() {}'],
    ['an error that can never be read', 'function loop() { const e = new Error(); Object.defineProperty(e, "message", { get() { for (;;); } }); throw e; }'],
    ['a memory hog', 'const heap: number[][] = [];\nfunction loop() { for (;;) heap.push(new Array(100000).fill(1)); }'],
    ['an endless chain of promises next to a hang', 'function loop() { const f = (): Promise<void> => Promise.resolve().then(f); void f(); for (;;); }'],
  ])('%s ends in a watchdog reset, and the next program flies', async (_, source) => {
    const p = await openPage(source, quad);
    await p.until('watchdog', () => p.count(isReset('WATCHDOG')) > 0);
    const before = p.ring.count;
    p.send({ type: 'flash', image: await compileOk(IDLE) });
    await p.until('the better program', () => p.ring.count > before + 400 && p.running());
    expect(p.count((n) => n.type === 'broken')).toBe(0);
  });
});

describe('many lives', () => {
  it('twenty flashes in a row leave one thread', async () => {
    closePages();
    await allGone(0);
    const p = await openPage(IDLE, quad);
    const image = await compileOk('function loop() { }\nconst answer = 42;');
    for (let i = 0; i < 20; i++) {
      p.send({ type: 'flash', image });
      await sleep(i % 3 === 0 ? 30 : 0);
    }
    await p.until('boot', p.running);
    await allGone(1);
  });
});
