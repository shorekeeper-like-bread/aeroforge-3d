import { create } from 'zustand';
import { useBuild } from '../app/buildStore.ts';
import { ensureFirmware, useFirmware } from '../app/firmwareStore.ts';
import { notify } from '../app/notices.ts';
import { probe } from '../app/probe.ts';
import { clearSerial, eventLine, sayNote } from '../app/serial.ts';
import { getComponent } from '../engine/catalog/registry.ts';
import type { ComponentKind } from '../engine/catalog/types.ts';
import type { City } from '../engine/city/cityGenerator.ts';
import { generateCity } from '../engine/city/cityGenerator.ts';
import type { FirmwareImage } from '../engine/firmware/compile.ts';
import type { FirmwareMode } from '../engine/firmware/runtime.ts';
import type { Sticks } from '../engine/physics/radio.ts';
import { neutralSticks } from '../engine/physics/radio.ts';
import type { WindSettings } from '../engine/physics/urbanWind.ts';
import { CollisionWorld } from '../engine/physics/world.ts';
import type { ArenaScene, Screen } from '../engine/renderer/arenaScene.ts';
import type { Weather } from '../engine/renderer/city/cityView.ts';
import type { Overlay } from '../engine/renderer/flightOverlays.ts';
import { OVERLAYS } from '../engine/renderer/flightOverlays.ts';
import type { PlaybackState } from '../engine/sim/playback.ts';
import { Playback } from '../engine/sim/playback.ts';
import { sampleRing } from '../engine/sim/renderClock.ts';
import { SimClient } from '../engine/sim/simClient.ts';
import type { LastingFault, SimNote } from '../engine/sim/simHost.ts';
import type { SimEvent } from '../engine/sim/simSession.ts';
import type { RecordRing } from '../engine/sim/telemetry.ts';
import { TEL, TEL_HZ, TEL_STRIDE } from '../engine/sim/telemetry.ts';
import type { DroneBuild } from '../engine/workbench/build.ts';
import { t } from '../i18n/index.ts';
import type { Group } from './blackbox.ts';
import { GROUPS } from './blackbox.ts';
import type { StickValues } from './gamepad.ts';
import type { ThrottleMode } from './pilot.ts';
import { Pilot, throttleModeFor } from './pilot.ts';

/** Something worth finding again on the time line. */
export interface Mark {
  readonly record: number;
  readonly kind: SimEvent['kind'];
  readonly tone: 'bad' | 'warn' | 'ok';
  readonly text: string;
}

export type PanelTab = 'fly' | 'view' | 'air' | 'faults';
export type DrawerTab = 'blackbox' | 'serial';

/** What the user has set up and finds again next time. */
interface Preferences {
  readonly screen: Screen;
  readonly overlays: Readonly<Record<Overlay, boolean>>;
  readonly weather: Weather;
  /** Hours of the day that pass in a minute. */
  readonly pace: number;
  readonly wind: WindSettings;
  readonly seed: number;
  /** On-screen sticks. */
  readonly pads: boolean;
  readonly sound: boolean;
  readonly panel: boolean;
  readonly drawer: boolean;
  /** Share of the height that the drawer takes. */
  readonly drawerHeight: number;
  /** Charts of the flight recorder, and how many seconds they show. */
  readonly charts: Readonly<Record<Group, boolean>>;
  readonly span: number;
}

interface ArenaState extends Preferences {
  readonly status: 'building' | 'starting' | 'running' | 'broken';
  readonly problem: string;
  readonly city: City | null;
  readonly ring: RecordRing | null;
  readonly scans: RecordRing | null;
  /** The moment on display, live or replayed. A new array about 15 times a second: select what you show. */
  readonly rec: Float32Array;
  readonly play: PlaybackState;
  readonly speed: number;
  /** Record on display, and the oldest and newest ones there are. */
  readonly at: number;
  readonly first: number;
  readonly last: number;
  readonly mode: FirmwareMode;
  readonly sticks: Sticks;
  readonly throttle: ThrottleMode;
  /** Why the drone did not arm the last time. */
  readonly refusal: string | null;
  /** Something broke since the last repair. */
  readonly damaged: boolean;
  readonly delivered: ReadonlySet<number>;
  readonly faults: Readonly<Record<LastingFault, boolean>>;
  /** Channels of `api.plot()` in the order of their slots. */
  readonly plots: readonly string[];
  readonly marks: readonly Mark[];
  readonly tab: PanelTab;
  readonly output: DrawerTab;
}

const KEY = 'aeroforge.arena';
const REFRESH_MS = 66;
const NO_FAULTS = { rcLoss: false, gpsJam: false, gpsSpoof: false } as const;

const DEFAULTS: Preferences = {
  screen: 'chase',
  overlays: { thrust: true, motion: true, lidar: true, gps: false, trail: true, com: false },
  weather: { hour: 17.4, haze: 2, cloud: 0.1, rain: 0 },
  pace: 0,
  wind: { speed: 3, fromDeg: 240, turbulence: 0.35 },
  seed: 7,
  pads: matchMedia('(pointer: coarse)').matches,
  sound: false,
  panel: true,
  drawer: false,
  drawerHeight: 0.4,
  charts: { attitude: true, motors: true, power: true, temperature: true, program: true },
  span: 5,
};

const within = (x: unknown, lo: number, hi: number, or: number): number => (typeof x === 'number' && x >= lo && x <= hi ? x : or);

export const MAX_SEED = 9999;

/** Settings from the last visit. Anything damaged is replaced by its default. */
const restore = (): Preferences => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Preferences>;
    const d = DEFAULTS;
    const flag = (x: unknown, or: boolean): boolean => (typeof x === 'boolean' ? x : or);
    return {
      screen: (['chase', 'orbit', 'fpv', 'split'] as const).find((x) => x === s.screen) ?? d.screen,
      overlays: Object.fromEntries(OVERLAYS.map((o) => [o, flag(s.overlays?.[o], d.overlays[o])])) as Record<Overlay, boolean>,
      weather: {
        hour: within(s.weather?.hour, 0, 24, d.weather.hour), haze: within(s.weather?.haze, 0.5, 8, d.weather.haze),
        cloud: within(s.weather?.cloud, 0, 1, d.weather.cloud), rain: within(s.weather?.rain, 0, 1, d.weather.rain),
      },
      pace: within(s.pace, 0, 4, d.pace),
      wind: { speed: within(s.wind?.speed, 0, 15, d.wind.speed), fromDeg: within(s.wind?.fromDeg, 0, 360, d.wind.fromDeg), turbulence: within(s.wind?.turbulence, 0, 1, d.wind.turbulence) },
      seed: Math.floor(within(s.seed, 1, MAX_SEED, d.seed)),
      pads: flag(s.pads, d.pads), sound: flag(s.sound, d.sound), panel: flag(s.panel, d.panel), drawer: flag(s.drawer, d.drawer),
      drawerHeight: within(s.drawerHeight, 0.2, 0.75, d.drawerHeight), span: within(s.span, 2, 60, d.span),
      charts: Object.fromEntries(GROUPS.map((g) => [g, flag(s.charts?.[g], d.charts[g])])) as Record<Group, boolean>,
    };
  } catch {
    return DEFAULTS;
  }
};

export const useArena = create<ArenaState>()(() => ({
  ...restore(),
  status: 'building', problem: '', city: null, ring: null, scans: null, rec: new Float32Array(TEL_STRIDE),
  play: 'live', speed: 1, at: 0, first: 0, last: 0, mode: 'lowlevel', sticks: neutralSticks(), throttle: 'spring',
  refusal: null, damaged: false, delivered: new Set<number>(), faults: NO_FAULTS, plots: [], marks: [], tab: 'fly', output: 'blackbox',
}));

const { getState: get, setState: set } = useArena;

const save = (): void => {
  const { screen, overlays, weather, pace, wind, seed, pads, sound, panel, drawer, drawerHeight, charts, span } = get();
  try {
    localStorage.setItem(KEY, JSON.stringify({ screen, overlays, weather, pace, wind, seed, pads, sound, panel, drawer, drawerHeight, charts, span }));
  } catch {
    // Storage may be blocked or full. The settings then last as long as the page.
  }
};

const prefer = (change: Partial<Preferences>): void => {
  set(change);
  save();
};

let scene: ArenaScene | null = null;
let client: SimClient | null = null;
/** Turns keys, on-screen sticks and gamepads into stick positions. */
export const pilot = new Pilot();
/** Stick positions that were sent last. */
let hand: StickValues = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
let flashed: FirmwareImage | null = null;
/** Only the latest attempt to start may finish. */
let attempt = 0;
/** The sky is redrawn at most once per refresh, however fast a slider moves. */
let skyStale = false;

const applySpeed = (): void => client?.send({ type: 'run', timeScale: document.hidden ? 0 : playback.simSpeed });

/** Which moment of the flight is on display. Shared with the scene. */
export const playback = new Playback(() => {
  applySpeed();
  set({ play: playback.state, speed: playback.speed });
});

const stopClient = (): void => {
  attempt++;
  client?.dispose();
  client = null;
  flashed = null;
  probe.ring = null;
  playback.follow(null);
  scene?.follow(null, null);
  arena.neutral();
};

/** Everything that belongs to one flight. */
const fresh = (): Partial<ArenaState> => ({ refusal: null, damaged: false, delivered: new Set<number>() });

const MARKED = { damage: 'bad', reset: 'bad', halted: 'bad', missed: 'warn', delivered: 'ok', armed: 'ok' } as const;

const onNote = (note: SimNote): void => {
  switch (note.type) {
    case 'event': {
      const { event } = note;
      const tone = MARKED[event.kind as keyof typeof MARKED] as Mark['tone'] | undefined;
      if (tone) set((s) => ({ marks: [...s.marks.slice(-59), { record: Math.round(note.time * TEL_HZ), kind: event.kind, tone, text: eventLine(event).text }] }));
      switch (event.kind) {
        case 'refused':
          arena.setSticks({ arm: false });
          set({ refusal: eventLine(event).text });
          break;
        case 'disarmed':
        case 'halted':
          arena.setSticks({ arm: false });
          break;
        case 'damage':
          set({ damaged: true });
          break;
        case 'delivered': {
          const i = get().city?.zones.findIndex((z) => z.name === event.zone) ?? -1;
          if (i >= 0) {
            set((s) => ({ delivered: new Set(s.delivered).add(i) }));
            scene?.city?.setZone(i, 2);
          }
          notify(t('Delivered: {zone}, {distance} m from the middle.', { zone: event.zone, distance: event.missM.toFixed(1) }), 'ok');
          break;
        }
        case 'missed':
          notify(t('The parcel missed every delivery zone.'), 'warn');
          break;
      }
      break;
    }
    case 'mode':
      set({ mode: note.mode });
      break;
    case 'plot':
      set((s) => {
        const plots = [...s.plots];
        plots[note.index] = note.name;
        return { plots };
      });
      break;
    case 'broken':
      stopClient();
      set({ status: 'broken', problem: note.message.split('\n')[0]!, ring: null, scans: null, ...fresh() });
      break;
  }
  sayNote(note, flashed?.name ?? '');
};

const setThrottleMode = (throttle: ThrottleMode): void => {
  pilot.mode = throttle;
  set({ throttle });
};

/** Lets the browser draw what the page says before a long task starts. */
const painted = (): Promise<void> => new Promise((done) => {
  // Hidden pages draw nothing, but time goes on there too.
  const timer = window.setTimeout(done, 120);
  requestAnimationFrame(() => setTimeout(() => {
    window.clearTimeout(timer);
    done();
  }, 0));
});

const fail = (mine: number, e: unknown): void => {
  if (mine === attempt) set({ status: 'broken', problem: e instanceof Error ? e.message : String(e) });
};

/** Starts the simulation in the city that is on display. */
const start = async (status: 'building' | 'starting' = 'starting'): Promise<void> => {
  stopClient();
  const mine = attempt;
  clearSerial();
  set({ status, problem: '', ring: null, scans: null, plots: [], marks: [], faults: NO_FAULTS, ...fresh() });
  try {
    const { build } = useBuild.getState();
    scene?.setBuild(build);
    for (let i = 0; i < 5; i++) scene?.city?.setZone(i, 0);
    const [image] = await Promise.all([ensureFirmware(build), scene?.warm()]);
    if (mine !== attempt) return;
    flashed = image;
    const { seed, wind } = get();
    client = new SimClient({ build, image, scene: { kind: 'city', seed }, seed: 1, wind }, onNote);
    client.send({ type: 'light', level: scene?.city?.light.level ?? 1 });
    probe.ring = client.ring;
    playback.follow(client.ring);
    applySpeed();
    scene?.follow(client.ring, client.scans);
    set({ status: 'running', ring: client.ring, scans: client.scans });
    setThrottleMode(throttleModeFor(image.code));
  } catch (e) {
    fail(mine, e);
  }
};

/** Builds the city, then starts the simulation in it. */
const load = async (): Promise<void> => {
  stopClient();
  const mine = attempt;
  set({ status: 'building', problem: '', ring: null, scans: null, ...fresh() });
  try {
    await painted();
    if (mine !== attempt || !scene) return;
    const { seed } = get();
    const known = get().city;
    const city = known?.seed === seed ? known : generateCity(seed);
    scene.setWeather(get().weather);
    scene.setCity(city, new CollisionWorld(city.prims));
    set({ city });
    await start('building');
  } catch (e) {
    fail(mine, e);
  }
};

const setWeather = (change: Partial<Weather>): void => {
  set((s) => ({ weather: { ...s.weather, ...change } }));
  skyStale = true;
};

let seen = '';
const refresh = (): void => {
  const { ring, pace, weather, rec: shown } = get();
  if (pace > 0 && playback.state === 'live' && !document.hidden) setWeather({ hour: (weather.hour + (pace * playback.speed * REFRESH_MS) / 60000) % 24 });
  if (skyStale && scene) {
    skyStale = false;
    scene.setWeather(get().weather);
    client?.send({ type: 'light', level: scene.city?.light.level ?? 1 });
  }
  if (!ring || ring.count < 2) return;
  const { at } = playback;
  const now = `${at}|${ring.count}`;
  if (now === seen) return;
  seen = now;
  const rec = new Float32Array(shown.length);
  sampleRing(ring, at, rec);
  set({ rec, at, first: ring.first, last: ring.count - 1 });
};

/** The flight arena: a simulation of its own that lives as long as the arena is on screen. */
export const arena = {
  /** Takes over a mounted scene. Returns what ends the simulation; the scene belongs to the caller. */
  open(s: ArenaScene): () => void {
    scene = s;
    s.setOverlays(get().overlays);
    s.setScreen(get().screen);
    void load();
    const offBuild = useBuild.subscribe(({ build: b }, { build: a }) => {
      // Renaming the drone does not change it.
      if (a.parts !== b.parts || a.wires !== b.wires || a.frameId !== b.frameId) void start();
    });
    const offFlash = useFirmware.subscribe(({ image }) => {
      if (!client || !image || image === flashed) return;
      flashed = image;
      // First of all: a controller that starts with the arm switch on refuses to arm.
      arena.neutral();
      client.send({ type: 'flash', image });
      set({ plots: [] });
      setThrottleMode(throttleModeFor(image.code));
    });
    document.addEventListener('visibilitychange', applySpeed);
    const timer = window.setInterval(refresh, REFRESH_MS);
    return () => {
      offBuild();
      offFlash();
      document.removeEventListener('visibilitychange', applySpeed);
      window.clearInterval(timer);
      stopClient();
      scene = null;
      save();
      set({ status: 'building', ring: null, scans: null, rec: new Float32Array(TEL_STRIDE), at: 0, first: 0, last: 0, plots: [], faults: NO_FAULTS, ...fresh() });
    };
  },

  retry: (): void => void load(),

  setSeed(seed: number): void {
    const next = Math.floor(seed);
    if (!(next >= 1 && next <= MAX_SEED) || next === get().seed) return;
    prefer({ seed: next });
    void load();
  },

  // ── Flying ──

  /** Switches of the transmitter; for the sticks see `fly`. */
  setSticks(change: Partial<Sticks>): void {
    const sticks = { ...get().sticks, ...hand, ...change };
    hand = { throttle: sticks.throttle, roll: sticks.roll, pitch: sticks.pitch, yaw: sticks.yaw };
    if (change.throttle === 0) pilot.cut();
    set({ sticks });
    client?.send({ type: 'sticks', sticks });
  },

  /** New stick positions, up to once per frame. The page hears about them less often, see `showSticks`. */
  fly(v: StickValues): void {
    if (Math.abs(v.throttle - hand.throttle) + Math.abs(v.roll - hand.roll) + Math.abs(v.pitch - hand.pitch) + Math.abs(v.yaw - hand.yaw) < 1e-4) return;
    hand = { throttle: v.throttle, roll: v.roll, pitch: v.pitch, yaw: v.yaw };
    client?.send({ type: 'sticks', sticks: { ...get().sticks, ...hand } });
  },
  showSticks(): void {
    const { sticks } = get();
    if (sticks.throttle !== hand.throttle || sticks.roll !== hand.roll || sticks.pitch !== hand.pitch || sticks.yaw !== hand.yaw) set({ sticks: { ...sticks, ...hand } });
  },

  neutral: (): void => arena.setSticks(neutralSticks()),

  arm(on: boolean): void {
    if (get().status !== 'running') return;
    // Nobody arms a drone in the past.
    if (on && playback.state !== 'live') playback.goLive();
    set({ refusal: null });
    arena.setSticks(on ? { arm: true, throttle: 0 } : { arm: false });
  },

  /** Repaired drone with a full battery on the pad. */
  respawn(): void {
    if (!client) return;
    arena.neutral();
    client.send({ type: 'respawn', clear: true });
    playback.goLive();
    scene?.look();
    for (let i = 0; i < 5; i++) scene?.city?.setZone(i, 0);
    set({ faults: NO_FAULTS, ...fresh() });
  },

  setThrottleMode,

  // ── Faults ──

  killMotor(index: number): void {
    client?.send({ type: 'killMotor', index });
  },
  setFault(fault: LastingFault, on: boolean): void {
    client?.send({ type: 'fault', fault, on });
    set((s) => ({ faults: { ...s.faults, [fault]: on } }));
  },
  gust: (speed: number): void => client?.send({ type: 'gust', speed }),

  // ── View ──

  setScreen(screen: Screen): void {
    if (screen === get().screen) return;
    prefer({ screen });
    scene?.setScreen(screen);
  },
  nextScreen(): void {
    const all = ['chase', 'orbit', 'fpv', 'split'] as const;
    arena.setScreen(all[(all.indexOf(get().screen) + 1) % all.length]!);
  },
  setOverlay(o: Overlay, on: boolean): void {
    prefer({ overlays: { ...get().overlays, [o]: on } });
    scene?.setOverlays(get().overlays);
  },
  look: (): void => scene?.look(),

  // ── Weather ──

  setWeather,
  setPace: (pace: number): void => prefer({ pace }),
  setWind(change: Partial<WindSettings>): void {
    const wind = { ...get().wind, ...change };
    prefer({ wind });
    client?.send({ type: 'wind', settings: wind });
  },

  // ── Panels ──

  setTab: (tab: PanelTab): void => set({ tab }),
  setOutput(output: DrawerTab): void {
    set({ output });
    prefer({ drawer: true });
  },
  togglePanel: (): void => prefer({ panel: !get().panel }),
  setChart: (g: Group, on: boolean): void => prefer({ charts: { ...get().charts, [g]: on } }),
  setSpan: (span: number): void => prefer({ span }),
  setDrawerHeight: (drawerHeight: number): void => prefer({ drawerHeight }),
  toggleDrawer: (): void => prefer({ drawer: !get().drawer }),
  setPads: (pads: boolean): void => prefer({ pads }),
  setSound: (sound: boolean): void => prefer({ sound }),
};

/** Record at which the drone was armed for the flight that contains `record`. */
export const armedBefore = (record: number): number => {
  const { marks } = get();
  for (let i = marks.length - 1; i >= 0; i--) if (marks[i]!.kind === 'armed' && marks[i]!.record <= record) return marks[i]!.record;
  return record;
};

// ── Readings ──────────────────────────────────────────────────────────────────────────────────

export const isArmed = (s: ArenaState): boolean => s.rec[TEL.armed] === 1;

/** Whether the drone carries something of this kind. */
export const carries = (build: DroneBuild, kind: ComponentKind): boolean => build.parts.some((p) => getComponent(p.componentId).kind === kind);
