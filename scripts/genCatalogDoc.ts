// Regenerates docs/COMPONENT_CATALOG.md from the registry, so the document cannot drift from the code.
import { writeFileSync } from 'node:fs';
import { CATALOG, GROUPS } from '../src/engine/catalog/registry.ts';
import type { ComponentSpec, SpecOf, ComponentKind } from '../src/engine/catalog/types.ts';

type Row = readonly (string | number)[];
const table = (head: readonly string[], rows: readonly Row[]): string =>
  [`| ${head.join(' | ')} |`, `|${head.map(() => ' --- |').join('')}`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

const of = <K extends ComponentKind>(kind: K): SpecOf<K>[] => CATALOG.filter((c): c is SpecOf<K> => c.kind === kind);
const mm = (v: number): string => (v * 1000).toFixed(1);
const size = (c: ComponentSpec): string => c.size.map(mm).join(' × ');

const sections: Record<string, string> = {
  frames: table(
    ['Id', 'Name', 'Mass g', 'Wheelbase mm', 'Max prop in', 'Arm strength N', 'Payload limit g', 'CdA x / y / z m²', 'Sockets'],
    of('frame').map((f) => [`\`${f.id}\``, f.name, f.massG, f.wheelbaseMm, f.maxPropInch, f.armStrengthN, f.payloadLimitG, f.dragCdA.join(' / '), f.sockets.length]),
  ),
  motors: table(
    ['Id', 'Name', 'KV', 'R_w mΩ', 'L_c µH', 'I_0 A', 'I_max A', 'Mass g', 'J_rotor kg·m²', 'τ ms', 'Cells', 'Hub'],
    of('motor').map((m) => [`\`${m.id}\``, m.name, m.kv, (m.windingResistanceOhm * 1000).toFixed(0), (m.commutationInductanceH * 1e6).toFixed(0), m.noLoadCurrentA, m.maxCurrentA, m.massG, m.rotorInertia.toExponential(1), m.motorTimeConstantS * 1000, `${m.minCells}S to ${m.maxCells}S`, m.hub]),
  ),
  propellers: table(
    ['Id', 'Name', 'D mm', 'Pitch in', 'Blades', 'kT', 'kQ', 'Figure of merit', 'Durability N', 'Mass g'],
    of('prop').map((p) => [`\`${p.id}\``, p.name, mm(p.diameterM), p.pitchInch, p.bladeCount, p.thrustCoeff, p.torqueCoeff, ((p.thrustCoeff ** 1.5 * Math.sqrt(2 / Math.PI)) / (2 * Math.PI * p.torqueCoeff)).toFixed(2), p.durabilityN, p.massG]),
  ),
  escs: table(
    ['Id', 'Name', 'Channels', 'Cont. / burst A', 'R_on mΩ', 'C_th J/K', 'h W/K', 'Protocol', 'Max cells', 'Current sensor', '5 V BEC', 'Mass g'],
    of('esc').map((e) => [`\`${e.id}\``, e.name, e.channels, `${e.continuousCurrentA} / ${e.burstCurrentA}`, (e.onResistanceOhm * 1000).toFixed(1), e.thermalMass, e.coolingCoeff, e.protocol, `${e.maxCells}S`, e.hasCurrentSensor ? 'yes' : 'no', e.regulators ? 'yes' : 'no', e.massG]),
  ),
  controllers: table(
    ['Id', 'Name', 'Loop Hz', 'Motor pins', 'UARTs', 'I²C', 'SPI', 'OSD chip', 'Baro', 'IMUs', 'Gyro noise rad/s', 'Tick budget ms', 'Mass g'],
    of('fc').map((f) => [`\`${f.id}\``, f.name, f.loopHz, f.motorPins, f.uarts, f.hasI2c ? 'yes' : 'no', f.hasSpi ? 'yes' : 'no', f.hasOsd ? 'yes' : 'no', f.hasBaro ? 'yes' : 'no', f.imuCount, f.gyroNoise, f.watchdogMs, f.massG]),
  ),
  power: table(
    ['Id', 'Name', 'Mass g', 'Key figures'],
    [
      ...of('pdb').map((p): Row => [`\`${p.id}\``, p.name, p.massG, `${p.maxCurrentA} A, 5 V and 12 V rails, current sensor`]),
      ...of('rx').map((r): Row => [`\`${r.id}\``, r.name, r.massG, `${r.latencyMs} ms latency, ${r.rangeM} m clear range, loses ${(r.obstructionLoss * 100).toFixed(0)} % RSSI behind a building`]),
    ],
  ),
  batteries: table(
    ['Id', 'Name', 'Chemistry', 'Cells', 'Capacity mAh', 'C', 'R_int mΩ', 'Size mm', 'Mass g'],
    of('battery').map((b) => [`\`${b.id}\``, b.name, b.chemistry, b.cells, b.capacityMah, b.cRating, (b.internalResistanceOhm * 1000).toFixed(1), size(b), b.massG]),
  ),
  navigation: table(
    ['Id', 'Name', 'Mass g', 'Bus', 'Key figures'],
    [
      ...of('gps').map((g): Row => [`\`${g.id}\``, g.name, g.massG, 'UART + I²C', `${g.rateHz} Hz, ${g.latencyS * 1000} ms latency, σ ${g.openSkySigmaM} m under open sky`]),
      ...of('baro').map((b): Row => [`\`${b.id}\``, b.name, b.massG, 'I²C', `σ ${b.noiseM} m`]),
      ...of('flow').map((f): Row => [`\`${f.id}\``, f.name, f.massG, 'UART or SPI', `flow to ${f.maxFlowHeightM} m, ToF to ${f.maxRangeM} m`]),
      ...of('lidar').map((l): Row => [`\`${l.id}\``, l.name, l.massG, 'UART', `${l.azimuthOptions.join('/')} azimuths × ${l.elevationsDeg.length} elevations (${l.elevationsDeg.join(', ')}°), ${l.maxRangeM} m, ${l.scanHz} Hz`]),
      ...of('sonar').map((s): Row => [`\`${s.id}\``, s.name, s.massG, 'I²C', `front, right, back, left to ${s.maxRangeM} m`]),
    ],
  ),
  imaging: table(
    ['Id', 'Name', 'Mass g', 'Key figures'],
    [
      ...of('camera').map((c): Row => [`\`${c.id}\``, c.name, c.massG, `${c.fovDeg}° field of view, ${c.latencyMs} ms latency, ${c.gimbal ? '2-axis gimbal' : `tilt 0 to ${c.maxTiltDeg}°`}, ${c.analog ? 'analog' : 'digital'}`]),
      ...of('vtx').map((v): Row => [`\`${v.id}\``, v.name, v.massG, `${v.powerLevelsMw.join(' / ')} mW`]),
      ...of('antenna').map((a): Row => [`\`${a.id}\``, a.name, a.massG, `${a.gainDbi} dBi`]),
    ],
  ),
  payload: table(
    ['Id', 'Name', 'Mass g', 'Key figures'],
    [
      ...of('cargo').map((c): Row => [`\`${c.id}\``, c.name, c.massG, `${c.payloadMassG} g parcel, released by \`api.releasePayload()\``]),
      ...of('led').map((l): Row => [`\`${l.id}\``, l.name, l.massG, `${l.leds} LEDs, \`api.setLed()\``]),
      ...of('buzzer').map((b): Row => [`\`${b.id}\``, b.name, b.massG, '`api.setBuzzer()`']),
    ],
  ),
};

const doc = `# Component catalog

Generated from \`src/engine/catalog\` by \`npm run docs:catalog\`. Do not edit the tables by hand.

${CATALOG.length} components in ${GROUPS.length} groups.

## Schema

Every component is a member of the \`ComponentSpec\` union in \`catalog/types.ts\`. The shared part of the schema:

| Field | Meaning | Used by |
| --- | --- | --- |
| \`massG\`, \`solids\` | mass and the primitive solids it is spread over | mass, centre of mass and inertia tensor |
| \`size\` | bounding box in metres, origin at the centre of the mounting face, y up | fit rules, contact probes, meshes |
| \`pads\` | solder pads: id, electrical role, position | circuit graph, 3D wiring |
| \`bonds\` | pads that are one piece of copper | short-circuit detection through boards |
| \`supply\` | pads, voltage window and current | power check, avionics load on the battery |
| \`regulators\` | input pads, output pads, voltage, drop-out | 5 V and 12 V rails |

There are no decorative numbers: a figure that appears below is read by the solver, the physics or a mounting rule.

## Mounting rules (\`workbench/compat.ts\`)

| Verdict | Colour | Examples |
| --- | --- | --- |
| Fits | green | matching hub, hole pattern and clearance |
| Fits with a warning | amber | propeller tips over the centre plates, pack above the motor or ESC rating, bodies touching, propeller hand against motor spin |
| Does not fit | red | wrong hub, stator wider than the arm, propeller hits its neighbour or the duct, 4-in-1 board on an arm |

A part with a red verdict that is already installed (for example after a frame swap) keeps the drone on the ground.

${GROUPS.map((g) => `## ${g.label}\n\n${sections[g.id]}`).join('\n\n')}
`;

writeFileSync(new URL('../docs/COMPONENT_CATALOG.md', import.meta.url), doc);
console.log(`docs/COMPONENT_CATALOG.md: ${CATALOG.length} components`);
