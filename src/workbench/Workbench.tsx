import { CatalogPanel } from './CatalogPanel.tsx';
import { Hud } from './Hud.tsx';
import { Inspector } from './Inspector.tsx';
import { Viewport } from './Viewport.tsx';

/** Three columns; on a narrow window the 3D view stays on top while figures, settings and parts scroll under it. */
export const Workbench = () => (
  <div className="flex h-full min-h-0 flex-col max-lg:overflow-y-auto lg:grid lg:grid-cols-[15rem_minmax(0,1fr)_17rem] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[17.5rem_minmax(0,1fr)_19.5rem]">
    <CatalogPanel />
    <div className="flex min-h-0 min-w-0 flex-col max-lg:contents">
      <Viewport />
      <Hud />
    </div>
    <Inspector />
  </div>
);
