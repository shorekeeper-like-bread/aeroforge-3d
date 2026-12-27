import type { Texture } from 'three';
import { BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, LinearMipmapLinearFilter, ShaderMaterial } from 'three';
import { Rng } from '../../math/index.ts';
import type { CityUniforms } from './common.ts';
import { SOLID, cityMaterial } from './common.ts';

/** One crown: twigs with leaves, spread through a ball of radius one and lit as a ball. */
export const crownShape = (): BufferGeometry => {
  const rng = new Rng(77);
  const CARDS = 64;
  const position = new Float32Array(CARDS * 4 * 3);
  const normal = new Float32Array(CARDS * 4 * 3);
  const uv = new Float32Array(CARDS * 4 * 2);
  const index: number[] = [];
  for (let i = 0; i < CARDS; i++) {
    const y = 1 - (2 * (i + 0.5)) / CARDS;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.399963;
    const d = [r * Math.cos(a), y * 0.92, r * Math.sin(a)];
    const far = rng.range(0.38, 0.8);
    // Two directions of the card, turned at random but leaning along the surface.
    const t = [rng.gauss(), rng.gauss(), rng.gauss()];
    const k = t[0]! * d[0]! + t[1]! * d[1]! + t[2]! * d[2]!;
    const u = t.map((x, q) => x - k * d[q]! * 0.75);
    const lu = Math.hypot(...u);
    for (let q = 0; q < 3; q++) u[q]! /= lu;
    const w = [u[1]! * d[2]! - u[2]! * d[1]!, u[2]! * d[0]! - u[0]! * d[2]!, u[0]! * d[1]! - u[1]! * d[0]!];
    const lw = Math.hypot(...w);
    const size = rng.range(0.34, 0.5);
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([su, sw], c) => {
      const o = (i * 4 + c) * 3;
      let l = 0;
      for (let q = 0; q < 3; q++) {
        const x = d[q]! * far + (u[q]! * su! + (w[q]! / lw) * sw!) * size;
        position[o + q] = x;
        l += x * x;
      }
      for (let q = 0; q < 3; q++) normal[o + q] = position[o + q]! / Math.sqrt(l);
      uv[(i * 4 + c) * 2] = (su! + 1) / 2;
      uv[(i * 4 + c) * 2 + 1] = (sw! + 1) / 2;
    });
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
};

/** A spray of leaves; the grey value varies from leaf to leaf. */
export const leafTexture = (): Texture => {
  const N = 256;
  const canvas = document.createElement('canvas');
  canvas.width = N;
  canvas.height = N;
  const c = canvas.getContext('2d')!;
  const rng = new Rng(5);
  // The colour under the transparent parts matters for the smaller mip levels.
  c.fillStyle = 'rgba(120,120,120,0.004)';
  c.fillRect(0, 0, N, N);
  for (let i = 0; i < 150; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * N * 0.43;
    c.save();
    c.translate(N / 2 + Math.cos(a) * r, N / 2 + Math.sin(a) * r);
    c.rotate(a + rng.range(-0.9, 0.9));
    const l = rng.range(11, 19);
    const v = Math.round(rng.range(120, 235));
    c.fillStyle = `rgb(${v},${v},${v})`;
    c.beginPath();
    c.moveTo(-l, 0);
    c.quadraticCurveTo(0, -l * 0.62, l, 0);
    c.quadraticCurveTo(0, l * 0.62, -l, 0);
    c.fill();
    c.restore();
  }
  const t = new CanvasTexture(canvas);
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
};

const SWAY = /* glsl */ `
uniform float uTime; uniform vec4 uBreeze;
vec3 leaf(vec3 p, vec3 at, float h) {
  // Crowns lean with the wind and flutter.
  float s = length(uBreeze.xy); float a = uTime * (1.1 + 0.5 * h) + h * 40.0;
  vec3 o = vec3(uBreeze.x, 0.0, uBreeze.y) * (0.022 + 0.014 * sin(a));
  o += vec3(sin(a * 3.1 + p.y * 5.0), cos(a * 2.7 + p.x * 5.0), sin(a * 3.7 + p.z * 4.0)) * (0.006 + 0.004 * s);
  return o * max(at.y * 0.12, 0.4);
}`;

const CROWN_VERT = /* glsl */ `
${SOLID}
${SWAY}
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying float vDeep; flat varying vec3 vTint;
void main() {
  float h = iLook.y; float a = h * 6.2832; mat2 r = mat2(cos(a), -sin(a), sin(a), cos(a));
  vec3 p = position; p.xz = r * p.xz; vec3 n = normal; n.xz = r * n.xz;
  vUv = uv; vTint = tint(iLook.w) * (0.82 + 0.4 * h); vN = n; vDeep = length(position);
  vP = iAt + p * iHalf.x + leaf(p, iAt, h);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;

const CROWN = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying float vDeep; flat varying vec3 vTint; uniform sampler2D uLeaf;
void main() {
  if (vP.y < uCut) discard;
  vec4 t = texture2D(uLeaf, vUv);
  // Mip levels thin the leaves out; this keeps the crown as dense as it is from near.
  vec2 d = fwidth(vUv) * 256.0; float lod = max(0.0, 0.5 * log2(max(dot(d, d) * 0.5, 1.0)));
  float a = clamp((t.a * (1.0 + lod * 0.28) - 0.5) / max(fwidth(t.a), 0.06) + 0.5, 0.0, 1.0);
  if (a < 0.05) discard;
  vec3 v = normalize(cameraPosition - vP); vec3 n = normalize(vN);
  float deep = smoothstep(0.35, 1.15, vDeep);
  float sun = sunlit(vP + n * 0.4, dot(n, uLight) > 0.05 ? n : uLight);
  vec3 c = mix(vec3(dot(vTint, vec3(0.3, 0.6, 0.1))), vTint, 0.72) * 0.78 * (0.35 + 0.95 * t.r) * mix(0.5, 1.05, deep);
  float wrap = clamp(dot(n, uLight) * 0.6 + 0.4, 0.0, 1.0);
  // Light through the leaves when the sun is behind the tree.
  float through = pow(max(dot(-v, uLight), 0.0), 3.0) * 0.7;
  vec3 o = c * (uLightColor * sun * (wrap + through * vec3(1.1, 1.25, 0.35)) + ambientAt(n) * openAt(vP, n) * mix(0.5, 1.0, deep) + lampLight(vP, -n) * 1.2);
  gl_FragColor = vec4(hazed(o, vP), a);
}`;

const CROWN_DEPTH_VERT = /* glsl */ `
${SOLID}
varying vec2 vUv;
void main() {
  float a = iLook.y * 6.2832; vec3 p = position; p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz; vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(iAt + p * iHalf.x, 1.0);
}`;

export const crownMaterial = (u: CityUniforms, leaf: Texture, breeze: { value: unknown }): ShaderMaterial => {
  const m = cityMaterial(u, CROWN_VERT, CROWN, { side: DoubleSide, uniforms: { uLeaf: { value: leaf }, uBreeze: breeze } });
  m.alphaToCoverage = true;
  m.forceSinglePass = true;
  return m;
};

export const crownDepth = (leaf: Texture): ShaderMaterial => new ShaderMaterial({
  vertexShader: CROWN_DEPTH_VERT, side: DoubleSide, colorWrite: false,
  fragmentShader: 'uniform sampler2D uLeaf; varying vec2 vUv; void main() { if (texture2D(uLeaf, vUv).a < 0.45) discard; gl_FragColor = vec4(0.0); }',
  uniforms: { uLeaf: { value: leaf } },
});

/** Trunks, lamp posts and water tanks. Local x and z run from −1 to 1. */
export const roundShape = (): BufferGeometry => {
  const g = new CylinderGeometry(1, 1, 2, 12, 1);
  g.deleteAttribute('uv');
  return g;
};

const ROUND_VERT = /* glsl */ `
${SOLID}
varying vec3 vP; varying vec3 vN; varying vec3 vL; flat varying vec3 vTint; flat varying vec3 vKind;
void main() {
  bool tank = iHalf.x > 0.8; bool post = iLook.x > 8.5;
  vec3 p = position;
  // Trunks get thinner, tanks have a pointed lid.
  if (!tank && !post) p.xz *= p.y > 0.0 ? 0.55 : 1.35;
  if (post) p.xz *= p.y > 0.0 ? 0.7 : 1.25;
  vec3 l = p * iHalf; vec3 n = normal;
  if (tank && n.y > 0.5) { float r = length(p.xz); if (r < 0.5) l.y += 0.75; n = normalize(vec3(p.x, 1.4, p.z)); }
  vL = l; vP = iAt + turned(l); vN = turned(n); vTint = tint(iLook.w); vKind = vec3(tank ? 1.0 : 0.0, post ? 1.0 : 0.0, iLook.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;

const ROUND = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec3 vL; flat varying vec3 vTint; flat varying vec3 vKind;
void main() {
  if (vP.y < uCut) discard;
  vec3 n = normalize(vN); vec3 c = vTint; float sun = sunlit(vP, n);
  if (vKind.x > 0.5) {
    float a = atan(vL.z, vL.x) * 9.0; c *= 0.75 + 0.35 * hash1(floor(a) + vKind.z * 50.0);
    float hoop = abs(fract(vL.y / 0.62) - 0.5); if (n.y < 0.4 && hoop < 0.045) c = vec3(0.06);
  } else if (vKind.y < 0.5) c *= 0.7 + 0.6 * noise2(vec2(atan(vL.z, vL.x) * 5.0, vP.y * 2.2));
  vec3 v = normalize(cameraPosition - vP);
  vec3 o = lit(c, vP, n, 1.0, sun);
  if (vKind.y > 0.5) o += uLightColor * sun * min(ggx(n, v, uLight, 0.4), 10.0) * 0.12 * max(dot(n, uLight), 0.0);
  gl_FragColor = vec4(hazed(o, vP), 1.0);
}`;

export const roundMaterial = (u: CityUniforms): ShaderMaterial => cityMaterial(u, ROUND_VERT, ROUND);

/** Depth of boxes and round solids for the shadow maps. */
export const solidDepth = (): ShaderMaterial => new ShaderMaterial({
  vertexShader: `${SOLID}\nvoid main() { gl_Position = projectionMatrix * viewMatrix * vec4(iAt + turned(position * iHalf), 1.0); }`,
  fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }', colorWrite: false,
});
