import type { ShaderMaterial } from 'three';
import { BoxGeometry } from 'three';
import type { CityUniforms } from './common.ts';
import { SOLID, cityMaterial } from './common.ts';

/** Box of the collision world, −1 to 1. */
export const unitBox = (): BoxGeometry => new BoxGeometry(2, 2, 2);

const VERT = /* glsl */ `
${SOLID}
varying vec3 vP; varying vec3 vN; varying vec3 vL; flat varying vec3 vHalf; flat varying vec4 vLook; flat varying vec3 vTint; flat varying vec3 vNl;
void main() {
  vL = position * iHalf; vNl = normal; vHalf = iHalf; vLook = iLook; vTint = tint(iLook.w);
  vP = iAt + turned(vL); vN = turned(normal);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;

const FRAG = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec3 vL; flat varying vec3 vHalf; flat varying vec4 vLook; flat varying vec3 vTint; flat varying vec3 vNl;

vec3 skin(vec3 albedo, float rough, float f0, vec3 n, vec3 v, float sun, float ao) {
  vec3 c = lit(albedo, vP, n, ao, sun);
  vec3 r = reflect(-v, n); r.y = abs(r.y);
  float open = openAt(vP, n) * ao;
  c += skyAt(r) * fresnel(dot(n, v), f0) * (1.0 - rough) * open;
  if (sun > 0.0) c += uLightColor * sun * dot(n, uLight) * min(ggx(n, v, uLight, rough), 40.0) * (f0 + 0.02);
  return c;
}

// What stands behind a pane: a room with back wall, floor, ceiling, furniture and maybe a blind.
vec3 room(vec2 at, vec2 size, vec2 id, vec3 ray, float seed, float kind, out float lit_) {
  float h = hash2(id + seed * 91.7);
  float share = kind < 1.5 ? uRooms.x : kind < 3.5 ? uRooms.y : uRooms.z;
  // Offices switch whole floors, homes room by room.
  float who = kind < 1.5 ? mix(h, hash2(vec2(id.y, seed * 57.0)), 0.45) : h;
  lit_ = smoothstep(share + 0.015, share - 0.015, who);
  float depth = kind < 1.5 ? 7.0 : kind > 3.5 ? 6.0 : 4.2;
  vec3 pos = vec3(at, 0.0);
  vec3 inv = 1.0 / max(abs(ray), vec3(1e-4));
  float tx = (ray.x > 0.0 ? size.x - at.x : at.x) * inv.x;
  float ty = (ray.y > 0.0 ? size.y - at.y : at.y) * inv.y;
  float tz = depth * inv.z;
  float t = min(tx, min(ty, tz));
  vec3 q = pos + ray * t;
  float h2 = hash1(h * 71.3 + 0.17);
  vec3 paint = mix(vec3(0.62, 0.58, 0.52), mix(vec3(0.5, 0.56, 0.6), vec3(0.66, 0.5, 0.4), h2), 0.5);
  if (kind > 3.5) paint = mix(paint, vec3(hash1(h * 9.0), hash1(h * 19.0), hash1(h * 29.0)), 0.35);
  vec3 c;
  float lampy = 0.0;
  if (t == ty) {
    if (ray.y > 0.0) {
      c = vec3(0.7);
      // Ceiling lights.
      vec2 g = abs(fract(q.xz / vec2(1.6, 2.0)) - 0.5);
      if (kind < 1.5 || kind > 3.5) lampy = step(g.x, 0.32) * step(g.y, 0.09) * 5.0;
      else lampy = smoothstep(0.35, 0.2, length(q.xz - vec2(size.x * 0.5, depth * 0.5))) * 5.0;
    } else c = kind < 1.5 ? vec3(0.2, 0.22, 0.25) : vec3(0.34, 0.24, 0.16);
  } else if (t == tz) {
    c = paint;
    // Shelves, pictures, people-sized dark shapes against the back wall.
    vec2 f = q.xy / vec2(0.9, size.y); float k = hash2(vec2(floor(f.x), id.y) + h * 7.0);
    if (f.y < 0.15 + 0.6 * k * step(0.4, k)) c *= 0.35 + 0.4 * hash1(k * 13.0);
  } else c = paint * 0.8;
  float glow = 0.35 + 0.65 * exp(-q.z * 0.12);
  vec3 lamp = mix(vec3(1.0, 0.72, 0.42), vec3(0.86, 0.94, 1.0), kind < 1.5 ? 0.35 + 0.6 * h2 : kind > 3.5 ? 0.5 : 0.15 * h2);
  // A few living rooms have the television on.
  if (kind > 1.5 && kind < 3.5 && h2 > 0.86) lamp = vec3(0.35, 0.5, 1.0) * (0.55 + 0.3 * noise2(vec2(uTime * 3.0, h * 50.0)));
  vec3 day = ambientAt(vec3(0.0, 0.3, 0.0)) * 0.55 * exp(-q.z * 0.45);
  vec3 out_ = c * (day + lamp * lit_ * glow * (0.34 + 0.2 * h2)) + lamp * lampy * lit_ * 0.3;
  // Blinds and curtains, lit from behind.
  float drawn = kind > 3.5 ? 0.0 : step(0.45, fract(h * 17.0)) * fract(h * 37.0);
  if (at.y > size.y * (1.0 - drawn)) {
    vec3 cloth = kind < 1.5 ? vec3(0.62, 0.62, 0.6) * (0.85 + 0.15 * step(0.5, fract(at.y * 9.0))) : mix(vec3(0.75, 0.7, 0.62), vec3(0.45, 0.3, 0.28), step(0.7, h2));
    out_ = cloth * (day * 1.3 + lamp * lit_ * 0.13);
  }
  return out_;
}

void main() {
  if (vP.y < uCut) discard;
  vec3 n = normalize(vN); vec3 eye = cameraPosition - vP; float far = length(eye); vec3 v = eye / far;
  float look = vLook.x; float seed = vLook.y;
  float sun = sunlit(vP, n);
  float grime = 0.9 + 0.16 * (noise2(vP.xz * 0.21 + vP.y * 0.13) - 0.5) * 2.0;
  vec3 c;
  if (n.y > 0.5) {
    if (max(abs(vP.x), abs(vP.z)) < 11.01 && vP.y < 0.6) {
      // Helipad.
      vec2 p = vP.xz; float r = length(p); float w = fwidth(r) + 1e-4;
      vec3 deck = mix(vec3(0.115, 0.125, 0.13), vec3(0.15, 0.155, 0.16), fbm2(p * 1.7)) * (0.94 + 0.06 * step(0.02, abs(fract(p.x / 3.66 + 0.5) - 0.5)) * step(0.02, abs(fract(p.y / 3.66 + 0.5) - 0.5)));
      vec2 a = abs(p);
      float bar = max(smoothstep(w, -w, abs(a.x - 2.25) - 0.45) * smoothstep(w, -w, a.y - 3.1), smoothstep(w, -w, a.y - 0.45) * smoothstep(w, -w, a.x - 2.25));
      float ring = smoothstep(w, -w, abs(r - 6.4) - 0.28);
      float edge = max(a.x, a.y); float border = smoothstep(w, -w, abs(edge - 10.2) - 0.18);
      float arrow = p.y < -7.0 ? smoothstep(w, -w, a.x - (p.y + 9.4) * 0.55) * step(-9.4, p.y) : 0.0;
      float worn = 0.72 + 0.28 * smoothstep(0.3, 0.55, fbm2(p * 3.1 + 5.0));
      deck = mix(deck, vec3(0.78, 0.79, 0.76), max(bar, border) * worn);
      deck = mix(deck, vec3(0.78, 0.5, 0.05), max(ring, arrow) * worn);
      float wet = uWeather.z; deck *= 1.0 - 0.45 * wet;
      c = skin(deck, mix(0.8, 0.25, wet), 0.03, n, v, sun, 1.0);
      // Lights in the border.
      vec2 l = vec2(a.x > a.y ? p.y : p.x, edge - 10.2); l.x = l.x - 3.4 * floor(l.x / 3.4 + 0.5);
      float spot = exp(-dot(l, l) * 16.0);
      c += vec3(0.3, 1.0, 0.42) * spot * mix(0.25, 0.9, uLamps);
    } else if (look == 10.0) c = vTint * vLook.z * 0.4;
    else if (look == 11.0) {
      vec2 g = abs(fract(vL.xz / vec2(0.87, 0.85) + 0.5) - 0.5);
      vec3 cell = mix(vec3(0.012, 0.022, 0.06), vec3(0.3), step(0.485, max(g.x, g.y)));
      c = skin(cell, 0.08, 0.05, n, v, sun, 1.0);
    } else if (look == 12.0) c = lit(vTint * (0.5 + 0.9 * fbm2(vP.xz * 4.0)), vP, n, 1.0, sun);
    else {
      vec3 roof = look > 7.5 ? vTint : mix(vec3(0.2, 0.2, 0.195), vec3(0.34, 0.33, 0.31), hash1(seed * 13.0));
      roof *= 0.8 + 0.4 * noise2(vP.xz * 0.7) * grime;
      if (far < 60.0) roof *= 0.9 + 0.2 * hash2(floor(vP.xz * 22.0));
      roof *= 1.0 - 0.35 * uWeather.z;
      // Puddles.
      float pool = uWeather.z * smoothstep(0.52, 0.62, fbm2(vP.xz * 0.35 + seed * 9.0));
      c = skin(roof, mix(look == 9.0 ? 0.45 : 0.95, 0.08, pool), look == 9.0 ? 0.25 : 0.03, n, v, sun, 1.0);
    }
  } else if (n.y < -0.5) c = lit(vTint * 0.6, vP, n, 0.6, 0.0) + (look == 10.0 ? vTint * vLook.z * 2.2 * uLamps : vec3(0.0));
  else if (look > 7.5) {
    if (look == 10.0) {
      // Signs: bars of letters. Lanterns: plain light.
      float on = mix(0.18, 1.0, uLamps);
      vec2 q = vec2(dot(vL, vec3(vNl.z, 0.0, -vNl.x)), vL.y);
      float wide = max(vHalf.x, vHalf.z);
      if (wide > 0.45) {
        bool up = vHalf.y > wide; vec2 s = up ? q.yx : q; float len = up ? vHalf.y : wide; float high = up ? min(wide, 0.7) : vHalf.y;
        vec2 cell = vec2(s.x / (high * 1.1) + 40.0, s.y / high * 0.72);
        float id = hash2(vec2(floor(cell.x), seed * 40.0)); vec2 f = vec2(fract(cell.x), cell.y * 0.5 + 0.5);
        float mask = step(abs(s.x), len - high * 0.5) * step(0.12, f.y) * step(f.y, 0.88) * step(0.12, f.x) * step(f.x, 0.88);
        float stroke = max(max(step(f.x, 0.3), step(0.35 + id * 0.5, f.y) * step(f.y, 0.5 + id * 0.5)), step(0.7, f.x) * step(0.4, id));
        float t = mask * stroke;
        float flick = seed > 0.93 ? 0.5 + 0.5 * step(0.35, noise2(vec2(uTime * 9.0, seed * 99.0))) : 1.0;
        c = mix(vTint * 0.06, mix(vTint, vec3(1.0), 0.25), t) * vLook.z * on * 1.5 * flick + lit(vec3(0.03), vP, n, 1.0, sun);
      } else c = vTint * vLook.z * mix(0.12, 2.4, uLamps);
    } else {
      vec3 a = vTint * grime * (0.88 + 0.12 * noise2(vec2(dot(vP.xz, vec2(1.0)) * 2.5, vP.y * 0.4)));
      a *= mix(0.72, 1.0, smoothstep(-vHalf.y, -vHalf.y + 0.5, vL.y));
      c = skin(a, look == 9.0 ? 0.42 : 0.9, look == 9.0 ? 0.22 : 0.03, n, v, sun, 1.0);
    }
  } else {
    // Wall with windows.
    vec3 tl = vec3(vNl.z, 0.0, -vNl.x); vec3 tw = vec3(n.z, 0.0, -n.x);
    float W = 2.0 * dot(abs(tl), vHalf), H = 2.0 * vHalf.y;
    vec2 q = vec2(dot(vL, tl) + W * 0.5, vL.y + vHalf.y);
    float want = look < 0.5 ? 1.55 : look < 1.5 ? 3.0 : look < 2.5 ? 2.7 : look < 3.5 ? 3.1 : 4.6;
    vec2 cell = vec2(W / max(1.0, floor(W / want + 0.5)), H / max(1.0, floor(H / max(vLook.z, 2.5) + 0.5)));
    vec2 g = q / cell; vec2 id = floor(g); vec2 f = g - id;
    vec2 fw = fwidth(g) + 1e-5;
    // Frame of the opening within the cell: left, bottom, right, top.
    vec4 o = look < 0.5 ? vec4(0.035, seed > 0.5 ? 0.22 : 0.03, 0.965, 0.985)
      : look < 1.5 ? (seed > 0.5 ? vec4(0.0, 0.3, 1.0, 0.86) : vec4(0.12, 0.2, 0.88, 0.88))
      : look < 2.5 ? vec4(0.27, 0.27, 0.73, 0.83) : look < 3.5 ? vec4(0.24, 0.24, 0.76, 0.82) : vec4(0.05, 0.1, 0.95, 0.74);
    vec2 lo = smoothstep(o.xy - fw * 0.5, o.xy + fw * 0.5, f), hi = smoothstep(o.zw + fw * 0.5, o.zw - fw * 0.5, f);
    float pane = lo.x * lo.y * hi.x * hi.y;
    float share = (o.z - o.x) * (o.w - o.y);
    float blur = smoothstep(0.45, 1.1, max(fw.x, fw.y));
    pane = mix(pane, share, blur);

    vec3 wall = mix(vec3(dot(vTint, vec3(0.3, 0.6, 0.1))), vTint, 0.74) * grime;
    float near = smoothstep(34.0, 9.0, far);
    if (look == 2.0 && near > 0.0) {
      vec2 b = q / vec2(0.225, 0.075); b.x += 0.5 * mod(floor(b.y), 2.0); vec2 bf = fract(b);
      float joint = max(step(bf.x, 0.05), step(bf.y, 0.14));
      wall = mix(wall, mix(wall * (0.8 + 0.4 * hash2(floor(b))), vec3(0.42, 0.4, 0.37), joint), near);
    } else if (look == 1.0 || look == 4.0) {
      // Precast panels.
      vec2 j = min(f, 1.0 - f) * cell;
      wall *= 1.0 - 0.35 * (1.0 - blur) * smoothstep(0.03, 0.012, min(j.x, j.y));
    } else if (look == 3.0) wall *= 0.93 + 0.1 * noise2(q * 6.0) * near;
    // Rain leaves streaks below the sills.
    if (look > 0.5) wall *= 1.0 - 0.16 * (1.0 - blur) * smoothstep(0.0, 1.0, noise2(vec2(q.x * 7.0, id.y))) * smoothstep(o.y, 0.0, f.y) * step(o.x, f.x) * step(f.x, o.z);
    wall *= 1.0 - 0.3 * uWeather.z;
    float foot = smoothstep(0.0, 2.5, vP.y);
    float ao = mix(0.7, 1.0, foot);
    float spec = look < 0.5 ? 0.35 : 0.9;
    vec3 stone = skin(look < 0.5 ? vec3(0.16, 0.17, 0.18) * (0.6 + vTint) : wall, spec, look < 0.5 ? 0.15 : 0.03, n, v, sun, ao);
    if (look == 4.0) {
      // Fascia above the shop windows, lit at night in the colour of the shop.
      float shop = hash2(vec2(floor(id.x / 2.0), seed * 33.0));
      float band = step(0.79, f.y) * step(f.y, 0.94) * step(id.y, 0.5);
      vec3 hue = 0.5 + 0.5 * cos(6.2832 * (shop + vec3(0.0, 0.33, 0.67)));
      stone = mix(stone, stone * 0.35 + hue * (0.05 + 0.75 * uLamps * step(0.35, shop)), band * (1.0 - blur * 0.5));
    }

    vec3 ray = vec3(dot(-v, tw), -v.y, dot(v, n));
    float many = look < 1.5 ? (look < 0.5 ? 4.0 : 2.0) : 1.0;
    vec2 size = vec2(cell.x * many, cell.y);
    vec2 rid = vec2(floor(id.x / many), id.y);
    vec2 at = q - rid * size;
    float on;
    vec3 inside = room(at, size, rid, ray, seed + dot(vNl.xz, vec2(0.13, 0.37)), look, on);
    if (blur > 0.0) {
      float sh = look < 1.5 ? uRooms.x : look < 3.5 ? uRooms.y : uRooms.z;
      vec3 mean = vec3(0.1) * ambientAt(n) + (look < 1.5 ? vec3(0.23, 0.2, 0.165) : vec3(0.26, 0.18, 0.1)) * sh * 0.6;
      inside = mix(inside, mean, blur * 0.85);
    }
    // Panes are never quite flat: every one mirrors a slightly different piece of sky.
    vec2 tilt = (hash22(id + seed * 17.0) - 0.5) * (look < 0.5 ? 0.012 : 0.03) * (1.0 - blur);
    vec3 pn = normalize(n + tw * tilt.x + vec3(0.0, tilt.y, 0.0));
    vec3 r = reflect(-v, pn);
    vec4 around = texture2D(uOpen, mapUv(vP.xz + n.xz * 14.0));
    float skyline = clamp((around.g * 180.0 - vP.y) / 46.0, -0.2, 3.0);
    float clear = smoothstep(skyline - 0.12, skyline + 0.12, r.y / max(length(r.xz), 0.05) + 0.05 * noise2(r.xz * 9.0 + vP.xz * 0.03));
    vec3 across = ambientAt(-n) * vec3(0.24, 0.235, 0.23) + uLightColor * 0.05 * max(dot(-n, uLight), 0.0) + vec3(0.05, 0.04, 0.026) * uRooms.x * uLamps;
    vec3 mirror = mix(across, skyAt(vec3(r.x, abs(r.y), r.z)), clear);
    float f0 = look < 0.5 ? 0.2 + 0.18 * fract(seed * 7.0) : 0.06;
    float F = fresnel(dot(pn, v), f0);
    vec3 tone = look < 0.5 ? mix(vec3(1.0), vTint * 3.2, 0.6) : vec3(0.9, 0.96, 0.95);
    vec3 glass = inside * tone * (1.0 - F) * (look < 0.5 ? 0.75 : 0.9) + mirror * F * (look < 0.5 ? mix(vec3(1.0), vTint * 3.6, 0.45) : vec3(1.0));
    if (sun > 0.0) glass += uLightColor * sun * min(ggx(pn, v, uLight, 0.07), 300.0) * F * 0.5;
    // The reveal throws a shadow on the glass when the sun is high.
    if (look > 0.5) {
      vec2 e = (f - o.xy) / (o.zw - o.xy);
      glass *= mix(1.0, 0.72 + 0.28 * smoothstep(0.0, 0.12, 1.0 - e.y) * smoothstep(0.0, 0.06, min(e.x, 1.0 - e.x)), 1.0 - blur);
      // Glazing bar.
      float bar = look < 1.5 ? 0.0 : step(abs(e.x - 0.5), 0.022) * (1.0 - blur) + (look < 3.5 ? step(abs(e.y - 0.62), 0.018) * (1.0 - blur) : 0.0);
      glass = mix(glass, stone * (look == 2.0 ? 0.55 : 0.8), clamp(bar, 0.0, 1.0));
    }
    c = mix(stone, glass, pane);
  }
  gl_FragColor = vec4(hazed(c, vP), 1.0);
}`;

export const facadeMaterial = (u: CityUniforms): ShaderMaterial => cityMaterial(u, VERT, FRAG);

/** Depth only, ahead of the walls: their shader is far too long to run for walls that end up behind other walls. */
export const facadePrepass = (u: CityUniforms): ShaderMaterial => {
  const m = cityMaterial(u, VERT, 'varying vec3 vP; void main() { if (vP.y < uCut) discard; gl_FragColor = vec4(0.0); }');
  m.colorWrite = false;
  return m;
};
