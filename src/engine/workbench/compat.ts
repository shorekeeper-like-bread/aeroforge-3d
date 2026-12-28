import { language, t } from '../../i18n/index.ts';
import type { ComponentSpec, FrameSpec, SocketSpec } from '../catalog/types.ts';
import { getComponent, getFrame, getSpec } from '../catalog/registry.ts';
import { INCH, OBB, Vec3 } from '../math/index.ts';
import type { DroneBuild, PartInstance } from './build.ts';
import { defaultConfig, findPart, getSocket } from './build.ts';
import { partPose } from './pose.ts';

export type Fit = 'ok' | 'warn' | 'bad';

export interface FitReport {
  fit: Fit;
  reasons: string[];
  /** Installed parts it runs into. The sentence about them is the last of the reasons. */
  touches: string[];
}

/** Parts on the outside of the frame that can physically collide with each other. */
const OUTSIDE = new Set<ComponentSpec['kind']>(['battery', 'gps', 'lidar', 'cargo', 'flow', 'antenna']);

const MOUNT_TAKES: Record<SocketSpec['accepts'], string> = {
  motor: t('This mount takes a motor.'),
  prop: t('This mount takes a prop.'),
  esc: t('This mount takes a esc.'),
  fc: t('This mount takes a fc.'),
  pdb: t('This mount takes a pdb.'),
  rx: t('This mount takes a rx.'),
  battery: t('This mount takes a battery.'),
  gps: t('This mount takes a gps.'),
  baro: t('This mount takes a baro.'),
  flow: t('This mount takes a flow.'),
  lidar: t('This mount takes a lidar.'),
  sonar: t('This mount takes a sonar.'),
  camera: t('This mount takes a camera.'),
  vtx: t('This mount takes a vtx.'),
  antenna: t('This mount takes a antenna.'),
  cargo: t('This mount takes a cargo.'),
  led: t('This mount takes a led.'),
  buzzer: t('This mount takes a buzzer.'),
};

/** Smallest distance from motor `n` to any other motor, metres. */
export const motorSpacing = (frame: FrameSpec, n: number): number => {
  const a = frame.arms[n - 1]!.tip;
  let best = Infinity;
  frame.arms.forEach((arm, i) => {
    if (i !== n - 1) best = Math.min(best, Math.hypot(arm.tip[0] - a[0], arm.tip[1] - a[1]));
  });
  return best;
};

export const partBox = (build: DroneBuild, part: PartInstance): OBB => {
  const spec = getComponent(part.componentId);
  const { pos, quat } = partPose(build, part);
  const centre = quat.rotate(new Vec3(0, spec.size[1] / 2, 0), new Vec3()).add(pos);
  return new OBB().set(centre, new Vec3(spec.size[0] / 2, spec.size[1] / 2, spec.size[2] / 2), quat);
};

/** Installed parts whose bodies intersect the given one. */
export const collidingParts = (build: DroneBuild, part: PartInstance): string[] => {
  if (!OUTSIDE.has(getComponent(part.componentId).kind)) return [];
  const box = partBox(build, part);
  return build.parts
    .filter((p) => p.socketId !== part.socketId && OUTSIDE.has(getComponent(p.componentId).kind) && box.overlaps(partBox(build, p)))
    .map((p) => p.socketId);
};

/** Decides whether a component can go into a socket: green, amber with reasons, or red with reasons. */
export const checkFit = (build: DroneBuild, componentId: string, socketId: string): FitReport => {
  const frame = getFrame(build.frameId);
  const socket: SocketSpec = getSocket(frame, socketId);
  const spec = getComponent(componentId);
  const bad: string[] = [];
  const warn: string[] = [];
  if (spec.kind !== socket.accepts) return { fit: 'bad', reasons: [MOUNT_TAKES[socket.accepts]], touches: [] };
  let touches: string[] = [];

  const battery = findPart(build, 'battery');
  const cells = battery ? getSpec(battery.componentId, 'battery').cells : 0;

  switch (spec.kind) {
    case 'motor': {
      const arm = frame.arms[socket.motorIndex! - 1]!;
      const limit = arm.width * 1000 * 1.9;
      if (spec.statorDiameterMm > limit) bad.push(t('A {stator} mm stator does not fit a {arm} mm wide arm.', { stator: spec.statorDiameterMm, arm: (arm.width * 1000).toFixed(0) }));
      else if (spec.statorDiameterMm < arm.width * 1000 * 1.05) warn.push(t('Small mounting pattern: needs an adapter plate.'));
      if (cells > spec.maxCells) warn.push(t('Rated for {max}S, the installed battery is {cells}S. Expect very high current.', { max: spec.maxCells, cells }));
      break;
    }
    case 'prop': {
      const n = socket.motorIndex!;
      const motorPart = findPart(build, `motor:${n}`);
      if (!motorPart) {
        bad.push(t('Install motor {n} first.', { n }));
        break;
      }
      const motor = getSpec(motorPart.componentId, 'motor');
      if (motor.hub !== spec.hub) bad.push(t('Hub mismatch: the motor shaft is {motor}, the propeller needs {prop}.', { motor: motor.hub, prop: spec.hub }));
      if (frame.duct && spec.diameterM / 2 > frame.duct.radius) bad.push(t('Too large for the {duct} mm duct.', { duct: (frame.duct.radius * 2000).toFixed(0) }));
      else if (spec.diameterM >= motorSpacing(frame, n)) bad.push(t('Blades would hit the neighbouring propeller.'));
      else if (spec.diameterM > frame.maxPropInch * INCH) warn.push(t('Larger than the {max}" this frame is cut for: tips pass over the centre plates.', { max: frame.maxPropInch }));
      const hand = findPart(build, socketId)?.config.hand ?? defaultConfig(build, spec, socket).hand;
      if (hand !== motorPart.config.spin) warn.push(t('{hand} propeller on a {spin} motor: thrust will point down.', { hand: String(hand), spin: String(motorPart.config.spin) }));
      break;
    }
    case 'esc': {
      const isStack = socketId === 'esc:stack';
      if (isStack && spec.channels === 1) bad.push(t('Single ESCs mount on the arms.'));
      if (!isStack && spec.channels === 4) bad.push(t('A 4-in-1 board mounts on the centre stack.'));
      if (isStack && spec.pattern !== 'arm' && !frame.stackPatterns.includes(spec.pattern)) bad.push(t('The frame has no {pattern} mm holes.', { pattern: spec.pattern }));
      if (cells > spec.maxCells) warn.push(t('Rated for {max}S, the installed battery is {cells}S. The board will refuse to arm.', { max: spec.maxCells, cells }));
      const motors = build.parts.filter((p) => p.socketId.startsWith('motor:')).map((p) => getSpec(p.componentId, 'motor'));
      const peak = Math.max(0, ...motors.map((m) => m.maxCurrentA));
      if (peak > spec.burstCurrentA) warn.push(t('Motors can draw {peak} A, the ESC bursts to {burst} A. It will throttle or burn.', { peak, burst: spec.burstCurrentA }));
      break;
    }
    case 'fc':
    case 'pdb':
      if (!frame.stackPatterns.includes(spec.pattern)) bad.push(t('The frame has no {pattern} mm holes.', { pattern: spec.pattern }));
      if (spec.kind === 'fc' && spec.motorPins < frame.arms.length) warn.push(t('Only {pins} motor pins for {motors} motors.', { pins: spec.motorPins, motors: frame.arms.length }));
      break;
    case 'battery': {
      const escs = build.parts.filter((p) => p.socketId.startsWith('esc')).map((p) => getSpec(p.componentId, 'esc'));
      if (escs.some((e) => e.maxCells < spec.cells)) warn.push(t('{cells}S exceeds the ESC rating. The circuit check will refuse to arm.', { cells: spec.cells }));
      const motors = build.parts.filter((p) => p.socketId.startsWith('motor:')).map((p) => getSpec(p.componentId, 'motor'));
      if (motors.some((m) => m.maxCells < spec.cells)) warn.push(t('{cells}S is above the motor rating: expect overheating ESCs at full throttle.', { cells: spec.cells }));
      if (motors.some((m) => m.minCells > spec.cells)) warn.push(t('{cells}S is low for this KV: weak thrust.', { cells: spec.cells }));
      break;
    }
    case 'antenna':
      if (!findPart(build, 'vtx')) warn.push(t('No video transmitter to connect to yet.'));
      break;
    case 'camera':
      if (spec.gimbal && frame.style === 'cinewhoop') warn.push(t('The gimbal sticks out in front of the ducts.'));
      break;
    default:
      break;
  }

  if (socket.clearance) {
    const [cx, cy, cz] = socket.clearance;
    if (spec.size[0] > cx || spec.size[1] > cy || spec.size[2] > cz) warn.push(t('Larger than the space reserved for it; it hangs over the edges.'));
  }
  if ((spec.kind === 'battery' || spec.kind === 'cargo' || spec.kind === 'lidar') && spec.massG > frame.payloadLimitG) {
    warn.push(t('{mass} g is more than the {limit} g this frame is designed to carry.', { mass: spec.massG, limit: frame.payloadLimitG }));
  }

  if (bad.length === 0) {
    const old = findPart(build, socketId);
    const candidate: PartInstance = { socketId, componentId, config: { ...defaultConfig(build, spec, socket), ...old?.config } };
    touches = collidingParts({ ...build, parts: [...build.parts.filter((p) => p !== old), candidate] }, candidate);
    if (touches.length > 0) warn.push(t('Touches the {parts}.', { parts: touches.map((h) => getComponent(findPart(build, h)!.componentId).name).join(language === 'vi' ? ' và ' : ' and the ') }));
  }
  if (bad.length > 0) return { fit: 'bad', reasons: bad, touches };
  return { fit: warn.length > 0 ? 'warn' : 'ok', reasons: warn, touches };
};
