import type { MissionInfo } from '../firmware/hardwareInfo.ts';
import { Rng, clamp } from '../math/index.ts';
import type { PrimitiveSet } from '../physics/bvh.ts';
import { Bvh, PrimitiveBuilder, makeHit } from '../physics/bvh.ts';
import { SKY } from '../physics/sensorSim.ts';
import type { Rect } from './layout.ts';
import {
  CITY_HALF, COLUMNS, KERB, LAMP_BACK, LAMP_HEIGHT, MAINS, MAIN_HALF, MAIN_LAMP_PITCH, PARK, PLAZA, PORTAL, QUAY, SIDE_HALF, WALK, inset, isGreen, superEdge, superRect,
} from './layout.ts';
import type { Traffic } from './traffic.ts';
import { makeTraffic } from './traffic.ts';

/** What a collision solid is made of. The renderer draws every class with its own mesh. */
export const TAG = { wall: 0, trim: 1, slab: 2, trunk: 3, crown: 4, tank: 5, post: 6, lantern: 7, car: 8 } as const;

/** Appearance of walls and trims. Below `matte` the box has windows. */
export const LOOK = { glass: 0, office: 1, brick: 2, plaster: 3, shop: 4, matte: 8, metal: 9, glow: 10, solar: 11, garden: 12 } as const;

/**
 * Floats per primitive in `City.look`: look, random number, height of a storey or strength of the light, packed colour.
 * Pavement slabs carry their use in the third: 0 downtown, 1 mixed, 2 residential, 3 park.
 */
export const LOOK_STRIDE = 4;

export type District = 'downtown' | 'midrise' | 'residential';

export interface Building {
  readonly district: District;
  readonly x: number;
  readonly z: number;
  /** Highest roof. */
  readonly roof: { readonly x: number; readonly z: number; readonly hx: number; readonly hz: number; readonly y: number };
}

export interface Zone {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
}

export interface Path {
  readonly points: readonly (readonly [number, number])[];
  readonly half: number;
}

export interface City {
  readonly seed: number;
  readonly prims: PrimitiveSet;
  readonly look: Float32Array;
  readonly buildings: readonly Building[];
  readonly traffic: Traffic;
  /** Centre lines of the ten side streets in each direction. */
  readonly sideX: readonly number[];
  readonly sideZ: readonly number[];
  /** Surface of the helipad. The drone starts here, facing north. */
  readonly home: { readonly x: number; readonly y: number; readonly z: number };
  readonly zones: readonly Zone[];
  readonly mission: MissionInfo;
  /** The pond is a chain of overlapping circles: x, z, radius. */
  readonly pond: readonly (readonly [number, number, number])[];
  readonly paths: readonly Path[];
  /** Red lights on masts and high roofs: x, y, z. */
  readonly beacons: Float32Array;
}

/** Nothing in the city is higher than this. */
export const CITY_TOP = 149;
const PAD_HALF = 11;
const PAD_HEIGHT = 0.35;
const ZONES = 5;

const BRICKS: readonly number[] = [0x8a4b38, 0x9c5a41, 0x6f3b2f, 0xa77b5c, 0x7d5a48, 0xb08e6e];
const PLASTER: readonly number[] = [0xcfc8b8, 0xb9b4a8, 0xd9d3c6, 0xa8adb0, 0xc4b59b, 0x9aa3a6, 0xbfa893];
const STONE: readonly number[] = [0x8f9396, 0xa39d92, 0x777c80, 0xb1aca0, 0x6a6e73];
const TINTS: readonly number[] = [0x3b5566, 0x2d4452, 0x4a5c60, 0x37474f, 0x5b6b6a, 0x3d4a5e, 0x57503f];
const SIGNS: readonly number[] = [0xff3d5a, 0x29c5ff, 0xffb02e, 0x7dff6a, 0xd05bff, 0xff7a2a, 0xf4f6ff];
const GREENS: readonly number[] = [0x4d6b2a, 0x5b7a32, 0x3f5f2c, 0x6b8436, 0x456a38, 0x7a7f2f];

/** Distance from (x, z) to the nearest path centre line minus its half width. */
export const pathDistance = (paths: readonly Path[], x: number, z: number): number => {
  let best = Infinity;
  for (const { points, half } of paths) {
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1]!;
      const [bx, bz] = points[i]!;
      const dx = bx - ax;
      const dz = bz - az;
      const l = dx * dx + dz * dz;
      const t = l > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / l, 0, 1) : 0;
      const ex = x - ax - dx * t;
      const ez = z - az - dz * t;
      best = Math.min(best, Math.sqrt(ex * ex + ez * ez) - half);
    }
  }
  return best;
};

/** Signed distance to the shore, negative on the water. The circles melt into each other. */
export const pondDistance = (pond: City['pond'], x: number, z: number): number => {
  const K = 9;
  let d = Infinity;
  for (const [cx, cz, r] of pond) {
    const e = Math.sqrt((x - cx) * (x - cx) + (z - cz) * (z - cz)) - r;
    if (d === Infinity) d = e;
    else {
      const h = Math.max(K - Math.abs(d - e), 0) / K;
      d = Math.min(d, e) - (h * h * K) / 4;
    }
  }
  return d;
};

/** Bends a path around the water: cuts it into short pieces and pushes every one of them ashore. */
const ashore = (pond: City['pond'], points: readonly (readonly [number, number])[]): [number, number][] => {
  const DRY = 3.2;
  const E = 0.25;
  const out: [number, number][] = [];
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i]!;
    if (i > 0) {
      const [px, pz] = points[i - 1]!;
      const n = Math.ceil(Math.hypot(x - px, z - pz) / 5);
      for (let k = 1; k < n; k++) out.push([px + ((x - px) * k) / n, pz + ((z - pz) * k) / n]);
    }
    out.push([x, z]);
  }
  for (const p of out) {
    for (let k = 0; k < 40; k++) {
      const d = pondDistance(pond, p[0], p[1]);
      if (d >= DRY) break;
      const gx = pondDistance(pond, p[0] + E, p[1]) - pondDistance(pond, p[0] - E, p[1]);
      const gz = pondDistance(pond, p[0], p[1] + E) - pondDistance(pond, p[0], p[1] - E);
      const l = Math.hypot(gx, gz) || 1;
      p[0] += (gx / l) * (DRY - d + 0.05);
      p[1] += (gz / l) * (DRY - d + 0.05);
    }
  }
  // Straight stretches need no corners.
  return out.filter((p, i) => {
    const a = out[i - 1];
    const b = out[i + 1];
    return !a || !b || Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > 0.02;
  });
};

/** Districts from west to east, north to south. A seed may turn the map around. */
const PLAN: readonly (readonly District[])[] = [
  ['midrise', 'downtown', 'downtown', 'downtown', 'midrise'],
  ['residential', 'midrise', 'midrise', 'downtown', 'downtown'],
  ['residential', 'residential', 'midrise', 'midrise', 'downtown'],
  ['residential', 'residential', 'midrise', 'midrise', 'midrise'],
  ['residential', 'residential', 'residential', 'midrise', 'midrise'],
];

interface Roof {
  x: number;
  z: number;
  hx: number;
  hz: number;
  y: number;
  yaw: number;
  district: District;
  /** Something already stands on it. */
  taken: boolean;
}

class CityBuilder {
  private readonly rng: Rng;
  private readonly b = new PrimitiveBuilder();
  private readonly look: number[] = [];
  private readonly buildings: Building[] = [];
  private readonly roofs: Roof[] = [];
  private readonly beacons: number[] = [];
  private readonly sideX: number[] = [];
  private readonly sideZ: number[] = [];
  private pond: [number, number, number][] = [];
  private paths: Path[] = [];
  private readonly mirror: boolean;
  private readonly seed: number;

  constructor(seed: number) {
    this.seed = seed;
    this.rng = new Rng(seed ^ 0x3c6ef372);
    this.mirror = this.rng.chance(0.5);
  }

  // ── Solids ──────────────────────────────────────────────────────────────────────────────────

  /** Box from `y0` to `y1`. */
  private box(x: number, z: number, y0: number, y1: number, hx: number, hz: number, tag: number, look: number, color: number, extra = 0, yaw = 0): void {
    this.b.box(x, (y0 + y1) / 2, z, hx, (y1 - y0) / 2, hz, yaw, tag);
    this.look.push(look, this.rng.next(), extra, color);
  }

  private trim(x: number, z: number, y0: number, y1: number, hx: number, hz: number, color: number, look: number = LOOK.matte, yaw = 0, extra = 0): void {
    this.box(x, z, y0, y1, hx, hz, TAG.trim, look, color, extra, yaw);
  }

  private crown(x: number, y: number, z: number, r: number, color: number): void {
    this.b.sphere(x, y, z, r, TAG.crown);
    this.look.push(0, this.rng.next(), 0, color);
  }

  private tree(x: number, z: number, y: number, scale = 1): void {
    const { rng } = this;
    const color = rng.pick(GREENS);
    const slim = rng.chance(0.3);
    const r = (slim ? rng.range(1.3, 1.8) : rng.range(1.9, 3.1)) * scale;
    const stem = (slim ? 1.6 : rng.range(1.7, 2.6)) * scale;
    this.box(x, z, y, y + stem + r * 0.7, 0.09 + r * 0.05, 0.09 + r * 0.05, TAG.trunk, LOOK.matte, 0x4a3a2c, 0, rng.range(0, 1.5));
    this.crown(x, y + stem + r * 0.8, z, r, color);
    if (slim) this.crown(x, y + stem + r * 2.05, z, r * 0.78, color);
  }

  /** Low wall around a flat roof. */
  private parapet(r: Roof, height: number, color: number): void {
    const w = 0.16;
    const c = Math.cos(r.yaw);
    const s = Math.sin(r.yaw);
    const put = (lx: number, lz: number, hx: number, hz: number): void => this.trim(r.x + lx * c + lz * s, r.z - lx * s + lz * c, r.y, r.y + height, hx, hz, color, LOOK.matte, r.yaw);
    put(0, r.hz - w, r.hx, w);
    put(0, -r.hz + w, r.hx, w);
    put(r.hx - w, 0, w, r.hz - 2 * w);
    put(-r.hx + w, 0, w, r.hz - 2 * w);
  }

  private roof(r: Omit<Roof, 'taken'>): Roof {
    const roof: Roof = { ...r, taken: false };
    this.roofs.push(roof);
    return roof;
  }

  // ── Buildings ───────────────────────────────────────────────────────────────────────────────

  private finish(district: District, x: number, z: number, top: Roof): void {
    this.buildings.push({ district, x, z, roof: top });
  }

  private tower(r: Rect, target: number): void {
    const { rng } = this;
    const x = (r.x0 + r.x1) / 2;
    const z = (r.z0 + r.z1) / 2;
    const HX = (r.x1 - r.x0) / 2;
    const HZ = (r.z1 - r.z0) / 2;
    const look = rng.chance(0.62) ? LOOK.glass : LOOK.office;
    const color = look === LOOK.glass ? rng.pick(TINTS) : rng.pick(STONE);
    const storey = rng.range(3.7, 4.3);
    const podium = Math.round(rng.range(2, 5)) * 4.5;
    this.box(x, z, KERB, podium, HX, HZ, TAG.wall, LOOK.shop, rng.pick(STONE), 4.5);
    const plinth: Roof = { x, z, hx: HX, hz: HZ, y: podium, yaw: 0, district: 'downtown', taken: false };
    this.parapet(plinth, 1.1, 0x6f7478);
    if (rng.chance(0.55)) this.sign(r, podium);

    const kind = rng.next();
    let hx = HX * rng.range(0.66, 0.84);
    let hz = HZ * rng.range(0.66, 0.84);
    // Nobody rents a tower that is a slab of a few metres, or one that is as deep as a block.
    hx = clamp(hx, 7, 21);
    hz = clamp(hz, 7, 21);
    let y = podium;
    let top: Roof;
    if (kind < 0.42) {
      // Setbacks.
      const tiers = rng.int(2, 4);
      top = plinth;
      for (let i = 0; i < tiers; i++) {
        const y1 = i === tiers - 1 ? target : y + (target - y) * rng.range(0.38, 0.6);
        this.box(x, z, y, y1, hx, hz, TAG.wall, look, color, storey);
        top = { x, z, hx, hz, y: y1, yaw: 0, district: 'downtown', taken: false };
        if (i < tiers - 1) this.parapet(top, 0.9, 0x5f6468);
        y = y1;
        hx = Math.max(5, hx * rng.range(0.74, 0.9));
        hz = Math.max(5, hz * rng.range(0.74, 0.9));
      }
      this.roofs.push(top);
    } else if (kind < 0.7) {
      // Two blades that slide past each other.
      const low = podium + (target - podium) * rng.range(0.66, 0.86);
      const cut = hx * rng.range(0.1, 0.25);
      this.box(x - hx / 2 - cut / 2, z - hz * 0.12, y, target, hx / 2 + cut / 2, hz * 0.88, TAG.wall, look, color, storey);
      this.box(x + hx / 2 + cut / 2, z + hz * 0.12, y, low, hx / 2 - cut / 2, hz * 0.88, TAG.wall, look === LOOK.glass ? LOOK.office : LOOK.glass, rng.pick(look === LOOK.glass ? STONE : TINTS), storey);
      const side = this.roof({ x: x + hx / 2 + cut / 2, z: z + hz * 0.12, hx: hx / 2 - cut / 2, hz: hz * 0.88, y: low, yaw: 0, district: 'downtown' });
      this.parapet(side, 0.9, 0x5f6468);
      top = this.roof({ x: x - hx / 2 - cut / 2, z: z - hz * 0.12, hx: hx / 2 + cut / 2, hz: hz * 0.88, y: target, yaw: 0, district: 'downtown' });
    } else if (kind < 0.84) {
      // Turned stacks. The corners have to stay on the plot.
      const n = rng.int(3, 5);
      const h = Math.min(hx, hz, (Math.min(HX, HZ) - 0.4) / 1.36);
      const step = rng.range(0.1, 0.2) * (rng.chance(0.5) ? 1 : -1);
      top = { x, z, hx: h, hz: h, y, yaw: 0, district: 'downtown', taken: false };
      for (let i = 0; i < n; i++) {
        const y1 = podium + ((target - podium) * (i + 1)) / n;
        const yaw = step * i;
        this.box(x, z, y, y1, h, h, TAG.wall, look, color, storey, yaw);
        top = { x, z, hx: h, hz: h, y: y1, yaw, district: 'downtown', taken: false };
        y = y1;
      }
      this.roofs.push(top);
    } else {
      this.box(x, z, y, target, hx, hz, TAG.wall, look, color, storey);
      top = this.roof({ x, z, hx, hz, y: target, yaw: 0, district: 'downtown' });
      // Fins on the short sides.
      for (const s of [-1, 1]) this.trim(x + s * (hx + 0.35), z, podium, target + 2, 0.35, hz * 0.22, 0x9ea4a8, LOOK.metal);
    }
    this.parapet(top, 1, 0x5f6468);
    if (target > 92 && rng.chance(0.7)) this.mast(top);
    else if (target > 58) {
      const c = Math.cos(top.yaw);
      const s = Math.sin(top.yaw);
      const lx = top.hx - 0.16;
      const lz = top.hz - 0.16;
      this.beacons.push(top.x + lx * c + lz * s, top.y + 1.2, top.z - lx * s + lz * c);
    }
    this.finish('downtown', x, z, top);
  }

  private mast(top: Roof): void {
    const { rng } = this;
    top.taken = true;
    const base = Math.min(top.hx, top.hz) * 0.5;
    const y0 = top.y;
    const y1 = y0 + rng.range(3.5, 5.5);
    this.trim(top.x, top.z, y0, y1, base, base, 0x6b7176, LOOK.metal, top.yaw);
    const end = Math.min(CITY_TOP, y1 + rng.range(8, 24));
    let y = y1;
    let w = 0.55;
    for (let i = 0; i < 3; i++) {
      const next = i === 2 ? end : y + (end - y1) * 0.36;
      this.trim(top.x, top.z, y, next, w, w, i % 2 ? 0xd8dadc : 0xb5402f, LOOK.metal, top.yaw);
      y = next;
      w *= 0.5;
    }
    this.beacons.push(top.x, end + 0.25, top.z);
  }

  /** Lit sign on a street front. */
  private sign(r: Rect, height: number): void {
    const { rng } = this;
    const color = rng.pick(SIGNS);
    const h = Math.min(height - 4.5, rng.range(3, 9));
    if (h < 2) return;
    const y1 = height - 0.8;
    const alongX = rng.chance(0.5);
    const s = rng.chance(0.5) ? 1 : -1;
    // Blade: sticks out over the pavement. Board: flat on the wall.
    const blade = rng.chance(0.5);
    const len = blade ? 0.8 : rng.range(2.5, 5);
    const deep = blade ? 0.18 : 0.14;
    const at = rng.range(-0.6, 0.6);
    const out = blade ? len : deep;
    if (alongX) this.trim((r.x0 + r.x1) / 2 + (at * (r.x1 - r.x0)) / 2, s > 0 ? r.z1 + out : r.z0 - out, y1 - (blade ? h : h * 0.5), y1, blade ? deep : len, out, color, LOOK.glow, 0, 1);
    else this.trim(s > 0 ? r.x1 + out : r.x0 - out, (r.z0 + r.z1) / 2 + (at * (r.z1 - r.z0)) / 2, y1 - (blade ? h : h * 0.5), y1, out, blade ? deep : len, color, LOOK.glow, 0, 1);
  }

  private midrise(r: Rect): void {
    const { rng } = this;
    const x = (r.x0 + r.x1) / 2;
    const z = (r.z0 + r.z1) / 2;
    const hx = (r.x1 - r.x0) / 2;
    const hz = (r.z1 - r.z0) / 2;
    const storey = 3.6;
    const floors = rng.int(4, 12);
    const h = KERB + 4.5 + floors * storey;
    const look = rng.pick([LOOK.office, LOOK.office, LOOK.brick, LOOK.plaster, LOOK.glass]);
    const color = rng.pick(look === LOOK.brick ? BRICKS : look === LOOK.glass ? TINTS : look === LOOK.office ? STONE : PLASTER);
    this.box(x, z, KERB, 4.6, hx, hz, TAG.wall, LOOK.shop, rng.pick(STONE), 4.45);
    if (rng.chance(0.4)) this.sign(r, Math.min(h, 14));
    // Some stand back from the street above the shops, some have a lower wing.
    const back = rng.chance(0.35) ? 1.8 : 0;
    const wing = rng.chance(0.4) && hx > 9;
    if (wing) {
      const part = rng.range(0.4, 0.6);
      const low = 4.6 + Math.max(2, Math.round(floors * rng.range(0.4, 0.75))) * storey;
      const split = r.x0 + (r.x1 - r.x0) * part;
      this.box((r.x0 + back + split) / 2, z, 4.6, h, (split - r.x0 - back) / 2, hz - back, TAG.wall, look, color, storey);
      this.box((split + r.x1 - back) / 2, z, 4.6, low, (r.x1 - back - split) / 2, hz - back, TAG.wall, look, color, storey);
      const side = this.roof({ x: (split + r.x1 - back) / 2, z, hx: (r.x1 - back - split) / 2, hz: hz - back, y: low, yaw: 0, district: 'midrise' });
      this.parapet(side, 0.8, 0x7b7f82);
      const top = this.roof({ x: (r.x0 + back + split) / 2, z, hx: (split - r.x0 - back) / 2, hz: hz - back, y: h, yaw: 0, district: 'midrise' });
      this.parapet(top, 0.8, 0x7b7f82);
      this.finish('midrise', x, z, top);
      return;
    }
    this.box(x, z, 4.6, h, hx - back, hz - back, TAG.wall, look, color, storey);
    const top = this.roof({ x, z, hx: hx - back, hz: hz - back, y: h, yaw: 0, district: 'midrise' });
    this.parapet(top, 0.8, 0x7b7f82);
    this.finish('midrise', x, z, top);
  }

  private house(r: Rect): void {
    const { rng } = this;
    const x = (r.x0 + r.x1) / 2;
    const z = (r.z0 + r.z1) / 2;
    const hx = (r.x1 - r.x0) / 2;
    const hz = (r.z1 - r.z0) / 2;
    const look = rng.chance(0.6) ? LOOK.brick : LOOK.plaster;
    const color = rng.pick(look === LOOK.brick ? BRICKS : PLASTER);
    const h = KERB + rng.int(3, 8) * 3.2 + 0.6;
    this.box(x, z, KERB, h, hx, hz, TAG.wall, look, color, 3.2);
    const top = this.roof({ x, z, hx, hz, y: h, yaw: 0, district: 'residential' });
    this.parapet(top, 0.7, color);
    this.finish('residential', x, z, top);
  }

  /** Machines, tanks, sheds and gardens on one roof. Everything keeps clear of everything else. */
  private furnish(r: Roof): void {
    const { rng } = this;
    const free = Math.min(r.hx, r.hz);
    if (r.taken || free < 2.6) return;
    const placed: [number, number, number, number][] = [];
    const c = Math.cos(r.yaw);
    const s = Math.sin(r.yaw);
    const spot = (hx: number, hz: number): [number, number] | null => {
      for (let i = 0; i < 8; i++) {
        const lx = rng.range(-1, 1) * (r.hx - hx - 0.9);
        const lz = rng.range(-1, 1) * (r.hz - hz - 0.9);
        if (hx + 0.9 > r.hx || hz + 0.9 > r.hz) return null;
        if (placed.some(([px, pz, qx, qz]) => Math.abs(lx - px) < hx + qx + 0.5 && Math.abs(lz - pz) < hz + qz + 0.5)) continue;
        placed.push([lx, lz, hx, hz]);
        return [r.x + lx * c + lz * s, r.z - lx * s + lz * c];
      }
      return null;
    };
    const area = r.hx * r.hz * 4;
    // Stairs up to the roof.
    const shed = spot(1.6, 1.3);
    if (shed) this.trim(shed[0], shed[1], r.y, r.y + 2.5, 1.6, 1.3, r.district === 'residential' ? 0x8c8579 : 0x74797c, LOOK.matte, r.yaw);
    if (r.district === 'residential') {
      if (rng.chance(0.55)) {
        const at = spot(1.35, 1.35);
        if (at) {
          for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) this.trim(at[0] + dx * 0.95, at[1] + dz * 0.95, r.y, r.y + 1.5, 0.07, 0.07, 0x4c4f52, LOOK.metal);
          this.box(at[0], at[1], r.y + 1.5, r.y + 4.1, 1.35, 1.35, TAG.tank, LOOK.matte, 0x6e4f38);
        }
      }
      if (rng.chance(0.35)) {
        const at = spot(2.3, 1.5);
        if (at) this.trim(at[0], at[1], r.y, r.y + 0.45, 2.3, 1.5, 0x4e6a34, LOOK.garden, r.yaw);
      }
    }
    if (rng.chance(0.4)) {
      const rows = clamp(Math.floor(area / 90), 1, 4);
      for (let i = 0; i < rows; i++) {
        const at = spot(2.6, 0.85);
        if (at) this.trim(at[0], at[1], r.y + 0.25, r.y + 0.42, 2.6, 0.85, 0x16233f, LOOK.solar, r.yaw);
      }
    }
    const units = clamp(Math.floor(area / 55), 1, 7);
    for (let i = 0; i < units; i++) {
      const hx = rng.range(0.6, 1.5);
      const hz = rng.range(0.5, 1.1);
      const at = spot(hx, hz);
      if (at) this.trim(at[0], at[1], r.y, r.y + rng.range(0.9, 1.9), hx, hz, rng.pick([0x9aa0a4, 0x868c90, 0xb0b4b6]), LOOK.metal, r.yaw);
    }
    if (rng.chance(0.3)) {
      const at = spot(0.3, 0.3);
      if (at) this.trim(at[0], at[1], r.y, r.y + rng.range(3, 6.5), 0.05, 0.05, 0xb8bcc0, LOOK.metal);
    }
    if (r.district === 'midrise' && rng.chance(0.16) && r.hx > 6) {
      const at = spot(3.4, 0.35);
      if (at) {
        this.trim(at[0] - 2.4, at[1], r.y, r.y + 1.6, 0.1, 0.1, 0x4c4f52, LOOK.metal);
        this.trim(at[0] + 2.4, at[1], r.y, r.y + 1.6, 0.1, 0.1, 0x4c4f52, LOOK.metal);
        this.trim(at[0], at[1], r.y + 1.6, r.y + 4.6, 3.4, 0.16, rng.pick(SIGNS), LOOK.glow, 0, 0.8);
      }
    }
  }

  // ── Blocks ──────────────────────────────────────────────────────────────────────────────────

  private block(cell: Rect, district: District, near: number): void {
    const { rng } = this;
    const mx = (cell.x0 + cell.x1) / 2;
    const mz = (cell.z0 + cell.z1) / 2;
    this.box(mx, mz, 0, KERB, (cell.x1 - cell.x0) / 2, (cell.z1 - cell.z0) / 2, TAG.slab, LOOK.matte, 0, district === 'downtown' ? 0 : district === 'midrise' ? 1 : 2);
    const lot = inset(cell, WALK);
    if (district === 'downtown') {
      const roll = rng.next();
      const height = (): number => clamp(rng.range(44, 92) + near * rng.range(10, 62), 40, 131);
      const g = 3.5;
      if (roll < 0.22) return this.tower(inset(lot, 2), Math.min(136, height() + 8));
      if (roll < 0.62) {
        const cut = rng.range(0.42, 0.58);
        if (rng.chance(0.5)) {
          const m = lot.x0 + (lot.x1 - lot.x0) * cut;
          this.tower({ ...lot, x1: m - g }, height());
          this.tower({ ...lot, x0: m + g }, height());
          if (rng.chance(0.5)) this.skybridge(m, (lot.z0 + lot.z1) / 2, true);
        } else {
          const m = lot.z0 + (lot.z1 - lot.z0) * cut;
          this.tower({ ...lot, z1: m - g }, height());
          this.tower({ ...lot, z0: m + g }, height());
          if (rng.chance(0.5)) this.skybridge((lot.x0 + lot.x1) / 2, m, false);
        }
        return;
      }
      for (const a of [0, 1]) for (const c of [0, 1]) {
        const w = (lot.x1 - lot.x0 - 2 * g) / 2;
        const d = (lot.z1 - lot.z0 - 2 * g) / 2;
        const x0 = lot.x0 + a * (w + 2 * g);
        const z0 = lot.z0 + c * (d + 2 * g);
        this.tower({ x0, z0, x1: x0 + w, z1: z0 + d }, height() * 0.8);
      }
      return;
    }
    if (district === 'midrise') {
      // Two rows with an alley, two or three houses each.
      const m = (lot.z0 + lot.z1) / 2 + rng.range(-5, 5);
      for (const [z0, z1] of [[lot.z0, m - 2.5], [m + 2.5, lot.z1]] as const) {
        const n = rng.int(2, 3);
        let x = lot.x0;
        for (let i = 0; i < n; i++) {
          const x1 = i === n - 1 ? lot.x1 : lot.x0 + ((lot.x1 - lot.x0) * (i + 1)) / n + rng.range(-3, 3);
          this.midrise({ x0: x, z0, x1: x1 - (i === n - 1 ? 0 : 1.2), z1 });
          x = x1 + 1.2;
        }
      }
      return;
    }
    // Rows of houses on two streets, gardens between them.
    const depth = rng.range(15, 18);
    for (const [z0, z1] of [[lot.z0, lot.z0 + depth], [lot.z1 - depth, lot.z1]] as const) {
      const n = rng.int(2, 4);
      let x = lot.x0;
      for (let i = 0; i < n; i++) {
        const x1 = i === n - 1 ? lot.x1 : lot.x0 + ((lot.x1 - lot.x0) * (i + 1)) / n + rng.range(-2, 2);
        this.house({ x0: x, z0, x1: x1 - (i === n - 1 ? 0 : 1), z1 });
        x = x1 + 1;
      }
    }
    for (let i = 0; i < 4; i++) this.tree(rng.range(lot.x0 + 4, lot.x1 - 4), rng.range(lot.z0 + depth + 3.5, lot.z1 - depth - 3.5), KERB, 0.85);
  }

  /** Glass passage between two towers of a block. It only appears where it meets both of them. */
  private skybridge(x: number, z: number, alongX: boolean): void {
    const { rng } = this;
    const [a, b] = this.buildings.slice(-2);
    if (!a || !b) return;
    const y = Math.min(a.roof.y, b.roof.y) * rng.range(0.35, 0.55);
    const probe = (dx: number, dz: number): number => {
      let best = Infinity;
      const d = this.b.view;
      for (let i = 0; i < this.b.count; i++) {
        const o = i * 8;
        if (d[o + 7] !== 0 || Math.abs(d[o + 1]! - y) > d[o + 4]! - 3) continue;
        const near = dx !== 0 ? (d[o]! - x) * dx - d[o + 3]! : (d[o + 2]! - z) * dz - d[o + 5]!;
        const off = dx !== 0 ? Math.abs(d[o + 2]! - z) - d[o + 5]! : Math.abs(d[o]! - x) - d[o + 3]!;
        if (near > 0 && off < -2.2) best = Math.min(best, near);
      }
      return best;
    };
    const p = alongX ? probe(1, 0) : probe(0, 1);
    const q = alongX ? probe(-1, 0) : probe(0, -1);
    if (p > 18 || q > 18) return;
    const mid = (p - q) / 2;
    const half = (p + q) / 2 + 0.3;
    this.box(alongX ? x + mid : x, alongX ? z : z + mid, y - 1.8, y + 1.8, alongX ? half : 1.7, alongX ? 1.7 : half, TAG.wall, LOOK.glass, 0x54707e, 3.6);
  }

  // ── Park ────────────────────────────────────────────────────────────────────────────────────

  private park(): void {
    const { rng } = this;
    const north = superRect(PARK.col, PARK.row);
    const plaza = superRect(PLAZA.col, PLAZA.row);
    for (const r of [north, plaza]) this.box((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, 0, KERB, (r.x1 - r.x0) / 2, (r.z1 - r.z0) / 2, TAG.slab, LOOK.matte, 0, 3);
    // The pond winds from the south-west to the north-east of the park.
    const side = rng.chance(0.5) ? 1 : -1;
    const w = [-62, -30, 4, 36, 60].map((x) => side * (x + rng.range(-6, 6)));
    const h = [-190, -214, -236, -256, -290].map((z) => z + rng.range(-8, 8));
    const size = [24, 15, 27, 15, 22];
    this.pond = w.map((x, i) => [x, h[i]!, size[i]! + rng.range(-2, 3)]);
    // Two bridges, each across one of the narrows, square to the water.
    const crossing = (i: number): { x: number; z: number; ux: number; uz: number } => {
      const [a, b] = [this.pond[i - 1]!, this.pond[i + 1]!];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.hypot(dx, dz);
      return { x: this.pond[i]![0], z: this.pond[i]![1], ux: -dz / l, uz: dx / l };
    };
    const reach = (c: { x: number; z: number; ux: number; uz: number }, s: number): [number, number] => {
      let d = 0;
      while (d < 60 && pondDistance(this.pond, c.x + c.ux * d * s, c.z + c.uz * d * s) < 2.5) d += 0.5;
      return [c.x + c.ux * d * s, c.z + c.uz * d * s];
    };
    const spans = [1, 3].map((i) => {
      const c = crossing(i);
      return [reach(c, 1), reach(c, -1)] as const;
    });
    for (const [a, b] of spans) this.bridge(a, b);

    const gate = -120 - MAIN_HALF;
    const mid = (r: Rect): number => (r.x0 + r.x1) / 2;
    const up = (s: readonly [readonly [number, number], readonly [number, number]]): [readonly [number, number], readonly [number, number]] => (s[0][1] > s[1][1] ? [s[0], s[1]] : [s[1], s[0]]);
    const [s1, n1] = up(spans[0]!);
    const [s2, n2] = up(spans[1]!);
    const x0 = north.x0 + 14;
    const x1 = north.x1 - 14;
    const z0 = north.z0 + 14;
    const z1 = north.z1 - 14;
    // South shore between the bridges: past the widest pool.
    const south: [number, number] = [this.pond[2]![0], this.pond[2]![1] + this.pond[2]![2] + 6];
    const walks: Path[] = [
      { half: 1.9, points: [[x0, z0 + 8], [x0 + 8, z0], [x1 - 8, z0], [x1, z0 + 8], [x1, z1 - 8], [x1 - 8, z1], [x0 + 8, z1], [x0, z1 - 8], [x0, z0 + 8]] },
      { half: 1.6, points: [[mid(north), gate], [mid(north), z1 - 4], s1] },
      { half: 1.6, points: [n1, [(n1[0] + n2[0]) / 2, Math.min(n1[1], n2[1]) - 6], n2] },
      { half: 1.6, points: [s1, south, s2] },
      { half: 1.6, points: [n1, [n1[0], z0]] },
      { half: 1.6, points: [s2, [s2[0] > 0 ? x1 : x0, s2[1]]] },
      // Plaza: a ring around the helipad and four ways out.
      { half: 2.4, points: Array.from({ length: 25 }, (_, i) => [Math.sin((i / 12) * Math.PI) * 34, Math.cos((i / 12) * Math.PI) * 34] as const) },
      ...([[0, plaza.z0], [0, plaza.z1], [plaza.x0, 0], [plaza.x1, 0]] as const).map(([x, z]): Path => ({ half: 2.4, points: [[Math.sign(x) * 34, Math.sign(z) * 34], [x, z]] })),
      ...([[1, 1], [1, -1], [-1, 1], [-1, -1]] as const).map(([a, c]): Path => ({ half: 1.6, points: [[a * 24, c * 24], [a * 96, c * 96]] })),
    ];
    this.paths = walks.map((p) => ({ half: p.half, points: ashore(this.pond, p.points) }));

    // Helipad: a low concrete platform.
    this.trim(0, 0, KERB, KERB + PAD_HEIGHT, PAD_HALF, PAD_HALF, 0x5d6367);
    this.overpass(rng.chance(0.5) ? 52 : -52);

    const clear = (x: number, z: number, room: number): boolean => pathDistance(this.paths, x, z) > room && pondDistance(this.pond, x, z) > room + 1;
    const spots: [number, number][] = [];
    const plant = (r: Rect, n: number, radius: number): void => {
      for (let i = 0, tries = 0; i < n && tries < n * 12; tries++) {
        const x = rng.range(r.x0 + 4, r.x1 - 4);
        const z = rng.range(r.z0 + 4, r.z1 - 4);
        if (x * x + z * z < radius * radius || !clear(x, z, 2.2)) continue;
        // Room for the steps of the footbridge.
        if (Math.abs(Math.abs(x) - 52) < 7 && z > -172 && z < -78) continue;
        if (spots.some(([a, c]) => (a - x) ** 2 + (c - z) ** 2 < 24)) continue;
        spots.push([x, z]);
        this.tree(x, z, KERB, rng.range(0.9, 1.5));
        i++;
      }
    };
    plant(north, 330, 0);
    plant(plaza, 150, 48);
    // Two kiosks and some rocks at the shore.
    for (let i = 0, tries = 0; i < 2 && tries < 80; tries++) {
      const x = rng.range(north.x0 + 24, north.x1 - 24);
      const z = rng.range(north.z0 + 24, north.z1 - 24);
      if (!clear(x, z, 5) || spots.some(([a, c]) => (a - x) ** 2 + (c - z) ** 2 < 60)) continue;
      this.box(x, z, KERB, 3.2, 3, 2.4, TAG.wall, LOOK.shop, 0x7d5a48, 3);
      this.trim(x, z, 3.2, 3.5, 3.7, 3.1, 0x3f4a3c);
      i++;
    }
  }

  /** Arched footbridge between two banks. */
  private bridge(a: readonly [number, number], b: readonly [number, number]): void {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const l = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const n = Math.max(7, Math.round(l / 1.6));
    const rise = Math.min(2.6, l * 0.09);
    const nx = dz / l;
    const nz = -dx / l;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const y = KERB + 0.25 + rise * 4 * t * (1 - t);
      const x = a[0] + dx * t;
      const z = a[1] + dz * t;
      const half = l / n / 2;
      this.trim(x, z, y - 0.35, y, 1.7, half + 0.02, 0x7a5d40, LOOK.matte, yaw);
      for (const s of [-1, 1]) {
        this.trim(x + nx * s * 1.6, z + nz * s * 1.6, y + 0.85, y + 0.95, 0.06, half + 0.02, 0x3d4447, LOOK.metal, yaw);
        if (i % 2 === 0) this.trim(x + nx * s * 1.6, z + nz * s * 1.6, y, y + 0.85, 0.04, 0.04, 0x3d4447, LOOK.metal, yaw);
      }
    }
  }

  /** Footbridge over the avenue between the plaza and the park. */
  private overpass(x: number): void {
    const z = -120;
    const deck = 6.4;
    const span = MAIN_HALF + 3.4;
    const steel = 0x59656b;
    this.trim(x, z, deck - 0.5, deck, 1.8, span, steel, LOOK.metal);
    for (const s of [-1, 1]) {
      this.trim(x + s * 1.72, z, deck, deck + 1.1, 0.05, span, 0x8b979c, LOOK.metal);
      this.trim(x, z + s * (span - 0.6), KERB, deck - 0.5, 0.45, 0.45, 0x8b8f91);
      const steps = 16;
      for (let i = 0; i < steps; i++) {
        const top = deck - ((i + 1) * (deck - KERB)) / (steps + 1);
        this.trim(x, z + s * (span + 0.45 + i * 0.9), top - 0.3, top, 1.6, 0.46, steel, LOOK.metal);
      }
    }
  }

  // ── Streets ─────────────────────────────────────────────────────────────────────────────────

  private streets(): void {
    const { rng } = this;
    const lamp = (x: number, z: number): void => {
      this.box(x, z, KERB, LAMP_HEIGHT, 0.07, 0.07, TAG.post, LOOK.metal, 0x3b4246);
      this.box(x, z, LAMP_HEIGHT, LAMP_HEIGHT + 0.28, 0.42, 0.42, TAG.lantern, LOOK.glow, 0xffd9a0, 1);
    };
    const green = (x: number, z: number): boolean => isGreen(Math.floor((x + CITY_HALF) / 240), Math.floor((z + CITY_HALF) / 240));
    const nearSide = (v: number, sides: readonly number[]): boolean => sides.some((s) => Math.abs(v - s) < SIDE_HALF + 1.6);
    const nearMain = (v: number): boolean => MAINS.some((s) => Math.abs(v - s) < MAIN_HALF + 2.5);
    for (const road of MAINS) {
      for (const s of [-1, 1]) {
        const at = road + s * (MAIN_HALF + LAMP_BACK);
        for (let q = -585; q <= 585; q += MAIN_LAMP_PITCH) {
          if (nearMain(q)) continue;
          // Through the park nothing crosses the pavement, so the lamps do not have to give way to side streets there.
          if (green(at, q) || !nearSide(q, this.sideZ)) lamp(at, q);
          if (green(q, at) || !nearSide(q, this.sideX)) lamp(q, at);
        }
        for (let q = -570; q <= 570; q += MAIN_LAMP_PITCH) {
          if (nearMain(q)) continue;
          const tree = at + s * 0.7;
          if (rng.chance(0.6) && !green(tree, q) && !nearSide(q, this.sideZ)) this.tree(tree, q, KERB, 0.62);
          if (rng.chance(0.6) && !green(q, tree) && !nearSide(q, this.sideX)) this.tree(q, tree, KERB, 0.62);
        }
      }
      // Tunnel mouths at both ends.
      for (const s of [-1, 1]) {
        const mouth = (along: number, half: number, across: number, wide: number, y0: number, y1: number, color: number): void => {
          this.trim(along, across, y0, y1, half, wide, color);
          this.trim(across, along, y0, y1, wide, half, color);
        };
        const m = (PORTAL + QUAY) / 2;
        const d = (QUAY - PORTAL) / 2;
        mouth(s * m, d, road, MAIN_HALF + 1.2, 5.2, 6.6, 0x8b8f91);
        for (const e of [-1, 1]) mouth(s * m, d, road + e * (MAIN_HALF + 0.7), 0.5, 0, 5.2, 0x7e8284);
        mouth(s * (QUAY - 0.4), 0.4, road, MAIN_HALF + 0.2, 0, 5.2, 0x0c0e0f);
      }
    }
    for (const [sides, isX] of [[this.sideX, true], [this.sideZ, false]] as const) {
      sides.forEach((road, i) => {
        const col = i >> 1;
        const other = isX ? this.sideZ : this.sideX;
        for (let q = -580; q <= 580; q += 40) {
          if (nearMain(q) || nearSide(q, other)) continue;
          const row = Math.floor((q + CITY_HALF) / 240);
          if (isX ? isGreen(col, row) : isGreen(row, col)) continue;
          const at = road + (Math.round(q / 40) % 2 === 0 ? 1 : -1) * (SIDE_HALF + LAMP_BACK);
          if (isX) lamp(at, q);
          else lamp(q, at);
        }
        // Parked cars on one side.
        const s = rng.chance(0.5) ? 1 : -1;
        for (let q = -588; q <= 588; q += rng.range(6.2, 15)) {
          if (MAINS.some((r) => Math.abs(q - r) < MAIN_HALF + 9) || other.some((r) => Math.abs(q - r) < SIDE_HALF + 7)) continue;
          const row = Math.floor((q + CITY_HALF) / 240);
          if (isX ? isGreen(col, row) : isGreen(row, col)) continue;
          const color = rng.pick([0xe8e9ea, 0x1b1d20, 0x8c9196, 0x5b6167, 0x7a1f1c, 0x1d3557, 0xc7c2b6, 0x26403a]);
          const at = road + s * (SIDE_HALF - 1.15);
          // Always along the local z axis: the renderer draws them with the mesh of the moving cars.
          this.box(isX ? at : q, isX ? q : at, 0, 1.46, 0.92, 2.25, TAG.car, 0, color, 0, isX ? (s > 0 ? 0 : Math.PI) : s > 0 ? -Math.PI / 2 : Math.PI / 2);
        }
      });
    }
    // Sea wall.
    for (const s of [-1, 1]) {
      this.trim(0, s * (QUAY - 0.3), 0, 1.1, QUAY, 0.3, 0x8f9290);
      this.trim(s * (QUAY - 0.3), 0, 0, 1.1, 0.3, QUAY - 0.6, 0x8f9290);
    }
  }

  // ── Delivery zones ──────────────────────────────────────────────────────────────────────────

  /** Five roofs that a drone can reach and where GPS works: room, open sky, spread over the city. */
  private pickZones(): Zone[] {
    const walls = new Bvh(this.b.build());
    const hit = makeHit();
    const candidates = this.roofs.filter((r) => {
      if (r.taken || r.yaw !== 0 || Math.min(r.hx, r.hz) < 6.6 || r.y < 12 || r.y > 88) return false;
      const d = Math.hypot(r.x, r.z);
      if (d < 170 || d > 540) return false;
      let open = 0;
      for (const s of SKY) {
        hit.t = 500;
        if (!walls.raycast(r.x, r.y + 1.2, r.z, s.x, s.y, s.z, hit, true)) open++;
      }
      return open / SKY.length > 0.9;
    });
    const names: Record<District, readonly string[]> = {
      downtown: ['Exchange Tower', 'Meridian Plaza', 'Harbour Point', 'Atlas Centre', 'Summit House'],
      midrise: ['Clinic', 'Print Works', 'Market Hall', 'Courier Hub', 'Observatory'],
      residential: ['Garden Court', 'Linden Terrace', 'Mill Lofts', 'Harbour Row', 'Orchard House'],
    };
    const chosen: Roof[] = [];
    // The first one near home: a first delivery should not take five minutes. Then always the one farthest from the others.
    while (chosen.length < ZONES && candidates.length > 0) {
      const score = (r: Roof): number => {
        if (chosen.length === 0) return -Math.abs(Math.hypot(r.x, r.z) - 235);
        const apart = Math.min(...chosen.map((o) => Math.hypot(o.x - r.x, o.z - r.z)), Math.hypot(r.x, r.z));
        return apart * (chosen.some((o) => o.district === r.district) ? 1 : 1.35);
      };
      let best = 0;
      for (let i = 1; i < candidates.length; i++) if (score(candidates[i]!) > score(candidates[best]!)) best = i;
      const [r] = candidates.splice(best, 1);
      r!.taken = true;
      chosen.push(r!);
    }
    return chosen.map((r, i) => ({ name: `${'ABCDE'[i]} · ${names[r.district][i]}`, x: r.x, y: r.y, z: r.z, radius: Math.min(7, Math.min(r.hx, r.hz) - 1.2) }));
  }

  // ── Everything together ─────────────────────────────────────────────────────────────────────

  build(): City {
    const { rng } = this;
    for (let i = 0; i < COLUMNS; i++) {
      const mid = superEdge(i) + 120;
      for (const list of [this.sideX, this.sideZ]) list.push(mid - 40 + rng.range(-5, 5), mid + 40 + rng.range(-5, 5));
    }
    for (let row = 0; row < COLUMNS; row++) {
      for (let col = 0; col < COLUMNS; col++) {
        if (isGreen(col, row)) continue;
        const district = PLAN[row]![this.mirror ? COLUMNS - 1 - col : col]!;
        const r = superRect(col, row);
        const xs = [r.x0, this.sideX[col * 2]!, this.sideX[col * 2 + 1]!, r.x1];
        const zs = [r.z0, this.sideZ[row * 2]!, this.sideZ[row * 2 + 1]!, r.z1];
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 3; j++) {
            const cell: Rect = {
              x0: xs[i]! + (i > 0 ? SIDE_HALF : 0), x1: xs[i + 1]! - (i < 2 ? SIDE_HALF : 0),
              z0: zs[j]! + (j > 0 ? SIDE_HALF : 0), z1: zs[j + 1]! - (j < 2 ? SIDE_HALF : 0),
            };
            // The skyline peaks north of the park.
            const near = clamp(1.25 - Math.hypot(((cell.x0 + cell.x1) / 2) * (this.mirror ? -1 : 1) - 130, (cell.z0 + cell.z1) / 2 + 420) / 420, 0, 1);
            this.block(cell, district, near);
          }
        }
      }
    }
    this.park();
    this.streets();
    const zones = this.pickZones();
    for (const r of this.roofs) this.furnish(r);
    const home = { x: 0, y: KERB + PAD_HEIGHT, z: 0 };
    return {
      seed: this.seed, prims: this.b.build(), look: Float32Array.from(this.look), buildings: this.buildings,
      traffic: makeTraffic(new Rng(this.seed ^ 0x1f83d9ab)), sideX: this.sideX, sideZ: this.sideZ, home, zones,
      mission: {
        home: { name: 'Helipad', north: 0, east: 0, altM: 0, radiusM: PAD_HALF - 2 },
        zones: zones.map((z) => ({ name: z.name, north: home.z - z.z, east: z.x - home.x, altM: z.y - home.y, radiusM: z.radius })),
      },
      pond: this.pond, paths: this.paths, beacons: Float32Array.from(this.beacons),
    };
  }
}

/** The whole city from one number. Pure: the simulation thread and the renderer each call it and get the same city. */
export const generateCity = (seed: number): City => new CityBuilder(seed).build();
