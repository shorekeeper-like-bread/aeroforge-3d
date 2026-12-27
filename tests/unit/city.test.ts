import { describe, expect, it } from 'vitest';
import type { City } from '../../src/engine/city/cityGenerator.ts';
import { CITY_TOP, LOOK_STRIDE, TAG, generateCity, pathDistance, pondDistance } from '../../src/engine/city/cityGenerator.ts';
import { cityWorld } from '../../src/engine/city/cityWorld.ts';
import { CITY_HALF, MAINS, MAIN_HALF, PORTAL, QUAY, SIDE_HALF } from '../../src/engine/city/layout.ts';
import { LOOP, SIGNAL_S, TrafficField, makePose, northSouthGreen, vehicleAt } from '../../src/engine/city/traffic.ts';
import { AABB, Rng } from '../../src/engine/math/index.ts';
import { makeHit } from '../../src/engine/physics/bvh.ts';
import { SKY } from '../../src/engine/physics/sensorSim.ts';
import { HIT_MOVER } from '../../src/engine/physics/world.ts';

const SEEDS = [1, 2, 3, 7, 42, 1234567];
const cities = new Map<number, City>();
const cityOf = (seed: number): City => {
  let c = cities.get(seed);
  if (!c) cities.set(seed, (c = generateCity(seed)));
  return c;
};

const boundsOf = (c: City, i: number): AABB => c.prims.bounds(i, new AABB());

describe('city generator', () => {
  it('builds the same city from the same seed, and another one from another', () => {
    const a = generateCity(7);
    const b = cityOf(7);
    expect(a.prims.data).toEqual(b.prims.data);
    expect(a.prims.tag).toEqual(b.prims.tag);
    expect(a.look).toEqual(b.look);
    expect(a.zones).toEqual(b.zones);
    expect(a.traffic).toEqual(b.traffic);
    expect(cityOf(1).prims.data).not.toEqual(b.prims.data);
  });

  it.each(SEEDS)('seed %i: solids are sound, on the island and below the ceiling', (seed) => {
    const c = cityOf(seed);
    const { data, count } = c.prims;
    expect(count).toBeGreaterThan(8000);
    expect(c.look.length).toBe(count * LOOK_STRIDE);
    expect(data.every(Number.isFinite)).toBe(true);
    const box = new AABB();
    for (let i = 0; i < count; i++) {
      const o = i * 8;
      if (!(data[o + 3]! > 0 && data[o + 4]! > 0 && data[o + 5]! > 0)) throw new Error(`solid ${i} (tag ${c.prims.tag[i]}) is inside out`);
      c.prims.bounds(i, box);
      if (box.max.y > CITY_TOP + 0.01 || box.min.y < -0.01) throw new Error(`solid ${i} spans ${box.min.y} to ${box.max.y}`);
      if (Math.max(-box.min.x, -box.min.z, box.max.x, box.max.z) > QUAY + 0.01) throw new Error(`solid ${i} hangs over the sea`);
    }
  });

  it.each(SEEDS)('seed %i: nothing solid stands on a carriageway below the height of a bus', (seed) => {
    const c = cityOf(seed);
    const box = new AABB();
    for (let i = 0; i < c.prims.count; i++) {
      if (c.prims.tag[i] === TAG.car || c.prims.tag[i] === TAG.slab) continue;
      c.prims.bounds(i, box);
      if (box.min.y > 3.6) continue;
      for (const road of MAINS) {
        // Trees may hang over the parked cars, not over the lanes.
        const lanes = c.prims.tag[i] === TAG.crown ? 7 : MAIN_HALF - 0.01;
        const inX = box.max.x > road - lanes && box.min.x < road + lanes;
        const inZ = box.max.z > road - lanes && box.min.z < road + lanes;
        const beyond = Math.max(-box.min.x, -box.min.z, box.max.x, box.max.z) > PORTAL;
        if ((inX || inZ) && !beyond) throw new Error(`solid ${i} (tag ${c.prims.tag[i]}) blocks avenue ${road}: ${box.min.x} ${box.min.y} ${box.min.z}`);
      }
      if (c.prims.tag[i] !== TAG.wall) continue;
      for (const s of c.sideX) if (box.max.x > s - SIDE_HALF && box.min.x < s + SIDE_HALF && !(box.min.x > -120 && box.max.x < 120)) throw new Error(`building ${i} on side street x=${s}`);
      for (const s of c.sideZ) if (box.max.z > s - SIDE_HALF && box.min.z < s + SIDE_HALF && !(box.min.x > -120 && box.max.x < 120 && box.min.z > -360)) throw new Error(`building ${i} on side street z=${s}`);
    }
  });

  it.each(SEEDS)('seed %i: five zones with room, open sky and nothing on the pad', (seed) => {
    const c = cityOf(seed);
    const world = cityWorld(c);
    expect(c.zones).toHaveLength(5);
    expect(new Set(c.zones.map((z) => z.name)).size).toBe(5);
    const hit = makeHit();
    c.zones.forEach((z, i) => {
      expect(z.radius).toBeGreaterThanOrEqual(5);
      // The pad is the roof itself, everywhere inside the ring.
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        for (const r of [0, z.radius * 0.5, z.radius]) {
          expect(world.heightAbove(z.x + Math.sin(a) * r, z.y + 60, z.z + Math.cos(a) * r)).toBeCloseTo(60, 6);
        }
      }
      const open = SKY.filter((s) => {
        hit.t = 500;
        return !world.bvh.raycast(z.x, z.y + 1, z.z, s.x, s.y, s.z, hit, true);
      }).length;
      expect(open / SKY.length).toBeGreaterThan(0.85);
      for (const o of c.zones.slice(i + 1)) expect(Math.hypot(o.x - z.x, o.z - z.z)).toBeGreaterThan(100);
      const m = c.mission.zones[i]!;
      expect([c.home.x + m.east, c.home.z - m.north, c.home.y + m.altM]).toEqual([expect.closeTo(z.x, 9), expect.closeTo(z.z, 9), expect.closeTo(z.y, 9)]);
    });
    // One of them close enough for a first delivery.
    expect(Math.min(...c.zones.map((z) => Math.hypot(z.x, z.z)))).toBeLessThan(330);
  });

  it.each(SEEDS)('seed %i: the helipad is level, and the air above it is free', (seed) => {
    const c = cityOf(seed);
    const world = cityWorld(c);
    for (let x = -10; x <= 10; x += 2.5) for (let z = -10; z <= 10; z += 2.5) expect(world.heightAbove(c.home.x + x, 140, c.home.z + z)).toBeCloseTo(140 - c.home.y, 6);
    expect(world.blocked(0, c.home.y + 0.1, 0, 0, 140, 0)).toBe(false);
    // `overlap` names candidates: whole leaves of the tree.
    const near = new Int32Array(64);
    const n = world.bvh.overlap(-24, 1, -24, 24, 120, 24, near);
    for (const i of near.subarray(0, n)) {
      const b = boundsOf(c, i);
      expect(b.min.x < 24 && b.max.x > -24 && b.min.z < 24 && b.max.z > -24 && b.max.y > 1).toBe(false);
    }
  });

  it.each(SEEDS)('seed %i: buildings do not stand in each other', (seed) => {
    const c = cityOf(seed);
    const ground: AABB[] = [];
    for (let i = 0; i < c.prims.count; i++) {
      if (c.prims.tag[i] !== TAG.wall) continue;
      const b = boundsOf(c, i);
      if (b.min.y < 0.2) ground.push(b);
    }
    expect(ground.length).toBeGreaterThan(600);
    ground.forEach((a, i) => {
      for (const b of ground.slice(i + 1)) {
        if (a.min.x < b.max.x - 0.01 && b.min.x < a.max.x - 0.01 && a.min.z < b.max.z - 0.01 && b.min.z < a.max.z - 0.01) throw new Error(`two buildings overlap at ${a.min.x.toFixed(1)}, ${a.min.z.toFixed(1)}`);
      }
    });
  });

  it.each(SEEDS)('seed %i: trees keep off the paths and the water, and both bridges span the pond', (seed) => {
    const c = cityOf(seed);
    let trees = 0;
    for (let i = 0; i < c.prims.count; i++) {
      if (c.prims.tag[i] !== TAG.trunk) continue;
      const x = c.prims.data[i * 8]!;
      const z = c.prims.data[i * 8 + 2]!;
      if (Math.abs(x) > 108 || z < -350 || z > 108) continue;
      trees++;
      expect(pathDistance(c.paths, x, z)).toBeGreaterThan(2);
      expect(pondDistance(c.pond, x, z)).toBeGreaterThan(2);
    }
    expect(trees).toBeGreaterThan(250);
    const world = cityWorld(c);
    let crossings = 0;
    for (const p of c.paths) {
      for (let i = 1; i < p.points.length; i++) {
        const [a, b] = [p.points[i - 1]!, p.points[i]!];
        for (let k = 0; k <= 40; k++) {
          const x = a[0] + ((b[0] - a[0]) * k) / 40;
          const z = a[1] + ((b[1] - a[1]) * k) / 40;
          if (pondDistance(c.pond, x, z) < -1) crossings++;
        }
      }
    }
    // Paths end at the banks: only the bridges cross the water.
    expect(crossings).toBe(0);
    let decks = 0;
    for (let x = -110; x <= 110; x += 1) for (let z = -350; z <= -135; z += 1) if (pondDistance(c.pond, x, z) < 0 && world.heightAbove(x, 1.4 + 3, z) < 4.2) decks++;
    expect(decks).toBeGreaterThan(60);
  });

  it('answers rays like a search through every solid', () => {
    const c = cityOf(42);
    const world = cityWorld(c);
    const rng = new Rng(5);
    const hit = makeHit();
    const { data, count, shape } = c.prims;
    const brute = (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): number => {
      let best = dy < 0 ? Math.min(max, -oy / dy) : max;
      for (let i = 0; i < count; i++) {
        const o = i * 8;
        const px = ox - data[o]!;
        const py = oy - data[o + 1]!;
        const pz = oz - data[o + 2]!;
        if (shape[i] === 1) {
          const r = data[o + 3]!;
          const b = px * dx + py * dy + pz * dz;
          const q = b * b - (px * px + py * py + pz * pz - r * r);
          if (q >= 0 && -b - Math.sqrt(q) >= 0) best = Math.min(best, -b - Math.sqrt(q));
          continue;
        }
        const [cs, sn] = [data[o + 6]!, data[o + 7]!];
        const p = [px * cs - pz * sn, py, px * sn + pz * cs];
        const d = [dx * cs - dz * sn, dy, dx * sn + dz * cs];
        let t0 = 0;
        let t1 = best;
        for (let k = 0; k < 3; k++) {
          const h = data[o + 3 + k]!;
          const a = (-h - p[k]!) / d[k]!;
          const b = (h - p[k]!) / d[k]!;
          t0 = Math.max(t0, Math.min(a, b));
          t1 = Math.min(t1, Math.max(a, b));
        }
        if (t0 < t1) best = t0;
      }
      return best;
    };
    let hits = 0;
    for (let n = 0; n < 400; n++) {
      const o = [rng.range(-CITY_HALF, CITY_HALF), rng.range(0.3, 120), rng.range(-CITY_HALF, CITY_HALF)] as const;
      const y = rng.range(-0.6, 0.6);
      const a = rng.range(0, 7);
      const s = Math.sqrt(1 - y * y);
      const d = [Math.cos(a) * s, y, Math.sin(a) * s] as const;
      const t = world.raycast(...o, ...d, 300, hit) ? hit.t : 300;
      // Rays that start inside a solid mean nothing.
      if (t === 0) continue;
      expect(t).toBeCloseTo(brute(...o, ...d, 300), 6);
      if (t < 300) hits++;
    }
    expect(hits).toBeGreaterThan(120);
  });
});

describe('traffic', () => {
  it.each([1, 42])('seed %i: no two vehicles ever meet, and nobody runs a red light', (seed) => {
    const { traffic } = cityOf(seed);
    expect(traffic.count).toBeGreaterThan(350);
    const poses = Array.from({ length: traffic.count }, makePose);
    const own = traffic.lanes.flatMap((l) => Array.from({ length: l.count }, () => l));
    for (let t = 0; t < SIGNAL_S * 3; t += 0.31) {
      const seen = poses.filter((p, i) => vehicleAt(traffic, i, t, p).visible);
      seen.sort((a, b) => a.x - a.hx - (b.x - b.hx));
      for (let i = 0; i < seen.length; i++) {
        const a = seen[i]!;
        for (let k = i + 1; k < seen.length && seen[k]!.x - seen[k]!.hx < a.x + a.hx; k++) {
          const b = seen[k]!;
          if (Math.abs(a.x - b.x) < a.hx + b.hx && Math.abs(a.z - b.z) < a.hz + b.hz) throw new Error(`crash at ${a.x.toFixed(1)}, ${a.z.toFixed(1)} after ${t.toFixed(2)} s`);
        }
      }
      poses.forEach((p, i) => {
        if (!p.visible) return;
        const lane = own[i]!;
        const s = lane.axis === 'x' ? p.x : p.z;
        const cross = MAINS.findIndex((m) => Math.abs(s - m) < MAIN_HALF);
        if (cross < 0) return;
        const road = MAINS.reduce((best, m, k) => (Math.abs(lane.across - m) < Math.abs(lane.across - MAINS[best]!) ? k : best), 0);
        const green = lane.axis === 'z' ? northSouthGreen(road, cross, t) : !northSouthGreen(cross, road, t);
        if (!green) throw new Error(`vehicle ${i} on red at ${t}`);
      });
    }
  });

  it('is a loop: the cars are back after one lap', () => {
    const { traffic } = cityOf(1);
    const lap = LOOP / (480 / SIGNAL_S);
    for (const i of [0, 50, traffic.count - 1]) {
      const a = { ...vehicleAt(traffic, i, 12.5, makePose()) };
      const b = vehicleAt(traffic, i, 12.5 + lap, makePose());
      expect(b.x).toBeCloseTo(a.x, 6);
      expect(b.z).toBeCloseTo(a.z, 6);
    }
  });

  it('shows the drone the cars around it, and none when it is high up', () => {
    const city = cityOf(42);
    const world = cityWorld(city);
    const field = world.movers as TrafficField;
    const pose = makePose();
    const hit = makeHit();
    let met = 0;
    for (let t = 0; t < 60; t += 0.7) {
      const i = Math.floor(t * 7) % city.traffic.count;
      vehicleAt(city.traffic, i, t, pose);
      if (!pose.visible) continue;
      field.update(t, pose.x, 4, pose.z);
      expect(field.count).toBeGreaterThan(0);
      expect(world.raycast(pose.x, 4, pose.z, 0, -1, 0, 50, hit)).toBe(true);
      if (hit.prim === HIT_MOVER) {
        met++;
        expect(hit.t).toBeCloseTo(4 - pose.height, 9);
        expect(hit.ny).toBe(1);
      }
    }
    expect(met).toBeGreaterThan(30);
    field.update(60, 0, 40, 0);
    expect(field.count).toBe(0);
  });
});
