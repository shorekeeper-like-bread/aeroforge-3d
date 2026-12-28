import { useEffect, useRef, useState } from 'react';
import { useBuild } from '../app/buildStore.ts';
import { saveText } from '../app/files.ts';
import { recommendedProgram, useFirmware } from '../app/firmwareStore.ts';
import { notify } from '../app/notices.ts';
import { TEMPLATES, isTemplate, programs, sourceOf, usePrograms } from '../app/programs.ts';
import { t } from '../i18n/index.ts';
import { Button, IconButton } from '../ui/controls.tsx';
import { Icon } from '../ui/icons.tsx';
import { useRovingFocus } from '../ui/roving.ts';
import { DiscardProgram, NewProgram } from './NewProgram.tsx';
import { ide, useIde } from './ideStore.ts';

const MAX_FILE = 400_000;

const importFile = async (file: File): Promise<void> => {
  if (file.size > MAX_FILE) {
    notify(t('That file is too large for the flight controller.'), 'bad');
    return;
  }
  const name = programs.create(file.name, await file.text());
  notify(t('{name} opened.', { name }), 'ok');
};

/** What is on the controller compared with what is in the editor. */
const FlashState = () => {
  const open = usePrograms((s) => s.open);
  const text = usePrograms((s) => s.edits[s.open] ?? TEMPLATES[s.open] ?? '');
  const { image, source, busy } = useFirmware();
  const same = image?.name === open && source === text;
  const [icon, tone, line] = busy
    ? ['chip', 'text-ink-300', t('Compiling…')] as const
    : !image
      ? ['chip', 'text-ink-300', t('No program on the flight controller yet')] as const
      : same
        ? ['check', 'text-ok', t('This program is on the flight controller')] as const
        : image.name === open
          ? ['warning', 'text-warn', t('Changed since it was flashed')] as const
          : ['chip', 'text-ink-300', t('Flashed: {name}', { name: image.name })] as const;
  return (
    <p data-testid="flash-state" className="flex min-w-0 items-center gap-1.5 text-ink-300">
      <Icon name={icon} className={tone} />
      <span className="truncate" title={line}>{line}</span>
    </p>
  );
};

const Toolbar = () => {
  const bar = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const create = useRef<HTMLDialogElement>(null);
  const discard = useRef<HTMLDialogElement>(null);
  useRovingFocus(bar);
  const { open, edits } = usePrograms();
  const busy = useFirmware((s) => s.busy);
  const best = useBuild((s) => recommendedProgram(s.build));
  const own = Object.keys(edits).filter((n) => !isTemplate(n)).sort();
  const touched = open in edits;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-ink-700 bg-ink-950 px-3 py-1.5">
      <div ref={bar} role="toolbar" aria-label={t('Program')} focusgroup="toolbar wrap" className="flex min-w-0 items-center gap-1">
        <label className="min-w-0">
          <span className="sr-only">{t('Program')}</span>
          <select data-testid="program" className="field w-64 max-w-full" value={open} onChange={(e) => programs.open(e.currentTarget.value)}>
            <optgroup label={t('Templates')}>
              {Object.keys(TEMPLATES).map((n) => {
                const edited = n in edits;
                const fits = n === best;
                const label = edited && fits ? t('{name} (changed) · suits this drone', { name: n }) : edited ? t('{name} (changed)', { name: n }) : fits ? t('{name} · suits this drone', { name: n }) : n;
                return <option key={n} value={n}>{label}</option>;
              })}
            </optgroup>
            {own.length > 0 && <optgroup label={t('Your programs')}>{own.map((n) => <option key={n} value={n}>{n}</option>)}</optgroup>}
          </select>
        </label>
        <IconButton icon="plus" label={t('New program')} onClick={() => create.current?.showModal()} />
        <IconButton icon="open" label={t('Open a program file')} onClick={() => file.current?.click()} />
        <IconButton icon="save" label={t('Save the program as a file')} onClick={() => saveText(open, sourceOf(open), 'text/typescript')} />
        <IconButton icon={isTemplate(open) ? 'undo' : 'trash'} label={isTemplate(open) ? t('Go back to the original') : t('Delete this program')} off={!touched} onClick={() => discard.current?.showModal()} />
      </div>
      <span className="flex-1" />
      <FlashState />
      <Button tone="solid" icon="bolt" off={busy} title={t('Compile and write to the flight controller (Ctrl+S)')} data-testid="flash" onClick={() => void ide.flash()}>{t('Flash')}</Button>
      <input
        ref={file}
        type="file"
        accept=".ts,.txt,text/plain"
        hidden
        data-testid="open-program"
        onChange={(e) => {
          const picked = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (picked) void importFile(picked);
        }}
      />
      <NewProgram dialog={create} />
      <DiscardProgram dialog={discard} />
    </div>
  );
};

/** Monaco with everything it needs is downloaded when this pane appears for the first time. */
const Editor = () => {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | { readonly failed: string }>('loading');
  useEffect(() => {
    let editor: { dispose(): void } | null = null;
    let gone = false;
    import('./codeEditor.ts').then(
      ({ CodeEditor }) => {
        if (gone || !box.current) return;
        editor = new CodeEditor(box.current);
        setState('ready');
      },
      (e: unknown) => {
        if (!gone) setState({ failed: e instanceof Error ? e.message : String(e) });
      },
    );
    return () => {
      gone = true;
      editor?.dispose();
      useIde.setState({ problems: [] });
    };
  }, []);
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden" data-testid="editor" data-state={typeof state === 'string' ? state : 'failed'}>
      <div ref={box} className="absolute inset-0" />
      {state === 'loading' && <p className="absolute inset-0 grid place-content-center text-ink-400">{t('Loading the editor…')}</p>}
      {typeof state === 'object' && (
        <div role="alert" className="absolute inset-0 grid place-content-center gap-1 p-6 text-center">
          <p className="eyebrow">{t('The editor could not be loaded')}</p>
          <p className="text-ink-300">{t('{reason}. Reload the page to try again.', { reason: state.failed })}</p>
        </div>
      )}
    </div>
  );
};

export const CodePane = () => (
  <div className="flex h-full min-h-0 flex-col">
    <Toolbar />
    <Editor />
  </div>
);
