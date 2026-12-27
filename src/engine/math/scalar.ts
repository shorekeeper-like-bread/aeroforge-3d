export const DEG = Math.PI / 180;
export const TAU = Math.PI * 2;
export const GRAVITY = 9.80665;
export const AIR_DENSITY = 1.225;
export const INCH = 0.0254;
export const RPM_TO_RAD = TAU / 60;

export const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Lengths without the boxing and the overflow care of `Math.hypot`, for the 500 Hz loop. */
export const len2 = (x: number, y: number): number => Math.sqrt(x * x + y * y);
export const len3 = (x: number, y: number, z: number): number => Math.sqrt(x * x + y * y + z * z);

export const smoothstep = (lo: number, hi: number, x: number): number => {
  const t = clamp((x - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Wraps an angle to (−π, π]. */
export const wrapPi = (a: number): number => {
  const w = a - TAU * Math.floor((a + Math.PI) / TAU);
  return w <= -Math.PI ? w + TAU : w;
};

/** Piecewise-linear lookup; `xs` ascending. Clamps outside the table. */
export const interpolate = (xs: readonly number[], ys: readonly number[], x: number): number => {
  const n = xs.length;
  if (x <= xs[0]!) return ys[0]!;
  if (x >= xs[n - 1]!) return ys[n - 1]!;
  let i = 1;
  while (xs[i]! < x) i++;
  const t = (x - xs[i - 1]!) / (xs[i]! - xs[i - 1]!);
  return ys[i - 1]! + (ys[i]! - ys[i - 1]!) * t;
};
