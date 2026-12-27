import type { PadNet, PadSpec, Solid, Triple } from './types.ts';

/** Evenly spaced pads along a board edge. */
export const padRow = (pads: readonly (readonly [string, PadNet])[], from: Triple, to: Triple): PadSpec[] =>
  pads.map(([id, net], i) => {
    const t = pads.length === 1 ? 0.5 : i / (pads.length - 1);
    return {
      id,
      net,
      pos: [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t],
    };
  });

/** Homogeneous box sitting on its mounting face. */
export const boxSolid = (size: Triple): Solid[] => [{ shape: 'box', size, at: [0, size[1] / 2, 0], massFrac: 1 }];

export const cylinderSolid = (radius: number, height: number): Solid[] => [
  { shape: 'cylinder', radius, height, at: [0, height / 2, 0], massFrac: 1 },
];
