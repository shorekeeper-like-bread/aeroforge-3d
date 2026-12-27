import { describe, expect, it } from 'vitest';
import { SERIES, chartsFor, columnsFor, roundLimits, toCsv, windowEnd } from '../../src/arena/blackbox.ts';
import type { DroneModel } from '../../src/engine/physics/droneModel.ts';
import { compileDrone } from '../../src/engine/physics/droneModel.ts';
import { RecordRing, TEL, TEL_STRIDE } from '../../src/engine/sim/telemetry.ts';
import { getPreset } from '../../src/engine/workbench/presets.ts';

const model = (id: string): DroneModel => compileDrone(getPreset(id).build);
/** Record k holds k in the roll, k/2 in the battery voltage. */
const recorded = (records: number, room = 1000): RecordRing => {
  const ring = new RecordRing(TEL_STRIDE, room, RecordRing.allocate(TEL_STRIDE, room, false));
  for (let k = 0; k < records; k++) {
    const o = ring.offset(k);
    ring.data[o + TEL.att] = (k * Math.PI) / 180;
    ring.data[o + TEL.busV] = k / 2;
    ring.data[o + TEL.phase] = 2;
    ring.data[o + TEL.gps] = NaN;
    ring.commit();
  }
  return ring;
};

describe('charts of the flight recorder', () => {
  it('shows every motor of the frame in a colour of its own, and the same colour in every chart', () => {
    for (const [id, motors] of [['freestyle-5', 4], ['hex-8', 6]] as const) {
      const charts = chartsFor(model(id), []);
      const commands = charts.find((c) => c.id === 'motors')!;
      const heat = charts.find((c) => c.id === 'temperature')!;
      expect(commands.lines.map((l) => l.label)).toEqual(Array.from({ length: motors }, (_, i) => `M${i + 1}`));
      expect(new Set(commands.lines.map((l) => l.color)).size).toBe(motors);
      expect(heat.lines.map((l) => l.color)).toEqual(commands.lines.map((l) => l.color));
    }
  });

  it('reads the command of a motor from the pin that it is wired to, not from its number', () => {
    const m = model('freestyle-5');
    const crossed = { ...m, sites: m.sites.map((s) => ({ ...s, pin: s.index === 0 ? 3 : s.index === 2 ? 0 : s.pin })) };
    const data = new Float32Array(TEL_STRIDE);
    data[TEL.pins + 2] = 0.7;
    const read = chartsFor(crossed, []).find((c) => c.id === 'motors')!.lines.map((l) => l.read(data, 0));
    expect(read[0]).toBeCloseTo(70, 4);
    // No signal wire, no command.
    expect(read[2]).toBe(0);
  });

  it('gives each program channel its own chart, colour and axis', () => {
    const own = chartsFor(model('hex-8'), ['alt', 'alt', 'P']).filter((c) => c.group === 'program');
    expect(own.map((c) => c.title)).toEqual(['alt', 'alt', 'P']);
    expect(new Set(own.map((c) => c.scale)).size).toBe(3);
    expect(new Set(own.map((c) => c.id)).size).toBe(3);
    expect(own[2]!.lines[0]!.color).toBe(SERIES[2]);
  });

  it('compares roll and pitch on one scale', () => {
    const c = chartsFor(model('hex-8'), []);
    expect(c[0]!.scale).toBe(c[1]!.scale);
    expect(c[0]!.limits(-3, 12)).toEqual([-20, 20]);
    expect(c[0]!.limits(-179, 12)).toEqual([-180, 180]);
    expect(c[0]!.limits(Infinity, -Infinity)).toEqual([-180, 180]);
  });

  it('has an axis with a height for any values', () => {
    for (const [lo, hi] of [[0, 0], [5, 5], [-1e9, 1e9], [1e-7, 2e-7], [3.1, 3.4], [-0.02, 0.9], [1e30, 1e30], [Infinity, -Infinity]] as const) {
      const [a, b] = roundLimits(lo, hi);
      expect(b).toBeGreaterThan(a);
      if (lo <= hi) {
        expect(a).toBeLessThanOrEqual(lo + 1e-9);
        expect(b).toBeGreaterThanOrEqual(hi - 1e-9);
      }
    }
    for (const c of chartsFor(model('hex-8'), ['x'])) for (const [lo, hi] of [[0, 0], [16.1, 16.2], [-5, 300], [Infinity, -Infinity]] as const) {
      const [a, b] = c.limits(lo, hi);
      expect(b, `${c.id} ${lo} ${hi}`).toBeGreaterThan(a);
      expect(Number.isFinite(a) && Number.isFinite(b)).toBe(true);
    }
  });
});

describe('stretch of time on display', () => {
  it('follows the flight live', () => {
    expect(windowEnd(100, 9000, 2500, 0, 9000, true)).toBe(9000);
  });

  it('stays put while the moment is inside, and centres it when it left', () => {
    expect(windowEnd(9000, 8000, 2500, 0, 9000, false)).toBe(9000);
    expect(windowEnd(9000, 6000, 2500, 0, 9000, false)).toBe(7250);
    expect(windowEnd(7250, 7300, 2500, 0, 9000, false)).toBe(8550);
  });

  it('never leaves the record', () => {
    expect(windowEnd(9000, 10, 2500, 0, 9000, false)).toBe(2500);
    expect(windowEnd(0, 5, 2500, 0, 40, false)).toBe(40);
    expect(windowEnd(5000, 4600, 2500, 4500, 34499, false)).toBe(7000);
  });
});

describe('CSV of the flight', () => {
  it('writes one row per record with the right numbers', () => {
    const m = model('freestyle-5');
    const rows = toCsv(recorded(20), m, ['alt']).trimEnd().split('\n').map((r) => r.split(','));
    expect(rows).toHaveLength(21);
    expect(new Set(rows.map((r) => r.length))).toEqual(new Set([columnsFor(m, ['alt']).length + 2]));
    const at = (name: string, row: number): string => rows[row]![rows[0]!.indexOf(name)]!;
    expect(at('time_s', 11)).toBe('0.020');
    expect(at('fc_phase', 11)).toBe('running');
    expect(at('roll_deg', 11)).toBe('10');
    expect(at('battery_v', 11)).toBe('5');
    expect(at('gps_east_m', 11)).toBe('');
  });

  it('leaves out the rows that the simulation is about to overwrite', () => {
    const rows = toCsv(recorded(2500), model('freestyle-5'), []).trimEnd().split('\n').slice(1);
    expect(rows).toHaveLength(899);
    expect(Number(rows[0]!.split(',')[0])).toBeCloseTo(1601 / 500, 6);
    expect(Number(rows.at(-1)!.split(',')[0])).toBeCloseTo(2499 / 500, 6);
  });

  it('keeps column names safe and different, whatever the program calls its channels', () => {
    const names = columnsFor(model('hex-8'), ['=SUM(A1)', 'a,b', 'a b', 'a"b', '\n', '', 'độ cao']).map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(n).toMatch(/^[\p{L}][\p{L}\p{M}\p{N}_]*$/u);
    expect(names).toContain('plot_độ_cao');
  });
});
