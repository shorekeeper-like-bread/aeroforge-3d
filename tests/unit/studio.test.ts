import { PerspectiveCamera, Vector3 } from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirmwareImage } from '../../src/engine/firmware/compile.ts';
import { fitCamera } from '../../src/engine/renderer/framing.ts';
import type { SimEvent } from '../../src/engine/sim/simSession.ts';
import { getPreset } from '../../src/engine/workbench/presets.ts';
import { removePart } from '../../src/engine/workbench/build.ts';
import { ticks } from '../../src/ui/plot.ts';
import { compile } from '../support/nodeThread.ts';

/** The browser starts the compiler in another way; what it does is the same. */
vi.mock('../../src/app/compiler.ts', () => ({ compile: (name: string, source: string) => compile(source, name) }));

const disk = new Map<string, string>();
let full = false;
vi.stubGlobal('localStorage', {
  getItem: (k: string) => disk.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (full) throw new DOMException('quota', 'QuotaExceededError');
    disk.set(k, v);
  },
});
vi.stubGlobal('window', { setTimeout, clearTimeout, addEventListener: () => {} });

const load = async () => {
  vi.resetModules();
  const [p, f, s] = await Promise.all([import('../../src/app/programs.ts'), import('../../src/app/firmwareStore.ts'), import('../../src/app/serial.ts')]);
  return { ...p, ...f, ...s };
};
const quad = getPreset('freestyle-5').build;
const hex = getPreset('hex-8').build;

beforeEach(() => {
  disk.clear();
  full = false;
});

describe('the files of the editor', () => {
  it('get names that every file system accepts', async () => {
    const { fileName } = await load();
    expect(fileName('My  first program')).toBe('My_first_program.ts');
    expect(fileName('a/b\\c:d*e?"<>|f.TS')).toBe('a_b_c_d_e_f.ts');
    expect(fileName('   ')).toBe('Program.ts');
    expect(fileName('.ts')).toBe('Program.ts');
    expect(fileName('Bay thử số 1')).toBe('Bay_thử_số_1.ts');
    expect(fileName('x'.repeat(500)).length).toBeLessThan(80);
    expect(fileName('a\u0000b\nc')).toBe('a_b_c.ts');
  });

  it('never overwrite each other or a template, and templates can be restored', async () => {
    const { programs, usePrograms, sourceOf, TEMPLATES } = await load();
    expect(programs.create('Test', 'one')).toBe('Test.ts');
    expect(programs.create('Test', 'two\r\nlines')).toBe('Test_2.ts');
    expect(programs.create('01_Blank_Starter', 'three')).toBe('01_Blank_Starter_2.ts');
    expect(sourceOf('Test.ts')).toBe('one');
    expect(sourceOf('Test_2.ts')).toBe('two\nlines');
    const blank = '01_Blank_Starter.ts';
    programs.edit(blank, 'changed');
    expect(sourceOf(blank)).toBe('changed');
    programs.edit(blank, TEMPLATES[blank]!);
    expect(blank in usePrograms.getState().edits).toBe(false);
    programs.open('Test.ts');
    programs.discard('Test.ts');
    expect(usePrograms.getState().open).toBe(blank);
    programs.open('nothing.ts');
    expect(usePrograms.getState().open).toBe(blank);
  });

  it.each(['{', '[]', '{"edits":5}', '{"edits":{"a.ts":5,"b.txt":"x","c.ts":"ok"},"open":"b.txt"}', 'null'])('survive a damaged store: %s', async (text) => {
    disk.set('aeroforge.programs', text);
    const { usePrograms, sourceOf } = await load();
    const { edits, open } = usePrograms.getState();
    expect(Object.values(edits).every((s) => typeof s === 'string')).toBe(true);
    expect(sourceOf(open).length).toBeGreaterThan(100);
  });
});

describe('what is on the flight controller', () => {
  it('suits the drone until the user flashes something else', async () => {
    const { ensureFirmware, flashProgram, programs, recommendedProgram, useFirmware } = await load();
    expect(recommendedProgram(quad)).toMatch(/^04/);
    expect(recommendedProgram(hex)).toMatch(/^03/);
    expect(recommendedProgram(getPreset('lidar-delivery-7').build)).toMatch(/^05/);
    expect(recommendedProgram(removePart(quad, 'gps'))).toMatch(/^02/);

    expect((await ensureFirmware(quad)).name).toMatch(/^04/);
    const first = useFirmware.getState().image;
    expect(await ensureFirmware(quad)).toBe(first);
    expect((await ensureFirmware(hex)).name).toMatch(/^03/);

    const mine = programs.create('mine', 'function loop() {}');
    expect((await flashProgram(mine, hex)).ok).toBe(true);
    expect((await ensureFirmware(quad)).name).toBe('mine.ts');
    // A program that does not compile leaves the old one on the controller.
    programs.edit(mine, 'function loop() {');
    expect((await flashProgram(mine, hex)).ok).toBe(false);
    expect(useFirmware.getState()).toMatchObject({ busy: false, source: 'function loop() {}' });

    // It survives a reload, damage to the store does not matter.
    const again = await load();
    expect((await again.ensureFirmware(quad)).name).toBe('mine.ts');
    disk.set('aeroforge.firmware', '{"image":{"name":"x"}}');
    expect((await (await load()).ensureFirmware(quad)).name).toMatch(/^04/);
  });

  it('works without a place to store it', async () => {
    full = true;
    const { ensureFirmware, flashProgram } = await load();
    expect((await ensureFirmware(quad)).name).toMatch(/^04/);
    expect((await flashProgram('02_Stabilized_Quad_PID.ts', quad)).ok).toBe(true);
    const image: FirmwareImage = await ensureFirmware(quad);
    expect(image.name).toMatch(/^02/);
  });
});

describe('small print', () => {
  it('has a line for every event of the simulation', async () => {
    const { eventLine, ARM_BLOCK } = await load();
    const events: SimEvent[] = [
      { kind: 'armed' }, { kind: 'disarmed' }, { kind: 'halted' }, { kind: 'released' }, { kind: 'boot', count: 3 },
      ...(Object.keys(ARM_BLOCK) as (keyof typeof ARM_BLOCK)[]).map((why) => ({ kind: 'refused', why }) as const),
      ...(['POWER_ON', 'WATCHDOG', 'EXCEPTION', 'BROWNOUT'] as const).map((reason) => ({ kind: 'reset', reason }) as SimEvent),
      ...(['prop', 'arm', 'battery', 'payload', 'esc'] as const).map((what) => ({ kind: 'damage', what, index: 1 }) as const),
      { kind: 'missed', speed: 3 }, { kind: 'delivered', zone: 'Tower', missM: 1.25, speed: 2 },
    ];
    const lines = events.map((e) => eventLine(e).text);
    for (const t of lines) expect(t).toMatch(/^[A-Z].*\w/);
    expect(new Set(lines).size).toBe(lines.length);
  });

  it('puts round numbers on the axes', () => {
    expect(ticks(0, 1.6, 5)).toEqual([0, 0.5, 1, 1.5]);
    expect(ticks(-30, 30, 5)).toEqual([-20, 0, 20]);
    expect(ticks(0, 0, 5)).toEqual([]);
    expect(ticks(NaN, 1, 5)).toEqual([]);
    for (let k = 0; k < 500; k++) {
      const lo = Math.sin(k) * 10 ** (k % 7);
      const hi = lo + Math.abs(Math.cos(k * 1.3)) * 10 ** (k % 5) + 1e-3;
      const t = ticks(lo, hi, 6);
      expect(t.length).toBeLessThanOrEqual(6);
      expect(t.length).toBeGreaterThan(0);
      expect(t.every((x) => x >= lo - 1e-3 * (hi - lo) && x <= hi + 1e-3 * (hi - lo))).toBe(true);
    }
  });

  it('frames a cloud of points as large as the margins allow', () => {
    const camera = new PerspectiveCamera(30, 1.6, 0.01, 50);
    const target = new Vector3();
    for (let k = 0; k < 200; k++) {
      const points = Array.from({ length: 12 }, (_, i) => new Vector3(Math.sin(i * 7 + k), Math.cos(i * 3 + k) * 0.5, Math.sin(i * 1.7 + k * 2) * 0.8));
      const from = new Vector3(Math.sin(k), 0.4 + 0.3 * Math.cos(k), Math.cos(k));
      camera.aspect = 0.6 + (k % 10) * 0.2;
      camera.updateProjectionMatrix();
      fitCamera(camera, points, from, new Vector3(), { side: 0.08, top: 0.1, bottom: 0.2 }, target);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      let [x, top, bottom] = [0, -1, 1];
      for (const p of points) {
        const q = p.clone().project(camera);
        x = Math.max(x, Math.abs(q.x));
        top = Math.max(top, q.y);
        bottom = Math.min(bottom, q.y);
      }
      // Nothing beyond the margins, and at least one pair of edges is touched.
      expect(x).toBeLessThan(0.84 + 1e-6);
      expect(top).toBeLessThan(0.8 + 1e-6);
      expect(bottom).toBeGreaterThan(-0.6 - 1e-6);
      expect(x > 0.84 - 1e-3 || (top > 0.8 - 1e-3 && bottom < -0.6 + 1e-3)).toBe(true);
    }
  });
});
