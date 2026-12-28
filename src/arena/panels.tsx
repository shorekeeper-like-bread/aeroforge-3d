import { useState } from 'react';
import { analyse } from '../app/analysis.ts';
import { useBuild } from '../app/buildStore.ts';
import type { Overlay } from '../engine/renderer/flightOverlays.ts';
import { OVERLAY_COLOR } from '../engine/renderer/flightOverlays.ts';
import type { LastingFault } from '../engine/sim/simHost.ts';
import { TEL } from '../engine/sim/telemetry.ts';
import { t } from '../i18n/index.ts';
import { Button, Choice, Section, Slider, Switch } from '../ui/controls.tsx';
import { MAX_SEED, arena, carries, useArena } from './arenaStore.ts';

// ── View ──────────────────────────────────────────────────────────────────────────────────────

const LAYERS: readonly { id: Overlay; label: string; hint: string; colors: readonly string[] }[] = [
  { id: 'thrust', label: t('Thrust per motor'), hint: t('Red: the propeller pushes down'), colors: [OVERLAY_COLOR.thrust, OVERLAY_COLOR.reverse] },
  { id: 'motion', label: t('Velocity and wind'), hint: t('Blue: velocity. Amber: wind'), colors: [OVERLAY_COLOR.velocity, OVERLAY_COLOR.wind] },
  { id: 'lidar', label: t('LiDAR rays and hits'), hint: t('Red is near, blue is far'), colors: [OVERLAY_COLOR.near, OVERLAY_COLOR.far] },
  { id: 'gps', label: t('GPS error'), hint: t('Pink: GPS. Violet: what the program believes'), colors: [OVERLAY_COLOR.gps, OVERLAY_COLOR.belief] },
  { id: 'trail', label: t('Flight path'), hint: t('The last 24 seconds'), colors: [OVERLAY_COLOR.trail] },
  { id: 'com', label: t('Centre of mass'), hint: t('Moves with the battery and the parcel'), colors: ['#eaeeef'] },
];

export const ViewPanel = () => {
  const screen = useArena((s) => s.screen);
  const overlays = useArena((s) => s.overlays);
  const sound = useArena((s) => s.sound);
  const lidar = useBuild((s) => carries(s.build, 'lidar'));
  const gps = useBuild((s) => carries(s.build, 'gps'));
  const missing: Partial<Record<Overlay, string>> = { ...(lidar ? {} : { lidar: t('This drone has no LiDAR') }), ...(gps ? {} : { gps: t('This drone has no GPS') }) };
  return (
    <>
      <Section title={t('Camera')} aside={<Button small tone="quiet" onClick={arena.look}>{t('Reset view')}</Button>}>
        <Choice label={t('Camera')} hideLabel value={screen} options={[{ value: 'chase', label: t('Chase') }, { value: 'orbit', label: t('Free') }, { value: 'fpv', label: 'FPV' }, { value: 'split', label: t('Split') }]} onChange={arena.setScreen} />
        <p className="mt-2 text-[13px] text-ink-400">
          {screen === 'orbit' ? t('Drag to turn, scroll to zoom.') : screen === 'fpv' || screen === 'split' ? t('The goggles show what the camera on the drone sees, with its delay and the quality of the video link.') : t('Follows behind the drone.')}
        </p>
      </Section>
      <Section title={t('Show in the scene')}>
        <div className="grid gap-1.5">
          {LAYERS.map((l) => (
            <div key={l.id} className="grid grid-cols-[1.75rem_1fr] items-start">
              <span aria-hidden="true" className="mt-[9px] flex gap-0.5">{l.colors.map((c) => <span key={c} className="size-2 rounded-full" style={{ background: c }} />)}</span>
              <Switch label={l.label} hint={missing[l.id] ?? l.hint} checked={overlays[l.id]} onChange={(on) => arena.setOverlay(l.id, on)} />
            </div>
          ))}
        </div>
      </Section>
      <Section title={t('Sound')}><Switch label={t('Motors and buzzer')} checked={sound} onChange={arena.setSound} /></Section>
    </>
  );
};

// ── Weather ───────────────────────────────────────────────────────────────────────────────────

const clock = (h: number): string => {
  const m = Math.round(h * 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const POINTS = [
  (deg: number) => t('{deg}° N', { deg }),
  (deg: number) => t('{deg}° NE', { deg }),
  (deg: number) => t('{deg}° E', { deg }),
  (deg: number) => t('{deg}° SE', { deg }),
  (deg: number) => t('{deg}° S', { deg }),
  (deg: number) => t('{deg}° SW', { deg }),
  (deg: number) => t('{deg}° W', { deg }),
  (deg: number) => t('{deg}° NW', { deg }),
] as const;
const compass = (deg: number): string => POINTS[Math.round(deg / 45) % 8]!(Math.round(deg));
const percent = (v: number): string => `${Math.round(v * 100)} %`;

const SeedField = () => {
  const seed = useArena((s) => s.seed);
  const [text, setText] = useState(String(seed));
  const busy = useArena((s) => s.status === 'building');
  const go = (n: number): void => {
    setText(String(n));
    arena.setSeed(n);
  };
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        go(Number(text));
      }}
    >
      <label className="min-w-0 flex-1">
        <span className="mb-1 block text-ink-300">{t('City number')}</span>
        <input className="field font-mono" data-testid="seed" type="number" inputMode="numeric" min={1} max={MAX_SEED} step={1} required value={text} onChange={(e) => setText(e.currentTarget.value)} />
      </label>
      <button type="submit" className="sr-only">{t('Build this city')}</button>
      <Button icon="city" off={busy} onClick={() => go(1 + Math.floor(Math.random() * MAX_SEED))}>{t('Another one')}</Button>
    </form>
  );
};

export const AirPanel = () => {
  const weather = useArena((s) => s.weather);
  const pace = useArena((s) => s.pace);
  const wind = useArena((s) => s.wind);
  return (
    <>
      <Section title={t('Daylight')}>
        <Slider label={t('Time of day')} value={weather.hour} min={0} max={23.95} step={0.05} format={clock} onChange={(hour) => arena.setWeather({ hour })} />
        <Choice label={t('The day passes')} value={pace} options={[{ value: 0, label: t('Stands still') }, { value: 1 / 4, label: t('Slowly'), title: t('An hour in four minutes') }, { value: 2, label: t('Fast'), title: t('An hour in half a minute') }]} onChange={arena.setPace} />
      </Section>
      <Section title={t('Weather')}>
        <Slider label={t('Clouds')} value={weather.cloud} min={0} max={1} step={0.05} format={percent} onChange={(cloud) => arena.setWeather({ cloud })} />
        <Slider label={t('Haze')} value={weather.haze} min={0.5} max={8} step={0.5} format={(v) => (v < 1.5 ? t('clear') : v < 4 ? t('normal') : v < 6 ? t('hazy') : t('thick'))} onChange={(haze) => arena.setWeather({ haze })} />
        <Slider label={t('Rain')} value={weather.rain} min={0} max={1} step={0.05} format={(v) => (v === 0 ? t('none') : percent(v))} onChange={(rain) => arena.setWeather({ rain, ...(rain > 0 && weather.cloud < 0.6 ? { cloud: 0.8 } : {}) })} />
      </Section>
      <Section title={t('Wind')}>
        <Slider label={t('Speed')} value={wind.speed} min={0} max={15} step={0.5} format={(v) => `${v.toFixed(1)} m/s`} onChange={(speed) => arena.setWind({ speed })} />
        <Slider label={t('From')} value={wind.fromDeg} min={0} max={355} step={5} format={compass} onChange={(fromDeg) => arena.setWind({ fromDeg })} />
        <Slider label={t('Turbulence')} value={wind.turbulence} min={0} max={1} step={0.05} format={percent} onChange={(turbulence) => arena.setWind({ turbulence })} />
        <p className="text-[13px] text-ink-400">{t('The mean ten metres above the ground. Streets channel it, houses shelter from it.')}</p>
      </Section>
      <Section title={t('City')}><SeedField /></Section>
    </>
  );
};

// ── Faults ────────────────────────────────────────────────────────────────────────────────────

const GUST = 15;
const FAULTS: readonly { id: LastingFault; label: string; hint: string }[] = [
  { id: 'rcLoss', label: t('Radio link lost'), hint: t('The failsafe of the program takes over') },
  { id: 'gpsJam', label: t('GPS jammed'), hint: t('No position at all') },
  { id: 'gpsSpoof', label: t('GPS spoofed'), hint: t('A false position that drifts away') },
];

export const FaultPanel = () => {
  const faults = useArena((s) => s.faults);
  const running = useArena((s) => s.status === 'running');
  const lost = useArena((s) => s.rec[TEL.lost]!);
  const dead = useArena((s) => s.rec[TEL.escDead]!);
  const { model } = useBuild((s) => analyse(s.build));
  const gps = useBuild((s) => carries(s.build, 'gps'));
  return (
    <>
      <Section title={t('Stop a motor')}>
        <div className={`grid gap-2 ${model.sites.length === 6 ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {model.sites.map((s) => {
            const gone = ((lost >> (8 + s.index)) & 1) === 1 || ((dead >> s.index) & 1) === 1;
            return <Button key={s.index} data-testid={`kill-${s.index + 1}`} tone="danger" off={!running || gone} title={gone ? t('Dead until the drone is repaired') : t('Burns out the speed controller of motor {n}', { n: s.index + 1 })} onClick={() => arena.killMotor(s.index)}>{gone ? t('M{n} dead', { n: s.index + 1 }) : `M${s.index + 1}`}</Button>;
          })}
        </div>
      </Section>
      <Section title={t('Air')}>
        <Button data-testid="gust" icon="wind" off={!running} className="w-full" onClick={() => arena.gust(GUST)}>{t('Gust of {speed} m/s', { speed: GUST })}</Button>
      </Section>
      <Section title={t('Radio and navigation')}>
        <div className="grid gap-1.5">
          {FAULTS.map((f) => <Switch key={f.id} label={f.label} hint={!gps && f.id !== 'rcLoss' ? t('This drone has no GPS') : f.hint} checked={faults[f.id]} onChange={(on) => arena.setFault(f.id, on)} />)}
        </div>
      </Section>
      <Section title={t('Repair')}>
        <Button icon="wrench" off={!running} className="w-full" onClick={arena.respawn}>{t('Repair and return to the helipad')}</Button>
      </Section>
    </>
  );
};
