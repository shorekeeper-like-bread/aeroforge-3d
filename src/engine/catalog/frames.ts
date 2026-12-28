import type { Text } from '../../i18n/index.ts';
import { t } from '../../i18n/index.ts';
import type { ArmSpec, FrameSpec, PlateSpec, SocketSpec, Solid, Triple } from './types.ts';

interface FrameInput {
  id: string;
  name: string;
  summary: Text;
  massG: number;
  style: FrameSpec['style'];
  layout: FrameSpec['layout'];
  wheelbaseMm: number;
  maxPropInch: number;
  /** Motor centres (x, z), motor 1 first. */
  motors: readonly (readonly [number, number])[];
  armRoots?: readonly (readonly [number, number])[];
  armWidth: number;
  armThickness: number;
  bottomPlate: PlateSpec;
  topPlate: PlateSpec;
  standoffs: readonly (readonly [number, number])[];
  duct?: FrameSpec['duct'];
  stackPatterns: FrameSpec['stackPatterns'];
  dragCdA: Triple;
  armStrengthN: number;
  payloadLimitG: number;
  /** z of the FC stack, camera, rear electronics, GPS mast and LiDAR mount. The antenna stands 24 mm behind the GPS. */
  stackZ: number;
  cameraZ: number;
  rearZ: number;
  gps: Triple;
  lidar: Triple;
  batteryClearance: Triple;
  cargoY: number;
}

type Corner = 'rearRight' | 'frontRight' | 'rearLeft' | 'frontLeft' | 'right' | 'left';

const MOTOR_CORNERS: Record<FrameSpec['layout'], readonly Corner[]> = {
  quad: ['rearRight', 'frontRight', 'rearLeft', 'frontLeft'],
  hex: ['rearRight', 'frontRight', 'rearLeft', 'frontLeft', 'right', 'left'],
};

const MOTOR_LABEL: Record<Corner, Text> = {
  rearRight: 'Motor {n}, rear right', frontRight: 'Motor {n}, front right',
  rearLeft: 'Motor {n}, rear left', frontLeft: 'Motor {n}, front left',
  right: 'Motor {n}, right', left: 'Motor {n}, left',
};

const PROP_LABEL: Record<Corner, Text> = {
  rearRight: 'Propeller {n}, rear right', frontRight: 'Propeller {n}, front right',
  rearLeft: 'Propeller {n}, rear left', frontLeft: 'Propeller {n}, front left',
  right: 'Propeller {n}, right', left: 'Propeller {n}, left',
};

const ESC_LABEL: Record<Corner, Text> = {
  rearRight: 'Arm ESC {n}, rear right', frontRight: 'Arm ESC {n}, front right',
  rearLeft: 'Arm ESC {n}, rear left', frontLeft: 'Arm ESC {n}, front left',
  right: 'Arm ESC {n}, right', left: 'Arm ESC {n}, left',
};

const makeSockets = (f: FrameInput): SocketSpec[] => {
  const top = f.topPlate.y + f.topPlate.t / 2;
  // Arms cross under the electronics, so everything inside the cage stands on top of the arm plane.
  const floor = f.armThickness / 2 + 0.001;
  const belly = f.bottomPlate.y - f.bottomPlate.t / 2;
  const armTop = f.armThickness / 2;
  const s: SocketSpec[] = [];
  f.motors.forEach(([x, z], i) => {
    const n = i + 1;
    const corner = MOTOR_CORNERS[f.layout][i]!;
    const l = Math.hypot(x, z);
    // Local +z of a motor points at the frame centre: that is where its phase wires leave.
    const inward = Math.atan2(-x / l, -z / l);
    s.push({ id: `motor:${n}`, accepts: 'motor', label: t(MOTOR_LABEL[corner], { n }), position: [x, armTop, z], yaw: inward, explode: [0, 0.035, 0], motorIndex: n });
    // The propeller socket sits on the motor shaft; partPose() adds the motor height.
    s.push({ id: `prop:${n}`, accepts: 'prop', label: t(PROP_LABEL[corner], { n }), position: [x, armTop, z], yaw: inward, explode: [0, 0.075, 0], motorIndex: n });
    s.push({
      id: `esc:${n}`, accepts: 'esc', label: t(ESC_LABEL[corner], { n }),
      position: [x * 0.56, armTop, z * 0.56], yaw: Math.atan2(x / l, z / l), explode: [0, 0.018, 0], motorIndex: n,
      clearance: [f.armWidth + 0.01, 0.012, 0.06],
    });
  });
  s.push(
    { id: 'pdb', accepts: 'pdb', label: t('Power distribution'), position: [0, floor + 0.002, f.stackZ], explode: [0, 0.02, 0] },
    { id: 'esc:stack', accepts: 'esc', label: t('4-in-1 ESC stack'), position: [0, floor + 0.0075, f.stackZ], explode: [0, 0.045, 0] },
    { id: 'fc', accepts: 'fc', label: t('Flight controller'), position: [0, floor + 0.0165, f.stackZ], explode: [0, 0.075, 0] },
    { id: 'baro', accepts: 'baro', label: t('External barometer'), position: [-0.012, floor + 0.0015, f.stackZ + 0.03], explode: [-0.05, 0.03, 0.02] },
    { id: 'rx', accepts: 'rx', label: t('Radio receiver'), position: [0.009, floor + 0.0015, f.rearZ], explode: [0.05, 0.02, 0.03] },
    { id: 'vtx', accepts: 'vtx', label: t('Video transmitter'), position: [0, floor + 0.0095, f.rearZ], explode: [0, 0.055, 0.05] },
    { id: 'antenna', accepts: 'antenna', label: t('VTX antenna'), position: [0, floor + 0.012, f.gps[2] + 0.024], explode: [0, 0.135, 0.05] },
    { id: 'camera', accepts: 'camera', label: t('FPV camera'), position: [0, floor + 0.0005, f.cameraZ], explode: [0, 0.03, -0.08] },
    { id: 'battery', accepts: 'battery', label: t('Battery rail'), position: [0, top + 0.0015, f.topPlate.z], explode: [0, 0.135, 0], slide: 0.05, clearance: f.batteryClearance },
    { id: 'gps', accepts: 'gps', label: t('GPS mast'), position: f.gps, explode: [0, 0.13, 0.05] },
    { id: 'lidar', accepts: 'lidar', label: t('LiDAR mount'), position: f.lidar, explode: [0, 0.16, -0.05] },
    { id: 'flow', accepts: 'flow', label: t('Belly flow sensor'), position: [0, belly, f.bottomPlate.z - f.bottomPlate.d * 0.3], inverted: true, explode: [0, -0.05, 0] },
    { id: 'sonar', accepts: 'sonar', label: t('Proximity ring'), position: [0, floor + 0.0025, f.stackZ], explode: [0, 0.01, 0] },
    { id: 'cargo', accepts: 'cargo', label: t('Cargo rail'), position: [0, belly - f.cargoY, f.bottomPlate.z + f.bottomPlate.d * 0.05], inverted: true, explode: [0, -0.09, 0], slide: 0.05 },
    { id: 'led', accepts: 'led', label: t('Status LEDs'), position: [0, belly, f.bottomPlate.z + f.bottomPlate.d * 0.42], inverted: true, explode: [0, -0.03, 0.05] },
    { id: 'buzzer', accepts: 'buzzer', label: t('Lost-model buzzer'), position: [-0.011, floor + 0.0015, f.rearZ], explode: [-0.05, 0.02, 0.05] },
  );
  return s;
};

/** Splits the frame mass over plates, arms, ducts and hardware in proportion to carbon volume. */
const makeSolids = (f: FrameInput, arms: readonly ArmSpec[]): Solid[] => {
  const HARDWARE = 0.14;
  const parts: { solid: Solid; volume: number }[] = [];
  for (const p of [f.bottomPlate, f.topPlate]) {
    // Plates are about 45 % cut out.
    parts.push({ solid: { shape: 'box', size: [p.w, p.t, p.d], at: [0, p.y, p.z], massFrac: 0 }, volume: p.w * p.t * p.d * 0.55 });
  }
  for (const a of arms) {
    const dx = a.tip[0] - a.root[0];
    const dz = a.tip[1] - a.root[1];
    const len = Math.hypot(dx, dz);
    parts.push({
      solid: {
        shape: 'box', size: [a.width, a.thickness, len], at: [(a.tip[0] + a.root[0]) / 2, 0, (a.tip[1] + a.root[1]) / 2],
        massFrac: 0, yaw: Math.atan2(dx, dz),
      },
      volume: a.width * a.thickness * len,
    });
  }
  if (f.duct) {
    const { radius, height, y } = f.duct;
    const SEG = 12;
    for (const [mx, mz] of f.motors) {
      for (let k = 0; k < SEG; k++) {
        const th = (k / SEG) * Math.PI * 2;
        const arc = (2 * Math.PI * radius) / SEG;
        parts.push({
          solid: { shape: 'box', size: [arc, height, 0.0016], at: [mx + radius * Math.sin(th), y, mz + radius * Math.cos(th)], massFrac: 0, yaw: th },
          volume: arc * height * 0.0016 * 0.8,
        });
      }
    }
  }
  const total = parts.reduce((sum, p) => sum + p.volume, 0);
  const midY = (f.bottomPlate.y + f.topPlate.y) / 2;
  const solids: Solid[] = parts.map((p) => ({ ...p.solid, massFrac: ((1 - HARDWARE) * p.volume) / total }));
  solids.push({ shape: 'box', size: [f.topPlate.w, Math.abs(f.topPlate.y - f.bottomPlate.y), f.topPlate.d], at: [0, midY, f.topPlate.z], massFrac: HARDWARE });
  return solids;
};

const makeFrame = (f: FrameInput): FrameSpec => {
  const arms: ArmSpec[] = f.motors.map((tip, i) => ({
    tip,
    root: f.armRoots?.[i] ?? [tip[0] * 0.12, tip[1] * 0.12],
    width: f.armWidth,
    thickness: f.armThickness,
  }));
  const reach = f.duct ? f.duct.radius : f.armWidth;
  const w = 2 * (Math.max(...f.motors.map((m) => Math.abs(m[0]))) + reach);
  const d = 2 * (Math.max(...f.motors.map((m) => Math.abs(m[1]))) + reach);
  return {
    kind: 'frame', group: 'frames', id: f.id, name: f.name, summary: f.summary, massG: f.massG,
    size: [w, f.topPlate.y - f.bottomPlate.y + 0.004, d],
    solids: makeSolids(f, arms), pads: [], bonds: [],
    layout: f.layout, wheelbaseMm: f.wheelbaseMm, maxPropInch: f.maxPropInch, arms, armY: 0,
    bottomPlate: f.bottomPlate, topPlate: f.topPlate, standoffs: f.standoffs, ...(f.duct ? { duct: f.duct } : {}),
    stackPatterns: f.stackPatterns, dragCdA: f.dragCdA, armStrengthN: f.armStrengthN, payloadLimitG: f.payloadLimitG,
    sockets: makeSockets(f), style: f.style,
  };
};

const HEX_R = 0.23;
const S60 = Math.sin(Math.PI / 3) * HEX_R;

export const FRAMES: readonly FrameSpec[] = [
  makeFrame({
    id: 'frame-3-cinewhoop', name: '3" Cinewhoop Ducted', style: 'cinewhoop', layout: 'quad',
    summary: 'Full propeller ducts. Survives bumps and gains static thrust, but the ducts catch the wind.',
    massG: 98, wheelbaseMm: 142, maxPropInch: 3,
    motors: [[0.05, 0.05], [0.05, -0.05], [-0.05, 0.05], [-0.05, -0.05]],
    armWidth: 0.009, armThickness: 0.0035,
    bottomPlate: { w: 0.046, d: 0.108, y: -0.0028, t: 0.0025, z: 0 },
    topPlate: { w: 0.034, d: 0.096, y: 0.0255, t: 0.002, z: 0 },
    standoffs: [[0.014, -0.042], [-0.014, -0.042], [0.014, 0.042], [-0.014, 0.042]],
    duct: { radius: 0.0415, height: 0.02, y: 0.012, thrustGain: 1.12 },
    stackPatterns: ['20x20', '30.5x30.5'], dragCdA: [0.0125, 0.021, 0.0125], armStrengthN: 420, payloadLimitG: 190,
    stackZ: 0.002, cameraZ: -0.046, rearZ: 0.036,
    gps: [0, 0.0265, 0.052], lidar: [0, 0.0265, -0.034], batteryClearance: [0.05, 0.05, 0.09], cargoY: 0,
  }),
  makeFrame({
    id: 'frame-5-truex', name: '5" Freestyle True-X Carbon', style: 'truex', layout: 'quad',
    summary: 'Symmetric 225 mm X with 5 mm arms. Equal roll and pitch inertia, the reference freestyle airframe.',
    massG: 142, wheelbaseMm: 225, maxPropInch: 5.1,
    motors: [[0.0795, 0.0795], [0.0795, -0.0795], [-0.0795, 0.0795], [-0.0795, -0.0795]],
    armWidth: 0.0135, armThickness: 0.005,
    bottomPlate: { w: 0.044, d: 0.128, y: -0.0036, t: 0.0025, z: 0 },
    topPlate: { w: 0.036, d: 0.142, y: 0.0305, t: 0.0022, z: 0 },
    standoffs: [[0.0145, -0.058], [-0.0145, -0.058], [0.0145, -0.03], [-0.0145, -0.03], [0.0145, 0.058], [-0.0145, 0.058]],
    stackPatterns: ['20x20', '30.5x30.5'], dragCdA: [0.0118, 0.0205, 0.0098], armStrengthN: 900, payloadLimitG: 250,
    stackZ: 0, cameraZ: -0.056, rearZ: 0.044,
    gps: [0, 0.0316, 0.06], lidar: [0, 0.0316, -0.058], batteryClearance: [0.05, 0.055, 0.12], cargoY: 0,
  }),
  makeFrame({
    id: 'frame-5-deadcat', name: '5" Deadcat Long-Range', style: 'deadcat', layout: 'quad',
    summary: 'Front arms swept wide and back so no propeller enters the camera view. The rotor centroid sits behind the nose.',
    massG: 156, wheelbaseMm: 240, maxPropInch: 5.1,
    motors: [[0.071, 0.088], [0.106, -0.05], [-0.071, 0.088], [-0.106, -0.05]],
    armRoots: [[0.008, 0.02], [0.012, -0.016], [-0.008, 0.02], [-0.012, -0.016]],
    armWidth: 0.013, armThickness: 0.005,
    bottomPlate: { w: 0.046, d: 0.156, y: -0.0036, t: 0.0025, z: -0.008 },
    topPlate: { w: 0.038, d: 0.166, y: 0.0305, t: 0.0022, z: -0.008 },
    standoffs: [[0.0155, -0.08], [-0.0155, -0.08], [0.0155, -0.03], [-0.0155, -0.03], [0.0155, 0.058], [-0.0155, 0.058]],
    stackPatterns: ['20x20', '30.5x30.5'], dragCdA: [0.013, 0.022, 0.0096], armStrengthN: 850, payloadLimitG: 450,
    stackZ: -0.002, cameraZ: -0.078, rearZ: 0.046,
    gps: [0, 0.0316, 0.066], lidar: [0, 0.0316, -0.078], batteryClearance: [0.055, 0.06, 0.14], cargoY: 0,
  }),
  makeFrame({
    id: 'frame-7-hframe', name: '7" Heavy-Lift H-Frame', style: 'hframe', layout: 'quad',
    summary: 'Twin longerons and cross booms carry a long payload bay. High pitch inertia, high payload limit.',
    massG: 238, wheelbaseMm: 312, maxPropInch: 7.1,
    motors: [[0.118, 0.102], [0.118, -0.102], [-0.118, 0.102], [-0.118, -0.102]],
    armRoots: [[0.01, 0.102], [0.01, -0.102], [-0.01, 0.102], [-0.01, -0.102]],
    armWidth: 0.017, armThickness: 0.006,
    bottomPlate: { w: 0.062, d: 0.232, y: -0.0043, t: 0.003, z: 0 },
    topPlate: { w: 0.05, d: 0.226, y: 0.0375, t: 0.0025, z: 0 },
    standoffs: [[0.021, -0.105], [-0.021, -0.105], [0.021, -0.045], [-0.021, -0.045], [0.021, 0.045], [-0.021, 0.045], [0.021, 0.105], [-0.021, 0.105]],
    stackPatterns: ['20x20', '30.5x30.5'], dragCdA: [0.0225, 0.036, 0.0175], armStrengthN: 1300, payloadLimitG: 1200,
    stackZ: 0, cameraZ: -0.1, rearZ: 0.066,
    gps: [0, 0.0388, 0.118], lidar: [0, 0.0388, -0.1025], batteryClearance: [0.075, 0.065, 0.16], cargoY: 0.003,
  }),
  makeFrame({
    id: 'frame-8-hex', name: '8" Hexacopter Carbon', style: 'hex', layout: 'hex',
    summary: 'Six 230 mm arms. Can keep roll, pitch and altitude after losing one motor if the firmware reallocates thrust.',
    massG: 455, wheelbaseMm: 460, maxPropInch: 8.2,
    motors: [[HEX_R / 2, S60], [HEX_R / 2, -S60], [-HEX_R / 2, S60], [-HEX_R / 2, -S60], [HEX_R, 0], [-HEX_R, 0]],
    armWidth: 0.02, armThickness: 0.007,
    bottomPlate: { w: 0.13, d: 0.15, y: -0.005, t: 0.003, z: 0 },
    topPlate: { w: 0.11, d: 0.17, y: 0.041, t: 0.0025, z: 0 },
    standoffs: [[0.042, -0.062], [-0.042, -0.062], [0.056, 0], [-0.056, 0], [0.042, 0.062], [-0.042, 0.062]],
    stackPatterns: ['20x20', '30.5x30.5'], dragCdA: [0.034, 0.062, 0.034], armStrengthN: 1600, payloadLimitG: 2500,
    stackZ: 0, cameraZ: -0.066, rearZ: 0.056,
    gps: [0, 0.0423, 0.094], lidar: [0, 0.0423, -0.074], batteryClearance: [0.09, 0.07, 0.17], cargoY: 0.004,
  }),
];
