import {
  AdditiveBlending, BufferAttribute, BufferGeometry, HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget,
} from 'three';
import type { Texture, WebGLRenderer } from 'three';
import { Disposer } from './disposer.ts';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Threshold and the first downsample. Weighting by inverse brightness keeps single hot pixels from flickering. */
const PREFILTER = /* glsl */ `
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uThreshold; varying vec2 vUv;
vec3 pick(vec2 o) {
  vec3 c = min(texture2D(uTex, vUv + o * uTexel).rgb, vec3(60.0));
  float l = max(c.r, max(c.g, c.b));
  float k = clamp((l - uThreshold) / max(uThreshold * 0.6, 1e-3), 0.0, 1.0);
  c *= k * k * (3.0 - 2.0 * k);
  return c / (1.0 + l * k);
}
void main() {
  vec3 c = pick(vec2(-1.0, -1.0)) + pick(vec2(1.0, -1.0)) + pick(vec2(-1.0, 1.0)) + pick(vec2(1.0, 1.0));
  c = c * 0.125 + 0.5 * pick(vec2(0.0));
  float l = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c / max(1.0 - l, 0.02), 1.0);
}`;

const DOWN = /* glsl */ `
uniform sampler2D uTex; uniform vec2 uTexel; varying vec2 vUv;
#define T(x, y) texture2D(uTex, vUv + vec2(x, y) * uTexel).rgb
void main() {
  vec3 inner = T(-1.0, -1.0) + T(1.0, -1.0) + T(-1.0, 1.0) + T(1.0, 1.0);
  vec3 cross = T(0.0, -2.0) + T(-2.0, 0.0) + T(2.0, 0.0) + T(0.0, 2.0);
  vec3 corner = T(-2.0, -2.0) + T(2.0, -2.0) + T(-2.0, 2.0) + T(2.0, 2.0);
  gl_FragColor = vec4(inner * 0.125 + T(0.0, 0.0) * 0.125 + cross * 0.0625 + corner * 0.03125, 1.0);
}`;

const UP = /* glsl */ `
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uGain; varying vec2 vUv;
#define T(x, y) texture2D(uTex, vUv + vec2(x, y) * uTexel).rgb
void main() {
  vec3 c = T(-1.0, -1.0) + T(1.0, -1.0) + T(-1.0, 1.0) + T(1.0, 1.0);
  c += 2.0 * (T(0.0, -1.0) + T(-1.0, 0.0) + T(1.0, 0.0) + T(0.0, 1.0));
  c += 4.0 * T(0.0, 0.0);
  gl_FragColor = vec4(c * uGain / 16.0, 1.0);
}`;

/**
 * Tone mapping, sRGB, vignette and dithering. One rectangle of the picture can go through the goggle: lens distortion,
 * line noise and tearing driven by the video link quality.
 */
const FINAL = /* glsl */ `
uniform sampler2D uTex; uniform sampler2D uBloom;
uniform float uExposure; uniform float uBloomGain; uniform float uVignette; uniform float uTone; uniform float uTime;
uniform vec4 uGoggle; uniform float uStatic; uniform float uAnalog; uniform float uFade; uniform vec2 uSize;
varying vec2 vUv;

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

// Khronos PBR Neutral: base colours stay what the catalogue says they are.
vec3 neutral(vec3 c) {
  float x = min(c.r, min(c.g, c.b));
  c -= x < 0.08 ? x - 6.25 * x * x : 0.04;
  float peak = max(c.r, max(c.g, c.b));
  const float start = 0.76;
  if (peak < start) return c;
  const float d = 1.0 - start;
  float next = 1.0 - d * d / (peak + d - start);
  c *= next / peak;
  return mix(c, vec3(next), 1.0 - 1.0 / (0.15 * (peak - next) + 1.0));
}

// Stephen Hill's fit of the ACES reference transform: filmic shoulder for the city.
vec3 aces(vec3 v) {
  v = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * v;
  v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * v, 0.0, 1.0);
}

void main() {
  vec2 uv = vUv;
  float inside = step(uGoggle.x, uv.x) * step(uv.x, uGoggle.x + uGoggle.z) * step(uGoggle.y, uv.y) * step(uv.y, uGoggle.y + uGoggle.w) * step(1e-4, uGoggle.z);
  vec2 g = vec2(0.0);
  float tear = 0.0;
  if (inside > 0.5) {
    g = (uv - uGoggle.xy) / uGoggle.zw * 2.0 - 1.0;
    float line = floor(vUv.y * uSize.y * 0.5);
    float jitter = hash(vec2(line * 0.37, floor(uTime * 24.0))) - 0.5;
    float band = smoothstep(0.985, 1.0, sin(vUv.y * 5.0 - uTime * 2.6 + hash(vec2(floor(uTime * 3.0), 7.0)) * 6.0));
    tear = (jitter * 0.012 + band * jitter * 0.12) * uStatic * uStatic * uAnalog;
    // Slight barrel distortion of the goggle optics.
    vec2 d = g * (1.0 + 0.035 * dot(g, g)) * 0.95;
    d.x += tear;
    uv = uGoggle.xy + (clamp(d, -1.0, 1.0) * 0.5 + 0.5) * uGoggle.zw;
  }
  vec3 c = texture2D(uTex, uv).rgb + texture2D(uBloom, uv).rgb * uBloomGain;
  if (inside > 0.5 && uAnalog > 0.5) {
    // Composite video: colour smears sideways.
    vec3 l = texture2D(uTex, uv - vec2(1.8 / uSize.x, 0.0)).rgb;
    vec3 r = texture2D(uTex, uv + vec2(1.8 / uSize.x, 0.0)).rgb;
    c = vec3(l.r, c.g, r.b) * 0.7 + c * 0.3;
  }
  c *= uExposure;
  c = uTone < 0.5 ? neutral(c) : aces(c);
  c = mix(12.92 * c, 1.055 * pow(max(c, vec3(1e-6)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  if (inside > 0.5) {
    float snow = hash(vUv * uSize + fract(uTime * 13.7) * 311.0);
    float grey = dot(c, vec3(0.3, 0.59, 0.11));
    if (uAnalog > 0.5) {
      c = mix(c, vec3(grey), uStatic * 0.6);
      c *= 0.94 + 0.06 * sin(vUv.y * uSize.y * 1.6);
      c = mix(c, vec3(snow), clamp(uStatic * uStatic * 0.9 + 0.02, 0.0, 0.95));
    } else {
      // Digital links freeze into blocks instead of snow.
      vec2 cell = floor(vUv * uSize / 28.0);
      float drop = step(1.0 - uStatic * uStatic * 0.85, hash(cell + floor(uTime * 9.0)));
      c = mix(c, vec3(floor(grey * 5.0) / 5.0) * vec3(0.82, 0.86, 0.9), drop);
    }
    float edge = length(g * vec2(0.9, 0.96));
    c *= 1.0 - smoothstep(0.86, 1.32, edge) * 0.9;
  }
  vec2 q = vUv - 0.5;
  c *= 1.0 - uVignette * smoothstep(0.25, 0.85, length(q * vec2(1.1, 1.0)));
  c = mix(c, vec3(0.0), uFade);
  c += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

const LEVELS = 5;

/** HDR target, threshold bloom and the final grade, shared by every view. Costs a fixed 10 draw calls. */
export class PostPipeline {
  /** What the views tune. */
  exposure = 1;
  bloom = 0.9;
  threshold = 1.25;
  vignette = 0.22;
  /** 0 neutral, 1 filmic. */
  tone = 0;
  /** Goggle rectangle in 0..1 screen units (x, y from below, w, h); zero width switches it off. */
  readonly goggle = new Vector4(0, 0, 0, 0);
  /** 0 clean video, 1 nothing but noise. */
  static = 0;
  analog = true;
  time = 0;
  fade = 0;

  private readonly own = new Disposer();
  private readonly target: WebGLRenderTarget;
  private readonly mips: WebGLRenderTarget[] = [];
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly prefilter: ShaderMaterial;
  private readonly down: ShaderMaterial;
  private readonly up: ShaderMaterial;
  private readonly final: ShaderMaterial;
  private readonly gl: WebGLRenderer;

  constructor(gl: WebGLRenderer, samples = 4) {
    this.gl = gl;
    this.target = this.own.own(new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples, depthBuffer: true, stencilBuffer: false }));
    this.target.texture.minFilter = LinearFilter;
    for (let i = 0; i < LEVELS; i++) {
      const rt = this.own.own(new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false, stencilBuffer: false }));
      rt.texture.minFilter = LinearFilter;
      this.mips.push(rt);
    }
    const make = (fragmentShader: string, uniforms: ShaderMaterial['uniforms'], additive = false): ShaderMaterial =>
      this.own.own(new ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: additive ? AdditiveBlending : NoBlending, toneMapped: false }));
    const tex = (): { uTex: { value: Texture | null }; uTexel: { value: Vector2 } } => ({ uTex: { value: null }, uTexel: { value: new Vector2() } });
    this.prefilter = make(PREFILTER, { ...tex(), uThreshold: { value: 1 } });
    this.down = make(DOWN, tex());
    this.up = make(UP, { ...tex(), uGain: { value: 1 } }, true);
    this.final = make(FINAL, {
      uTex: { value: this.target.texture }, uBloom: { value: this.mips[0]!.texture }, uExposure: { value: 1 }, uBloomGain: { value: 1 }, uVignette: { value: 0 }, uTone: { value: 0 },
      uTime: { value: 0 }, uGoggle: { value: this.goggle }, uStatic: { value: 0 }, uAnalog: { value: 1 }, uFade: { value: 0 }, uSize: { value: new Vector2(1, 1) },
    });
    const tri = this.own.own(new BufferGeometry());
    tri.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new Mesh(tri, this.prefilter);
    this.quad.frustumCulled = false;
  }

  /** Neutral grading. Every view starts from here, whatever the previous one had set. */
  defaults(): void {
    this.exposure = 1;
    this.bloom = 0.9;
    this.threshold = 1.25;
    this.vignette = 0.22;
    this.tone = 0;
    this.goggle.set(0, 0, 0, 0);
    this.static = 0;
    this.analog = false;
    this.fade = 0;
  }

  /** Size in device pixels. */
  setSize(w: number, h: number): void {
    this.target.setSize(w, h);
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    (this.final.uniforms.uSize!.value as Vector2).set(w, h);
  }

  get width(): number {
    return this.target.width;
  }

  get height(): number {
    return this.target.height;
  }

  /** Directs rendering into the HDR target; draw the scene, then call `finish()`. */
  begin(): void {
    this.gl.setRenderTarget(this.target);
    this.target.scissorTest = false;
    this.target.viewport.set(0, 0, this.target.width, this.target.height);
    this.gl.setRenderTarget(this.target);
  }

  /** Restricts the following draws to a part of the picture, given in 0..1 screen units from the lower left. */
  region(x: number, y: number, w: number, h: number): void {
    const t = this.target;
    t.viewport.set(Math.round(x * t.width), Math.round(y * t.height), Math.round(w * t.width), Math.round(h * t.height));
    t.scissor.copy(t.viewport);
    t.scissorTest = true;
    this.gl.setRenderTarget(t);
  }

  private pass(material: ShaderMaterial, to: WebGLRenderTarget | null, from?: WebGLRenderTarget): void {
    if (from) {
      material.uniforms.uTex!.value = from.texture;
      (material.uniforms.uTexel!.value as Vector2).set(1 / from.width, 1 / from.height);
    }
    this.quad.material = material;
    this.gl.setRenderTarget(to);
    this.gl.render(this.quad, this.camera);
  }

  /** Bloom and grading into `out`, or onto the canvas. */
  finish(out: WebGLRenderTarget | null = null): void {
    const auto = this.gl.autoClear;
    this.gl.autoClear = false;
    const m = this.mips;
    this.prefilter.uniforms.uThreshold!.value = this.threshold / Math.max(this.exposure, 1e-3);
    this.pass(this.prefilter, m[0]!, this.target);
    for (let i = 1; i < LEVELS; i++) this.pass(this.down, m[i]!, m[i - 1]!);
    for (let i = LEVELS - 1; i > 0; i--) {
      this.up.uniforms.uGain!.value = 0.85;
      this.pass(this.up, m[i - 1]!, m[i]!);
    }
    const u = this.final.uniforms;
    u.uExposure!.value = this.exposure;
    u.uBloomGain!.value = this.bloom / LEVELS;
    u.uVignette!.value = this.vignette;
    u.uTone!.value = this.tone;
    u.uTime!.value = this.time % 1000;
    u.uStatic!.value = this.static;
    u.uAnalog!.value = this.analog ? 1 : 0;
    u.uFade!.value = this.fade;
    this.pass(this.final, out);
    this.gl.autoClear = auto;
  }

  dispose(): void {
    this.own.dispose();
  }
}
