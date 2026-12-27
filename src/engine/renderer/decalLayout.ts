import type { Triple } from '../catalog/types.ts';
import { BATTERIES } from '../catalog/electronics.ts';
import { FRAMES } from '../catalog/frames.ts';

/**
 * All printed artwork (boards, labels, stickers) shares one texture, so every printed surface of the drone is one
 * material. This file only decides where each picture lives; `decals.ts` paints them.
 */
export const ATLAS_SIZE = 2048;
const PAD = 6;

interface Slot {
  /** Printed size in millimetres and resolution. */
  w: number;
  h: number;
  ppm: number;
}

const BOARDS = {
  'fc-f405': { w: 36, h: 36, ppm: 11 },
  'fc-f722': { w: 36, h: 36, ppm: 11 },
  'fc-h743': { w: 36, h: 36, ppm: 11 },
  'esc-45a-4in1': { w: 40, h: 44, ppm: 10 },
  'esc-65a-4in1': { w: 43, h: 49, ppm: 9 },
  'esc-65a-plate': { w: 34, h: 30, ppm: 8 },
  'esc-35a-arm': { w: 14.5, h: 32, ppm: 9 },
  'esc-35a-sleeve': { w: 14, h: 19, ppm: 10 },
  'esc-60a-arm': { w: 19, h: 40, ppm: 8 },
  'pdb-filtered': { w: 38, h: 38, ppm: 10 },
  'rx-elrs-24': { w: 11, h: 18, ppm: 12 },
  'rx-crossfire-915': { w: 13.5, h: 22.5, ppm: 11 },
  'vtx-1w': { w: 30, h: 30, ppm: 9 },
  'vtx-plate': { w: 20, h: 14, ppm: 10 },
  'baro-dps368': { w: 12.5, h: 12.5, ppm: 11 },
  'flow-pmw3901': { w: 19, h: 29, ppm: 9 },
  'gps-top': { w: 21, h: 21, ppm: 12 },
  'lidar-top': { w: 46, h: 46, ppm: 6 },
  'lidar-side': { w: 40, h: 10, ppm: 7 },
  'sonar-face': { w: 21, h: 16, ppm: 8 },
  'sonar-hub': { w: 14, h: 18, ppm: 9 },
  'led-rgb': { w: 52, h: 8.5, ppm: 7 },
  'parcel-top': { w: 78, h: 98, ppm: 3.4 },
  'parcel-side': { w: 98, h: 55, ppm: 3.4 },
  'parcel-end': { w: 78, h: 55, ppm: 3.4 },
  'buzzer-top': { w: 9.5, h: 9.5, ppm: 12 },
  'strap': { w: 16, h: 48, ppm: 4 },
  'chip-F405': { w: 10, h: 10, ppm: 12 },
  'chip-F722': { w: 10, h: 10, ppm: 12 },
  'chip-H743': { w: 14, h: 14, ppm: 10 },
} satisfies Record<string, Slot>;

type BoardId = keyof typeof BOARDS;
export type DecalId = BoardId | `pack-top:${string}` | `pack-side:${string}` | `frame:${string}`;

const slots = new Map<string, Slot>(Object.entries(BOARDS));
for (const b of BATTERIES) {
  const [w, h, d]: Triple = b.size;
  const ppm = Math.min(6, 440 / (d * 1000));
  slots.set(`pack-top:${b.id}`, { w: d * 1000 * 0.94, h: w * 1000 * 0.86, ppm });
  slots.set(`pack-side:${b.id}`, { w: d * 1000 * 0.94, h: h * 1000 * 0.84, ppm });
}
for (const f of FRAMES) slots.set(`frame:${f.id}`, { w: 34, h: 9, ppm: 7 });

export interface Region {
  /** Printed size in millimetres. */
  mmW: number;
  mmH: number;
  /** Pixels in the atlas. */
  x: number;
  y: number;
  w: number;
  h: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/** Shelf packing, tallest first. Deterministic, so node tests can check it without a canvas. */
const pack = (): Map<string, Region> => {
  const list = [...slots].map(([id, s]) => ({ id, mmW: s.w, mmH: s.h, w: Math.round(s.w * s.ppm), h: Math.round(s.h * s.ppm) }));
  list.sort((a, b) => b.h - a.h || b.w - a.w || (a.id < b.id ? -1 : 1));
  const out = new Map<string, Region>();
  let x = PAD;
  let y = PAD;
  let shelf = 0;
  for (const { id, mmW, mmH, w, h } of list) {
    if (x + w + PAD > ATLAS_SIZE) {
      x = PAD;
      y += shelf + PAD * 2;
      shelf = 0;
    }
    if (y + h + PAD > ATLAS_SIZE) throw new Error(`The decal atlas is full at "${id}"`);
    // Canvas rows grow downwards, texture v grows upwards.
    out.set(id, { mmW, mmH, x, y, w, h, u0: x / ATLAS_SIZE, u1: (x + w) / ATLAS_SIZE, v0: 1 - (y + h) / ATLAS_SIZE, v1: 1 - y / ATLAS_SIZE });
    x += w + PAD * 2;
    shelf = Math.max(shelf, h);
  }
  return out;
};

export const REGIONS: ReadonlyMap<string, Region> = pack();
export const DECAL_PADDING = PAD;

export const decalRegion = (id: DecalId): Region => {
  const r = REGIONS.get(id);
  if (!r) throw new Error(`No artwork for "${id}"`);
  return r;
};
