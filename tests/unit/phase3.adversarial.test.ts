import { describe, expect, it } from 'vitest';
import { CATALOG, getComponent, getFrame } from '../../src/engine/catalog/registry.ts';
import { Rng } from '../../src/engine/math/index.ts';
import { compileDrone } from '../../src/engine/physics/droneModel.ts';
import { NO_LOSSES } from '../../src/engine/physics/massProperties.ts';
import { computePerformance } from '../../src/engine/physics/performance.ts';
import { auditBuild } from '../../src/engine/workbench/audit.ts';
import { autoWire } from '../../src/engine/workbench/autoWire.ts';
import type { DroneBuild } from '../../src/engine/workbench/build.ts';
import { addWire, changeFrame, emptyBuild, findPart, padKey, parseBuild, placePart, removePart, removeWire, rewire, updateConfig } from '../../src/engine/workbench/build.ts';
import { checkFit } from '../../src/engine/workbench/compat.ts';
import { solveCircuit } from '../../src/engine/workbench/circuitGraph.ts';
import { PRESETS } from '../../src/engine/workbench/presets.ts';
import { allPads, assignMotorPin } from '../../src/engine/workbench/wiring.ts';
import { wireClass } from '../../src/engine/workbench/netStyle.ts';
import { mountLabel, padName, partName, specRows, wireName } from '../../src/workbench/describe.ts';

const FRAMES = CATALOG.filter((c) => c.kind === 'frame');
const PARTS = CATALOG.filter((c) => c.kind !== 'frame');

/** One random thing a user can do on the bench. */
const meddle = (b: DroneBuild, r: Rng): DroneBuild => {
  const pick = <T,>(list: readonly T[]): T => list[r.int(0, list.length - 1)]!;
  const pads = allPads(b);
  switch (r.int(0, 9)) {
    case 0: case 1: {
      const part = pick(PARTS);
      const sockets = getFrame(b.frameId).sockets.filter((s) => s.accepts === part.kind);
      if (sockets.length === 0) return b;
      const s = pick(sockets);
      return checkFit(b, part.id, s.id).fit === 'bad' ? b : placePart(b, part.id, s.id);
    }
    case 2: return b.parts.length ? removePart(b, pick(b.parts).socketId) : b;
    case 3: return r.chance(0.2) ? changeFrame(b, pick(FRAMES).id) : b;
    case 4: case 5: return pads.length > 1 ? addWire(b, pick(pads).ref, pick(pads).ref) : b;
    case 6: return b.wires.length ? removeWire(b, pick(b.wires).id) : b;
    case 7: return b.wires.length && pads.length ? rewire(b, pick(b.wires).id, r.chance(0.5) ? 'a' : 'b', pick(pads).ref) : b;
    case 8: return r.chance(0.15) ? autoWire(b) : assignMotorPin(b, solveCircuit(b), r.int(1, getFrame(b.frameId).arms.length), r.int(1, 8));
    default: {
      if (b.parts.length === 0) return b;
      const p = pick(b.parts);
      return updateConfig(b, p.socketId, {
        slideM: r.range(-0.2, 0.2), yawDeg: pick([0, 90, 180, 270] as const), tiltDeg: r.range(-90, 180), spin: pick(['CW', 'CCW'] as const), hand: pick(['CW', 'CCW'] as const),
      });
    }
  }
};

const finite = (o: object): void => {
  for (const [k, v] of Object.entries(o)) if (typeof v === 'number') expect(Number.isFinite(v), `${k} = ${v}`).toBe(true);
};

describe('a bench full of random hands', () => {
  it.each([...PRESETS.map((p) => [p.name, p.build] as const), ...FRAMES.map((f) => [`empty ${f.name}`, emptyBuild(f.id)] as const)])('%s survives 400 random edits', (_, start) => {
    const r = new Rng(20261226 + start.parts.length);
    let b = start;
    for (let i = 0; i < 400; i++) {
      b = meddle(b, r);
      const pads = new Set(allPads(b).map((p) => padKey(p.ref)));
      for (const w of b.wires) {
        expect(pads.has(padKey(w.a)) && pads.has(padKey(w.b)), `loose wire ${w.id}`).toBe(true);
        expect(padKey(w.a)).not.toBe(padKey(w.b));
        wireName(w);
        expect(wireClass(b, w)).toBeTruthy();
      }
      expect(new Set(b.wires.map((w) => w.id)).size).toBe(b.wires.length);
      expect(new Set(b.parts.map((p) => p.socketId)).size).toBe(b.parts.length);
      if (i % 5) continue;
      const a = auditBuild(b);
      for (const issue of a.circuit.issues) {
        expect(issue.message.length).toBeGreaterThan(8);
        expect(issue.message).not.toMatch(/undefined|NaN|null/);
        for (const w of issue.wires) expect(b.wires.some((x) => x.id === w)).toBe(true);
      }
      for (const m of a.mounts) expect(m.reasons.join()).not.toMatch(/undefined|NaN|null/);
      const model = compileDrone(b, NO_LOSSES);
      expect(model.mass).toBeGreaterThan(0);
      const { values } = model.inertia.eigenSymmetric();
      expect(values[0]!).toBeGreaterThan(0);
      // A real body obeys the triangle inequality of its principal moments.
      expect(values[0]! + values[1]!).toBeGreaterThanOrEqual(values[2]! * (1 - 1e-9));
      finite(computePerformance(model));
      const back = parseBuild(JSON.stringify(b));
      expect(back.problems).toEqual([]);
      expect(back.build).toEqual(b);
    }
  });

  it('has a readable name for everything it can show', () => {
    for (const p of PRESETS) {
      for (const part of p.build.parts) {
        for (const text of [mountLabel(p.build, part.socketId), partName(p.build, part.socketId)]) expect(text).toMatch(/^[^:]{3,}$/);
        for (const pad of getComponent(part.componentId).pads) expect(padName({ part: part.socketId, pad: pad.id })).not.toMatch(/undefined|:/);
      }
    }
    for (const c of CATALOG) for (const [k, v] of specRows(c)) expect(`${k}${v}`).not.toMatch(/undefined|NaN/);
  });
});

describe('files from strangers', () => {
  const good = PRESETS[2]!.build;
  const load = (patch: object): ReturnType<typeof parseBuild> => parseBuild(JSON.stringify({ ...good, ...patch }));

  it('a setting out of range is brought back into range, and the user is told', () => {
    const parts = good.parts.map((p) => (p.socketId === 'battery' ? { ...p, config: { slideM: 1e9 } } : p.socketId === 'fc' ? { ...p, config: { yawDeg: 45 } } : p));
    const { build, problems } = load({ parts });
    expect(findPart(build!, 'battery')!.config.slideM).toBe(0.05);
    expect(findPart(build!, 'fc')!.config.yawDeg).toBe(0);
    expect(problems).toHaveLength(2);
  });

  it('prototype tricks, deep nesting and huge lists do no harm', () => {
    expect(load({ parts: [{ socketId: '__proto__', componentId: 'constructor' }, { socketId: 'toString', componentId: '__proto__' }] }).build!.parts).toEqual([]);
    expect(load({ wires: [{ a: { part: '__proto__', pad: 'x' }, b: { part: 'fc', pad: 'M1' } }] }).build!.wires).toEqual([]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    const many = Array.from({ length: 20000 }, (_, i) => ({ a: { part: 'fc', pad: `M${i % 8}` }, b: { part: 'esc:stack', pad: `S${i % 4}` } }));
    const t = performance.now();
    const { build } = load({ wires: many });
    expect(build!.wires.length).toBeLessThanOrEqual(32);
    expect(performance.now() - t).toBeLessThan(1500);
  });
});
