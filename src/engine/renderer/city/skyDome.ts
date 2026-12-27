import {
  BackSide, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, WebGLRenderTarget,
} from 'three';
import type { Texture, WebGLRenderer } from 'three';
import { ATMOSPHERE, MULTI } from '../../city/sky.ts';
import type { Disposer } from '../disposer.ts';
import type { CityUniforms } from './common.ts';
import { NOISE, SKY_LOOKUP } from './common.ts';

const v3 = (c: readonly number[]): string => `vec3(${c.map((x) => x.toExponential(4)).join(', ')})`;
const f = (x: number): string => x.toExponential(6);

export const SCREEN = /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Same integral as `skyRadiance` in city/sky.ts, for every direction at once. */
const BAKE = /* glsl */ `
varying vec2 vUv; uniform vec3 uSun; uniform vec4 uWeather;
const float RG = ${f(ATMOSPHERE.ground)}; const float RT = ${f(ATMOSPHERE.top)};
const vec3 BR = ${v3(ATMOSPHERE.rayleigh)}; const vec3 BO = ${v3(ATMOSPHERE.ozone)};
const float BM = ${f(ATMOSPHERE.mie)}; const float BX = ${f(ATMOSPHERE.mie + ATMOSPHERE.mieAbsorb)};
float ozone(float h) { return max(0.0, 1.0 - abs(h - 25000.0) / 15000.0); }
// Heights are kept apart from the radius of the earth: 32-bit floats cannot hold both.
float height(float h, float t, float mu) { float r = RG + h; float q = t * t + 2.0 * r * t * mu; return h + q / (sqrt(r * r + q) + r); }
float leave(float h, float mu) { float r = RG + h; float c = (RT - r) * (RT + r); return c / (r * mu + sqrt(r * r * mu * mu + c)); }
vec3 through(float h, float mu) {
  float r = RG + h;
  if (mu < 0.0 && r * r * (1.0 - mu * mu) < RG * RG) return vec3(0.0);
  float end = leave(h, mu); vec3 s = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float a = float(i) / 8.0, b = float(i + 1) / 8.0; float t0 = end * a * a, t1 = end * b * b;
    float y = height(h, 0.5 * (t0 + t1), mu);
    s += vec3(exp(-y / ${f(ATMOSPHERE.rayleighH)}), exp(-y / ${f(ATMOSPHERE.mieH)}), ozone(y)) * (t1 - t0);
  }
  return exp(-(BR * s.x + BX * uWeather.y * s.y + BO * s.z));
}
void main() {
  float e = vUv.y * vUv.y * 1.5707963, a = vUv.x * 3.14159265;
  float mu = max(sin(e), 0.001), c = cos(e);
  float flat_ = sqrt(max(0.0, 1.0 - uSun.y * uSun.y));
  float nu = c * cos(a) * flat_ + mu * uSun.y;
  float g = ${f(ATMOSPHERE.g)};
  float pr = 0.0596831 * (1.0 + nu * nu);
  float pm = 0.1193662 * (1.0 - g * g) * (1.0 + nu * nu) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * nu, 1.5));
  float end = leave(60.0, mu); vec3 d = vec3(0.0); vec3 l = vec3(0.0);
  for (int i = 0; i < 24; i++) {
    float p = float(i) / 24.0, q = float(i + 1) / 24.0; float t0 = end * p * p, t1 = end * q * q; float t = 0.5 * (t0 + t1);
    float y = height(60.0, t, mu);
    vec3 s = vec3(exp(-y / ${f(ATMOSPHERE.rayleighH)}), exp(-y / ${f(ATMOSPHERE.mieH)}) * uWeather.y, ozone(y)) * (t1 - t0);
    vec3 m = d + 0.5 * s;
    vec3 sun = through(y, (RG * uSun.y + t * nu) / (RG + y));
    l += exp(-(BR * m.x + BX * m.y + BO * m.z)) * sun * (BR * s.x * (pr + ${f(MULTI)}) + BM * s.y * (pm + ${f(MULTI)}));
    d += s;
  }
  gl_FragColor = vec4(l * ${f(ATMOSPHERE.sun * Math.PI)}, 1.0);
}`;

const DOME_VERT = /* glsl */ `
varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position.z = gl_Position.w * 0.9999999; }`;

const DOME = /* glsl */ `
varying vec3 vDir; uniform vec3 uMoon; uniform vec3 uLightColor; uniform float uTime; uniform float uStars; uniform float uDisc;
void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyAt(d);
  float up = smoothstep(-0.01, 0.06, d.y);
  float cover = 0.0;
  vec3 cloud = vec3(0.0);
  if (d.y > 0.015) {
    // A flat layer 1.6 km up, lit from the side of the sun.
    vec2 p = d.xz / (d.y + 0.09) * 1.25 + vec2(uTime * 0.0016, uTime * 0.0007);
    float n = fbm2(p) * 0.72 + fbm2(p * 2.7 + 7.0) * 0.28;
    float lo = mix(0.55, 0.12, uWeather.x), hi = mix(0.86, 0.5, uWeather.x);
    cover = smoothstep(lo, hi, n) * smoothstep(0.015, 0.16, d.y);
    vec2 s = normalize(uSun.xz + 1e-5) * 0.16;
    float m = fbm2(p - s) * 0.72 + fbm2((p - s) * 2.7 + 7.0) * 0.28;
    float shade = clamp(0.55 + (n - m) * -2.4 - cover * 0.25, 0.08, 1.0);
    float glow = pow(max(dot(d, uSun), 0.0), 6.0);
    vec3 grey = skyAt(vec3(0.0, 1.0, 0.0)) * 1.3 + c * 0.55;
    cloud = grey * (0.75 - 0.25 * cover) + uLightColor * (0.2 * shade + 0.5 * glow * (1.0 - cover * 0.7)) * mix(1.0, 0.35, uWeather.x);
  }
  if (uStars > 0.0) {
    vec3 q = d * 150.0; vec3 id = floor(q); float h = hash2(id.xy + id.z * 37.7);
    vec3 w = fract(q) - 0.5 - (vec3(hash1(h * 91.0), hash1(h * 57.0), hash1(h * 23.0)) - 0.5) * 0.6;
    float star = step(0.985, h) * smoothstep(0.16, 0.0, length(w)) * (0.4 + 0.6 * hash1(h * 311.0));
    star *= 0.75 + 0.25 * sin(uTime * (2.0 + 5.0 * hash1(h * 77.0)) + h * 60.0);
    c += star * uStars * up * mix(vec3(1.0, 0.82, 0.66), vec3(0.72, 0.84, 1.0), hash1(h * 13.0)) * 0.5;
    float m = dot(d, uMoon);
    float disc = smoothstep(0.99985, 0.99991, m);
    vec2 face = (d - uMoon * m).xz * 160.0;
    c += (disc * (0.75 + 0.35 * fbm2(face * 1.7 + 3.0)) * 0.9 + pow(max(m, 0.0), 900.0) * 0.05 + pow(max(m, 0.0), 40.0) * 0.006) * uStars * vec3(0.92, 0.96, 1.0);
  }
  float s = dot(d, uSun);
  c += uLightColor * uDisc * (smoothstep(0.999955, 0.99998, s) * 46.0 + pow(max(s, 0.0), 1600.0) * 1.2);
  c = mix(c, cloud, cover * mix(0.86, 0.97, uWeather.x));
  gl_FragColor = vec4(c, 1.0);
}`;

/** Sky for the eye, for reflections and for the light on the drone. */
export class SkyDome {
  readonly mesh: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly gl: WebGLRenderer;
  private readonly target: WebGLRenderTarget;
  private readonly quad: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly room = new Scene();
  private readonly copy: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly pmrem: PMREMGenerator;
  private env: WebGLRenderTarget | null = null;

  constructor(gl: WebGLRenderer, own: Disposer, u: CityUniforms) {
    this.gl = gl;
    this.target = own.own(new WebGLRenderTarget(128, 64, { type: HalfFloatType, depthBuffer: false, magFilter: LinearFilter, minFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping }));
    u.uSky.value = this.target.texture;
    const tri = own.own(new BufferGeometry());
    tri.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    // The texture is the target here, so this material must not even know about it.
    const bake = own.own(new ShaderMaterial({ vertexShader: SCREEN, fragmentShader: BAKE, uniforms: { uSun: u.uSun, uWeather: u.uWeather }, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false }));
    this.quad = new Mesh(tri, bake);
    this.quad.frustumCulled = false;
    const dome = (disc: number): ShaderMaterial => own.own(new ShaderMaterial({
      vertexShader: DOME_VERT, fragmentShader: `${NOISE}\n${SKY_LOOKUP}\n${DOME}`, side: BackSide, depthWrite: false, toneMapped: false,
      uniforms: { ...u, uStars: { value: 0 }, uDisc: { value: disc } },
    }));
    const ball = own.own(new SphereGeometry(1, 24, 16));
    this.mesh = new Mesh(ball, dome(1));
    this.mesh.frustumCulled = false;
    // After everything solid: most of it is hidden behind houses.
    this.mesh.renderOrder = 4;
    // For the environment map: no disc, the sun is a light of its own there.
    this.copy = new Mesh(ball, dome(0));
    this.copy.frustumCulled = false;
    this.room.add(this.copy);
    this.pmrem = own.own(new PMREMGenerator(gl));
    own.defer(() => this.env?.dispose());
  }

  set stars(x: number) {
    this.mesh.material.uniforms.uStars!.value = x;
  }

  /** 1 while the sun is the light, 0 for the moon. */
  set disc(x: number) {
    this.mesh.material.uniforms.uDisc!.value = x;
  }

  /** New position of the sun or new weather. */
  bake(): void {
    const before = this.gl.getRenderTarget();
    this.gl.setRenderTarget(this.target);
    this.gl.render(this.quad, this.camera);
    this.gl.setRenderTarget(before);
  }

  /** Reflections for the materials of the drone. Costs a few dozen draw calls, so only when the light has changed. */
  environment(): Texture {
    const next = this.pmrem.fromScene(this.room, 0.02, 0.1, 10);
    this.env?.dispose();
    this.env = next;
    return next.texture;
  }
}
