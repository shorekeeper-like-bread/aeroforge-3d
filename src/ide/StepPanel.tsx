import { useEffect, useRef, useState } from 'react';
import { saveText } from '../app/files.ts';
import { useFirmware } from '../app/firmwareStore.ts';
import { TEMPLATES, programs } from '../app/programs.ts';
import { ARM_BLOCK } from '../app/serial.ts';
import type { StepAxis, StepMetrics, StepPlan, StepResult, StepVerdict } from '../engine/firmware/benchTest.ts';
import { KNOCK_RATE } from '../engine/firmware/benchTest.ts';
import { AXIS_COLOR } from '../engine/workbench/axes.ts';
import { t } from '../i18n/index.ts';
import { Button, Choice, IconButton, Slider } from '../ui/controls.tsx';
import type { IconName } from '../ui/icons.tsx';
import { Icon } from '../ui/icons.tsx';
import type { PlotLine } from '../ui/plot.ts';
import { PlotCanvas, ticks } from '../ui/plot.ts';
import { ide } from './ideStore.ts';
import { freeAxes, stand, useStand } from './standStore.ts';

const DEG = 180 / Math.PI;
const NAME: Record<StepAxis, string> = { roll: t('Roll'), pitch: t('Pitch'), yaw: t('Yaw') };
type Done = Extract<StepResult, { ok: true }>;
/** The template that follows the sticks and has gains to tune. */
const TUNABLE = Object.keys(TEMPLATES).find((n) => n.startsWith('02'))!;

const VERDICT: Record<StepVerdict, { title: string; icon: IconName; tone: string }> = {
  good: { title: t('Quick and steady'), icon: 'check', tone: 'text-ok' },
  sluggish: { title: t('Too slow'), icon: 'warning', tone: 'text-warn' },
  overshoot: { title: t('Shoots past the target'), icon: 'warning', tone: 'text-warn' },
  oscillating: { title: t('Oscillates'), icon: 'warning', tone: 'text-warn' },
  offset: { title: t('Stops short of the target'), icon: 'warning', tone: 'text-warn' },
  'no-reaction': { title: t('No reaction'), icon: 'error', tone: 'text-bad' },
  lost: { title: t('Out of control'), icon: 'error', tone: 'text-bad' },
};

/** What to change in the program. The names are the constants of the templates. */
const advice = (verdict: StepVerdict, m: StepMetrics, plan: StepPlan): string => {
  switch (verdict) {
    case 'good': return t('Nothing to change.');
    case 'sluggish': return t('Raise P, or lower D: damping also slows the drone down.');
    case 'overshoot': return t('Raise D, or lower the angle gain.');
    case 'oscillating': return m.shake > 1.5 ? t('It rattles fast and not far: the rate loop is too strong. Lower P, then D.') : t('It swings slowly and wide: lower the angle gain, or raise D.');
    case 'offset': return t('Something steady pulls on it, such as an off-centre battery. Raise I.');
    case 'no-reaction': return plan.input === 'stick' ? t('The program ignored the stick, or the motors did not turn. Check the throttle and the motor pins.') : t('The knock did not turn the drone. Choose a stronger one.');
    case 'lost': return t('It ran away from the target. Look for a wrong sign, swapped motors or a rotated board before you touch the gains.');
  }
};

const why = (r: Extract<StepResult, { ok: false }>): string =>
  r.why === 'no-boot' ? t('The program did not start. The console says why.') : r.why === 'crashed' ? t('The flight controller was reset during the test. The console says why.') : t('The drone could not be armed: {reason}', { reason: ARM_BLOCK[r.why] });

const Plot = ({ result, earlier }: { result: Done; earlier: Done | null }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const plot = useRef<PlotCanvas | null>(null);
  const redraw = useRef<() => void>(() => {});
  const cursor = useRef<number | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const { trace, plan } = result;
  const n = trace.actual.length;

  useEffect(() => {
    let lo = 0;
    let hi = 0;
    for (const a of [trace.setpoint, trace.actual, earlier?.trace.actual ?? []]) for (const v of a) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    const pad = Math.max((hi - lo) * 0.08, 0.5 / DEG);
    const range = [(lo - pad) * DEG, (hi + pad) * DEG] as const;
    const x = (k: number): number => k * trace.dt - trace.lead;
    const line = (color: string, data: Float32Array, more?: Partial<PlotLine>): PlotLine => ({ color, at: (k) => (data[k] ?? NaN) * DEG, ...more });
    const end = x(n - 1);
    const draw = (): void => plot.current?.draw({
      from: 0, to: n, x, cursor: cursor.current, mark: 0,
      xRange: [-trace.lead, end], yRange: range, xTicks: ticks(0, end, 7), yTicks: ticks(range[0], range[1], 5),
      xLabel: (v) => `${Number(v.toFixed(2))} s`, yLabel: (v) => `${Number(v.toFixed(2))}°`.replace('-', '−'),
      lines: [
        ...(earlier ? [line('#6d7b82', earlier.trace.actual, { width: 1.25 })] : []),
        line('#b4bfc4', trace.setpoint, { width: 1.5, dash: [6, 4] }),
        line(AXIS_COLOR[plan.axis], trace.actual, { width: 2 }),
      ],
    });
    redraw.current = draw;
    const surface = (plot.current = new PlotCanvas(canvas.current!, draw));
    return () => {
      plot.current = null;
      surface.dispose();
    };
  }, [trace, earlier, plan.axis, n]);

  const point = (k: number | null): void => {
    cursor.current = k === null ? null : Math.min(n - 1, Math.max(0, k));
    setAt(cursor.current);
    redraw.current();
  };
  const show = (data: Float32Array): string => (at === null ? '' : `${((data[at] ?? 0) * DEG).toFixed(1).replace('-', '−')}°`);
  const keys: [string, string, string, boolean][] = [
    [NAME[plan.axis], AXIS_COLOR[plan.axis], show(trace.actual), false],
    [t('Setpoint'), '#b4bfc4', show(trace.setpoint), true],
  ];
  if (earlier) keys.push([t('Run before'), '#6d7b82', show(earlier.trace.actual), false]);
  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline gap-x-4">
        <ul className="flex flex-wrap gap-x-4">
          {keys.map(([label, color, value, dashed]) => (
            <li key={label} className="flex items-baseline gap-1.5">
              <span aria-hidden="true" className={`w-4 self-center border-t-2 ${dashed ? 'border-dashed' : ''}`} style={{ borderColor: color }} />
              <span className="text-[13px] text-ink-300">{label}</span>
              <span className="min-w-[6ch] font-mono text-[13px] text-ink-100 tabular-nums">{value}</span>
            </li>
          ))}
        </ul>
        <span className="ml-auto font-mono text-[12px] text-ink-400 tabular-nums">{at === null ? '' : `${(at * trace.dt - trace.lead).toFixed(3).replace('-', '−')} s`}</span>
      </figcaption>
      <canvas
        ref={canvas}
        tabIndex={0}
        role="img"
        data-testid="step-plot"
        aria-label={plan.input === 'stick'
          ? t('{axis} angle after the stick moved, against time. The arrow keys read the values.', { axis: NAME[plan.axis] })
          : t('{axis} angle after the knock, against time. The arrow keys read the values.', { axis: NAME[plan.axis] })}
        className="block h-36 w-full cursor-crosshair touch-pan-y"
        onPointerMove={(e) => point(Math.round(plot.current!.share(e.clientX - e.currentTarget.getBoundingClientRect().left) * (n - 1)))}
        onPointerLeave={() => point(null)}
        onBlur={() => point(null)}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 50 : 5;
          const from = at ?? Math.round(trace.lead / trace.dt);
          if (e.key === 'ArrowLeft') point(from - step);
          else if (e.key === 'ArrowRight') point(from + step);
          else if (e.key === 'Escape') point(null);
          else return;
          e.preventDefault();
        }}
      />
    </figure>
  );
};

const csv = ({ trace }: Done): string => {
  const rows = Array.from(trace.actual, (v, k) => [(k * trace.dt - trace.lead).toFixed(3), (trace.setpoint[k]! * DEG).toFixed(4), (v * DEG).toFixed(4)].join(','));
  return ['time_s,setpoint_deg,actual_deg', ...rows].join('\n');
};

const Metric = ({ label, value, title }: { label: string; value: string; title: string }) => (
  <div title={title}>
    <dt className="text-[13px] text-ink-400">{label}</dt>
    <dd className="font-mono text-[15px] text-ink-100">{value}</dd>
  </div>
);

const seconds = (s: number | null): string => (s === null ? t('never') : `${Math.round(s * 1000)} ms`);

const Report = ({ result, earlier }: { result: Done; earlier: StepResult | null }) => {
  const { metrics: m, plan } = result;
  return (
    <>
      <Plot result={result} earlier={earlier?.ok ? earlier : null} />
      <dl className="mt-1 grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-x-4 gap-y-1">
        {plan.input === 'stick' && <Metric label={t('Rise')} value={seconds(m.riseS)} title={t('From 10 to 90 % of the step')} />}
        {plan.input === 'knock' && <Metric label={t('Deflection')} value={`${(m.sizeRad * DEG).toFixed(1)}°`} title={t('How far the knock turned the drone')} />}
        <Metric label={t('Overshoot')} value={`${Math.round(m.overshoot * 100)} %`} title={t('How far it shot past the target, as a share of the step')} />
        <Metric label={t('Settled')} value={seconds(m.settleS)} title={t('From then on it stays close to the target')} />
        <Metric label={t('Left over')} value={`${Math.abs(m.errorRad * DEG).toFixed(1)}°`} title={t('Distance from the target at the end')} />
        <Metric label={t('Shaking')} value={`${(m.shake * DEG).toFixed(1)}°/s`} title={t('Turning rate that is left at the end')} />
      </dl>
    </>
  );
};

/** What the last test says, or what the next one will do. */
const Verdict = () => {
  const testing = useStand((s) => s.testing);
  const result = useStand((s) => s.result);
  const hint = testing ? t('Restarts, arms, spools up, then disturbs the drone. About five seconds.') : t('The tester arms the drone and moves the sticks by itself.');
  if (testing || !result) return <p className="text-[13px] text-ink-400">{hint}</p>;
  const [title, icon, tone, text] = result.ok
    ? [VERDICT[result.verdict].title, VERDICT[result.verdict].icon, VERDICT[result.verdict].tone, advice(result.verdict, result.metrics, result.plan)] as const
    : [t('No result'), 'error', 'text-bad', why(result)] as const;
  return (
    <div role="status" data-testid="step-result" data-verdict={result.ok ? result.verdict : result.why} className="min-w-0 leading-snug">
      <p className={`flex items-center gap-1.5 font-medium ${tone}`}><Icon name={icon} />{title}</p>
      <p className="text-[13px] text-ink-300">{text}</p>
    </div>
  );
};

/** Moves the stick or knocks the drone and judges how it settles. */
export const StepPanel = () => {
  const rig = useStand((s) => s.rig);
  const plan = useStand((s) => s.plan);
  const testing = useStand((s) => s.testing);
  const running = useStand((s) => s.status === 'running');
  const result = useStand((s) => s.result);
  const earlier = useStand((s) => s.earlier);
  const autonomy = useStand((s) => s.mode === 'autonomy');
  const busy = useFirmware((s) => s.busy);
  const axes = freeAxes(rig);
  const stick = plan.input === 'stick';
  if (axes.length === 0) {
    return (
      <div className="grid justify-items-start gap-2 px-4 py-3" data-testid="step">
        <p className="text-ink-300">{t('This test disturbs the drone and measures how it settles. The clamp does not let it move.')}</p>
        <Button onClick={() => stand.setRig('roll')}>{t('Use the roll stand')}</Button>
      </div>
    );
  }
  if (autonomy) {
    return (
      <div className="grid justify-items-start gap-2 px-4 py-3" data-testid="step">
        <p className="text-ink-300">{t('This program steers by position. The stand holds the drone in one place, so its answer to a disturbance says nothing here. Test it in the flight arena, or test a program that follows the sticks.')}</p>
        <Button
          icon="bolt"
          off={busy || !running}
          onClick={() => {
            programs.open(TUNABLE);
            void ide.flash();
          }}
        >
          {t('Flash {name}', { name: TUNABLE })}
        </Button>
      </div>
    );
  }
  return (
    <div className="@container grid gap-3 px-4 py-3" data-testid="step">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] items-start gap-x-5 gap-y-2">
        {axes.length > 1 && <Choice label={t('Axis')} value={plan.axis} options={axes.map((a) => ({ value: a, label: NAME[a] }))} onChange={(axis) => stand.setPlan({ axis })} />}
        <Choice
          label={t('Disturbance')}
          value={plan.input}
          options={plan.axis === 'yaw' ? [{ value: 'knock', label: t('Knock'), title: t('The yaw stick asks for a turning rate, not for an angle: only a knock can be judged') }] : [{ value: 'stick', label: t('Stick'), title: t('The pilot asks for another angle at once') }, { value: 'knock', label: t('Knock'), title: t('Something hits the drone') }]}
          onChange={(input) => stand.setPlan({ input })}
        />
        <Slider label={stick ? t('Deflection') : t('Strength')} value={plan.size} min={0.1} max={1} step={0.05} off={testing} format={(v) => (stick ? `${Math.round(v * 100)} %` : `${Math.round(v * KNOCK_RATE[plan.axis] * DEG)}°/s`)} onChange={(size) => stand.setPlan({ size })} />
        <Slider label={t('Throttle')} value={plan.throttle} min={0} max={1} step={0.01} off={testing} format={(v) => `${Math.round(v * 100)} %`} onChange={(throttle) => stand.setPlan({ throttle })} />
      </div>
      <div className="flex items-center gap-3">
        {testing
          ? <Button icon="close" className="w-32 shrink-0" onClick={stand.cancelStep}>{t('Stop')}</Button>
          : <Button tone="solid" icon="play" className="w-32 shrink-0" off={!running} data-testid="run-step" onClick={stand.runStep}>{t('Run the test')}</Button>}
        <Verdict />
        <span className="flex-1" />
        {result?.ok && <IconButton icon="save" label={t('Save this run as a CSV file')} off={testing} onClick={() => saveText(`step_${result.plan.axis}.csv`, csv(result), 'text/csv')} />}
      </div>
      {result?.ok && <div className={testing ? 'opacity-45' : ''}><Report result={result} earlier={earlier} /></div>}
    </div>
  );
};
