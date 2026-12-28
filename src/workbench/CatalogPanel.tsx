import { useMemo, useState } from 'react';
import { useBuild } from '../app/buildStore.ts';
import { CATALOG, GROUPS, getFrame } from '../engine/catalog/registry.ts';
import type { CatalogGroup, ComponentSpec } from '../engine/catalog/types.ts';
import type { DroneBuild } from '../engine/workbench/build.ts';
import { PRESETS } from '../engine/workbench/presets.ts';
import { t } from '../i18n/index.ts';
import { Icon } from '../ui/icons.tsx';
import { actions } from './actions.ts';
import { bench, useBench } from './benchStore.ts';
import { cardLine } from './describe.ts';
import { Thumb } from './Thumb.tsx';

export const DRAG_TYPE = 'application/x-aeroforge-part';

/** Installed and possible parts of a group; mounts that only one of several alternatives needs count once. */
const progress = (build: DroneBuild, group: CatalogGroup): { have: number; need: number } => {
  const arms = getFrame(build.frameId).arms.length;
  const count = (kind: string): number => build.parts.filter((p) => p.socketId.startsWith(kind)).length;
  switch (group) {
    case 'frames': return { have: 1, need: 1 };
    case 'motors': return { have: count('motor:'), need: arms };
    case 'propellers': return { have: count('prop:'), need: arms };
    case 'escs': return count('esc:stack') ? { have: 1, need: 1 } : { have: count('esc:'), need: count('esc:') ? arms : 1 };
    case 'controllers': return { have: count('fc'), need: 1 };
    case 'batteries': return { have: count('battery'), need: 1 };
    default: return { have: build.parts.filter((p) => CATALOG.find((c) => c.id === p.componentId)?.group === group).length, need: 0 };
  }
};

const Card = ({ spec, count }: { spec: ComponentSpec; count: number }) => {
  const picked = useBench((s) => s.pending === spec.id);
  const isFrame = spec.kind === 'frame';
  return (
    <li>
      <button
        type="button"
        draggable={!isFrame}
        aria-pressed={isFrame ? undefined : picked}
        aria-current={isFrame && count > 0 ? 'true' : undefined}
        title={t(spec.summary)}
        onClick={() => (isFrame ? actions.frame(spec.id) : bench.pick(spec.id))}
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE, spec.id);
          e.dataTransfer.effectAllowed = 'copy';
          useBench.setState({ pending: spec.id, mode: 'assemble', selection: null, wire: null });
        }}
        onDragEnd={() => useBench.setState({ pending: null })}
        className="flex w-full items-center gap-3 rounded-md border border-transparent p-1.5 text-left aria-pressed:border-accent aria-pressed:bg-ink-800 [@media(hover:hover)]:hover:bg-ink-800"
      >
        <Thumb spec={spec} className="h-12 w-16" />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 leading-tight text-ink-100">{spec.name}</span>
          <span className="block truncate text-[13px] text-ink-400">{cardLine(spec)}</span>
        </span>
        {count > 0 && (
          <span className="shrink-0 pr-1 text-[13px] tabular-nums text-ok">
            {isFrame ? <Icon name="check" /> : `×${count}`}
            <span className="sr-only"> {t('installed')}</span>
          </span>
        )}
      </button>
    </li>
  );
};

export const CatalogPanel = () => {
  const build = useBuild((s) => s.build);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<CatalogGroup | null>('motors');
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = useMemo(
    () => (words.length ? CATALOG.filter((c) => words.every((w) => `${c.name} ${c.summary} ${t(c.summary)} ${c.kind} ${cardLine(c)}`.toLowerCase().includes(w))) : null),
    // The query string stands for the word list.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [query],
  );
  const used = (id: string): number => (build.frameId === id ? 1 : build.parts.filter((p) => p.componentId === id).length);

  return (
    <aside aria-label={t('Parts')} className="flex min-h-0 flex-col border-ink-700 bg-ink-900 max-lg:order-3 max-lg:shrink-0 max-lg:border-t lg:border-r">
      <div className="border-b border-ink-700 px-4 py-3">
        <h2 className="eyebrow mb-2">{t('Starter builds')}</h2>
        <ul className="grid grid-cols-2 gap-1.5">
          {PRESETS.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                title={t(p.blurb)}
                onClick={() => actions.preset(p)}
                className="flex h-full w-full flex-col items-start rounded-md border border-ink-700 bg-ink-850 px-2.5 py-1.5 text-left leading-tight text-ink-100 [@media(hover:hover)]:hover:border-ink-500"
              >
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="border-b border-ink-700 px-4 py-3">
        <label className="relative block">
          <span className="sr-only">{t('Search parts')}</span>
          <Icon name="search" className="pointer-events-none absolute top-2 left-2.5 text-ink-400" />
          <input type="search" className="field pl-8" placeholder={t('Search {count} parts', { count: CATALOG.length })} value={query} onChange={(e) => setQuery(e.currentTarget.value)} />
        </label>
      </div>
      <div className="px-2 py-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
        {found ? (
          found.length ? (
            <ul>{found.map((c) => <Card key={c.id} spec={c} count={used(c.id)} />)}</ul>
          ) : (
            <p className="px-2 py-4 text-ink-400">{t('No part matches “{query}”. Try a size, a KV rating or a sensor name.', { query })}</p>
          )
        ) : (
          GROUPS.map((g) => {
            const { have, need } = progress(build, g.id);
            return (
              <details key={g.id} open={open === g.id}>
                <summary
                  className="flex h-9 list-none items-center gap-2 rounded-md px-2 text-ink-200 select-none [@media(hover:hover)]:hover:bg-ink-800"
                  onClick={(e) => {
                    e.preventDefault();
                    setOpen(open === g.id ? null : g.id);
                  }}
                >
                  <Icon name="chevron" className={open === g.id ? 'text-ink-400' : '-rotate-90 text-ink-400'} />
                  <span className="flex-1 font-medium">{g.label}</span>
                  <span className={`text-[13px] tabular-nums ${need > 0 && have < need ? 'text-warn' : have > 0 ? 'text-ok' : 'text-ink-500'}`}>
                    {need > 0 ? `${have}/${need}` : have || ''}
                  </span>
                </summary>
                {open === g.id && <ul className="pb-2">{CATALOG.filter((c) => c.group === g.id).map((c) => <Card key={c.id} spec={c} count={used(c.id)} />)}</ul>}
              </details>
            );
          })
        )}
      </div>
    </aside>
  );
};
