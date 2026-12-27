import type { FirmwareImage } from './compile.ts';
import { FRAME_BYTES, IN, OUT } from './fcFrame.ts';
import type { FirmwareError } from './program.ts';
import { Program } from './program.ts';
import type { FirmwareMode, ResetReason } from './runtime.ts';
import { FirmwareRuntime } from './runtime.ts';
import { sealScope } from './sandbox.ts';

/** Slots of the control block: one word of state, then the arguments of a boot. */
export const CTL = { state: 0, reason: 1, bootCount: 2 } as const;
export const CTL_BYTES = 16;
/** State word. The owner writes `boot` and `tick`, the firmware thread answers `ok` or `failed`. */
export const IDLE = 0;
export const BOOT = 1;
export const TICK = 2;
export const OK = 3;
export const FAILED = 4;

export const RESET_REASONS: readonly ResetReason[] = ['POWER_ON', 'WATCHDOG', 'EXCEPTION', 'BROWNOUT'];

/** How often to look at the state word before falling asleep. Saves a trip through the operating system on every tick. */
export const SPINS = 3000;

export interface FirmwareSetup {
  readonly image: FirmwareImage;
  readonly hw: Hardware;
  /** Shared memory, or null when frames have to be posted. */
  readonly shared: { readonly frame: SharedArrayBuffer; readonly ctl: SharedArrayBuffer } | null;
}

/** Owner → firmware thread. `call` is only used without shared memory. */
export type FirmwareRequest =
  | { readonly kind: 'setup'; readonly setup: FirmwareSetup }
  | { readonly kind: 'call'; readonly op: number; readonly reason: number; readonly bootCount: number; readonly frame: ArrayBuffer };

/** Firmware thread → owner. */
export type FirmwareNote =
  | { readonly kind: 'ready' }
  | { readonly kind: 'mode'; readonly mode: FirmwareMode }
  | { readonly kind: 'log' | 'warn'; readonly time: number; readonly text: string }
  | { readonly kind: 'plot'; readonly index: number; readonly name: string }
  | { readonly kind: 'crash'; readonly time: number; readonly error: FirmwareError }
  | { readonly kind: 'reply'; readonly result: number; readonly frame: ArrayBuffer };

/** The thread as seen from inside, the same for a web worker and for `worker_threads`. */
export interface FirmwarePort {
  post(note: FirmwareNote, transfer?: ArrayBuffer[]): void;
  listen(fn: (request: FirmwareRequest) => void): void;
}

/** Body of the firmware thread. With shared memory it never returns to the event loop once it is set up. */
export const serveFirmware = (port: FirmwarePort): void => {
  // Captured before the program can touch them.
  const { load, store, wait, notify } = Atomics;
  const now = performance.now.bind(performance);
  let call: ((op: number, reason: number, bootCount: number) => number) | null = null;
  let frame: Float64Array = new Float64Array(0);

  const start = ({ image, hw, shared }: FirmwareSetup): void => {
    frame = shared ? new Float64Array(shared.frame) : new Float64Array(FRAME_BYTES / 8);
    const f = frame;
    let program: Program | null = null;
    const runtime = new FirmwareRuntime(
      () => {
        // A program the engine refuses to compile fails at boot, like any other crash.
        program ??= new Program(image);
        return program.load();
      },
      hw,
      f,
      {
        log: (text) => port.post({ kind: 'log', time: f[IN.time]!, text }),
        warn: (text) => port.post({ kind: 'warn', time: f[IN.time]!, text }),
        plotName: (index, name) => port.post({ kind: 'plot', index, name }),
      },
    );
    try {
      program = new Program(image);
    } catch {
      // Reported when the flight controller boots.
    }
    call = (op, reason, bootCount) => {
      const began = now();
      try {
        if (op === BOOT) {
          runtime.boot(RESET_REASONS[reason]!, bootCount);
          port.post({ kind: 'mode', mode: runtime.mode });
        } else runtime.tick();
        f[OUT.loopMs] = now() - began;
        return OK;
      } catch (e) {
        const error: FirmwareError = program ? program.explain(e) : { message: String(e), line: null, column: null, trace: [] };
        port.post({ kind: 'crash', time: f[IN.time]!, error });
        return FAILED;
      }
    };
    sealScope();
    port.post({ kind: 'ready' });
    if (shared) serve(new Int32Array(shared.ctl), call);
  };

  const serve = (ctl: Int32Array, run: NonNullable<typeof call>): void => {
    for (;;) {
      let s = load(ctl, CTL.state);
      for (let i = 0; i < SPINS && s !== BOOT && s !== TICK; i++) s = load(ctl, CTL.state);
      if (s !== BOOT && s !== TICK) {
        wait(ctl, CTL.state, s);
        continue;
      }
      store(ctl, CTL.state, run(s, ctl[CTL.reason]!, ctl[CTL.bootCount]!));
      notify(ctl, CTL.state);
    }
  };

  port.listen((r) => {
    if (r.kind === 'setup') return start(r.setup);
    if (!call) return;
    const wire = new Float64Array(r.frame);
    frame.set(wire);
    const result = call(r.op, r.reason, r.bootCount);
    wire.set(frame);
    port.post({ kind: 'reply', result, frame: r.frame }, [r.frame]);
  });
};
