/**
 * Street plan. Five by five superblocks of 240 m, separated by main avenues; two narrow side streets in each direction
 * divide every superblock into nine blocks. The avenues never move: the traffic signals depend on their even spacing.
 * Only the side streets follow the seed.
 */
export const CITY_HALF = 600;
export const SUPER = 240;
export const COLUMNS = 5;
/** Centre lines of the main avenues, the same along x and z. */
export const MAINS: readonly number[] = [-360, -120, 120, 360];
/** Half the carriageway of an avenue: four lanes and two parking strips. */
export const MAIN_HALF = 9.8;
export const LANE_OFFSETS: readonly number[] = [2, 5.4];
export const SIDE_HALF = 4.4;
/** Width of a pavement. */
export const WALK = 4.2;
export const KERB = 0.15;
/** Lamp posts stand this far behind the kerb. */
export const LAMP_BACK = 0.9;
export const MAIN_LAMP_PITCH = 30;
export const LAMP_HEIGHT = 7.6;
/** The avenues dive into tunnels here. */
export const PORTAL = 604;
/** Edge of the island. Outside is the sea. */
export const QUAY = 622;

/** Lower edge of superblock `i`, centre line of the avenue or edge of the city. */
export const superEdge = (i: number): number => -CITY_HALF + i * SUPER;

export interface Rect {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
}

export const inset = (r: Rect, by: number): Rect => ({ x0: r.x0 + by, z0: r.z0 + by, x1: r.x1 - by, z1: r.z1 - by });

/** Column and row of the park and of the plaza with the helipad south of it. */
export const PARK = { col: 2, row: 1 } as const;
export const PLAZA = { col: 2, row: 2 } as const;
export const isGreen = (col: number, row: number): boolean => col === PARK.col && (row === PARK.row || row === PLAZA.row);

/** Ground inside a superblock, without the avenues around it. */
export const superRect = (col: number, row: number): Rect => {
  const lo = (i: number): number => superEdge(i) + (i === 0 ? 4 : MAIN_HALF);
  const hi = (i: number): number => superEdge(i + 1) - (i === COLUMNS - 1 ? 4 : MAIN_HALF);
  return { x0: lo(col), z0: lo(row), x1: hi(col), z1: hi(row) };
};
