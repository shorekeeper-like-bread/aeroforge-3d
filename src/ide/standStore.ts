import { create } from 'zustand';
import { analyse } from '../app/analysis.ts';
import { useBuild } from '../app/buildStore.ts';
import { ensureFirmware, useFirmware } from '../app/firmwareStore.ts';
import { probe } from '../app/probe.ts';
import { clearSerial, sayNote } from '../app/serial.ts';
import type { StepPlan, StepResult } from '../engine/firmware/benchTest.ts';
import type { FirmwareImage } from '../engine/firmware/compile.ts';
import type { FirmwareMode } from '../engine/firmware/runtime.ts';
import type { Sticks } from '../engine/physics/radio.ts';
import { neutralSticks } from '../engine/physics/radio.ts';
import type { RigMode } from '../engine/physics/testRig.ts';
import { SimClient } from '../engine/sim/simClient.ts';
import type { SimNote } from '../engine/sim/simHost.ts';
import type { RecordRing } from '../engine/sim/telemetry.ts';
import { FC_PHASES, TEL, TEL_STRIDE } from '../engine/sim/telemetry.ts';
import type { DroneBuild } from '../engine/workbench/build.ts';
import { useIde } from './ideStore.ts';

export interface Hand {
  readonly roll: number;
  readonly pitch: number;
  readonly yaw: number;
}

interface StandState {
  readonly status: 'starting' | 'running' | 'broken';
  /** What went wrong, while `broken`. */
  readonly problem: string;
  readonly rig: RigMode;
  /** Flight record of the running simulation. */
  readonly ring: RecordRing | null;
  /** The newest record. A new array about 15 times a second, so select what you show, not the array. */
  readonly rec: Float32Array;
  /** The transmitter in the user's hands, arm switch included. */
  readonly sticks: Sticks;
  /** Motor sliders, one per pin of the flight controller. */
  readonly duty: readonly number[];
  /** Attitude at which the user holds the drone. */
  readonly hand: Hand | null;
  /** The user has found the handle. */
  readonly tilted: boolean;
  readonly mode: FirmwareMode;
  readonly plan: StepPlan;
  readonly testing: boolean;
  readonly result: StepResult | null;
  /** The run before, for comparison. Only kept while the test itself stays the same. */
  readonly earlier: StepResult | null;
}

const REFRESH_MS = 66;
/** The loop time shown is an average over at most this many records. */
const LOOPS = 100;
const PINS = 8;
const STOPPED: readonly number[] = Array.from({ length: PINS }, () => 0);

/** Everything that a restart of the drone resets inside the simulation as well. */
const atRest = (): Pick<StandState, 'duty' | 'hand' | 'testing'> => ({ duty: STOPPED, hand: null, testing: false });

export const useStand = create<StandState>()(() => ({
  status: 'starting', problem: '', rig: 'clamp', ring: null, rec: new Float32Array(TEL_STRIDE), sticks: neutralSticks(), mode: 'lowlevel',
  plan: { axis: 'roll', input: 'stick', size: 0.5, throttle: 0.5 }, result: null, earlier: null, tilted: false, ...atRest(),
}));

const { getState: get, setState: set } = useStand;

let client: SimClient | null = null;
/** What the client runs. */
let flashed: FirmwareImage | null = null;
/** Only the latest attempt to start may finish. */
let attempt = 0;

const stopClient = (): void => {
  attempt++;
  client?.dispose();
  client = null;
  flashed = null;
  probe.ring = null;
};

const onNote = (note: SimNote): void => {
  const file = flashed?.name ?? '';
  switch (note.type) {
    case 'crash': {
      const { message, line, column } = note.error;
      if (line !== null) useIde.setState({ crash: { file, message, line, column: column ?? 1 } });
      break;
    }
    case 'event':
      // The switch is a push button on this bench: it springs back when the drone does not follow it.
      if (note.event.kind === 'refused' || note.event.kind === 'disarmed' || note.event.kind === 'halted') stand.setSticks({ arm: false });
      else if (note.event.kind === 'reset') set({ duty: STOPPED });
      break;
    case 'mode':
      set({ mode: note.mode });
      break;
    case 'step': {
      const { result } = get();
      const same = result?.ok && result.plan.axis === note.result.plan.axis && result.plan.input === note.result.plan.input && result.plan.size === note.result.plan.size;
      set({ testing: false, result: note.result, earlier: same ? result : null, sticks: neutralSticks() });
      break;
    }
    case 'broken':
      stopClient();
      set({ status: 'broken', problem: note.message.split('\n')[0]!, ring: null, sticks: neutralSticks(), ...atRest() });
      break;
  }
  sayNote(note, file);
};

/** The stick position at which a program hovers: half-way for the templates, the raw duty for programs that pass it on. */
const hoverStick = (image: FirmwareImage, build: DroneBuild): number =>
  /^0[2345]_/.test(image.name) ? 0.5 : Math.round((analyse(build).performance.hoverThrottle ?? 0.5) * 100) / 100;

const start = async (): Promise<void> => {
  stopClient();
  const mine = attempt;
  clearSerial();
  set({ status: 'starting', problem: '', ring: null, sticks: neutralSticks(), result: null, earlier: null, ...atRest() });
  try {
    const { build } = useBuild.getState();
    const image = await ensureFirmware(build);
    if (mine !== attempt) return;
    flashed = image;
    client = new SimClient({ build, image, scene: { kind: 'bench', rig: get().rig }, seed: 1, wind: { speed: 0, fromDeg: 0, turbulence: 0 } }, onNote);
    if (document.hidden) client.send({ type: 'run', timeScale: 0 });
    probe.ring = client.ring;
    set((s) => ({ status: 'running', ring: client!.ring, plan: { ...s.plan, throttle: hoverStick(image, build) } }));
  } catch (e) {
    if (mine === attempt) set({ status: 'broken', problem: e instanceof Error ? e.message : String(e) });
  }
};

/** What a step test may do on each stand. */
export const freeAxes = (rig: RigMode): readonly StepPlan['axis'][] => (rig === 'clamp' ? [] : rig === 'tether' ? ['roll', 'pitch', 'yaw'] : [rig]);

/** Yaw answers to a stick rate, not to an angle: it is tested with a knock. */
const fit = (plan: StepPlan, rig: RigMode): StepPlan => {
  const axes = freeAxes(rig);
  const axis = axes.length === 0 || axes.includes(plan.axis) ? plan.axis : axes[0]!;
  return { ...plan, axis, input: axis === 'yaw' ? 'knock' : plan.input };
};

/** Lets go of the transmitter, arm switch off. */
const sendNeutral = (): void => {
  const sticks = neutralSticks();
  set({ sticks });
  client?.send({ type: 'sticks', sticks });
};

const sendMotors = (duty: readonly number[]): void => {
  set({ duty });
  client?.send({ type: 'motors', duty });
};

/** The test bench: a simulation of its own that lives as long as the bench is on screen. */
export const stand = {
  /** Starts the simulation and keeps it in step with the build and the flashed program. Returns what ends it. */
  open(): () => void {
    void start();
    const offBuild = useBuild.subscribe(({ build: b }, { build: a }) => {
      // Renaming the drone does not change it.
      if (a.parts !== b.parts || a.wires !== b.wires || a.frameId !== b.frameId) void start();
    });
    const offFlash = useFirmware.subscribe(({ image }) => {
      if (!client || !image || image === flashed) return;
      flashed = image;
      set((s) => ({ ...atRest(), result: null, earlier: null, plan: { ...s.plan, throttle: hoverStick(image, useBuild.getState().build) } }));
      // First of all: a controller that starts with the arm switch on refuses to arm.
      sendNeutral();
      client.send({ type: 'flash', image });
    });
    const onVisible = (): void => client?.send({ type: 'run', timeScale: document.hidden ? 0 : 1 });
    document.addEventListener('visibilitychange', onVisible);
    let seen = 0;
    const timer = window.setInterval(() => {
      const { ring } = get();
      if (!ring || ring.count === seen || ring.count === 0) return;
      const from = Math.max(ring.first, seen, ring.count - LOOPS);
      seen = ring.count;
      const o = ring.offset(seen - 1);
      const rec = ring.data.slice(o, o + TEL_STRIDE);
      // One pass is shorter than the browser's clock can tell: show the average.
      let ms = 0;
      for (let k = from; k < seen; k++) ms += ring.data[ring.offset(k) + TEL.loopMs]!;
      rec[TEL.loopMs] = ms / (seen - from);
      set({ rec });
    }, REFRESH_MS);
    return () => {
      offBuild();
      offFlash();
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
      stopClient();
      set({ status: 'starting', ring: null, sticks: neutralSticks(), rec: new Float32Array(TEL_STRIDE), ...atRest() });
    };
  },

  retry: (): void => void start(),

  setRig(rig: RigMode): void {
    if (rig === get().rig) return;
    sendNeutral();
    client?.send({ type: 'rig', mode: rig });
    set((s) => ({ rig, plan: fit(s.plan, rig), result: null, earlier: null, ...atRest() }));
  },

  /** Repaired drone, full battery, level again, everything switched off and on. */
  restart(): void {
    sendNeutral();
    client?.send({ type: 'respawn' });
    set(atRest());
  },

  setSticks(change: Partial<Sticks>): void {
    if (get().testing) return;
    if (change.arm) sendMotors(STOPPED);
    const sticks = { ...get().sticks, ...change };
    set({ sticks });
    client?.send({ type: 'sticks', sticks });
  },

  /** `pin` counts from 0. */
  setDuty(pin: number, value: number): void {
    sendMotors(get().duty.map((d, i) => (i === pin ? value : d)));
  },
  setAll: (pins: number, value: number): void => sendMotors(STOPPED.map((_, i) => (i < pins ? value : 0))),
  stopMotors: (): void => sendMotors(STOPPED),

  grab(roll: number, pitch: number, yaw: number): void {
    if (get().testing || get().rig === 'clamp') return;
    set({ hand: { roll, pitch, yaw }, tilted: true });
    client?.send({ type: 'grab', roll, pitch, yaw });
  },
  letGo(): void {
    set({ hand: null });
    client?.send({ type: 'letGo' });
  },

  setPlan: (change: Partial<StepPlan>): void => set((s) => ({ plan: fit({ ...s.plan, ...change }, s.rig) })),

  runStep(): void {
    const { plan, rig } = get();
    if (!client || !freeAxes(rig).includes(plan.axis)) return;
    client.send({ type: 'step', plan });
    set({ sticks: neutralSticks(), ...atRest(), testing: true });
  },
  cancelStep(): void {
    client?.send({ type: 'cancelStep' });
    set({ testing: false, sticks: neutralSticks() });
  },
};

// ── Readings ──────────────────────────────────────────────────────────────────────────────────

export const isArmed = (s: StandState): boolean => s.rec[TEL.armed] === 1;
export const phaseOf = (s: StandState): (typeof FC_PHASES)[number] => FC_PHASES[s.rec[TEL.phase]!] ?? 'off';
