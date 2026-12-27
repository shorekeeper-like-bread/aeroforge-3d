// Prints the static full-throttle point of every sensible motor/propeller/battery pair next to bench-test targets.
import { getSpec } from '../src/engine/catalog/registry.ts';
import { makeRotor, motorCurrent, motorPower, steadySpeed } from '../src/engine/physics/propulsion.ts';
import { openCircuitVoltage, packResistance } from '../src/engine/physics/battery.ts';
import { GRAVITY, TAU } from '../src/engine/math/index.ts';

const CASES = [
  ['motor-1404-3800', 'prop-3x3x3', 'bat-4s-1550', 'esc-45a-4in1', 4, 1.12, '345 g, 41k rpm, 10 to 12 A'],
  ['motor-2207-1950', 'prop-5x43x3', 'bat-6s-1300', 'esc-45a-4in1', 4, 1, '1500 g, 28.5k rpm, 40 A'],
  ['motor-2207-1950', 'prop-5x35x3', 'bat-6s-1300', 'esc-45a-4in1', 4, 1, '1200 g, 31k rpm, 26 to 30 A'],
  ['motor-2306-2450', 'prop-5x51x2', 'bat-4s-1550', 'esc-45a-4in1', 4, 1, '1300 g, 27k rpm, 36 A'],
  ['motor-2807-1300', 'prop-7x4x3', 'bat-6s-6000', 'esc-65a-4in1', 4, 1, '2100 g, 17.8k rpm, 42 A'],
  ['motor-3115-900', 'prop-8x45x3', 'bat-6s-6000', 'esc-60a-arm', 6, 1, '2950 g, 15.3k rpm, 50 A'],
] as const;

for (const [m, p, b, e, n, gain, target] of CASES) {
  const r = makeRotor(getSpec(m, 'motor'), getSpec(p, 'prop'), getSpec(e, 'esc'), gain, true);
  const bat = getSpec(b, 'battery');
  let v = openCircuitVoltage(bat, 0.95);
  let w = 1000;
  let i = 0;
  for (let k = 0; k < 60; k++) {
    w = steadySpeed(r, r.cq, v, w);
    i = motorCurrent(r, r.cq * w * w, 0);
    v += 0.4 * (openCircuitVoltage(bat, 0.95) - (packResistance(bat, 0.95) * n * motorPower(r, w, i)) / v - v);
  }
  const thrust = (r.ct * w * w * 1000) / GRAVITY;
  const power = motorPower(r, w, i);
  console.log(`${m} + ${p} on ${b}: ${thrust.toFixed(0)} g, ${((w * 60) / TAU / 1000).toFixed(1)}k rpm, ${i.toFixed(1)} A phase, ${(power / v).toFixed(1)} A bus, ${v.toFixed(1)} V, ${(thrust / power).toFixed(2)} g/W, tau ${(r.tau * 1000).toFixed(0)} ms   target ${target}`);
}
