import type { Message, TransformOptions, TransformResult } from 'esbuild-wasm';
import { NO_LOOP } from './runtime.ts';

/** A program ready to be flashed. Plain data: it is stored, posted between threads and evaluated in the sandbox. */
export interface FirmwareImage {
  readonly name: string;
  readonly code: string;
  /** Source map as JSON. */
  readonly map: string;
}

/** Something to underline in the editor. Line and column count from 1. */
export interface Diagnostic {
  readonly message: string;
  readonly line: number;
  readonly column: number;
  readonly length: number;
}

export type CompileResult =
  | { readonly ok: true; readonly image: FirmwareImage; readonly warnings: readonly Diagnostic[] }
  | { readonly ok: false; readonly errors: readonly Diagnostic[] };

/** The part of esbuild we use. The browser and the tests start it in different ways. */
export type Transform = (source: string, options: TransformOptions) => Promise<TransformResult>;

const OPTIONS: TransformOptions = {
  loader: 'ts',
  format: 'cjs',
  target: 'es2022',
  // A dynamic import would fetch code from the network. As a require() call it ends in our own error message.
  supported: { 'dynamic-import': false },
  sourcemap: 'external',
  sourcesContent: false,
  charset: 'utf8',
  logLevel: 'silent',
  logLimit: 50,
  tsconfigRaw: { compilerOptions: { target: 'es2022', useDefineForClassFields: true, verbatimModuleSyntax: false } },
};

const MAX_SOURCE = 400_000;

/** esbuild counts UTF-8 bytes, editors count UTF-16 units. */
const units = (line: string, bytes: number): number => new TextDecoder().decode(new TextEncoder().encode(line).subarray(0, bytes)).length;

/** Line breaks as the compiler and the editor count them. */
const lineCount = (source: string): number => source.split(/\r\n|[\n\r\u2028\u2029]/).length;

const diagnostic = (m: Message): Diagnostic => {
  const at = m.location;
  if (!at) return { message: m.text, line: 1, column: 1, length: 1 };
  const from = units(at.lineText, at.column);
  return { message: m.text, line: at.line, column: from + 1, length: Math.max(1, units(at.lineText, at.column + at.length) - from) };
};

const messagesOf = (e: unknown): Message[] => {
  const list = typeof e === 'object' && e !== null && 'errors' in e ? e.errors : null;
  return Array.isArray(list) ? (list as Message[]) : [];
};

/** TypeScript to JavaScript. Syntax errors come back as diagnostics; only a broken compiler rejects. */
export const compileFirmware = async (transform: Transform, name: string, source: string): Promise<CompileResult> => {
  if (source.length > MAX_SOURCE) {
    return { ok: false, errors: [{ message: `The program is too large for the flight controller (limit ${MAX_SOURCE / 1000} kB).`, line: 1, column: 1, length: 1 }] };
  }
  const options = { ...OPTIONS, sourcefile: name };
  try {
    // The last line makes a module of every program: strict mode, and errors for what the flight controller could not parse.
    const r = await transform(`${source}\nexport {};`, options);
    // Comments are gone by now, so this only misses programs that use the word for something else.
    if (!/\b(loop|missionLoop)\b/.test(r.code)) return { ok: false, errors: [{ message: NO_LOOP, line: 1, column: 1, length: 1 }] };
    return { ok: true, image: { name, code: r.code, map: r.map }, warnings: r.warnings.map(diagnostic) };
  } catch (e) {
    let errors = messagesOf(e);
    if (errors.length === 0) throw e;
    const last = lineCount(source);
    if (errors.some((m) => (m.location?.line ?? 0) > last)) {
      // Something is still open where the program ends, and the compiler blames our own line. Ask about the program alone.
      const alone = await transform(source, options).then(() => [], messagesOf);
      if (alone.length > 0) errors = alone;
    }
    return { ok: false, errors: errors.map(diagnostic).map((d) => (d.line > last ? { ...d, line: last, column: 1 } : d)) };
  }
};
