import { analyse } from '../app/analysis.ts';
import { useBuild } from '../app/buildStore.ts';
import { CATALOG, getComponent, getFrame } from '../engine/catalog/registry.ts';
import type { ComponentKind, ComponentSpec, QuarterTurn, Rotation } from '../engine/catalog/types.ts';
import type { DroneBuild, PartConfig, PartInstance } from '../engine/workbench/build.ts';
import { MAX_SLIDE_M, findPart, getSocket, updateConfig } from '../engine/workbench/build.ts';
import type { Fit } from '../engine/workbench/compat.ts';
import { checkFit } from '../engine/workbench/compat.ts';
import type { Severity } from '../engine/workbench/circuitGraph.ts';
import { t } from '../i18n/index.ts';
import { Button, Choice, IconButton, Section, Select, Slider } from '../ui/controls.tsx';
import type { IconName } from '../ui/icons.tsx';
import { Icon } from '../ui/icons.tsx';
import { actions } from './actions.ts';
import { bench, useBench } from './benchStore.ts';
import { kindName, mountLabel, partName, specRows } from './describe.ts';
import { PadTable, RoutingPanel, WirePanel } from './WiringPanels.tsx';

const SPIN: readonly { value: Rotation; label: string; title: string }[] = [
  { value: 'CW', label: 'CW', title: t('Clockwise seen from above') },
  { value: 'CCW', label: 'CCW', title: t('Counter-clockwise seen from above') },
];
const FIT: Record<Fit, { tone: string; icon: IconName; word: string }> = {
  ok: { tone: 'text-ok', icon: 'check', word: t('Fits') }, warn: { tone: 'text-warn', icon: 'warning', word: t('Fits, with a warning') }, bad: { tone: 'text-bad', icon: 'error', word: t('Does not fit') },
};
const FIT_TITLE: Record<ComponentKind, string> = {
  frame: t('Fit frame'), motor: t('Fit motor'), prop: t('Fit propeller'), esc: t('Fit esc'), fc: t('Fit flight controller'), pdb: t('Fit power board'), rx: t('Fit receiver'), battery: t('Fit battery'), gps: t('Fit gps and compass'),
  baro: t('Fit barometer'), flow: t('Fit flow sensor'), lidar: t('Fit lidar'), sonar: t('Fit proximity ring'), camera: t('Fit camera'), vtx: t('Fit video transmitter'), antenna: t('Fit antenna'), cargo: t('Fit cargo pod'), led: t('Fit led strip'), buzzer: t('Fit buzzer'),
};
const INERTIA_AXES = [t('Smallest'), t('Middle'), t('Largest')] as const;

/** Mounts for the component picked in the catalog. The same choice as in the 3D view, for keyboard and screen reader. */
const PlacePanel = ({ id }: { id: string }) => {
  const build = useBuild((s) => s.build);
  const spec = getComponent(id);
  const sockets = getFrame(build.frameId).sockets.filter((s) => s.accepts === spec.kind);
  const fits = sockets.map((s) => ({ s, ...checkFit(build, id, s.id) }));
  const common = fits.length > 1 && fits.every((f) => f.reasons.join() === fits[0]!.reasons.join());
  return (
    <Section title={FIT_TITLE[spec.kind]} aside={<IconButton icon="close" label={t('Cancel')} onClick={() => bench.pick(null)} />}>
      <p className="text-ink-100">{spec.name}</p>
      <p className="mb-3 text-[13px] text-ink-400">{t('Click a highlighted mount, or choose it here.')}</p>
      {sockets.length === 0 && <p className="text-warn">{t('This frame has no mount for it.')}</p>}
      {common && fits[0]!.reasons.length > 0 && <p className={`mb-3 ${FIT[fits[0]!.fit].tone}`}>{fits[0]!.reasons.join(' ')}</p>}
      {actions.canPlaceAll(id) && <Button tone="solid" className="mb-2 w-full" onClick={() => actions.placeAll(id)}>{t('Fit to all arms')}</Button>}
      <ul className="grid gap-1">
        {fits.map(({ s, fit, reasons }) => {
          const old = findPart(build, s.id);
          return (
            <li key={s.id}>
              <button
                type="button"
                aria-disabled={fit === 'bad' || undefined}
                onClick={() => fit !== 'bad' && actions.place(id, s.id)}
                className="flex w-full items-start gap-2 rounded-md border border-ink-700 px-2.5 py-1.5 text-left aria-disabled:opacity-70 [@media(hover:hover)]:hover:not-aria-disabled:border-ink-500"
              >
                <Icon name={FIT[fit].icon} className={`mt-0.5 ${FIT[fit].tone}`} />
                <span className="min-w-0">
                  <span className="block text-ink-100">{s.label}<span className="sr-only">, {FIT[fit].word}</span></span>
                  {!common && reasons.length > 0 && <span className="block text-[13px] text-ink-300">{reasons.join(' ')}</span>}
                  {old && <span className="block text-[13px] text-ink-400">{t('Replaces {name}', { name: getComponent(old.componentId).name })}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Section>
  );
};

const Settings = ({ build, part, spec }: { build: DroneBuild; part: PartInstance; spec: ComponentSpec }) => {
  const edit = useBuild((s) => s.edit);
  const c = part.config;
  const set = (patch: PartConfig, merge?: string): void => edit((b) => updateConfig(b, part.socketId, patch), merge && `${merge}:${part.socketId}`);
  switch (spec.kind) {
    case 'motor': return <Choice label={t('Direction of rotation')} value={c.spin ?? 'CW'} options={SPIN} onChange={(spin) => set({ spin })} />;
    case 'prop': {
      const motor = findPart(build, part.socketId.replace('prop:', 'motor:'))?.config.spin;
      return (
        <>
          <Choice label={t('Propeller made for')} value={c.hand ?? 'CCW'} options={SPIN} onChange={(hand) => set({ hand })} />
          {motor && motor !== c.hand && <p className="mt-2 text-warn">{t('The motor turns {motor}. This propeller pushes the wrong way.', { motor })}</p>}
        </>
      );
    }
    case 'fc':
      return (
        <>
          <Choice<QuarterTurn> label={t('Mounting angle')} value={c.yawDeg ?? 0} options={([0, 90, 180, 270] as const).map((v) => ({ value: v, label: `${v}°` }))} onChange={(yawDeg) => set({ yawDeg })} />
          {(c.yawDeg ?? 0) !== 0 && <p className="mt-2 text-warn">{t('The gyro turns with the board. The firmware has to undo {deg}°.', { deg: c.yawDeg ?? 0 })}</p>}
        </>
      );
    case 'battery': case 'cargo':
      return (
        <Slider
          label={t('Position on the rail')} centred min={-MAX_SLIDE_M * 1000} max={MAX_SLIDE_M * 1000} value={Math.round((c.slideM ?? 0) * 1000)}
          format={(v) => (v === 0 ? t('centred') : v < 0 ? t('{mm} mm forward', { mm: Math.abs(v) }) : t('{mm} mm aft', { mm: Math.abs(v) }))} onChange={(v) => actions.slide(part.socketId, v / 1000)}
        />
      );
    case 'camera': return spec.gimbal ? null : <Slider label={t('Camera tilt')} min={0} max={spec.maxTiltDeg} value={c.tiltDeg ?? 0} format={(v) => `${v}°`} onChange={(tiltDeg) => set({ tiltDeg }, 'tilt')} />;
    case 'vtx':
      return (
        <Select label={t('Transmit power')} value={c.vtxPowerMw ?? 200} onChange={(e) => set({ vtxPowerMw: Number(e.currentTarget.value) })}>
          {[...new Set([...spec.powerLevelsMw, c.vtxPowerMw ?? 200])].sort((a, b) => a - b).map((p) => <option key={p} value={p}>{p} mW</option>)}
        </Select>
      );
    case 'lidar':
      return (
        <Select label={t('Beams per ring')} value={c.lidarAzimuths ?? 48} onChange={(e) => set({ lidarAzimuths: Number(e.currentTarget.value) })}>
          {[...new Set([...spec.azimuthOptions, c.lidarAzimuths ?? 48])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n}</option>)}
        </Select>
      );
    default: return null;
  }
};

const Specs = ({ spec }: { spec: ComponentSpec }) => (
  <Section title={t('Data')}>
    <dl className="grid gap-1">
      {specRows(spec).map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3"><dt className="text-ink-400">{k}</dt><dd className="text-right font-mono text-[13px] tabular-nums text-ink-100">{v}</dd></div>
      ))}
    </dl>
  </Section>
);

const PartPanel = ({ id, wiring }: { id: string; wiring: boolean }) => {
  const build = useBuild((s) => s.build);
  if (id === 'frame') {
    const f = getFrame(build.frameId);
    return (
      <>
        <Section title={t('Frame')} aside={<IconButton icon="close" label={t('Deselect')} onClick={() => bench.select(null)} />}>
          <Select label={t('Frame')} hideLabel value={f.id} onChange={(e) => actions.frame(e.currentTarget.value)}>
            {CATALOG.filter((c) => c.kind === 'frame').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <p className="mt-2 text-ink-300">{t(f.summary)}</p>
        </Section>
        <Specs spec={f} />
      </>
    );
  }
  const part = findPart(build, id);
  if (!part) return null;
  const spec = getComponent(part.componentId);
  const { fit, reasons } = checkFit(build, part.componentId, id);
  const settings = <Settings build={build} part={part} spec={spec} />;
  const hasSettings = ['motor', 'prop', 'fc', 'battery', 'cargo', 'vtx', 'lidar'].includes(spec.kind) || (spec.kind === 'camera' && !spec.gimbal);
  const alternatives = CATALOG.filter((c) => c.kind === spec.kind);
  return (
    <>
      <Section title={mountLabel(build, id)} aside={<IconButton icon="close" label={t('Deselect')} onClick={() => bench.select(null)} />}>
        <Select label={kindName(spec.kind)} hideLabel value={spec.id} onChange={(e) => actions.place(e.currentTarget.value, id)}>
          {alternatives.map((c) => <option key={c.id} value={c.id} disabled={checkFit(build, c.id, id).fit === 'bad'}>{c.name}</option>)}
        </Select>
        <p className="mt-2 text-ink-300">{t(spec.summary)}</p>
        {reasons.length > 0 && <p className={`mt-2 ${FIT[fit].tone}`}>{reasons.join(' ')}</p>}
        <div className="mt-3 flex gap-2">
          {actions.canPlaceAll(spec.id) && <Button className="flex-1" onClick={() => actions.placeAll(spec.id)}>{t('Fit to all arms')}</Button>}
          <Button tone="danger" icon="trash" className="flex-1" onClick={actions.remove}>{t('Remove')}</Button>
        </div>
      </Section>
      {hasSettings && <Section title={t('Adjust')}>{settings}</Section>}
      {wiring ? <PadTable part={id} /> : <Specs spec={spec} />}
      {wiring ? <Specs spec={spec} /> : getSocket(getFrame(build.frameId), id) && <PadTable part={id} />}
    </>
  );
};

/** What to look at when nothing is selected. */
const Overview = () => {
  const build = useBuild((s) => s.build);
  const { model } = analyse(build);
  const { values } = model.inertia.eigenSymmetric();
  return (
    <>
      <Section title={t('Build')}>
        <p className="text-ink-300">{t('Click a part to adjust it. Pick one from the parts list to fit or replace it.')}</p>
        <ul className="mt-3 -mx-2 grid grid-cols-[minmax(0,1fr)] gap-0.5">
          {[{ socketId: 'frame', componentId: build.frameId }, ...build.parts.filter((p) => !/^(motor|prop|esc):[2-9]$/.test(p.socketId))].map((p) => {
            const many = /^(motor|prop|esc):1$/.exec(p.socketId)?.[1];
            const n = many ? build.parts.filter((x) => x.socketId.startsWith(`${many}:`) && x.componentId === p.componentId).length : 1;
            return (
              <li key={p.socketId}>
                <button type="button" onClick={() => bench.select(p.socketId)} className="flex w-full justify-between gap-2 rounded-md px-2 py-1 text-left [@media(hover:hover)]:hover:bg-ink-800">
                  <span className="truncate">{getComponent(p.componentId).name}</span>
                  {n > 1 && <span className="tabular-nums text-ink-400">×{n}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </Section>
      <Section title={t('Moments of inertia')} aside={<span className="text-[13px] text-ink-400">kg·cm²</span>}>
        <p className="mb-2 text-[13px] text-ink-400">{t('About the centre of mass, along the principal axes.')}</p>
        <dl className="grid grid-cols-3 gap-2">
          {INERTIA_AXES.map((k, i) => (
            <div key={k}><dt className="text-[13px] text-ink-400">{k}</dt><dd className="font-mono tabular-nums text-ink-100">{(values[i]! * 1e4).toFixed(1)}</dd></div>
          ))}
        </dl>
      </Section>
    </>
  );
};

const RANK: Record<Severity, { order: number; icon: IconName; tone: string; word: string }> = {
  fatal: { order: 0, icon: 'bolt', tone: 'text-bad', word: t('Prevents arming') }, error: { order: 1, icon: 'error', tone: 'text-warn', word: t('Fault') }, warning: { order: 2, icon: 'warning', tone: 'text-warn', word: t('Warning') },
  info: { order: 3, icon: 'info', tone: 'text-ink-400', word: t('Note') },
};

interface Finding {
  readonly severity: Severity;
  readonly text: string;
  readonly part?: string;
  readonly wire?: string;
  /** Places with the same finding, e.g. all four motors. */
  times: number;
}

/** Everything the electrical and mechanical check has to say. */
const Checks = () => {
  const build = useBuild((s) => s.build);
  const { circuit, mounts } = analyse(build).audit;
  const found = new Map<string, Finding>();
  const add = (f: Omit<Finding, 'times'>): void => {
    const same = found.get(f.text);
    if (same) same.times++;
    else found.set(f.text, { ...f, times: 1 });
  };
  for (const i of circuit.issues) add({ severity: i.severity, text: i.message, part: i.parts[0], wire: i.wires[0] });
  for (const m of mounts) add({ severity: m.fit === 'bad' ? 'fatal' : 'warning', text: `${partName(build, m.socketId)}: ${m.reasons.join(' ')}`, part: m.socketId });
  const list = [...found.values()].sort((a, b) => RANK[a.severity].order - RANK[b.severity].order);
  const go = (f: Finding): void => {
    if (f.wire) {
      bench.setMode('wire');
      bench.selectWire(f.wire);
    } else if (f.part) bench.select(f.part);
  };
  return (
    <section aria-label={t('Pre-flight check')} className="shrink-0 border-t border-ink-700 bg-ink-850 px-4 py-3 lg:max-h-[38%] lg:overflow-y-auto lg:overscroll-contain">
      <header className="mb-1 flex items-center justify-between">
        <h2 className="eyebrow">{t('Pre-flight check')}</h2>
        <span className="text-[13px] tabular-nums text-ink-400">{list.length === 0 ? '' : list.length === 1 ? t('1 finding') : t('{n} findings', { n: list.length })}</span>
      </header>
      {list.length === 0 ? (
        <p className="flex items-center gap-2 text-ok"><Icon name="check" />{t('Everything is mounted and wired.')}</p>
      ) : (
        <ul className="grid gap-0.5">
          {list.map((f) => (
            <li key={f.text}>
              <button type="button" onClick={() => go(f)} className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-2 rounded-md px-2 py-1 text-left leading-snug [@media(hover:hover)]:hover:bg-ink-800">
                <Icon name={RANK[f.severity].icon} className={`mt-0.5 ${RANK[f.severity].tone}`} />
                <span className="min-w-0 flex-1"><span className="sr-only">{RANK[f.severity].word}: </span>{f.text}</span>
                {f.times > 1 && <span className="tabular-nums text-ink-400">×{f.times}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export const Inspector = () => {
  const build = useBuild((s) => s.build);
  const { pending, selection, wire, mode } = useBench();
  const selectedWire = wire ? build.wires.find((w) => w.id === wire) : undefined;
  return (
    <aside aria-label={t('Inspector')} className="flex min-h-0 flex-col border-ink-700 bg-ink-900 max-lg:order-2 max-lg:shrink-0 max-lg:border-t lg:border-l">
      <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
        {pending ? (
          <PlacePanel id={pending} />
        ) : selectedWire ? (
          <WirePanel wire={selectedWire} />
        ) : selection ? (
          <PartPanel id={selection} wiring={mode === 'wire'} />
        ) : mode === 'wire' ? (
          <RoutingPanel />
        ) : (
          <Overview />
        )}
      </div>
      <Checks />
    </aside>
  );
};
