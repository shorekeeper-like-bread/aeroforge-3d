import { ARENA } from './arena.ts';
import { BENCH } from './bench.ts';
import { IDE } from './ide.ts';
import { PARTS } from './parts.ts';

/**
 * The language of the interface. The English text is the key, so the code reads as before and a text without a translation
 * is a type error. The language is fixed while the page lives: `chooseLanguage` stores the choice and loads the page again.
 * Program code, compiler messages and names of products stay English.
 */
export type Language = 'en' | 'vi';
export const LANGUAGES: readonly { readonly id: Language; readonly name: string }[] = [{ id: 'en', name: 'English' }, { id: 'vi', name: 'Tiếng Việt' }];

const VI = { ...BENCH, ...PARTS, ...IDE, ...ARENA };
export type Text = keyof typeof VI;

const KEY = 'aeroforge.language';

/** The stored choice, else the language of the browser. Workers and tests have no page and stay English. */
const detect = (): Language => {
  if (typeof document === 'undefined') return 'en';
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(KEY);
  } catch {
    // Without storage the browser decides.
  }
  if (stored === 'en' || stored === 'vi') return stored;
  return navigator.language.toLowerCase().startsWith('vi') ? 'vi' : 'en';
};

export const language: Language = detect();

/** Text in the language of the interface. `{name}` stands for a value. */
export const translate = (to: Language, text: Text, values?: Readonly<Record<string, string | number>>): string => {
  const found = to === 'vi' ? VI[text] : text;
  return values ? found.replace(/\{(\w+)\}/g, (all, name: string) => String(values[name] ?? all)) : found;
};

export const t = (text: Text, values?: Readonly<Record<string, string | number>>): string => translate(language, text, values);

/** A number with its thousands apart. A comma there reads as a decimal sign in Vietnamese, so that language gets a space. */
export const grouped = (x: number, digits = 0): string => {
  const s = x.toLocaleString('en', { maximumFractionDigits: digits });
  return language === 'vi' ? s.replaceAll(',', '\u00a0') : s;
};

export const chooseLanguage = (next: Language): void => {
  if (next === language) return;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    return;
  }
  location.reload();
};
