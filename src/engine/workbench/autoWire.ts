import type { FcSpec } from '../catalog/types.ts';
import { getComponent, getFrame } from '../catalog/registry.ts';
import type { DroneBuild, Wire } from './build.ts';
import { makeWire } from './build.ts';

/** Produces the full reference harness for whatever parts are installed. Replaces all existing wires. */
export const autoWire = (build: DroneBuild): DroneBuild => {
  const parts = new Map(build.parts.map((p) => [p.socketId, getComponent(p.componentId)]));
  const has = (id: string): boolean => parts.has(id);
  const hasPad = (id: string, pad: string): boolean => parts.get(id)?.pads.some((p) => p.id === pad) ?? false;
  const wires = new Map<string, Wire>();
  const link = (aPart: string, aPad: string, bPart: string, bPad: string): void => {
    if (!hasPad(aPart, aPad) || !hasPad(bPart, bPad)) return;
    const w = makeWire({ part: aPart, pad: aPad }, { part: bPart, pad: bPad });
    wires.set(w.id, w);
  };

  const arms = getFrame(build.frameId).arms.length;
  const armEscs = Array.from({ length: arms }, (_, i) => `esc:${i + 1}`).filter(has);
  const stackEsc = has('esc:stack');

  // Battery trunk. A PDB fans out; without one everything hangs on the ESC stack or on the battery lead.
  type Tap = readonly [part: string, plus: string, minus: string];
  const outputs: Tap[] = has('pdb')
    ? [1, 2, 3, 4, 5, 6].map((i) => ['pdb', `V${i}`, `G${i}`] as const)
    : stackEsc
      ? [['esc:stack', 'VBAT_FC', 'GND_FC']]
      : [['battery', 'BAT+', 'BAT-']];
  let nextTap = 0;
  const feed = (part: string, plus: string, minus: string): void => {
    const tap = outputs[nextTap++ % outputs.length]!;
    link(tap[0], tap[1], part, plus);
    link(tap[0], tap[2], part, minus);
  };
  if (has('pdb')) {
    link('battery', 'BAT+', 'pdb', 'BAT+');
    link('battery', 'BAT-', 'pdb', 'BAT-');
    if (stackEsc) feed('esc:stack', 'VBAT+', 'GND');
  } else if (stackEsc) {
    link('battery', 'BAT+', 'esc:stack', 'VBAT+');
    link('battery', 'BAT-', 'esc:stack', 'GND');
  }
  for (const id of armEscs) feed(id, 'VBAT+', 'GND');

  // Motors: an arm ESC serves its own arm, the 4-in-1 takes the remaining motors in order.
  let channel = 1;
  for (let n = 1; n <= arms; n++) {
    const own = has(`esc:${n}`);
    const esc = own ? `esc:${n}` : 'esc:stack';
    const ch = own ? 1 : channel++;
    link('fc', `M${n}`, esc, `S${ch}`);
    link(esc, `OUT${ch}`, `motor:${n}`, 'PH');
  }

  const fc = parts.get('fc') as FcSpec | undefined;
  if (!fc) return { ...build, wires: [...wires.values()] };

  const ownRegulator = (fc.regulators?.length ?? 0) > 0;
  const trunk: Tap = has('pdb') ? ['pdb', 'V6', 'G6'] : outputs[0]!;
  link(trunk[0], trunk[1], 'fc', 'VBAT');
  link(trunk[0], trunk[2], 'fc', 'GND');
  if (!ownRegulator) {
    if (has('pdb')) link('pdb', '5V', 'fc', '5V');
    else link('esc:stack', '5V', 'fc', '5V');
  }
  if (hasPad('esc:stack', 'CURR')) link('esc:stack', 'CURR', 'fc', 'CURR');
  else link('pdb', 'CURR', 'fc', 'CURR');

  const rails: Tap[] = [['fc', '5V', 'GND_B'], ['fc', '5V_B', 'GND_C']];
  let nextRail = 0;
  const feed5 = (part: string): void => {
    const rail = rails[nextRail++ % rails.length]!;
    link(rail[0], rail[1], part, '5V');
    link(rail[0], rail[2], part, 'GND');
  };

  let uart = 1;
  const serial = (part: string): void => {
    if (uart > fc.uarts) return;
    link(part, 'TX', 'fc', `RX${uart}`);
    link(part, 'RX', 'fc', `TX${uart}`);
    uart++;
  };
  if (has('rx')) {
    feed5('rx');
    serial('rx');
  }
  if (has('gps')) {
    feed5('gps');
    serial('gps');
    link('gps', 'SDA', 'fc', 'SDA');
    link('gps', 'SCL', 'fc', 'SCL');
  }
  if (has('lidar')) {
    if (has('pdb')) {
      link('pdb', '12V', 'lidar', 'VBAT');
      link('pdb', 'G12V', 'lidar', 'GND');
    } else {
      feed('lidar', 'VBAT', 'GND');
    }
    serial('lidar');
  }
  if (has('flow')) {
    feed5('flow');
    if (fc.hasSpi) link('flow', 'SPI', 'fc', 'SPI');
    else serial('flow');
  }
  for (const id of ['baro', 'sonar']) {
    if (!has(id)) continue;
    feed5(id);
    link(id, 'SDA', 'fc', 'SDA');
    link(id, 'SCL', 'fc', 'SCL');
  }

  if (has('camera')) {
    if (hasPad('camera', '5V')) feed5('camera');
    else feed('camera', 'VBAT', 'GND');
  }
  if (has('vtx')) {
    feed('vtx', 'VBAT', 'GND');
    link('vtx', 'RF', 'antenna', 'RF');
  }
  if (fc.hasOsd) {
    link('camera', 'VID', 'fc', 'VIN');
    link('fc', 'VOUT', 'vtx', 'VID');
  } else {
    link('camera', 'VID', 'vtx', 'VID');
  }

  if (has('cargo')) {
    feed5('cargo');
    link('fc', 'S1', 'cargo', 'REL');
  }
  link('fc', has('cargo') ? 'S2' : 'S1', 'camera', 'GIM');
  if (has('led')) {
    feed5('led');
    link('fc', 'LED', 'led', 'DIN');
  }
  if (has('buzzer')) {
    link('fc', '5V_B', 'buzzer', '5V');
    link('fc', 'BUZ', 'buzzer', 'BZ-');
  }
  return { ...build, wires: [...wires.values()] };
};
