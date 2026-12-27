import { DataTexture, DataUtils, HalfFloatType, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, LinearFilter, Matrix4, RGBAFormat, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import type { BufferGeometry, IUniform, Texture } from 'three';
import type { ShaderMaterialParameters } from 'three';
import { LOOK_STRIDE } from '../../city/cityGenerator.ts';
import type { City } from '../../city/cityGenerator.ts';

/** Values every city shader reads. One set of objects, shared by all materials: writing one updates all of them. */
export const cityUniforms = () => ({
  uTime: { value: 0 },
  /** Direction to the light that casts shadows, its colour, and the sun itself for the sky. */
  uLight: { value: new Vector3(0, 1, 0) },
  uLightColor: { value: new Vector3() },
  uSun: { value: new Vector3(0, 1, 0) },
  uMoon: { value: new Vector3(0, 1, 0) },
  uAmbient: { value: [new Vector3(), new Vector3(), new Vector3(), new Vector3()] },
  uSky: { value: null as Texture | null },
  /** Clouds 0..1, haze, wetness 0..1, rain 0..1. */
  uWeather: { value: new Vector4(0, 2, 0, 0) },
  uGlow: { value: new Vector3() },
  uLamps: { value: 0 },
  uRooms: { value: new Vector3() },
  /** Static shadows: the whole city, and a finer map around the drone. Edges in world metres per texel. */
  uShadowFar: { value: null as Texture | null },
  uShadowNear: { value: null as Texture | null },
  uShadowFarM: { value: new Matrix4() },
  uShadowNearM: { value: new Matrix4() },
  uShadowTexel: { value: new Vector2(0.3, 0.1) },
  /** Shadow of the drone, and how much of the sun a drone at that height can cover. */
  uShadowDrone: { value: null as Texture | null },
  uShadowDroneM: { value: new Matrix4() },
  uDrone: { value: new Vector4(0, -1000, 0, 0) },
  /** Open sky seen from the street, and the light of the lamps on the ground. */
  uOpen: { value: null as Texture | null },
  uPools: { value: null as Texture | null },
  /** Mirror image for wet streets and water; `uMirrorOn` 0 falls back to the sky. */
  uMirror: { value: null as Texture | null },
  uMirrorOn: { value: 0 },
  uViewport: { value: new Vector4(0, 0, 1, 1) },
  /** While the mirror image is drawn: everything below this height is cut away. */
  uCut: { value: -1000 },
});

export type CityUniforms = ReturnType<typeof cityUniforms>;
export type Uniforms = Record<string, IUniform>;

/** The square of ground that the maps from above cover. */
export const MAP_HALF = 640;

export const NOISE = /* glsl */ `
float hash1(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float noise2(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
float fbm2(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
`;

/** Sky lookup: the texture holds azimuth from the sun and the root of the elevation. */
export const SKY_LOOKUP = /* glsl */ `
uniform sampler2D uSky; uniform vec3 uSun; uniform vec4 uWeather; uniform vec3 uGlow;
vec3 skyAt(vec3 d) {
  float e = asin(clamp(d.y, 0.0, 1.0)) / 1.5707963;
  vec2 a = normalize(d.xz + vec2(1e-5, 0.0)); vec2 s = normalize(uSun.xz + vec2(1e-5, 0.0));
  float u = acos(clamp(dot(a, s), -1.0, 1.0)) / 3.14159265;
  vec3 c = texture2D(uSky, vec2(mix(0.5 / 128.0, 127.5 / 128.0, u), mix(0.5 / 64.0, 63.5 / 64.0, sqrt(e)))).rgb;
  float g = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, vec3(0.97, 1.0, 1.05) * g * 0.9, uWeather.x * 0.8);
  // City lights on the haze above the horizon.
  return c + uGlow * (1.0 + 2.5 * exp(-e * 9.0)) * (1.0 + 0.6 * uWeather.x);
}
`;

/** Lighting shared by everything that stands in the city. */
export const LIGHTING = /* glsl */ `
uniform float uTime; uniform vec3 uLight; uniform vec3 uLightColor; uniform vec3 uAmbient[4];
uniform float uLamps; uniform vec3 uRooms;
uniform sampler2DShadow uShadowFar; uniform sampler2DShadow uShadowNear; uniform sampler2DShadow uShadowDrone;
uniform mat4 uShadowFarM; uniform mat4 uShadowNearM; uniform mat4 uShadowDroneM; uniform vec2 uShadowTexel; uniform vec4 uDrone;
uniform sampler2D uOpen; uniform sampler2D uPools; uniform float uCut;

vec2 mapUv(vec2 xz) { return vec2(xz.x, -xz.y) / ${(MAP_HALF * 2).toFixed(1)} + 0.5; }

// Eight taps on a turned spiral: soft, without the staircase of a small grid.
float soft(sampler2DShadow map, vec3 c, float r) {
  float s = 0.0;
  float a = hash2(gl_FragCoord.xy) * 6.2832;
  // Written out: Direct3D complains about comparison lookups inside loops.
#define TAP(k, turn) s += texture(map, vec3(c.xy + vec2(cos(a + turn), sin(a + turn)) * r * k, c.z));
  TAP(0.25, 0.0) TAP(0.433, 2.4) TAP(0.559, 4.8) TAP(0.661, 0.917) TAP(0.75, 3.317) TAP(0.829, 5.717) TAP(0.901, 1.834) TAP(0.968, 4.234)
#undef TAP
  return s / 8.0;
}

float sunlit(vec3 p, vec3 n) {
  float facing = dot(n, uLight);
  if (facing <= 0.0) return 0.0;
  float slope = sqrt(1.0 - facing * facing);
  float s;
  vec3 c = (uShadowNearM * vec4(p + n * uShadowTexel.y * (0.8 + 1.8 * slope), 1.0)).xyz;
  if (all(lessThan(abs(c - 0.5), vec3(0.485)))) s = soft(uShadowNear, c, 1.6 / 2048.0);
  else {
    c = (uShadowFarM * vec4(p + n * uShadowTexel.x * (0.8 + 1.8 * slope), 1.0)).xyz;
    s = all(lessThan(abs(c.xy - 0.5), vec2(0.499))) ? soft(uShadowFar, c, 1.4 / 4096.0) : 1.0;
  }
  // The sun is half a degree wide: far below the drone its shadow is wide and weak.
  float drop = dot(uDrone.xyz - p, uLight);
  if (uDrone.w > 0.0 && drop > -uDrone.w) {
    vec3 d = (uShadowDroneM * vec4(p, 1.0)).xyz;
    float blur = max(drop, 0.0) * 0.0093 / (uDrone.w * 4.0);
    if (all(lessThan(abs(d.xy - 0.5), vec2(0.499)))) s = min(s, mix(1.0, soft(uShadowDrone, vec3(d.xy, min(d.z, 0.999)), 0.004 + blur), 1.0 / (1.0 + blur * blur * 60.0)));
  }
  return s;
}

vec3 ambientAt(vec3 n) { return max(uAmbient[0] + uAmbient[1] * n.x + uAmbient[2] * n.y + uAmbient[3] * n.z, vec3(0.0)); }

// How much of the sky is seen between the houses, at height y above the street.
float openAt(vec3 p, vec3 n) {
  vec4 o = texture2D(uOpen, mapUv(p.xz + n.xz * 3.0));
  float up = clamp(p.y / max(o.g * 180.0, 4.0), 0.0, 1.0);
  return mix(o.r, 1.0, up * (2.0 - up));
}

vec3 lampLight(vec3 p, vec3 n) {
  vec3 l = texture2D(uPools, mapUv(p.xz + n.xz * 1.5)).rgb;
  float h = clamp(1.0 - p.y / 11.0, 0.0, 1.0);
  return l * l * uLamps * h * h * (0.75 + 0.25 * n.y) * 0.75;
}

vec3 lit(vec3 albedo, vec3 p, vec3 n, float ao, float sun) {
  float open = openAt(p, n) * ao;
  return albedo * (uLightColor * max(dot(n, uLight), 0.0) * sun + ambientAt(n) * open + lampLight(p, n));
}

float ggx(vec3 n, vec3 v, vec3 l, float rough) {
  vec3 h = normalize(v + l); float a = rough * rough; float d = max(dot(n, h), 0.0); d = d * d * (a * a - 1.0) + 1.0;
  float k = max(dot(l, h), 0.1);
  return a * a / (4.0 * d * d * k * k * (rough + 0.5));
}

float fresnel(float c, float f0) { float x = 1.0 - clamp(c, 0.0, 1.0); float y = x * x; return f0 + (1.0 - f0) * y * y * x; }

// Haze between the eye and p. It takes the colour of the sky behind it.
vec3 hazed(vec3 c, vec3 p) {
  vec3 d = p - cameraPosition; float l = length(d); d /= l;
  float up = d.y * l / 260.0;
  float thin = abs(up) < 1e-3 ? 1.0 : (1.0 - exp(-up)) / up;
  float k = 1.0 - exp(-l * thin * exp(-max(cameraPosition.y, 0.0) / 260.0) * (0.000085 * uWeather.y + 0.0011 * uWeather.w));
  return mix(c, skyAt(normalize(vec3(d.x, max(d.y, 0.012), d.z))), k);
}
`;

/** Places a unit solid of the collision world: centre, half extents, cosine and sine of the heading. */
export const SOLID = /* glsl */ `
attribute vec3 iAt; attribute vec3 iHalf; attribute vec2 iTurn; attribute vec4 iLook;
vec3 turned(vec3 v) { return vec3(v.x * iTurn.x + v.z * iTurn.y, v.y, -v.x * iTurn.y + v.z * iTurn.x); }
vec3 untint(float c) { return vec3(floor(c / 65536.0), floor(mod(c, 65536.0) / 256.0), mod(c, 256.0)) / 255.0; }
vec3 tint(float c) { vec3 s = untint(c); return s * (s * (s * 0.305306011 + 0.682171111) + 0.012522878); }
`;

const STRIDE = 8 + LOOK_STRIDE;

/** The solids of a city that pass `pick`, as instances of `shape`. The same numbers the drone collides with. */
export const solids = (city: City, shape: BufferGeometry, pick: (tag: number, look: number, i: number) => boolean): InstancedBufferGeometry => {
  const { data, tag, count } = city.prims;
  const chosen: number[] = [];
  for (let i = 0; i < count; i++) if (pick(tag[i]!, city.look[i * LOOK_STRIDE]!, i)) chosen.push(i);
  const out = new Float32Array(chosen.length * STRIDE);
  chosen.forEach((i, k) => {
    for (let q = 0; q < 8; q++) out[k * STRIDE + q] = data[i * 8 + q]!;
    for (let q = 0; q < LOOK_STRIDE; q++) out[k * STRIDE + 8 + q] = city.look[i * LOOK_STRIDE + q]!;
  });
  const geo = new InstancedBufferGeometry();
  geo.index = shape.index;
  for (const [name, attribute] of Object.entries(shape.attributes)) geo.setAttribute(name, attribute);
  const buffer = new InstancedInterleavedBuffer(out, STRIDE);
  geo.setAttribute('iAt', new InterleavedBufferAttribute(buffer, 3, 0));
  geo.setAttribute('iHalf', new InterleavedBufferAttribute(buffer, 3, 3));
  geo.setAttribute('iTurn', new InterleavedBufferAttribute(buffer, 2, 6));
  geo.setAttribute('iLook', new InterleavedBufferAttribute(buffer, 4, 8));
  geo.instanceCount = chosen.length;
  return geo;
};

export const cityMaterial = (u: CityUniforms, vertex: string, fragment: string, more: ShaderMaterialParameters = {}): ShaderMaterial =>
  new ShaderMaterial({
    ...more, toneMapped: false,
    uniforms: { ...u, ...more.uniforms },
    vertexShader: vertex,
    fragmentShader: `${NOISE}\n${SKY_LOOKUP}\n${LIGHTING}\n${fragment}`,
  });

/** Distances to paths and shore for the park, metres. */
export const distanceMap = (w: number, h: number, at: (u: number, v: number) => readonly [number, number, number, number]): DataTexture => {
  const data = new Uint16Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = at((x + 0.5) / w, (y + 0.5) / h);
      for (let q = 0; q < 4; q++) data[(y * w + x) * 4 + q] = DataUtils.toHalfFloat(v[q]!);
    }
  }
  const t = new DataTexture(data, w, h, RGBAFormat, HalfFloatType);
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
};
