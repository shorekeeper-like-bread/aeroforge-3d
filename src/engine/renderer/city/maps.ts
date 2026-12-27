import type { DataTexture } from 'three';
import { DataTexture as Texture2D, LinearFilter, RGBAFormat, UnsignedByteType } from 'three';
import type { City } from '../../city/cityGenerator.ts';
import { LOOK, LOOK_STRIDE, TAG } from '../../city/cityGenerator.ts';
import { MAP_HALF } from './common.ts';

/** Texel (0, 0) is the south-west corner: the row counts north. */
const bytes = (data: Uint8Array, n: number): DataTexture => {
  const t = new Texture2D(data, n, n, RGBAFormat, UnsignedByteType);
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
};

const byte = (x: number): number => Math.max(0, Math.min(255, Math.round(x * 255)));

/** Red: share of the sky seen from the street. Green: height of the houses around, /180. */
export const opennessMap = (city: City): DataTexture => {
  const N = 256;
  const cell = (MAP_HALF * 2) / N;
  const height = new Float32Array(N * N);
  const { data, tag, count } = city.prims;
  for (let i = 0; i < count; i++) {
    if (tag[i] !== TAG.wall) continue;
    const o = i * 8;
    const c = Math.abs(data[o + 6]!);
    const s = Math.abs(data[o + 7]!);
    const ex = data[o + 3]! * c + data[o + 5]! * s;
    const ez = data[o + 3]! * s + data[o + 5]! * c;
    const top = data[o + 1]! + data[o + 4]!;
    const x0 = Math.max(0, Math.round((data[o]! - ex + MAP_HALF) / cell));
    const x1 = Math.min(N, Math.round((data[o]! + ex + MAP_HALF) / cell));
    const y0 = Math.max(0, Math.round((MAP_HALF - data[o + 2]! - ez) / cell));
    const y1 = Math.min(N, Math.round((MAP_HALF - data[o + 2]! + ez) / cell));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) height[y * N + x] = Math.max(height[y * N + x]!, top);
  }
  const DIRS = 12;
  const STEPS = [1, 2, 3, 5, 8, 13, 20];
  const out = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let open = 0;
      let around = 0;
      for (let d = 0; d < DIRS; d++) {
        const a = (d / DIRS) * Math.PI * 2;
        let slope = 0;
        for (const s of STEPS) {
          const px = Math.round(x + Math.cos(a) * s);
          const py = Math.round(y + Math.sin(a) * s);
          if (px < 0 || py < 0 || px >= N || py >= N) break;
          const h = height[py * N + px]!;
          if (s <= 8) around += h / (DIRS * 5);
          slope = Math.max(slope, h / (s * cell));
        }
        // Share of a cosine-weighted sky above this horizon.
        open += 1 / (1 + slope * slope);
      }
      const o = (y * N + x) * 4;
      out[o] = byte(open / DIRS);
      // Average over the free places as well, so it is scaled up to the height of the fronts.
      out[o + 1] = byte((around * 1.7) / 180);
      out[o + 3] = 255;
    }
  }
  return bytes(out, N);
};

/** Light of the street lamps and signs on the ground, as a square root. */
export const lampMap = (city: City): DataTexture => {
  const N = 1024;
  const cell = (MAP_HALF * 2) / N;
  const sum = new Float32Array(N * N * 3);
  const splat = (x: number, z: number, high: number, power: number, color: number): void => {
    const px = (x + MAP_HALF) / cell - 0.5;
    const py = (MAP_HALF - z) / cell - 0.5;
    const reach = Math.ceil(17 / cell);
    const lin = [16, 8, 0].map((k) => (((color >> k) & 255) / 255) ** 2.2);
    for (let y = Math.max(0, Math.floor(py) - reach); y <= Math.min(N - 1, Math.floor(py) + reach); y++) {
      for (let q = Math.max(0, Math.floor(px) - reach); q <= Math.min(N - 1, Math.floor(px) + reach); q++) {
        const r2 = ((q - px) ** 2 + (y - py) ** 2) * cell * cell;
        const edge = Math.max(0, 1 - r2 / 289);
        // Inverse square with the cosine at the ground.
        const e = (power * high * edge) / (r2 + high * high) ** 1.5;
        for (let k = 0; k < 3; k++) sum[(y * N + q) * 3 + k]! += e * lin[k]!;
      }
    }
  };
  const { data, tag, count } = city.prims;
  for (let i = 0; i < count; i++) {
    const o = i * 8;
    if (tag[i] === TAG.lantern) splat(data[o]!, data[o + 2]!, data[o + 1]!, 44, 0xffd2a0);
    else if (tag[i] === TAG.trim && city.look[i * LOOK_STRIDE] === LOOK.glow && data[o + 1]! < 22) splat(data[o]!, data[o + 2]!, Math.max(4, data[o + 1]!), 14, city.look[i * LOOK_STRIDE + 3]!);
  }
  const out = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    for (let k = 0; k < 3; k++) out[i * 4 + k] = byte(Math.sqrt(sum[i * 3 + k]!));
    out[i * 4 + 3] = 255;
  }
  return bytes(out, N);
};
