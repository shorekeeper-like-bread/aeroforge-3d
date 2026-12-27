import type { EscSpec, MotorSpec, PropSpec, Triple } from './types.ts';
import { INCH } from '../math/index.ts';
import { cylinderSolid, padRow, boxSolid } from './builders.ts';

type MotorInput = Omit<MotorSpec, 'kind' | 'group' | 'size' | 'solids' | 'pads' | 'bonds'> & { radius: number; height: number };

const motor = ({ radius, height, ...m }: MotorInput): MotorSpec => ({
  ...m,
  kind: 'motor',
  group: 'motors',
  size: [radius * 2, height, radius * 2],
  solids: cylinderSolid(radius, height),
  pads: [{ id: 'PH', net: 'PHASE_IN', pos: [0, 0.0025, radius] }],
  bonds: [],
});

export const MOTORS: readonly MotorSpec[] = [
  motor({
    id: 'motor-1404-3800', name: '1404 3800KV Micro', summary: 'Light 14 mm stator for 3 inch ducts on 3S or 4S.',
    massG: 9.4, kv: 3800, windingResistanceOhm: 0.17, commutationInductanceH: 7.4e-5, noLoadCurrentA: 0.55, maxCurrentA: 14, rotorInertia: 3.3e-7, motorTimeConstantS: 0.024, refPropInertia: 5e-7,
    statorDiameterMm: 14, statorHeightMm: 4, hub: 'T-mount 1.5', minCells: 2, maxCells: 4, radius: 0.0089, height: 0.0135, bellColor: 0x2d6fd0,
  }),
  motor({
    id: 'motor-2207-1950', name: '2207 1950KV Freestyle', summary: 'The 6S freestyle standard: wide torque band, tolerant of aggressive propellers.',
    massG: 33.2, kv: 1950, windingResistanceOhm: 0.062, commutationInductanceH: 4.1e-5, noLoadCurrentA: 1.3, maxCurrentA: 45, rotorInertia: 2.4e-6, motorTimeConstantS: 0.03, refPropInertia: 3.5e-6,
    statorDiameterMm: 22, statorHeightMm: 7, hub: 'M5', minCells: 4, maxCells: 6, radius: 0.0138, height: 0.0195, bellColor: 0xd8572a,
  }),
  motor({
    id: 'motor-2306-2450', name: '2306 2450KV Racing', summary: 'Short wide stator and high KV: fastest spool, made for 4S. Overheats ESCs on 6S.',
    massG: 31.4, kv: 2450, windingResistanceOhm: 0.049, commutationInductanceH: 1.2e-5, noLoadCurrentA: 1.6, maxCurrentA: 42, rotorInertia: 2.1e-6, motorTimeConstantS: 0.025, refPropInertia: 3.2e-6,
    statorDiameterMm: 23, statorHeightMm: 6, hub: 'M5', minCells: 3, maxCells: 5, radius: 0.0142, height: 0.0182, bellColor: 0xc62f3b,
  }),
  motor({
    id: 'motor-2807-1300', name: '2807 1300KV Long-Range', summary: 'Large stator, low KV. Efficient with 7 inch propellers on 6S.',
    massG: 47.5, kv: 1300, windingResistanceOhm: 0.056, commutationInductanceH: 8e-5, noLoadCurrentA: 1.1, maxCurrentA: 50, rotorInertia: 5.8e-6, motorTimeConstantS: 0.042, refPropInertia: 1.4e-5,
    statorDiameterMm: 28, statorHeightMm: 7, hub: 'M5', minCells: 4, maxCells: 6, radius: 0.017, height: 0.0205, bellColor: 0x5b6470,
  }),
  motor({
    id: 'motor-3115-900', name: '3115 900KV Heavy-Lift', summary: 'Cinema-lifter torque for 8 inch propellers. Heavy and slow to spool.',
    massG: 112, kv: 900, windingResistanceOhm: 0.037, commutationInductanceH: 4.2e-5, noLoadCurrentA: 1.4, maxCurrentA: 62, rotorInertia: 1.7e-5, motorTimeConstantS: 0.058, refPropInertia: 3e-5,
    statorDiameterMm: 31, statorHeightMm: 15, hub: 'M5', minCells: 4, maxCells: 8, radius: 0.0188, height: 0.03, bellColor: 0xb79a4a,
  }),
];

type PropInput = Omit<PropSpec, 'kind' | 'group' | 'size' | 'solids' | 'pads' | 'bonds' | 'inertia' | 'diameterM'> & { diameterInch: number };

const prop = ({ diameterInch, ...p }: PropInput): PropSpec => {
  const D = diameterInch * INCH;
  return {
    ...p,
    kind: 'prop',
    group: 'propellers',
    diameterM: D,
    size: [D, 0.007, D],
    // A cylinder of radius D/√6 has the same axial inertia as a thin rod of length D.
    solids: cylinderSolid(D / Math.sqrt(6), 0.006),
    pads: [],
    bonds: [],
    // Blade mass is concentrated towards the hub: 0.62 of the uniform-rod value.
    inertia: ((p.massG / 1000) * D * D * 0.62) / 12,
  };
};

export const PROPS: readonly PropSpec[] = [
  prop({
    id: 'prop-3x3x3', name: '3x3x3 Ducted', summary: 'Square-tipped three blade made to run with a small duct gap.',
    massG: 2.1, diameterInch: 3, pitchInch: 3, bladeCount: 3, thrustCoeff: 0.157, torqueCoeff: 0.0158, durabilityN: 70, hub: 'T-mount 1.5', chord: [0.0105, 0.0092], tip: 'square', color: 0x35c3d6,
  }),
  prop({
    id: 'prop-5x43x3', name: '5x4.3x3 Freestyle Tri-blade', summary: 'The default freestyle propeller: strong grip, moderate current.',
    massG: 4.5, diameterInch: 5, pitchInch: 4.3, bladeCount: 3, thrustCoeff: 0.205, torqueCoeff: 0.0211, durabilityN: 120, hub: 'M5', chord: [0.0125, 0.0088], tip: 'swept', color: 0xe2552b,
  }),
  prop({
    id: 'prop-5x51x2', name: '5x5.1x2 High-Speed Bi-blade', summary: 'Two steep blades. Highest top speed, least low-speed grip.',
    massG: 3.6, diameterInch: 5, pitchInch: 5.1, bladeCount: 2, thrustCoeff: 0.185, torqueCoeff: 0.0181, durabilityN: 105, hub: 'M5', chord: [0.0128, 0.0082], tip: 'swept', color: 0xf1c232,
  }),
  prop({
    id: 'prop-5x35x3', name: '5x3.5x3 Smooth Cine', summary: 'Low pitch and thin tips: quiet, smooth, low current, modest top end.',
    massG: 4.0, diameterInch: 5, pitchInch: 3.5, bladeCount: 3, thrustCoeff: 0.138, torqueCoeff: 0.0123, durabilityN: 110, hub: 'M5', chord: [0.0118, 0.007], tip: 'rounded', color: 0xb9c4cf,
  }),
  prop({
    id: 'prop-7x4x3', name: '7x4x3 Efficiency', summary: 'Large slow disc for long-range cruise.',
    massG: 8.8, diameterInch: 7, pitchInch: 4, bladeCount: 3, thrustCoeff: 0.191, torqueCoeff: 0.0171, durabilityN: 150, hub: 'M5', chord: [0.0165, 0.009], tip: 'swept', color: 0x7a8794,
  }),
  prop({
    id: 'prop-8x45x3', name: '8x4.5x3 Heavy-Lift', summary: 'Stiff glass-filled blades for payload work with 3115 class motors.',
    massG: 14.2, diameterInch: 8, pitchInch: 4.5, bladeCount: 3, thrustCoeff: 0.212, torqueCoeff: 0.0193, durabilityN: 210, hub: 'M5', chord: [0.0195, 0.0112], tip: 'rounded', color: 0x3c434b,
  }),
];

const SINGLE: Triple = [0.0145, 0.0055, 0.032];
const SINGLE_HV: Triple = [0.019, 0.0085, 0.04];

const singlePads = (s: Triple): EscSpec['pads'] => [
  { id: 'VBAT+', net: 'VBAT', pos: [-s[0] * 0.3, s[1] * 0.6, -s[2] / 2] },
  { id: 'GND', net: 'GND', pos: [s[0] * 0.3, s[1] * 0.6, -s[2] / 2] },
  { id: 'S1', net: 'ESC_SIG', pos: [0, s[1], -s[2] * 0.42] },
  { id: 'OUT1', net: 'PHASE_OUT', pos: [0, s[1] * 0.6, s[2] / 2] },
];

const stackPads = (s: Triple, bec: boolean): EscSpec['pads'] => [
  ...padRow(
    [['S1', 'ESC_SIG'], ['S2', 'ESC_SIG'], ['S3', 'ESC_SIG'], ['S4', 'ESC_SIG'], ['CURR', 'CURR_OUT'], ...(bec ? ([['5V', '5V']] as const) : []), ['VBAT_FC', 'VBAT'], ['GND_FC', 'GND']],
    [-0.0115, 0.0026, -s[2] / 2 + 0.002],
    [0.0115, 0.0026, -s[2] / 2 + 0.002],
  ),
  { id: 'VBAT+', net: 'VBAT', pos: [-0.007, 0.0028, s[2] / 2] },
  { id: 'GND', net: 'GND', pos: [0.007, 0.0028, s[2] / 2] },
  // Output corners sit next to the motors they normally feed.
  { id: 'OUT1', net: 'PHASE_OUT', pos: [s[0] / 2, 0.0026, s[2] * 0.26] },
  { id: 'OUT2', net: 'PHASE_OUT', pos: [s[0] / 2, 0.0026, -s[2] * 0.26] },
  { id: 'OUT3', net: 'PHASE_OUT', pos: [-s[0] / 2, 0.0026, s[2] * 0.26] },
  { id: 'OUT4', net: 'PHASE_OUT', pos: [-s[0] / 2, 0.0026, -s[2] * 0.26] },
];

const escSupply = (cells: number, stack: boolean): Pick<EscSpec, 'supply' | 'bonds'> => ({
  supply: { pads: ['VBAT+'], gnd: ['GND'], minV: 7, maxV: cells * 4.35, currentA: 0.04 },
  bonds: stack ? [['VBAT+', 'VBAT_FC'], ['GND', 'GND_FC']] : [],
});

const STACK: Triple = [0.04, 0.006, 0.044];

export const ESCS: readonly EscSpec[] = [
  {
    kind: 'esc', group: 'escs', id: 'esc-35a-arm', name: '35A Individual Single-Arm ESC', summary: 'One per arm. PWM input: slower response and no RPM telemetry.',
    massG: 6.2, size: SINGLE, solids: boxSolid(SINGLE), pads: singlePads(SINGLE), ...escSupply(4, false),
    channels: 1, continuousCurrentA: 35, burstCurrentA: 42, onResistanceOhm: 0.0052, thermalMass: 5.2, coolingCoeff: 0.091, protocol: 'PWM', maxCells: 4, pattern: 'arm', hasCurrentSensor: false,
  },
  {
    kind: 'esc', group: 'escs', id: 'esc-60a-arm', name: '60A High-Current Single ESC', summary: 'Heatsinked single ESC with DShot600 and RPM telemetry. The usual choice for hexacopters.',
    massG: 14.5, size: SINGLE_HV, solids: boxSolid(SINGLE_HV), pads: singlePads(SINGLE_HV), ...escSupply(8, false),
    channels: 1, continuousCurrentA: 60, burstCurrentA: 75, onResistanceOhm: 0.0026, thermalMass: 13, coolingCoeff: 0.134, protocol: 'DShot600', maxCells: 8, pattern: 'arm', hasCurrentSensor: false,
  },
  {
    kind: 'esc', group: 'escs', id: 'esc-45a-4in1', name: '45A 4-in-1 Stack ESC', summary: 'Four channels on one board with current sensor and a 5 V / 2 A regulator.',
    massG: 14.8, size: STACK, solids: boxSolid(STACK), pads: stackPads(STACK, true), ...escSupply(6, true),
    regulators: [{ inPads: ['VBAT+'], gnd: ['GND'], outPads: ['5V'], volts: 5, dropoutV: 1.2 }],
    channels: 4, continuousCurrentA: 45, burstCurrentA: 55, onResistanceOhm: 0.0038, thermalMass: 6.4, coolingCoeff: 0.11, protocol: 'DShot600', maxCells: 6, pattern: '30.5x30.5', hasCurrentSensor: true,
  },
  {
    kind: 'esc', group: 'escs', id: 'esc-65a-4in1', name: '65A 4-in-1 Pro HV ESC', summary: 'Up to 8S with a heat spreader. No regulator: the flight controller needs its own.',
    massG: 23.5, size: [0.043, 0.0078, 0.049], solids: boxSolid([0.043, 0.0078, 0.049]), pads: stackPads([0.043, 0.0078, 0.049], false), ...escSupply(8, true),
    channels: 4, continuousCurrentA: 65, burstCurrentA: 80, onResistanceOhm: 0.0023, thermalMass: 12.5, coolingCoeff: 0.139, protocol: 'DShot600', maxCells: 8, pattern: '30.5x30.5', hasCurrentSensor: true,
  },
];
