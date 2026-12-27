import type { DroneModel } from '../engine/physics/droneModel.ts';
import { compileDrone } from '../engine/physics/droneModel.ts';
import { NO_LOSSES } from '../engine/physics/massProperties.ts';
import type { Performance } from '../engine/physics/performance.ts';
import { computePerformance } from '../engine/physics/performance.ts';
import type { BuildAudit } from '../engine/workbench/audit.ts';
import { auditBuild } from '../engine/workbench/audit.ts';
import type { DroneBuild } from '../engine/workbench/build.ts';

export interface Analysis {
  readonly audit: BuildAudit;
  readonly model: DroneModel;
  readonly performance: Performance;
  /** Centre of mass relative to the middle of the rotors, millimetres: right and aft are positive. */
  readonly offset: { readonly x: number; readonly z: number };
}

const cache = new WeakMap<DroneBuild, Analysis>();

/** The physics engine's own view of a build. The figures on the bench and the drone in the arena come from the same model. */
export const analyse = (build: DroneBuild): Analysis => {
  let a = cache.get(build);
  if (!a) {
    const model = compileDrone(build, NO_LOSSES);
    const n = Math.max(1, model.sites.length);
    const x = model.sites.reduce((s, r) => s + r.hub.x, 0) / n;
    const z = model.sites.reduce((s, r) => s + r.hub.z, 0) / n;
    a = { audit: auditBuild(build), model, performance: computePerformance(model), offset: { x: (model.com.x - x) * 1000, z: (model.com.z - z) * 1000 } };
    cache.set(build, a);
  }
  return a;
};
