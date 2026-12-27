import type { FirmwareImage } from './compile.ts';
import type { FirmwareModule } from './runtime.ts';
import { SourceMap } from './sourceMap.ts';

/** One stop of the call stack inside the user's program. */
export interface TraceStep {
  readonly fn: string;
  readonly line: number;
  readonly column: number;
}

export interface FirmwareError {
  readonly message: string;
  /** Position in the TypeScript source, or null when the engine does not tell. */
  readonly line: number | null;
  readonly column: number | null;
  /** Innermost call first. */
  readonly trace: readonly TraceStep[];
}

const URL = 'aeroforge-firmware.js';
/** V8 and JavaScriptCore name the sourceURL, SpiderMonkey the function it came from. */
const PLACE = /(?:aeroforge-firmware\.js|> Function):(\d+):(\d+)/;
const MAX_TRACE = 8;
const MAX_TEXT = 600;

type Body = (module: { exports: FirmwareModule }, require: (id: unknown) => never) => FirmwareModule;

const noModules = (id: unknown): never => {
  throw new Error(`Imports are not available on the flight controller (tried to load "${String(id)}").`);
};

/** The entry points count even when the program forgets to export them. */
const FOUND = ['init', 'loop', 'missionLoop'].map((f) => `${f}: typeof ${f} === "function" ? ${f} : undefined`).join(', ');

const wrap = (code: string): string => `"use strict";\n${code}\nreturn { ${FOUND} };\n//# sourceURL=${URL}`;

/** The compiler renames what collides with `module` and `require`, so there is no third parameter called `exports`. */
const parse = (code: string): Body => new Function('module', 'require', wrap(code)) as Body;

/** Text of anything that can be thrown, without trusting it. */
const textOf = (e: unknown): string => {
  try {
    if (e instanceof Error) {
      const name = String(e.name);
      const message = String(e.message);
      return (message ? `${name}: ${message}` : name).slice(0, MAX_TEXT);
    }
    return `Thrown value: ${typeof e === 'object' && e !== null ? JSON.stringify(e) : String(e)}`.slice(0, MAX_TEXT);
  } catch {
    return 'The program threw something that cannot be shown.';
  }
};

const stackOf = (e: unknown): string => {
  try {
    return e instanceof Error && typeof e.stack === 'string' ? e.stack.slice(0, 20_000) : '';
  } catch {
    return '';
  }
};

/** A compiled program that can be started any number of times and that can explain its own errors. */
export class Program {
  private readonly body: Body;
  private readonly map: SourceMap;
  /** Lines that `Function` and `wrap` put in front of the code. Differs between browsers, so it is measured. */
  private readonly offset: number;

  constructor(image: FirmwareImage) {
    this.offset = Program.measureOffset();
    this.map = new SourceMap(image.map);
    this.body = parse(image.code);
  }

  private static measureOffset(): number {
    try {
      parse('throw new Error()')({ exports: {} }, noModules);
    } catch (e) {
      const m = PLACE.exec(stackOf(e));
      if (m) return Number(m[1]) - 1;
    }
    return 3;
  }

  /** Evaluates the module: all its variables start afresh. */
  readonly load = (): FirmwareModule => {
    const module: { exports: FirmwareModule } = { exports: {} };
    const found = this.body(module, noModules);
    return { ...found, ...module.exports };
  };

  explain(e: unknown): FirmwareError {
    const trace: TraceStep[] = [];
    for (const row of stackOf(e).split('\n')) {
      const m = PLACE.exec(row);
      if (!m || trace.length >= MAX_TRACE) continue;
      const at = this.map.original(Number(m[1]) - this.offset, Number(m[2]));
      if (!at) continue;
      const fn = /^\s*at (?:async )?(?:new )?([^\s(]+) \(/.exec(row)?.[1] ?? /^([^@\s]+)@/.exec(row)?.[1] ?? '';
      trace.push({ fn: fn.replace(/^(?:Object|Module|exports|module)\./, '').replace(/^(?:eval|<anonymous>|anonymous)$/, ''), ...at });
    }
    return { message: textOf(e), line: trace[0]?.line ?? null, column: trace[0]?.column ?? null, trace };
  }
}
