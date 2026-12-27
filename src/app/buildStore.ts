import { create } from 'zustand';
import type { DroneBuild } from '../engine/workbench/build.ts';
import { parseBuild } from '../engine/workbench/build.ts';
import { getPreset } from '../engine/workbench/presets.ts';

const KEY = 'aeroforge.build';
const DEPTH = 100;
/** Edits with the same key within this time are one step for undo, e.g. everything one slider drag does. */
const MERGE_MS = 900;

interface BuildState {
  readonly build: DroneBuild;
  readonly past: readonly DroneBuild[];
  readonly future: readonly DroneBuild[];
  /** Applies a pure edit. Returning the same object means nothing changed. */
  edit(change: (build: DroneBuild) => DroneBuild, merge?: string): void;
  undo(): void;
  redo(): void;
}

const restore = (): DroneBuild => {
  try {
    const raw = localStorage.getItem(KEY);
    const { build } = raw ? parseBuild(raw) : { build: null };
    if (build) return build;
  } catch {
    // Private windows may refuse storage; the studio simply starts with a preset.
  }
  return getPreset('freestyle-5').build;
};

let last = { key: '', at: 0 };

/** The drone being built. Every workspace reads it from here. */
export const useBuild = create<BuildState>()((set) => ({
  build: restore(),
  past: [],
  future: [],
  edit: (change, merge) => set((s) => {
    const build = change(s.build);
    if (build === s.build) return s;
    const now = performance.now();
    const joined = merge !== undefined && merge === last.key && now - last.at < MERGE_MS && s.past.length > 0;
    last = { key: merge ?? '', at: now };
    return { build, past: joined ? s.past : [...s.past.slice(1 - DEPTH), s.build], future: [] };
  }),
  undo: () => set((s) => {
    const build = s.past.at(-1);
    last = { key: '', at: 0 };
    return build ? { build, past: s.past.slice(0, -1), future: [s.build, ...s.future] } : s;
  }),
  redo: () => set((s) => {
    const [build, ...future] = s.future;
    last = { key: '', at: 0 };
    return build ? { build, past: [...s.past, s.build], future } : s;
  }),
}));

let timer = 0;
const save = (): void => {
  window.clearTimeout(timer);
  timer = 0;
  try {
    localStorage.setItem(KEY, JSON.stringify(useBuild.getState().build));
  } catch {
    // Nothing to be done: the user can still export the build as a file.
  }
};
useBuild.subscribe((s, before) => {
  if (s.build !== before.build && timer === 0) timer = window.setTimeout(save, 400);
});
window.addEventListener('pagehide', () => {
  if (timer) save();
});
