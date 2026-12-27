import { create } from 'zustand';

export type Workspace = 'workbench' | 'firmware' | 'arena';

const KEY = 'aeroforge.workspace';
const NAMES: readonly Workspace[] = ['workbench', 'firmware', 'arena'];

const restore = (): Workspace => {
  const hash = location.hash.slice(1) as Workspace;
  if (NAMES.includes(hash)) return hash;
  try {
    const saved = sessionStorage.getItem(KEY) as Workspace;
    if (NAMES.includes(saved)) return saved;
  } catch {
    // Storage may be blocked; the workbench is the natural first screen.
  }
  return 'workbench';
};

/** Which of the three workspaces is open. Only the open one exists in the page. */
export const useApp = create<{ workspace: Workspace }>()(() => ({ workspace: restore() }));

export const openWorkspace = (workspace: Workspace): void => {
  useApp.setState({ workspace });
  history.replaceState(null, '', `#${workspace}`);
  try {
    sessionStorage.setItem(KEY, workspace);
  } catch {
    // See above.
  }
};
