import type { UIEvent } from 'react';
import { useEffect, useRef } from 'react';
import { openWorkspace } from '../app/appStore.ts';
import { usePrograms } from '../app/programs.ts';
import type { SerialKind, SerialLine } from '../app/serial.ts';
import { clearSerial, useSerial } from '../app/serial.ts';
import { t } from '../i18n/index.ts';
import { IconButton } from '../ui/controls.tsx';
import type { IconName } from '../ui/icons.tsx';
import { Icon } from '../ui/icons.tsx';
import { useRovingFocus } from '../ui/roving.ts';
import type { Problem } from './ideStore.ts';
import { ide, useIde } from './ideStore.ts';

const LOOK: Record<SerialKind, { text: string; icon: IconName | null; tone: string }> = {
  log: { text: 'text-ink-200', icon: null, tone: '' },
  warn: { text: 'text-warn', icon: 'warning', tone: 'text-warn' },
  error: { text: 'text-bad', icon: 'error', tone: 'text-bad' },
  system: { text: 'text-ink-400', icon: 'chip', tone: 'text-ink-500' },
};

const [CALLED_BEFORE, CALLED_AFTER] = t('called from {list}').split('{list}');

const Place = ({ file, line, column, fn }: { file: string; line: number; column: number; fn?: string }) => (
  <button type="button" className="text-ink-300 underline decoration-ink-500 underline-offset-2 [@media(hover:hover)]:hover:text-ink-100" onClick={() => {
    ide.reveal(file, line, column);
    openWorkspace('firmware');
  }}>
    {fn ? t('{fn}, line {line}', { fn, line }) : `${file}:${line}:${column}`}
  </button>
);

const Line = ({ line }: { line: SerialLine }) => {
  const look = LOOK[line.kind];
  const { at } = line;
  return (
    <li className="grid grid-cols-[4.75rem_1rem_minmax(0,1fr)] items-start gap-2 px-3 [content-visibility:auto] [contain-intrinsic-size:auto_none_auto_20px]">
      <span className="text-right text-ink-500 tabular-nums">{line.time === null ? '' : line.time.toFixed(3)}</span>
      <span className="grid h-5 place-items-center">{look.icon && <Icon name={look.icon} size={12} className={look.tone} />}</span>
      <span className={`break-words whitespace-pre-wrap ${look.text}`}>
        {line.text}
        {at && <> <Place {...at} /></>}
        {at && line.trace.length > 1 && (
          <span className="block text-ink-400">
            {CALLED_BEFORE}{line.trace.slice(1, 4).map((step, i) => <span key={i}>{i > 0 && ', '}<Place file={at.file} line={step.line} column={step.column} fn={step.fn || t('top level')} /></span>)}{CALLED_AFTER}
          </span>
        )}
      </span>
    </li>
  );
};

/** Follows the newest line until the reader scrolls up. */
export const Console = () => {
  const lines = useSerial((s) => s.lines);
  const box = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    if (follow.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines]);
  const onScroll = (e: UIEvent<HTMLDivElement>): void => {
    const b = e.currentTarget;
    follow.current = b.scrollHeight - b.scrollTop - b.clientHeight < 24;
  };
  return (
    <div ref={box} tabIndex={0} role="log" aria-live="off" aria-label={t('Serial console')} data-testid="console" onScroll={onScroll} className="h-full overflow-y-auto py-1.5 font-mono text-[12.5px] leading-5 focus-visible:-outline-offset-2">
      {lines.length === 0 ? <p className="px-3 font-sans text-[14px] text-ink-400">{t('Whatever the program writes with api.log() appears here.')}</p> : <ul>{lines.map((l) => <Line key={l.id} line={l} />)}</ul>}
    </div>
  );
};

const FROM: Record<Problem['source'], string> = { compiler: t('Syntax'), types: 'TypeScript', flight: t('In flight') };

const Problems = () => {
  const open = usePrograms((s) => s.open);
  const problems = useIde((s) => s.problems);
  if (problems.length === 0) return <p className="px-3 py-1.5 text-ink-400">{t('No problems in {file}.', { file: open })}</p>;
  return (
    <ul className="h-full overflow-y-auto py-1.5" data-testid="problems">
      {problems.map((p, i) => (
        <li key={i}>
          <button type="button" className="flex w-full items-start gap-2 px-3 py-0.5 text-left focus-visible:-outline-offset-2 [@media(hover:hover)]:hover:bg-ink-800" onClick={() => ide.reveal(open, p.line, p.column)}>
            <Icon name={p.severity === 'error' ? 'error' : 'warning'} size={14} className={`mt-[3px] ${p.severity === 'error' ? 'text-bad' : 'text-warn'}`} />
            <span className="min-w-0 flex-1 whitespace-pre-wrap text-ink-200">{p.message}</span>
            <span className="shrink-0 text-[13px] text-ink-400">{FROM[p.source]}</span>
            <span className="w-16 shrink-0 text-right font-mono text-[12.5px] leading-5 text-ink-400 tabular-nums">{p.line}:{p.column}</span>
          </button>
        </li>
      ))}
    </ul>
  );
};

/** Console and list of problems under the code. */
export const Drawer = () => {
  const tabs = useRef<HTMLDivElement>(null);
  useRovingFocus(tabs);
  const drawer = useIde((s) => s.drawer);
  const errors = useIde((s) => s.problems.filter((p) => p.severity === 'error').length);
  const count = useIde((s) => s.problems.length);
  const TABS = [{ id: 'console', label: t('Console') }, { id: 'problems', label: t('Problems') }] as const;
  return (
    <div className="flex h-full min-h-0 flex-col bg-ink-950">
      <div className="flex h-9 shrink-0 items-stretch border-b border-ink-700 pr-1">
        <div ref={tabs} role="tablist" aria-label={t('Output')} focusgroup="tablist nomemory" className="flex">
          {TABS.map((item) => (
            <button key={item.id} id={`out-${item.id}`} type="button" role="tab" aria-selected={drawer === item.id} focusgroupstart={drawer === item.id ? '' : undefined} className="tab tab-small" onClick={() => useIde.setState({ drawer: item.id })}>
              {item.label}
              {item.id === 'problems' && count > 0 && <span className={`rounded-full px-1.5 text-[12px] leading-[18px] font-medium tabular-nums ${errors ? 'bg-bad text-ink-950' : 'bg-warn text-ink-950'}`}>{count}</span>}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        {drawer === 'console' && <IconButton icon="trash" label={t('Clear the console')} className="my-0.5" onClick={clearSerial} />}
      </div>
      <div role="tabpanel" aria-labelledby="out-console" hidden={drawer !== 'console'} className="min-h-0 flex-1">{drawer === 'console' && <Console />}</div>
      <div role="tabpanel" aria-labelledby="out-problems" hidden={drawer !== 'problems'} className="min-h-0 flex-1">{drawer === 'problems' && <Problems />}</div>
    </div>
  );
};
