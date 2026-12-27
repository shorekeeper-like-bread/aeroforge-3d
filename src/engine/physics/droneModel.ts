import type { BatterySpec, EscSpec, FcSpec, FrameSpec } from '../catalog/types.ts';
import { getComponent, getFrame, getSpec } from '../catalog/registry.ts';
import { Mat3, Vec3 } from '../math/index.ts';
import { IMPACT_TIME } from './contact.ts';
import type { DroneBuild, PadRef } from '../workbench/build.ts';
import { findPart, getSocket, standardSpin } from '../workbench/build.ts';
import { footY, padPosition, partPose } from '../workbench/pose.ts';
import type { ResolvedCircuit } from '../workbench/circuitGraph.ts';
import { solveCircuit } from '../workbench/circuitGraph.ts';
import type { Losses } from './massProperties.ts';
import { NO_LOSSES, computeMassProperties } from './massProperties.ts';
import type { Rotor } from './propulsion.ts';
import { makeRotor } from './propulsion.ts';

export interface RotorSite {
  /** Motor number minus one. */
  readonly index: number;
  /** Constants of the drive, or null when nothing can turn here (no motor, no powered ESC, or the arm is gone). */
  readonly rotor: Rotor | null;
  readonly hasMotor: boolean;
  readonly hasProp: boolean;
  /** Propeller hub in body axes, from the body origin and from the centre of mass. */
  readonly hub: Vec3;
  readonly arm: Vec3;
  /** +1 counter-clockwise seen from above. */
  readonly spin: 1 | -1;
  /** FC pin (1-based) that commands this motor, 0 when the signal wire is open. */
  readonly pin: number;
  readonly esc: EscSpec | null;
  readonly propDurabilityN: number;
}

export type ProbeKind = 'foot' | 'body' | 'motor' | 'prop' | 'duct';

/** A small sphere on the airframe that can touch the world. */
export interface Probe {
  readonly kind: ProbeKind;
  /** Index of the arm that carries the part, -1 for the body. */
  readonly index: number;
  /** Position from the centre of mass, body axes. */
  readonly pos: Vec3;
  readonly radius: number;
  /** Largest impulse the part itself passes on before it breaks, N·s. The arm behind it has a limit of its own. */
  readonly limit: number;
}

export interface DroneModel {
  readonly build: DroneBuild;
  readonly losses: Losses;
  readonly frame: FrameSpec;
  readonly circuit: ResolvedCircuit;
  readonly mass: number;
  readonly com: Vec3;
  readonly inertia: Mat3;
  readonly inertiaInv: Mat3;
  readonly sites: readonly RotorSite[];
  readonly probes: readonly Probe[];
  readonly boundRadius: number;
  /** Drag areas along body x, y, z and the centre of pressure from the centre of mass. */
  readonly cda: Vec3;
  readonly pressureCentre: Vec3;
  readonly spinDrag: number;
  readonly battery: BatterySpec | null;
  readonly fc: FcSpec | null;
  /** Clockwise mounting angle of the flight controller, radians. */
  readonly fcYaw: number;
  /** IMU and sensor heads from the centre of mass, body axes. */
  readonly imu: Vec3;
  readonly footY: number;
  /** Constant electrical load of everything that is not a motor, watts. */
  readonly avionicsW: number;
  /** Bus voltage under which the FC supply collapses. */
  readonly brownoutV: number;
  /** Distance from the compass to the nearest high-current battery lead, metres. */
  readonly compassToPower: number;
}

const closestOnSegment = (p: Vec3, a: Vec3, b: Vec3): number => {
  const ab = new Vec3().subVectors(b, a);
  const t = Math.max(0, Math.min(1, new Vec3().subVectors(p, a).dot(ab) / Math.max(ab.lengthSq(), 1e-12)));
  return p.distanceTo(a.clone().addScaled(ab, t));
};

/** Compass error depends on how far the mast stands from the wires that carry motor current. */
const compassClearance = (build: DroneBuild): number => {
  const gps = findPart(build, 'gps');
  if (!gps) return 1;
  const head = partPose(build, gps).pos;
  head.y += getComponent(gps.componentId).size[1] - 0.005;
  const heavy = (r: PadRef): boolean => {
    const spec = findPart(build, r.part);
    if (!spec) return false;
    const kind = getComponent(spec.componentId).kind;
    const net = getComponent(spec.componentId).pads.find((p) => p.id === r.pad)?.net;
    return (kind === 'battery' || kind === 'pdb' || kind === 'esc') && (net === 'VBAT' || net === 'GND');
  };
  let best = 1;
  for (const w of build.wires) {
    if (!heavy(w.a) || !heavy(w.b)) continue;
    const a = padPosition(build, w.a);
    const b = padPosition(build, w.b);
    if (a && b) best = Math.min(best, closestOnSegment(head, a, b));
  }
  return best;
};

const EXPOSED = new Set(['battery', 'cargo', 'lidar', 'gps', 'antenna']);

/** Turns an assembled, wired drone into plain numbers. Everything the flight physics knows comes from here. */
export const compileDrone = (build: DroneBuild, losses: Losses = NO_LOSSES): DroneModel => {
  const frame = getFrame(build.frameId);
  const circuit = solveCircuit(build);
  const { mass, com, inertia } = computeMassProperties(build, losses);
  const gone = losses.detached;
  const rel = (p: Vec3): Vec3 => new Vec3().subVectors(p, com);

  const sites: RotorSite[] = frame.arms.map((_, i) => {
    const n = i + 1;
    const motorPart = gone.has(`motor:${n}`) ? undefined : findPart(build, `motor:${n}`);
    const propPart = motorPart && !gone.has(`prop:${n}`) ? findPart(build, `prop:${n}`) : undefined;
    const socket = getSocket(frame, `prop:${n}`);
    const hub = propPart ? partPose(build, propPart).pos : new Vec3(...socket.position);
    if (propPart) hub.y += 0.003;
    const route = circuit.motorRoutes[i] ?? null;
    const spin = motorPart?.config.spin ?? standardSpin(frame, n);
    const prop = propPart ? getSpec(propPart.componentId, 'prop') : null;
    const escPart = route && !gone.has(route.esc) ? findPart(build, route.esc) : undefined;
    const esc = escPart ? getSpec(escPart.componentId, 'esc') : null;
    const matched = !propPart || (propPart.config.hand ?? spin) === spin;
    const rotor = motorPart && route && esc ? makeRotor(getSpec(motorPart.componentId, 'motor'), prop, esc, frame.duct?.thrustGain ?? 1, matched) : null;
    return {
      index: i, rotor, hasMotor: motorPart !== undefined, hasProp: prop !== null, hub, arm: rel(hub), spin: spin === 'CCW' ? 1 : -1,
      pin: route?.pin ?? 0, esc, propDurabilityN: prop?.durabilityN ?? Infinity,
    };
  });

  // ── Contact probes ──────────────────────────────────────────────────────────────────────────
  const probes: Probe[] = [];
  const probe = (kind: ProbeKind, index: number, x: number, y: number, z: number, radius: number): void => {
    probes.push({ kind, index, pos: rel(new Vec3(x, y, z)), radius, limit: kind === 'prop' ? sites[index]!.propDurabilityN * IMPACT_TIME : Infinity });
  };
  const foot = footY(build);
  const FOOT_R = 0.004;
  sites.forEach((s, i) => {
    const [x, z] = frame.arms[i]!.tip;
    if (!s.hasMotor && findPart(build, `motor:${i + 1}`)) return; // the arm broke off
    probe('foot', i, x * 0.97, foot + FOOT_R, z * 0.97, FOOT_R);
    if (s.hasMotor) probe('motor', i, x, s.hub.y - 0.004, z, 0.012);
    if (frame.duct) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        probe('duct', i, x + frame.duct.radius * Math.cos(a), frame.duct.y, z + frame.duct.radius * Math.sin(a), 0.006);
      }
    } else if (s.hasProp) {
      const R = s.rotor?.radius ?? 0.06;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        probe('prop', i, x + R * Math.cos(a), s.hub.y, z + R * Math.sin(a), 0.004);
      }
    }
  });
  const plate = frame.bottomPlate;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    probe('body', -1, (sx * plate.w) / 2, plate.y, plate.z + (sz * plate.d) / 2, 0.003);
  }
  const top = frame.topPlate;
  const batteryPart = gone.has('battery') ? undefined : findPart(build, 'battery');
  if (batteryPart) {
    const { pos } = partPose(build, batteryPart);
    const [w, h, d] = getComponent(batteryPart.componentId).size;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) probe('body', -1, (sx * w) / 2, pos.y + h, pos.z + (sz * d) / 2, 0.003);
  } else {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) probe('body', -1, (sx * top.w) / 2, top.y, top.z + (sz * top.d) / 2, 0.003);
  }
  const boundRadius = probes.reduce((r, p) => Math.max(r, p.pos.length() + p.radius), 0);

  // ── Drag ────────────────────────────────────────────────────────────────────────────────────
  const cda = new Vec3(...frame.dragCdA);
  const pressure = new Vec3(0, (plate.y + top.y) / 2, top.z).scale(cda.x + cda.y + cda.z);
  let weight = cda.x + cda.y + cda.z;
  let avionicsW = 0;
  for (const p of build.parts) {
    if (gone.has(p.socketId)) continue;
    const spec = getComponent(p.componentId);
    if (spec.supply && circuit.powered[p.socketId]) avionicsW += spec.supply.currentA * (spec.supply.maxV > 10 && spec.supply.minV > 6 ? 16 : 5) * 1.1;
    if (!EXPOSED.has(spec.kind) || (spec.kind === 'cargo' && losses.payloadReleased)) continue;
    const [sx, sy, sz] = spec.size;
    const add = new Vec3(sy * sz, sx * sz * 0.5, sx * sy).scale(0.55);
    cda.add(add);
    const a = add.x + add.y + add.z;
    const { pos } = partPose(build, p);
    pressure.addScaled({ x: pos.x, y: pos.y + (getSocket(frame, p.socketId).inverted ? -sy / 2 : sy / 2), z: pos.z }, a);
    weight += a;
  }

  const fcPart = findPart(build, 'fc');
  const fc = fcPart ? getSpec(fcPart.componentId, 'fc') : null;
  const imuPos = fcPart ? partPose(build, fcPart).pos : new Vec3(0, 0.02, 0);
  imuPos.y += 0.004;
  const dropout = Math.max(1, ...(fc?.regulators ?? []).map((r) => r.dropoutV));
  const reach = (frame.wheelbaseMm / 2000) * 0.6;
  return {
    build, losses, frame, circuit, mass, com, inertia, inertiaInv: new Mat3().setInverse(inertia),
    sites, probes, boundRadius, cda, pressureCentre: rel(pressure.scale(1 / weight)), spinDrag: 0.6 * 1.225 * cda.y * reach ** 3,
    battery: batteryPart ? getSpec(batteryPart.componentId, 'battery') : null,
    fc, fcYaw: ((fcPart?.config.yawDeg ?? 0) * Math.PI) / 180,
    imu: rel(imuPos), footY: foot, avionicsW, brownoutV: 5 + dropout, compassToPower: compassClearance(build),
  };
};
