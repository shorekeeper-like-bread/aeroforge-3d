import { generateCity } from '../city/cityGenerator.ts';
import { cityWorld } from '../city/cityWorld.ts';
import type { StepPlan, StepResult } from '../firmware/benchTest.ts';
import { StepTest } from '../firmware/benchTest.ts';
import type { FirmwareImage } from '../firmware/compile.ts';
import type { MissionInfo } from '../firmware/hardwareInfo.ts';
import { NO_MISSION, describeHardware } from '../firmware/hardwareInfo.ts';
import type { FirmwareError } from '../firmware/program.ts';
import type { FirmwareMode } from '../firmware/runtime.ts';
import type { FirmwareThread } from '../firmware/workerLink.ts';
import { WorkerLink } from '../firmware/workerLink.ts';
import { clamp } from '../math/index.ts';
import { compileDrone } from '../physics/droneModel.ts';
import type { Sticks } from '../physics/radio.ts';
import type { RigMode } from '../physics/testRig.ts';
import type { WindSettings } from '../physics/urbanWind.ts';
import { CollisionWorld } from '../physics/world.ts';
import type { DroneBuild } from '../workbench/build.ts';
import type { SimEvent } from './simSession.ts';
import { DT, SimSession } from './simSession.ts';
import { RecordRing, SCAN_STRIDE, TEL_STRIDE } from './telemetry.ts';

export interface RingBuffers {
  readonly data: ArrayBufferLike;
  readonly head: ArrayBufferLike;
}

export interface SimSetup {
  readonly build: DroneBuild;
  readonly image: FirmwareImage;
  /** The test stand on an empty plane, or the city with this seed. */
  readonly scene: { readonly kind: 'bench'; readonly rig: RigMode } | { readonly kind: 'city'; readonly seed: number };
  readonly seed: number;
  readonly wind: WindSettings;
  /** Flight record in shared memory with `capacity` records, or null when records have to be posted. */
  readonly records: { readonly buffers: RingBuffers; readonly capacity: number } | null;
  /** The same for the hit points of the LiDAR. Without shared memory they are posted; on the bench nobody asks. */
  readonly scans?: { readonly buffers: RingBuffers; readonly capacity: number } | null;
}

/** Faults that stay until they are taken back or the drone is repaired. */
export type LastingFault = 'rcLoss' | 'gpsJam' | 'gpsSpoof';

/** Main thread → simulation. */
export type SimCommand =
  | { readonly type: 'start'; readonly setup: SimSetup }
  | { readonly type: 'stop' }
  /** Speed of time; 0 pauses. */
  | { readonly type: 'run'; readonly timeScale: number }
  | { readonly type: 'sticks'; readonly sticks: Sticks }
  /** Back to the pad with a repaired drone; `clear` also ends all faults. */
  | { readonly type: 'respawn'; readonly clear?: boolean }
  | { readonly type: 'wind'; readonly settings: WindSettings }
  | { readonly type: 'gust'; readonly speed: number; readonly toDeg?: number }
  | { readonly type: 'killMotor'; readonly index: number }
  | { readonly type: 'fault'; readonly fault: LastingFault; readonly on: boolean }
  /** Daylight, 0 to 1. */
  | { readonly type: 'light'; readonly level: number }
  | { readonly type: 'flash'; readonly image: FirmwareImage }
  | { readonly type: 'rig'; readonly mode: RigMode }
  | { readonly type: 'grab'; readonly roll: number; readonly pitch: number; readonly yaw: number }
  | { readonly type: 'letGo' }
  | { readonly type: 'motors'; readonly duty: readonly number[] }
  | { readonly type: 'step'; readonly plan: StepPlan }
  | { readonly type: 'cancelStep' };

/** Simulation → main thread. `time` is simulated time in seconds. */
export type SimNote =
  | { readonly type: 'started' }
  | { readonly type: 'records'; readonly data: Float32Array }
  | { readonly type: 'scan'; readonly data: Float32Array }
  | { readonly type: 'event'; readonly time: number; readonly event: SimEvent }
  | { readonly type: 'log' | 'warn'; readonly time: number; readonly text: string }
  | { readonly type: 'crash'; readonly time: number; readonly error: FirmwareError }
  | { readonly type: 'plot'; readonly index: number; readonly name: string }
  | { readonly type: 'mode'; readonly mode: FirmwareMode }
  | { readonly type: 'step'; readonly result: StepResult }
  /** The simulation itself broke. It has stopped. */
  | { readonly type: 'broken'; readonly message: string };

export interface SimHostOptions {
  readonly post: (note: SimNote, transfer?: ArrayBuffer[]) => void;
  readonly spawnFirmware: () => FirmwareThread;
  readonly now?: () => number;
}

const finite = (x: number, lo: number, hi: number): number => (Number.isFinite(x) ? clamp(x, lo, hi) : lo);

const safeWind = (w: WindSettings): WindSettings => ({
  speed: finite(w.speed, 0, 30), fromDeg: Number.isFinite(w.fromDeg) ? w.fromDeg : 0, turbulence: finite(w.turbulence, 0, 1),
});

/** Pause between two looks at the clock. */
const NAP_MS = 2;
/** A longer gap (a debugger, a sleeping computer) is not made up for. */
const MAX_LAG_MS = 100;
/** Steps in one go before messages get their turn. */
const MAX_BURST = 25;

/**
 * Runs a session against the clock on the wall. Knows nothing about web workers, so the tests drive the same code on
 * Node. Commands are only applied between two steps.
 */
export class SimHost {
  private readonly o: SimHostOptions;
  private readonly now: () => number;
  private session: SimSession | null = null;
  private link: WorkerLink | null = null;
  private setup: SimSetup | null = null;
  private mission: MissionInfo = NO_MISSION;
  private ring: RecordRing | null = null;
  private scans: RecordRing | null = null;
  private lastScan = 0;
  private outbox: Float32Array<ArrayBuffer> = new Float32Array(TEL_STRIDE * MAX_BURST);
  private test: StepTest | null = null;
  private timeScale = 1;
  private last = 0;
  /** Steps owed to the clock. */
  private debt = 0;
  private busy = false;
  private stopped = false;
  private readonly queue: SimCommand[] = [];

  constructor(o: SimHostOptions) {
    this.o = o;
    this.now = o.now ?? (() => performance.now());
  }

  receive(c: SimCommand): void {
    if (c.type === 'stop') this.stop();
    else if (this.busy) this.queue.push(c);
    else this.guard(() => this.apply(c));
  }

  stop(): void {
    this.stopped = true;
    this.link?.dispose();
    this.link = null;
    this.session = null;
  }

  private guard(act: () => void): void {
    try {
      act();
    } catch (e) {
      this.broken(e);
    }
  }

  private broken(e: unknown): void {
    if (this.stopped) return;
    this.stop();
    this.o.post({ type: 'broken', message: e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e) });
  }

  private apply(c: Exclude<SimCommand, { type: 'stop' }>): void {
    if (this.stopped) return;
    if (c.type === 'start') return this.start(c.setup);
    const s = this.session;
    if (!s) return;
    switch (c.type) {
      case 'run':
        this.timeScale = clamp(c.timeScale, 0, 4) || 0;
        this.debt = 0;
        this.last = this.now();
        break;
      case 'sticks':
        // The tester has the sticks.
        if (!this.test) Object.assign(s.sticks, c.sticks);
        break;
      case 'respawn':
        this.test = null;
        if (c.clear) {
          s.radio.jammed = false;
          s.sensors.faults.gpsJam = false;
          s.sensors.faults.gpsSpoof = false;
        }
        s.respawn();
        break;
      case 'wind':
        s.wind.settings = safeWind(c.settings);
        break;
      case 'gust':
        s.wind.gust(finite(c.speed, 0, 40), undefined, Number.isFinite(c.toDeg) ? c.toDeg : undefined);
        break;
      case 'killMotor':
        s.drone.killMotor(c.index);
        break;
      case 'fault':
        if (c.fault === 'rcLoss') s.radio.jammed = c.on;
        else s.sensors.faults[c.fault] = c.on;
        break;
      case 'light':
        s.sensors.light = finite(c.level, 0, 1);
        break;
      case 'flash': {
        this.test = null;
        const old = this.link;
        this.link = this.connect(c.image);
        s.flash(this.link);
        old?.dispose();
        break;
      }
      case 'rig':
        this.test = null;
        s.setRig(c.mode);
        break;
      case 'grab':
        s.grab(c.roll, c.pitch, c.yaw);
        break;
      case 'letGo':
        s.letGo();
        break;
      case 'motors':
        s.motorTest.fill(0);
        c.duty.slice(0, s.motorTest.length).forEach((u, i) => {
          s.motorTest[i] = Number.isFinite(u) ? clamp(u, 0, 1) : 0;
        });
        break;
      case 'step':
        this.test = new StepTest(s, { ...c.plan, size: finite(c.plan.size, 0.05, 1), throttle: finite(c.plan.throttle, 0, 1) });
        break;
      case 'cancelStep':
        this.test?.release(s);
        this.test = null;
        break;
      default: {
        const unknown: never = c;
        throw new Error(`Unknown command ${JSON.stringify(unknown)}`);
      }
    }
  }

  private start(setup: SimSetup): void {
    if (this.session) throw new Error('The simulation is already running.');
    this.setup = setup;
    this.ring = setup.records && new RecordRing(TEL_STRIDE, setup.records.capacity, setup.records.buffers);
    this.scans = setup.scans ? new RecordRing(SCAN_STRIDE, setup.scans.capacity, setup.scans.buffers) : null;
    const { scene } = setup;
    const city = scene.kind === 'city' ? generateCity(scene.seed) : null;
    this.mission = city ? city.mission : NO_MISSION;
    this.link = this.connect(setup.image);
    this.session = new SimSession({
      build: setup.build, world: city ? cityWorld(city) : new CollisionWorld(), home: city ? city.home : { x: 0, y: 0, z: 0 }, mission: this.mission,
      seed: setup.seed, wind: safeWind(setup.wind), link: this.link, ...(scene.kind === 'bench' && { rig: scene.rig }),
    });
    this.session.onEvent = (event) => this.o.post({ type: 'event', time: this.session?.time ?? 0, event });
    this.last = this.now();
    this.o.post({ type: 'started' });
    void this.wake();
  }

  private connect(image: FirmwareImage): WorkerLink {
    const { post } = this.o;
    const shared = this.ring !== null;
    return new WorkerLink({
      image, shared, spawn: this.o.spawnFirmware, hw: describeHardware(compileDrone(this.setup!.build), this.mission),
      host: {
        log: (time, text) => post({ type: 'log', time, text }),
        warn: (time, text) => post({ type: 'warn', time, text }),
        plotName: (index, name) => post({ type: 'plot', index, name }),
        mode: (mode) => post({ type: 'mode', mode }),
        crash: (time, error) => post({ type: 'crash', time, error }),
      },
    });
  }

  private readonly wake = async (): Promise<void> => {
    if (this.stopped) return;
    const now = this.now();
    this.debt += (Math.min(now - this.last, MAX_LAG_MS) * this.timeScale) / (DT * 1000);
    this.last = now;
    this.busy = true;
    try {
      const steps = Math.min(MAX_BURST, Math.floor(this.debt));
      this.debt -= steps;
      // Too slow for real time: let the simulation fall behind instead of chasing the clock for ever.
      this.debt = Math.min(this.debt, 2 * MAX_BURST);
      let posted = 0;
      for (let i = 0; i < steps && this.session; i++) {
        const s = this.session;
        const result = this.test?.tick(s) ?? null;
        if (result) {
          this.test = null;
          this.o.post({ type: 'step', result });
        }
        const p = s.advance();
        if (p) await p;
        if (this.stopped) return;
        if (this.ring) {
          s.record(this.ring.data, this.ring.offset(this.ring.count));
          this.ring.commit();
        } else s.record(this.outbox, posted++ * TEL_STRIDE);
        if (s.sensors.scanCount !== this.lastScan) this.keepScan(s);
        if (this.queue.length > 0) this.drain();
      }
      if (posted > 0) {
        const data = this.outbox.slice(0, posted * TEL_STRIDE);
        this.o.post({ type: 'records', data }, [data.buffer]);
      }
    } catch (e) {
      this.broken(e);
      return;
    } finally {
      this.busy = false;
    }
    this.guard(() => this.drain());
    if (!this.stopped) setTimeout(this.wake, NAP_MS);
  };

  /** Files the points of the scan that has just been completed. */
  private keepScan(s: SimSession): void {
    this.lastScan = s.sensors.scanCount;
    if (this.setup?.scene.kind !== 'city') return;
    if (this.scans) {
      this.scans.data.set(s.sensors.scanHits, this.scans.offset(this.scans.count));
      this.scans.commit();
      return;
    }
    const data = s.sensors.scanHits.slice();
    this.o.post({ type: 'scan', data }, [data.buffer]);
  }

  private drain(): void {
    for (const c of this.queue.splice(0)) if (c.type !== 'stop') this.apply(c);
  }
}
