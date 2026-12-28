import type { ReactNode } from 'react';
import { useRef } from 'react';
import { IconButton } from '../ui/controls.tsx';
import type { IconName } from '../ui/icons.tsx';
import { Icon } from '../ui/icons.tsx';
import { useRovingFocus } from '../ui/roving.ts';
import { Arena } from '../arena/Arena.tsx';
import { Ide } from '../ide/Ide.tsx';
import { Workbench } from '../workbench/Workbench.tsx';
import { actions } from '../workbench/actions.ts';
import type { Workspace } from './appStore.ts';
import { openWorkspace, useApp } from './appStore.ts';
import { useBuild } from './buildStore.ts';
import type { NoticeTone } from './notices.ts';
import { dismissNotice, useNotice } from './notices.ts';

const TABS: readonly { id: Workspace; label: string; icon: IconName }[] = [
  { id: 'workbench', label: 'Workbench', icon: 'wrench' },
  { id: 'firmware', label: 'Firmware', icon: 'code' },
  { id: 'arena', label: 'Flight arena', icon: 'city' },
];

const TONE: Record<NoticeTone, { icon: IconName; color: string }> = {
  info: { icon: 'info', color: 'text-ink-300' }, ok: { icon: 'check', color: 'text-ok' }, warn: { icon: 'warning', color: 'text-warn' }, bad: { icon: 'error', color: 'text-bad' },
};

/** Always in the page, so that screen readers notice when its text changes. */
const Notice = () => {
  const notice = useNotice((s) => s.notice);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4">
      <p role="status" className={notice ? 'pointer-events-auto flex max-w-xl items-start gap-2 rounded-lg border border-ink-600 bg-ink-950 py-2 pr-2 pl-3 text-ink-100' : undefined}>
        {notice && (
          <>
            <Icon name={TONE[notice.tone].icon} className={`mt-0.5 ${TONE[notice.tone].color}`} />
            <span className="pr-1">{notice.text}</span>
            <button type="button" aria-label="Dismiss" title="Dismiss" onClick={dismissNotice} className="grid size-6 shrink-0 place-items-center rounded-md text-ink-400 [@media(hover:hover)]:hover:text-ink-100"><Icon name="close" size={14} /></button>
          </>
        )}
      </p>
    </div>
  );
};

const BuildMenu = () => {
  const name = useBuild((s) => s.build.name);
  const canUndo = useBuild((s) => s.past.length > 0);
  const canRedo = useBuild((s) => s.future.length > 0);
  const { edit, undo, redo } = useBuild.getState();
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="flex min-w-0 items-center gap-1 [&>button]:shrink-0">
      <label className="min-w-0">
        <span className="sr-only">Build name</span>
        <input
          className="h-8 w-56 max-w-full truncate rounded-md border border-transparent bg-transparent px-2 text-right text-ink-200 focus:border-ink-600 focus:bg-ink-950 focus:text-left max-md:hidden [@media(hover:hover)]:hover:border-ink-600"
          value={name}
          maxLength={60}
          onChange={(e) => {
            const next = e.currentTarget.value;
            edit((b) => (b.name === next ? b : { ...b, name: next }), 'name');
          }}
        />
      </label>
      <IconButton icon="undo" label="Undo (Ctrl+Z)" off={!canUndo} onClick={undo} />
      <IconButton icon="redo" label="Redo (Ctrl+Y)" off={!canRedo} onClick={redo} />
      <IconButton icon="open" label="Open a build file" onClick={() => file.current?.click()} />
      <IconButton icon="save" label="Save the build as a file" onClick={actions.save} />
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="open-build"
        onChange={(e) => {
          const picked = e.currentTarget.files?.[0];
          // The same file may be opened twice in a row.
          e.currentTarget.value = '';
          if (picked) void actions.open(picked);
        }}
      />
    </div>
  );
};

const PANEL: Record<Workspace, () => ReactNode> = {
  workbench: () => <Workbench />,
  firmware: () => <Ide />,
  arena: () => <Arena />,
};

export const App = () => {
  const workspace = useApp((s) => s.workspace);
  const tabs = useRef<HTMLDivElement>(null);
  useRovingFocus(tabs);
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-stretch gap-4 border-b border-ink-700 bg-ink-950 px-4">
        <p className="flex shrink-0 items-center gap-2 font-display text-[19px] font-bold tracking-tight whitespace-nowrap text-ink-100 max-sm:hidden">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-6" /><span className="max-lg:sr-only">AEROFORGE-3D</span>
        </p>
        <div ref={tabs} role="tablist" aria-label="Workspaces" focusgroup="tablist nomemory" className="flex shrink-0">
          {TABS.map((t) => (
            <button key={t.id} id={`tab-${t.id}`} type="button" role="tab" aria-selected={workspace === t.id} focusgroupstart={workspace === t.id ? '' : undefined} className="tab" onClick={() => openWorkspace(t.id)}>
              <Icon name={t.icon} />
              <span className="max-sm:sr-only">{t.label}</span>
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <BuildMenu />
      </header>
      <main className="relative min-h-0 flex-1">
        {TABS.map((t) => (
          <section key={t.id} role="tabpanel" aria-labelledby={`tab-${t.id}`} hidden={workspace !== t.id} className="h-full">
            {workspace === t.id && PANEL[t.id]()}
          </section>
        ))}
      </main>
      <Notice />
    </div>
  );
};
