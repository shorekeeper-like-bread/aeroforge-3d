import type { DroneBuild } from '../../workbench/build.ts';
import { footY } from '../../workbench/pose.ts';
import { getFrame } from '../../catalog/registry.ts';
import type { Piece } from '../kit.ts';
import { Kit } from '../kit.ts';
import { C } from './partMesh.ts';

/** Legs change length with whatever hangs under the belly, so they follow the build and not the frame. */
export const gearKey = (build: DroneBuild): string => `${build.frameId}|${footY(build).toFixed(4)}`;

/**
 * One leg under every motor, or only the leg of one arm. The soles touch the ground exactly where the physics has its
 * foot probes.
 */
export const landingGear = (build: DroneBuild, only?: number): Piece[] => {
  const k = new Kit();
  const frame = getFrame(build.frameId);
  const foot = footY(build);
  for (const a of only === undefined ? frame.arms : [frame.arms[only]!]) {
    const [x, z] = [a.tip[0] * 0.97, a.tip[1] * 0.97];
    const under = -a.thickness / 2;
    const drop = under - foot;
    const w = a.width * 0.46;
    k.group([x, 0, z], [0, Math.atan2(a.tip[0] - a.root[0], a.tip[1] - a.root[1]), 0], () => {
      if (drop < 0.032) {
        // Short bumper printed in one piece.
        k.lathe('plastic', [[0, foot], [w * 0.62, foot], [w * 0.82, foot + drop * 0.12], [w * 0.7, foot + drop * 0.45], [w, under - 0.0016], [w, under], [0, under]], [0, 0, 0], C.tpuOrange, 20);
        k.ring('plastic', w * 0.72, 0.0006, [0, foot + drop * 0.55, 0], C.tpuBlack, [Math.PI / 2, 0, 0], 20);
        return;
      }
      // Carbon leg in a printed clamp with a soft shoe.
      k.lathe('plastic', [[0, under - 0.013], [0.0044, under - 0.013], [0.0052, under - 0.011], [w, under - 0.0024], [w, under], [0, under]], [0, 0, 0], C.tpuBlack, 20);
      k.cyl('metal', 0.0012, 0.0012, 0.0118, [0, under - 0.0086, 0], C.steel, 8, [0, 0, Math.PI / 2]);
      k.cyl('carbon', 0.003, 0.003, drop - 0.016, [0, foot + 0.004 + (drop - 0.016) / 2, 0], C.white, 14);
      k.lathe('plastic', [[0, foot], [0.0058, foot], [0.0068, foot + 0.0018], [0.0062, foot + 0.0048], [0.0042, foot + 0.0128], [0, foot + 0.0128]], [0, 0, 0], C.tpuOrange, 20);
    });
  }
  return k.finish();
};
