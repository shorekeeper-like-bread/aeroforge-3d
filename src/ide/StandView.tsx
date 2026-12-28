import { useEffect, useRef, useState } from 'react';
import { analyse } from '../app/analysis.ts';
import { useBuild } from '../app/buildStore.ts';
import { probe } from '../app/probe.ts';
import { getHost, hostProblem } from '../engine/renderer/host.ts';
import { StandScene } from '../engine/renderer/standScene.ts';
import { TEL } from '../engine/sim/telemetry.ts';
import { t } from '../i18n/index.ts';
import { Button, IconButton } from '../ui/controls.tsx';
import type { IconName } from '../ui/icons.tsx';
import { Icon } from '../ui/icons.tsx';
import { useIde } from './ideStore.ts';
import { isArmed, phaseOf, stand, useStand } from './standStore.ts';

const PHASE: Record<ReturnType<typeof phaseOf>, { text: string; icon: IconName; tone: string; title: string }> = {
  off: { text: t('No power'), icon: 'warning', tone: 'text-warn', title: t('The flight controller gets no voltage. Check the battery and the power wires in the Workbench.') },
  booting: { text: t('Booting'), icon: 'chip', tone: 'text-ink-300', title: t('The flight controller is starting') },
  running: { text: t('Disarmed'), icon: 'check', tone: 'text-ok', title: t('The program is running, the motors are locked') },
  halted: { text: t('Halted'), icon: 'error', tone: 'text-bad', title: t('The program crashed five times in a row. Fix it and flash it again.') },
};

const Reading = ({ label, value, unit, title }: { label: string; value: string; unit: string; title?: string }) => (
  <div className="flex items-baseline gap-1.5" title={title}>
    <dt className="text-[13px] text-ink-400">{label}</dt>
    <dd className="font-mono text-[13px] text-ink-100 tabular-nums">{value}<span className="ml-0.5 text-ink-400">{unit}</span></dd>
  </div>
);

/** State of the flight controller and of the battery. */
export const StandStatus = () => {
  const phase = useStand(phaseOf);
  const armed = useStand(isArmed);
  const volts = useStand((s) => s.rec[TEL.busV]!.toFixed(2));
  const amps = useStand((s) => s.rec[TEL.busA]!.toFixed(1));
  const loop = useStand((s) => {
    const us = s.rec[TEL.loopMs]! * 1000;
    return us < 1000 ? us.toPrecision(us < 10 ? 1 : 2) : us.toFixed(0);
  });
  const boots = useStand((s) => s.rec[TEL.boots]!);
  const model = useBuild((s) => analyse(s.build).model);
  const look = armed ? { text: t('Armed'), icon: 'bolt' as const, tone: 'text-accent', title: t('The program drives the motors') } : PHASE[phase];
  const ms = model.fc?.watchdogMs ?? 0;
  return (
    <dl data-testid="stand-status" className="flex shrink-0 flex-wrap items-center gap-x-5 border-b border-ink-700 bg-ink-950 px-4 py-1">
      <div className="min-w-22" title={look.title}>
        <dt className="sr-only">{t('Flight controller')}</dt>
        <dd className={`flex items-center gap-1.5 font-medium ${look.tone}`}><Icon name={look.icon} size={14} />{look.text}</dd>
      </div>
      <Reading label={t('Battery')} value={volts} unit="V" title={model.battery ? t('{volts} V per cell', { volts: (Number(volts) / model.battery.cells).toFixed(2) }) : t('No battery')} />
      <Reading label={t('Current')} value={amps} unit="A" />
      <Reading
        label={t('Loop')}
        value={loop}
        unit="µs"
        title={boots > 1
          ? t('Time the program takes for one pass. The watchdog resets the controller above {ms} ms. Started {boots} times.', { ms, boots })
          : t('Time the program takes for one pass. The watchdog resets the controller above {ms} ms.', { ms })}
      />
    </dl>
  );
};

/** The drone on its stand. The scene lives outside React and follows the stores. */
export const StandView = () => {
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<StandScene | null>(null);
  const [failed] = useState(hostProblem);
  const status = useStand((s) => s.status);
  const problem = useStand((s) => s.problem);
  const hint = useStand((s) => s.rig !== 'clamp' && s.status === 'running' && !s.testing && !s.tilted);

  useEffect(() => {
    if (failed !== null) return;
    const s = new StandScene(getHost(), stand);
    scene.current = s;
    s.mount(box.current!);
    probe.pointOf = (id) => s.pointOf(id);
    s.show(useBuild.getState().build, useStand.getState().rig);
    s.follow(useStand.getState().ring);
    s.setSpin(useIde.getState().tab === 'motors');
    const off = [
      useBuild.subscribe((now, before) => now.build !== before.build && s.show(now.build, useStand.getState().rig)),
      useStand.subscribe((now, before) => {
        if (now.rig !== before.rig) s.show(useBuild.getState().build, now.rig);
        if (now.ring !== before.ring) s.follow(now.ring);
      }),
      useIde.subscribe((now, before) => now.tab !== before.tab && s.setSpin(now.tab === 'motors')),
    ];
    return () => {
      for (const stop of off) stop();
      probe.pointOf = null;
      scene.current = null;
      s.dispose();
    };
  }, [failed]);

  return (
    <div className="relative h-full min-h-0 bg-ink-900 select-none">
      <div ref={box} data-testid="stand-view" className="absolute inset-0" />
      {failed !== null && (
        <div role="alert" className="absolute inset-0 grid place-content-center gap-1 p-6 text-center">
          <p className="eyebrow">{t('The 3D view could not start')}</p>
          <p className="text-ink-300">{t('AEROFORGE-3D needs WebGL 2. {reason}', { reason: failed })}</p>
        </div>
      )}
      <IconButton icon="fit" label={t('Reset the view')} className="absolute top-2 right-2 bg-ink-950/80" onClick={() => scene.current?.look()} />
      {hint && <p className="pointer-events-none absolute top-2 left-2 rounded-md bg-ink-950/80 px-2.5 py-0.5 text-[13px] text-ink-300">{t('Drag the yellow ball to tilt the drone by hand')}</p>}
      {status === 'starting' && <p className="absolute inset-x-0 bottom-3 text-center text-ink-300">{t('Starting the bench…')}</p>}
      {status === 'broken' && (
        <div role="alert" className="absolute inset-0 grid place-content-center justify-items-center gap-2 bg-ink-950/80 p-6 text-center">
          <p className="eyebrow">{t('The simulation has stopped')}</p>
          <p className="max-w-md text-ink-300">{problem}</p>
          <Button onClick={stand.retry}>{t('Try again')}</Button>
        </div>
      )}
    </div>
  );
};
