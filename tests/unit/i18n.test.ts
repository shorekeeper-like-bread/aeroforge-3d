import { describe, expect, it } from 'vitest';
import { ARENA } from '../../src/i18n/arena.ts';
import { BENCH } from '../../src/i18n/bench.ts';
import { IDE } from '../../src/i18n/ide.ts';
import { PARTS } from '../../src/i18n/parts.ts';
import { language, translate } from '../../src/i18n/index.ts';

const parts = [Object.entries(BENCH), Object.entries(PARTS), Object.entries(IDE), Object.entries(ARENA)] as readonly (readonly (readonly [string, string])[])[];
const holes = (s: string): string[] => (s.match(/\{\w+\}/g) ?? []).toSorted();

describe('Vietnamese interface', () => {
  it('keeps every value of a text and the spaces at its ends', () => {
    for (const [en, vi] of parts.flat()) {
      expect(holes(vi), en).toEqual(holes(en));
      expect(vi.trim(), en).not.toBe('');
      expect([/^\s/.test(vi), /\s$/.test(vi)], en).toEqual([/^\s/.test(en), /\s$/.test(en)]);
      // One way to write accented letters, or searching and comparing fails.
      expect(vi, en).toBe(vi.normalize('NFC'));
    }
  });

  it('translates a text the same way everywhere', () => {
    const seen = new Map<string, string>();
    for (const [en, vi] of parts.flat()) {
      expect(seen.get(en) ?? vi, en).toBe(vi);
      seen.set(en, vi);
    }
  });

  it('is off in tests and workers, and fills in values', () => {
    expect(language).toBe('en');
    expect(translate('vi', 'Motor {n}', { n: 3 })).toBe('Động cơ 3');
    expect(translate('en', 'Motor {n}', { n: 3 })).toBe('Motor 3');
  });
});
