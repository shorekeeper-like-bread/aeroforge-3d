import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Worker } from 'node:worker_threads';
import * as esbuild from 'esbuild-wasm/esm/browser.js';
import type { CompileResult, FirmwareImage } from '../../src/engine/firmware/compile.ts';
import { compileFirmware } from '../../src/engine/firmware/compile.ts';
import type { FirmwareNote } from '../../src/engine/firmware/workerCore.ts';
import type { FirmwareThread } from '../../src/engine/firmware/workerLink.ts';

/** Threads that were started and not terminated yet. Tests check that none is left behind. */
export const living = new Set<Worker>();

export const nodeThread = (): FirmwareThread => {
  const worker = new Worker(new URL('./nodeFirmwareThread.ts', import.meta.url));
  living.add(worker);
  const thread: FirmwareThread = {
    post: (r, transfer) => worker.postMessage(r, transfer ?? []),
    terminate: () => {
      void worker.terminate().then(() => living.delete(worker));
    },
    onNote: () => {},
    onDeath: () => {},
  };
  worker.on('message', (n: FirmwareNote) => thread.onNote(n));
  worker.on('error', (e: unknown) => thread.onDeath(String(e)));
  return thread;
};

const wasm = createRequire(import.meta.url).resolve('esbuild-wasm/esbuild.wasm');
let ready: Promise<void> | null = null;

/** The browser build of the compiler, without its worker. */
export const compile = async (source: string, name = 'test.ts'): Promise<CompileResult> => {
  // The browser build looks for the global scope under its browser name.
  if (!('self' in globalThis)) Object.assign(globalThis, { self: globalThis });
  ready ??= esbuild.initialize({ wasmModule: new WebAssembly.Module(readFileSync(wasm)), worker: false });
  await ready;
  return compileFirmware(esbuild.transform, name, source);
};

export const compileOk = async (source: string, name?: string): Promise<FirmwareImage> => {
  const r = await compile(source, name);
  if (!r.ok) throw new Error(r.errors.map((e) => `${e.line}:${e.column} ${e.message}`).join('\n'));
  return r.image;
};
