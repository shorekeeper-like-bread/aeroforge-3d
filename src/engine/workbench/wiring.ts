import type { PadNet } from '../catalog/types.ts';
import { getComponent } from '../catalog/registry.ts';
import type { DroneBuild, PadRef, Wire } from './build.ts';
import { addWire, padKey, removeWire, rewire } from './build.ts';
import type { ResolvedCircuit } from './circuitGraph.ts';

/** All wires soldered to a pad, with the end that sits on it. */
export const wiresAt = (build: DroneBuild, ref: PadRef): { wire: Wire; end: 'a' | 'b'; other: PadRef }[] => {
  const key = padKey(ref);
  return build.wires.flatMap((wire): { wire: Wire; end: 'a' | 'b'; other: PadRef }[] =>
    padKey(wire.a) === key ? [{ wire, end: 'a', other: wire.b }] : padKey(wire.b) === key ? [{ wire, end: 'b', other: wire.a }] : []);
};

export interface PadOption {
  readonly ref: PadRef;
  readonly net: PadNet;
}

export const allPads = (build: DroneBuild): PadOption[] =>
  build.parts.flatMap((p) => getComponent(p.componentId).pads.map((pad) => ({ ref: { part: p.socketId, pad: pad.id }, net: pad.net })));

/** ESC input pad that drives a motor, found by following its phase leads. */
export const signalPad = (circuit: ResolvedCircuit, motor: number): PadRef | null => {
  const route = circuit.motorRoutes[motor - 1];
  return route ? { part: route.esc, pad: `S${route.channel}` } : null;
};

/**
 * Moves the signal wire of a motor to another FC pin, as one would with a soldering iron. A wire that already sits on that
 * pin changes places with it, so that no motor is lost by accident. A motor without a signal wire has nothing to trade: it
 * joins the pin, and the circuit check reports that both motors now follow the same output.
 */
export const assignMotorPin = (build: DroneBuild, circuit: ResolvedCircuit, motor: number, pin: number): DroneBuild => {
  const sig = signalPad(circuit, motor);
  if (!sig) return build;
  const to: PadRef = { part: 'fc', pad: `M${pin}` };
  const isFcPin = (r: PadRef): boolean => r.part === 'fc' && /^M\d$/.test(r.pad);
  const mine = wiresAt(build, sig).find((w) => isFcPin(w.other));
  if (mine && padKey(mine.other) === padKey(to)) return build;
  if (!mine) return addWire(build, sig, to);
  let next = removeWire(build, mine.wire.id);
  for (const t of wiresAt(build, to)) next = rewire(next, t.wire.id, t.end, mine.other);
  return addWire(next, sig, to);
};
