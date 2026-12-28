import { useBuild } from '../app/buildStore.ts';
import { TEL } from '../engine/sim/telemetry.ts';
import { t } from '../i18n/index.ts';
import { Button, Choice, Section, Select, Slider, Switch } from '../ui/controls.tsx';
import { Icon } from '../ui/icons.tsx';
import { arena, carries, useArena } from './arenaStore.ts';
import type { Channel } from './gamepad.ts';
import { CHANNELS, readAxis } from './gamepad.ts';
import { pads, usePad } from './input.ts';

const KEYS: readonly (readonly [keys: string, what: string])[] = [
  ['Q E', t('Up, down')], ['W S', t('Forward, back')], ['A D', t('Left, right')], ['← →', t('Turn')], ['Shift', t('Full stick travel')], ['T', t('Arm, disarm')], ['R', t('Repair and reset')],
  ['1 – 4', t('AUX switches')], ['C', t('Next camera')], ['Space', t('Pause, play')], [', .', t('One picture back, on')], ['L', t('Back to live')],
];
const NAMES: Record<Channel, string> = { throttle: t('Throttle'), yaw: t('Yaw'), pitch: t('Pitch'), roll: t('Roll') };
const AUX = ['aux1', 'aux2', 'aux3', 'aux4'] as const;
const POSITIONS = [{ value: -1, label: t('Low') }, { value: 0, label: t('Mid') }, { value: 1, label: t('High') }] as const;

const Meter = ({ value }: { value: number }) => (
  <span className="relative block h-1.5 rounded-full bg-ink-700">
    <span className="absolute top-1/2 size-2.5 -translate-1/2 rounded-full bg-accent" style={{ left: `${(value + 1) * 50}%` }} />
  </span>
);

/** Gamepad or USB transmitter: live values, calibration, assignment of the axes. */
const Controller = () => {
  const { name, standard, profile, raw, calibrating } = usePad();
  if (name === null) {
    return <p className="text-ink-400">{t('Connect a game controller or a USB radio transmitter and move a stick or press a button.')}</p>;
  }
  const missing = calibrating?.missing(profile) ?? [];
  const change = (c: Channel, what: Partial<(typeof profile.axes)[Channel]>): void => pads.setProfile({ ...profile, axes: { ...profile.axes, [c]: { ...profile.axes[c], ...what } } });
  return (
    <div className="grid gap-3" data-testid="controller">
      <p className="truncate text-ink-100" title={name}>{name.replace(/\s*\(.*$/, '')}</p>
      <table className="w-full">
        <thead className="sr-only"><tr><th>{t('Channel')}</th><th>{t('Position')}</th><th>{t('Axis')}</th><th>{t('Reversed')}</th></tr></thead>
        <tbody>
          {CHANNELS.map((c) => (
            <tr key={c}>
              <th scope="row" className="w-16 py-1 text-left font-normal text-ink-300">{NAMES[c]}</th>
              <td className="px-2"><Meter value={readAxis(raw[profile.axes[c].axis], profile.axes[c], profile.deadband)} /></td>
              <td className="w-15">
                <select aria-label={t('Axis for {channel}', { channel: NAMES[c].toLowerCase() })} className="field !h-7" value={profile.axes[c].axis} onChange={(e) => change(c, { axis: Number(e.currentTarget.value) })}>
                  {raw.map((_, i) => <option key={i} value={i}>{i + 1}</option>)}
                </select>
              </td>
              <td className="w-8 text-right"><input type="checkbox" className="size-4 align-middle" title={t('Reverse')} aria-label={t('Reverse {channel}', { channel: NAMES[c].toLowerCase() })} checked={profile.axes[c].invert} onChange={(e) => change(c, { invert: e.currentTarget.checked })} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <Slider label={t('Deadband')} value={profile.deadband} min={0} max={0.3} step={0.01} format={(v) => `${Math.round(v * 100)} %`} onChange={(deadband) => pads.setProfile({ ...profile, deadband })} />
      <Switch label={t('Throttle stick has a spring')} checked={profile.sprung} onChange={(sprung) => pads.setProfile({ ...profile, sprung })} />
      {!standard && (
        <Select label={t('Arm switch')} value={profile.armAxis} onChange={(e) => pads.setProfile({ ...profile, armAxis: Number(e.currentTarget.value) })}>
          <option value={-1}>{t('None')}</option>
          {raw.map((_, i) => <option key={i} value={i}>{t('Axis {n}', { n: i + 1 })}</option>)}
        </Select>
      )}
      {calibrating ? (
        <div className="grid gap-2">
          <p role="status" className="text-ink-200">{missing.length > 0 ? t('Move every stick to all its ends. Still missing: {channels}.', { channels: missing.map((c) => NAMES[c].toLowerCase()).join(', ') }) : t('All sticks measured.')}</p>
          <div className="flex gap-2"><Button small tone="solid" onClick={pads.finish}>{t('Save')}</Button><Button small tone="quiet" onClick={pads.cancel}>{t('Cancel')}</Button></div>
        </div>
      ) : (
        <div className="flex gap-2"><Button small title={t('Let go of the sticks first')} onClick={pads.calibrate}>{t('Calibrate')}</Button><Button small tone="quiet" onClick={pads.reset}>{t('Reset')}</Button></div>
      )}
      {standard && <p className="text-[13px] text-ink-400">{t('Menu arms, View changes the camera, A pauses, B repairs, the bumpers are AUX1 and AUX2.')}</p>}
    </div>
  );
};

/** Where the parcel can go. Distances belong to the moment on display. */
const Zones = () => {
  const zones = useArena((s) => s.city?.zones);
  const delivered = useArena((s) => s.delivered);
  const x = useArena((s) => Math.round(s.rec[TEL.pos]! / 2) * 2);
  const z = useArena((s) => Math.round(s.rec[TEL.pos + 2]! / 2) * 2);
  if (!zones) return null;
  return (
    <ol className="grid gap-1" data-testid="zones">
      {zones.map((zone, i) => {
        const [dx, dz] = [zone.x - x, zone.z - z];
        const bearing = (Math.round((Math.atan2(dx, -dz) * 180) / Math.PI) + 360) % 360;
        return (
          <li key={zone.name} className="flex items-baseline gap-2">
            <span className="w-3 font-mono text-[13px] text-ink-400">{i}</span>
            <span className="min-w-0 flex-1 truncate text-ink-200">{zone.name}</span>
            {delivered.has(i)
              ? <span className="flex items-center gap-1 text-[13px] text-ok"><Icon name="check" size={13} />{t('Delivered')}</span>
              : <span className="font-mono text-[13px] text-ink-300 tabular-nums">{Math.round(Math.sqrt(dx * dx + dz * dz))} m {String(bearing).padStart(3, '0')}°</span>}
          </li>
        );
      })}
    </ol>
  );
};

export const FlyPanel = () => {
  const throttle = useArena((s) => s.throttle);
  const shown = useArena((s) => s.pads);
  const mode = useArena((s) => s.mode);
  const sticks = useArena((s) => s.sticks);
  const cargo = useBuild((s) => carries(s.build, 'cargo'));
  return (
    <>
      {cargo && <Section title={t('Delivery zones')}><Zones /></Section>}
      <Section title={t('Sticks')}>
        <div className="grid gap-3">
          {mode === 'autonomy' && <p className="text-ink-300">{t('This program flies by itself. Arm the drone and it starts; it decides whether it looks at the sticks.')}</p>}
          <Switch label={t('On-screen sticks')} checked={shown} onChange={arena.setPads} />
          <Choice label={t('Throttle, when nobody touches it')} value={throttle} options={[{ value: 'spring', label: t('Half stick'), title: t('The programs of the studio hold their height there') }, { value: 'stay', label: t('Stays'), title: t('For programs that pass the throttle on to the motors') }]} onChange={arena.setThrottleMode} />
          <div className="grid gap-1.5">
            {AUX.map((aux) => (
              <div key={aux} className="grid grid-cols-[3.5rem_1fr] items-center">
                <span aria-hidden="true" className="text-ink-300">{aux.toUpperCase()}</span>
                <Choice label={aux.toUpperCase()} hideLabel value={sticks[aux]} options={POSITIONS} onChange={(v) => arena.setSticks({ [aux]: v })} />
              </div>
            ))}
          </div>
        </div>
      </Section>
      <Section title={t('Keys')}>
        <dl className="grid grid-cols-[4.5rem_1fr] gap-y-0.5">
          {KEYS.map(([k, what]) => <div key={k} className="contents"><dt className="font-mono text-[13px] text-ink-100">{k}</dt><dd className="text-ink-300">{what}</dd></div>)}
        </dl>
      </Section>
      <Section title={t('Controller')}><Controller /></Section>
    </>
  );
};
