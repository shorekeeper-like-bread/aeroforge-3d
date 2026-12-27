import type { DroneBuild } from '../../src/engine/workbench/build.ts';
import { getPreset } from '../../src/engine/workbench/presets.ts';
import { DronePhysics } from '../../src/engine/physics/dronePhysics.ts';
import { CollisionWorld } from '../../src/engine/physics/world.ts';
import type { WindSample } from '../../src/engine/physics/urbanWind.ts';
import { STILL_AIR } from '../../src/engine/physics/urbanWind.ts';
import { Mat3, Quat, Vec3 } from '../../src/engine/math/index.ts';

export const DT = 0.002;

export const freestyle = (): DroneBuild => getPreset('freestyle-5').build;

export const spawn = (build: DroneBuild = freestyle(), world = new CollisionWorld(), y = 0): DronePhysics => {
  const d = new DronePhysics(build, world);
  d.respawn(0, y, 0, 0);
  return d;
};

/** Pins with the same duty everywhere. */
export const all = (u: number): Float64Array => new Float64Array(8).fill(u);

/** Runs with the airframe bolted to a stand at 50 m: only the propulsion and electrical states evolve. */
export const onStand = (d: DronePhysics, pins: Float64Array, steps: number, wind: WindSample = STILL_AIR, each?: (i: number) => void): void => {
  for (let i = 0; i < steps; i++) {
    d.pos.set(0, 50, 0);
    d.vel.set(0, 0, 0);
    d.omega.set(0, 0, 0);
    d.quat.identity();
    d.step(DT, pins, wind);
    each?.(i);
  }
  d.pos.set(0, 50, 0);
  d.vel.set(0, 0, 0);
  d.omega.set(0, 0, 0);
  d.quat.identity();
};

export const sum = (a: ArrayLike<number>): number => Array.from(a).reduce((x, y) => x + y, 0);

/** Kinetic plus potential energy of the airframe. */
export const energy = (d: DronePhysics): number => {
  const L = new Mat3().copy(d.model.inertia).transform(d.omega, new Vec3());
  return 0.5 * d.model.mass * d.vel.lengthSq() + 0.5 * d.omega.dot(L) + d.model.mass * 9.80665 * d.pos.y;
};

/** World angular momentum about the centre of mass, rotors at rest. */
export const spinMomentum = (d: DronePhysics): Vec3 => {
  const L = d.model.inertia.transform(d.omega, new Vec3());
  return new Quat().copy(d.quat).rotate(L, L);
};
