import { Rng, Vec3, clamp, len2 } from '../math/index.ts';
import type { RayHit } from './bvh.ts';
import { makeHit } from './bvh.ts';
import type { CollisionWorld } from './world.ts';

export interface WindSample {
  /** Air velocity at the drone, world axes, m/s. */
  readonly velocity: Vec3;
  /** Rotation of eddies about the size of the drone, body axes, rad/s. */
  readonly swirl: Vec3;
}

export const STILL_AIR: WindSample = { velocity: new Vec3(), swirl: new Vec3() };

export interface WindSettings {
  /** Mean speed 10 m above ground, m/s. */
  speed: number;
  /** Direction the wind comes from, degrees clockwise from north. */
  fromDeg: number;
  /** 0 smooth to 1 rough. */
  turbulence: number;
}

const SHEAR = 0.22;
const CANYON_WIDTH = 60;
const WAKE_RANGE = 140;
/** Building queries run at 50 Hz; the result is low-passed so the 500 Hz loop sees a smooth field. */
const QUERY_STEPS = 10;
const SMOOTH_S = 0.12;

/** Wind around buildings: height shear, channelling between walls, sheltered wakes, updraughts and gusts. */
export class UrbanWind implements WindSample {
  readonly velocity = new Vec3();
  readonly swirl = new Vec3();
  settings: WindSettings;
  /** Diagnostics for the HUD and for tests. */
  channel = 1;
  shelter = 0;

  private readonly world: CollisionWorld;
  private readonly rng: Rng;
  private readonly hit: RayHit = makeHit();
  private readonly mean = new Vec3();
  private readonly target = new Vec3();
  private readonly eddy = new Vec3();
  private readonly curl = new Vec3();
  private sigma = 0;
  private eddyTime = 1;
  private count = 0;
  private gustPeak = 0;
  private gustTime = Infinity;
  private gustHold = 0;
  private readonly gustDir = new Vec3();

  constructor(world: CollisionWorld, seed: number, settings: WindSettings) {
    this.world = world;
    this.rng = new Rng(seed);
    this.settings = settings;
  }

  reset(): void {
    this.velocity.set(0, 0, 0);
    this.swirl.set(0, 0, 0);
    this.mean.set(0, 0, 0);
    this.target.set(0, 0, 0);
    this.eddy.set(0, 0, 0);
    this.curl.set(0, 0, 0);
    this.gustTime = Infinity;
    this.count = 0;
  }

  /** Injects a sudden gust. Without a heading it blows across the current wind. */
  gust(peak: number, holdS = 0.9, toDeg = this.settings.fromDeg + 90): void {
    const a = (toDeg * Math.PI) / 180;
    this.gustDir.set(Math.sin(a), 0, -Math.cos(a));
    this.gustPeak = peak;
    this.gustHold = holdS;
    this.gustTime = 0;
  }

  /** Mean field at a point, without turbulence: shear, canyon, wake and stagnation. */
  private survey(x: number, y: number, z: number): void {
    const { speed, fromDeg, turbulence } = this.settings;
    const a = (fromDeg * Math.PI) / 180;
    const dx = -Math.sin(a);
    const dz = Math.cos(a);
    const U = speed * (Math.max(y, 2) / 10) ** SHEAR;
    const { hit, world, target } = this;
    target.set(dx * U, 0, dz * U);
    this.channel = 1;
    this.shelter = 0;
    if (U > 0.05) {
      // Walls on both sides squeeze the flow and turn it along the street.
      let gap = 0;
      let nx = 0;
      let nz = 0;
      let square = 1;
      for (let side = -1; side <= 1; side += 2) {
        if (world.raycast(x, y, z, -dz * side, 0, dx * side, CANYON_WIDTH, hit) && hit.prim >= 0 && Math.abs(hit.ny) < 0.5) {
          gap += hit.t;
          // Fold both normals onto one side so that they add up.
          const s = hit.nx * -dz + hit.nz * dx > 0 ? 1 : -1;
          nx += hit.nx * s;
          nz += hit.nz * s;
          square *= Math.abs(hit.nx * -dz + hit.nz * dx);
        } else gap = Infinity;
      }
      if (gap < CANYON_WIDTH) {
        const l = len2(nx, nz) || 1;
        const across = (target.x * nx + target.z * nz) / l;
        target.x -= (nx / l) * across;
        target.z -= (nz / l) * across;
        this.channel = 1 + 0.55 * (1 - gap / CANYON_WIDTH) * square;
        target.scale(this.channel);
      }
      // From here on the wind runs where the street sends it.
      const along = len2(target.x, target.z);
      const ux = along > 0.05 * U ? target.x / along : dx;
      const uz = along > 0.05 * U ? target.z / along : dz;
      // Lee side: a building upwind blocks the mean flow and sheds eddies.
      if (world.raycast(x, y, z, -ux, 0, -uz, WAKE_RANGE, hit) && hit.prim >= 0) {
        const d = world.bvh.prims.data;
        const above = clamp(d[hit.prim * 8 + 1]! + d[hit.prim * 8 + 4]! - y, 2, 45);
        const s = Math.exp(-hit.t / (2.5 * above));
        this.shelter = s;
        target.scale(1 - 0.85 * s);
        const back = 0.32 * U * Math.exp(-hit.t / (0.7 * above));
        target.x -= ux * back;
        target.z -= uz * back;
      }
      // Windward face: the stream climbs over the upper part of the wall and dives down the lower part.
      if (world.raycast(x, y, z, ux, 0, uz, 25, hit) && hit.prim >= 0) {
        const d = world.bvh.prims.data;
        const top = d[hit.prim * 8 + 1]! + d[hit.prim * 8 + 4]!;
        const s = Math.exp(-hit.t / 7);
        target.x *= 1 - 0.6 * s;
        target.z *= 1 - 0.6 * s;
        target.y += U * 0.55 * s * clamp((y / Math.max(top, 1) - 0.6) * 4, -0.6, 1);
      }
    }
    this.sigma = U * (0.04 + 0.16 * turbulence + 0.25 * this.shelter * (0.4 + turbulence));
    this.eddyTime = clamp((0.6 * Math.max(y, 4)) / Math.max(U, 1), 0.25, 6);
  }

  update(dt: number, pos: Vec3): void {
    if (this.count++ % QUERY_STEPS === 0) {
      this.survey(pos.x, pos.y, pos.z);
      // Ornstein–Uhlenbeck eddies, exact discretisation at the query rate.
      const h = dt * QUERY_STEPS;
      const k = Math.exp(-h / this.eddyTime);
      const s = this.sigma * Math.sqrt(1 - k * k);
      const { rng, eddy, curl } = this;
      eddy.set(eddy.x * k + rng.gauss() * s, eddy.y * k + rng.gauss() * s * 0.6, eddy.z * k + rng.gauss() * s);
      const kc = Math.exp(-h / (0.35 * this.eddyTime));
      const sc = this.sigma * 0.5 * Math.sqrt(1 - kc * kc);
      curl.set(curl.x * kc + rng.gauss() * sc, curl.y * kc + rng.gauss() * sc * 0.5, curl.z * kc + rng.gauss() * sc);
    }
    const f = 1 - Math.exp(-dt / SMOOTH_S);
    const { mean, target, eddy, velocity } = this;
    mean.set(mean.x + (target.x + eddy.x - mean.x) * f, mean.y + (target.y + eddy.y - mean.y) * f, mean.z + (target.z + eddy.z - mean.z) * f);
    this.swirl.lerp(this.curl, f);
    velocity.copy(mean);
    if (this.gustTime < Infinity) {
      const t = this.gustTime;
      this.gustTime = t + dt;
      const RISE = 0.25;
      const FALL = 0.7;
      let k = 0;
      if (t < RISE) k = 0.5 - 0.5 * Math.cos((Math.PI * t) / RISE);
      else if (t < RISE + this.gustHold) k = 1;
      else if (t < RISE + this.gustHold + FALL) k = 0.5 + 0.5 * Math.cos((Math.PI * (t - RISE - this.gustHold)) / FALL);
      else this.gustTime = Infinity;
      velocity.addScaled(this.gustDir, this.gustPeak * k);
    }
  }
}
