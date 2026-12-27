import type { PerspectiveCamera } from 'three';
import { Vector3 } from 'three';

const right = new Vector3();
const up = new Vector3();
const back = new Vector3();

/** Parts of the picture that stay empty at each edge, 0 to 1. */
export interface Margins {
  readonly side: number;
  readonly top: number;
  readonly bottom: number;
}

/**
 * Moves the camera as close as possible so that all points stay in the picture, without turning it away from `from`
 * (unit vector from the subject to the camera). `target` receives the point in the middle of the picture, at the depth
 * of `pivot`.
 *
 * In camera axes a point (x, y, z), z towards the camera, is inside when |x − cx| ≤ t·(D − z). For a pair of points this
 * gives D ≥ ((x₁ − x₂)/t + z₁ + z₂)/2; the largest of these is the distance, and what is left over gives the centre.
 */
export const fitCamera = (camera: PerspectiveCamera, points: readonly Vector3[], from: Vector3, pivot: Vector3, margins: Margins, target: Vector3): void => {
  back.copy(from).normalize();
  right.set(0, 1, 0).cross(back).normalize();
  up.copy(back).cross(right);
  const tanV = Math.tan((camera.fov * Math.PI) / 360);
  const tanH = tanV * camera.aspect;
  // Tangents of the four usable edges.
  const l = tanH * (1 - 2 * margins.side);
  const t = tanV * (1 - 2 * margins.top);
  const b = tanV * (1 - 2 * margins.bottom);
  let distance = 0;
  const p = points.map((v) => ({ x: v.dot(right), y: v.dot(up), z: v.dot(back) }));
  for (const i of p) for (const j of p) {
    distance = Math.max(distance, ((i.x - j.x) / l + i.z + j.z) / 2, (i.y - j.y + t * i.z + b * j.z) / (t + b));
  }
  let [x0, x1, y0, y1] = [-Infinity, Infinity, -Infinity, Infinity];
  for (const i of p) {
    x0 = Math.max(x0, i.x - l * (distance - i.z));
    x1 = Math.min(x1, i.x + l * (distance - i.z));
    y0 = Math.max(y0, i.y - t * (distance - i.z));
    y1 = Math.min(y1, i.y + b * (distance - i.z));
  }
  const depth = pivot.dot(back);
  target.set(0, 0, 0).addScaledVector(right, (x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2).addScaledVector(back, depth);
  camera.position.copy(target).addScaledVector(back, distance - depth);
};
