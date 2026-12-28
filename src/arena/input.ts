import { create } from 'zustand';
import { arena, pilot, playback, useArena } from './arenaStore.ts';
import type { PadInput } from './pilot.ts';
import { STICK_KEYS } from './pilot.ts';
import type { PadProfile, StickValues } from './gamepad.ts';
import { Calibration, defaultProfile, parseProfile, readPad } from './gamepad.ts';

/** Keyboard and gamepad of the arena. */

const KEY = 'aeroforge.gamepads';
/** The page shows stick positions this often. */
const SHOW_MS = 33;

/** Records between two pictures. */
export const FRAME = 8;

export interface PadState {
  /** Name of the device in use, or null. */
  readonly name: string | null;
  readonly standard: boolean;
  readonly profile: PadProfile;
  readonly raw: readonly number[];
  readonly calibrating: Calibration | null;
}

export const usePad = create<PadState>()(() => ({ name: null, standard: true, profile: defaultProfile(true), raw: [], calibrating: null }));

const stored = (): Record<string, unknown> => {
  try {
    const x: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return typeof x === 'object' && x !== null ? (x as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

export const pads = {
  setProfile(profile: PadProfile): void {
    usePad.setState({ profile });
    const { name } = usePad.getState();
    if (!name) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...stored(), [name]: profile }));
    } catch {
      // Without storage the calibration lasts until the page is closed.
    }
  },
  calibrate: (): void => usePad.setState((s) => ({ calibrating: new Calibration(s.raw) })),
  finish(): void {
    const { calibrating, profile } = usePad.getState();
    if (calibrating) pads.setProfile(calibrating.apply(profile));
    usePad.setState({ calibrating: null });
  },
  cancel: (): void => usePad.setState({ calibrating: null }),
  reset(): void {
    pads.setProfile(defaultProfile(usePad.getState().standard));
  },
};

const TEXT = 'input:not([type="checkbox"], [type="radio"], [type="range"]), select, textarea, [contenteditable="true"], dialog *';
/** Controls with arrow keys of their own. */
const ARROWS = 'input, [role="tab"], [role="toolbar"] *, [role="separator"], [role="log"]';
const PRESSABLE = 'button, a, input, summary, [role="tab"]';

const COMMANDS: Readonly<Record<string, () => void>> = {
  Space: () => playback.toggle(),
  KeyT: () => arena.arm(!useArena.getState().sticks.arm),
  KeyR: () => arena.respawn(),
  KeyC: () => arena.nextScreen(),
  KeyL: () => playback.goLive(),
  Comma: () => playback.step(pilot.full ? -1 : -FRAME),
  Period: () => playback.step(pilot.full ? 1 : FRAME),
  ...Object.fromEntries(([1, 2, 3, 4] as const).map((n) => [`Digit${n}`, () => {
    const aux = `aux${n}` as const;
    arena.setSticks({ [aux]: useArena.getState().sticks[aux] > 0.5 ? 0 : 1 });
  }])),
};
/** Keys that go on while they are held down. */
const REPEATING = new Set(['Comma', 'Period']);

const values: StickValues = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
/** Buttons of the standard layout. */
const BUTTON = { a: 0, b: 1, lb: 4, rb: 5, view: 8, menu: 9 } as const;

/** Who flies with the letters also wants to turn with the arrows: a tab that was clicked before must not keep them. */
const release = (at: Element): void => {
  if (at instanceof HTMLElement && at.matches(ARROWS)) at.blur();
};

/** Listens until the returned function is called. */
export const listen = (): (() => void) => {
  const stop = new AbortController();
  const { signal } = stop;

  const on = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    pilot.full = e.shiftKey;
    const at = e.target instanceof Element ? e.target : document.body;
    if (at.matches(TEXT)) return;
    if (STICK_KEYS.has(e.code)) {
      if (e.code.startsWith('Arrow') && at.matches(ARROWS)) return;
      e.preventDefault();
      release(at);
      pilot.press(e.code);
      return;
    }
    const command = COMMANDS[e.code];
    if (!command || (e.repeat && !REPEATING.has(e.code)) || (e.code === 'Space' && at.matches(PRESSABLE))) return;
    e.preventDefault();
    if (e.code === 'KeyT') release(at);
    command();
  };
  window.addEventListener('keydown', on, { signal });
  window.addEventListener('keyup', (e) => {
    pilot.full = e.shiftKey;
    pilot.release(e.code);
  }, { signal });
  window.addEventListener('blur', () => pilot.releaseAll(), { signal });

  // ── Gamepad ──
  let buttons: readonly boolean[] = [];
  let armed: boolean | null = null;
  const poll = (): PadInput | null => {
    const found = navigator.getGamepads().find((p) => p?.connected && p.axes.length >= 4) ?? null;
    const now = usePad.getState();
    if (!found) {
      if (now.name !== null) usePad.setState({ name: null, raw: [], calibrating: null });
      [buttons, armed] = [[], null];
      return null;
    }
    const { axes } = found;
    if (found.id !== now.name) {
      const standard = found.mapping === 'standard';
      usePad.setState({ name: found.id, standard, profile: parseProfile(stored()[found.id]) ?? defaultProfile(standard), raw: [...axes], calibrating: null });
      [buttons, armed] = [found.buttons.map((b) => b.pressed), null];
      return null;
    }
    now.calibrating?.feed(axes);
    const { profile } = now;
    const pressed = found.buttons.map((b) => b.pressed);
    if (found.mapping === 'standard') {
      const hit = (i: number): boolean => pressed[i] === true && buttons[i] !== true;
      if (hit(BUTTON.menu)) COMMANDS.KeyT!();
      if (hit(BUTTON.view)) COMMANDS.KeyC!();
      if (hit(BUTTON.a)) COMMANDS.Space!();
      if (hit(BUTTON.b)) COMMANDS.KeyR!();
      if (hit(BUTTON.lb)) COMMANDS.Digit1!();
      if (hit(BUTTON.rb)) COMMANDS.Digit2!();
    }
    buttons = pressed;
    const lever = axes[profile.armAxis];
    if (lever !== undefined) {
      const up = lever > 0.5;
      // The first look only learns where the switch stands.
      if (armed !== null && up !== armed) arena.arm(up);
      armed = up;
    }
    // The sticks do not fly while they are being measured.
    if (now.calibrating) return null;
    readPad(axes, profile, values);
    return { ...values, sprung: profile.sprung };
  };

  let last = performance.now();
  let shown = 0;
  let frame = 0;
  const tick = (now: number): void => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const pad = poll();
    const { status, play } = useArena.getState();
    if (status === 'running' && play === 'live') arena.fly(pilot.update(dt, pad));
    if (now - shown < SHOW_MS) return;
    shown = now;
    arena.showSticks();
    const state = usePad.getState();
    if (state.name !== null) {
      const raw = navigator.getGamepads().find((p) => p?.id === state.name)?.axes;
      if (raw && raw.some((x, i) => Math.abs(x - (state.raw[i] ?? 0)) > 0.004)) usePad.setState({ raw: [...raw] });
    }
  };
  frame = requestAnimationFrame(tick);

  return () => {
    stop.abort();
    cancelAnimationFrame(frame);
    pilot.releaseAll();
    pilot.cut();
    usePad.setState({ calibrating: null });
  };
};
