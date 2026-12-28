import { analyse } from '../app/analysis.ts';
import { useBuild } from '../app/buildStore.ts';
import type { RigMode } from '../engine/physics/testRig.ts';
import { TEL } from '../engine/sim/telemetry.ts';
import { AXIS_COLOR } from '../engine/workbench/axes.ts';
import { t } from '../i18n/index.ts';
import { Button, Slider } from '../ui/controls.tsx';
import type { Hand } from './standStore.ts';
import { stand, useStand } from './standStore.ts';
import type { StripLine } from './StripChart.tsx';
import { StripChart } from './StripChart.tsx';

const DEG = 180 / Math.PI;
const AXES = ['roll', 'pitch', 'yaw'] as const;
const NAME = { roll: t('Roll'), pitch: t('Pitch'), yaw: t('Yaw') } as const;

const GYRO: readonly StripLine[] = AXES.map((a, i) => ({ label: NAME[a], color: AXIS_COLOR[a], slot: TEL.gyro + i, factor: DEG }));
/** The colour of an axis is the colour of the rotation about it. */
const ACCEL: readonly StripLine[] = ([t('Forward'), t('Right'), t('Down')] as const).map((label, i) => ({ label, color: AXIS_COLOR[AXES[i]!], slot: TEL.accel + i, factor: 1 / 9.80665 }));
const GYRO_RANGES = [10, 50, 100, 200, 500, 1000, 2000];
const ACCEL_RANGES = [2, 4, 8, 16];

const degrees = (rad: number): string => {
  const d = Math.round(rad * DEG);
  return `${d < 0 ? '−' : ''}${Math.abs(d)}°`;
};

const Angle = ({ at }: { at: number }) => {
  const text = useStand((s) => {
    const d = s.rec[at]! * DEG;
    return `${d < -0.05 ? '−' : ''}${Math.abs(d).toFixed(1)}°`;
  });
  return <td className="pl-3 text-right font-mono text-[13px] text-ink-100 tabular-nums">{text}</td>;
};

const Fact = ({ label, text, title }: { label: string; text: (rec: Float32Array) => string; title: string }) => {
  const value = useStand((s) => text(s.rec));
  return (
    <div className="flex justify-between gap-3" title={title}>
      <dt className="text-ink-400">{label}</dt>
      <dd className="font-mono text-[13px] text-ink-100 tabular-nums">{value}</dd>
    </div>
  );
};

const FREE: Record<RigMode, readonly (typeof AXES)[number][]> = { clamp: [], roll: ['roll'], pitch: ['pitch'], tether: AXES };
const LIMIT = { roll: 60, pitch: 60, yaw: 180 } as const;

/** Holds the drone at an attitude: the same as dragging the ball in the picture. */
const Tilt = () => {
  const rig = useStand((s) => s.rig);
  const hand = useStand((s) => s.hand);
  const testing = useStand((s) => s.testing);
  const armed = useStand((s) => s.rec[TEL.armed] === 1);
  const roll = useStand((s) => Math.round(s.rec[TEL.att]! * DEG));
  const pitch = useStand((s) => Math.round(s.rec[TEL.att + 1]! * DEG));
  const yaw = useStand((s) => Math.round(s.rec[TEL.att + 2]! * DEG));
  const now = { roll, pitch, yaw };
  const free = FREE[rig];
  if (free.length === 0) {
    return (
      <div className="grid justify-items-start gap-2">
        <p className="text-ink-300">{t('The clamp holds the drone level.')}</p>
        <Button small onClick={() => stand.setRig('tether')}>{t('Use the 3-axis stand')}</Button>
      </div>
    );
  }
  const set = (axis: (typeof AXES)[number], deg: number): void => {
    const from: Hand = hand ?? { roll: now.roll / DEG, pitch: now.pitch / DEG, yaw: now.yaw / DEG };
    const to = { ...from, [axis]: deg / DEG };
    stand.grab(to.roll, to.pitch, to.yaw);
  };
  return (
    <div>
      {free.map((a) => (
        <Slider key={a} label={NAME[a]} centred off={testing} min={-LIMIT[a]} max={LIMIT[a]} step={1} value={hand ? Math.round(hand[a] * DEG) : now[a]} format={(v) => degrees(v / DEG)} onChange={(v) => set(a, v)} />
      ))}
      <Button small off={!hand} className="mt-1" title={armed ? t('The program takes over') : t('The stand keeps this attitude until the drone is armed')} onClick={stand.letGo}>{t('Let go')}</Button>
    </div>
  );
};

/** What the sensors on the drone measure, live. */
export const SensorsPanel = () => {
  const build = useBuild((s) => s.build);
  const { circuit, fc } = analyse(build).model;
  return (
    <div className="@container grid gap-3 px-4 py-3" data-testid="sensors">
      <div className="grid items-start gap-x-6 gap-y-3 @min-[26rem]:grid-cols-2">
        <Tilt />
        <div>
          <table className="w-full">
            <caption className="sr-only">{t('Attitude in degrees')}</caption>
            <thead>
              <tr className="text-right text-[13px] text-ink-400 [&>th]:font-normal">
                <th scope="col" className="text-left">{t('Attitude')}</th>
                {AXES.map((a) => <th key={a} scope="col">{NAME[a]}</th>)}
              </tr>
            </thead>
            <tbody>
              {([[t('True'), TEL.att], [t('Program believes'), TEL.est], [t('Program wants'), TEL.set]] as const).map(([label, slot]) => (
                <tr key={label}>
                  <th scope="row" className="text-left font-normal text-ink-300">{label}</th>
                  {AXES.map((a, i) => <Angle key={a} at={slot + i} />)}
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="mt-2 border-t border-ink-700 pt-2">
            {(fc?.hasBaro || circuit.devices.baro?.ok) && <Fact label={t('Barometer')} title={t('Height above the place where the drone was switched on')} text={(r) => `${r[TEL.baroAlt]!.toFixed(2)} m`} />}
            {circuit.devices.gps?.ok && <Fact label="GPS" title={t('Satellites in use, and the accuracy they allow (HDOP, small is good)')} text={(r) => (r[TEL.gpsSats]! > 0 ? t('{n} satellites, {hdop}', { n: r[TEL.gpsSats]!, hdop: r[TEL.gpsHdop]!.toFixed(1) }) : t('searching'))} />}
            <Fact label={t('Vibration')} title={t('How strongly the propellers shake the gyro')} text={(r) => r[TEL.vibration]!.toFixed(2)} />
          </dl>
        </div>
      </div>
      <StripChart title={t('Gyro')} unit="°/s" lines={GYRO} ranges={GYRO_RANGES} digits={1} />
      <StripChart title={t('Accelerometer')} unit="g" lines={ACCEL} ranges={ACCEL_RANGES} digits={2} />
    </div>
  );
};
