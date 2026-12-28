/** Runs the browser tests against the packaged Windows app. More arguments go to Playwright. */
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const cli = path.join(root, 'node_modules', '@playwright', 'test', 'cli.js');
const exe = process.env['AEROFORGE_EXE'] ?? path.join(root, 'desktop', 'release', 'win-unpacked', 'AEROFORGE-3D.exe');
const { status } = spawnSync(process.execPath, [cli, 'test', ...process.argv.slice(2)], { cwd: root, stdio: 'inherit', env: { ...process.env, AEROFORGE_EXE: exe } });
process.exitCode = status ?? 1;
