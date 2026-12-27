import wasmURL from 'esbuild-wasm/esbuild.wasm?url';
import type { CompileResult, Transform } from '../engine/firmware/compile.ts';
import { compileFirmware } from '../engine/firmware/compile.ts';

let ready: Promise<Transform> | null = null;

/** esbuild runs in a worker of its own and is started once, when the first program is compiled. */
const start = (): Promise<Transform> => {
  ready ??= (async () => {
    const esbuild = await import('esbuild-wasm/esm/browser.js');
    await esbuild.initialize({ wasmURL });
    return esbuild.transform;
  })();
  // A failed download may be tried again.
  ready.catch(() => (ready = null));
  return ready;
};

export const compile = async (name: string, source: string): Promise<CompileResult> => compileFirmware(await start(), name, source);
