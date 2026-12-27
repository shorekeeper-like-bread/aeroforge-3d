import { GRAVITY } from '../math/index.ts';
import { loadedVoltage, openCircuitVoltage, packResistance } from './battery.ts';
import type { DroneModel } from './droneModel.ts';
import type { RotorLoad } from './propulsion.ts';
import { motorCurrent, motorPower, rotorAero, steadySpeed } from './propulsion.ts';

export interface StaticPoint {
  thrustN: number;
  busV: number;
  busA: number;
  /** Highest phase current of any motor. */
  phaseA: number;
}

/** Steady state in still air with every motor at the same duty. */
export const staticPoint = (m: DroneModel, duty: number, soc = 0.9): StaticPoint => {
  const out: StaticPoint = { thrustN: 0, busV: 0, busA: 0, phaseA: 0 };
  if (!m.battery) return out;
  const voc = openCircuitVoltage(m.battery, soc);
  const res = packResistance(m.battery, soc);
  const load: RotorLoad = { thrust: 0, cq: 0 };
  let v = voc;
  let watts = 0;
  for (let k = 0; k < 60; k++) {
    watts = m.avionicsW;
    out.thrustN = 0;
    out.phaseA = 0;
    for (const s of m.sites) {
      if (!s.rotor || s.pin === 0) continue;
      rotorAero(s.rotor, 1000, 0, 0, 1e3, load);
      const w = steadySpeed(s.rotor, load.cq, duty * v, 1000);
      rotorAero(s.rotor, w, 0, 0, 1e3, load);
      const amps = duty > 0 ? motorCurrent(s.rotor, load.cq * w * w, 0) : 0;
      out.thrustN += load.thrust;
      out.phaseA = Math.max(out.phaseA, amps);
      watts += motorPower(s.rotor, w, amps);
    }
    const next = loadedVoltage(voc, res, watts);
    if (Math.abs(next - v) < 1e-5) break;
    v += 0.5 * (next - v);
  }
  out.busV = v;
  out.busA = watts / Math.max(v, 1);
  return out;
};

export interface Performance {
  /** All-up weight. */
  auwG: number;
  maxThrustG: number;
  twr: number;
  /** null when the drone cannot lift itself. */
  hoverThrottle: number | null;
  hoverCurrentA: number;
  /** Until 80 % of the capacity is used. */
  hoverMinutes: number;
  fullCurrentA: number;
  phaseA: number;
}

export const computePerformance = (m: DroneModel): Performance => {
  const weight = m.mass * GRAVITY;
  const full = staticPoint(m, 1);
  const out: Performance = {
    auwG: m.mass * 1000, maxThrustG: (Math.max(0, full.thrustN) / GRAVITY) * 1000, twr: Math.max(0, full.thrustN) / weight,
    hoverThrottle: null, hoverCurrentA: 0, hoverMinutes: 0, fullCurrentA: full.busA, phaseA: full.phaseA,
  };
  if (!m.battery || full.thrustN <= weight) return out;
  let lo = 0;
  let hi = 1;
  let point = full;
  for (let k = 0; k < 22; k++) {
    const mid = (lo + hi) / 2;
    point = staticPoint(m, mid, 0.6);
    if (point.thrustN < weight) lo = mid;
    else hi = mid;
  }
  out.hoverThrottle = (lo + hi) / 2;
  out.hoverCurrentA = point.busA;
  out.hoverMinutes = ((m.battery.capacityMah / 1000) * 0.8 * 60) / Math.max(point.busA, 0.1);
  return out;
};
