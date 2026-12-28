import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Browser } from '@playwright/test';
import { test as base, chromium } from '@playwright/test';

/**
 * `test` for the browser, or for the packaged Windows app when AEROFORGE_EXE names its program file. The app runs exactly
 * as it was packaged, with a profile of its own that is deleted afterwards.
 */
const exe = process.env['AEROFORGE_EXE'];
const PORT = 9333;
export const HOME = exe ? 'app://studio/' : '/';

const connect = async (): Promise<Browser> => {
  for (let i = 0; ; i++) {
    try {
      return await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    } catch (e) {
      if (i > 60) throw e;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
};

const packaged = base.extend<object, { browser: Browser }>({
  // oxlint-disable-next-line no-empty-pattern
  browser: [async ({}, provide) => {
    const profile = mkdtempSync(path.join(tmpdir(), 'aeroforge-'));
    const app = spawn(exe!, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`], { stdio: 'ignore' });
    const closed = new Promise((r) => app.once('exit', r));
    const browser = await connect();
    await provide(browser);
    await browser.close();
    app.kill();
    await closed;
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }, { scope: 'worker', timeout: 90_000 }],
  context: async ({ browser }, provide) => provide(browser.contexts()[0]!),
  // The app has one window. Every test gets it empty, as a new tab would be.
  page: async ({ context }, provide) => {
    const page = context.pages()[0] ?? (await context.waitForEvent('page'));
    await page.goto('about:blank');
    const cdp = await context.newCDPSession(page);
    await cdp.send('Storage.clearDataForOrigin', { origin: 'app://studio', storageTypes: 'all' });
    // The tests read English, whatever the language of Windows is.
    const { identifier } = await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.getItem('aeroforge.language') ?? localStorage.setItem('aeroforge.language', 'en')" });
    await provide(page);
    await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    await cdp.detach();
  },
});

export const test = exe ? packaged : base;
export { expect } from '@playwright/test';
