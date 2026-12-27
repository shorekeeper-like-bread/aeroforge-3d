import { FRAME_SIZE, clearOutputs } from './fcFrame.ts';
import type { FirmwareHost, FirmwareModule, ResetReason } from './runtime.ts';
import { FirmwareRuntime } from './runtime.ts';

/** `hang`: no answer in time. `error`: the program threw. */
export type TickResult = 'ok' | 'hang' | 'error';

/** The bus between simulation and flight controller. Answers are promises only when shared memory is not available. */
export interface FcLink {
  readonly frame: Float64Array;
  boot(reason: ResetReason, bootCount: number): TickResult | Promise<TickResult>;
  tick(): TickResult | Promise<TickResult>;
  /** The program has stopped, whatever the reason. A new `boot` follows after the boot delay. */
  halt(): void;
}

export const SILENT_HOST: FirmwareHost = { log: () => {}, warn: () => {}, plotName: () => {} };

/** Firmware in the same thread, for tests and scripts. An endless loop would hang here: the product uses workers. */
export class DirectLink implements FcLink {
  readonly frame: Float64Array;
  readonly runtime: FirmwareRuntime;
  readonly errors: unknown[] = [];

  constructor(load: () => FirmwareModule, hw: Hardware, host: FirmwareHost = SILENT_HOST) {
    this.frame = new Float64Array(FRAME_SIZE);
    clearOutputs(this.frame);
    this.runtime = new FirmwareRuntime(load, hw, this.frame, host);
  }

  private fail(e: unknown): TickResult {
    this.errors.push(e);
    return 'error';
  }

  halt(): void {}

  boot(reason: ResetReason, bootCount: number): TickResult {
    try {
      this.runtime.boot(reason, bootCount);
      return 'ok';
    } catch (e) {
      return this.fail(e);
    }
  }

  tick(): TickResult {
    try {
      this.runtime.tick();
      return 'ok';
    } catch (e) {
      return this.fail(e);
    }
  }
}
