const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export interface SourcePoint {
  /** Both count from 1. */
  readonly line: number;
  readonly column: number;
}

/** Decoded "mappings" field of a source map with one source file. */
export class SourceMap {
  /** Per generated line: triples of generated column, source line and source column, all counted from 0. */
  private readonly lines: number[][] = [];

  constructor(json: string) {
    let mappings = '';
    try {
      const raw = (JSON.parse(json) as { mappings?: unknown }).mappings;
      if (typeof raw === 'string') mappings = raw;
    } catch {
      // Without a map errors are reported without a line.
    }
    let line = 0;
    let column = 0;
    for (const row of mappings.split(';')) {
      const out: number[] = [];
      let at = 0;
      for (const segment of row.split(',')) {
        const v = decode(segment);
        if (v.length === 0) continue;
        at += v[0]!;
        if (v.length < 4) continue;
        line += v[2]!;
        column += v[3]!;
        out.push(at, line, column);
      }
      this.lines.push(out);
    }
  }

  /** Where a position of the generated code (counted from 1) comes from. */
  original(line: number, column: number): SourcePoint | null {
    const row = this.lines[line - 1];
    if (!row || row.length === 0) return null;
    let k = 0;
    while (k + 3 < row.length && row[k + 3]! <= column - 1) k += 3;
    return { line: row[k + 1]! + 1, column: row[k + 2]! + 1 };
  }
}

/** Base64 VLQ: five bits per digit, the sixth says "more follows", the lowest bit of the value is its sign. */
const decode = (text: string): number[] => {
  const out: number[] = [];
  let value = 0;
  let shift = 0;
  for (const c of text) {
    const d = DIGITS.indexOf(c);
    if (d < 0) return [];
    value += (d & 31) * 2 ** shift;
    if (d & 32) {
      shift += 5;
      continue;
    }
    out.push(value % 2 === 1 ? -(value - 1) / 2 : value / 2);
    value = shift = 0;
  }
  return out;
};
