import type { ShaderMaterial } from 'three';
import { AdditiveBlending, BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry } from 'three';
import type { City } from '../../city/cityGenerator.ts';
import { LOOK_STRIDE, TAG } from '../../city/cityGenerator.ts';
import { PORTAL } from '../../city/layout.ts';
import { BUS, CAR, CAR_SPEED, LOOP, VAN } from '../../city/traffic.ts';
import type { VehicleKind } from '../../city/traffic.ts';
import type { CityUniforms } from './common.ts';
import { cityMaterial } from './common.ts';

const PAINT = 0;
const GLASS = 1;
const DARK = 2;
const FRONT = 3;
const REAR = 4;
const RIM = 5;
const SHADE = 6;

/** Front is −z. Collects flat faces with the number of a surface on each. */
class Shape {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly part: number[] = [];

  face(points: readonly (readonly [number, number, number])[], part: number): void {
    const [a, b, c] = [points[0]!, points[1]!, points[2]!];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...m) || 1;
    for (let i = 1; i < points.length - 1; i++) {
      for (const q of [points[0]!, points[i]!, points[i + 1]!]) {
        this.p.push(...q);
        this.n.push(m[0]! / l, m[1]! / l, m[2]! / l);
        this.part.push(part);
      }
    }
  }

  /** Convex side view, listed from the front bottom over the top to the rear: z, y and half width at every corner. */
  hull(line: readonly (readonly [number, number, number])[], side: number, top: (i: number) => number): void {
    const L = line.map(([z, y, w]) => [-w, y, z] as const);
    const R = line.map(([z, y, w]) => [w, y, z] as const);
    this.face(R, side);
    this.face([...L].reverse(), side);
    for (let i = 0; i < line.length - 1; i++) this.face([L[i]!, L[i + 1]!, R[i + 1]!, R[i]!], top(i));
  }

  box(x: number, y: number, z: number, hx: number, hy: number, hz: number, part: number): void {
    const v = (a: number, b: number, c: number): [number, number, number] => [x + a * hx, y + b * hy, z + c * hz];
    this.face([v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1)], part);
    this.face([v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1)], part);
    this.face([v(1, -1, 1), v(1, -1, -1), v(1, 1, -1), v(1, 1, 1)], part);
    this.face([v(-1, -1, -1), v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1)], part);
    this.face([v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1), v(-1, 1, -1)], part);
  }

  wheel(x: number, z: number, r: number, half: number): void {
    const N = 12;
    const s = Math.sign(x);
    const at = (i: number, k: number, d: number): [number, number, number] => [x + d, r + Math.sin((i / N) * Math.PI * 2) * r * k, z + Math.cos((i / N) * Math.PI * 2) * r * k];
    for (let i = 0; i < N; i++) {
      const [a, b] = s > 0 ? [i + 1, i] : [i, i + 1];
      this.face([at(a, 1, s * half), at(b, 1, s * half), at(b, 0.6, s * half), at(a, 0.6, s * half)], DARK);
      this.face([at(a, 0.6, s * half * 0.8), at(b, 0.6, s * half * 0.8), [x + s * half * 0.8, r, z]], RIM);
      this.face([at(b, 1, s * half), at(a, 1, s * half), at(a, 1, -s * half), at(b, 1, -s * half)], DARK);
    }
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(this.p), 3));
    g.setAttribute('normal', new BufferAttribute(Float32Array.from(this.n), 3));
    g.setAttribute('aPart', new BufferAttribute(Float32Array.from(this.part), 1));
    return g;
  }
}

const shade = (s: Shape, hx: number, hz: number): void => {
  // Soft contact shadow, painted on the road.
  const y = 0.02;
  s.face([[-hx - 0.35, y, hz + 0.35], [hx + 0.35, y, hz + 0.35], [hx + 0.35, y, -hz - 0.35], [-hx - 0.35, y, -hz - 0.35]], SHADE);
};

const carShape = (): BufferGeometry => {
  const s = new Shape();
  shade(s, 0.9, 2.2);
  s.hull([[-2.2, 0.24, 0.8], [-2.25, 0.5, 0.86], [-2.12, 0.72, 0.88], [-1.0, 0.92, 0.9], [1.55, 0.98, 0.9], [2.15, 0.94, 0.88], [2.25, 0.55, 0.86], [2.18, 0.26, 0.82]], PAINT, () => PAINT);
  s.hull([[-1.05, 0.9, 0.83], [-0.2, 1.42, 0.64], [0.95, 1.46, 0.64], [1.85, 0.95, 0.8]], GLASS, (i) => (i === 1 ? PAINT : GLASS));
  for (const x of [-1, 1]) {
    s.box(x * 0.62, 0.62, -2.14, 0.2, 0.07, 0.1, FRONT);
    s.box(x * 0.64, 0.76, 2.13, 0.2, 0.07, 0.1, REAR);
    // Door pillars.
    s.box(x * 0.735, 1.18, 0.38, 0.05, 0.27, 0.045, PAINT);
    s.box(x * 0.98, 0.98, -0.72, 0.09, 0.07, 0.06, PAINT);
    for (const z of [-1.38, 1.38]) s.wheel(x * 0.8, z, 0.33, 0.12);
  }
  s.box(0, 0.4, -2.23, 0.5, 0.09, 0.04, DARK);
  return s.geometry();
};

const vanShape = (): BufferGeometry => {
  const s = new Shape();
  shade(s, 1, 2.8);
  s.hull([[-2.8, 0.3, 0.92], [-2.85, 0.75, 0.98], [-2.65, 1.1, 1], [-1.95, 1.3, 1], [-1.35, 2.25, 0.94], [-1.1, 2.4, 0.92], [2.75, 2.4, 0.94], [2.85, 1.2, 1], [2.82, 0.3, 0.98]], PAINT, (i) => (i === 3 ? GLASS : PAINT));
  for (const x of [-1, 1]) {
    s.box(x * 0.975, 1.62, -1.15, 0.03, 0.3, 0.42, GLASS);
    s.box(x * 0.72, 0.86, -2.76, 0.18, 0.11, 0.1, FRONT);
    s.box(x * 0.88, 1.2, 2.82, 0.08, 0.26, 0.06, REAR);
    for (const z of [-1.8, 1.75]) s.wheel(x * 0.9, z, 0.36, 0.13);
  }
  s.box(0, 1.75, 2.83, 0.62, 0.32, 0.03, GLASS);
  return s.geometry();
};

const busShape = (): BufferGeometry => {
  const s = new Shape();
  shade(s, 1.22, 5.7);
  s.hull([[-5.75, 0.32, 1.2], [-5.8, 1, 1.24], [-5.7, 3, 1.22], [-5.5, 3.1, 1.18], [5.6, 3.1, 1.18], [5.8, 2.9, 1.22], [5.8, 0.32, 1.22]], PAINT, () => PAINT);
  s.box(0, 1.95, -5.76, 1.08, 0.8, 0.06, GLASS);
  s.box(0, 2.88, -5.74, 0.8, 0.1, 0.09, FRONT);
  s.box(0, 2.2, 5.78, 0.95, 0.5, 0.05, GLASS);
  for (const x of [-1, 1]) {
    for (let i = 0; i < 6; i++) s.box(x * 1.215, 2.1, -4.6 + i * 1.82, 0.03, 0.52, 0.84, GLASS);
    s.box(x * 0.92, 0.72, -5.76, 0.2, 0.11, 0.07, FRONT);
    s.box(x * 0.98, 0.95, 5.77, 0.12, 0.26, 0.07, REAR);
    for (const z of [-3.6, 3.1]) s.wheel(x * 1.12, z, 0.48, 0.16);
  }
  return s.geometry();
};

/** Place of a vehicle at a time: the same formula as `along` and `vehicleAt` in city/traffic.ts. */
const DRIVE = /* glsl */ `
attribute vec4 iCar; attribute float iPaint;
bool drive(out vec2 at, out mat2 turn) {
  float h = iCar.z; bool ew = mod(h, 2.0) > 0.5; float dir = (h > 0.5 && h < 2.5) ? 1.0 : -1.0;
  float s = iCar.x;
  if (iCar.w > 0.5) { s += dir * ${CAR_SPEED.toFixed(8)} * uTime + ${(LOOP / 2).toFixed(1)}; s = s - floor(s / ${LOOP.toFixed(1)}) * ${LOOP.toFixed(1)} - ${(LOOP / 2).toFixed(1)}; }
  at = ew ? vec2(s, iCar.y) : vec2(iCar.y, s);
  // Front of the model is −z.
  vec2 f = ew ? vec2(dir, 0.0) : vec2(0.0, dir);
  turn = mat2(-f.y, f.x, -f.x, -f.y);
  return iCar.w < 0.5 || abs(s) < ${(PORTAL + 6).toFixed(1)};
}
vec3 paintOf(float c) { vec3 s = vec3(floor(c / 65536.0), floor(mod(c, 65536.0) / 256.0), mod(c, 256.0)) / 255.0; return s * s; }`;

const VERT = /* glsl */ `
uniform float uTime;
${DRIVE}
attribute float aPart;
varying vec3 vP; varying vec3 vN; flat varying float vPart; flat varying vec3 vTint; varying vec3 vL; flat varying float vMoves;
void main() {
  vec2 at; mat2 turn; bool here = drive(at, turn);
  vec3 p = position; p.xz = turn * p.xz; vN = normal; vN.xz = turn * vN.xz;
  vL = position; vPart = aPart; vTint = paintOf(iPaint); vMoves = iCar.w;
  vP = vec3(at.x, 0.0, at.y) + p;
  gl_Position = here ? projectionMatrix * viewMatrix * vec4(vP, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FRAG = /* glsl */ `
varying vec3 vP; varying vec3 vN; flat varying float vPart; flat varying vec3 vTint; varying vec3 vL; flat varying float vMoves; uniform vec3 uSize;
void main() {
  if (vP.y < uCut) discard;
  if (vPart > 5.5) {
    vec2 d = max(abs(vL.xz) - uSize.xz * 0.5 + 0.5, 0.0) / 0.85;
    gl_FragColor = vec4(vec3(0.0), 0.72 * smoothstep(1.0, 0.0, length(d)));
    return;
  }
  vec3 n = normalize(vN); vec3 v = normalize(cameraPosition - vP); float sun = sunlit(vP, n);
  float lamps = uLamps * vMoves;
  vec3 a = vTint; float f0 = 0.05, rough = 0.22;
  if (vPart > 4.5) { a = vec3(0.4); f0 = 0.4; rough = 0.35; }
  else if (vPart > 1.5) { a = vec3(0.02); f0 = 0.03; rough = 0.7; }
  else if (vPart > 0.5) { a = vec3(0.012, 0.016, 0.018); f0 = 0.09; rough = 0.06; }
  // Dirt from the road.
  a = mix(a, vec3(0.12, 0.11, 0.1), 0.35 * smoothstep(0.7, 0.2, vP.y));
  vec3 c = lit(a, vP, n, mix(0.55, 1.0, smoothstep(0.0, 0.8, vP.y)), sun);
  vec3 r = reflect(-v, n); float open = openAt(vP, n);
  // The lower half mirrors the street and the houses.
  vec3 env = mix(ambientAt(vec3(r.x, 0.0, r.z)) * 0.32, skyAt(normalize(vec3(r.x, abs(r.y), r.z))) * open, smoothstep(-0.04, 0.4 - 0.3 * open, r.y));
  c += env * fresnel(dot(n, v), f0) * (1.0 - rough);
  c += uLightColor * sun * min(ggx(n, v, uLight, rough), 60.0) * f0 * max(dot(n, uLight), 0.0);
  if (vPart > 2.5 && vPart < 3.5) c += vec3(1.0, 0.93, 0.8) * mix(0.02, 3.2, lamps) * max(-0.2 - n.y + 0.9, 0.1);
  if (vPart > 3.5 && vPart < 4.5) c += vec3(1.0, 0.03, 0.02) * mix(0.03, 0.75, lamps);
  // Passengers want to read.
  if (vPart > 0.5 && vPart < 1.5 && uSize.y > 3.0) c += vec3(0.95, 0.86, 0.66) * 0.3 * lamps * (0.7 + 0.3 * step(0.4, fract(vL.z * 0.9)));
  gl_FragColor = vec4(hazed(c, vP), 1.0);
}`;

const BEAM_VERT = /* glsl */ `
uniform float uTime; uniform float uLamps;
${DRIVE}
varying vec2 vUv; varying vec3 vP;
void main() {
  vec2 at; mat2 turn; bool here = drive(at, turn) && iCar.w > 0.5 && uLamps > 0.01;
  vUv = position.xz;
  vec3 p = vec3(position.x * 3.2, 0.03, -2.2 - (position.z * 0.5 + 0.5) * 17.0); p.xz = turn * p.xz;
  vP = vec3(at.x, 0.0, at.y) + p;
  gl_Position = here ? projectionMatrix * viewMatrix * vec4(vP, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const BEAM = /* glsl */ `
varying vec2 vUv; varying vec3 vP;
void main() {
  float z = vUv.y * 0.5 + 0.5; float w = mix(0.38, 1.0, z);
  float a = smoothstep(0.0, 0.14, z) * pow(max(1.0 - z, 0.0), 1.6) * smoothstep(w, w * 0.25, abs(vUv.x));
  gl_FragColor = vec4(vec3(1.0, 0.86, 0.64) * a * 0.085 * uLamps * (1.0 - 0.5 * uWeather.z), 1.0);
}`;

const SHAPES: Readonly<Record<VehicleKind, () => BufferGeometry>> = { [CAR]: carShape, [VAN]: vanShape, [BUS]: busShape };
const BUS_PAINT = [0xc9302c, 0xe0a526, 0x2f6fa8];

const instanced = (shape: BufferGeometry, cars: readonly number[], paint: readonly number[]): InstancedBufferGeometry => {
  const g = new InstancedBufferGeometry();
  for (const [name, a] of Object.entries(shape.attributes)) g.setAttribute(name, a);
  g.index = shape.index;
  g.setAttribute('iCar', new InstancedBufferAttribute(Float32Array.from(cars), 4));
  g.setAttribute('iPaint', new InstancedBufferAttribute(Float32Array.from(paint), 1));
  g.instanceCount = paint.length;
  return g;
};

/** Every vehicle of one kind, parked ones included. */
export const vehicles = (city: City, kind: VehicleKind): InstancedBufferGeometry => {
  const { traffic, prims, look } = city;
  const cars: number[] = [];
  const paint: number[] = [];
  for (let i = 0; i < traffic.count; i++) {
    if (traffic.data[i * 4 + 3] !== kind) continue;
    cars.push(traffic.data[i * 4]!, traffic.data[i * 4 + 1]!, traffic.data[i * 4 + 2]!, 1);
    paint.push(kind === BUS ? BUS_PAINT[i % 3]! : traffic.color[i]!);
  }
  if (kind === CAR) {
    for (let i = 0; i < prims.count; i++) {
      if (prims.tag[i] !== TAG.car) continue;
      const o = i * 8;
      const c = Math.round(prims.data[o + 6]!);
      const s = Math.round(prims.data[o + 7]!);
      const heading = c === 1 ? 0 : c === -1 ? 2 : s === -1 ? 1 : 3;
      const alongX = heading % 2 === 1;
      cars.push(prims.data[alongX ? o : o + 2]!, prims.data[alongX ? o + 2 : o]!, heading, 0);
      paint.push(look[i * LOOK_STRIDE + 3]!);
    }
  }
  return instanced(SHAPES[kind](), cars, paint);
};

export const beams = (city: City): InstancedBufferGeometry => {
  const quad = new BufferGeometry();
  quad.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, -1, 1, 0, 1, -1, 0, 1]), 3));
  const { traffic } = city;
  const cars: number[] = [];
  for (let i = 0; i < traffic.count; i++) cars.push(traffic.data[i * 4]!, traffic.data[i * 4 + 1]!, traffic.data[i * 4 + 2]!, 1);
  return instanced(quad, cars, Array.from({ length: traffic.count }, () => 0));
};

export const vehicleMaterial = (u: CityUniforms, size: readonly [number, number, number]): ShaderMaterial => {
  const m = cityMaterial(u, VERT, FRAG, { uniforms: { uSize: { value: [...size] } } });
  // Only the painted shadow is see-through.
  m.transparent = true;
  m.depthWrite = true;
  m.polygonOffset = false;
  return m;
};

export const beamMaterial = (u: CityUniforms): ShaderMaterial => cityMaterial(u, BEAM_VERT, BEAM, { transparent: true, blending: AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
