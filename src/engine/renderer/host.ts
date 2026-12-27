import { PCFShadowMap, SRGBColorSpace, WebGLRenderer } from 'three';
import { HardwareLibrary } from './hardwareLibrary.ts';
import { PostPipeline } from './post.ts';

/** What a workspace hands to the host. */
export interface View {
  /** CSS pixels. */
  resize(width: number, height: number): void;
  /** Called once per animation frame. Returns false when the previous picture is still valid. */
  frame(dt: number, now: number): boolean;
}

export interface FrameStats {
  /** Frames drawn since the page was opened. */
  frames: number;
  /** Draw calls and triangles of the last drawn frame, every pass included. */
  calls: number;
  triangles: number;
  fps: number;
  /** Main-thread time of the last drawn frame. */
  cpuMs: number;
}

/**
 * Owner of the only WebGL context. Workspaces attach a view and their container; the canvas moves between them, so
 * switching workspaces neither recompiles shaders nor uploads the hardware textures again.
 */
export class RenderHost {
  readonly gl: WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  readonly post: PostPipeline;
  readonly library: HardwareLibrary;
  readonly stats: FrameStats = { frames: 0, calls: 0, triangles: 0, fps: 0, cpuMs: 0 };
  /** Upper limit of the device pixel ratio. */
  maxPixelRatio = 2;

  private view: View | null = null;
  private container: HTMLElement | null = null;
  private raf = 0;
  private last = 0;
  private readonly observer: ResizeObserver;
  private readonly restorers = new Set<() => void>();
  private sized = '';

  constructor() {
    this.gl = new WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    this.gl.outputColorSpace = SRGBColorSpace;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = PCFShadowMap;
    this.gl.info.autoReset = false;
    this.canvas = this.gl.domElement;
    this.canvas.className = 'block h-full w-full touch-none outline-none';
    this.post = new PostPipeline(this.gl);
    this.library = new HardwareLibrary(this.gl);
    this.observer = new ResizeObserver(() => this.measure());
    // Three.js uploads geometry and images again by itself (its listener runs first), but not what was drawn into textures.
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.library.relight();
      this.gl.shadowMap.needsUpdate = true;
      for (const fn of this.restorers) fn();
      this.sized = '';
      this.measure();
    });
  }

  /** Calls `fn` whenever a lost WebGL context came back, until the returned function is called. */
  onRestore(fn: () => void): () => void {
    this.restorers.add(fn);
    return () => void this.restorers.delete(fn);
  }

  /** Shows `view` inside `container` until the returned function is called. */
  attach(container: HTMLElement, view: View): () => void {
    this.detach();
    this.view = view;
    this.container = container;
    container.append(this.canvas);
    this.observer.observe(container);
    this.sized = '';
    this.measure();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
    return () => {
      if (this.view === view) this.detach();
    };
  }

  private detach(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.observer.disconnect();
    this.canvas.remove();
    this.view = null;
    this.container = null;
  }

  private measure(): void {
    if (!this.container || !this.view) return;
    const w = Math.max(1, Math.floor(this.container.clientWidth));
    const h = Math.max(1, Math.floor(this.container.clientHeight));
    const ratio = Math.min(window.devicePixelRatio || 1, this.maxPixelRatio);
    const key = `${w}x${h}@${ratio}`;
    if (key === this.sized) return;
    this.sized = key;
    this.gl.setPixelRatio(ratio);
    this.gl.setSize(w, h, false);
    this.post.setSize(this.canvas.width, this.canvas.height);
    this.view.resize(w, h);
  }

  private readonly loop = (now: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    const view = this.view;
    if (!view) return;
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    this.measure();
    const start = performance.now();
    this.gl.info.reset();
    if (!view.frame(dt, now)) return;
    const s = this.stats;
    s.frames++;
    s.calls = this.gl.info.render.calls;
    s.triangles = this.gl.info.render.triangles;
    s.cpuMs = performance.now() - start;
    if (dt > 0) s.fps += (1 / dt - s.fps) * 0.08;
  };
}

let host: RenderHost | null = null;
let problem: string | null = null;

/** Why this browser cannot draw, or null when WebGL 2 works. Tries only once. */
export const hostProblem = (): string | null => {
  if (!host && problem === null) {
    try {
      host = new RenderHost();
    } catch (e) {
      problem = e instanceof Error ? e.message : String(e);
    }
  }
  return problem;
};

/** The host is created on first use and lives as long as the page. */
export const getHost = (): RenderHost => {
  const why = hostProblem();
  if (!host) throw new Error(why ?? 'WebGL 2 is not available.');
  return host;
};
