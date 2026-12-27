import type { Rng } from '../math/index.ts';
import type { Movers } from '../physics/world.ts';
import { MOVER_STRIDE } from '../physics/world.ts';
import { LANE_OFFSETS, MAINS, PORTAL, SUPER } from './layout.ts';

/**
 * Traffic without a state: where a car is depends on nothing but the time. All signals have the period T, and every
 * second one is half a period late. A car that drives 2·SUPER in T then meets the same phase at every crossing, in both
 * directions, so it never has to stop and never meets the cross traffic.
 */
export const SIGNAL_S = 36;
export const CAR_SPEED = (2 * SUPER) / SIGNAL_S;
/** The lanes are loops: outside the city the cars are in the tunnel. */
export const LOOP = 6 * SUPER;
/** Share of the period around each change of the lights that stays free. */
const CLEAR = 0.045;

export const CAR = 0;
export const VAN = 1;
export const BUS = 2;
export type VehicleKind = typeof CAR | typeof VAN | typeof BUS;
/** Width, height, length. */
export const VEHICLE_SIZE: readonly (readonly [number, number, number])[] = [[1.84, 1.46, 4.5], [2.04, 2.4, 5.7], [2.5, 3.1, 11.6]];

export interface Lane {
  /** Direction of travel: along x or along z. */
  readonly axis: 'x' | 'z';
  /** Constant coordinate of the lane. */
  readonly across: number;
  readonly dir: 1 | -1;
  /** First vehicle and number of vehicles. */
  readonly from: number;
  readonly count: number;
}

/** Four numbers per vehicle in `data`: position on the lane at time 0, constant coordinate, heading (0 to 3), kind. */
export interface Traffic {
  readonly count: number;
  readonly data: Float32Array;
  readonly color: Uint32Array;
  readonly lanes: readonly Lane[];
}

/** Heading codes: 0 north (−z), 1 east (+x), 2 south (+z), 3 west (−x). */
export const headingOf = (axis: 'x' | 'z', dir: 1 | -1): number => (axis === 'z' ? (dir < 0 ? 0 : 2) : dir > 0 ? 1 : 3);

const PAINT: readonly number[] = [0xe8e9ea, 0x1b1d20, 0x8c9196, 0x5b6167, 0x7a1f1c, 0x1d3557, 0xc7c2b6, 0x26403a, 0x9b6a2f, 0xf0f0ee, 0x2b2d31];

/** Position on a lane at time `t`, −LOOP/2 to LOOP/2. */
export const along = (start: number, dir: number, t: number): number => {
  const s = start + dir * CAR_SPEED * t + LOOP / 2;
  return s - Math.floor(s / LOOP) * LOOP - LOOP / 2;
};

/** Signal at the crossing of avenue `i` (counted along x) and `j` (along z): true while north–south traffic may go. */
export const northSouthGreen = (i: number, j: number, t: number): boolean => {
  const p = t / SIGNAL_S + (i + j) / 2;
  return p - Math.floor(p) < 0.5;
};

export const makeTraffic = (rng: Rng, density = 0.62): Traffic => {
  const data: number[] = [];
  const color: number[] = [];
  const lanes: Lane[] = [];
  const period = 2 * SUPER;
  for (const axis of ['x', 'z'] as const) {
    MAINS.forEach((road, i) => {
      for (const dir of [1, -1] as const) {
        // Right-hand traffic: north on the east side, east on the south side.
        const side = axis === 'z' ? -dir : dir;
        LANE_OFFSETS.forEach((offset, lane) => {
          const from = color.length;
          const across = road + side * offset;
          // The window of the signal, as a phase; see the derivation in docs/ARCHITECTURE.md.
          const base = axis === 'z' ? 0 : 0.5;
          for (let k = 0; k < LOOP / period; k++) {
            let p = CLEAR + rng.range(0, 0.02);
            for (;;) {
              const roll = rng.next();
              const kind: VehicleKind = lane === 1 && roll < 0.1 ? BUS : roll < 0.24 ? VAN : CAR;
              const length = VEHICLE_SIZE[kind]![2] / period;
              if (p + length > 0.5 - CLEAR) break;
              if (rng.chance(density)) {
                // Phase of a crossing: frac(i/2 + dir·(first − start)/period) = base + p.
                const start = MAINS[0]! - dir * (base + p + length / 2 - i / 2 + k) * period;
                data.push(along(start, dir, 0), across, headingOf(axis, dir), kind);
                color.push(kind === BUS ? rng.pick([0xc23b22, 0x1f5fa8, 0xe0a526]) : rng.pick(PAINT));
              }
              p += length + rng.range(7, 20) / period;
            }
          }
          lanes.push({ axis, across, dir, from, count: color.length - from });
        });
      }
    });
  }
  return { count: color.length, data: Float32Array.from(data), color: Uint32Array.from(color), lanes };
};

export interface VehiclePose {
  x: number;
  z: number;
  /** Half extents along x and z. */
  hx: number;
  hz: number;
  height: number;
  vx: number;
  vz: number;
  /** False inside the tunnels. */
  visible: boolean;
}

export const makePose = (): VehiclePose => ({ x: 0, z: 0, hx: 0, hz: 0, height: 0, vx: 0, vz: 0, visible: false });

/** Where vehicle `i` is at time `t`. The vertex shader of the city does the same. */
export const vehicleAt = (traffic: Traffic, i: number, t: number, out: VehiclePose): VehiclePose => {
  const { data } = traffic;
  const o = i * 4;
  const heading = data[o + 2]!;
  const size = VEHICLE_SIZE[data[o + 3]!]!;
  const eastWest = heading === 1 || heading === 3;
  const dir = heading === 1 || heading === 2 ? 1 : -1;
  const s = along(data[o]!, dir, t);
  out.x = eastWest ? s : data[o + 1]!;
  out.z = eastWest ? data[o + 1]! : s;
  out.hx = (eastWest ? size[2] : size[0]) / 2;
  out.hz = (eastWest ? size[0] : size[2]) / 2;
  out.height = size[1];
  out.vx = eastWest ? dir * CAR_SPEED : 0;
  out.vz = eastWest ? 0 : dir * CAR_SPEED;
  out.visible = Math.abs(s) < PORTAL;
  return out;
};

/** Nothing on the road is higher, and nothing farther away than this can touch or matter to a drone. */
const REACH_UP = 9;
const REACH = 26;
const MOST = 16;

/** The vehicles around the drone as moving solids. Looks for them ten times a second and moves them in every step. */
export class TrafficField implements Movers {
  count = 0;
  readonly boxes = new Float64Array(MOST * MOVER_STRIDE);
  private readonly traffic: Traffic;
  private readonly near = new Int32Array(MOST);
  private found = 0;
  private next = -Infinity;
  private readonly pose = makePose();

  constructor(traffic: Traffic) {
    this.traffic = traffic;
  }

  update(time: number, x: number, y: number, z: number): void {
    if (y > REACH_UP) {
      this.count = this.found = 0;
      this.next = -Infinity;
      return;
    }
    const { traffic, near, pose, boxes } = this;
    if (time >= this.next || time < this.next - 0.2) {
      this.next = time + 0.1;
      this.found = 0;
      for (const lane of traffic.lanes) {
        if (Math.abs((lane.axis === 'x' ? z : x) - lane.across) > REACH) continue;
        for (let i = lane.from; i < lane.from + lane.count && this.found < MOST; i++) {
          vehicleAt(traffic, i, time, pose);
          if (pose.visible && Math.abs(pose.x - x) < REACH && Math.abs(pose.z - z) < REACH) near[this.found++] = i;
        }
      }
    }
    this.count = 0;
    for (let k = 0; k < this.found; k++) {
      vehicleAt(traffic, near[k]!, time, pose);
      if (!pose.visible) continue;
      const o = this.count++ * MOVER_STRIDE;
      boxes[o] = pose.x;
      boxes[o + 1] = pose.height / 2;
      boxes[o + 2] = pose.z;
      boxes[o + 3] = pose.hx;
      boxes[o + 4] = pose.height / 2;
      boxes[o + 5] = pose.hz;
      boxes[o + 6] = pose.vx;
      boxes[o + 7] = pose.vz;
    }
  }
}
