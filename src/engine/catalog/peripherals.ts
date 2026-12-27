import type {
  AntennaSpec, BaroSpec, BuzzerSpec, CameraSpec, CargoSpec, FlowSpec, GpsSpec, LedSpec, LidarSpec, PadNet, SonarSpec, SupplySpec, VtxSpec,
} from './types.ts';
import { boxSolid, cylinderSolid, padRow } from './builders.ts';

const V5: SupplySpec = { pads: ['5V'], gnd: ['GND'], minV: 4.3, maxV: 5.7, currentA: 0.05 };
const P5: readonly (readonly [string, PadNet])[] = [['5V', '5V'], ['GND', 'GND']];
const I2C: readonly (readonly [string, PadNet])[] = [['SDA', 'SDA'], ['SCL', 'SCL']];
const UART: readonly (readonly [string, PadNet])[] = [['TX', 'UART_TX'], ['RX', 'UART_RX']];

export const NAVIGATION: readonly (GpsSpec | BaroSpec | FlowSpec | LidarSpec | SonarSpec)[] = [
  {
    kind: 'gps', group: 'navigation', id: 'gps-m10', name: 'M10 GPS + QMC5883L Compass Mast', massG: 11.5,
    summary: 'Mast keeps the compass away from battery wires. Position degrades between tall buildings.',
    size: [0.021, 0.07, 0.021],
    solids: [
      { shape: 'cylinder', radius: 0.002, height: 0.06, at: [0, 0.03, 0], massFrac: 0.22 },
      { shape: 'box', size: [0.021, 0.0085, 0.021], at: [0, 0.065, 0], massFrac: 0.78 },
    ],
    pads: padRow([...P5, ...UART, ...I2C], [-0.0075, 0.002, 0.006], [0.0075, 0.002, 0.006]), bonds: [], supply: V5,
    rateHz: 10, latencyS: 0.12, openSkySigmaM: 0.35,
  },
  {
    kind: 'baro', group: 'navigation', id: 'baro-dps368', name: 'External High-Precision Barometer', massG: 1.2,
    summary: 'Foam-covered DPS368 on I²C, a quarter of the noise of the on-board sensors.',
    size: [0.0125, 0.0042, 0.0125], solids: boxSolid([0.0125, 0.0042, 0.0125]), pads: padRow([...P5, ...I2C], [-0.0045, 0.0014, 0.0052], [0.0045, 0.0014, 0.0052]), bonds: [], supply: { ...V5, currentA: 0.003 },
    noiseM: 0.03,
  },
  {
    kind: 'flow', group: 'navigation', id: 'flow-pmw3901', name: 'PMW3901 Optical Flow + Downward ToF Rangefinder', massG: 2.9,
    summary: 'Measures ground motion and height near the ground. UART, or SPI on the H743.',
    size: [0.019, 0.0072, 0.029], solids: boxSolid([0.019, 0.0072, 0.029]), pads: padRow([...P5, ['TX', 'UART_TX'], ['SPI', 'SPI']], [-0.006, 0.0016, 0.0128], [0.006, 0.0016, 0.0128]), bonds: [], supply: V5,
    maxFlowHeightM: 14, maxRangeM: 8,
  },
  {
    kind: 'lidar', group: 'navigation', id: 'lidar-ss360', name: '360° Solid-State 3D LiDAR Scanner', massG: 79,
    summary: 'Configurable ray grid over 360° in five elevation rings, 60 m range, 20 scans per second.',
    size: [0.052, 0.047, 0.052], solids: cylinderSolid(0.026, 0.047),
    pads: padRow([['VBAT', 'VBAT'], ['GND', 'GND'], ...UART], [-0.009, 0.004, 0.0262], [0.009, 0.004, 0.0262]), bonds: [], supply: { pads: ['VBAT'], gnd: ['GND'], minV: 8.5, maxV: 27, currentA: 0.42 },
    maxRangeM: 60, rangeNoiseM: 0.03, scanHz: 20, azimuthOptions: [24, 36, 48, 72], elevationsDeg: [-30, -12, 0, 12, 30],
  },
  {
    kind: 'sonar', group: 'navigation', id: 'sonar-quad', name: '4-Way Ultrasonic Proximity Array', massG: 26,
    summary: 'Four short-range sonars on I²C: front, right, back and left up to 4.5 m.',
    size: [0.05, 0.016, 0.05], solids: boxSolid([0.05, 0.016, 0.05]), pads: padRow([...P5, ...I2C], [-0.0045, 0.0026, 0.012], [0.0045, 0.0026, 0.012]), bonds: [], supply: V5,
    maxRangeM: 4.5,
  },
];

const CAM: readonly [number, number, number] = [0.019, 0.0198, 0.021];
const CAM4K: readonly [number, number, number] = [0.0225, 0.0225, 0.027];

export const IMAGING: readonly (CameraSpec | VtxSpec | AntennaSpec)[] = [
  {
    kind: 'camera', group: 'imaging', id: 'cam-analog', name: 'Analog Low-Latency FPV Camera', massG: 5.8,
    summary: '4 ms glass to glass. Noisy picture that breaks up instead of freezing.',
    size: CAM, solids: boxSolid(CAM), pads: padRow([...P5, ['VID', 'VID_OUT']], [-0.004, 0.009, 0.0105], [0.004, 0.009, 0.0105]), bonds: [], supply: { ...V5, maxV: 17, currentA: 0.12 },
    fovDeg: 118, latencyMs: 4, analog: true, gimbal: false, maxTiltDeg: 60,
  },
  {
    kind: 'camera', group: 'imaging', id: 'cam-4k', name: '4K Wide-Angle Digital FPV Camera', massG: 19.5,
    summary: 'Clean wide image at 28 ms latency. Needs battery voltage.',
    size: CAM4K, solids: boxSolid(CAM4K), pads: padRow([['VBAT', 'VBAT'], ['GND', 'GND'], ['VID', 'VID_OUT']], [-0.005, 0.01, 0.0135], [0.005, 0.01, 0.0135]), bonds: [], supply: { pads: ['VBAT'], gnd: ['GND'], minV: 7.4, maxV: 27, currentA: 0.35 },
    fovDeg: 104, latencyMs: 28, analog: false, gimbal: false, maxTiltDeg: 60,
  },
  {
    kind: 'camera', group: 'imaging', id: 'cam-gimbal', name: '2-Axis Motorized Gimbal Camera', massG: 64,
    summary: 'Pitch and roll stabilised camera steered by api.setGimbal(). Runs from 12 V or battery.',
    size: [0.044, 0.05, 0.05],
    solids: [
      { shape: 'box', size: [0.036, 0.012, 0.03], at: [0, 0.006, 0.006], massFrac: 0.35 },
      { shape: 'sphere', radius: 0.0165, at: [0, 0.022, -0.012], massFrac: 0.65 },
    ],
    pads: padRow([['VBAT', 'VBAT'], ['GND', 'GND'], ['VID', 'VID_OUT'], ['GIM', 'PWM_IN']], [-0.006, 0.006, 0.0212], [0.006, 0.006, 0.0212]), bonds: [], supply: { pads: ['VBAT'], gnd: ['GND'], minV: 10.5, maxV: 27, currentA: 0.3 },
    fovDeg: 78, latencyMs: 35, analog: false, gimbal: true, maxTiltDeg: 0,
  },
  {
    kind: 'vtx', group: 'imaging', id: 'vtx-1w', name: 'VTX 25–1000mW', massG: 9.2,
    summary: 'Adjustable 5.8 GHz transmitter. Without an antenna the output stage overheats.',
    size: [0.03, 0.0058, 0.03], solids: boxSolid([0.03, 0.0058, 0.03]),
    pads: [...padRow([['VBAT', 'VBAT'], ['GND', 'GND'], ['VID', 'VID_IN']], [-0.006, 0.0022, -0.0136], [0.006, 0.0022, -0.0136]), { id: 'RF', net: 'RF', pos: [0, 0.003, 0.0142] }], bonds: [],
    supply: { pads: ['VBAT'], gnd: ['GND'], minV: 7, maxV: 27, currentA: 0.32 }, powerLevelsMw: [25, 200, 500, 1000],
  },
  {
    kind: 'antenna', group: 'imaging', id: 'ant-pagoda', name: 'RHCP Pagoda Antenna', massG: 6.1, style: 'pagoda', gainDbi: 1.9,
    summary: 'Circular polarisation rejects reflections off buildings. Tall and fragile.',
    size: [0.021, 0.064, 0.021],
    solids: [
      { shape: 'cylinder', radius: 0.0016, height: 0.052, at: [0, 0.026, 0], massFrac: 0.45 },
      { shape: 'cylinder', radius: 0.0105, height: 0.011, at: [0, 0.057, 0], massFrac: 0.55 },
    ],
    pads: [{ id: 'RF', net: 'RF', pos: [0, 0.001, 0] }], bonds: [],
  },
  {
    kind: 'antenna', group: 'imaging', id: 'ant-stubby', name: 'Stubby Whip Antenna', massG: 2.1, style: 'stubby', gainDbi: 0.6,
    summary: 'Short and crash proof, with weaker range.',
    size: [0.0085, 0.029, 0.0085], solids: cylinderSolid(0.0042, 0.029), pads: [{ id: 'RF', net: 'RF', pos: [0, 0.001, 0] }], bonds: [],
  },
];

const CARGO_MODULE_G = 38;
const CARGO_PAYLOAD_G = 400;

export const PAYLOADS: readonly (CargoSpec | LedSpec | BuzzerSpec)[] = [
  {
    kind: 'cargo', group: 'payload', id: 'cargo-magnet', name: 'Electromagnetic Cargo Drop Pod', massG: CARGO_MODULE_G + CARGO_PAYLOAD_G, payloadMassG: CARGO_PAYLOAD_G,
    summary: 'Holds a 400 g parcel under the belly. api.releasePayload() lets it go and shifts the centre of mass.',
    size: [0.078, 0.068, 0.098],
    // Order matters: the parcel is the last solid and disappears after release.
    solids: [
      { shape: 'box', size: [0.046, 0.013, 0.05], at: [0, 0.0065, 0], massFrac: CARGO_MODULE_G / (CARGO_MODULE_G + CARGO_PAYLOAD_G) },
      { shape: 'box', size: [0.078, 0.055, 0.098], at: [0, 0.0405, 0], massFrac: CARGO_PAYLOAD_G / (CARGO_MODULE_G + CARGO_PAYLOAD_G) },
    ],
    pads: padRow([...P5, ['REL', 'PWM_IN']], [-0.006, 0.006, 0.0252], [0.006, 0.006, 0.0252]), bonds: [], supply: { ...V5, currentA: 0.25 },
  },
  {
    kind: 'led', group: 'payload', id: 'led-rgb', name: 'Programmable RGB Status LED Strip', massG: 3.8, leds: 8,
    summary: 'Eight WS2812 LEDs driven by api.setLed().',
    size: [0.052, 0.0028, 0.0085], solids: boxSolid([0.052, 0.0028, 0.0085]), pads: padRow([...P5, ['DIN', 'LED_IN']], [-0.024, 0.0018, 0], [-0.016, 0.0018, 0]), bonds: [], supply: { ...V5, currentA: 0.2 },
  },
  {
    kind: 'buzzer', group: 'payload', id: 'buzzer-piezo', name: 'Lost-Model Piezo Buzzer', massG: 2.4,
    summary: '100 dB beeper. Sounds on low voltage, lost link and from api.setBuzzer().',
    size: [0.0095, 0.0072, 0.0095], solids: cylinderSolid(0.0047, 0.0072), pads: padRow([['5V', '5V'], ['BZ-', 'BUZ_IN']], [-0.002, 0.0005, 0.0046], [0.002, 0.0005, 0.0046]), bonds: [],
  },
];
