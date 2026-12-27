import type { ShaderMaterial } from 'three';
import { AdditiveBlending, BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Vector3 } from 'three';
import type { City } from '../../city/cityGenerator.ts';
import { TAG } from '../../city/cityGenerator.ts';
import type { CityUniforms } from './common.ts';
import { cityMaterial } from './common.ts';

/** Lamps and beacons as sprites that never get smaller than a pixel or two: they make the city at night. */
export const lightPoints = (city: City): BufferGeometry => {
  const p: number[] = [];
  const kind: number[] = [];
  const { data, tag, count } = city.prims;
  for (let i = 0; i < count; i++) {
    if (tag[i] !== TAG.lantern) continue;
    p.push(data[i * 8]!, data[i * 8 + 1]! - 0.2, data[i * 8 + 2]!);
    kind.push(0);
  }
  for (let i = 0; i < city.beacons.length; i += 3) {
    p.push(city.beacons[i]!, city.beacons[i + 1]!, city.beacons[i + 2]!);
    kind.push(1 + ((i / 3) % 7) * 0.05);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
  g.setAttribute('aKind', new BufferAttribute(Float32Array.from(kind), 1));
  return g;
};

const POINT_VERT = /* glsl */ `
attribute float aKind; uniform vec4 uViewport; uniform float uTime; uniform float uLamps; uniform float uCut;
varying vec3 vGlow;
void main() {
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  float px = uViewport.w * projectionMatrix[1][1] / gl_Position.w;
  bool beacon = aKind > 0.5;
  float want = (beacon ? 0.75 : 0.62) * px; float size = clamp(want, 2.2, 90.0);
  // Smaller than a pixel: same light, spread over the pixels it gets.
  float k = min(1.0, want * want / (size * size) * 6.0);
  float blink = smoothstep(0.32, 0.4, fract(uTime * 0.55 + aKind)) * smoothstep(0.86, 0.78, fract(uTime * 0.55 + aKind));
  vGlow = beacon ? vec3(1.0, 0.045, 0.02) * mix(0.35, 1.3, uLamps) * blink * max(k, 0.3) : vec3(1.0, 0.72, 0.4) * uLamps * 0.42 * k;
  gl_PointSize = position.y < uCut || dot(vGlow, vec3(1.0)) < 0.002 ? 0.0 : size;
  if (gl_PointSize < 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const POINT = /* glsl */ `
varying vec3 vGlow;
void main() { vec2 d = gl_PointCoord * 2.0 - 1.0; float r = dot(d, d); if (r > 1.0) discard; float a = 1.0 - r; gl_FragColor = vec4(vGlow * (a * a + 2.5 * smoothstep(0.2, 0.0, r)), 1.0); }`;

export const pointMaterial = (u: CityUniforms): ShaderMaterial => cityMaterial(u, POINT_VERT, POINT, { transparent: true, blending: AdditiveBlending, depthWrite: false });

/** Streaks of rain in a box that travels with the camera. */
export const rainShape = (drops: number): InstancedBufferGeometry => {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  const seed = new Float32Array(drops * 4);
  // Low-discrepancy points: no clumps, no holes.
  for (let i = 0; i < drops; i++) seed.set([(i * 0.8191725) % 1, (i * 0.6710436) % 1, (i * 0.5497004) % 1, (i * 0.618034) % 1], i * 4);
  g.setAttribute('iSeed', new InstancedBufferAttribute(seed, 4));
  g.instanceCount = drops;
  return g;
};

const RAIN_VERT = /* glsl */ `
attribute vec4 iSeed; uniform float uTime; uniform vec4 uWeather; uniform vec4 uBreeze; uniform vec4 uViewport; uniform vec3 uCamVel;
varying float vA; varying float vX;
void main() {
  vec3 box = vec3(36.0, 26.0, 36.0); float speed = 8.5 + iSeed.w * 2.0;
  vec3 fall = vec3(uBreeze.x, -speed, uBreeze.y);
  vec3 p = iSeed.xyz * box + fall * uTime; p = mod(p - cameraPosition, box) - box * 0.5 + cameraPosition;
  vec3 streak = (fall - uCamVel) * 0.03;
  vec3 q = p + streak * position.y;
  vec4 a = viewMatrix * vec4(p, 1.0), b = viewMatrix * vec4(p + streak, 1.0);
  vec2 dir = normalize(b.xy / min(b.z, -0.1) - a.xy / min(a.z, -0.1) + 1e-6);
  vec4 v = viewMatrix * vec4(q, 1.0);
  float d = -v.z; float px = d * 2.0 / (uViewport.w * projectionMatrix[1][1]);
  float w = max(0.0016, px * 0.55);
  v.xy += vec2(-dir.y, dir.x) * position.x * w;
  vX = position.x;
  vA = step(iSeed.w, uWeather.w) * min(1.0, 0.0016 / w * 2.2) * smoothstep(0.35, 1.2, d) * smoothstep(18.0, 9.0, d) * step(0.05, p.y);
  gl_Position = vA > 0.0 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const RAIN = /* glsl */ `
varying float vA; varying float vX;
void main() { vec3 c = ambientAt(vec3(0.0, 1.0, 0.0)) * 1.3 + vec3(0.14, 0.1, 0.06) * uLamps; gl_FragColor = vec4(c, vA * 0.5 * (1.0 - vX * vX)); }`;

export const rainMaterial = (u: CityUniforms, breeze: { value: unknown }, camVel: { value: Vector3 }): ShaderMaterial =>
  cityMaterial(u, RAIN_VERT, RAIN, { transparent: true, depthWrite: false, side: DoubleSide, uniforms: { uBreeze: breeze, uCamVel: camVel } });

/** Landing zones: markings on the roof and a shaft of light above. */
export const zoneDiscs = (city: City): InstancedBufferGeometry => {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, -1, 0, -1]), 3));
  return placed(g, city);
};

export const zoneShafts = (city: City): InstancedBufferGeometry => {
  const tube = new CylinderGeometry(1, 1, 1, 40, 1, true);
  const g = new InstancedBufferGeometry();
  g.index = tube.index;
  g.setAttribute('position', tube.getAttribute('position'));
  return placed(g, city);
};

const placed = (g: InstancedBufferGeometry, city: City): InstancedBufferGeometry => {
  g.setAttribute('iZone', new InstancedBufferAttribute(Float32Array.from(city.zones.flatMap((z) => [z.x, z.y, z.z, z.radius])), 4));
  // 0 idle, 1 wanted, 2 delivered.
  g.setAttribute('iState', new InstancedBufferAttribute(new Float32Array(city.zones.length), 1));
  g.instanceCount = city.zones.length;
  return g;
};

const DISC_VERT = /* glsl */ `
attribute vec4 iZone; attribute float iState; varying vec2 vQ; varying vec3 vP; flat varying vec3 vZone;
void main() { vQ = position.xz * iZone.w; vP = vec3(iZone.x, iZone.y + 0.025, iZone.z) + vec3(vQ.x, 0.0, vQ.y); vZone = vec3(iZone.w, iState, float(gl_InstanceID)); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`;

const ZONE_COLOR = /* glsl */ `vec3 zoneColor(float s) { return s > 1.5 ? vec3(0.05, 0.75, 0.32) : s > 0.5 ? vec3(0.72, 0.9, 0.07) : vec3(0.08, 0.55, 0.85); }`;

const DISC = /* glsl */ `
varying vec2 vQ; varying vec3 vP; flat varying vec3 vZone;
${ZONE_COLOR}
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
void main() {
  float r = length(vQ), R = vZone.x; float w = fwidth(r) + 1e-4; if (r > R) discard;
  float ring = smoothstep(w, -w, abs(r - R + 0.32) - 0.2) + smoothstep(w, -w, abs(r - R * 0.58) - 0.09);
  float a = atan(vQ.y, vQ.x); float ticks = step(0.5, fract(a / 6.2832 * 24.0)) * smoothstep(w, -w, abs(r - R * 0.78) - 0.12);
  // Letter of the zone, drawn with strokes.
  vec2 p = vec2(vQ.x, -vQ.y) / (R * 0.3); float d = 9.0; float k = vZone.z;
  if (k < 0.5) d = min(min(seg(p, vec2(-0.6, -1), vec2(0, 1)), seg(p, vec2(0.6, -1), vec2(0, 1))), seg(p, vec2(-0.36, -0.2), vec2(0.36, -0.2)));
  else if (k < 1.5) d = min(min(seg(p, vec2(-0.5, -1), vec2(-0.5, 1)), min(seg(p, vec2(-0.5, 1), vec2(0.3, 0.9)), seg(p, vec2(0.3, 0.9), vec2(0.3, 0.1)))), min(min(seg(p, vec2(0.3, 0.1), vec2(-0.5, 0.0)), seg(p, vec2(0.3, 0.1), vec2(0.5, -0.4))), min(seg(p, vec2(0.5, -0.4), vec2(0.4, -1)), seg(p, vec2(0.4, -1), vec2(-0.5, -1)))));
  else if (k < 2.5) d = min(seg(p, vec2(-0.5, -0.7), vec2(-0.5, 0.7)), min(min(seg(p, vec2(-0.5, 0.7), vec2(-0.1, 1)), seg(p, vec2(-0.1, 1), vec2(0.5, 0.85))), min(seg(p, vec2(-0.5, -0.7), vec2(-0.1, -1)), seg(p, vec2(-0.1, -1), vec2(0.5, -0.85)))));
  else if (k < 3.5) d = min(seg(p, vec2(-0.5, -1), vec2(-0.5, 1)), min(min(seg(p, vec2(-0.5, 1), vec2(0.15, 0.85)), seg(p, vec2(0.15, 0.85), vec2(0.5, 0.35))), min(seg(p, vec2(0.5, 0.35), vec2(0.5, -0.35)), min(seg(p, vec2(0.5, -0.35), vec2(0.15, -0.85)), seg(p, vec2(0.15, -0.85), vec2(-0.5, -1))))));
  else d = min(seg(p, vec2(-0.5, -1), vec2(-0.5, 1)), min(seg(p, vec2(-0.5, 1), vec2(0.5, 1)), min(seg(p, vec2(-0.5, 0), vec2(0.3, 0)), seg(p, vec2(-0.5, -1), vec2(0.5, -1)))));
  float letter = smoothstep(w, -w, (d - 0.17) * R * 0.3);
  float sweep = vZone.y > 0.5 && vZone.y < 1.5 ? smoothstep(0.35, 0.0, abs(r / R - fract(-uTime * 0.6))) * 0.35 : 0.0;
  float mark = clamp(ring + ticks + letter, 0.0, 1.0);
  vec3 up = vec3(0.0, 1.0, 0.0); vec3 z = zoneColor(vZone.y);
  vec3 c = lit(mix(vec3(0.05, 0.055, 0.06), z * 0.55 + 0.08, mark), vP, up, 1.0, sunlit(vP, up));
  c += z * (mark + sweep) * mix(0.22, 0.75, uLamps);
  gl_FragColor = vec4(hazed(c, vP), 1.0);
}`;

const SHAFT_VERT = /* glsl */ `
attribute vec4 iZone; attribute float iState; varying float vH; varying vec3 vP; flat varying float vS; varying vec2 vR;
void main() { vH = position.y + 0.5; vS = iState; vR = position.xz; float tall = iState > 0.5 && iState < 1.5 ? 46.0 : 16.0;
  vP = vec3(iZone.x, iZone.y, iZone.z) + vec3(position.x * iZone.w, vH * tall, position.z * iZone.w); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`;

const SHAFT = /* glsl */ `
varying float vH; varying vec3 vP; flat varying float vS; varying vec2 vR;
${ZONE_COLOR}
void main() {
  // Fades towards the silhouette: a tube of light, not a wall.
  vec3 v = normalize(cameraPosition - vP); float face = abs(dot(normalize(vec3(vR.x, 0.0, vR.y)), normalize(vec3(v.x, 0.0, v.z))));
  float a = pow(max(1.0 - vH, 0.0), 2.2) * (0.35 + 0.65 * (1.0 - face)) * (0.8 + 0.2 * sin(vP.y * 1.6 - uTime * 3.0));
  gl_FragColor = vec4(zoneColor(vS) * a * mix(0.2, 0.2, uLamps) * smoothstep(1.5, 9.0, distance(cameraPosition, vP)), 1.0);
}`;

export const discMaterial = (u: CityUniforms): ShaderMaterial => cityMaterial(u, DISC_VERT, DISC, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
export const shaftMaterial = (u: CityUniforms): ShaderMaterial => cityMaterial(u, SHAFT_VERT, SHAFT, { transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, forceSinglePass: true });
