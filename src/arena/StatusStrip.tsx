import { analyse } from '../app/analysis.ts';
import { useBuild } from '../app/buildStore.ts';
import { TEL } from '../engine/sim/telemetry.ts';
import type { IconName } from '../ui/icons.tsx';
import { Icon } from '../ui/icons.tsx';
import { isArmed, useArena } from './arenaStore.ts';

const PHASE: readonly { text: string; icon: IconName; tone: string; title: string }[] = [
  { text: 'No power', icon: 'warning', tone: 'text-warn', title: 'The flight controller gets no voltage. Check the battery and the power wires in the Workbench.' },
  { text: 'Booting', icon: 'chip', tone: 'text-ink-300', title: 'The flight controller is starting' },
  { text: 'Disarmed', icon: 'check', tone: 'text-ok', title: 'The program is running, the motors are locked' },
  { text: 'Halted', icon: 'error', tone: 'text-bad', title: 'The program crashed five times in a row. Fix it and flash it again.' },
];

const Reading = ({ label, value, unit, tone, title }: { label: string; value: string; unit?: string; tone?: string; title?: string }) => (
  <div className="flex items-baseline justify-between gap-3" title={title}>
    <dt className="text-[13px] text-ink-400">{label}</dt>
    <dd className={`font-mono text-[13px] tabular-nums ${tone ?? 'text-ink-100'}`}>{value}{unit && <span className="ml-1 text-ink-400">{unit}</span>}</dd>
  </div>
);

/** Figures of the moment on display. */
export const StatusStrip = () => {
  const armed = useArena(isArmed);
  const phase = PHASE[useArena((s) => s.rec[TEL.phase]!)] ?? PHASE[0]!;
  const speed = useArena((s) => Math.sqrt(s.rec[TEL.vel]! ** 2 + s.rec[TEL.vel + 1]! ** 2 + s.rec[TEL.vel + 2]! ** 2).toFixed(1));
  const height = useArena((s) => Math.max(0, s.rec[TEL.agl]!).toFixed(1));
  const volts = useArena((s) => s.rec[TEL.busV]!.toFixed(1));
  const amps = useArena((s) => s.rec[TEL.busA]!.toFixed(1));
  const used = useArena((s) => Math.round(s.rec[TEL.usedMah]!));
  const link = useArena((s) => (s.rec[TEL.linkOk] === 1 ? Math.round(s.rec[TEL.rssi]! * 100) : null));
  const sats = useArena((s) => s.rec[TEL.gpsSats]!);
  const boots = useArena((s) => s.rec[TEL.boots]!);
  const { model } = useBuild((s) => analyse(s.build));
  const cells = model.battery?.cells ?? 1;
  const cell = Number(volts) / cells;
  const look = armed ? { text: 'Armed', icon: 'bolt' as const, tone: 'text-accent', title: 'The program drives the motors' } : phase;
  return (
    <dl data-testid="arena-status" className="absolute top-3 left-3 grid w-41 gap-y-0.5 rounded-lg bg-ink-950/80 px-3 py-2">
      <div className="mb-1" title={look.title}>
        <dt className="sr-only">Flight controller</dt>
        <dd data-testid="arena-phase" className={`flex items-center gap-1.5 font-medium ${look.tone}`}>
          <Icon name={look.icon} size={14} />{look.text}
          {boots > 1 && <span className="ml-auto text-[13px] font-normal text-warn">boot {boots}</span>}
        </dd>
      </div>
      <Reading label="Speed" value={speed} unit="m/s" />
      <Reading label="Height" value={height} unit="m" title="Above whatever is below the drone" />
      <Reading label="Battery" value={volts} unit="V" tone={cell < 3.3 ? 'text-bad' : cell < 3.5 ? 'text-warn' : undefined} title={`${cell.toFixed(2)} V per cell`} />
      <Reading label="Current" value={amps} unit="A" />
      <Reading label="Used" value={String(used)} unit="mAh" />
      <Reading label="Link" value={link === null ? 'lost' : String(link)} unit={link === null ? '' : '%'} tone={link === null ? 'text-bad' : undefined} />
      {model.circuit.devices.gps?.ok && <Reading label="Satellites" value={String(sats)} tone={sats < 5 ? 'text-warn' : undefined} />}
    </dl>
  );
};
