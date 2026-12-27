import type { MissionInfo } from '../../src/engine/firmware/hardwareInfo.ts';
import { Rng } from '../../src/engine/math/index.ts';
import { PrimitiveBuilder } from '../../src/engine/physics/bvh.ts';
import { CollisionWorld } from '../../src/engine/physics/world.ts';

/** A grid of towers with streets between them, a free plaza around the origin and one roof to deliver to. */
export const boxCity = (seed: number, zoneAt: readonly [col: number, row: number] = [3, 3], roofM = 42): { world: CollisionWorld; mission: MissionInfo } => {
  const rng = new Rng(seed);
  const b = new PrimitiveBuilder();
  const pitch = 62;
  let zone = { name: 'Test roof', north: 0, east: 0, altM: roofM, radiusM: 5 };
  for (let col = -5; col <= 5; col++) {
    for (let row = -5; row <= 5; row++) {
      if (Math.abs(col) <= 1 && Math.abs(row) <= 1) continue;
      const target = col === zoneAt[0] && row === zoneAt[1];
      const h = target ? roofM : rng.range(18, 130);
      const x = col * pitch + (target ? 0 : rng.range(-4, 4));
      const z = -row * pitch + (target ? 0 : rng.range(-4, 4));
      const hx = target ? 18 : rng.range(14, 21);
      const hz = target ? 18 : rng.range(14, 21);
      b.box(x, h / 2, z, hx, h / 2, hz);
      if (target) zone = { ...zone, north: -z, east: x };
    }
  }
  return { world: new CollisionWorld(b.build()), mission: { home: { name: 'Home', north: 0, east: 0, altM: 0, radiusM: 2 }, zones: [zone] } };
};
