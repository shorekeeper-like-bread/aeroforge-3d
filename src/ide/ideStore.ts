import { create } from 'zustand';
import { flashProgram, useFirmware } from '../app/firmwareStore.ts';
import { useBuild } from '../app/buildStore.ts';
import { notify } from '../app/notices.ts';
import { usePrograms } from '../app/programs.ts';
import { say } from '../app/serial.ts';
import type { Diagnostic } from '../engine/firmware/compile.ts';
import { t } from '../i18n/index.ts';

export interface Problem {
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly line: number;
  readonly column: number;
  /** `flight`: it happened while the program was running. */
  readonly source: 'compiler' | 'types' | 'flight';
}

export interface Crash {
  readonly file: string;
  readonly message: string;
  readonly line: number;
  readonly column: number;
}

export type BenchTab = 'motors' | 'radio' | 'sensors' | 'step';

interface Layout {
  /** Share of the width that belongs to the code, and of its height that belongs to the console. */
  readonly codeWidth: number;
  readonly drawerHeight: number;
  /** Share of the bench that belongs to the picture. */
  readonly viewHeight: number;
}

interface IdeState extends Layout {
  readonly drawer: 'console' | 'problems';
  readonly tab: BenchTab;
  /** Which half is visible in a narrow window. */
  readonly side: 'code' | 'bench';
  /** Why the last attempt to flash failed. */
  readonly rejected: { readonly file: string; readonly errors: readonly Diagnostic[] } | null;
  /** The last uncaught error of the running program. */
  readonly crash: Crash | null;
  /** What the editor underlines in the open file. */
  readonly problems: readonly Problem[];
  /** The editor scrolls here; a new object every time. */
  readonly target: { readonly file: string; readonly line: number; readonly column: number } | null;
}

const KEY = 'aeroforge.ide';
const LAYOUT: Layout = { codeWidth: 0.56, drawerHeight: 0.28, viewHeight: 0.46 };

const restore = (): Layout => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Layout> | null;
    const share = (v: unknown, or: number): number => (typeof v === 'number' && v > 0.05 && v < 0.95 ? v : or);
    return { codeWidth: share(raw?.codeWidth, LAYOUT.codeWidth), drawerHeight: share(raw?.drawerHeight, LAYOUT.drawerHeight), viewHeight: share(raw?.viewHeight, LAYOUT.viewHeight) };
  } catch {
    return LAYOUT;
  }
};

export const useIde = create<IdeState>()(() => ({
  ...restore(), drawer: 'console', tab: 'motors', side: 'code', rejected: null, crash: null, problems: [], target: null,
}));

useIde.subscribe((s, before) => {
  if (s.codeWidth === before.codeWidth && s.drawerHeight === before.drawerHeight && s.viewHeight === before.viewHeight) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ codeWidth: s.codeWidth, drawerHeight: s.drawerHeight, viewHeight: s.viewHeight }));
  } catch {
    // The layout is only a convenience.
  }
});

export const ide = {
  /** Opens a file at a position. */
  reveal(file: string, line: number, column: number): void {
    usePrograms.setState({ open: file });
    useIde.setState({ side: 'code', target: { file, line, column } });
  },

  /** Compiles the open program and writes it to the flight controller. */
  async flash(): Promise<void> {
    const file = usePrograms.getState().open;
    try {
      const result = await flashProgram(file, useBuild.getState().build);
      if (result.ok) {
        useIde.setState({ rejected: null, crash: null, drawer: 'console' });
        notify(t('{file} is on the flight controller.', { file }), 'ok');
        return;
      }
      useIde.setState({ rejected: { file, errors: result.errors }, drawer: 'problems' });
      const n = result.errors.length;
      const kept = Boolean(useFirmware.getState().image);
      notify(
        n === 1
          ? (kept ? t('Not flashed: one syntax error in {file}. The flight controller keeps its old program.', { file }) : t('Not flashed: one syntax error in {file}.', { file }))
          : (kept ? t('Not flashed: {n} syntax errors in {file}. The flight controller keeps its old program.', { n, file }) : t('Not flashed: {n} syntax errors in {file}.', { n, file })),
        'bad',
      );
    } catch (e) {
      say('error', t('The compiler could not be started: {reason}', { reason: e instanceof Error ? e.message : String(e) }));
      notify(t('The compiler could not be started. The console has the details.'), 'bad');
    }
  },
};
