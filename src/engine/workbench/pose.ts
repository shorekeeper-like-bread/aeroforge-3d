import type { ComponentSpec, FrameSpec, Solid, SonarSpec, Triple } from '../catalog/types.ts';
import { getComponent, getFrame, getSpec } from '../catalog/registry.ts';
import { DEG, Quat, Vec3 } from '../math/index.ts';
import type { DroneBuild, PadRef, PartInstance } from './build.ts';
import { findPart, getSocket } from './build.ts';

export interface Pose {
  pos: Vec3;
  quat: Quat;
}

const X = new Vec3(1, 0, 0);
const Y = new Vec3(0, 1, 0);
const Z = new Vec3(0, 0, 1);

/** Body-frame pose of a mounted part. Everything that needs a position (mass, meshes, pads, sensors) goes through here. */
export const partPose = (build: DroneBuild, part: PartInstance): Pose => {
  const frame = getFrame(build.frameId);
  const spec = getComponent(part.componentId);
  const socket = getSocket(frame, part.socketId);
  const pos = new Vec3(...socket.position);
  const quat = new Quat();
  if (socket.inverted) quat.setAxisAngle(Z, Math.PI);
  if (socket.yaw) quat.setAxisAngle(Y, socket.yaw);
  if (socket.slide) pos.z += part.config.slideM ?? 0;

  if (spec.kind === 'prop') {
    const motor = findPart(build, `motor:${socket.motorIndex}`);
    pos.y += (motor ? getSpec(motor.componentId, 'motor').size[1] : 0.014) + 0.0005;
  } else if (spec.kind === 'fc') {
    quat.setAxisAngle(Y, -(part.config.yawDeg ?? 0) * DEG);
  } else if (spec.kind === 'camera' && !spec.gimbal) {
    // Tilt about the centre of the camera body, not about its mounting face.
    const h = spec.size[1] / 2;
    quat.setAxisAngle(X, (part.config.tiltDeg ?? 0) * DEG);
    const lifted = quat.rotate(new Vec3(0, h, 0), new Vec3());
    pos.y += h - lifted.y;
    pos.z -= lifted.z;
  }
  return { pos, quat };
};

/** The four sonar heads stand at the edges of whatever frame they are fitted to. */
export const sonarHeads = (frame: FrameSpec): Triple[] => {
  const x = frame.bottomPlate.w / 2 + 0.008;
  const z = frame.bottomPlate.d / 2 + 0.006;
  return [[0, 0, -z], [x, 0, 0], [0, 0, z], [-x, 0, 0]];
};

const sonarSolids = (spec: SonarSpec, frame: FrameSpec): Solid[] =>
  sonarHeads(frame).map(([x, y, z]) => ({ shape: 'box', size: [0.021, spec.size[1], 0.012], at: [x, y + spec.size[1] / 2, z], massFrac: 0.25 }));

export const solidsOf = (spec: ComponentSpec, frame: FrameSpec): readonly Solid[] =>
  spec.kind === 'sonar' ? sonarSolids(spec, frame) : spec.solids;

/** Body-frame position of a solder pad, or null when the part or pad is missing. */
export const padPosition = (build: DroneBuild, ref: PadRef): Vec3 | null => {
  const part = findPart(build, ref.part);
  const pad = part && getComponent(part.componentId).pads.find((p) => p.id === ref.pad);
  if (!part || !pad) return null;
  const { pos, quat } = partPose(build, part);
  return quat.rotate({ x: pad.pos[0], y: pad.pos[1], z: pad.pos[2] }, new Vec3()).add(pos);
};

/** Radius of the propeller disc or of the duct around motor `n`. */
export const discRadius = (build: DroneBuild, n: number): number => {
  const prop = findPart(build, `prop:${n}`);
  return Math.max(getFrame(build.frameId).duct?.radius ?? 0.02, prop ? getComponent(prop.componentId).size[0] / 2 : 0);
};

/** Footprint of the whole drone seen from the origin. */
export const reach = (build: DroneBuild): number =>
  getFrame(build.frameId).arms.reduce((r, a, i) => Math.max(r, Math.hypot(a.tip[0], a.tip[1]) + discRadius(build, i + 1)), 0.05);

/** How far the top plate lifts in the exploded view. */
export const LID_EXPLODE: Triple = [0, 0.105, 0];

/** Body height of the landing pads under the arm tips: just below whatever hangs lowest from the belly. */
export const footY = (build: DroneBuild): number => {
  const frame = getFrame(build.frameId);
  let low = frame.bottomPlate.y - frame.bottomPlate.t / 2;
  for (const p of build.parts) {
    if (!getSocket(frame, p.socketId).inverted) continue;
    low = Math.min(low, partPose(build, p).pos.y - getComponent(p.componentId).size[1]);
  }
  return low - 0.006;
};
