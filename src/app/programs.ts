import { create } from 'zustand';
import { t } from '../i18n/index.ts';
import { notify } from './notices.ts';

const KEY = 'aeroforge.programs';
const MAX_NAME = 60;

const FILES = import.meta.glob<string>('../engine/firmware/templates/*.ts', { query: '?raw', import: 'default', eager: true });

/** The programs that come with the studio, by file name. */
export const TEMPLATES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(FILES).map(([path, text]) => [path.slice(path.lastIndexOf('/') + 1), text.replaceAll('\r\n', '\n')]),
);

export const BLANK_LOOP = '01_Blank_Starter.ts';

/** Where a new autonomy program starts. */
export const BLANK_MISSION = `/**
 * The built-in stabilizer flies, this program decides where to. missionLoop() runs 50 times per second.
 * Every command to \`nav\` stays active until another one replaces it.
 */

let step = 0;

export function init(hw: Hardware): void {
  hw.config.maxSpeed = 6;
  step = 0;
}

export function missionLoop(dt: number, sensors: Sensors, rc: RcInput, nav: Autopilot, api: FcApi): void {
  if (!rc.armed) {
    step = 0;
    return;
  }
  if (step === 0) {
    nav.takeoff(10);
    api.log('Climbing to 10 m');
    step = 1;
  } else if (step === 1 && nav.altM > 9.5) {
    nav.goTo(30, 0);
    api.log('Flying 30 m north');
    step = 2;
  } else if (step === 2 && nav.north > 29) {
    nav.land();
    api.log('Landing');
    step = 3;
  }

  api.plot('height', nav.altM);
  void dt;
  void sensors;
}
`;

interface ProgramState {
  /** What the user wrote: own programs and changed templates. */
  readonly edits: Readonly<Record<string, string>>;
  /** The file in the editor. */
  readonly open: string;
}

const isText = (v: unknown): v is string => typeof v === 'string';

const restore = (): ProgramState => {
  const fresh: ProgramState = { edits: {}, open: Object.keys(TEMPLATES).find((n) => n.startsWith('02')) ?? BLANK_LOOP };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { edits?: unknown; open?: unknown } | null;
    if (typeof raw?.edits !== 'object' || raw.edits === null) return fresh;
    const edits = Object.fromEntries(Object.entries(raw.edits).filter((e): e is [string, string] => e[0].endsWith('.ts') && isText(e[1])));
    return { edits, open: isText(raw.open) && (raw.open in TEMPLATES || raw.open in edits) ? raw.open : fresh.open };
  } catch {
    return fresh;
  }
};

/** The files of the firmware editor. They live in this browser until they are saved as files. */
export const usePrograms = create<ProgramState>()(restore);

export const isTemplate = (name: string): boolean => name in TEMPLATES;

export const sourceOf = (name: string): string => usePrograms.getState().edits[name] ?? TEMPLATES[name] ?? '';

/** Something every file system accepts, ending in .ts. */
export const fileName = (raw: string): string => {
  const stem = raw
    .normalize('NFC')
    .replace(/\.ts$/i, '')
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, MAX_NAME);
  return `${stem || 'Program'}.ts`;
};

const freeName = (name: string, taken: Readonly<Record<string, string>>): string => {
  const stem = name.slice(0, -3);
  let free = name;
  for (let i = 2; free in taken || free in TEMPLATES; i++) free = `${stem}_${i}.ts`;
  return free;
};

export const programs = {
  open(name: string): void {
    const { edits } = usePrograms.getState();
    if (name in TEMPLATES || name in edits) usePrograms.setState({ open: name });
  },

  edit(name: string, source: string): void {
    usePrograms.setState(({ edits }) => {
      if (edits[name] === source) return { edits };
      if (TEMPLATES[name] !== source) return { edits: { ...edits, [name]: source } };
      // Back to the original: nothing of the user's is left to keep.
      const { [name]: _, ...rest } = edits;
      return { edits: rest };
    });
  },

  /** Adds a program and opens it. Returns the name it got. */
  create(wanted: string, source: string): string {
    const { edits } = usePrograms.getState();
    const name = freeName(fileName(wanted), edits);
    usePrograms.setState({ edits: { ...edits, [name]: source.replaceAll('\r\n', '\n') }, open: name });
    return name;
  },

  /** Deletes an own program, or takes a template back to its original. */
  discard(name: string): void {
    usePrograms.setState(({ edits, open }) => {
      const { [name]: _, ...rest } = edits;
      return { edits: rest, open: open === name && !isTemplate(name) ? BLANK_LOOP : open };
    });
  },
};

let timer = 0;
let warned = false;
const save = (): void => {
  window.clearTimeout(timer);
  timer = 0;
  try {
    localStorage.setItem(KEY, JSON.stringify(usePrograms.getState()));
    warned = false;
  } catch {
    if (!warned) notify(t('This browser does not store the programs. Save them as files before you close the page.'), 'warn');
    warned = true;
  }
};
usePrograms.subscribe(() => {
  if (timer === 0) timer = window.setTimeout(save, 400);
});
window.addEventListener('pagehide', () => {
  if (timer) save();
});
