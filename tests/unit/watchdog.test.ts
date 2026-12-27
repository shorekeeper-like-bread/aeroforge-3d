import { afterEach, describe, expect, it } from 'vitest';
import type { FirmwareError } from '../../src/engine/firmware/program.ts';
import { Program } from '../../src/engine/firmware/program.ts';
import { NO_MISSION, describeHardware } from '../../src/engine/firmware/hardwareInfo.ts';
import type { FirmwareMode } from '../../src/engine/firmware/runtime.ts';
import { WorkerLink } from '../../src/engine/firmware/workerLink.ts';
import { compileDrone } from '../../src/engine/physics/droneModel.ts';
import { CollisionWorld } from '../../src/engine/physics/world.ts';
import type { SimEvent } from '../../src/engine/sim/simSession.ts';
import { BOOT_TIME_S, SimSession } from '../../src/engine/sim/simSession.ts';
import { getPreset } from '../../src/engine/workbench/presets.ts';
import { CALM } from '../support/flight.ts';
import { compile, compileOk, living, nodeThread } from '../support/nodeThread.ts';

const BUILD = getPreset('freestyle-5').build;
const HW = describeHardware(compileDrone(BUILD));

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The product's way of running firmware: compiled, in its own thread, supervised by the simulation. */
class Threaded {
  readonly events: SimEvent[] = [];
  readonly logs: string[] = [];
  readonly crashes: FirmwareError[] = [];
  readonly modes: FirmwareMode[] = [];
  readonly session: SimSession;
  readonly link: WorkerLink;

  private constructor(link: (host: Threaded) => WorkerLink) {
    this.link = link(this);
    this.session = new SimSession({
      build: BUILD, world: new CollisionWorld(), home: { x: 0, y: 0, z: 0 }, mission: NO_MISSION, seed: 3, wind: CALM, link: this.link,
    });
    this.session.onEvent = (e) => this.events.push(e);
  }

  static async start(source: string, shared: boolean): Promise<Threaded> {
    const image = await compileOk(source);
    return new Threaded((t) => new WorkerLink({
      image, hw: HW, spawn: nodeThread, shared, bootTimeoutMs: 100,
      host: {
        log: (_, x) => t.logs.push(x), warn: (_, x) => t.logs.push(`! ${x}`), plotName: () => {},
        mode: (m) => t.modes.push(m), crash: (_, e) => t.crashes.push(e),
      },
    }));
  }

  async run(seconds: number, each?: (s: SimSession) => void): Promise<void> {
    const n = Math.round(seconds / 0.002);
    for (let i = 0; i < n; i++) {
      const p = this.session.advance();
      if (p) await p;
      each?.(this.session);
      // The simulation thread looks at its messages now and then.
      if (i % 20 === 19) await sleep(0);
    }
  }

  async arm(): Promise<void> {
    await this.run(1);
    this.session.sticks.arm = true;
    await this.run(0.1);
    expect(this.session.armed).toBe(true);
  }

  resets(): string[] {
    return this.events.flatMap((e) => (e.kind === 'reset' ? [e.reason] : []));
  }
}

/** Enough of a stabilizer to climb straight up: rate damping and a constant throttle. */
const CLIMB = `
const X = [-1, -1, 1, 1], Y = [1, 1, -1, -1], Z = [-1, 1, 1, -1];
const FRONT = [-1, 1, -1, 1];
function fly(s: Sensors, api: FcApi, u: number): void {
  for (let i = 0; i < 4; i++) {
    const roll = -Y[i]! * -s.imu.gx * 0.02;
    api.writeMotor(i + 1, u + roll - FRONT[i]! * s.imu.gy * 0.02 - Z[i]! * s.imu.gz * 0.02);
  }
}
`;

let current: Threaded | null = null;
const start = async (source: string, shared = true): Promise<Threaded> => (current = await Threaded.start(source, shared));

afterEach(async () => {
  current?.link.dispose();
  current = null;
  for (let i = 0; i < 100 && living.size > 0; i++) await sleep(10);
  expect(living.size, 'firmware threads left behind').toBe(0);
});

describe.each([['shared memory', true], ['posted frames', false]] as const)('watchdog over %s', (_, shared) => {
  it('catches an endless loop in mid-air, drops the motors and boots the program again', async () => {
    const t = await start(`${CLIMB}
      export function loop(dt: number, s: Sensors, rc: RcInput, state: FcState, api: FcApi) {
        if (state.bootCount === 1 && rc.armed && state.uptimeS > 1.6) {
          api.log('last words');
          while (true) {}
        }
        fly(s, api, rc.armed ? 0.5 : 0);
      }`, shared);
    await t.arm();
    let hungAt = 0;
    let silent = 0;
    let climbing = 0;
    let after = 0;
    const began = performance.now();
    await t.run(2.6, (s) => {
      if (!hungAt && t.resets().length > 0) {
        hungAt = s.time;
        climbing = s.drone.vel.y;
        expect(performance.now() - began).toBeLessThan(6000);
        expect(s.drone.pos.y).toBeGreaterThan(1);
      }
      if (hungAt && s.phase !== 'running') {
        silent++;
        after = s.drone.vel.y;
        for (let i = 0; i < 8; i++) expect(s.pins[i]).toBe(0);
      }
    });
    expect(t.resets()).toEqual(['WATCHDOG']);
    expect(silent * 0.002).toBeCloseTo(BOOT_TIME_S, 1);
    // Without thrust the drone lost at least g × 0.75 s of its climb.
    expect(climbing - after).toBeGreaterThan(7);
    expect(t.logs).toContain('last words');
    expect(t.session.phase).toBe('running');
    expect(t.session.bootCount).toBe(2);
    // The arm switch was never touched: the motors come back by themselves.
    expect(t.session.armed).toBe(true);
    expect(t.session.pins[0]).toBeGreaterThan(0.3);
    expect(t.session.drone.nanTrips).toBe(0);
  });

  it('gives up on a program that hangs at every start', async () => {
    const t = await start('while (true) {}\nexport function loop() {}', shared);
    await t.run(5);
    expect(t.resets()).toEqual(Array.from({ length: 5 }, () => 'WATCHDOG'));
    expect(t.session.phase).toBe('halted');
    expect(t.events.filter((e) => e.kind === 'halted')).toHaveLength(1);
  });

  it('reports an exception with the line of the TypeScript source and stays recoverable', async () => {
    const t = await start([
      'interface Mixer { readonly gain: number }',          // 1
      'type Table = Record<string, Mixer>;',                // 2
      '',                                                   // 3
      '/* types and comments vanish in the compiler */',    // 4
      'const table = {} as Table;',                         // 5
      'function mix(name: string): number {',               // 6
      '  return table[name]!.gain;',                        // 7
      '}',                                                  // 8
      'export function loop(dt: number, s: Sensors, rc: RcInput, state: FcState, api: FcApi): void {', // 9
      '  if (state.bootCount < 3 && state.uptimeS > 1.1) mix("m1");', // 10
      '  api.writeMotor(1, 0.1);',                          // 11
      '}',
    ].join('\n'), shared);
    await t.run(6);
    expect(t.resets()).toEqual(['EXCEPTION', 'EXCEPTION']);
    expect(t.crashes).toHaveLength(2);
    const [e] = t.crashes;
    expect(e!.message).toMatch(/TypeError: Cannot read properties of undefined \(reading 'gain'\)/);
    expect(e!.line).toBe(7);
    expect(e!.trace.map((x) => [x.fn, x.line])).toEqual([['mix', 7], ['loop', 10]]);
    expect(t.session.phase).toBe('running');
    expect(t.session.bootCount).toBe(3);
  });

  it('starts no new thread for a tick that was in flight when the link was closed', async () => {
    const t = await start('export function loop() {}', shared);
    await t.arm();
    const flying = t.session.advance();
    t.link.dispose();
    await flying;
    // The simulation takes the lost answer for a crash and goes on for a moment before it is stopped as well.
    await t.run(1);
    await sleep(50);
    expect(living.size).toBe(0);
    expect(t.link.boot('POWER_ON', 1)).toBe('error');
    expect(living.size).toBe(0);
  });

  it('starts every life in a clean thread', async () => {
    const t = await start(`
      const w = globalThis as unknown as { left?: number };
      Array.prototype.fill = () => { throw new Error('polluted'); };
      export function init() {
        if (w.left !== undefined) throw new Error('globals survived');
        w.left = 1;
      }
      let ticks = 0;
      export function loop(dt: number, s: Sensors, rc: RcInput, state: FcState, api: FcApi) {
        ticks++;
        if (state.bootCount === 1) state.backup[0] = 42;
        if (state.bootCount === 2) api.log('second life', ticks, state.backup[0], state.resetReason);
        if (state.bootCount === 1 && ticks === 600) throw 'done';
        if (state.bootCount === 2 && ticks === 1) api.setLed(0xff0000);
      }`, shared);
    await t.run(3.2);
    expect(t.crashes.map((c) => c.message)).toEqual(['Thrown value: done']);
    expect(t.logs[0]).toBe('second life 1 42 EXCEPTION');
    expect(t.session.phase).toBe('running');
  });
});

describe('budget', () => {
  it('resets a loop that is always slower than the board allows, not one that hiccups once', async () => {
    const busy = (ms: number) => `{ const until = Date.now() + ${ms}; let x = 0; while (Date.now() < until) x += Math.sqrt(x + 1); }`;
    const hiccup = await start(`let n = 0; export function loop() { if (++n % 200 === 0) ${busy(12)} }`);
    await hiccup.run(2.5);
    expect(hiccup.resets()).toEqual([]);
    hiccup.link.dispose();
    const slow = await start(`let n = 0; export function loop() { if (++n > 700) ${busy(12)} }`);
    await slow.run(2.3);
    expect(slow.resets()).toEqual(['WATCHDOG']);
    expect(slow.crashes).toEqual([]);
  });
});

describe('sandbox', () => {
  const probe = async (body: string): Promise<string[]> => {
    const t = await start(`export function init() {}\nexport function loop(dt: number, s: Sensors, rc: RcInput, state: FcState, api: FcApi) {\n if (state.uptimeS > 0.0021) return;\n const g = globalThis as unknown as Record<string, unknown>;\n${body}\n}`);
    await t.run(1);
    return [...t.logs, ...t.crashes.map((c) => c.message)];
  };

  it('leaves nothing but the language', async () => {
    expect(await probe(`
      const seen: string[] = [];
      for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'indexedDB', 'caches', 'BroadcastChannel', 'Worker',
        'SharedWorker', 'navigator', 'postMessage', 'close', 'setTimeout', 'setInterval', 'queueMicrotask', 'MessageChannel', 'process', 'require', 'Buffer',
        'performance', 'location', 'self', 'WebAssembly', 'SharedArrayBuffer', 'console', 'crypto', 'structuredClone', 'module', 'global']) if (g[k] !== undefined) seen.push(k);
      api.log('seen', seen.join());
      const all: string[] = [];
      for (let o: object | null = globalThis; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) all.push(...Object.getOwnPropertyNames(o));
      api.log('odd', all.filter((k) => !/^[A-Z]|^(parse|is|decode|encode|eval|globalThis|undefined)/.test(k)).join());
      api.log('maths', Math.round(Math.hypot(3, 4)), new Float64Array(2).length, [3, 1, 2].sort().join(''));
    `)).toEqual(['seen ', 'odd ', 'maths 5 2 123']);
  });

  it('never turns text into code', async () => {
    expect(await probe(`
      const tries: [string, () => unknown][] = [
        ['eval', () => (0, g.eval as (s: string) => unknown)('1')],
        ['Function', () => (g.Function as FunctionConstructor)('return 1')()],
        ['constructor', () => ((() => {}).constructor as FunctionConstructor)('return import("x")')()],
        ['async', () => ((async () => {}).constructor as FunctionConstructor)('return import("x")')()],
        ['generator', () => ((function* () {}).constructor as FunctionConstructor)('return 1')()],
      ];
      for (const [name, f] of tries) {
        try { api.log(name, 'worked', f()); } catch (e) { api.log(name, (e as Error).name); }
      }
      api.log('is a function', loop instanceof Function);
    `)).toEqual(['eval EvalError', 'Function EvalError', 'constructor EvalError', 'async EvalError', 'generator EvalError', 'is a function true']);
  });

  it('explains imports instead of loading them', async () => {
    const t = await start('import fs from "node:fs";\nexport function loop() { fs.readFileSync("x"); }');
    await t.run(0.8);
    expect(t.crashes[0]).toMatchObject({ message: 'Error: Imports are not available on the flight controller (tried to load "node:fs").', line: 1 });
    t.link.dispose();
    const d = await start('export function loop(dt: number, s: Sensors, rc: RcInput, st: FcState, api: FcApi) { void import("https://example.com/x.js"); api.setLed(1); }');
    await d.run(0.9);
    expect(d.session.phase).toBe('running');
  });
});

describe('compiler', () => {
  it('points at syntax errors, also behind letters of several bytes', async () => {
    const r = await compile('const a = 1;\n/* đường bay */ const b = = 2;\nexport function loop() {}');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors[0]).toMatchObject({ message: 'Unexpected "="', line: 2, column: 27, length: 1 });
    }
  });

  it('lists several mistakes at once where the parser can go on', async () => {
    const r = await compile('const a = 1;\nconst a = 2;\nlet b = 1;\nlet b = 2;\nexport function loop() { await 1; }');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.line)).toEqual([2, 4, 5]);
  });

  it('refuses giant files', async () => {
    const r = await compile(`export const x = "${'a'.repeat(400_001)}";`);
    expect(r.ok).toBe(false);
  });

  it('maps errors of any depth to the right line and survives hostile throws', async () => {
    const lines = Array.from({ length: 120 }, (_, i) => (i % 3 === 0 ? `type T${i} = { a: number };` : `const v${i}: number = ${i};`));
    lines.push('export function loop() {', '  const f = (x: number): number => {', '    if (x > 2) throw new RangeError(`too much: ${x}`);', '    return f(x + 1);', '  };', '  f(0);', '}');
    const p = new Program(await compileOk(lines.join('\n')));
    const m = p.load();
    try {
      m.loop!(0, {} as Sensors, {} as RcInput, {} as FcState, {} as FcApi);
      expect.unreachable();
    } catch (e) {
      const x = p.explain(e);
      expect(x.message).toBe('RangeError: too much: 3');
      expect(x.line).toBe(123);
      expect(x.trace.map((s) => s.line)).toEqual([123, 124, 124, 124, 126]);
    }
    expect(p.explain(null).message).toBe('Thrown value: null');
    expect(p.explain({ a: 1 }).message).toBe('Thrown value: {"a":1}');
    expect(p.explain(Symbol('x')).message).toBe('Thrown value: Symbol(x)');
    const nasty = new Error('x');
    Object.defineProperty(nasty, 'message', { get: () => { throw new Error('gotcha'); } });
    expect(p.explain(nasty).message).toBe('The program threw something that cannot be shown.');
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(p.explain(loop).message).toBe('The program threw something that cannot be shown.');
  });
});
