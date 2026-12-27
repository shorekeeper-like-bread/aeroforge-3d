import { create } from 'zustand';
import type { TraceStep } from '../engine/firmware/program.ts';
import type { ArmBlock, SimEvent } from '../engine/sim/simSession.ts';
import type { SimNote } from '../engine/sim/simHost.ts';

/** `log` and `warn` come from the program, `system` from the flight controller and the studio. */
export type SerialKind = 'log' | 'warn' | 'error' | 'system';

export interface SerialLine {
  readonly id: number;
  /** Simulated seconds; null for messages from the studio. */
  readonly time: number | null;
  readonly kind: SerialKind;
  readonly text: string;
  /** Where in the program, for errors. */
  readonly at: { readonly file: string; readonly line: number; readonly column: number } | null;
  readonly trace: readonly TraceStep[];
}

const KEEP = 500;
/** Lines are collected for this long, so that a chatty program does not redraw the page for every one of them. */
const FLUSH_MS = 80;

/** What the serial port of the flight controller has said since the simulation started. */
export const useSerial = create<{ readonly lines: readonly SerialLine[] }>()(() => ({ lines: [] }));

let next = 1;
let timer = 0;
let waiting: SerialLine[] = [];

const flush = (): void => {
  timer = 0;
  const add = waiting;
  waiting = [];
  useSerial.setState(({ lines }) => ({ lines: [...lines, ...add].slice(-KEEP) }));
};

export const say = (kind: SerialKind, text: string, time: number | null = null, at: SerialLine['at'] = null, trace: readonly TraceStep[] = []): void => {
  waiting.push({ id: next++, time, kind, text, at, trace });
  if (waiting.length > KEEP) waiting.shift();
  if (timer === 0) timer = window.setTimeout(flush, FLUSH_MS);
};

export const clearSerial = (): void => {
  waiting = [];
  useSerial.setState({ lines: [] });
};

export const ARM_BLOCK: Record<ArmBlock, string> = {
  BUILD: 'the drone is not complete. The Workbench lists what is missing.',
  POWER: 'the flight controller has no power.',
  SWITCH: 'the arm switch was already on when the flight controller started. Switch it off first.',
  BOOTING: 'the flight controller is still starting.',
  LINK: 'there is no radio link.',
  THROTTLE: 'the throttle is not at zero.',
  ANGLE: 'the drone is tilted by more than 25°.',
};

const RESET: Record<Extract<SimEvent, { kind: 'reset' }>['reason'], string> = {
  POWER_ON: 'Power on',
  WATCHDOG: 'Watchdog reset: the program did not finish its loop in time. Motors off.',
  EXCEPTION: 'Reset after an uncaught error. Motors off.',
  BROWNOUT: 'Brown-out reset: the supply voltage of the flight controller collapsed. Motors off.',
};

const m1 = (x: number): string => x.toFixed(1);

/** One line for what happened, and how serious it is. */
export const eventLine = (e: SimEvent): { readonly kind: SerialKind; readonly text: string } => {
  switch (e.kind) {
    case 'armed': return { kind: 'system', text: 'Armed' };
    case 'disarmed': return { kind: 'system', text: 'Disarmed' };
    case 'halted': return { kind: 'error', text: 'The program crashed five times in a row right after starting. The flight controller has stopped trying: fix the program and flash it again.' };
    case 'refused': return { kind: 'warn', text: `Not armed: ${ARM_BLOCK[e.why]}` };
    case 'boot': return { kind: 'system', text: e.count === 1 ? 'Boot' : `Boot number ${e.count}` };
    case 'reset': return { kind: e.reason === 'POWER_ON' ? 'system' : 'error', text: RESET[e.reason] };
    case 'damage':
      switch (e.what) {
        case 'prop': return { kind: 'error', text: `Propeller ${e.index + 1} broke` };
        case 'arm': return { kind: 'error', text: `Arm ${e.index + 1} broke off with its motor` };
        case 'esc': return { kind: 'error', text: `ESC channel ${e.index + 1} burned out` };
        case 'battery': return { kind: 'error', text: 'The battery was torn out' };
        case 'payload': return { kind: 'error', text: 'The parcel was torn off' };
      }
      break;
    case 'released': return { kind: 'system', text: 'Parcel released' };
    case 'delivered': return { kind: 'system', text: `Delivered: ${e.zone}, ${m1(e.missM)} m from the middle, touched down at ${m1(e.speed)} m/s` };
    case 'missed': return { kind: 'warn', text: `The parcel missed every delivery zone and hit the ground at ${m1(e.speed)} m/s` };
  }
};

/** Writes a note of the simulation to the console. Returns false for notes that are not text. */
export const sayNote = (note: SimNote, file: string): boolean => {
  switch (note.type) {
    case 'log':
    case 'warn':
      say(note.type, note.text, note.time);
      return true;
    case 'crash': {
      const { message, line, column, trace } = note.error;
      say('error', message, note.time, line === null ? null : { file, line, column: column ?? 1 }, trace);
      return true;
    }
    case 'event': {
      const { kind, text } = eventLine(note.event);
      say(kind, text, note.time);
      return true;
    }
    default:
      return false;
  }
};
