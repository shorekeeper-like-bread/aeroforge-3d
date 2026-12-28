import type { ComponentKind, ComponentSpec, PadNet } from '../engine/catalog/types.ts';
import { getComponent, getFrame } from '../engine/catalog/registry.ts';
import type { DroneBuild, PadRef, Wire } from '../engine/workbench/build.ts';
import { findPart, getSocket } from '../engine/workbench/build.ts';
import { grouped, t } from '../i18n/index.ts';

const n1 = (x: number): string => grouped(x, 1);

/** Key figures of a component, the most telling first. */
export const specRows = (s: ComponentSpec): readonly (readonly [string, string])[] => {
  const mass = [t('Mass'), `${n1(s.massG)} g`] as const;
  switch (s.kind) {
    case 'frame':
      return [[t('Wheelbase'), `${s.wheelbaseMm} mm`], [t('Props up to'), `${s.maxPropInch}"`], [t('Arms'), String(s.arms.length)], [t('Stack'), s.stackPatterns.join(', ')], [t('Payload limit'), `${s.payloadLimitG} g`], mass];
    case 'motor':
      return [[t('Speed constant'), `${s.kv} KV`], [t('Peak current'), `${s.maxCurrentA} A`], [t('Winding'), `${(s.windingResistanceOhm * 1000).toFixed(0)} mΩ`], ['Stator', `${s.statorDiameterMm} × ${s.statorHeightMm} mm`], [t('Cells'), t('{min}S to {max}S', { min: s.minCells, max: s.maxCells })], [t('Shaft'), s.hub], mass];
    case 'prop':
      return [[t('Diameter'), `${n1(s.diameterM * 1000)} mm`], [t('Pitch'), `${s.pitchInch}"`], [t('Blades'), String(s.bladeCount)], ['kT', s.thrustCoeff.toFixed(4)], ['kQ', s.torqueCoeff.toFixed(5)], [t('Hub'), s.hub], [t('Breaks at'), `${s.durabilityN} N`], mass];
    case 'esc':
      return [[t('Continuous'), `${s.continuousCurrentA} A`], [t('Burst'), `${s.burstCurrentA} A`], [t('Channels'), String(s.channels)], [t('Protocol'), s.protocol], [t('Battery'), t('up to {cells}S', { cells: s.maxCells })], [t('Mount'), s.pattern === 'arm' ? t('On an arm') : `${s.pattern} mm`], [t('Current sensor'), s.hasCurrentSensor ? t('Yes') : t('No')], mass];
    case 'fc':
      return [[t('Loop rate'), `${s.loopHz} Hz`], [t('Motor pins'), String(s.motorPins)], [t('UARTs'), String(s.uarts)], [t('IMUs'), String(s.imuCount)], ['Watchdog', `${s.watchdogMs} ms`], [t('Buses'), [s.hasI2c && 'I²C', s.hasSpi && 'SPI'].filter(Boolean).join(', ') || t('None')], [t('OSD chip'), s.hasOsd ? t('Yes') : t('No')], [t('Barometer'), s.hasBaro ? t('Yes') : t('No')], mass];
    case 'pdb':
      return [[t('Rated'), `${s.maxCurrentA} A`], [t('Outputs'), t('5 V and 12 V')], [t('Mount'), `${s.pattern} mm`], mass];
    case 'rx':
      return [[t('Radio link'), s.link], [t('Latency'), `${s.latencyMs} ms`], [t('Range'), `${n1(s.rangeM / 1000)} km`], mass];
    case 'battery':
      return [[t('Pack'), `${s.cells}S ${s.chemistry}`], [t('Capacity'), `${s.capacityMah} mAh`], [t('Discharge'), `${s.cRating}C`], [t('Nominal'), `${n1(s.nominalV)} V`], [t('Resistance'), `${(s.internalResistanceOhm * 1000).toFixed(1)} mΩ`], mass];
    case 'gps':
      return [[t('Rate'), `${s.rateHz} Hz`], [t('Delay'), `${(s.latencyS * 1000).toFixed(0)} ms`], [t('Open sky'), `±${s.openSkySigmaM} m`], mass];
    case 'baro':
      return [[t('Noise'), `±${(s.noiseM * 100).toFixed(0)} cm`], mass];
    case 'flow':
      return [[t('Range finder'), `${s.maxRangeM} m`], [t('Flow works to'), `${s.maxFlowHeightM} m`], mass];
    case 'lidar':
      return [[t('Range'), `${s.maxRangeM} m`], [t('Scan'), `${s.scanHz} Hz`], [t('Rings'), String(s.elevationsDeg.length)], [t('Noise'), `±${(s.rangeNoiseM * 100).toFixed(0)} cm`], mass];
    case 'sonar':
      return [[t('Range'), `${s.maxRangeM} m`], [t('Heads'), '4'], mass];
    case 'camera':
      return [[t('Field of view'), `${s.fovDeg}°`], [t('Latency'), `${s.latencyMs} ms`], [t('Video'), s.analog ? t('Analog') : t('Digital')], [t('Mount'), s.gimbal ? t('2-axis gimbal') : t('Tilt to {deg}°', { deg: s.maxTiltDeg })], mass];
    case 'vtx':
      return [[t('Power'), t('{min} to {max} mW', { min: s.powerLevelsMw[0]!, max: s.powerLevelsMw.at(-1)! })], mass];
    case 'antenna':
      return [[t('Gain'), `${s.gainDbi} dBi`], [t('Style'), s.style === 'pagoda' ? 'RHCP pagoda' : 'RHCP stubby'], mass];
    case 'cargo':
      return [[t('Parcel'), `${s.payloadMassG} g`], [t('Release'), t('Electromagnet')], mass];
    case 'led':
      return [[t('LEDs'), String(s.leds)], mass];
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
    case 'prop': return t('{count} blades · {hub}', { count: s.bladeCount, hub: s.hub });
    case 'esc': return `${s.continuousCurrentA}/${s.burstCurrentA} A · ${s.protocol}`;
    case 'fc': return t('{pins} pins · {uarts} UART · {hz} Hz', { pins: s.motorPins, uarts: s.uarts, hz: s.loopHz });
    case 'rx': return `${n1(s.rangeM / 1000)} km · ${s.latencyMs} ms`;
    case 'battery': return `${s.capacityMah} mAh · ${mass}`;
    case 'lidar': case 'sonar': case 'flow': return `${s.maxRangeM} m · ${mass}`;
    case 'camera': return `${s.fovDeg}° · ${s.latencyMs} ms`;
    default: return mass;
  }
};

const KIND: Record<ComponentKind, string> = {
  frame: t('Frame'), motor: t('Motor'), prop: t('Propeller'), esc: 'ESC', fc: t('Flight controller'), pdb: t('Power board'), rx: t('Receiver'), battery: t('Battery'), gps: t('GPS and compass'),
  baro: t('Barometer'), flow: t('Flow sensor'), lidar: 'LiDAR', sonar: t('Proximity ring'), camera: t('Camera'), vtx: t('Video transmitter'), antenna: t('Antenna'), cargo: t('Cargo pod'), led: t('LED strip'), buzzer: t('Buzzer'),
};

export const kindName = (k: ComponentKind): string => KIND[k];

/** Short name used in wire lists: M1, FC, ESC. */
export const shortName = (socketId: string): string => {
  const [head, n] = socketId.split(':');
  switch (head) {
    case 'motor': return t('Motor {n}', { n: n! });
    case 'prop': return t('Prop {n}', { n: n! });
    case 'esc': return n === 'stack' ? 'ESC' : `ESC ${n}`;
    case 'fc': return 'FC';
    case 'pdb': return 'PDB';
    case 'rx': return t('Receiver');
    case 'vtx': return 'VTX';
    case 'gps': return 'GPS';
    case 'lidar': return 'LiDAR';
    case 'led': return t('LEDs');
    case 'baro': return t('Baro');
    case 'flow': return t('Flow');
    case 'sonar': return t('Sonar');
    case 'camera': return t('Camera');
    case 'antenna': return t('Antenna');
    case 'cargo': return t('Cargo');
    case 'buzzer': return t('Buzzer');
    case 'battery': return t('Battery');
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

export const wireName = (w: Wire): string => t('{a} to {b}', { a: padName(w.a), b: padName(w.b) });

const NET: Record<PadNet, string> = {
  VBAT: t('battery voltage'), GND: t('ground'), '5V': '5 V', '12V': '12 V', MOTOR_OUT: t('motor signal out'), ESC_SIG: t('motor signal in'), PHASE_OUT: t('motor phases out'), PHASE_IN: t('motor phases in'),
  UART_TX: t('UART transmit'), UART_RX: t('UART receive'), SDA: t('I²C data'), SCL: t('I²C clock'), SPI: t('SPI bus'), VID_IN: t('video in'), VID_OUT: t('video out'), CURR_OUT: t('current sensor out'),
  CURR_IN: t('current sensor in'), PWM_OUT: t('servo out'), PWM_IN: t('servo in'), LED_OUT: t('LED data out'), LED_IN: t('LED data in'), BUZ_OUT: t('buzzer out'), BUZ_IN: t('buzzer in'), RF: t('antenna'),
};

export const netName = (n: PadNet): string => NET[n];
