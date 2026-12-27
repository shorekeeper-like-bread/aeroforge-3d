import type { ComponentKind, ComponentSpec, PadNet } from '../engine/catalog/types.ts';
import { getComponent, getFrame } from '../engine/catalog/registry.ts';
import type { DroneBuild, PadRef, Wire } from '../engine/workbench/build.ts';
import { findPart, getSocket } from '../engine/workbench/build.ts';

const n1 = (x: number): string => x.toLocaleString('en', { maximumFractionDigits: 1 });

/** Key figures of a component, the most telling first. */
export const specRows = (s: ComponentSpec): readonly (readonly [string, string])[] => {
  const mass = ['Mass', `${n1(s.massG)} g`] as const;
  switch (s.kind) {
    case 'frame':
      return [['Wheelbase', `${s.wheelbaseMm} mm`], ['Props up to', `${s.maxPropInch}"`], ['Arms', String(s.arms.length)], ['Stack', s.stackPatterns.join(', ')], ['Payload limit', `${s.payloadLimitG} g`], mass];
    case 'motor':
      return [['Speed constant', `${s.kv} KV`], ['Peak current', `${s.maxCurrentA} A`], ['Winding', `${(s.windingResistanceOhm * 1000).toFixed(0)} mΩ`], ['Stator', `${s.statorDiameterMm} × ${s.statorHeightMm} mm`], ['Cells', `${s.minCells}S to ${s.maxCells}S`], ['Shaft', s.hub], mass];
    case 'prop':
      return [['Diameter', `${n1(s.diameterM * 1000)} mm`], ['Pitch', `${s.pitchInch}"`], ['Blades', String(s.bladeCount)], ['kT', s.thrustCoeff.toFixed(4)], ['kQ', s.torqueCoeff.toFixed(5)], ['Hub', s.hub], ['Breaks at', `${s.durabilityN} N`], mass];
    case 'esc':
      return [['Continuous', `${s.continuousCurrentA} A`], ['Burst', `${s.burstCurrentA} A`], ['Channels', String(s.channels)], ['Protocol', s.protocol], ['Battery', `up to ${s.maxCells}S`], ['Mount', s.pattern === 'arm' ? 'Arm' : `${s.pattern} mm`], ['Current sensor', s.hasCurrentSensor ? 'Yes' : 'No'], mass];
    case 'fc':
      return [['Loop rate', `${s.loopHz} Hz`], ['Motor pins', String(s.motorPins)], ['UARTs', String(s.uarts)], ['IMUs', String(s.imuCount)], ['Watchdog', `${s.watchdogMs} ms`], ['Buses', [s.hasI2c && 'I²C', s.hasSpi && 'SPI'].filter(Boolean).join(', ') || 'None'], ['OSD chip', s.hasOsd ? 'Yes' : 'No'], ['Barometer', s.hasBaro ? 'Yes' : 'No'], mass];
    case 'pdb':
      return [['Rated', `${s.maxCurrentA} A`], ['Outputs', '5 V and 12 V'], ['Mount', `${s.pattern} mm`], mass];
    case 'rx':
      return [['Link', s.link], ['Latency', `${s.latencyMs} ms`], ['Range', `${n1(s.rangeM / 1000)} km`], mass];
    case 'battery':
      return [['Pack', `${s.cells}S ${s.chemistry}`], ['Capacity', `${s.capacityMah} mAh`], ['Discharge', `${s.cRating}C`], ['Nominal', `${n1(s.nominalV)} V`], ['Resistance', `${(s.internalResistanceOhm * 1000).toFixed(1)} mΩ`], mass];
    case 'gps':
      return [['Rate', `${s.rateHz} Hz`], ['Delay', `${(s.latencyS * 1000).toFixed(0)} ms`], ['Open sky', `±${s.openSkySigmaM} m`], mass];
    case 'baro':
      return [['Noise', `±${(s.noiseM * 100).toFixed(0)} cm`], mass];
    case 'flow':
      return [['Range finder', `${s.maxRangeM} m`], ['Flow works to', `${s.maxFlowHeightM} m`], mass];
    case 'lidar':
      return [['Range', `${s.maxRangeM} m`], ['Scan', `${s.scanHz} Hz`], ['Rings', String(s.elevationsDeg.length)], ['Noise', `±${(s.rangeNoiseM * 100).toFixed(0)} cm`], mass];
    case 'sonar':
      return [['Range', `${s.maxRangeM} m`], ['Heads', '4'], mass];
    case 'camera':
      return [['Field of view', `${s.fovDeg}°`], ['Latency', `${s.latencyMs} ms`], ['Video', s.analog ? 'Analog' : 'Digital'], ['Mount', s.gimbal ? '2-axis gimbal' : `Tilt to ${s.maxTiltDeg}°`], mass];
    case 'vtx':
      return [['Power', `${s.powerLevelsMw[0]} to ${s.powerLevelsMw.at(-1)} mW`], mass];
    case 'antenna':
      return [['Gain', `${s.gainDbi} dBi`], ['Style', s.style === 'pagoda' ? 'RHCP pagoda' : 'RHCP stubby'], mass];
    case 'cargo':
      return [['Parcel', `${s.payloadMassG} g`], ['Release', 'Electromagnet'], mass];
    case 'led':
      return [['LEDs', String(s.leds)], mass];
    case 'buzzer':
      return [mass];
  }
};

/** Two figures for the catalog card. */
export const cardLine = (s: ComponentSpec): string => {
  const mass = `${n1(s.massG)} g`;
  switch (s.kind) {
    case 'frame': return `${s.wheelbaseMm} mm · ${mass}`;
    case 'motor': return `${s.kv} KV · ${s.maxCurrentA} A`;
    case 'prop': return `${s.bladeCount} blades · ${s.hub}`;
    case 'esc': return `${s.continuousCurrentA}/${s.burstCurrentA} A · ${s.protocol}`;
    case 'fc': return `${s.motorPins} pins · ${s.uarts} UART · ${s.loopHz} Hz`;
    case 'rx': return `${n1(s.rangeM / 1000)} km · ${s.latencyMs} ms`;
    case 'battery': return `${s.capacityMah} mAh · ${mass}`;
    case 'lidar': case 'sonar': case 'flow': return `${s.maxRangeM} m · ${mass}`;
    case 'camera': return `${s.fovDeg}° · ${s.latencyMs} ms`;
    default: return mass;
  }
};

const KIND: Record<ComponentKind, string> = {
  frame: 'Frame', motor: 'Motor', prop: 'Propeller', esc: 'ESC', fc: 'Flight controller', pdb: 'Power board', rx: 'Receiver', battery: 'Battery', gps: 'GPS and compass',
  baro: 'Barometer', flow: 'Flow sensor', lidar: 'LiDAR', sonar: 'Proximity ring', camera: 'Camera', vtx: 'Video transmitter', antenna: 'Antenna', cargo: 'Cargo pod', led: 'LED strip', buzzer: 'Buzzer',
};

export const kindName = (k: ComponentKind): string => KIND[k];

/** Short name used in wire lists: M1, FC, ESC. */
export const shortName = (socketId: string): string => {
  const [head, n] = socketId.split(':');
  switch (head) {
    case 'motor': return `Motor ${n}`;
    case 'prop': return `Prop ${n}`;
    case 'esc': return n === 'stack' ? 'ESC' : `ESC ${n}`;
    case 'fc': return 'FC';
    case 'pdb': return 'PDB';
    case 'rx': return 'Receiver';
    case 'vtx': return 'VTX';
    case 'gps': return 'GPS';
    case 'lidar': return 'LiDAR';
    case 'led': return 'LEDs';
    default: return head!.charAt(0).toUpperCase() + head!.slice(1);
  }
};

export const mountLabel = (build: DroneBuild, socketId: string): string => getSocket(getFrame(build.frameId), socketId).label;

export const partName = (build: DroneBuild, id: string): string => {
  if (id === 'frame') return getFrame(build.frameId).name;
  const part = findPart(build, id);
  return part ? getComponent(part.componentId).name : id;
};

export const padName = (r: PadRef): string => `${shortName(r.part)} ${r.pad}`;

export const wireName = (w: Wire): string => `${padName(w.a)} to ${padName(w.b)}`;

const NET: Record<PadNet, string> = {
  VBAT: 'battery voltage', GND: 'ground', '5V': '5 V', '12V': '12 V', MOTOR_OUT: 'motor signal out', ESC_SIG: 'motor signal in', PHASE_OUT: 'motor phases out', PHASE_IN: 'motor phases in',
  UART_TX: 'UART transmit', UART_RX: 'UART receive', SDA: 'I²C data', SCL: 'I²C clock', SPI: 'SPI bus', VID_IN: 'video in', VID_OUT: 'video out', CURR_OUT: 'current sensor out',
  CURR_IN: 'current sensor in', PWM_OUT: 'servo out', PWM_IN: 'servo in', LED_OUT: 'LED data out', LED_IN: 'LED data in', BUZ_OUT: 'buzzer out', BUZ_IN: 'buzzer in', RF: 'antenna',
};

export const netName = (n: PadNet): string => NET[n];
