import type { BatterySpec } from '../catalog/types.ts';
import { clamp, interpolate } from '../math/index.ts';

/** Below zero the pack is over-discharged and its voltage collapses, so nothing flies on an empty battery. */
const SOC = [-0.04, 0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] as const;
/** Open-circuit cell voltage against state of charge. */
const CELL_V = {
  LiPo: [1.6, 3.2, 3.45, 3.6, 3.73, 3.77, 3.79, 3.82, 3.87, 3.92, 3.98, 4.06, 4.2],
  LiIon: [1.2, 2.5, 2.85, 3.05, 3.27, 3.41, 3.52, 3.62, 3.72, 3.82, 3.92, 4.02, 4.15],
} as const;

/** Per-cell voltage at which ESCs start to cut power. */
export const CUTOFF_V = { LiPo: 3.0, LiIon: 2.6 } as const;

export const openCircuitVoltage = (b: BatterySpec, soc: number): number => interpolate(SOC, CELL_V[b.chemistry], soc) * b.cells;

/**
 * Terminal voltage of a pack feeding a constant-power load: the upper root of V² − Voc V + P R = 0.
 * Past the maximum power point the pack can only hold Voc / 2.
 */
export const loadedVoltage = (voc: number, r: number, watts: number): number => (voc + Math.sqrt(Math.max(0, voc * voc - 4 * watts * r))) / 2;

/** Internal resistance climbs steeply once the pack is nearly empty. */
export const packResistance = (b: BatterySpec, soc: number): number =>
  b.internalResistanceOhm * (1 + 2.2 * clamp((0.15 - soc) / 0.15, 0, 1) ** 2);
