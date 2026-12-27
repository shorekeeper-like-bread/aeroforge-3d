import { readFileSync } from 'node:fs';
import type { FirmwareImage } from '../../src/engine/firmware/compile.ts';
import { Program } from '../../src/engine/firmware/program.ts';
import type { FirmwareModule } from '../../src/engine/firmware/runtime.ts';
import { compileOk } from './nodeThread.ts';

const DIR = new URL('../../src/engine/firmware/templates/', import.meta.url);

export const templateSource = (name: string): string => readFileSync(new URL(name, DIR), 'utf8');

/** A built-in program as the product runs it: through the compiler. */
export const templateImage = (name: string, edit: (source: string) => string = (s) => s): Promise<FirmwareImage> => compileOk(edit(templateSource(name)), name);

export const template = async (name: string, edit?: (source: string) => string): Promise<() => FirmwareModule> => {
  const p = new Program(await templateImage(name, edit));
  return p.load;
};
