import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { clamp, len3 } from '../math/index.ts';
import type { CollisionWorld } from '../physics/world.ts';
import { TEL } from '../sim/telemetry.ts';
import type { Disposer } from './disposer.ts';
import type { DroneRig } from './droneRig.ts';

const NEAR = 0.06;
const FAR = 14000;
/** Free space a camera keeps to walls. */
const SKIN = 0.35;

const v = new Vector3();
const w = new Vector3();
const q = new Quaternion();

const lens = (): PerspectiveCamera => new PerspectiveCamera(55, 1, NEAR, FAR);

/** Free camera around the drone. It travels along with the drone and never turns by itself. */
export class OrbitView {
  readonly camera = lens();
  private readonly controls: OrbitControls;
  private readonly last = new Vector3(NaN, 0, 0);
  private turned = false;

  constructor(own: Disposer, canvas: HTMLCanvasElement, calm: boolean) {
    this.controls = own.own(new OrbitControls(this.camera, canvas));
    this.controls.enableDamping = !calm;
    this.controls.dampingFactor = 0.12;
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 1200;
    this.controls.zoomSpeed = 1.2;
    // The wheel moves the camera inside its event, not in `update`.
    this.controls.addEventListener('change', () => (this.turned = true));
  }

  set enabled(on: boolean) {
    this.controls.enabled = on;
  }

  /** Back to the first view: from behind and to the right. */
  reset(reach: number, x: number, y: number, z: number): void {
    const d = 0.7 + reach * 4.2;
    this.controls.target.set(x, y, z);
    this.camera.position.set(x + d * 0.55, y + d * 0.42, z + d);
    this.last.set(x, y, z);
    this.controls.update();
  }

  /** Takes over a view that another camera has left at `camera.position`. */
  adopt(x: number, y: number, z: number): void {
    this.controls.target.set(x, y, z);
    this.last.set(x, y, z);
    this.controls.update();
  }

  /** Returns true when the view has moved. */
  update(x: number, y: number, z: number): boolean {
    const { controls, camera, last } = this;
    if (!Number.isNaN(last.x)) {
      v.set(x, y, z).sub(last);
      controls.target.add(v);
      camera.position.add(v);
    }
    last.set(x, y, z);
    const moved = controls.update();
    // Not through the street.
    if (camera.position.y < 0.2) {
      camera.position.y = 0.2;
      camera.lookAt(controls.target);
    }
    const turned = this.turned;
    this.turned = false;
    return moved || turned;
  }
}

/** Follows behind the drone, stays out of walls and backs off with speed. */
export class ChaseView {
  readonly camera = lens();
  private yaw = 0;
  private dist = 0;
  private speed = 0;
  private fresh = true;
  private readonly last = new Vector3();

  /** The next picture starts right behind the drone. */
  reset(): void {
    this.fresh = true;
  }

  update(rec: Float32Array, dt: number, reach: number, world: CollisionWorld): void {
    const [x, y, z] = [rec[TEL.pos]!, rec[TEL.pos + 1]!, rec[TEL.pos + 2]!];
    const [vx, vy, vz] = [rec[TEL.vel]!, rec[TEL.vel + 1]!, rec[TEL.vel + 2]!];
    // A repair puts the drone back on the pad, and a scrubbed record jumps: no flight through the whole city.
    if (this.last.distanceTo(v.set(x, y, z)) > 8) this.fresh = true;
    this.last.copy(v);
    // The heading comes from the nose, not from the Euler angle, which jumps when the drone is on its back.
    v.set(0, 0, -1).applyQuaternion(q.fromArray(rec, TEL.quat));
    const flat = Math.sqrt(v.x * v.x + v.z * v.z);
    const goal = flat > 0.25 ? Math.atan2(v.x, -v.z) : this.yaw;
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * 5);
    let turn = goal - this.yaw;
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    this.yaw += turn * k;
    this.speed += (Math.min(len3(vx, vy, vz), 30) - this.speed) * (this.fresh ? 1 : 1 - Math.exp(-dt * 2.5));

    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const want = (0.75 + reach * 3.4) * (1 + this.speed * 0.03);
    // Behind and a little above; steeper when the drone falls or lands.
    w.set(-s, 0.36, c).normalize();
    const free = world.distance(x, y + 0.05, z, w.x, w.y, w.z, want + SKIN) - SKIN;
    const reachable = clamp(free, 0.3, want);
    // In at once, out slowly: nothing may stand between the camera and the drone.
    this.dist = this.fresh || reachable < this.dist ? reachable : this.dist + (reachable - this.dist) * (1 - Math.exp(-dt * 2));
    this.camera.position.set(x, y + 0.05, z).addScaledVector(w, this.dist);
    this.camera.position.y = Math.max(this.camera.position.y, 0.15);
    // Looks ahead of the drone, so that one sees where it goes.
    this.camera.lookAt(x + s * this.dist * 0.6, y + this.dist * 0.12, z - c * this.dist * 0.6);
    this.fresh = false;
  }
}

/** The picture of the camera on the drone. */
export class FpvView {
  readonly camera = lens();
  /** Diagonal field of view in degrees. */
  fov = 100;

  constructor() {
    this.camera.near = 0.02;
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.fov = (Math.atan(Math.tan((this.fov * Math.PI) / 360) / Math.sqrt(1 + aspect * aspect)) * 360) / Math.PI;
    this.camera.updateProjectionMatrix();
  }

  /** False on a drone without a camera. */
  update(drone: DroneRig): boolean {
    return drone.eye(this.camera.position, this.camera.quaternion);
  }
}
