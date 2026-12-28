import { DEG } from '../engine/math/index.ts';
import type { DroneModel } from '../engine/physics/droneModel.ts';
import type { RecordRing } from '../engine/sim/telemetry.ts';
import { FC_PHASES, TEL, TEL_HZ } from '../engine/sim/telemetry.ts';
import { AXIS_COLOR } from '../engine/workbench/axes.ts';
import { t } from '../i18n/index.ts';
import { ticks } from '../ui/plot.ts';

/** Charts of the flight recorder and the table it is saved as. No DOM in here. */

export const GROUPS = ['attitude', 'motors', 'power', 'temperature', 'program'] as const;
export type Group = (typeof GROUPS)[number];

/** Reads one number out of the record that starts at `o`. */
type Read = (data: Float32Array, o: number) => number;

export interface Trace {
  readonly label: string;
  readonly color: string;
  readonly dash?: readonly number[];
  readonly read: Read;
}

export interface Chart {
  readonly id: string;
  readonly group: Group;
  readonly title: string;
  readonly unit: string;
  readonly digits: number;
  readonly lines: readonly Trace[];
  /** Charts with the same key share one scale, so that their heights can be compared. */
  readonly scale: string;
  /** Limits of the axis for the smallest and largest value on display. */
  readonly limits: (lo: number, hi: number) => readonly [number, number];
}

/** One colour per motor and per program channel, in an order that colour-blind readers can tell apart. */
export const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'] as const;
const TO_DEG = 1 / DEG;
const SETPOINT = '#b4bfc4';

const slot = (at: number, factor = 1): Read => (data, o) => data[o + at]! * factor;

/** The smallest range of round numbers around the values. */
export const roundLimits = (lo: number, hi: number): readonly [number, number] => {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1];
  // A constant still needs an axis with a height.
  const pad = hi - lo > 1e-6 * Math.max(1, Math.abs(hi)) ? 0 : Math.max(0.5, Math.abs(hi) * 0.1);
  const [a, b] = [lo - pad, hi + pad];
  const t = ticks(a, b, 4);
  const step = t.length > 1 ? t[1]! - t[0]! : b - a;
  return [Math.floor(a / step + 1e-6) * step || 0, Math.ceil(b / step - 1e-6) * step || 0];
};

const either = (steps: readonly number[]) => (lo: number, hi: number): readonly [number, number] => {
  const top = Math.max(Math.abs(lo), Math.abs(hi));
  const limit = steps.find((s) => s >= top) ?? steps.at(-1)!;
  return [-limit, limit];
};
const fromZero = (least: number) => (_: number, hi: number): readonly [number, number] => [0, Math.max(least, roundLimits(0, Math.max(hi, 1e-3))[1])];

/** Command that reaches the ESC of a motor, in percent. A motor without a signal wire gets nothing. */
const command = (pin: number): Read => (pin > 0 ? slot(TEL.pins + pin - 1, 100) : () => 0);

export const chartsFor = (model: DroneModel, plots: readonly string[]): Chart[] => {
  const perMotor = (read: (i: number, pin: number) => Read): Trace[] => model.sites.map((s) => ({ label: `M${s.index + 1}`, color: SERIES[s.index % SERIES.length]!, read: read(s.index, s.pin) }));
  const axis = (id: 'roll' | 'pitch' | 'yaw', title: string, i: number): Chart => ({
    id, group: 'attitude', title, unit: '°', digits: 1, scale: id === 'yaw' ? 'yaw' : 'tilt', limits: id === 'yaw' ? () => [-180, 180] : either([10, 20, 45, 90, 180]),
    lines: [{ label: t('Setpoint'), color: SETPOINT, dash: [5, 4], read: slot(TEL.set + i, TO_DEG) }, { label: t('Actual'), color: AXIS_COLOR[id], read: slot(TEL.att + i, TO_DEG) }],
  });
  return [
    axis('roll', t('Roll'), 0), axis('pitch', t('Pitch'), 1), axis('yaw', t('Yaw'), 2),
    { id: 'motors', group: 'motors', title: t('Motor commands'), unit: '%', digits: 0, scale: 'motors', limits: () => [0, 100], lines: perMotor((_, pin) => command(pin)) },
    { id: 'volts', group: 'power', title: t('Battery voltage'), unit: 'V', digits: 2, scale: 'volts', limits: (lo, hi) => (hi - lo >= 0 && hi - lo < 0.4 ? [Math.floor(lo * 2) / 2, Math.floor(lo * 2) / 2 + 1] : roundLimits(lo, hi)), lines: [{ label: t('Voltage'), color: SERIES[0], read: slot(TEL.busV) }] },
    { id: 'amps', group: 'power', title: t('Battery current'), unit: 'A', digits: 1, scale: 'amps', limits: fromZero(10), lines: [{ label: t('Current'), color: SERIES[1], read: slot(TEL.busA) }] },
    { id: 'temperature', group: 'temperature', title: t('ESC temperature'), unit: '°C', digits: 0, scale: 'temperature', limits: fromZero(60), lines: perMotor((i) => slot(TEL.escTemp + i)) },
    // Every channel of the program has a unit of its own, so each gets its own axis.
    ...plots.map((name, i): Chart => ({ id: `plot-${i}`, group: 'program', title: name, unit: '', digits: 3, scale: `plot-${i}`, limits: roundLimits, lines: [{ label: t('Value'), color: SERIES[i % SERIES.length]!, read: slot(TEL.plots + i) }] })),
  ];
};

/** The simulation goes on while a chart or a table is made. This many records at the old end are left alone: it may overwrite them. */
const MARGIN = 100;
/** First record that can be read at leisure. */
export const oldest = (ring: RecordRing): number => (ring.first > 0 ? ring.first + MARGIN : 0);

/** Which part of the record the charts show. Live it ends now; in the past it stays put until the moment on display leaves it. */
export const windowEnd = (end: number, at: number, span: number, first: number, last: number, live: boolean): number => {
  if (live) return last;
  const earliest = Math.min(last, first + span);
  let e = Math.min(last, Math.max(earliest, end));
  if (at > e || at < e - span) e = Math.min(last, Math.max(earliest, Math.round(at + span / 2)));
  return e;
};

const XYZ = ['east', 'up', 'south'] as const;
const RPY = ['roll', 'pitch', 'yaw'] as const;

/** Columns of the table. Units are part of the names. */
export const columnsFor = (model: DroneModel, plots: readonly string[]): { readonly name: string; readonly read: Read }[] => {
  const three = (names: readonly string[], name: (n: string) => string, at: number, factor = 1): { name: string; read: Read }[] => names.map((n, i) => ({ name: name(n), read: slot(at + i, factor) }));
  const motors = (name: string, at: number, factor = 1): { name: string; read: Read }[] => model.sites.map((s) => ({ name: name.replace('#', `m${s.index + 1}`), read: slot(at + s.index, factor) }));
  const taken = new Set<string>();
  /** Names come from the program: no commas, quotes or line breaks, nothing a spreadsheet takes for a formula, no doubles. */
  const clean = (name: string, i: number): string => {
    const base = `plot_${name.replace(/[^\p{L}\p{N}_]+/gu, '_') || i}`;
    const unique = taken.has(base) ? `${base}_${i}` : base;
    taken.add(unique);
    return unique;
  };
  return [
    ...three(RPY, (n) => `${n}_setpoint_deg`, TEL.set, TO_DEG), ...three(RPY, (n) => `${n}_deg`, TEL.att, TO_DEG), ...three(RPY, (n) => `${n}_estimate_deg`, TEL.est, TO_DEG),
    ...three(RPY, (n) => `${n}_rate_dps`, TEL.rate, TO_DEG), ...three(['x', 'y', 'z'], (n) => `gyro_${n}_dps`, TEL.gyro, TO_DEG), ...three(['x', 'y', 'z'], (n) => `accel_${n}_ms2`, TEL.accel),
    ...three(XYZ, (n) => `position_${n}_m`, TEL.pos), ...three(XYZ, (n) => `velocity_${n}_ms`, TEL.vel), ...three(XYZ, (n) => `gps_${n}_m`, TEL.gps), ...three(XYZ, (n) => `belief_${n}_m`, TEL.belief), ...three(XYZ, (n) => `wind_${n}_ms`, TEL.wind),
    { name: 'height_m', read: slot(TEL.agl) }, { name: 'baro_m', read: slot(TEL.baroAlt) },
    ...three(['throttle', 'roll', 'pitch', 'yaw'], (n) => `stick_${n}`, TEL.rc),
    ...model.sites.map((s) => ({ name: `m${s.index + 1}_command_pct`, read: command(s.pin) })),
    ...motors('#_rpm', TEL.rotor, 30 / Math.PI), ...motors('#_thrust_n', TEL.thrust), ...motors('#_current_a', TEL.amps), ...motors('#_esc_c', TEL.escTemp),
    { name: 'battery_v', read: slot(TEL.busV) }, { name: 'battery_a', read: slot(TEL.busA) }, { name: 'used_mah', read: slot(TEL.usedMah) },
    { name: 'rssi', read: slot(TEL.rssi) }, { name: 'link', read: slot(TEL.linkOk) }, { name: 'gps_sats', read: slot(TEL.gpsSats) }, { name: 'armed', read: slot(TEL.armed) }, { name: 'boots', read: slot(TEL.boots) },
    ...plots.map((p, i) => ({ name: clean(p, i), read: slot(TEL.plots + i) })),
  ];
};

/** The whole record, 500 rows per second. An empty cell is a value that did not exist, such as a GPS position without a fix. */
export const toCsv = (ring: RecordRing, model: DroneModel, plots: readonly string[]): string => {
  const columns = columnsFor(model, plots);
  const last = ring.count - 1;
  const first = oldest(ring);
  const rows = [['time_s', 'fc_phase', ...columns.map((c) => c.name)].join(',')];
  const { data } = ring;
  for (let k = first; k <= last; k++) {
    const o = ring.offset(k);
    let row = `${(k / TEL_HZ).toFixed(3)},${FC_PHASES[data[o + TEL.phase]!] ?? ''}`;
    for (const { read } of columns) {
      const v = read(data, o);
      row += Number.isFinite(v) ? `,${Math.round(v * 1e4) / 1e4}` : ',';
    }
    rows.push(row);
  }
  return `${rows.join('\n')}\n`;
};
