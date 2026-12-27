import { describe, expect, it } from 'vitest';
import { addWire, changeFrame, findPart, parseBuild, placePart, removePart, removeWire, updateConfig, wireId } from '../../src/engine/workbench/build.ts';
import type { DroneBuild, PadRef } from '../../src/engine/workbench/build.ts';
import { solveCircuit } from '../../src/engine/workbench/circuitGraph.ts';
import { autoWire } from '../../src/engine/workbench/autoWire.ts';
import { auditBuild } from '../../src/engine/workbench/audit.ts';
import { PRESETS, getPreset } from '../../src/engine/workbench/presets.ts';
import { CATALOG } from '../../src/engine/catalog/registry.ts';
import { Rng } from '../../src/engine/math/index.ts';

const pad = (s: string): PadRef => {
  const i = s.lastIndexOf('.');
  return { part: s.slice(0, i), pad: s.slice(i + 1) };
};
const wire = (b: DroneBuild, a: string, c: string): DroneBuild => addWire(b, pad(a), pad(c));
const cut = (b: DroneBuild, a: string, c: string): DroneBuild => removeWire(b, wireId(pad(a), pad(c)));
const has = (b: DroneBuild, code: string, part?: string): boolean =>
  solveCircuit(b).issues.some((i) => i.code === code && (part === undefined || i.parts.includes(part)));

const quad = getPreset('freestyle-5').build;
const lidar = getPreset('lidar-delivery-7').build;

describe('reviewer: ways around the short-circuit check', () => {
  it('12 V rail tied to the 5 V rail is caught whichever regulator starts first', () => {
    const b = wire(lidar, 'pdb.12V', 'pdb.5V');
    expect(has(b, 'BACKFEED')).toBe(true);
    expect(solveCircuit(b).canArm).toBe(false);
    const intoFc = wire(lidar, 'pdb.12V', 'fc.5V');
    expect(has(intoFc, 'OVERVOLTAGE', 'fc')).toBe(true);
    expect(has(intoFc, 'OVERVOLTAGE', 'rx')).toBe(true);
    expect(solveCircuit(intoFc).canArm).toBe(false);
  });

  it('a ground pad sitting on battery voltage is reversed polarity, not a loose wire', () => {
    let b = cut(quad, 'fc.GND_B', 'rx.GND');
    b = wire(b, 'esc:stack.VBAT_FC', 'rx.GND');
    expect(has(b, 'REVERSE_POLARITY', 'rx')).toBe(true);
    expect(solveCircuit(b).canArm).toBe(false);
  });

  it('a short made of a chain of harmless looking wires is found, and every wire of the chain is named', () => {
    const b = wire(wire(lidar, 'pdb.V4', 'vtx.VBAT'), 'vtx.VBAT', 'lidar.GND');
    const c = solveCircuit(b);
    expect(c.shorted).toBe(true);
    const issue = c.issues.find((i) => i.code === 'SHORT_VBAT_GND')!;
    expect(issue.wires).toContain(wireId(pad('vtx.VBAT'), pad('lidar.GND')));
  });

  it('every single extra wire between any battery pad and any ground pad blocks arming', () => {
    for (const p of PRESETS) {
      const pads = p.build.parts.flatMap((x) => CATALOG.find((c) => c.id === x.componentId)!.pads.map((q) => ({ ref: { part: x.socketId, pad: q.id }, net: q.net })));
      const connected = new Set(p.build.wires.flatMap((w) => [`${w.a.part}.${w.a.pad}`, `${w.b.part}.${w.b.pad}`]));
      const live = pads.filter((q) => q.net === 'VBAT' && q.ref.part !== 'lidar' && connected.has(`${q.ref.part}.${q.ref.pad}`));
      const gnd = pads.filter((q) => q.net === 'GND' && connected.has(`${q.ref.part}.${q.ref.pad}`));
      expect(live.length * gnd.length).toBeGreaterThan(20);
      for (const a of live) for (const g of gnd) {
        const c = solveCircuit(addWire(p.build, a.ref, g.ref));
        expect(c.shorted && !c.canArm, `${p.id}: ${a.ref.part}.${a.ref.pad} to ${g.ref.part}.${g.ref.pad}`).toBe(true);
      }
    }
  });

  it('two motors on one ESC output cannot be commutated', () => {
    let b = cut(quad, 'esc:stack.OUT2', 'motor:2.PH');
    b = wire(b, 'esc:stack.OUT1', 'motor:2.PH');
    const c = solveCircuit(b);
    expect(c.issues.some((i) => i.code === 'PHASE_SHARED')).toBe(true);
    expect(c.motorRoutes[0]).toBeNull();
    expect(c.motorRoutes[1]).toBeNull();
    expect(c.motorRoutes[2]).not.toBeNull();
  });

  it('an F405 without any 5 V source says what to add', () => {
    let b = placePart(removePart(getPreset('hex-8').build, 'pdb'), 'fc-f405', 'fc');
    b = autoWire(b);
    const issue = solveCircuit(b).issues.find((i) => i.code === 'FC_UNPOWERED')!;
    expect(issue.message).toMatch(/regulator/);
  });
});

describe('reviewer: random harness fuzzing', () => {
  it('survives 3000 random edits without throwing, and the verdict is always self-consistent', () => {
    const rng = new Rng(77);
    let b = lidar;
    for (let k = 0; k < 3000; k++) {
      const roll = rng.next();
      const allPads = b.parts.flatMap((x) => CATALOG.find((c) => c.id === x.componentId)!.pads.map((q) => ({ part: x.socketId, pad: q.id })));
      if (roll < 0.45) b = addWire(b, rng.pick(allPads), rng.pick(allPads));
      else if (roll < 0.9 && b.wires.length > 0) b = removeWire(b, rng.pick(b.wires).id);
      else if (roll < 0.95) b = autoWire(b);
      else b = rng.pick(PRESETS).build;
      const c = solveCircuit(b);
      expect(c.canArm).toBe(!c.issues.some((i) => i.severity === 'fatal'));
      if (c.shorted) expect(c.canArm).toBe(false);
      for (const r of c.motorRoutes) if (r) expect(c.powered[r.esc]).toBe(true);
      for (const d of Object.values(c.devices)) if (d.ok) expect(c.powered.fc).toBe(true);
      for (const i of c.issues) for (const w of i.wires) expect(b.wires.some((x) => x.id === w)).toBe(true);
    }
  });
});

describe('reviewer: builds that should never reach the runway', () => {
  it('5 inch propellers inside 3 inch ducts after a frame swap are a blocker', () => {
    const a = auditBuild(changeFrame(quad, 'frame-3-cinewhoop'));
    expect(a.ready).toBe(false);
    expect(a.mounts.some((m) => m.socketId === 'prop:1' && m.fit === 'bad')).toBe(true);
    expect(a.blockers.length).toBeGreaterThan(0);
  });

  it('all presets are ready', () => {
    for (const p of PRESETS) expect(auditBuild(p.build), p.id).toMatchObject({ ready: true, blockers: [] });
  });

  it('a build saved without settings gets working defaults back', () => {
    const raw = JSON.parse(JSON.stringify(quad)) as { parts: { config?: unknown }[] };
    for (const p of raw.parts) delete p.config;
    const { build } = parseBuild(JSON.stringify(raw));
    expect(findPart(build!, 'motor:2')!.config.spin).toBe('CCW');
    expect(findPart(build!, 'prop:2')!.config.hand).toBe('CCW');
    expect(findPart(build!, 'fc')!.config.yawDeg).toBe(0);
  });

  it('a JSON build cannot smuggle prototype keys or oversized names in', () => {
    const evil = JSON.stringify({ ...quad, name: 'x'.repeat(5000) }).replace('"parts":[', '"__proto__":{"polluted":true},"parts":[');
    const { build } = parseBuild(evil);
    expect(build!.name.length).toBeLessThanOrEqual(80);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(build!).sort()).toEqual(['frameId', 'name', 'parts', 'version', 'wires']);
  });

  it('mounting settings are immutable updates: editing a copy never touches the original', () => {
    const before = JSON.stringify(quad);
    updateConfig(quad, 'battery', { slideM: 0.05 });
    placePart(quad, 'bat-4s-1550', 'battery');
    removePart(quad, 'motor:1');
    autoWire(quad);
    expect(JSON.stringify(quad)).toBe(before);
  });
});
