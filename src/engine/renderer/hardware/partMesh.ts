import type { Triple } from '../../catalog/types.ts';
import type { Piece } from '../kit.ts';

export type MovingName = 'bell' | 'blades' | 'yoke' | 'head' | 'parcel' | 'lid';

/** Geometry of one component in its own axes. Moving sub-assemblies carry their own pivot. */
export interface PartMesh {
  body: Piece[];
  moving: { name: MovingName; pivot: Triple; pieces: Piece[] }[];
}

/** Shared colour vocabulary of the hardware. Prints and textures are multiplied on top of these. */
export const C = {
  white: 0xffffff,
  black: 0x111315,
  chip: 0x1b1d20,
  rubber: 0x17191b,
  steel: 0xb4bbc2,
  dark: 0x33383d,
  alu: 0xc9ced3,
  gold: 0xd9a84a,
  copper: 0xc8713a,
  tin: 0xcdd2d6,
  xt60: 0xf0b51e,
  tpuOrange: 0xe2591c,
  tpuBlack: 0x222528,
  paper: 0xe9e6dc,
} as const;
