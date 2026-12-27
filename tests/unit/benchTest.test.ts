import { describe, expect, it } from 'vitest';
import type { StepAxis, StepInput, StepResult, StepTrace } from '../../src/engine/firmware/benchTest.ts';
import { StepTest, analyseStep } from '../../src/engine/firmware/benchTest.ts';
import { DEG } from '../../src/engine/math/index.ts';
import type { FirmwareModule } from '../../src/engine/firmware/runtime.ts';
import { removeWire, updateConfig } from '../../src/engine/workbench/build.ts';
import { PRESETS, getPreset } from '../../src/engine/workbench/presets.ts';
import { Flight } from '../support/flight.ts';
import { template } from '../support/template.ts';

const DT = 0.002;
const LEAD = 0.2;

/** Step response of a second-order system, in closed form for the under-damped case. */
const secondOrder = (wn: number, zeta: number, step: number, seconds = 1.6, gain = 1): StepTrace => {
  const n = Math.round((LEAD + seconds) / DT);
  const setpoint = new Float32Array(n);
  const actual = new Float32Array(n);
  let y = 0;
  let v = 0;
  for (let i = 0; i < n; i++) {
    const t = i * DT - LEAD;
    setpoint[i] = t >= 0 ? step : 0;
    // Fine enough sub-steps for the comparison with textbook formulas.
    for (let k = 0; k < 20; k++) {
      const h = DT / 20;
      v += (wn * wn * (gain * setpoint[i]! - y) - 2 * zeta * wn * v) * h;
      y += v * h;
    }
    actual[i] = y;
  }
  return { dt: DT, lead: LEAD, setpoint, actual };
};

describe('step analysis against the textbook', () => {
  it.each([[0.4, 12], [0.5, 15], [0.7, 12]])('finds the overshoot exp(−πζ/√(1−ζ²)) for ζ = %f', (zeta, wn) => {
    const { metrics } = analyseStep(secondOrder(wn, zeta, 20 * DEG), 'stick');
    expect(metrics.overshoot).toBeCloseTo(Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta)), 2);
    expect(metrics.sizeRad / DEG).toBeCloseTo(20, 1);
    expect(metrics.errorRad / DEG).toBeCloseTo(0, 1);
  });

  it('finds the 10–90 % rise time of a first-order-like response', () => {
    // Very damped: the slow pole p = ωn(ζ − √(ζ²−1)) dominates, rise time = ln 9 / p.
    const wn = 40;
    const zeta = 3;
    const p = wn * (zeta - Math.sqrt(zeta * zeta - 1));
    const { metrics } = analyseStep(secondOrder(wn, zeta, 20 * DEG), 'stick');
    expect(metrics.riseS! / (Math.log(9) / p)).toBeGreaterThan(0.95);
    expect(metrics.riseS! / (Math.log(9) / p)).toBeLessThan(1.1);
    expect(metrics.overshoot).toBe(0);
  });

  it('works the same for a step to the other side', () => {
    const a = analyseStep(secondOrder(12, 0.5, 20 * DEG), 'stick');
    const b = analyseStep(secondOrder(12, 0.5, -20 * DEG), 'stick');
    expect(b.verdict).toBe(a.verdict);
    expect(b.metrics.overshoot).toBeCloseTo(a.metrics.overshoot, 6);
    expect(b.metrics.settleS).toBe(a.metrics.settleS);
  });

  it.each<[string, StepTrace]>([
    ['good', secondOrder(14, 0.75, 20 * DEG)],
    ['overshoot', secondOrder(14, 0.35, 20 * DEG)],
    ['oscillating', secondOrder(25, 0.03, 20 * DEG)],
    ['sluggish', secondOrder(8, 2.4, 20 * DEG)],
    ['offset', secondOrder(14, 0.75, 20 * DEG, 1.6, 0.8)],
    ['no-reaction', secondOrder(14, 0.75, 20 * DEG, 1.6, 0)],
  ])('calls it %s', (verdict, trace) => {
    const r = analyseStep(trace, 'stick');
    // A response that ends short of its set point is measured against the set point.
    expect(r.verdict).toBe(verdict === 'no-reaction' ? 'offset' : verdict);
  });

  it('calls a program that never moved its set point "no reaction"', () => {
    const n = 900;
    expect(analyseStep({ dt: DT, lead: LEAD, setpoint: new Float32Array(n), actual: new Float32Array(n) }, 'stick').verdict).toBe('no-reaction');
  });

  it('calls a tumble lost', () => {
    const t = secondOrder(14, 0.75, 20 * DEG);
    for (let i = 300; i < t.actual.length; i++) t.actual[i] = Math.min(60 * DEG, t.actual[i]! + (i - 300) * 0.003);
    expect(analyseStep(t, 'stick').verdict).toBe('lost');
  });

  it('ignores the wandering of a drone in a breeze when it counts swings', () => {
    const t = secondOrder(14, 0.75, 20 * DEG);
    for (let i = 0; i < t.actual.length; i++) t.actual[i]! += (0.6 * Math.sin(i * DT * 8.2) + 0.3 * Math.sin(i * DT * 18.1 + 1)) * DEG;
    const r = analyseStep(t, 'stick');
    expect(r.metrics.swings).toBeLessThanOrEqual(1);
    expect(r.verdict).toBe('good');
  });

  it('survives a trace of zeros after a knock without dividing by zero', () => {
    const n = 900;
    const r = analyseStep({ dt: DT, lead: LEAD, setpoint: new Float32Array(n), actual: new Float32Array(n) }, 'knock');
    expect(r.verdict).toBe('no-reaction');
    expect(Object.values(r.metrics).every((x) => x === null || !Number.isNaN(x))).toBe(true);
  });
});

/** Runs the tester on a stand, like the bench does. */
const step = (fw: () => FirmwareModule, rig: 'roll' | 'pitch' | 'tether' | 'clamp', axis: StepAxis, input: StepInput, o: { size?: number; throttle?: number; id?: string; build?: ReturnType<typeof getPreset>['build'] } = {}): StepResult => {
  const f = new Flight({ build: o.build ?? getPreset(o.id ?? 'freestyle-5').build, firmware: fw, rig });
  const test = new StepTest(f.session, { axis, input, size: o.size ?? 0.5, throttle: o.throttle ?? 0.5 });
  for (let i = 0; i < 6000; i++) {
    const r = test.tick(f.session);
    if (r) {
      expect(f.session.sticks.arm).toBe(false);
      expect(f.session.sticks.throttle).toBe(0);
      return r;
    }
    f.session.advance();
  }
  throw new Error('The test never ended.');
};

describe('step test on the stands', () => {
  it.each(PRESETS.map((p) => p.id))('passes the PID template on %s: stick on the seesaw, knock on the tether', async (id) => {
    const fw = await template('02_Stabilized_Quad_PID.ts');
    for (const [rig, axis, input] of [['roll', 'roll', 'stick'], ['pitch', 'pitch', 'stick'], ['tether', 'roll', 'knock'], ['tether', 'yaw', 'knock']] as const) {
      const r = step(fw, rig, axis, input, { id });
      expect(r, `${rig} ${axis} ${input}`).toMatchObject({ ok: true, verdict: 'good' });
      if (r.ok && input === 'stick') expect(r.metrics.sizeRad / DEG).toBeGreaterThan(15);
    }
  });

  it('notices bad gains, each in its own way', async () => {
    const edited = (from: string, to: string) =>
      template('02_Stabilized_Quad_PID.ts', (s) => {
        expect(s).toContain(from);
        return s.replace(from, to);
      });
    const lazy = step(await edited('const ANGLE = 0.2;', 'const ANGLE = 0.03;'), 'roll', 'roll', 'stick');
    expect(lazy).toMatchObject({ ok: true, verdict: 'sluggish' });
    const eager = step(await edited('const ANGLE = 0.2;', 'const ANGLE = 0.7;'), 'roll', 'roll', 'stick');
    expect(eager).toMatchObject({ ok: true, verdict: 'overshoot' });
    const swinging = step(await edited('const ANGLE = 0.2;', 'const ANGLE = 1.5;'), 'roll', 'roll', 'stick');
    expect(swinging).toMatchObject({ ok: true, verdict: 'oscillating' });
    // The rate loop has a limit too. Beyond it the motors chase their own delay: fast, and only a degree or two wide.
    for (const p of [25, 40, 80]) {
      const rattling = step(await edited('const P = 0.85;', `const P = ${p};`), 'roll', 'roll', 'stick');
      expect(rattling, `P = ${p}`).toMatchObject({ ok: true, verdict: 'oscillating' });
    }
  });

  it('says why it could not run', async () => {
    const good = await template('02_Stabilized_Quad_PID.ts');
    const preset = getPreset('freestyle-5').build;
    const dead = Object.values(preset.wires).filter((w) => w.id.includes('BAT+') || w.id.includes('VBAT+')).reduce((b, w) => removeWire(b, w.id), preset);
    expect(step(good, 'roll', 'roll', 'stick', { build: dead })).toMatchObject({ ok: false });
    const broken = step(() => {
      throw new Error('no boot');
    }, 'roll', 'roll', 'stick');
    expect(broken).toMatchObject({ ok: false, why: 'no-boot' });
    let n = 0;
    const late = step(() => ({
      loop: (_dt, _s, rc) => {
        if (rc.armed && ++n > 1000) throw new Error('boom');
      },
    }), 'roll', 'roll', 'stick');
    expect(late).toMatchObject({ ok: false, why: 'crashed' });
  });

  it('sees that a program ignores the sticks', () => {
    const deaf = step(() => ({ loop: (_dt, _s, _rc, _state, api) => api.writeMotor(1, 0.1) }), 'clamp', 'roll', 'stick');
    expect(deaf).toMatchObject({ ok: true, verdict: 'no-reaction' });
  });

  it('feels the balance: a battery slid towards the tail lifts the nose for good when there is no integral', async () => {
    const fw = await template('02_Stabilized_Quad_PID.ts', (s) => {
      expect(s).toContain('const I = 2.2;');
      return s.replace('const I = 2.2;', 'const I = 0;');
    });
    const slid = updateConfig(getPreset('freestyle-5').build, 'battery', { slideM: 0.045 });
    const balanced = step(fw, 'pitch', 'pitch', 'knock', { size: 0.3 });
    const heavy = step(fw, 'pitch', 'pitch', 'knock', { size: 0.3, build: slid });
    if (!balanced.ok || !heavy.ok) throw new Error('did not run');
    const lean = (r: typeof heavy): number => r.trace.actual.slice(0, 90).reduce((a, x) => a + x, 0) / 90 / DEG;
    // Slid towards the tail, the weight lifts the nose.
    expect(Math.abs(lean(balanced))).toBeLessThan(2);
    expect(lean(heavy)).toBeGreaterThan(4);
  });
});
