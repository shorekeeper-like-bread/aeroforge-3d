import type { Texture, ShaderMaterial } from 'three';
import { BufferAttribute, BufferGeometry, PlaneGeometry } from 'three';
import type { City } from '../../city/cityGenerator.ts';
import { pathDistance, pondDistance } from '../../city/cityGenerator.ts';
import { LANE_OFFSETS, MAIN_HALF, QUAY, SIDE_HALF, SUPER, WALK } from '../../city/layout.ts';
import type { CityUniforms } from './common.ts';
import { SOLID, cityMaterial, distanceMap } from './common.ts';

/** Streets, quay and sea in one flat square that reaches the horizon. */
export const groundPlane = (): PlaneGeometry => {
  const g = new PlaneGeometry(24000, 24000, 24, 24);
  g.rotateX(-Math.PI / 2);
  return g;
};

/** Pavement slab: top face only, and the kerb around it. */
export const slabShape = (): BufferGeometry => {
  const p: number[] = [];
  const n: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], m: number[]): void => {
    for (const v of [a, b, c, a, c, d]) {
      p.push(...v);
      n.push(...m);
    }
  };
  quad([-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1], [0, 1, 0]);
  quad([-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], [0, 0, 1]);
  quad([1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1], [0, 0, -1]);
  quad([1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1], [1, 0, 0]);
  quad([-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, 0, 0]);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
  g.setAttribute('normal', new BufferAttribute(Float32Array.from(n), 3));
  return g;
};

/** The park in a map: distance to the paths, distance to the shore. */
export const parkMap = (city: City): Texture =>
  distanceMap(320, 640, (u, v) => {
    const x = -120 + u * 240;
    const z = 120 - v * 480;
    return [pathDistance(city.paths, x, z), pondDistance(city.pond, x, z), 0, 0];
  });

const WET = /* glsl */ `
uniform sampler2D uMirror; uniform float uMirrorOn; uniform vec4 uViewport;

// Rings of raindrops: slope of the surface.
vec2 drops(vec2 p) {
  vec2 s = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 q = p * (k == 0 ? 2.3 : 3.7) + float(k) * 17.3; vec2 i = floor(q); vec2 h = hash22(i + float(k) * 7.0);
    float t = fract(uTime * 1.4 + h.x); vec2 d = fract(q) - 0.25 - 0.5 * hash22(i + floor(uTime * 1.4 + h.x));
    float l = length(d); s += d / max(l, 1e-3) * sin((l - t * 0.5) * 60.0) * smoothstep(0.06, 0.0, abs(l - t * 0.5)) * (1.0 - t);
  }
  return s;
}

// Mirror image on wet ground and water. Rough ground smears it downwards.
vec3 mirrored(vec3 p, vec3 v, vec2 slope, float rough) {
  vec3 r = reflect(-v, normalize(vec3(slope.x, 1.0, slope.y))); r.y = max(r.y, 0.004);
  vec3 c = vec3(0.0);
  if (uMirrorOn < 0.5) {
    vec3 sky = skyAt(normalize(r));
    // Without a mirror image the houses along the street still hide the lower sky.
    float o = texture2D(uOpen, mapUv(p.xz)).g * 180.0;
    float line = o / 40.0;
    vec3 houses = ambientAt(vec3(0.0, 0.0, 1.0)) * 0.22 + vec3(0.09, 0.07, 0.04) * uRooms.x * uLamps;
    c = mix(houses, sky, smoothstep(line - 0.3, line + 0.3, r.y / max(length(r.xz), 0.05)));
  } else {
  vec2 uv = (gl_FragCoord.xy - uViewport.xy) / uViewport.zw; uv.y = 1.0 - uv.y;
  uv += slope * vec2(0.35, 0.8);
  float j = hash2(gl_FragCoord.xy) - 0.5;
  for (int i = 0; i < 6; i++) { float k = (float(i) + j) / 6.0; c += min(textureLod(uMirror, clamp(uv + vec2(0.0, (k - 0.35) * rough * 0.3), 0.001, 0.999), 0.0).rgb, vec3(6.0)) / 6.0; }
  }
  return c;
}

vec3 water(vec3 p, vec3 v, float calm, float sun, float open) {
  float far = length(cameraPosition - p);
  vec2 q = p.xz * mix(0.35, 0.9, calm); float t = uTime * 0.7;
  float fade = 1.0 / (1.0 + far * mix(0.006, 0.02, calm));
  vec2 s = vec2(noise2(q + t) - noise2(q + vec2(0.35, 0.0) + t), noise2(q - t * 0.8) - noise2(q + vec2(0.0, 0.35) - t * 0.8));
  s += 0.6 * vec2(noise2(q * 3.1 - t * 1.3) - noise2(q * 3.1 + vec2(0.35, 0.0) - t * 1.3), noise2(q * 3.3 + t) - noise2(q * 3.3 + vec2(0.0, 0.35) + t));
  s *= mix(0.42, 0.1, calm) * fade;
  if (uWeather.w > 0.0 && far < 45.0) s += drops(p.xz) * 0.08 * uWeather.w;
  vec3 n = normalize(vec3(s.x, 1.0, s.y));
  float F = fresnel(max(dot(n, v), 0.02), 0.02);
  vec3 deep = mix(vec3(0.012, 0.045, 0.055), vec3(0.03, 0.05, 0.03), calm) * (ambientAt(vec3(0.0, 1.0, 0.0)) * open + uLightColor * max(uLight.y, 0.0) * 0.5 * sun);
  vec3 r = reflect(-v, n); r.y = abs(r.y);
  vec3 up = calm > 0.5 ? mirrored(p, v, s, 0.05) : skyAt(normalize(r));
  vec3 c = mix(deep, up, F);
  // Glitter: the sun on waves that are too small to draw.
  float a = 0.09 + 0.12 * (1.0 - fade);
  c += uLightColor * sun * min(ggx(n, v, normalize(uLight), a), 60.0) * 0.02 * max(uLight.y, 0.02) * 3.0;
  return c;
}

vec3 pavedWet(vec3 albedo, vec3 p, vec3 v, float puddle, float rough, float sun) {
  float wet = uWeather.z;
  float pool = wet * puddle;
  albedo *= 1.0 - wet * (0.5 + 0.2 * puddle);
  vec3 c = lit(albedo, p, vec3(0.0, 1.0, 0.0), 1.0, sun);
  float far = length(cameraPosition - p);
  if (wet > 0.0) {
    vec2 s = (vec2(noise2(p.xz * 5.0), noise2(p.xz * 5.0 + 9.0)) - 0.5) * 0.05 * (1.0 - pool);
    if (uWeather.w > 0.0 && far < 40.0) s += drops(p.xz) * 0.07 * uWeather.w * (0.3 + 0.7 * pool);
    float F = fresnel(max(v.y, 0.02), 0.025) * mix(0.55, 1.0, pool) * wet;
    c = mix(c, mirrored(p, v, s, mix(0.8, 0.08, pool)), F);
    c += uLightColor * sun * min(ggx(normalize(vec3(s.x, 1.0, s.y)), v, uLight, mix(0.4, 0.12, pool)), 30.0) * 0.03 * uLight.y;
  } else c += uLightColor * sun * ggx(vec3(0.0, 1.0, 0.0), v, uLight, rough) * 0.03 * uLight.y;
  return c;
}
`;

const GROUND_VERT = /* glsl */ `
varying vec3 vP;
void main() { vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;

const f = (x: number): string => x.toFixed(3);
const LANE = (LANE_OFFSETS[0]! + LANE_OFFSETS[1]!) / 2;

const GROUND = /* glsl */ `
${WET}
varying vec3 vP; uniform float uSideX[10]; uniform float uSideZ[10];

float line(float d, float half_, float w) { return smoothstep(half_ + w, half_ - w, abs(d)); }

// Across and along one road. Both roads of a crossing call this with their own axes.
void road(float a, float b, float toMain, float half_, bool main_, vec2 w, inout float white, inout float yellow, inout float worn) {
  // The marks stop short of the crossing.
  float open = step(${f(MAIN_HALF + 5.2)}, toMain);
  if (main_) {
    yellow = max(yellow, line(abs(a) - 0.16, 0.06, w.x) * open);
    white = max(white, line(abs(a) - ${f(LANE)}, 0.07, w.x) * smoothstep(0.5, 0.45, abs(fract(b / 9.0) - 0.5) * 2.0) * open);
    white = max(white, line(abs(a) - ${f(LANE_OFFSETS[1]! + 1.75)}, 0.05, w.x) * open);
    white = max(white, step(${f(LANE_OFFSETS[1]! + 1.75)}, abs(a)) * line((fract(b / 6.2) - 0.5) * 6.2, 0.05, w.y) * step(${f(MAIN_HALF + 9)}, toMain));
    for (int i = 0; i < 2; i++) { float o = i == 0 ? ${f(LANE_OFFSETS[0]!)} : ${f(LANE_OFFSETS[1]!)}; worn = max(worn, exp(-pow((abs(abs(a) - o) - 0.8) * 2.2, 2.0))); }
  } else white = max(white, line(a, 0.06, w.x) * step(0.45, fract(b / 6.0)) * open);
  // Zebra and stop line.
  float z = toMain - ${f(MAIN_HALF + 1)};
  if (z > 0.0 && z < 3.2) white = max(white, smoothstep(0.24 + w.x, 0.24 - w.x, abs(fract(a / 1.1 + 0.5) - 0.5)) * step(abs(a), half_ - 0.4));
  white = max(white, line(toMain - ${f(MAIN_HALF + 5.2)}, 0.18, w.y) * step(abs(a), half_ - 0.3));
}

void main() {
  vec3 eye = cameraPosition - vP; float far = length(eye); vec3 v = eye / far; vec3 p = vP; vec3 up = vec3(0.0, 1.0, 0.0);
  vec2 q = p.xz; vec2 m = abs(q); float edge = max(m.x, m.y);
  vec3 c;
  if (edge > ${f(QUAY)}) {
    float sun = edge < 1100.0 ? sunlit(p, up) : step(0.0, uLight.y);
    c = water(p, v, 0.0, sun, 1.0);
    // Foam at the wall.
    float foam = smoothstep(3.0, 0.0, edge - ${f(QUAY)} - 1.2 * noise2(q * 0.4 + uTime * 0.3)) * noise2(q * 2.1 + uTime * 0.6);
    c += foam * 0.35 * (ambientAt(up) + uLightColor * sun * max(uLight.y, 0.0));
    gl_FragColor = vec4(hazed(c, p), 1.0);
    return;
  }
  float sun = sunlit(p, up);
  vec2 w = fwidth(q) * 0.7 + 0.004;
  float grain = noise2(q * 9.0) * 0.5 + hash2(floor(q * 40.0)) * 0.5;
  grain = mix(grain, 0.5, smoothstep(12.0, 50.0, far));
  float broad = fbm2(q * 0.07);
  vec3 tar = vec3(0.058, 0.06, 0.063) * (0.75 + 0.5 * broad) * (0.82 + 0.36 * grain);
  // Repairs: darker rectangles here and there.
  vec2 patch_ = floor(q / vec2(7.0, 5.0)); if (hash2(patch_) > 0.93) tar *= 0.72;

  vec2 a = mod(q, ${f(SUPER)}) - ${f(SUPER / 2)};
  bool mx = abs(a.x) < ${f(MAIN_HALF)} && m.x < 480.0, mz = abs(a.y) < ${f(MAIN_HALF)} && m.y < 480.0;
  float toX = m.x < 480.0 ? abs(a.x) : 1000.0, toZ = m.y < 480.0 ? abs(a.y) : 1000.0;
  float white = 0.0, yellow = 0.0, worn = 0.0;
  if (edge > 596.0 && !(mx || mz)) {
    // Quay.
    vec2 s = fract(q / 3.0); tar = vec3(0.3, 0.295, 0.28) * (0.85 + 0.2 * broad) * (0.9 + 0.1 * step(0.015, min(s.x, s.y)));
  } else {
    if (mx && !mz) road(a.x, q.y, toZ, ${f(MAIN_HALF)}, true, w, white, yellow, worn);
    if (mz && !mx) road(a.y, q.x, toX, ${f(MAIN_HALF)}, true, w.yx, white, yellow, worn);
    if (!mx && !mz) for (int i = 0; i < 10; i++) {
      float dx = q.x - uSideX[i], dz = q.y - uSideZ[i];
      if (abs(dx) < ${f(SIDE_HALF)}) { bool cross_ = false; for (int k = 0; k < 10; k++) if (abs(q.y - uSideZ[k]) < ${f(SIDE_HALF + 1.5)}) cross_ = true; if (!cross_) road(dx, q.y, toZ, ${f(SIDE_HALF)}, false, w, white, yellow, worn); }
      if (abs(dz) < ${f(SIDE_HALF)}) { bool cross_ = false; for (int k = 0; k < 10; k++) if (abs(q.x - uSideX[k]) < ${f(SIDE_HALF + 1.5)}) cross_ = true; if (!cross_) road(dz, q.x, toX, ${f(SIDE_HALF)}, false, w.yx, white, yellow, worn); }
    }
  }
  tar *= 1.0 - 0.16 * worn;
  float rub = smoothstep(0.25, 0.6, fbm2(q * 1.3 + 3.0)) * 0.55 + 0.45;
  tar = mix(tar, vec3(0.62, 0.63, 0.61), white * rub);
  tar = mix(tar, vec3(0.6, 0.41, 0.06), yellow * rub);
  // Gutters lie lowest.
  float puddle = smoothstep(0.5, 0.74, fbm2(q * 0.23 + 11.0) * 0.8 + 0.2 * noise2(q * 1.7) + 0.07 * worn);
  c = pavedWet(tar, p, v, puddle, 0.75, sun);
  gl_FragColor = vec4(hazed(c, p), 1.0);
}`;

const SLAB_VERT = /* glsl */ `
${SOLID}
varying vec3 vP; varying vec3 vN; varying vec2 vEdge; flat varying vec2 vUse; flat varying vec2 vSize;
void main() {
  vec3 l = position * iHalf; vEdge = l.xz; vSize = iHalf.xz; vUse = vec2(iLook.z, iLook.y); vP = iAt + turned(l); vN = turned(normal);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;

const SLAB = /* glsl */ `
${WET}
varying vec3 vP; varying vec3 vN; varying vec2 vEdge; flat varying vec2 vUse; flat varying vec2 vSize; uniform sampler2D uPark;

vec3 grass(vec2 q, float far) {
  float broad = fbm2(q * 0.09), fine = mix(noise2(q * 11.0) * 0.6 + hash2(floor(q * 34.0)) * 0.4, 0.5, smoothstep(10.0, 60.0, far));
  vec3 g = mix(vec3(0.075, 0.108, 0.036), vec3(0.15, 0.165, 0.064), broad);
  g *= 0.92 + 0.12 * step(0.5, fract((q.x + q.y) / 7.0));
  return g * (0.62 + 0.76 * fine);
}

void main() {
  vec3 eye = cameraPosition - vP; float far = length(eye); vec3 v = eye / far; vec3 n = normalize(vN); vec2 q = vP.xz;
  float sun = sunlit(vP, n);
  if (n.y < 0.5) { gl_FragColor = vec4(hazed(lit(vec3(0.36, 0.35, 0.33), vP, n, 0.8, sun), vP), 1.0); return; }
  float w = max(fwidth(q.x), fwidth(q.y));
  float broad = fbm2(q * 0.11 + 5.0);
  bool green = vUse.x > 2.5;
  vec2 pk = green ? texture2D(uPark, vec2((q.x + 120.0) / 240.0, (120.0 - q.y) / 480.0)).rg : vec2(50.0);
  if (green && pk.y < 0.0) {
    gl_FragColor = vec4(hazed(water(vP, v, 1.0, sun, openAt(vP, n)), vP), 1.0);
    return;
  }
  vec3 a; float dry = 0.0; float puddle = smoothstep(0.54, 0.66, fbm2(q * 0.31 + 2.0));
  // Paving stones of the pavement.
  vec2 t = q / vec2(0.9, 0.6); t.x += 0.5 * mod(floor(t.y), 2.0); vec2 tf = fract(t);
  float joint = max(smoothstep(0.03 + w, 0.0, min(tf.x, 1.0 - tf.x)), smoothstep(0.045 + w * 1.5, 0.0, min(tf.y, 1.0 - tf.y))) * smoothstep(0.4, 0.1, w);
  vec3 stone = vec3(0.29, 0.28, 0.262) * (0.84 + 0.3 * broad) * mix(1.0, 0.9 + 0.2 * hash2(floor(t)), smoothstep(0.5, 0.15, w)) * (1.0 - 0.4 * joint);
  vec2 rim = vSize - abs(vEdge); float kerb = min(rim.x, rim.y);
  if (green) {
    vec3 lawn = grass(q, far);
    // Reeds and mud at the shore, gravel on the paths.
    lawn = mix(vec3(0.075, 0.062, 0.042), lawn, smoothstep(0.2, 1.8, pk.y + 0.8 * (broad - 0.5)));
    float path = smoothstep(0.12, -0.12, pk.x + 0.18 * (noise2(q * 2.4) - 0.5));
    vec3 grit = vec3(0.36, 0.31, 0.235) * (0.8 + 0.3 * broad) * mix(0.8 + 0.4 * hash2(floor(q * 26.0)), 1.0, smoothstep(8.0, 40.0, far));
    a = mix(lawn, grit, path);
    a *= 1.0 - 0.3 * smoothstep(0.35, 0.0, abs(pk.x - 0.1));
    float walk = step(kerb, ${f(WALK)});
    a = mix(a, stone, walk);
    dry = (1.0 - path) * (1.0 - walk);
  } else {
    a = stone;
    if (kerb > ${f(WALK)}) {
      if (vUse.x > 1.5) { a = grass(q, far); dry = 1.0; }
      else { vec2 s = fract(q / 2.4); a = vec3(0.21, 0.208, 0.2) * (0.8 + 0.4 * broad) * (1.0 - 0.3 * smoothstep(0.02 + w * 0.4, 0.0, min(min(s.x, 1.0 - s.x), min(s.y, 1.0 - s.y)))); }
    }
  }
  if (kerb < 0.28) { a = vec3(0.4, 0.39, 0.37) * (0.9 + 0.15 * broad); dry = 0.0; }
  vec3 c = dry > 0.5 ? lit(a * (1.0 - 0.25 * uWeather.z), vP, n, 1.0, sun) : pavedWet(a, vP, v, puddle, 0.8, sun);
  gl_FragColor = vec4(hazed(c, vP), 1.0);
}`;

export const groundMaterial = (u: CityUniforms, city: City): ShaderMaterial =>
  cityMaterial(u, GROUND_VERT, GROUND, { uniforms: { uSideX: { value: [...city.sideX] }, uSideZ: { value: [...city.sideZ] } } });

export const slabMaterial = (u: CityUniforms, park: Texture): ShaderMaterial => cityMaterial(u, SLAB_VERT, SLAB, { uniforms: { uPark: { value: park } } });
