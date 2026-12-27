import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, SRGBColorSpace, UnsignedByteType } from 'three';
import type { Texture } from 'three';
import { Rng, clamp } from '../math/index.ts';

const tile = (size: number, srgb: boolean, pixel: (x: number, y: number, out: Uint8Array, at: number) => void): DataTexture => {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) pixel(x, y, data, (y * size + x) * 4);
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return t;
};

/** 2x2 twill: every tow passes over two and under two, and each row is shifted by one. */
export const carbonTextures = (): { map: Texture; normal: Texture } => {
  const SIZE = 128;
  const TOWS = 4;
  const T = SIZE / TOWS;
  const rng = new Rng(3);
  const grain = Array.from({ length: SIZE }, () => rng.range(-1, 1));
  const sample = (x: number, y: number): { warp: boolean; across: number; along: number } => {
    const i = Math.floor(x / T);
    const j = Math.floor(y / T);
    const warp = (i + j) % 4 < 2;
    const fx = (x % T) / T;
    const fy = (y % T) / T;
    // Where along its two-cell float this tow is.
    const k = warp ? ((j + i) % 4) + fy : ((i + j) % 4) - 2 + fx;
    return { warp, across: (warp ? fx : fy) * 2 - 1, along: k - 1 };
  };
  return {
    map: tile(SIZE, true, (x, y, out, at) => {
      const s = sample(x, y);
      const fibre = grain[s.warp ? x : (y + 31) % SIZE]! * 5;
      const edge = 1 - 0.62 * Math.abs(s.across) ** 5;
      const v = clamp(((s.warp ? 47 : 34) + fibre) * edge * (1 - 0.2 * s.along * s.along), 6, 90);
      out[at] = v;
      out[at + 1] = v * 1.03;
      out[at + 2] = v * 1.09;
      out[at + 3] = 255;
    }),
    normal: tile(SIZE, false, (x, y, out, at) => {
      const s = sample(x, y);
      const bend = s.along * 0.34;
      const round = s.across * 0.3;
      const nx = s.warp ? round : bend;
      const ny = s.warp ? bend : round;
      out[at] = 127.5 + 127.5 * nx;
      out[at + 1] = 127.5 + 127.5 * ny;
      out[at + 2] = 127.5 + 127.5 * Math.sqrt(1 - nx * nx - ny * ny);
      out[at + 3] = 255;
    }),
  };
};

/** Fine streaks of a brushed or turned surface, in the green (roughness) channel. */
export const brushedTexture = (): Texture => {
  const SIZE = 128;
  const rng = new Rng(17);
  const rows = Array.from({ length: SIZE }, () => rng.range(0.55, 1));
  const cols = Array.from({ length: SIZE }, () => rng.range(-0.05, 0.05));
  return tile(SIZE, false, (x, y, out, at) => {
    const v = clamp(rows[y]! + cols[(x + y * 7) % SIZE]!, 0, 1) * 255;
    out[at] = v;
    out[at + 1] = v;
    out[at + 2] = 255;
    out[at + 3] = 255;
  });
};

export const canvasTexture = (el: HTMLCanvasElement, srgb: boolean): CanvasTexture => {
  const t = new CanvasTexture(el);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = SRGBColorSpace;
  return t;
};
