import { DataUtils, DirectionalLight, Group, HalfFloatType, Mesh, PerspectiveCamera, Scene, Sphere, Box3, Vector3, WebGLRenderTarget } from 'three';
import type { ComponentSpec, FrameSpec } from '../catalog/types.ts';
import { getFrame } from '../catalog/registry.ts';
import type { RenderHost } from './host.ts';

const W = 192;
const H = 144;

/** Viewing directions that show what is typical of a part. */
const direction = (spec: ComponentSpec): Vector3 => {
  switch (spec.kind) {
    case 'frame': return new Vector3(0.75, 1.05, 1);
    case 'camera': return new Vector3(0.75, 0.45, -1);
    case 'prop': return new Vector3(0.25, 1.35, 0.9);
    case 'antenna': case 'gps': return new Vector3(0.8, 0.45, 1);
    case 'cargo': return new Vector3(0.8, 0.7, 1);
    default: return new Vector3(0.7, 0.85, 1);
  }
};

const encode = (x: number): number => {
  // The same shoulder as the main grade, then sRGB.
  const c = x <= 0.76 ? x : 0.76 + (1 - 0.76) * (1 - Math.exp(-(x - 0.76) / (1 - 0.76)));
  return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
};

const cache = new Map<string, string>();

/** Photographs catalog parts with their real meshes and materials. */
const photograph = (host: RenderHost, spec: ComponentSpec): string => {
  const { gl, library } = host;
  const frame: FrameSpec = spec.kind === 'frame' ? spec : getFrame('frame-5-truex');
  const scene = new Scene();
  scene.environment = library.studio;
  scene.environmentIntensity = 0.85;
  const key = new DirectionalLight(0xfff1de, 2.6);
  key.position.set(1.2, 2, 0.8);
  const rim = new DirectionalLight(0x9cc6ff, 1.6);
  rim.position.set(-1, 0.6, -1);
  const item = new Group();
  const mesh = library.part(spec, spec.kind === 'prop' ? { frame, hand: 'CCW' } : { frame });
  for (const p of mesh.body) item.add(new Mesh(p.geo, library.materials[p.mat]));
  for (const g of mesh.moving) {
    for (const p of g.pieces) {
      const m = new Mesh(p.geo, library.materials[p.mat]);
      m.position.set(...g.pivot);
      item.add(m);
    }
  }
  scene.add(key, rim, item);
  const ball = new Box3().setFromObject(item).getBoundingSphere(new Sphere());
  const camera = new PerspectiveCamera(24, W / H, 0.005, 10);
  const distance = (ball.radius / Math.sin((camera.fov * Math.PI) / 360)) * (spec.kind === 'antenna' || spec.kind === 'gps' ? 0.86 : 0.8);
  camera.position.copy(direction(spec)).setLength(distance).add(ball.center);
  camera.lookAt(ball.center);

  const target = new WebGLRenderTarget(W, H, { type: HalfFloatType, samples: 4 });
  const before = gl.getRenderTarget();
  const alpha = gl.getClearAlpha();
  gl.setRenderTarget(target);
  gl.setClearAlpha(0);
  gl.clear();
  gl.render(scene, camera);
  const raw = new Uint16Array(W * H * 4);
  gl.readRenderTargetPixels(target, 0, 0, W, H, raw);
  gl.setRenderTarget(before);
  gl.setClearAlpha(alpha);
  target.dispose();
  key.dispose();
  rim.dispose();

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = ((H - 1 - y) * W + x) * 4;
      const o = (y * W + x) * 4;
      const a = Math.min(1, DataUtils.fromHalfFloat(raw[i + 3]!));
      if (a <= 0) continue;
      // Edge samples were mixed with an empty background.
      for (let c = 0; c < 3; c++) image.data[o + c] = encode(DataUtils.fromHalfFloat(raw[i + c]!) / a);
      image.data[o + 3] = a * 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
};

type Job = { readonly spec: ComponentSpec; readonly done: Set<(url: string) => void> };
const queue = new Map<string, Job>();
let scheduled = false;

const later = (fn: () => void): void => {
  if ('requestIdleCallback' in window) window.requestIdleCallback(fn, { timeout: 500 });
  else setTimeout(fn, 30);
};

const work = (host: RenderHost): void => {
  scheduled = false;
  if (host.gl.getContext().isContextLost()) {
    // Try again when there is something to photograph with.
    scheduled = true;
    setTimeout(() => work(host), 500);
    return;
  }
  const start = performance.now();
  for (const [id, job] of queue) {
    queue.delete(id);
    if (job.done.size === 0) continue;
    const url = photograph(host, job.spec);
    cache.set(id, url);
    for (const fn of job.done) fn(url);
    if (performance.now() - start > 9) break;
  }
  if (queue.size > 0) schedule(host);
};

const schedule = (host: RenderHost): void => {
  if (scheduled) return;
  scheduled = true;
  later(() => work(host));
};

export const cachedThumbnail = (id: string): string | null => cache.get(id) ?? null;

/** Asks for a picture; it is taken when the browser has nothing better to do. Returns a function that cancels the request. */
export const requestThumbnail = (host: RenderHost, spec: ComponentSpec, done: (url: string) => void): (() => void) => {
  const ready = cache.get(spec.id);
  if (ready) {
    done(ready);
    return () => {};
  }
  const job = queue.get(spec.id) ?? { spec, done: new Set() };
  job.done.add(done);
  queue.set(spec.id, job);
  schedule(host);
  return () => void job.done.delete(done);
};
