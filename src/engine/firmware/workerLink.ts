import type { FirmwareImage } from './compile.ts';
import { FRAME_BYTES, FRAME_SIZE, OUT, clearOutputs } from './fcFrame.ts';
import type { FcLink, TickResult } from './link.ts';
import type { FirmwareError } from './program.ts';
import type { FirmwareMode, ResetReason } from './runtime.ts';
import type { FirmwareNote, FirmwareRequest } from './workerCore.ts';
import { BOOT, CTL, CTL_BYTES, OK, RESET_REASONS, SPINS, TICK } from './workerCore.ts';

/** A thread as seen from outside, the same for a web worker and for `worker_threads`. */
export interface FirmwareThread {
  post(request: FirmwareRequest, transfer?: ArrayBuffer[]): void;
  terminate(): void;
  onNote: (note: FirmwareNote) => void;
  /** The thread could not be started or died by itself. */
  onDeath: (why: string) => void;
}

/** What the program says and what happens to it. */
export interface LinkHost {
  log(time: number, text: string): void;
  warn(time: number, text: string): void;
  plotName(index: number, name: string): void;
  mode(mode: FirmwareMode): void;
  crash(time: number, error: FirmwareError): void;
}

export interface WorkerLinkOptions {
  readonly image: FirmwareImage;
  readonly hw: Hardware;
  readonly spawn: () => FirmwareThread;
  /** Lock-step through shared memory. Without it every tick is a pair of messages. */
  readonly shared: boolean;
  readonly host: LinkHost;
  /** Milliseconds without an answer after which a tick counts as hung. */
  readonly tickTimeoutMs?: number;
  readonly bootTimeoutMs?: number;
}

const BOOT_TIMEOUT_MS = 400;
/** A thread that never reports for duty. Generous: a cold start loads the code from the network. */
const START_TIMEOUT_MS = 15_000;

/** One life of the flight controller: a thread that boots a program once and is thrown away afterwards. */
class Unit {
  readonly thread: FirmwareThread;
  readonly frame: Float64Array | null;
  readonly out: Float64Array | null;
  readonly ctl: Int32Array | null;
  state: 'starting' | 'ready' | 'dead' = 'starting';
  booted = false;
  /** Resolves when the thread is ready or dead. */
  readonly settled: Promise<void>;
  /** Resolves the call in flight when frames are posted. */
  reply: ((r: Extract<FirmwareNote, { kind: 'reply' }> | null) => void) | null = null;
  private settle: () => void = () => {};

  constructor(o: WorkerLinkOptions) {
    const shared = o.shared ? { frame: new SharedArrayBuffer(FRAME_BYTES), ctl: new SharedArrayBuffer(CTL_BYTES) } : null;
    this.frame = shared && new Float64Array(shared.frame);
    this.out = this.frame && this.frame.subarray(OUT.motor);
    this.ctl = shared && new Int32Array(shared.ctl);
    this.settled = new Promise((resolve) => {
      this.settle = resolve;
    });
    this.thread = o.spawn();
    const timer = setTimeout(() => this.thread.onDeath('it did not start in time.'), START_TIMEOUT_MS);
    this.thread.onNote = (n) => {
      if (n.kind === 'ready') {
        clearTimeout(timer);
        if (this.state === 'starting') this.state = 'ready';
        this.settle();
      } else if (n.kind === 'reply') this.reply?.(n);
      else tell(o.host, n);
    };
    this.thread.onDeath = (why) => {
      clearTimeout(timer);
      if (this.state === 'dead') return;
      o.host.crash(0, { message: `The firmware thread stopped: ${why}`, line: null, column: null, trace: [] });
      this.die();
    };
    this.thread.post({ kind: 'setup', setup: { image: o.image, hw: o.hw, shared } });
  }

  private die(): void {
    this.state = 'dead';
    this.settle();
    this.reply?.(null);
    this.thread.terminate();
  }

  /** Ends the thread after the messages it has already sent have been read: the last words before a hang matter most. */
  retire(): void {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.settle();
    this.reply?.(null);
    setTimeout(() => this.thread.terminate(), 0);
  }
}

const tell = (host: LinkHost, n: FirmwareNote): void => {
  switch (n.kind) {
    case 'log': return host.log(n.time, n.text);
    case 'warn': return host.warn(n.time, n.text);
    case 'plot': return host.plotName(n.index, n.name);
    case 'mode': return host.mode(n.mode);
    case 'crash': return host.crash(n.time, n.error);
    default:
  }
};

/**
 * User firmware in a thread of its own. The simulation keeps its frame to itself and copies it across, so a program
 * that has run wild can never write into the state of the next one.
 */
export class WorkerLink implements FcLink {
  readonly frame = new Float64Array(FRAME_SIZE);
  private readonly o: WorkerLinkOptions;
  private readonly tickTimeout: number;
  private readonly bootTimeout: number;
  /** Null once the link is closed. */
  private unit: Unit | null;
  private wire: ArrayBuffer = new ArrayBuffer(FRAME_BYTES);

  constructor(o: WorkerLinkOptions) {
    this.o = o;
    this.tickTimeout = o.tickTimeoutMs ?? Math.max(120, 10 * o.hw.fc.watchdogMs);
    this.bootTimeout = o.bootTimeoutMs ?? BOOT_TIMEOUT_MS;
    clearOutputs(this.frame);
    this.unit = new Unit(o);
  }

  /** The program has stopped. Its thread is replaced now, so that the new one is warm when the boot delay is over. */
  halt(): void {
    // Closing the link fails the tick in flight, and the simulation then reports a crash. No new thread for that.
    if (!this.unit) return;
    if (!this.unit.booted && this.unit.state !== 'dead') return;
    this.unit.retire();
    this.unit = new Unit(this.o);
  }

  dispose(): void {
    this.unit?.retire();
    this.unit = null;
  }

  boot(reason: ResetReason, bootCount: number): TickResult | Promise<TickResult> {
    this.halt();
    const { unit } = this;
    if (!unit) return 'error';
    unit.booted = true;
    const code = RESET_REASONS.indexOf(reason);
    if (unit.state === 'starting') return unit.settled.then(() => this.call(unit, BOOT, code, bootCount, this.bootTimeout));
    return this.call(unit, BOOT, code, bootCount, this.bootTimeout);
  }

  tick(): TickResult | Promise<TickResult> {
    const { unit } = this;
    return unit ? this.call(unit, TICK, 0, 0, this.tickTimeout) : 'error';
  }

  private call(unit: Unit, op: number, reason: number, bootCount: number, timeout: number): TickResult | Promise<TickResult> {
    if (unit.state !== 'ready') return 'error';
    const { ctl, frame, out } = unit;
    if (!ctl || !frame || !out) return this.post(unit, op, reason, bootCount, timeout);
    frame.set(this.frame);
    ctl[CTL.reason] = reason;
    ctl[CTL.bootCount] = bootCount;
    Atomics.store(ctl, CTL.state, op);
    Atomics.notify(ctl, CTL.state);
    let s = op;
    for (let i = 0; i < SPINS && s === op; i++) s = Atomics.load(ctl, CTL.state);
    while (s === op) {
      const began = performance.now();
      const slept = Atomics.wait(ctl, CTL.state, op, timeout) === 'timed-out';
      s = Atomics.load(ctl, CTL.state);
      // Far more than the timeout has passed: the computer was asleep, not the program.
      if (slept && s === op && performance.now() - began < 3 * timeout) return 'hang';
    }
    this.frame.set(out, OUT.motor);
    return s === OK ? 'ok' : 'error';
  }

  private post(unit: Unit, op: number, reason: number, bootCount: number, timeout: number): Promise<TickResult> {
    return new Promise((resolve) => {
      new Float64Array(this.wire).set(this.frame);
      const finish = (r: TickResult): void => {
        clearTimeout(timer);
        unit.reply = null;
        // The buffer went down with the thread.
        if (this.wire.byteLength === 0) this.wire = new ArrayBuffer(FRAME_BYTES);
        resolve(r);
      };
      const timer = setTimeout(() => finish('hang'), timeout);
      unit.reply = (n) => {
        if (!n) return finish('error');
        this.wire = n.frame;
        this.frame.set(new Float64Array(n.frame, OUT.motor * 8), OUT.motor);
        finish(n.result === OK ? 'ok' : 'error');
      };
      unit.thread.post({ kind: 'call', op, reason, bootCount, frame: this.wire }, [this.wire]);
    });
  }
}
