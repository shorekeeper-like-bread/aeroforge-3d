import type { CDPSession, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { TEL } from '../../src/engine/sim/telemetry.ts';
import { HOME, expect, test } from './studio.ts';

/** The whole studio in a real browser with WebGL, run on the production build. Every test starts with empty storage. */

const noise: string[] = [];

test.beforeEach(({ page }) => {
  noise.length = 0;
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') noise.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => noise.push(`exception: ${e.stack ?? e.message}`));
});

// Shader errors, failed requests and exceptions all end up here.
test.afterEach(() => expect(noise).toEqual([]));

const tab = (page: Page, name: 'workbench' | 'firmware' | 'arena') => page.locator(`#tab-${name}`);
const records = (page: Page): Promise<number> => page.evaluate(() => window.__aeroforge!.ring?.count ?? 0);
const stats = (page: Page) => page.evaluate(() => ({ ...window.__aeroforge!.render }));
/** Values of the newest record. */
const newest = (page: Page, slots: number[]): Promise<number[]> => page.evaluate((s) => {
  const ring = window.__aeroforge!.ring!;
  const o = ring.offset(ring.count - 1);
  return s.map((i) => ring.data[o + i]!);
}, slots);
/** Largest value of a slot since a record. */
const highest = (page: Page, slot: number, since: number): Promise<number> => page.evaluate(([s, from]) => {
  const ring = window.__aeroforge!.ring!;
  let top = -Infinity;
  for (let k = Math.max(from!, ring.first); k < ring.count; k++) top = Math.max(top, ring.data[ring.offset(k) + s!]!);
  return top;
}, [slot, since]);

const openArena = async (page: Page): Promise<void> => {
  await tab(page, 'arena').click();
  await expect.poll(() => records(page), { timeout: 60_000 }).toBeGreaterThan(400);
};

const preset = async (page: Page, name: RegExp): Promise<void> => {
  await page.goto(HOME);
  await expect(page.getByTestId('hud')).toBeVisible();
  await page.getByRole('button', { name }).first().click();
};

/** Opens a program file and puts it on the flight controller. */
const flash = async (page: Page, name: string, source: string): Promise<void> => {
  await page.getByTestId('open-program').setInputFiles({ name: `${name}.ts`, mimeType: 'text/plain', buffer: Buffer.from(source) });
  // Reading the file takes a moment. Before that, the button would flash the old program.
  await expect(page.getByTestId('program').locator('option:checked')).toHaveText(new RegExp(name));
  await page.getByTestId('flash').click();
  await expect(page.getByTestId('flash-state')).toHaveText('This program is on the flight controller');
};

/** How many different colours the pixels of an element have. An empty picture has one. */
const colours = async (page: Page, target: ReturnType<Page['locator']>): Promise<number> => {
  const png = (await target.screenshot()).toString('base64');
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = new OffscreenCanvas(image.width, image.height);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const { data: px } = ctx.getImageData(0, 0, image.width, image.height);
    const seen = new Set<number>();
    for (let i = 0; i < px.length; i += 4) seen.add((px[i]! << 16) | (px[i + 1]! << 8) | px[i + 2]!);
    return seen.size;
  }, png);
};

test('speaks Vietnamese and keeps the choice', async ({ page }) => {
  await page.goto(HOME);
  await expect(tab(page, 'arena')).toHaveText('Flight arena');
  const choice = page.getByTestId('language');
  await choice.selectOption('vi');
  await expect(tab(page, 'arena')).toHaveText('Bay thử');
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  await page.reload();
  await expect(tab(page, 'arena')).toHaveText('Bay thử');
  await openArena(page);
  await page.getByTestId('language').selectOption('en');
  await expect(tab(page, 'arena')).toHaveText('Flight arena');
});

test('all three workspaces draw without a console or shader error', async ({ page }) => {
  await page.goto(HOME);
  await expect(page.getByTestId('hud')).toBeVisible();
  await expect.poll(async () => (await stats(page)).calls).toBeGreaterThan(5);
  expect(await colours(page, page.getByTestId('bench-view'))).toBeGreaterThan(500);

  await tab(page, 'firmware').click();
  await expect(page.getByTestId('editor')).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
  await expect.poll(() => records(page), { timeout: 60_000 }).toBeGreaterThan(400);
  expect(await colours(page, page.getByTestId('stand-view'))).toBeGreaterThan(300);

  await openArena(page);
  const view = page.getByTestId('arena-view');
  expect(await colours(page, view)).toBeGreaterThan(2000);
  // Every camera, and every pass that only runs in some weather or at night.
  await page.locator('#arena-air').click();
  await page.getByRole('slider', { name: 'Rain' }).fill('1');
  await page.getByRole('slider', { name: 'Time of day' }).fill('22');
  await page.locator('#arena-view').click();
  for (const camera of ['Free', 'FPV', 'Split', 'Chase']) {
    await page.getByRole('radio', { name: camera, exact: true }).check({ force: true });
    const { frames } = await stats(page);
    await expect.poll(async () => (await stats(page)).frames).toBeGreaterThan(frames + 5);
    expect((await stats(page)).calls, camera).toBeLessThan(150);
    expect(await colours(page, view), camera).toBeGreaterThan(1000);
  }
});

test('build, rewire, flash and fly a drone', async ({ page }) => {
  await preset(page, /5" Freestyle Quad/);
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  const figures = () => page.evaluate(() => ({ mass: window.__aeroforge!.analysis.model.mass, build: window.__aeroforge!.build }));
  const before = await figures();

  // Another battery, pushed towards the tail.
  await inspector.getByRole('button', { name: /6S/ }).first().click();
  const packs = inspector.getByRole('combobox', { name: 'Battery' });
  const other = (await packs.locator('option').evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))).find((v) => v !== before.build.parts.find((p) => p.socketId === 'battery')!.componentId && /6s/.test(v))!;
  await packs.selectOption(other);
  await inspector.getByRole('slider', { name: 'Position on the rail' }).fill('8');
  // The signal wires of motors 1 and 2 are swapped.
  await page.keyboard.press('Escape');
  await page.getByRole('radio', { name: 'Wire', exact: true }).check({ force: true });
  await page.getByLabel('FC pin of motor 1').selectOption('2');
  await page.getByLabel('FC pin of motor 2').selectOption('1');
  const after = await figures();
  const battery = after.build.parts.find((p) => p.socketId === 'battery')!;
  expect(battery.componentId).toBe(other);
  expect(battery.config?.slideM).toBeCloseTo(0.008, 6);
  expect(after.mass).not.toBeCloseTo(before.mass, 3);
  const pins = () => page.evaluate(() => window.__aeroforge!.analysis.model.sites.map((s) => s.pin));
  expect(await pins()).toEqual([2, 1, 3, 4]);

  // The program does not know about it: the drone tips over right away.
  await openArena(page);
  await page.getByTestId('arena-arm').click();
  await expect(page.getByTestId('arena-phase')).toHaveText('Armed');
  await page.keyboard.down('q');
  await expect.poll(async () => Math.max(...(await newest(page, [TEL.att, TEL.att + 1])).map(Math.abs)), { timeout: 20_000, intervals: [50] }).toBeGreaterThan(0.8);
  await page.keyboard.up('q');

  await tab(page, 'firmware').click();
  await expect(page.getByTestId('editor')).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
  const template = readFileSync('src/engine/firmware/templates/02_Stabilized_Quad_PID.ts', 'utf8');
  const fixed = template.replaceAll('api.writeMotor(m.pin,', 'api.writeMotor(m.pin <= 2 ? 3 - m.pin : m.pin,');
  expect(fixed).not.toBe(template);
  await flash(page, 'swapped', fixed);

  await openArena(page);
  const start = await records(page);
  const from = await stats(page);
  await page.getByTestId('arena-arm').click();
  await expect(page.getByTestId('arena-phase')).toHaveText('Armed');
  await page.keyboard.down('q');
  await page.waitForTimeout(2000);
  await page.keyboard.up('q');
  await page.keyboard.down('w');
  let calls = 0;
  await expect.poll(async () => {
    const now = await stats(page);
    calls = Math.max(calls, now.calls);
    return now.frames - from.frames;
  }, { timeout: 60_000 }).toBeGreaterThan(240);
  await page.keyboard.up('w');
  // The tab was clicked last; it must not keep the arrow keys for itself.
  const heading = (await newest(page, [TEL.att + 2]))[0]!;
  await page.keyboard.down('ArrowRight');
  await expect.poll(async () => (await newest(page, [TEL.att + 2]))[0]! - heading, { timeout: 20_000 }).toBeGreaterThan(0.3);
  await page.keyboard.up('ArrowRight');
  expect(calls).toBeGreaterThan(20);
  expect(calls).toBeLessThan(150);

  // With the swap in the program the same drone flies.
  expect(await highest(page, TEL.agl, start)).toBeGreaterThan(5);
  for (let i = 0; i < 4; i++) expect(await highest(page, TEL.rotor + i, start)).toBeGreaterThan(500);
  const [boots, lost, escDead] = await newest(page, [TEL.boots, TEL.lost, TEL.escDead]);
  expect([boots, lost, escDead]).toEqual([1, 0, 0]);
});

test('crash, pause, scrub back, read the Blackbox and recover', async ({ page }) => {
  await preset(page, /5" Freestyle Quad/);
  await openArena(page);
  await page.getByTestId('arena-arm').click();
  await page.keyboard.down('q');
  await expect.poll(async () => (await newest(page, [TEL.agl]))[0]!, { timeout: 30_000 }).toBeGreaterThan(15);
  await page.keyboard.up('q');
  await page.locator('#arena-faults').click();
  await page.getByTestId('kill-1').click();
  await expect(page.getByTestId('kill-1')).toHaveText('M1 dead');
  // A quadcopter cannot fly on three motors.
  await expect.poll(async () => (await newest(page, [TEL.agl]))[0]!, { timeout: 30_000 }).toBeLessThan(1);
  await page.waitForTimeout(800);

  await page.keyboard.press('Space');
  await expect(page.getByTestId('play')).toHaveAccessibleName(/Play/);
  await page.waitForTimeout(300);
  const count = await records(page);
  await page.waitForTimeout(500);
  expect(await records(page), 'the simulation stands still').toBe(count);

  await page.getByRole('button', { name: /Blackbox/ }).click();
  const box = page.getByTestId('blackbox');
  await expect(box.locator('canvas')).toHaveCount(await box.locator('figure').count());
  const roll = box.locator('figure').filter({ hasText: 'Roll' });
  await expect(roll).toContainText('Setpoint');
  expect(await colours(page, roll.locator('canvas'))).toBeGreaterThan(20);

  // Back to the flight before the crash: with the time line, then with a click on a chart, then picture by picture.
  await page.getByTestId('time-line').focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('PageDown');
  await expect(page.getByTestId('time-at')).toHaveText(/^−\d/);
  const at = async (): Promise<number> => Number((await page.getByTestId('blackbox-at').innerText()).match(/[\d.]+/)![0]);
  const chart = (await roll.locator('canvas').boundingBox())!;
  await page.mouse.click(chart.x + chart.width * 0.3, chart.y + chart.height / 2);
  await page.mouse.move(chart.x + 100, 100);
  await page.waitForTimeout(200);
  const clicked = await at();
  expect(clicked).toBeLessThan(count / 500);
  await page.getByTestId('step-back').click();
  await expect.poll(at).toBeCloseTo(clicked - 0.016, 2);
  const m1 = box.locator('figure').filter({ hasText: 'Motor commands' });
  await expect(m1.locator('li')).toHaveCount(4);

  const download = page.waitForEvent('download');
  await page.getByTestId('save-csv').click();
  const rows = readFileSync(await (await download).path(), 'utf8').trimEnd().split('\n');
  expect(rows.length).toBeGreaterThan(count * 0.9);
  const column = rows[0]!.split(',').indexOf('height_m');
  expect(Math.max(...rows.slice(1).map((r) => Number(r.split(',')[column])))).toBeGreaterThan(14);

  await page.getByTestId('respawn').click();
  await expect(page.getByTestId('time-at')).toHaveText('now');
  await expect.poll(() => records(page)).toBeGreaterThan(count + 1000);
  const [lost, escDead, height] = await newest(page, [TEL.lost, TEL.escDead, TEL.agl]);
  expect([lost, escDead]).toEqual([0, 0]);
  expect(height).toBeLessThan(0.5);
  // The repaired drone flies again.
  await page.getByTestId('arena-arm').click();
  await page.keyboard.down('q');
  await expect.poll(async () => (await newest(page, [TEL.agl]))[0]!, { timeout: 30_000 }).toBeGreaterThan(5);
  await page.keyboard.up('q');
});

test('a program that hangs in flight restarts the flight controller, not the page', async ({ page }) => {
  await preset(page, /5" Freestyle Quad/);
  await tab(page, 'firmware').click();
  await expect(page.getByTestId('editor')).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
  const source = 'let n = 0;\nfunction loop(dt: number, sensors: Sensors, rc: RcInput, state: FcState, api: FcApi) {\n  if (rc.armed && ++n > 200) while (true) {}\n  for (let p = 1; p <= 4; p++) api.writeMotor(p, rc.armed ? 0.3 : 0);\n}\n';
  await flash(page, 'hang', source);
  await openArena(page);
  await page.getByTestId('arena-arm').click();
  await expect.poll(async () => (await newest(page, [TEL.boots]))[0]!, { timeout: 30_000 }).toBeGreaterThan(1);
  // Motors get nothing while the controller is down, and the page kept drawing.
  const silent = await page.evaluate(([boots, pins]) => {
    const ring = window.__aeroforge!.ring!;
    for (let k = ring.first + 1; k < ring.count; k++) if (ring.data[ring.offset(k) + boots!]! > ring.data[ring.offset(k - 1) + boots!]!) return Array.from({ length: 4 }, (_, i) => ring.data[ring.offset(k) + pins! + i]!);
    return null;
  }, [TEL.boots, TEL.pins]);
  expect(silent).toEqual([0, 0, 0, 0]);
  const { frames } = await stats(page);
  await expect.poll(async () => (await stats(page)).frames).toBeGreaterThan(frames + 20);
});

test('workspaces and cities leave nothing behind', async ({ page, browser }) => {
  const cdp: CDPSession = await browser.newBrowserCDPSession();
  const threads = async (): Promise<number> => (await cdp.send('Target.getTargets', { filter: [{ type: 'worker' }] })).targetInfos.length;
  const memory = () => page.evaluate(() => ({ ...window.__aeroforge!.memory }));
  await page.goto(HOME);
  await expect(page.getByTestId('hud')).toBeVisible();
  const round = async (): Promise<void> => {
    await tab(page, 'firmware').click();
    await expect.poll(() => records(page), { timeout: 60_000 }).toBeGreaterThan(300);
    await tab(page, 'workbench').click();
    await openArena(page);
    await page.locator('#arena-air').click();
  };
  // Some shaders are only needed from the second visit on.
  await round();
  await round();
  // Ended threads stay in the list for a moment.
  await page.waitForTimeout(2500);
  const [gpu, workers] = [await memory(), await threads()];
  for (let i = 0; i < 3; i++) {
    await round();
    await page.getByTestId('seed').fill(String(20 + i));
    await page.keyboard.press('Enter');
    await expect.poll(() => records(page), { timeout: 60_000 }).toBeLessThan(400);
    await expect.poll(() => records(page), { timeout: 60_000 }).toBeGreaterThan(400);
  }
  await expect.poll(threads, { timeout: 10_000 }).toBe(workers);
  expect(await memory()).toEqual(gpu);
});
