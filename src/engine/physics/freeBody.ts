import type { Triple } from '../catalog/types.ts';
import { AIR_DENSITY, GRAVITY, Mat3, Quat, Vec3 } from '../math/index.ts';
import type { V3 } from '../math/index.ts';
import { ContactSolver } from './contact.ts';
import type { Probe } from './droneModel.ts';
import { solidInertia } from './massProperties.ts';
import type { CollisionWorld } from './world.ts';

const SLEEP_S = 0.4;

/** A box that came off the drone: the dropped parcel or a torn-out battery. Falls, tumbles, slides and goes to sleep. */
export class FreeBody {
  readonly pos = new Vec3();
  readonly quat = new Quat();
  readonly vel = new Vec3();
  /** Body axes. */
  readonly omega = new Vec3();
  active = false;
  asleep = false;
  /** Speed at the hardest touchdown so far, m/s. */
  impact = 0;
  readonly half = new Vec3();

  private readonly world: CollisionWorld;
  private readonly solver = new ContactSolver();
  private readonly inertiaInv = new Mat3();
  private probes: Probe[] = [];
  private mass = 1;
  private area = 0;
  private still = 0;
  private readonly t = new Vec3();

  constructor(world: CollisionWorld) {
    this.world = world;
  }

  launch(size: Triple, mass: number, pos: V3, quat: Quat, vel: V3, omega: V3): void {
    const [x, y, z] = size;
    this.half.set(x / 2, y / 2, z / 2);
    this.mass = mass;
    this.area = (x * y + y * z + z * x) / 3;
    const [a, b, c] = solidInertia({ shape: 'box', size, at: [0, 0, 0], massFrac: 1 }, mass);
    const I = this.inertiaInv.zero().m;
    I[0] = 1 / a;
    I[4] = 1 / b;
    I[8] = 1 / c;
    const r = 0.003;
    this.probes = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      this.probes.push({ kind: 'body', index: -1, pos: new Vec3(sx * (x / 2 - r), sy * (y / 2 - r), sz * (z / 2 - r)), radius: r, limit: Infinity });
    }
    this.pos.copy(pos);
    this.quat.copy(quat);
    this.vel.copy(vel);
    this.omega.copy(omega);
    this.active = true;
    this.asleep = false;
    this.impact = 0;
    this.still = 0;
  }

  step(dt: number, wind: V3): void {
    if (!this.active || this.asleep) return;
    const { pos, vel, omega, quat, t } = this;
    t.subVectors(vel, wind);
    const drag = (0.5 * AIR_DENSITY * 1.05 * this.area * t.length() * dt) / this.mass;
    vel.addScaled(t, -Math.min(drag, 1));
    vel.y -= GRAVITY * dt;
    omega.scale(1 - 0.3 * dt);
    const n = this.solver.detect(this, this.probes, this.half.length(), this.world);
    if (n > 0) {
      this.impact = Math.max(this.impact, vel.length());
      this.solver.solve(this, this.mass, this.inertiaInv);
    }
    const speed = vel.length();
    let travel = speed * dt;
    if (speed > 3) travel = Math.min(travel, Math.max(0, this.world.distance(pos.x, pos.y, pos.z, vel.x / speed, vel.y / speed, vel.z / speed, travel + 0.02) - 0.02));
    if (speed > 0) pos.addScaled(vel, travel / speed);
    if (n > 0) this.solver.project(this);
    quat.integrateBodyRate(omega, dt);
    this.still = n > 0 && speed < 0.05 && omega.length() < 0.3 ? this.still + dt : 0;
    if (this.still > SLEEP_S) {
      this.asleep = true;
      vel.set(0, 0, 0);
      omega.set(0, 0, 0);
    }
  }
}
