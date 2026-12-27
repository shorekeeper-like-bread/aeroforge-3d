import { PRESETS } from '../src/engine/workbench/presets.ts';
import { solveCircuit } from '../src/engine/workbench/circuitGraph.ts';
import { computeMassProperties } from '../src/engine/physics/massProperties.ts';

for (const p of PRESETS) {
  const m = computeMassProperties(p.build);
  const c = solveCircuit(p.build);
  const e = m.inertia.eigenSymmetric();
  console.log(`\n${p.name}: ${(m.mass * 1000).toFixed(0)} g, CoM mm (${[m.com.x, m.com.y, m.com.z].map((v) => (v * 1000).toFixed(1)).join(', ')})`);
  console.log('  I diag', [0, 1, 2].map((i) => m.inertia.get(i, i).toExponential(3)).join(' '), ' principal', e.values.map((v) => v.toExponential(3)).join(' '));
  console.log('  wires', p.build.wires.length, 'canArm', c.canArm, 'video', JSON.stringify(c.video), 'sense', c.currentSense, c.voltageSense);
  console.log('  routes', c.motorRoutes.map((r) => (r ? `M${r.motor}<-${r.pin}@${r.esc}#${r.channel}` : '-')).join(' '));
  console.log('  devices', Object.entries(c.devices).map(([k, d]) => `${k}:${d.ok ? d.bus : `X(${d.note})`}`).join(' '));
  for (const i of c.issues) console.log(`  [${i.severity}] ${i.code} ${i.message}`);
}
