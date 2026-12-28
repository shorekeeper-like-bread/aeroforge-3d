import type { CSSProperties } from 'react';
import { SPEEDS } from '../engine/sim/playback.ts';
import { TEL_HZ } from '../engine/sim/telemetry.ts';
import { t } from '../i18n/index.ts';
import { Button, IconButton, Select } from '../ui/controls.tsx';
import { arena, isArmed, playback, useArena } from './arenaStore.ts';
import { FRAME } from './input.ts';

const TONE = { bad: 'border-bad', warn: 'border-warn', ok: 'border-ok' } as const;

/** Time line over the record of the last minute, with the events of the flight above it. */
const TimeLine = () => {
  const at = useArena((s) => s.at);
  const first = useArena((s) => s.first);
  const last = useArena((s) => s.last);
  const marks = useArena((s) => s.marks);
  const live = useArena((s) => s.play === 'live');
  const span = Math.max(1, last - first);
  const ago = (last - at) / TEL_HZ;
  const atNow = live || ago < 0.01;
  const text = atNow ? t('now') : `−${ago.toFixed(2)} s`;
  return (
    <div className="flex min-w-32 flex-1 items-center gap-2">
      <div className="relative min-w-0 flex-1">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-[9px] top-0 h-1.5">
          {marks.filter((m) => m.record > first).map((m, i) => (
            <span key={i} className={`absolute top-0 h-full border-l-2 ${TONE[m.tone]}`} style={{ left: `${((m.record - first) / span) * 100}%` }} />
          ))}
        </div>
        <input
          type="range"
          className="slider"
          data-testid="time-line"
          aria-label={t('Moment on display')}
          aria-valuetext={atNow ? t('now') : t('{seconds} seconds ago', { seconds: ago.toFixed(2) })}
          min={first}
          max={last}
          step={1}
          value={live ? last : Math.round(at)}
          style={{ '--control-value': live ? last : at, '--attr-min': first, '--attr-max': Math.max(last, first + 1) } as CSSProperties}
          onChange={(e) => playback.seek(e.currentTarget.valueAsNumber)}
        />
      </div>
      <output data-testid="time-at" className="w-18 shrink-0 text-right font-mono text-[13px] text-ink-100 tabular-nums">{text}</output>
    </div>
  );
};

/** Arming, repair and the time machine. */
export const Transport = () => {
  const wants = useArena((s) => s.sticks.arm);
  const armed = useArena(isArmed);
  const running = useArena((s) => s.status === 'running');
  const damaged = useArena((s) => s.damaged);
  const play = useArena((s) => s.play);
  const speed = useArena((s) => s.speed);
  const drawer = useArena((s) => s.drawer);
  const panel = useArena((s) => s.panel);
  const on = wants || armed;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-ink-700 bg-ink-950 px-3 py-1.5">
      <div className="flex items-center gap-1.5">
        <Button data-testid="arena-arm" tone={on ? 'danger' : 'solid'} icon="bolt" off={!running} className="w-26" title="T" onClick={() => arena.arm(!on)}>{on ? t('Disarm') : t('Arm')}</Button>
        <Button data-testid="respawn" tone={damaged ? 'solid' : 'plain'} icon="wrench" off={!running} title={t('Repair everything and go back to the helipad (R)')} onClick={arena.respawn}>{damaged ? t('Repair') : t('Reset')}</Button>
      </div>
      <div role="group" aria-label={t('Time')} className="flex min-w-72 flex-1 items-center gap-1">
        <IconButton data-testid="play" icon={play === 'paused' ? 'play' : 'pause'} label={play === 'paused' ? t('Play (Space)') : t('Pause (Space)')} off={!running} onClick={() => playback.toggle()} />
        <IconButton data-testid="step-back" icon="back" label={t('One picture back (comma)')} off={!running} onClick={() => playback.step(-FRAME)} />
        <IconButton icon="forward" label={t('One picture on (full stop)')} off={!running} onClick={() => playback.step(FRAME)} />
        <TimeLine />
        <Select label={t('Speed of time')} hideLabel className="w-20 shrink-0" value={speed} onChange={(e) => playback.setSpeed(Number(e.currentTarget.value))}>
          {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
        </Select>
        <Button data-testid="go-live" off={play === 'live'} title={t('Back to the running flight (L)')} className="min-w-15" onClick={() => playback.goLive()}>{t('Live')}</Button>
      </div>
      <div className="flex items-center gap-1">
        <IconButton icon="chart" label={t('Blackbox and serial console')} pressed={drawer} onClick={arena.toggleDrawer} />
        <IconButton icon="gear" label={t('Settings of the arena')} pressed={panel} onClick={arena.togglePanel} />
      </div>
    </div>
  );
};
