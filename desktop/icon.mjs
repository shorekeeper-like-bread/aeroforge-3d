// Draws build/icon.ico from the logo of the web app: node icon.mjs
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const at = (...p) => path.join(import.meta.dirname, ...p);
const { chromium } = createRequire(at('..', 'package.json'))('@playwright/test');
const svg = readFileSync(at('..', 'public', 'favicon.svg'), 'utf8').replace('<svg ', '<svg style="display:block;width:100vw;height:100vh" ');
const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage();
await page.setContent(`<style>body{margin:0}</style>${svg}`);
const images = [];
for (const size of [16, 24, 32, 48, 64, 128, 256]) {
  await page.setViewportSize({ width: size, height: size });
  images.push({ size, png: await page.screenshot({ omitBackground: true }) });
}
await browser.close();

// ICO: a header, one entry of 16 bytes per picture, then the pictures as PNG.
const head = Buffer.alloc(6 + 16 * images.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(images.length, 4);
let offset = head.length;
images.forEach(({ size, png }, i) => {
  const o = 6 + 16 * i;
  head[o] = head[o + 1] = size % 256;
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(png.length, o + 8);
  head.writeUInt32LE(offset, o + 12);
  offset += png.length;
});
mkdirSync(at('build'), { recursive: true });
writeFileSync(at('build', 'icon.ico'), Buffer.concat([head, ...images.map((i) => i.png)]));
