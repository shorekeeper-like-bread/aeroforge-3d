import type { Sticks } from '../engine/physics/radio.ts';
import { TEL } from '../engine/sim/telemetry.ts';
import { t } from '../i18n/index.ts';
import { Button, Choice, Slider } from '../ui/controls.tsx';
import { StickPad } from '../ui/StickPad.tsx';
import { stand, useStand } from './standStore.ts';

const signed = (v: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v * 100))} %`;
const AUX = ['aux1', 'aux2', 'aux3', 'aux4'] as const;
const POSITIONS = [{ value: -1, label: t('Low') }, { value: 0, label: t('Mid') }, { value: 1, label: t('High') }] as const;

/** The transmitter. The pads spring back like real sticks; the sliders stay where they are put. */
export const RadioPanel = () => {
  const sticks = useStand((s) => s.sticks);
  const off = useStand((s) => s.testing);
  const rssi = useStand((s) => (s.rec[TEL.linkOk] === 1 ? Math.round(s.rec[TEL.rssi]! * 100) : null));
  const mode = useStand((s) => s.mode);
  const set = (change: Partial<Sticks>): void => stand.setSticks(change);
  const moved = sticks.throttle !== 0 || sticks.roll !== 0 || sticks.pitch !== 0 || sticks.yaw !== 0;
  return (
    <div className="@container px-4 py-3" data-testid="radio">
      <div className="grid items-start gap-x-5 gap-y-3 @min-[26rem]:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
        <div className="grid grid-cols-2 gap-3">
          <StickPad
            label={t('Throttle and yaw')} off={off} x={sticks.yaw} y={sticks.throttle * 2 - 1}
            onMove={(yaw, up) => set({ yaw, throttle: (up + 1) / 2 })}
            onRelease={() => set({ yaw: 0 })}
          />
          <StickPad
            label={t('Pitch and roll')} off={off} x={sticks.roll} y={-sticks.pitch}
            onMove={(roll, up) => set({ roll, pitch: -up })}
            onRelease={() => set({ roll: 0, pitch: 0 })}
          />
        </div>
        <div>
          <Slider label={t('Throttle')} value={sticks.throttle} min={0} max={1} step={0.01} off={off} format={(v) => `${Math.round(v * 100)} %`} onChange={(throttle) => set({ throttle })} />
          <Slider label={t('Roll')} centred value={sticks.roll} min={-1} max={1} step={0.01} off={off} format={signed} onChange={(roll) => set({ roll })} />
          <Slider label={t('Pitch')} centred value={sticks.pitch} min={-1} max={1} step={0.01} off={off} format={signed} onChange={(pitch) => set({ pitch })} />
          <Slider label={t('Yaw')} centred value={sticks.yaw} min={-1} max={1} step={0.01} off={off} format={signed} onChange={(yaw) => set({ yaw })} />
        </div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 @min-[34rem]:grid-cols-4">
        {AUX.map((aux) => <Choice key={aux} label={aux.toUpperCase()} value={sticks[aux]} options={POSITIONS} onChange={(v) => set({ [aux]: v })} />)}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-[13px] text-ink-400">
          {rssi === null ? t('Signal no link.') : t('Signal {rssi} %.', { rssi })} {mode === 'autonomy' ? t('This program flies by itself; it decides whether it looks at the sticks.') : t('Stick forward lowers the nose, so its pitch is negative.')}
        </p>
        <Button small off={!moved || off} onClick={() => set({ throttle: 0, roll: 0, pitch: 0, yaw: 0 })}>{t('Centre all')}</Button>
      </div>
    </div>
  );
};
