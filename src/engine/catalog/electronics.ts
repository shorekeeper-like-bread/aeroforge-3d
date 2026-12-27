import type { BatterySpec, FcSpec, PadNet, PadSpec, PdbSpec, RxSpec, SupplySpec, Triple } from './types.ts';
import { boxSolid, padRow } from './builders.ts';

const BOARD: Triple = [0.036, 0.0078, 0.036];
const EDGE = 0.0158;
const RUN = 0.0112;
const TOP = 0.0019;

type Pads = readonly (readonly [string, PadNet])[];

const boardPads = (front: Pads, right: Pads, rear: Pads, left: Pads): PadSpec[] => [
  ...padRow(front, [-RUN, TOP, -EDGE], [RUN, TOP, -EDGE]),
  ...padRow(right, [EDGE, TOP, -RUN], [EDGE, TOP, RUN]),
  ...padRow(rear, [RUN, TOP, EDGE], [-RUN, TOP, EDGE]),
  ...padRow(left, [-EDGE, TOP, RUN], [-EDGE, TOP, -RUN]),
];

const motorPads = (n: number): Pads => Array.from({ length: n }, (_, i) => [`M${i + 1}`, 'MOTOR_OUT'] as const);
const uart = (n: number): Pads => [[`TX${n}`, 'UART_TX'], [`RX${n}`, 'UART_RX']];

const fcBase = { kind: 'fc', group: 'controllers', size: BOARD, solids: boxSolid(BOARD) } as const;

export const CONTROLLERS: readonly FcSpec[] = [
  {
    ...fcBase, id: 'fc-f405', name: 'F405 Core FC', model: 'F405', massG: 6.4,
    summary: 'One IMU, four motor pins, three UARTs. No I²C, no OSD chip and no regulator: feed it 5 V.',
    pads: boardPads(
      [...motorPads(4), ['CURR', 'CURR_IN'], ['VBAT', 'VBAT'], ['GND', 'GND']],
      [['5V', '5V'], ['GND_B', 'GND'], ...uart(1), ...uart(2)],
      [...uart(3), ['LED', 'LED_OUT'], ['BUZ', 'BUZ_OUT'], ['S1', 'PWM_OUT'], ['5V_B', '5V'], ['GND_C', 'GND']],
      [],
    ),
    bonds: [['GND', 'GND_B', 'GND_C'], ['5V', '5V_B']],
    supply: { pads: ['5V'], gnd: ['GND'], minV: 4.4, maxV: 5.6, currentA: 0.18 },
    loopHz: 500, motorPins: 4, uarts: 3, hasI2c: false, hasSpi: false, hasOsd: false, hasBaro: false, imuCount: 1,
    gyroNoise: 0.012, accelNoise: 0.16, watchdogMs: 4, pattern: '30.5x30.5',
  },
  {
    ...fcBase, id: 'fc-f722', name: 'F722 Pro FC', model: 'F722', massG: 8.6,
    summary: 'Dual IMU, barometer, six motor pins, five UARTs, I²C and an analog OSD chip.',
    pads: boardPads(
      [...motorPads(6), ['CURR', 'CURR_IN'], ['VBAT', 'VBAT'], ['GND', 'GND']],
      [['5V', '5V'], ['GND_B', 'GND'], ...uart(1), ...uart(2), ...uart(3)],
      [...uart(4), ...uart(5), ['LED', 'LED_OUT'], ['BUZ', 'BUZ_OUT'], ['S1', 'PWM_OUT'], ['S2', 'PWM_OUT']],
      [['SDA', 'SDA'], ['SCL', 'SCL'], ['VIN', 'VID_IN'], ['VOUT', 'VID_OUT'], ['5V_B', '5V'], ['GND_C', 'GND']],
    ),
    bonds: [['GND', 'GND_B', 'GND_C'], ['5V', '5V_B']],
    regulators: [{ inPads: ['VBAT'], gnd: ['GND'], outPads: ['5V'], volts: 5, dropoutV: 1.1 }],
    supply: { pads: ['5V'], gnd: ['GND'], minV: 4.4, maxV: 5.6, currentA: 0.24 },
    loopHz: 500, motorPins: 6, uarts: 5, hasI2c: true, hasSpi: false, hasOsd: true, hasBaro: true, imuCount: 2,
    gyroNoise: 0.0075, accelNoise: 0.1, watchdogMs: 6, pattern: '30.5x30.5',
  },
  {
    ...fcBase, id: 'fc-h743', name: 'H743 Autonomy FC', model: 'H743', massG: 10.2,
    summary: '1 kHz loop, dual low-noise IMU, dual barometer, eight motor pins, six UARTs, I²C, SPI and a large compute budget.',
    pads: boardPads(
      [...motorPads(8), ['CURR', 'CURR_IN'], ['VBAT', 'VBAT'], ['GND', 'GND']],
      [['5V', '5V'], ['GND_B', 'GND'], ...uart(1), ...uart(2), ...uart(3)],
      [...uart(4), ...uart(5), ...uart(6), ['LED', 'LED_OUT'], ['BUZ', 'BUZ_OUT']],
      [['SDA', 'SDA'], ['SCL', 'SCL'], ['SPI', 'SPI'], ['VIN', 'VID_IN'], ['VOUT', 'VID_OUT'], ['S1', 'PWM_OUT'], ['S2', 'PWM_OUT'], ['5V_B', '5V'], ['GND_C', 'GND']],
    ),
    bonds: [['GND', 'GND_B', 'GND_C'], ['5V', '5V_B']],
    regulators: [{ inPads: ['VBAT'], gnd: ['GND'], outPads: ['5V'], volts: 5, dropoutV: 1.1 }],
    supply: { pads: ['5V'], gnd: ['GND'], minV: 4.4, maxV: 5.6, currentA: 0.38 },
    loopHz: 1000, motorPins: 8, uarts: 6, hasI2c: true, hasSpi: true, hasOsd: true, hasBaro: true, imuCount: 2,
    gyroNoise: 0.0045, accelNoise: 0.06, watchdogMs: 12, pattern: '30.5x30.5',
  },
];

const PDB_SIZE: Triple = [0.038, 0.0042, 0.038];
const outputs = (from: number): Pads =>
  [0, 1, 2].flatMap((i) => [[`V${from + i}`, 'VBAT'], [`G${from + i}`, 'GND']] as const);

export const PDBS: readonly PdbSpec[] = [
  {
    kind: 'pdb', group: 'power', id: 'pdb-filtered', name: 'Filtered PDB (5V/12V BEC + Current Sensor)', massG: 9.6,
    summary: 'Six battery outputs, clean 5 V and 12 V rails and a 200 A current sensor.',
    size: PDB_SIZE, solids: boxSolid(PDB_SIZE),
    pads: [
      ...padRow([['5V', '5V'], ['G5V', 'GND'], ['12V', '12V'], ['G12V', 'GND'], ['CURR', 'CURR_OUT']], [-0.0112, TOP, -0.0168], [0.0112, TOP, -0.0168]),
      ...padRow(outputs(1), [-0.0168, TOP, -0.0112], [-0.0168, TOP, 0.0112]),
      ...padRow(outputs(4), [0.0168, TOP, -0.0112], [0.0168, TOP, 0.0112]),
      { id: 'BAT+', net: 'VBAT', pos: [-0.006, TOP, 0.0172] },
      { id: 'BAT-', net: 'GND', pos: [0.006, TOP, 0.0172] },
    ],
    bonds: [['BAT+', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'], ['BAT-', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G5V', 'G12V']],
    regulators: [
      { inPads: ['BAT+'], gnd: ['BAT-'], outPads: ['5V'], volts: 5, dropoutV: 1 },
      { inPads: ['BAT+'], gnd: ['BAT-'], outPads: ['12V'], volts: 12, dropoutV: 0.6 },
    ],
    supply: { pads: ['BAT+'], gnd: ['BAT-'], minV: 7, maxV: 36, currentA: 0.02 },
    maxCurrentA: 200, pattern: '30.5x30.5',
  },
];

const RX_SUPPLY: SupplySpec = { pads: ['5V'], gnd: ['GND'], minV: 4.4, maxV: 8.6, currentA: 0.09 };
const RX_PADS: Pads = [['5V', '5V'], ['GND', 'GND'], ['TX', 'UART_TX'], ['RX', 'UART_RX']];

export const RECEIVERS: readonly RxSpec[] = [
  {
    kind: 'rx', group: 'power', id: 'rx-elrs-24', name: 'ELRS 2.4GHz Low-Latency RX', massG: 1.3, link: 'ELRS',
    summary: '4 ms link latency. Loses more signal behind concrete than 915 MHz.',
    size: [0.011, 0.003, 0.018], solids: boxSolid([0.011, 0.003, 0.018]), pads: padRow(RX_PADS, [-0.0042, 0.0018, -0.0082], [0.0042, 0.0018, -0.0082]), bonds: [],
    supply: RX_SUPPLY, latencyMs: 4, rangeM: 2600, obstructionLoss: 0.42,
  },
  {
    kind: 'rx', group: 'power', id: 'rx-crossfire-915', name: 'TBS Crossfire 915MHz Long-Range RX', massG: 3.1, link: 'CRSF',
    summary: '18 ms link latency, but the long wavelength bends around buildings.',
    size: [0.0135, 0.004, 0.0225], solids: boxSolid([0.0135, 0.004, 0.0225]), pads: padRow(RX_PADS, [-0.005, 0.0022, -0.0104], [0.005, 0.0022, -0.0104]), bonds: [],
    supply: RX_SUPPLY, latencyMs: 18, rangeM: 9000, obstructionLoss: 0.15,
  },
];

type BatteryInput = Pick<BatterySpec, 'id' | 'name' | 'summary' | 'massG' | 'chemistry' | 'cells' | 'nominalV' | 'capacityMah' | 'cRating' | 'internalResistanceOhm' | 'size' | 'labelColor'>;

/** Centre of the XT60 plug's rear face. Long packs reach past the GPS mast, so their plug sits beside the centre line. */
export const plugFace = ([w, h, d]: Triple): Triple => [d > 0.12 ? w * 0.3 : 0, h * 0.62, d / 2 + 0.0175];

const battery = (b: BatteryInput): BatterySpec => {
  const [x, y, z] = plugFace(b.size);
  return {
    ...b,
    kind: 'battery',
    group: 'batteries',
    solids: boxSolid(b.size),
    pads: [
      { id: 'BAT+', net: 'VBAT', pos: [x - 0.0036, y, z] },
      { id: 'BAT-', net: 'GND', pos: [x + 0.0036, y, z] },
    ],
    bonds: [],
  };
};

export const BATTERIES: readonly BatterySpec[] = [
  battery({
    id: 'bat-3s-1500', name: '3S 11.1V 1500mAh 75C LiPo', summary: 'Light and mild. Good for micro ducts, short on punch.',
    massG: 132, chemistry: 'LiPo', cells: 3, nominalV: 11.1, capacityMah: 1500, cRating: 75, internalResistanceOhm: 0.0165, size: [0.035, 0.0235, 0.074], labelColor: 0x2f74c0,
  }),
  battery({
    id: 'bat-4s-1550', name: '4S 14.8V 1550mAh 100C LiPo', summary: 'Classic 5 inch pack and the upper limit for the 3 inch ducted frame.',
    massG: 184, chemistry: 'LiPo', cells: 4, nominalV: 14.8, capacityMah: 1550, cRating: 100, internalResistanceOhm: 0.0148, size: [0.037, 0.0315, 0.076], labelColor: 0xd0452f,
  }),
  battery({
    id: 'bat-6s-1300', name: '6S 22.2V 1300mAh 120C Racing LiPo', summary: 'High voltage and very low resistance: barely sags on a punch-out.',
    massG: 214, chemistry: 'LiPo', cells: 6, nominalV: 22.2, capacityMah: 1300, cRating: 120, internalResistanceOhm: 0.0192, size: [0.038, 0.0455, 0.077], labelColor: 0xe0a21b,
  }),
  battery({
    id: 'bat-6s-4000-liion', name: '6S 21.6V 4000mAh Li-Ion Endurance', summary: '21700 cells. Long hover time, deep sag above 35 A.',
    massG: 438, chemistry: 'LiIon', cells: 6, nominalV: 21.6, capacityMah: 4000, cRating: 11, internalResistanceOhm: 0.082, size: [0.0645, 0.0225, 0.146], labelColor: 0x3f9d6b,
  }),
  battery({
    id: 'bat-6s-6000', name: '6S 22.2V 6000mAh Heavy-Lift', summary: 'Brick for heavy-lift frames. Large mass far above the arms.',
    massG: 792, chemistry: 'LiPo', cells: 6, nominalV: 22.2, capacityMah: 6000, cRating: 45, internalResistanceOhm: 0.0105, size: [0.049, 0.055, 0.156], labelColor: 0x7b5bb5,
  }),
];
