import type { Text } from '../../i18n/index.ts';
import { t } from '../../i18n/index.ts';
import type { ComponentSpec, FrameSpec, QuarterTurn, Rotation, SocketSpec } from '../catalog/types.ts';
import { findComponent, getComponent, getFrame } from '../catalog/registry.ts';
import { clamp } from '../math/index.ts';

export interface PartConfig {
  /** Rail position along body z, metres; negative is towards the nose. */
  slideM?: number;
  /** Flight-controller mounting angle, clockwise seen from above. */
  yawDeg?: QuarterTurn;
  /** Camera tilt, degrees nose up. */
  tiltDeg?: number;
  spin?: Rotation;
  hand?: Rotation;
  vtxPowerMw?: number;
  lidarAzimuths?: number;
}

/** A part is identified by the socket it occupies: one socket, one part. */
export interface PartInstance {
  socketId: string;
  componentId: string;
  config: PartConfig;
}

export interface PadRef {
  part: string;
  pad: string;
}

export interface Wire {
  id: string;
  a: PadRef;
  b: PadRef;
}

export interface DroneBuild {
  version: 1;
  name: string;
  frameId: string;
  parts: PartInstance[];
  wires: Wire[];
}

export const MAX_SLIDE_M = 0.05;

export const padKey = (r: PadRef): string => `${r.part}.${r.pad}`;

/** Canonical id: the same two pads always give the same wire, whichever end was clicked first. */
export const wireId = (a: PadRef, b: PadRef): string => {
  const ka = padKey(a);
  const kb = padKey(b);
  return ka < kb ? `${ka}~${kb}` : `${kb}~${ka}`;
};

export const makeWire = (a: PadRef, b: PadRef): Wire => ({ id: wireId(a, b), a, b });

export const emptyBuild = (frameId: string, name = 'Untitled build'): DroneBuild => ({
  version: 1, name, frameId, parts: [], wires: [],
});

export const findPart = (build: DroneBuild, socketId: string): PartInstance | undefined =>
  build.parts.find((p) => p.socketId === socketId);

export const getSocket = (frame: FrameSpec, socketId: string): SocketSpec => {
  const s = frame.sockets.find((x) => x.id === socketId);
  if (!s) throw new Error(`Frame "${frame.id}" has no socket "${socketId}"`);
  return s;
};

const QUAD_SPIN: readonly Rotation[] = ['CW', 'CCW', 'CCW', 'CW'];
const HEX_SPIN: readonly Rotation[] = ['CW', 'CW', 'CCW', 'CCW', 'CCW', 'CW'];

/** Standard rotation for motor `n` (1-based) of a frame. */
export const standardSpin = (frame: FrameSpec, n: number): Rotation =>
  (frame.layout === 'quad' ? QUAD_SPIN : HEX_SPIN)[n - 1] ?? 'CW';

export const defaultConfig = (build: DroneBuild, spec: ComponentSpec, socket: SocketSpec): PartConfig => {
  const frame = getFrame(build.frameId);
  const n = socket.motorIndex ?? 1;
  switch (spec.kind) {
    case 'motor':
      return { spin: standardSpin(frame, n) };
    case 'prop':
      return { hand: findPart(build, `motor:${n}`)?.config.spin ?? standardSpin(frame, n) };
    case 'fc':
      return { yawDeg: 0 };
    case 'battery':
    case 'cargo':
      return { slideM: 0 };
    case 'camera':
      return spec.gimbal ? {} : { tiltDeg: 25 };
    case 'vtx':
      return { vtxPowerMw: 200 };
    case 'lidar':
      return { lidarAzimuths: 48 };
    default:
      return {};
  }
};

const padExists = (parts: readonly PartInstance[], r: PadRef): boolean => {
  const p = parts.find((x) => x.socketId === r.part);
  return p !== undefined && getComponent(p.componentId).pads.some((x) => x.id === r.pad);
};

/** Drops wires whose pads no longer exist, e.g. after swapping an H743 for an F405. */
const pruneWires = (build: DroneBuild): DroneBuild => {
  const wires = build.wires.filter((w) => padExists(build.parts, w.a) && padExists(build.parts, w.b));
  return wires.length === build.wires.length ? build : { ...build, wires };
};

/** Installs a component, replacing whatever was in the socket. Compatible settings and wires are kept. */
export const placePart = (build: DroneBuild, componentId: string, socketId: string, config?: PartConfig): DroneBuild => {
  const spec = getComponent(componentId);
  const socket = getSocket(getFrame(build.frameId), socketId);
  if (spec.kind !== socket.accepts) throw new Error(`Socket "${socketId}" takes a ${socket.accepts}, not a ${spec.kind}`);
  const old = findPart(build, socketId);
  const part: PartInstance = {
    socketId,
    componentId,
    config: { ...defaultConfig(build, spec, socket), ...old?.config, ...config },
  };
  const parts = old ? build.parts.map((p) => (p === old ? part : p)) : [...build.parts, part];
  return pruneWires({ ...build, parts });
};

/** Removes a part, everything standing on it, and its wires. */
export const removePart = (build: DroneBuild, socketId: string): DroneBuild => {
  const gone = new Set([socketId]);
  if (socketId.startsWith('motor:')) gone.add(socketId.replace('motor:', 'prop:'));
  return {
    ...build,
    parts: build.parts.filter((p) => !gone.has(p.socketId)),
    wires: build.wires.filter((w) => !gone.has(w.a.part) && !gone.has(w.b.part)),
  };
};

export const updateConfig = (build: DroneBuild, socketId: string, patch: PartConfig): DroneBuild => {
  const next = { ...patch };
  if (next.slideM !== undefined) next.slideM = clamp(next.slideM, -MAX_SLIDE_M, MAX_SLIDE_M);
  if (next.tiltDeg !== undefined) next.tiltDeg = clamp(next.tiltDeg, 0, 60);
  return {
    ...build,
    parts: build.parts.map((p) => (p.socketId === socketId ? { ...p, config: { ...p.config, ...next } } : p)),
  };
};

/** Moves every part whose socket also exists on the new frame. */
export const changeFrame = (build: DroneBuild, frameId: string): DroneBuild => {
  const frame = getFrame(frameId);
  const ids = new Set(frame.sockets.map((s) => s.id));
  return pruneWires({ ...build, frameId, parts: build.parts.filter((p) => ids.has(p.socketId)) });
};

export const addWire = (build: DroneBuild, a: PadRef, b: PadRef): DroneBuild => {
  if (padKey(a) === padKey(b)) return build;
  if (!padExists(build.parts, a) || !padExists(build.parts, b)) return build;
  const w = makeWire(a, b);
  return build.wires.some((x) => x.id === w.id) ? build : { ...build, wires: [...build.wires, w] };
};

export const removeWire = (build: DroneBuild, id: string): DroneBuild => ({
  ...build,
  wires: build.wires.filter((w) => w.id !== id),
});

/** Moves one end of an existing wire to another pad. */
export const rewire = (build: DroneBuild, id: string, end: 'a' | 'b', to: PadRef): DroneBuild => {
  const w = build.wires.find((x) => x.id === id);
  if (!w) return build;
  const fixed = end === 'a' ? w.b : w.a;
  return addWire(removeWire(build, id), fixed, to);
};

export interface LoadResult {
  build: DroneBuild | null;
  problems: string[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const CORRECTED: Record<keyof PartConfig, Text> = {
  slideM: 'Corrected the rail position of "{label}".',
  yawDeg: 'Corrected the mounting angle of "{label}".',
  tiltDeg: 'Corrected the tilt of "{label}".',
  spin: 'Corrected the motor direction of "{label}".',
  hand: 'Corrected the propeller type of "{label}".',
  vtxPowerMw: 'Corrected the transmit power of "{label}".',
  lidarAzimuths: 'Corrected the beam count of "{label}".',
};

const CONFIG_KEYS: readonly (keyof PartConfig)[] = ['slideM', 'yawDeg', 'tiltDeg', 'spin', 'hand', 'vtxPowerMw', 'lidarAzimuths'];

/** Reads the settings of a part. Values it has to change are passed to `corrected`. */
const readConfig = (raw: unknown, corrected: (setting: keyof PartConfig) => void): PartConfig => {
  const out: PartConfig = {};
  if (!isRecord(raw)) return out;
  const num = (k: string): number | undefined => (typeof raw[k] === 'number' && Number.isFinite(raw[k]) ? raw[k] : undefined);
  const slide = num('slideM');
  if (slide !== undefined) out.slideM = clamp(slide, -MAX_SLIDE_M, MAX_SLIDE_M);
  const yaw = num('yawDeg');
  if (yaw === 0 || yaw === 90 || yaw === 180 || yaw === 270) out.yawDeg = yaw;
  const tilt = num('tiltDeg');
  if (tilt !== undefined) out.tiltDeg = clamp(tilt, 0, 60);
  if (raw.spin === 'CW' || raw.spin === 'CCW') out.spin = raw.spin;
  if (raw.hand === 'CW' || raw.hand === 'CCW') out.hand = raw.hand;
  const mw = num('vtxPowerMw');
  if (mw !== undefined) out.vtxPowerMw = clamp(mw, 25, 1000);
  const az = num('lidarAzimuths');
  if (az !== undefined) out.lidarAzimuths = Math.round(clamp(az, 24, 72));
  for (const k of CONFIG_KEYS) if (raw[k] !== undefined && raw[k] !== out[k]) corrected(k);
  return out;
};

/** Parses a saved build. Unknown parts are reported and skipped; a build never loads half-corrupt. */
export const parseBuild = (json: string): LoadResult => {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { build: null, problems: [t('The file is not valid JSON.')] };
  }
  if (!isRecord(raw) || raw.version !== 1 || typeof raw.frameId !== 'string' || !Array.isArray(raw.parts) || !Array.isArray(raw.wires)) {
    return { build: null, problems: [t('The file is not an AEROFORGE build (version 1).')] };
  }
  const frame = findComponent(raw.frameId);
  if (frame?.kind !== 'frame') return { build: null, problems: [t('Unknown frame "{id}".', { id: raw.frameId })] };
  const problems: string[] = [];
  const parts: PartInstance[] = [];
  for (const p of raw.parts as unknown[]) {
    if (!isRecord(p) || typeof p.socketId !== 'string' || typeof p.componentId !== 'string') {
      problems.push(t('Skipped a malformed part entry.'));
      continue;
    }
    const spec = findComponent(p.componentId);
    const socket = frame.sockets.find((s) => s.id === p.socketId);
    if (!spec || !socket || spec.kind !== socket.accepts || parts.some((x) => x.socketId === p.socketId)) {
      problems.push(t('Skipped "{component}" in socket "{socket}".', { component: p.componentId, socket: p.socketId }));
      continue;
    }
    parts.push({ socketId: p.socketId, componentId: p.componentId, config: readConfig(p.config, (k) => problems.push(t(CORRECTED[k], { label: socket.label }))) });
  }
  // Settings missing from the file fall back to the defaults the Workbench would have used.
  const shell: DroneBuild = { version: 1, name: '', frameId: raw.frameId, parts, wires: [] };
  for (const p of parts) p.config = { ...defaultConfig(shell, getComponent(p.componentId), getSocket(frame, p.socketId)), ...p.config };
  const ref = (v: unknown): PadRef | null =>
    isRecord(v) && typeof v.part === 'string' && typeof v.pad === 'string' ? { part: v.part, pad: v.pad } : null;
  const wires = new Map<string, Wire>();
  for (const w of raw.wires as unknown[]) {
    const a = isRecord(w) ? ref(w.a) : null;
    const b = isRecord(w) ? ref(w.b) : null;
    if (!a || !b || !padExists(parts, a) || !padExists(parts, b) || padKey(a) === padKey(b)) {
      problems.push(t('Skipped a wire whose pads do not exist.'));
      continue;
    }
    const wire = makeWire(a, b);
    wires.set(wire.id, wire);
  }
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 80) : 'Imported build';
  return { build: { version: 1, name, frameId: raw.frameId, parts, wires: [...wires.values()] }, problems };
};
