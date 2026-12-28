import type { PointerEvent } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { analyse } from '../app/analysis.ts';
import { useBuild } from '../app/buildStore.ts';
import { saveText } from '../app/files.ts';
import { t } from '../i18n/index.ts';
import { Button, Select } from '../ui/controls.tsx';
import { useRovingFocus } from '../ui/roving.ts';
import { arena, playback, useArena } from './arenaStore.ts';
import type { Chart, Group } from './blackbox.ts';
import { GROUPS, chartsFor, toCsv } from './blackbox.ts';
import type { ScopeChart } from './scope.ts';
import { Scope } from './scope.ts';

export const SPANS = [2, 5, 15, 60] as const;
const NAMES: Record<Group, string> = { attitude: t('Attitude'), motors: t('Motors'), power: t('Battery'), temperature: t('ESC heat'), program: t('Program') };
const [PLOT_BEFORE, PLOT_AFTER] = t('Values that the program sends with {code} get a chart here.', { code: '__CODE__' }).split('__CODE__');

const Figure = ({ chart, scope }: { chart: Chart; scope: Scope }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const legend = useRef<HTMLUListElement>(null);
  const mounted = useRef<ScopeChart | null>(null);
  useEffect(() => {
    const m = (mounted.current = scope.mount(chart, canvas.current!, legend.current!));
    return () => m.dispose();
  }, [chart, scope]);

  const share = (e: PointerEvent<HTMLCanvasElement>): number => mounted.current!.share(e.clientX - e.currentTarget.getBoundingClientRect().left);
  const single = chart.lines.length === 1;
  return (
    <figure className="flex min-w-0 flex-col">
      <figcaption className="flex flex-wrap items-baseline gap-x-3">
        <span className="max-w-full truncate font-medium text-ink-100" title={chart.title}>{chart.title} <span className="font-normal text-ink-400">{chart.unit}</span></span>
        <ul ref={legend} className="ml-auto flex flex-wrap justify-end gap-x-3">
          {chart.lines.map((l) => (
            <li key={l.label} className="flex items-baseline gap-1">
              {!single && <span aria-hidden="true" className={`w-3 self-center border-t-2 ${l.dash ? 'border-dashed' : ''}`} style={{ borderColor: l.color }} />}
              <span className={single ? 'sr-only' : 'text-[13px] text-ink-300'}>{l.label}</span>
              <span className="min-w-[3ch] text-right font-mono text-[13px] text-ink-100 tabular-nums">0</span>
            </li>
          ))}
        </ul>
      </figcaption>
      {/* Charts in one row end at the same height, also when a long legend needs a second line. */}
      <div className="relative min-h-24 flex-1">
        <canvas
          ref={canvas}
          role="img"
          aria-label={t('{title} over time. The time line above moves through the record.', { title: chart.title })}
          className="absolute inset-0 size-full cursor-crosshair touch-pan-y select-none"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            scope.seek(share(e));
          }}
          onPointerMove={(e) => {
            const x = share(e);
            scope.hover(x);
            if (e.currentTarget.hasPointerCapture(e.pointerId)) scope.seek(x);
          }}
          onPointerLeave={() => scope.hover(null)}
        />
      </div>
    </figure>
  );
};

/** The flight recorder: what the program wanted, what the drone did, and what it cost. */
export const Blackbox = () => {
  const plots = useArena((s) => s.plots);
  const groups = useArena((s) => s.charts);
  const span = useArena((s) => s.span);
  const ring = useArena((s) => s.ring);
  const model = useBuild((s) => analyse(s.build).model);
  const name = useBuild((s) => s.build.name);
  const charts = useMemo(() => chartsFor(model, plots), [model, plots]);
  const bar = useRef<HTMLDivElement>(null);
  const when = useRef<HTMLSpanElement>(null);
  const [scope] = useState(() => new Scope(playback, () => useArena.getState().ring, span));
  useRovingFocus(bar, true);
  useEffect(() => scope.setSpan(span), [scope, span]);
  useEffect(() => scope.run(when.current!), [scope]);

  const shown = charts.filter((c) => groups[c.group]);
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="blackbox">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
        <div ref={bar} role="toolbar" aria-label={t('Charts')} focusgroup="toolbar wrap" className="flex flex-wrap gap-1">
          {GROUPS.map((g) => (
            <button key={g} type="button" aria-pressed={groups[g]} className="h-7 rounded-md border border-ink-600 px-2.5 text-[13px] text-ink-300 aria-pressed:border-ink-500 aria-pressed:bg-ink-700 aria-pressed:text-ink-100 [@media(hover:hover)]:hover:text-ink-100" onClick={() => arena.setChart(g, !groups[g])}>{NAMES[g]}</button>
          ))}
        </div>
        <span ref={when} data-testid="blackbox-at" className="ml-auto font-mono text-[13px] text-ink-300 tabular-nums" />
        <Select label={t('Time on display')} hideLabel className="w-28" value={span} onChange={(e) => arena.setSpan(Number(e.currentTarget.value))}>
          {SPANS.map((s) => <option key={s} value={s}>{t('{seconds} seconds', { seconds: s })}</option>)}
        </Select>
        <Button small icon="save" data-testid="save-csv" off={!ring} title={t('The whole record, up to 60 seconds at 500 rows per second')} onClick={() => ring && saveText(`blackbox_${name.replace(/[^\p{L}\p{N}]+/gu, '_')}.csv`, toCsv(ring, model, plots), 'text/csv')}>CSV</Button>
      </div>
      <div className="@container min-h-0 flex-1 overflow-y-auto px-3 pb-2">
        <div className="grid grid-cols-1 gap-x-6 gap-y-2 @2xl:grid-cols-2 @6xl:grid-cols-3">
          {shown.map((c) => <Figure key={c.id} chart={c} scope={scope} />)}
        </div>
        {groups.program && plots.length === 0 && <p className="pt-2 text-[13px] text-ink-400">{PLOT_BEFORE}<code className="font-mono">api.plot('name', value)</code>{PLOT_AFTER}</p>}
      </div>
    </div>
  );
};
