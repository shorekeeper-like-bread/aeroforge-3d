import { create } from 'zustand';
import { getComponent, getFrame } from '../engine/catalog/registry.ts';
import type { ComponentKind } from '../engine/catalog/types.ts';
import type { CompileResult, FirmwareImage } from '../engine/firmware/compile.ts';
import type { DroneBuild } from '../engine/workbench/build.ts';
import { compile } from './compiler.ts';
import { TEMPLATES, sourceOf } from './programs.ts';

const KEY = 'aeroforge.firmware';

interface FirmwareState {
  /** What is in the flash memory of the flight controller. Bench and arena run this. */
  readonly image: FirmwareImage | null;
  /** The text the image was made from. */
  readonly source: string;
  /** The studio chose it to suit the drone, so another drone gets another program. */
  readonly factory: boolean;
  readonly busy: boolean;
}

const EMPTY: FirmwareState = { image: null, source: '', factory: true, busy: false };

const restore = (): FirmwareState => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<FirmwareState> | null;
    const image = raw?.image;
    if (typeof image?.name !== 'string' || typeof image.code !== 'string' || typeof image.map !== 'string' || typeof raw?.source !== 'string') return EMPTY;
    return { image: { name: image.name, code: image.code, map: image.map }, source: raw.source, factory: raw.factory === true, busy: false };
  } catch {
    return EMPTY;
  }
};

export const useFirmware = create<FirmwareState>()(restore);

const template = (number: string): string => Object.keys(TEMPLATES).find((n) => n.startsWith(number)) ?? '';

/** The program that makes the most of what is mounted on the drone. */
export const recommendedProgram = (build: DroneBuild): string => {
  const kinds = new Set<ComponentKind>(build.parts.map((p) => getComponent(p.componentId).kind));
  if (getFrame(build.frameId).arms.length === 6) return template('03');
  if (kinds.has('lidar') && kinds.has('cargo') && kinds.has('gps')) return template('05');
  if (kinds.has('gps') || kinds.has('flow')) return template('04');
  return template('02');
};

const install = async (name: string, source: string, factory: boolean): Promise<CompileResult> => {
  useFirmware.setState({ busy: true });
  try {
    const result = await compile(name, source);
    if (result.ok) {
      useFirmware.setState({ image: result.image, source, factory });
      try {
        const { image } = result;
        localStorage.setItem(KEY, JSON.stringify({ image, source, factory }));
      } catch {
        // The program is on the controller all the same; after a reload the studio picks its own.
      }
    }
    return result;
  } finally {
    useFirmware.setState({ busy: false });
  }
};

/** Compiles a program from the editor and writes it to the flight controller. Syntax errors leave the old one in place. */
export const flashProgram = (name: string, build: DroneBuild): Promise<CompileResult> => {
  const source = sourceOf(name);
  return install(name, source, name === recommendedProgram(build) && source === TEMPLATES[name]);
};

/** The program to run on this drone. Compiles the factory program when the user has not flashed one. */
export const ensureFirmware = async (build: DroneBuild): Promise<FirmwareImage> => {
  const { image, source, factory } = useFirmware.getState();
  const name = recommendedProgram(build);
  if (image && (!factory || (image.name === name && source === TEMPLATES[name]))) return image;
  const result = await install(name, TEMPLATES[name] ?? '', true);
  if (!result.ok) throw new Error(`${name}: ${result.errors[0]?.message ?? 'does not compile'}`);
  return result.image;
};
