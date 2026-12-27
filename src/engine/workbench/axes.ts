/**
 * Rotation axes keep one colour everywhere: inertia tripod, telemetry, oscilloscope. Red, teal and blue instead of the
 * usual red, green and blue: colour-blind readers can tell these apart (worst pair ΔE 12.8 on the dark panels).
 */
export const AXIS_COLOR = { roll: '#e8553f', pitch: '#2bb3a3', yaw: '#4c86f0' } as const;
export type AxisName = keyof typeof AXIS_COLOR;
