import { clamp } from '../math/index.ts';

/**
 * Sky from first principles: sunlight scattered once by air (Rayleigh) and haze (Mie), with ozone absorption and a small
 * isotropic term for light that is scattered more often. The renderer bakes the same integral into a texture; this copy
 * gives the colour of the sun and the ambient light, and keeps the shader honest in the tests.
 */
export type Rgb = [number, number, number];
export type Dir = readonly [x: number, y: number, z: number];

export const ATMOSPHERE = {
  ground: 6360e3,
  top: 6460e3,
  rayleigh: [5.802e-6, 13.558e-6, 33.1e-6] as Rgb,
  rayleighH: 8000,
  mie: 4.2e-6,
  mieAbsorb: 0.5e-6,
  mieH: 1200,
  g: 0.78,
  ozone: [0.65e-6, 1.881e-6, 0.085e-6] as Rgb,
  /** Brightness of the sun above the air, in the units of the renderer: a white wall facing it shows this value. */
  sun: 4.4,
} as const;

const VIEW_STEPS = 24;
const LIGHT_STEPS = 8;
const EYE = 60;

/** Latitude of the city and a date in late spring. */
const LATITUDE = (36 * Math.PI) / 180;
const DECLINATION = (12 * Math.PI) / 180;

/** Direction to the sun at a time of day in hours, solar time. x east, y up, z south. */
export const sunDirection = (hour: number): Dir => {
  const h = ((hour - 12) / 24) * 2 * Math.PI;
  const up = Math.sin(LATITUDE) * Math.sin(DECLINATION) + Math.cos(LATITUDE) * Math.cos(DECLINATION) * Math.cos(h);
  const south = Math.sin(LATITUDE) * Math.cos(DECLINATION) * Math.cos(h) - Math.cos(LATITUDE) * Math.sin(DECLINATION);
  return [-Math.cos(DECLINATION) * Math.sin(h), up, south];
};

/** The moon is up when the sun is not: a full one, a little off the opposite point so that it stands higher. */
export const moonDirection = (hour: number): Dir => {
  const [x, y, z] = sunDirection(hour);
  const v: Dir = [-x * 0.8 + 0.25, Math.max(0.12, -y * 0.8 + 0.25), -z * 0.8 + 0.35];
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Distance along a ray from height `r` to a sphere, or -1. */
const toSphere = (r: number, mu: number, radius: number, far: boolean): number => {
  const d = radius * radius - r * r * (1 - mu * mu);
  if (d < 0) return -1;
  const t = -r * mu + (far ? Math.sqrt(d) : -Math.sqrt(d));
  return t > 0 ? t : -1;
};

const ozoneAt = (h: number): number => Math.max(0, 1 - Math.abs(h - 25e3) / 15e3);

/** Share of the light that gets through from height `h` towards an elevation with sine `mu`. Zero below the horizon. */
export const transmittance = (h: number, mu: number, haze: number): Rgb => {
  const A = ATMOSPHERE;
  const r = A.ground + h;
  if (toSphere(r, mu, A.ground, false) > 0) return [0, 0, 0];
  const end = toSphere(r, mu, A.top, true);
  let a = 0;
  let b = 0;
  let c = 0;
  // Samples get wider with the distance: most of the air is near the ground.
  for (let i = 0; i < LIGHT_STEPS; i++) {
    const t0 = end * (i / LIGHT_STEPS) ** 2;
    const t1 = end * ((i + 1) / LIGHT_STEPS) ** 2;
    const t = (t0 + t1) / 2;
    const y = Math.sqrt(r * r + t * t + 2 * r * t * mu) - A.ground;
    a += Math.exp(-y / A.rayleighH) * (t1 - t0);
    b += Math.exp(-y / A.mieH) * (t1 - t0);
    c += ozoneAt(y) * (t1 - t0);
  }
  const m = (A.mie + A.mieAbsorb) * haze * b;
  return [0, 1, 2].map((i) => Math.exp(-(A.rayleigh[i]! * a + m + A.ozone[i]! * c))) as Rgb;
};

/** Radiance of the sky in direction `d` with the sun at `s`. `haze` 1 is a clear day, 6 is murky. */
export const skyRadiance = (d: Dir, s: Dir, haze: number): Rgb => {
  const A = ATMOSPHERE;
  const mu = Math.max(d[1], 0.001);
  const nu = d[0] * s[0] + d[1] * s[1] + d[2] * s[2];
  const pr = (3 / (16 * Math.PI)) * (1 + nu * nu);
  const g = A.g;
  const pm = ((3 / (8 * Math.PI)) * (1 - g * g) * (1 + nu * nu)) / ((2 + g * g) * (1 + g * g - 2 * g * nu) ** 1.5);
  const r0 = A.ground + EYE;
  const end = toSphere(r0, mu, A.top, true);
  const out: Rgb = [0, 0, 0];
  let a = 0;
  let b = 0;
  let c = 0;
  for (let i = 0; i < VIEW_STEPS; i++) {
    const t0 = end * (i / VIEW_STEPS) ** 2;
    const t1 = end * ((i + 1) / VIEW_STEPS) ** 2;
    const w = t1 - t0;
    const t = (t0 + t1) / 2;
    const r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * mu);
    const y = r - A.ground;
    const ra = Math.exp(-y / A.rayleighH) * w;
    const mi = Math.exp(-y / A.mieH) * w * haze;
    const oz = ozoneAt(y) * w;
    const sun = transmittance(y, (r0 * s[1] + t * nu) / r, haze);
    for (let k = 0; k < 3; k++) {
      const depth = A.rayleigh[k]! * (a + ra / 2) + (A.mie + A.mieAbsorb) * (b + mi / 2) + A.ozone[k]! * (c + oz / 2);
      const sr = A.rayleigh[k]! * ra;
      const sm = A.mie * mi;
      out[k]! += Math.exp(-depth) * sun[k]! * (sr * (pr + MULTI) + sm * (pm + MULTI));
    }
    a += ra;
    b += mi;
    c += oz;
  }
  for (let k = 0; k < 3; k++) out[k]! *= A.sun * Math.PI;
  return out;
};

/** Light that has been scattered more than once, as an extra isotropic phase function. */
export const MULTI = 0.045;

/** First-order spherical harmonics of the light from above and from the ground: outgoing = albedo · (c0 + c1·n). */
export type Ambient = readonly [Rgb, Rgb, Rgb, Rgb];

export interface Daylight {
  readonly sun: Dir;
  readonly moon: Dir;
  /** Direction and colour of the light that casts the shadows: the sun, or the moon at night. */
  readonly light: Dir;
  readonly color: Rgb;
  readonly ambient: Ambient;
  /** Lamps on, 0 to 1. */
  readonly lamps: number;
  /** Share of lit rooms in offices, homes and shops. */
  readonly rooms: Rgb;
  /** 0 to 1 for the optical flow sensor. */
  readonly level: number;
  readonly exposure: number;
}

const ramp = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Glow of the city against the night sky. */
export const CITY_GLOW: Rgb = [0.0065, 0.0085, 0.0145];

const SAMPLES: readonly Dir[] = Array.from({ length: 48 }, (_, i) => {
  const y = (i + 0.5) / 48;
  const r = Math.sqrt(1 - y * y);
  const a = i * 2.399963229728653;
  return [r * Math.cos(a), y, r * Math.sin(a)];
});

const luma = (c: Rgb): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

/** Everything about the light that follows from the time of day. `cloud` 0 to 1 covers the sun and evens out the sky. */
export const daylight = (hour: number, haze: number, cloud: number): Daylight => {
  const sun = sunDirection(hour);
  const moon = moonDirection(hour);
  const direct = transmittance(EYE, sun[1], haze).map((x) => x * ATMOSPHERE.sun * (1 - 0.93 * cloud)) as Rgb;
  // Refraction and the size of the disc: it fades instead of being switched off at the horizon.
  const above = ramp(-0.012, 0.03, sun[1]);
  const night = ramp(-0.04, -0.16, sun[1]);
  const useMoon = sun[1] < -0.03;
  const color = (useMoon ? [0.05 * night, 0.066 * night, 0.1 * night].map((x) => x * (1 - 0.8 * cloud)) : direct.map((x) => x * above)) as Rgb;

  const c: [Rgb, Rgb, Rgb, Rgb] = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const w = 1 / SAMPLES.length / 2;
  const total: Rgb = [0, 0, 0];
  for (const d of SAMPLES) {
    const l = skyRadiance(d, sun, haze);
    for (let k = 0; k < 3; k++) {
      const v = l[k]! * (1 - 0.25 * cloud) + CITY_GLOW[k]! * (1 + 0.6 * cloud);
      total[k]! += v / SAMPLES.length;
      c[0][k]! += v * w;
      // Cosine lobe: the linear band carries a factor of 2/3 · 3.
      for (let q = 0; q < 3; q++) c[q + 1]![k]! += v * d[q]! * w * 2;
    }
  }
  if (cloud > 0) {
    // Under clouds the sky is grey.
    for (const band of c) {
      const g = luma(band);
      for (let k = 0; k < 3; k++) band[k]! += (g * [0.97, 1, 1.05][k]! - band[k]!) * 0.75 * cloud;
    }
  }
  // Bounce from streets and walls: lit by the sun and the sky, reflecting about a sixth, seen from the lower half.
  for (let k = 0; k < 3; k++) {
    // Light that has been to and fro between the houses a few times comes from everywhere.
    c[0][k]! *= 1.25;
    const bounce = [0.24, 0.215, 0.185][k]! * (color[k]! * Math.max(useMoon ? moon[1] : sun[1], 0.05) * 0.9 + total[k]!);
    c[0][k]! += bounce / 2;
    c[2][k]! -= bounce / 2;
  }
  const bright = luma(c[0]) + luma(color) * 0.28 * Math.max(useMoon ? moon[1] : sun[1], 0.12);
  const lamps = 1 - ramp(0.035, 0.11, sun[1] + (cloud > 0.7 ? -0.03 : 0));
  const h = ((hour % 24) + 24) % 24;
  const evening = h < 12 ? h + 24 : h;
  const gloom = 1 - ramp(0.02, 0.45, sun[1] * (1 - 0.5 * cloud));
  return {
    sun, moon, light: useMoon ? moon : sun, color, ambient: c, lamps,
    rooms: [
      0.1 + gloom * 0.58 * (1 - 0.8 * ramp(18.6, 23, evening)) * (evening > 28 ? ramp(31, 29.5, evening) * 0.4 + 0.2 : 1),
      0.03 + gloom * 0.5 * (1 - 0.88 * ramp(22, 25, evening)),
      0.3 + gloom * 0.65 * (1 - 0.7 * ramp(22, 24.5, evening)),
    ],
    level: clamp(bright * 6, 0.02, 1),
    // The eye adapts, but not all the way: night stays darker than day.
    exposure: 0.86 / (bright + 0.03) ** 0.62,
  };
};
