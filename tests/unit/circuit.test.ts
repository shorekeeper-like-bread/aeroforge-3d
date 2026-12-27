import { describe, expect, it } from 'vitest';
import { addWire, changeFrame, findPart, parseBuild, placePart, removePart, removeWire, updateConfig, wireId } from '../../src/engine/workbench/build.ts';
import type { DroneBuild, PadRef } from '../../src/engine/workbench/build.ts';
import type { IssueCode } from '../../src/engine/workbench/circuitGraph.ts';
import { solveCircuit } from '../../src/engine/workbench/circuitGraph.ts';
import { auditBuild } from '../../src/engine/workbench/audit.ts';
import { autoWire } from '../../src/engine/workbench/autoWire.ts';
import { PRESETS, getPreset } from '../../src/engine/workbench/presets.ts';
import { checkFit } from '../../src/engine/workbench/compat.ts';
import { CATALOG, getFrame } from '../../src/engine/catalog/registry.ts';

const pad = (s: string): PadRef => {
  const i = s.lastIndexOf('.');
  return { part: s.slice(0, i), pad: s.slice(i + 1) };
};
const wire = (b: DroneBuild, a: string, c: string): DroneBuild => addWire(b, pad(a), pad(c));
const cut = (b: DroneBuild, a: string, c: string): DroneBuild => {
  const id = wireId(pad(a), pad(c));
  expect(b.wires.some((w) => w.id === id), `wire ${id} exists`).toBe(true);
  return removeWire(b, id);
};
const codes = (b: DroneBuild): IssueCode[] => solveCircuit(b).issues.map((i) => i.code);
const quad = getPreset('freestyle-5').build;
const lidar = getPreset('lidar-delivery-7').build;

describe('reference harness', () => {
  it.each(PRESETS.map((p) => [p.name, p.build] as const))('%s arms with no issues and straight motor routing', (_, build) => {
    const c = solveCircuit(build);
    expect(c.issues).toEqual([]);
    expect(c.canArm).toBe(true);
    expect(c.motorRoutes.map((r) => r?.pin)).toEqual(getFrame(build.frameId).arms.map((_a, i) => i + 1));
    expect(Object.values(c.powered).every(Boolean)).toBe(true);
    expect(Object.values(c.devices).every((d) => d.ok)).toBe(true);
  });

  it('auto-wire powers an F405 from the ESC regulator, and reports what that board cannot do', () => {
    const b = autoWire(placePart(quad, 'fc-f405', 'fc'));
    const c = solveCircuit(b);
    expect(c.canArm).toBe(true);
    expect(c.powered.fc).toBe(true);
    expect(c.devices.gps?.ok).toBe(true);
    expect(c.devices.compass?.ok).toBe(false);
    expect(c.video).toEqual({ live: true, osd: false, antenna: true });
  });
});

describe('shorts and supply faults', () => {
  it('detects VBAT to GND and names the offending wire', () => {
    const b = wire(quad, 'esc:stack.VBAT_FC', 'fc.GND_B');
    const c = solveCircuit(b);
    expect(c.shorted).toBe(true);
    expect(c.canArm).toBe(false);
    const issue = c.issues.find((i) => i.code === 'SHORT_VBAT_GND')!;
    expect(issue.severity).toBe('fatal');
    expect(issue.wires).toContain(wireId(pad('esc:stack.VBAT_FC'), pad('fc.GND_B')));
  });

  it('finds a short that only exists through internal copper', () => {
    // V3 and G5 are different pads; the PDB bus bars join them to BAT+ and BAT-.
    const b = wire(lidar, 'pdb.V3', 'pdb.G5');
    expect(codes(b)).toContain('SHORT_VBAT_GND');
  });

  it('a cut battery lead leaves the flight controller unpowered', () => {
    const c = solveCircuit(cut(quad, 'battery.BAT+', 'esc:stack.VBAT+'));
    expect(c.canArm).toBe(false);
    expect(c.powered.fc).toBe(false);
    expect(c.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['FC_UNPOWERED', 'ESC_UNPOWERED', 'PART_UNPOWERED']));
    expect(Object.values(c.devices).some((d) => d.ok)).toBe(false);
    expect(c.motorRoutes.every((r) => r === null)).toBe(true);
  });

  it('a missing ground is as fatal as a missing plus', () => {
    const c = solveCircuit(cut(quad, 'esc:stack.GND_FC', 'fc.GND'));
    expect(c.powered.fc).toBe(false);
    expect(c.canArm).toBe(false);
  });

  it('an unpowered sensor goes offline but does not block arming', () => {
    const c = solveCircuit(cut(quad, 'fc.5V_B', 'gps.5V'));
    expect(c.canArm).toBe(true);
    expect(c.powered.gps).toBe(false);
    expect(c.devices.gps).toMatchObject({ ok: false, note: 'no power' });
    expect(c.devices.compass?.ok).toBe(false);
    expect(c.devices.rx?.ok).toBe(true);
  });

  it('battery voltage on a 5 V part is fatal', () => {
    const b = wire(cut(quad, 'fc.5V', 'rx.5V'), 'esc:stack.VBAT_FC', 'rx.5V');
    const c = solveCircuit(b);
    expect(c.issues.some((i) => i.code === 'OVERVOLTAGE' && i.parts.includes('rx'))).toBe(true);
    expect(c.canArm).toBe(false);
  });

  it('battery voltage back-fed into a regulator output is fatal', () => {
    const c = solveCircuit(wire(quad, 'esc:stack.VBAT_FC', 'fc.5V'));
    expect(c.issues.some((i) => i.code === 'BACKFEED')).toBe(true);
    expect(c.canArm).toBe(false);
  });

  it('5 V rail shorted to ground', () => {
    const c = solveCircuit(wire(quad, 'fc.5V', 'fc.GND_B'));
    expect(c.issues.some((i) => i.code === 'SHORT_5V_GND')).toBe(true);
    expect(c.canArm).toBe(false);
  });

  it('reversed battery polarity', () => {
    let b = cut(cut(quad, 'battery.BAT+', 'esc:stack.VBAT+'), 'battery.BAT-', 'esc:stack.GND');
    b = wire(wire(b, 'battery.BAT+', 'esc:stack.GND'), 'battery.BAT-', 'esc:stack.VBAT+');
    const c = solveCircuit(b);
    expect(c.issues.some((i) => i.code === 'REVERSE_POLARITY')).toBe(true);
    expect(c.canArm).toBe(false);
  });

  it('an ESC below the pack voltage rating refuses to arm', () => {
    const b = placePart(getPreset('hex-8').build, 'esc-35a-arm', 'esc:3');
    expect(solveCircuit(b).issues.some((i) => i.code === 'OVERVOLTAGE' && i.parts.includes('esc:3'))).toBe(true);
  });
});

describe('signal routing keeps the mistakes the user makes', () => {
  it('motor 1 on pin 3 and motor 3 on pin 1', () => {
    let b = cut(cut(quad, 'fc.M1', 'esc:stack.S1'), 'fc.M3', 'esc:stack.S3');
    b = wire(wire(b, 'fc.M3', 'esc:stack.S1'), 'fc.M1', 'esc:stack.S3');
    const c = solveCircuit(b);
    expect(c.canArm).toBe(true);
    expect(c.motorRoutes.map((r) => r?.pin)).toEqual([3, 2, 1, 4]);
    expect(c.issues.filter((i) => i.code === 'MOTOR_PIN_REMAPPED')).toHaveLength(2);
  });

  it('swapped phase leads route the other motor to the same pin', () => {
    let b = cut(cut(quad, 'esc:stack.OUT1', 'motor:1.PH'), 'esc:stack.OUT3', 'motor:3.PH');
    b = wire(wire(b, 'esc:stack.OUT1', 'motor:3.PH'), 'esc:stack.OUT3', 'motor:1.PH');
    expect(solveCircuit(b).motorRoutes.map((r) => r?.pin)).toEqual([3, 2, 1, 4]);
  });

  it('a floating signal pin leaves the motor powered but silent', () => {
    const c = solveCircuit(cut(quad, 'fc.M2', 'esc:stack.S2'));
    expect(c.motorRoutes[1]).toMatchObject({ pin: 0, channel: 2 });
    expect(c.canArm).toBe(true);
  });

  it('two ESC outputs on one motor would short their bridges', () => {
    const c = solveCircuit(wire(quad, 'esc:stack.OUT2', 'motor:1.PH'));
    expect(c.issues.some((i) => i.code === 'PHASE_CONFLICT')).toBe(true);
    expect(c.canArm).toBe(false);
  });

  it('TX to TX is caught, one shared UART kills both devices', () => {
    let b = cut(cut(quad, 'gps.TX', 'fc.RX2'), 'gps.RX', 'fc.TX2');
    b = wire(wire(b, 'gps.TX', 'fc.TX2'), 'gps.RX', 'fc.RX2');
    expect(solveCircuit(b).issues.some((i) => i.code === 'UART_CROSSED')).toBe(true);
    const shared = solveCircuit(wire(cut(quad, 'gps.TX', 'fc.RX2'), 'gps.TX', 'fc.RX1'));
    expect(shared.devices.gps?.ok).toBe(false);
    expect(shared.devices.rx?.ok).toBe(false);
  });

  it('swapped SDA and SCL', () => {
    let b = cut(cut(quad, 'gps.SDA', 'fc.SDA'), 'gps.SCL', 'fc.SCL');
    b = wire(wire(b, 'gps.SDA', 'fc.SCL'), 'gps.SCL', 'fc.SDA');
    const c = solveCircuit(b);
    expect(c.issues.some((i) => i.code === 'I2C_SWAPPED')).toBe(true);
    expect(c.devices.gps?.ok).toBe(true);
    expect(c.devices.compass?.ok).toBe(false);
  });

  it('a LiDAR without its RX wire never starts scanning', () => {
    const c = solveCircuit(cut(lidar, 'lidar.RX', 'fc.TX3'));
    expect(c.devices.lidar?.ok).toBe(false);
  });

  it('a missing antenna is a warning', () => {
    const c = solveCircuit(removePart(quad, 'antenna'));
    expect(c.video.antenna).toBe(false);
    expect(c.canArm).toBe(true);
  });
});

describe('build model', () => {
  it('swapping a component keeps compatible wires and drops the rest', () => {
    const b = placePart(lidar, 'fc-f405', 'fc');
    expect(b.wires.length).toBeLessThan(lidar.wires.length);
    expect(b.wires.some((w) => w.id === wireId(pad('fc.M1'), pad('esc:stack.S1')))).toBe(true);
    expect(b.wires.every((w) => ![w.a, w.b].some((r) => r.part === 'fc' && r.pad === 'SPI'))).toBe(true);
  });

  it('removing a motor removes its propeller and phase wire', () => {
    const b = removePart(quad, 'motor:2');
    expect(findPart(b, 'prop:2')).toBeUndefined();
    expect(b.wires.some((w) => w.a.part === 'motor:2' || w.b.part === 'motor:2')).toBe(false);
  });

  it('moving a hex build to a quad frame leaves no orphan parts or wires', () => {
    const b = changeFrame(getPreset('hex-8').build, 'frame-7-hframe');
    expect(b.parts.some((p) => p.socketId.endsWith(':5') || p.socketId.endsWith(':6'))).toBe(false);
    expect(() => solveCircuit(b)).not.toThrow();
  });

  it('round-trips through JSON', () => {
    for (const p of PRESETS) {
      const r = parseBuild(JSON.stringify(p.build));
      expect(r.problems).toEqual([]);
      expect(r.build).toEqual(p.build);
    }
  });

  it('rejects or repairs hostile JSON', () => {
    expect(parseBuild('{').build).toBeNull();
    expect(parseBuild('[]').build).toBeNull();
    expect(parseBuild('{"version":1,"frameId":"motor-2207-1950","parts":[],"wires":[]}').build).toBeNull();
    const raw = JSON.parse(JSON.stringify(quad)) as { parts: unknown[]; wires: unknown[] };
    raw.parts.push({ socketId: 'battery', componentId: 'bat-3s-1500', config: {} }, { socketId: 'nope', componentId: 'x' }, 7);
    raw.wires.push({ a: { part: 'fc', pad: 'NOPE' }, b: { part: 'rx', pad: 'TX' } }, null);
    const r = parseBuild(JSON.stringify(raw));
    expect(r.build).toEqual(quad);
    expect(r.problems).toHaveLength(5);
    const nan = parseBuild(JSON.stringify(updateConfig(quad, 'battery', { slideM: 0.01 })).replace('0.01', '1e999'));
    expect(findPart(nan.build!, 'battery')!.config.slideM).toBe(0);
  });
});

describe('mounting rules', () => {
  it('covers green, amber and red', () => {
    expect(checkFit(quad, 'prop-5x43x3', 'prop:1').fit).toBe('ok');
    expect(checkFit(quad, 'prop-3x3x3', 'prop:1')).toMatchObject({ fit: 'bad' });
    expect(checkFit(quad, 'prop-7x4x3', 'prop:1').fit).toBe('bad');
    expect(checkFit(quad, 'motor-3115-900', 'motor:1').fit).toBe('bad');
    expect(checkFit(quad, 'esc-45a-4in1', 'esc:1').fit).toBe('bad');
    expect(checkFit(quad, 'esc-35a-arm', 'esc:1').fit).toBe('warn');
    expect(checkFit(quad, 'bat-6s-6000', 'battery').fit).toBe('warn');
    expect(checkFit(removePart(quad, 'motor:1'), 'prop-5x43x3', 'prop:1').reasons[0]).toContain('Install motor 1 first');
  });

  it('warns about a propeller of the wrong hand', () => {
    const b = updateConfig(quad, 'prop:1', { hand: 'CCW' });
    expect(checkFit(b, 'prop-5x43x3', 'prop:1').reasons.join()).toContain('thrust will point down');
  });

  it('never throws for any component in any matching socket of any frame', () => {
    for (const f of CATALOG) {
      if (f.kind !== 'frame') continue;
      const b = changeFrame(quad, f.id);
      for (const s of f.sockets) for (const c of CATALOG) if (c.kind === s.accepts) {
        expect(() => checkFit(b, c.id, s.id)).not.toThrow();
        if (checkFit(b, c.id, s.id).fit !== 'bad') expect(() => solveCircuit(autoWire(placePart(b, c.id, s.id)))).not.toThrow();
      }
    }
  });
});

describe('mounting check of the starter builds', () => {
  it.each(PRESETS.map((p) => [p.name, p.build] as const))('%s has nothing to complain about', (_, build) => {
    expect(auditBuild(build)).toMatchObject({ mounts: [], blockers: [], ready: true });
  });

  it('two parts that touch are reported once, and both still know about it', () => {
    const b = placePart(quad, 'lidar-ss360', 'lidar');
    expect(checkFit(b, 'lidar-ss360', 'lidar').touches).toEqual(['battery']);
    expect(checkFit(b, findPart(b, 'battery')!.componentId, 'battery').touches).toEqual(['lidar']);
    expect(auditBuild(b).mounts.filter((m) => m.reasons.some((r) => r.startsWith('Touches')))).toHaveLength(1);
  });
});
