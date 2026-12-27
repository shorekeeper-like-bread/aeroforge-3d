import type { CSSProperties } from 'react';
import { analyse } from '../app/analysis.ts';
import { useBuild } from '../app/buildStore.ts';
import { TEL } from '../engine/sim/telemetry.ts';
import { findPart, getSocket } from '../engine/workbench/build.ts';
import { Button } from '../ui/controls.tsx';
import { Icon } from '../ui/icons.tsx';
import { isArmed, phaseOf, stand, useStand } from './standStore.ts';

const RPM = 60 / (2 * Math.PI);
const percent = (u: number): string => `${Math.round(u * 100)} %`;

const Bar = ({ label, value, off, onChange }: { label: string; value: number; off: boolean; onChange: (v: number) => void }) => (
  <input
    type="range"
    className="slider"
    aria-label={label}
    aria-valuetext={percent(value)}
    min={0}
    max={1}
    step={0.01}
    value={value}
    disabled={off}
    style={{ '--control-value': value, '--attr-min': 0, '--attr-max': 1 } as CSSProperties}
    onChange={(e) => onChange(e.currentTarget.valueAsNumber)}
  />
);

/** One reading of one motor. Only this cell is drawn again when its text changes. */
const Cell = ({ at, factor = 1, digits = 0, className }: { at: number; factor?: number; digits?: number; className?: string }) => {
  const text = useStand((s) => {
    const v = s.rec[at]! * factor;
    const t = Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v;
    return digits === 0 ? Math.round(t).toLocaleString('en') : t.toFixed(digits);
  });
  return <td className={`px-1.5 text-right font-mono text-[13px] whitespace-nowrap text-ink-100 tabular-nums ${className ?? ''}`}>{text}</td>;
};

const Row = ({ pin, motors, off }: { pin: number; motors: readonly { n: number; where: string; spin: 'CW' | 'CCW'; wrong: boolean }[]; off: boolean }) => {
  const test = useStand((s) => s.duty[pin - 1]!);
  // While the program flies, the slider shows what it writes.
  const live = useStand((s) => (off ? Math.round(s.rec[TEL.pins + pin - 1]! * 100) / 100 : 0));
  const value = off ? live : test;
  const first = motors[0];
  return (
    <tr className="border-t border-ink-800">
      <th scope="row" className="py-0.5 pr-2 text-left font-normal whitespace-nowrap text-ink-300">Pin {pin}</th>
      <td className="pr-2"><Bar label={`Pin ${pin}${motors.length ? `, drives ${motors.map((m) => `motor ${m.n}`).join(' and ')}` : ', drives nothing'}`} value={value} off={off} onChange={(v) => stand.setDuty(pin - 1, v)} /></td>
      <td className="pr-1 text-right font-mono text-[13px] whitespace-nowrap text-ink-100 tabular-nums">{percent(value)}</td>
      {first ? (
        <>
          <td className="px-1.5 whitespace-nowrap">
            {motors.map((m) => (
              <span key={m.n} className="flex items-center gap-1" title={`Motor ${m.n}, ${m.where}, turns ${m.spin === 'CW' ? 'clockwise' : 'counter-clockwise'}${m.wrong ? '. Its propeller is made for the other direction and pushes the wrong way.' : ''}`}>
                <b className="font-medium text-ink-100">M{m.n}</b>
                <span className="text-[13px] text-ink-400">{m.spin}</span>
                {m.wrong && <Icon name="warning" size={13} className="text-bad" />}
                {m.wrong && <span className="sr-only">wrong propeller</span>}
              </span>
            ))}
          </td>
          <Cell at={TEL.rotor + first.n - 1} factor={RPM} />
          <Cell at={TEL.thrust + first.n - 1} digits={2} />
          <Cell at={TEL.amps + first.n - 1} digits={1} className="@max-md:hidden" />
          <Cell at={TEL.escTemp + first.n - 1} className="@max-md:hidden" />
        </>
      ) : <td colSpan={5} className="px-1.5 text-ink-400">not connected to a motor</td>}
    </tr>
  );
};

/** Turns single motors. The sliders belong to pins, as on a real flight controller: a wiring mistake shows at once. */
export const MotorsPanel = () => {
  const build = useBuild((s) => s.build);
  const armed = useStand(isArmed);
  const testing = useStand((s) => s.testing);
  const dead = useStand((s) => phaseOf(s) === 'off');
  const any = useStand((s) => s.duty.some((d) => d > 0));
  const all = useStand((s) => Math.max(...s.duty));
  const { model } = analyse(build);
  const motors = model.sites.filter((s) => s.hasMotor).map((s) => {
    const n = s.index + 1;
    const spin = s.spin === 1 ? 'CCW' as const : 'CW' as const;
    return { n, pin: s.pin, where: getSocket(model.frame, `motor:${n}`).label.toLowerCase(), spin, wrong: (findPart(build, `prop:${n}`)?.config.hand ?? spin) !== spin };
  });
  const pins = Math.max(model.sites.length, ...motors.map((m) => m.pin));
  const loose = motors.filter((m) => m.pin === 0);
  const off = armed || testing || dead;
  return (
    <div className="@container px-4 py-3">
      <table className="w-full table-fixed border-collapse" data-testid="motors">
        <caption className="sr-only">Motor test</caption>
        <colgroup>
          <col className="w-14" />
          <col />
          <col className="w-12" />
          <col className="w-18" />
          <col className="w-16" />
          <col className="w-14" />
          <col className="w-13 @max-md:hidden" />
          <col className="w-10 @max-md:hidden" />
        </colgroup>
        <thead>
          <tr className="text-right text-[13px] text-ink-400 [&>th]:px-1.5 [&>th]:pb-1 [&>th]:font-normal">
            <th scope="col" className="pl-0! text-left">Output</th>
            <th scope="col" className="text-left">Throttle</th>
            <th scope="col"><span className="sr-only">Percent</span></th>
            <th scope="col" className="text-left">Motor</th>
            <th scope="col">rpm</th>
            <th scope="col" title="Thrust. Negative values push down.">N</th>
            <th scope="col" className="@max-md:hidden" title="Current through the speed controller into this motor. The battery delivers less of it, at a higher voltage.">A</th>
            <th scope="col" className="@max-md:hidden" title="Temperature of its speed controller">°C</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: pins }, (_, i) => <Row key={i} pin={i + 1} motors={motors.filter((m) => m.pin === i + 1)} off={off} />)}
          <tr className="border-t border-ink-600">
            <th scope="row" className="py-1 pr-2 text-left font-normal text-ink-300">All</th>
            <td className="pr-2"><Bar label="All outputs together" value={off ? 0 : all} off={off} onChange={(v) => stand.setAll(pins, v)} /></td>
            <td className="pr-1 text-right font-mono text-[13px] whitespace-nowrap text-ink-100 tabular-nums">{off ? '' : percent(all)}</td>
            <td colSpan={5} className="text-right"><Button small tone="danger" off={!any} onClick={stand.stopMotors}>Stop all</Button></td>
          </tr>
        </tbody>
      </table>
      {loose.length > 0 && <p className="mt-2 flex items-start gap-1.5 text-warn"><Icon name="warning" className="mt-0.5" /><span>{loose.map((m) => `M${m.n}`).join(', ')} {loose.length === 1 ? 'gets' : 'get'} no signal from the flight controller.</span></p>}
      <p className="mt-2 text-[13px] text-ink-400">
        {dead ? 'Without power there is nothing to test.' : armed || testing ? 'The program drives the motors now; the sliders show what it writes. Disarm to move them yourself.' : 'The arrows in the picture show thrust. Yellow pushes up, red pushes down.'}
      </p>
    </div>
  );
};
