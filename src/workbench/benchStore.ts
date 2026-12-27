import { create } from 'zustand';
import type { BenchMode, CameraPreset, Hover, OverlayFlags } from '../engine/renderer/workbenchScene.ts';
import { useBuild } from '../app/buildStore.ts';
import type { PadRef } from '../engine/workbench/build.ts';
import { findPart } from '../engine/workbench/build.ts';

interface BenchState {
  readonly mode: BenchMode;
  /** 0 closed, 1 fully exploded. */
  readonly explode: number;
  /** Each mode remembers its own helpers: the axes would hide the boards while wiring. */
  readonly overlays: Readonly<Record<BenchMode, OverlayFlags>>;
  /** Component picked in the catalog that waits for a mount. */
  readonly pending: string | null;
  readonly selection: string | null;
  readonly wire: string | null;
  /** Pad from which a wire is being drawn. */
  readonly drawing: PadRef | null;
  /** What is under the pointer. `left` and `up` say on which side of it there is room for a label. */
  readonly hover: { readonly what: Hover; readonly x: number; readonly y: number; readonly left: boolean; readonly up: boolean } | null;
  /** Counter so that the same view can be asked for twice. */
  readonly look: { readonly preset: CameraPreset | 'fit'; readonly n: number };
}

/** What the workbench shows; the build itself lives in `buildStore`. */
export const useBench = create<BenchState>()(() => ({
  mode: 'assemble', explode: 0, pending: null, selection: null, wire: null, drawing: null, hover: null,
  overlays: { assemble: { balance: true, spin: true, labels: true }, wire: { balance: false, spin: false, labels: true } },
  look: { preset: 'iso', n: 0 },
}));

const set = useBench.setState;

/** Undo, redo or another frame can take away what is selected. */
useBuild.subscribe(({ build }, before) => {
  if (build === before.build) return;
  const { selection, wire } = useBench.getState();
  const gone = selection !== null && selection !== 'frame' && !findPart(build, selection);
  const cut = wire !== null && !build.wires.some((w) => w.id === wire);
  if (gone || cut) set({ selection: gone ? null : selection, wire: cut ? null : wire });
});

/** Exploding for the wiring view is undone when it closes, unless the user moved the slider meanwhile. */
const WIRING_EXPLODE = 0.55;

export const bench = {
  setMode(mode: BenchMode): void {
    set((s) => ({
      mode, pending: null, wire: null, drawing: null,
      explode: mode === 'wire' ? Math.max(s.explode, WIRING_EXPLODE) : s.explode === WIRING_EXPLODE ? 0 : s.explode,
    }));
  },
  setExplode: (explode: number): void => set({ explode }),
  toggleOverlay: (key: keyof OverlayFlags): void => set((s) => ({ overlays: { ...s.overlays, [s.mode]: { ...s.overlays[s.mode], [key]: !s.overlays[s.mode][key] } } })),
  /** Picking the same card again puts it back. */
  pick: (id: string | null): void => set((s) => ({ pending: s.pending === id ? null : id, mode: 'assemble', selection: null, wire: null, explode: s.mode === 'wire' && s.explode === WIRING_EXPLODE ? 0 : s.explode })),
  select: (selection: string | null): void => set({ selection, wire: null }),
  selectWire: (wire: string | null): void => set({ wire, selection: null }),
  look: (preset: CameraPreset | 'fit'): void => set((s) => ({ look: { preset, n: s.look.n + 1 } })),
};
