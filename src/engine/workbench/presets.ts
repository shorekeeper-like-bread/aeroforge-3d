import type { Text } from '../../i18n/index.ts';
import type { DroneBuild, PartConfig } from './build.ts';
import { emptyBuild, placePart } from './build.ts';
import { getFrame } from '../catalog/registry.ts';
import { autoWire } from './autoWire.ts';

export interface Preset {
  id: string;
  name: string;
  blurb: Text;
  build: DroneBuild;
}

type Entry = readonly [socketId: string, componentId: string, config?: PartConfig];

const assemble = (name: string, frameId: string, motor: string, prop: string, armEsc: string | null, rest: readonly Entry[]): DroneBuild => {
  let b = emptyBuild(frameId, name);
  for (let n = 1; n <= getFrame(frameId).arms.length; n++) {
    b = placePart(b, motor, `motor:${n}`);
    b = placePart(b, prop, `prop:${n}`);
    if (armEsc) b = placePart(b, armEsc, `esc:${n}`);
  }
  for (const [socket, component, config] of rest) b = placePart(b, component, socket, config);
  return autoWire(b);
};

export const PRESETS: readonly Preset[] = [
  {
    id: 'freestyle-5',
    name: '5" Freestyle Quad',
    blurb: 'Balanced 6S freestyle rig with GPS rescue',
    build: assemble('5" Freestyle Quad', 'frame-5-truex', 'motor-2207-1950', 'prop-5x43x3', null, [
      ['esc:stack', 'esc-45a-4in1'],
      ['fc', 'fc-f722'],
      ['rx', 'rx-elrs-24'],
      ['battery', 'bat-6s-1300', { slideM: -0.004 }],
      ['camera', 'cam-analog', { tiltDeg: 25 }],
      ['vtx', 'vtx-1w', { vtxPowerMw: 500 }],
      ['antenna', 'ant-stubby'],
      ['gps', 'gps-m10'],
      ['led', 'led-rgb'],
      ['buzzer', 'buzzer-piezo'],
    ]),
  },
  {
    id: 'cinewhoop-3',
    name: '3" Cinewhoop',
    blurb: 'Ducted, forgiving, happy close to walls',
    build: assemble('3" Cinewhoop', 'frame-3-cinewhoop', 'motor-1404-3800', 'prop-3x3x3', null, [
      ['esc:stack', 'esc-45a-4in1'],
      ['fc', 'fc-f722'],
      ['rx', 'rx-elrs-24'],
      ['battery', 'bat-4s-1550'],
      ['camera', 'cam-4k', { tiltDeg: 12 }],
      ['vtx', 'vtx-1w', { vtxPowerMw: 200 }],
      ['antenna', 'ant-stubby'],
      ['flow', 'flow-pmw3901'],
      ['buzzer', 'buzzer-piezo'],
    ]),
  },
  {
    id: 'lidar-delivery-7',
    name: '7" Autonomous LiDAR Delivery',
    blurb: 'H743, 3D LiDAR, flow, GPS and a 400 g parcel',
    build: assemble('7" Autonomous LiDAR Delivery', 'frame-7-hframe', 'motor-2807-1300', 'prop-7x4x3', null, [
      ['pdb', 'pdb-filtered'],
      ['esc:stack', 'esc-65a-4in1'],
      ['fc', 'fc-h743'],
      ['rx', 'rx-crossfire-915'],
      ['battery', 'bat-6s-6000', { slideM: 0.0035 }],
      ['camera', 'cam-4k', { tiltDeg: 5 }],
      ['vtx', 'vtx-1w', { vtxPowerMw: 1000 }],
      ['antenna', 'ant-pagoda'],
      ['gps', 'gps-m10'],
      ['baro', 'baro-dps368'],
      ['flow', 'flow-pmw3901'],
      ['lidar', 'lidar-ss360'],
      ['cargo', 'cargo-magnet'],
      ['led', 'led-rgb'],
      ['buzzer', 'buzzer-piezo'],
    ]),
  },
  {
    id: 'hex-8',
    name: '8" Redundant Hexacopter',
    blurb: 'Six motors, RPM telemetry, survives a motor-out',
    build: assemble('8" Redundant Hexacopter', 'frame-8-hex', 'motor-3115-900', 'prop-8x45x3', 'esc-60a-arm', [
      ['pdb', 'pdb-filtered'],
      ['fc', 'fc-h743'],
      ['rx', 'rx-crossfire-915'],
      ['battery', 'bat-6s-6000'],
      ['camera', 'cam-gimbal'],
      ['vtx', 'vtx-1w', { vtxPowerMw: 1000 }],
      ['antenna', 'ant-pagoda'],
      ['gps', 'gps-m10'],
      ['baro', 'baro-dps368'],
      ['flow', 'flow-pmw3901'],
      ['led', 'led-rgb'],
      ['buzzer', 'buzzer-piezo'],
    ]),
  },
];

export const getPreset = (id: string): Preset => {
  const p = PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown preset "${id}"`);
  return p;
};
