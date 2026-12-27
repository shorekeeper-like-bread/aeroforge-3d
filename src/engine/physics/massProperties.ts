import type { Solid } from '../catalog/types.ts';
import { getComponent, getFrame } from '../catalog/registry.ts';
import { Mat3, Quat, Vec3 } from '../math/index.ts';
import type { DroneBuild } from '../workbench/build.ts';
import { partPose, solidsOf } from '../workbench/pose.ts';

/** One homogeneous solid placed in the body frame. */
export interface MassElement {
  mass: number;
  solid: Solid;
  pos: Vec3;
  quat: Quat;
}

export interface MassProperties {
  mass: number;
  com: Vec3;
  /** Tensor about the centre of mass, body axes. */
  inertia: Mat3;
}

/** Principal moments of a homogeneous solid about its own centre. */
export const solidInertia = (s: Solid, m: number): [number, number, number] => {
  switch (s.shape) {
    case 'box': {
      const [a, b, c] = s.size;
      return [(m * (b * b + c * c)) / 12, (m * (a * a + c * c)) / 12, (m * (a * a + b * b)) / 12];
    }
    case 'cylinder': {
      const t = (m * (3 * s.radius * s.radius + s.height * s.height)) / 12;
      return [t, (m * s.radius * s.radius) / 2, t];
    }
    case 'sphere': {
      const i = (2 / 5) * m * s.radius * s.radius;
      return [i, i, i];
    }
  }
};

/**
 * M = Σm, r_cm = Σ m r / M, and I = Σ [ R I_local Rᵀ + m((d·d)E − d dᵀ) ] with d measured from r_cm.
 */
export const combineMass = (elements: readonly MassElement[]): MassProperties => {
  let mass = 0;
  const com = new Vec3();
  for (const e of elements) {
    if (!(e.mass >= 0) || !e.pos.isFinite()) throw new Error('Invalid mass element');
    mass += e.mass;
    com.addScaled(e.pos, e.mass);
  }
  if (mass <= 0) throw new Error('Total mass must be positive');
  com.scale(1 / mass);

  const inertia = new Mat3().zero();
  const R = new Mat3();
  const d = new Vec3();
  const I = inertia.m;
  for (const e of elements) {
    if (e.mass === 0) continue;
    const p = solidInertia(e.solid, e.mass);
    const r = R.setFromQuat(e.quat).m;
    d.subVectors(e.pos, com);
    const dd = d.lengthSq();
    const dv = [d.x, d.y, d.z] as const;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const rotated = r[i * 3]! * p[0] * r[j * 3]! + r[i * 3 + 1]! * p[1] * r[j * 3 + 1]! + r[i * 3 + 2]! * p[2] * r[j * 3 + 2]!;
        I[i * 3 + j]! += rotated + e.mass * ((i === j ? dd : 0) - dv[i]! * dv[j]!);
      }
    }
  }
  return { mass, com, inertia };
};

/** What is no longer attached to the airframe. */
export interface Losses {
  /** Sockets whose part is gone. */
  readonly detached: ReadonlySet<string>;
  readonly payloadReleased: boolean;
}

export const NO_LOSSES: Losses = { detached: new Set(), payloadReleased: false };

export const massElements = (build: DroneBuild, losses: Losses = NO_LOSSES): MassElement[] => {
  const frame = getFrame(build.frameId);
  const out: MassElement[] = [];
  const Y = new Vec3(0, 1, 0);
  const place = (solids: readonly Solid[], massKg: number, pos: Vec3, quat: Quat): void => {
    for (const solid of solids) {
      const at = quat.rotate({ x: solid.at[0], y: solid.at[1], z: solid.at[2] }, new Vec3()).add(pos);
      const q = quat.clone();
      if (solid.shape === 'box' && solid.yaw) q.multiply(new Quat().setAxisAngle(Y, solid.yaw));
      out.push({ mass: massKg * solid.massFrac, solid, pos: at, quat: q });
    }
  };
  place(frame.solids, frame.massG / 1000, new Vec3(), new Quat());
  for (const part of build.parts) {
    if (losses.detached.has(part.socketId)) continue;
    const spec = getComponent(part.componentId);
    const { pos, quat } = partPose(build, part);
    let solids = solidsOf(spec, frame);
    if (spec.kind === 'cargo' && losses.payloadReleased) solids = solids.slice(0, -1);
    place(solids, spec.massG / 1000, pos, quat);
  }
  return out;
};

export const computeMassProperties = (build: DroneBuild, losses?: Losses): MassProperties =>
  combineMass(massElements(build, losses));
