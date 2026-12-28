import type { Text } from '../../i18n/index.ts';
import type { V3 } from '../math/index.ts';

export type ComponentKind =
  | 'frame' | 'motor' | 'prop' | 'esc' | 'fc' | 'pdb' | 'rx' | 'battery'
  | 'gps' | 'baro' | 'flow' | 'lidar' | 'sonar'
  | 'camera' | 'vtx' | 'antenna' | 'cargo' | 'led' | 'buzzer';

export type CatalogGroup =
  | 'frames' | 'motors' | 'propellers' | 'escs' | 'controllers'
  | 'power' | 'batteries' | 'navigation' | 'imaging' | 'payload';

export type Rotation = 'CW' | 'CCW';
export type QuarterTurn = 0 | 90 | 180 | 270;
export type Triple = readonly [number, number, number];

/** Electrical role of a solder pad. */
export type PadNet =
  | 'VBAT' | 'GND' | '5V' | '12V'
  | 'MOTOR_OUT' | 'ESC_SIG' | 'PHASE_OUT' | 'PHASE_IN'
  | 'UART_TX' | 'UART_RX' | 'SDA' | 'SCL' | 'SPI'
  | 'VID_IN' | 'VID_OUT' | 'CURR_OUT' | 'CURR_IN'
  | 'PWM_OUT' | 'PWM_IN' | 'LED_OUT' | 'LED_IN' | 'BUZ_OUT' | 'BUZ_IN' | 'RF';

export interface PadSpec {
  readonly id: string;
  readonly net: PadNet;
  /** Position in the component's local frame, metres. */
  readonly pos: Triple;
}

/** Primitive solid used for mass, inertia and the parallel axis theorem. Axis of cylinders is local y. */
export type Solid =
  | { readonly shape: 'box'; readonly size: Triple; readonly at: Triple; readonly massFrac: number; readonly yaw?: number }
  | { readonly shape: 'cylinder'; readonly radius: number; readonly height: number; readonly at: Triple; readonly massFrac: number }
  | { readonly shape: 'sphere'; readonly radius: number; readonly at: Triple; readonly massFrac: number };

export interface SupplySpec {
  /** Any one live pad is enough. */
  readonly pads: readonly string[];
  readonly gnd: readonly string[];
  readonly minV: number;
  readonly maxV: number;
  readonly currentA: number;
}

/** Regulated output that is live whenever `inPads` sit on a healthy input net. */
export interface RegulatorSpec {
  readonly inPads: readonly string[];
  readonly gnd: readonly string[];
  readonly outPads: readonly string[];
  readonly volts: 5 | 12;
  readonly dropoutV: number;
}

export interface ComponentBase {
  readonly id: string;
  readonly name: string;
  readonly group: CatalogGroup;
  readonly massG: number;
  /** Bounding box (x, y, z) in metres; the local origin is the centre of the mounting face, y up. */
  readonly size: Triple;
  readonly solids: readonly Solid[];
  readonly pads: readonly PadSpec[];
  /** Pads that are one piece of copper inside the part. */
  readonly bonds: readonly (readonly string[])[];
  readonly supply?: SupplySpec;
  readonly regulators?: readonly RegulatorSpec[];
  readonly summary: Text;
}

export type PropHub = 'T-mount 1.5' | 'M5';
export type StackPattern = '20x20' | '30.5x30.5';

export interface MotorSpec extends ComponentBase {
  readonly kind: 'motor';
  readonly kv: number;
  readonly windingResistanceOhm: number;
  /** Effective commutation inductance: extra voltage drop of L·Ω·I at speed Ω (rad/s). Lossless, but it caps the RPM. */
  readonly commutationInductanceH: number;
  readonly noLoadCurrentA: number;
  readonly maxCurrentA: number;
  readonly rotorInertia: number;
  readonly motorTimeConstantS: number;
  /** Propeller inertia the time constant was measured with. */
  readonly refPropInertia: number;
  readonly statorDiameterMm: number;
  readonly statorHeightMm: number;
  readonly hub: PropHub;
  readonly minCells: number;
  readonly maxCells: number;
  readonly bellColor: number;
}

export interface PropSpec extends ComponentBase {
  readonly kind: 'prop';
  readonly diameterM: number;
  readonly pitchInch: number;
  readonly bladeCount: number;
  readonly thrustCoeff: number;
  readonly torqueCoeff: number;
  readonly durabilityN: number;
  readonly inertia: number;
  readonly hub: PropHub;
  /** Root chord, tip chord (m) and tip shape drive the procedural blade. */
  readonly chord: readonly [number, number];
  readonly tip: 'square' | 'swept' | 'rounded';
  readonly color: number;
}

export interface EscSpec extends ComponentBase {
  readonly kind: 'esc';
  readonly channels: 1 | 4;
  readonly continuousCurrentA: number;
  readonly burstCurrentA: number;
  readonly onResistanceOhm: number;
  /** J/K per channel. */
  readonly thermalMass: number;
  /** W/K per channel in still air. */
  readonly coolingCoeff: number;
  readonly protocol: 'PWM' | 'DShot600';
  readonly maxCells: number;
  readonly pattern: StackPattern | 'arm';
  readonly hasCurrentSensor: boolean;
}

export interface FcSpec extends ComponentBase {
  readonly kind: 'fc';
  readonly model: 'F405' | 'F722' | 'H743';
  readonly loopHz: 500 | 1000;
  readonly motorPins: number;
  readonly uarts: number;
  readonly hasI2c: boolean;
  readonly hasSpi: boolean;
  readonly hasOsd: boolean;
  readonly hasBaro: boolean;
  readonly imuCount: 1 | 2;
  /** One-sigma white noise after on-chip filtering: rad/s and m/s². */
  readonly gyroNoise: number;
  readonly accelNoise: number;
  readonly watchdogMs: number;
  readonly pattern: StackPattern;
}

export interface PdbSpec extends ComponentBase {
  readonly kind: 'pdb';
  readonly maxCurrentA: number;
  readonly pattern: StackPattern;
}

export interface RxSpec extends ComponentBase {
  readonly kind: 'rx';
  readonly link: 'ELRS' | 'CRSF';
  readonly latencyMs: number;
  /** Range at which RSSI reaches zero with clear line of sight, metres. */
  readonly rangeM: number;
  /** RSSI fraction lost when the path is blocked by buildings. */
  readonly obstructionLoss: number;
}

export interface BatterySpec extends ComponentBase {
  readonly kind: 'battery';
  readonly chemistry: 'LiPo' | 'LiIon';
  readonly cells: number;
  readonly nominalV: number;
  readonly capacityMah: number;
  readonly cRating: number;
  readonly internalResistanceOhm: number;
  readonly labelColor: number;
}

export interface GpsSpec extends ComponentBase {
  readonly kind: 'gps';
  readonly rateHz: number;
  readonly latencyS: number;
  readonly openSkySigmaM: number;
}

export interface BaroSpec extends ComponentBase {
  readonly kind: 'baro';
  readonly noiseM: number;
}

export interface FlowSpec extends ComponentBase {
  readonly kind: 'flow';
  readonly maxFlowHeightM: number;
  readonly maxRangeM: number;
}

export interface LidarSpec extends ComponentBase {
  readonly kind: 'lidar';
  readonly maxRangeM: number;
  readonly rangeNoiseM: number;
  readonly scanHz: number;
  readonly azimuthOptions: readonly number[];
  readonly elevationsDeg: readonly number[];
}

export interface SonarSpec extends ComponentBase {
  readonly kind: 'sonar';
  readonly maxRangeM: number;
}

export interface CameraSpec extends ComponentBase {
  readonly kind: 'camera';
  readonly fovDeg: number;
  readonly latencyMs: number;
  readonly analog: boolean;
  readonly gimbal: boolean;
  readonly maxTiltDeg: number;
}

export interface VtxSpec extends ComponentBase {
  readonly kind: 'vtx';
  readonly powerLevelsMw: readonly number[];
}

export interface AntennaSpec extends ComponentBase {
  readonly kind: 'antenna';
  readonly gainDbi: number;
  readonly style: 'pagoda' | 'stubby';
}

export interface CargoSpec extends ComponentBase {
  readonly kind: 'cargo';
  readonly payloadMassG: number;
}

export interface LedSpec extends ComponentBase {
  readonly kind: 'led';
  readonly leds: number;
}

export interface BuzzerSpec extends ComponentBase {
  readonly kind: 'buzzer';
}

/** Rectangular carbon plate centred at (0, y, z). */
export interface PlateSpec {
  readonly w: number;
  readonly d: number;
  readonly y: number;
  readonly t: number;
  readonly z: number;
}

export interface ArmSpec {
  /** Motor centre (x, z). */
  readonly tip: readonly [number, number];
  readonly root: readonly [number, number];
  readonly width: number;
  readonly thickness: number;
}

export interface SocketSpec {
  readonly id: string;
  readonly accepts: Exclude<ComponentKind, 'frame'>;
  readonly label: string;
  readonly position: Triple;
  /** Mounted upside down (belly mounts). */
  readonly inverted?: boolean;
  /** Extra yaw of the mount, radians counter-clockwise from above. */
  readonly yaw?: number;
  readonly explode: Triple;
  readonly motorIndex?: number;
  /** Half travel along z in metres for rail mounts. */
  readonly slide?: number;
  /** Largest part footprint (x, y, z) that fits without a warning. */
  readonly clearance?: Triple;
}

export interface FrameSpec extends ComponentBase {
  readonly kind: 'frame';
  readonly layout: 'quad' | 'hex';
  readonly wheelbaseMm: number;
  readonly maxPropInch: number;
  readonly arms: readonly ArmSpec[];
  /** Arm plane height (centre) in body axes. */
  readonly armY: number;
  readonly bottomPlate: PlateSpec;
  readonly topPlate: PlateSpec;
  readonly standoffs: readonly (readonly [number, number])[];
  readonly duct?: { readonly radius: number; readonly height: number; readonly y: number; readonly thrustGain: number };
  readonly stackPatterns: readonly StackPattern[];
  readonly dragCdA: Triple;
  /** Impact force one arm tip survives, newtons. */
  readonly armStrengthN: number;
  readonly payloadLimitG: number;
  readonly sockets: readonly SocketSpec[];
  readonly style: 'cinewhoop' | 'truex' | 'deadcat' | 'hframe' | 'hex';
}

export type ComponentSpec =
  | FrameSpec | MotorSpec | PropSpec | EscSpec | FcSpec | PdbSpec | RxSpec | BatterySpec
  | GpsSpec | BaroSpec | FlowSpec | LidarSpec | SonarSpec
  | CameraSpec | VtxSpec | AntennaSpec | CargoSpec | LedSpec | BuzzerSpec;

export type SpecOf<K extends ComponentKind> = Extract<ComponentSpec, { kind: K }>;

export const triple = (t: Triple): V3 => ({ x: t[0], y: t[1], z: t[2] });
