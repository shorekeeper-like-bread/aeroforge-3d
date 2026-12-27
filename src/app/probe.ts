import type { FrameStats } from '../engine/renderer/host.ts';
import { getHost } from '../engine/renderer/host.ts';
import type { RecordRing } from '../engine/sim/telemetry.ts';
import type { DroneBuild } from '../engine/workbench/build.ts';
import type { Analysis } from './analysis.ts';
import { analyse } from './analysis.ts';
import { useBuild } from './buildStore.ts';

/** Look inside the running app from the browser console and from the end-to-end tests. Reads only. */
export interface Probe {
  readonly render: FrameStats;
  /** Live objects of the WebGL context; they must not grow when workspaces are switched. */
  readonly memory: { readonly geometries: number; readonly textures: number; readonly programs: number };
  readonly build: DroneBuild;
  readonly analysis: Analysis;
  /** Position of a part, mount, pad or handle in the open 3D view, CSS pixels. */
  pointOf: ((id: string) => { x: number; y: number } | null) | null;
  /** Flight record of the running simulation. */
  ring: RecordRing | null;
}

declare global {
  interface Window {
    __aeroforge?: Probe;
  }
}

export const probe: Probe = {
  get render() {
    return getHost().stats;
  },
  get memory() {
    const { memory, programs } = getHost().gl.info;
    return { geometries: memory.geometries, textures: memory.textures, programs: programs?.length ?? 0 };
  },
  get build() {
    return useBuild.getState().build;
  },
  get analysis() {
    return analyse(useBuild.getState().build);
  },
  pointOf: null,
  ring: null,
};
