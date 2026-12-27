import { BufferAttribute, BufferGeometry, Color, DoubleSide, MeshStandardMaterial } from 'three';
import type { PropSpec } from '../catalog/types.ts';
import { smoothstep } from '../math/index.ts';
import { BLADE_Y, bladeSection } from './hardware/propulsionMesh.ts';

const RINGS = 20;
const SPOKES = 64;

/**
 * The space a turning propeller sweeps: a thin lens, at every radius as high as the twisted blade stands there. Each
 * vertex carries the angles of the leading and of the trailing edge from the pitch axis of the blade.
 */
export const discGeometry = (p: PropSpec): BufferGeometry => {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const edge: number[] = [];
  const idx: number[] = [];
  const c = new Color(p.color);
  for (const side of [1, -1]) {
    const first = pos.length / 3;
    for (let i = 0; i <= RINGS; i++) {
      const { r, chord, sweep, beta } = bladeSection(p, i / RINGS);
      const lead = 0.3 * chord - sweep;
      const trail = 0.7 * chord + sweep;
      const y = BLADE_Y + (side > 0 ? lead * Math.sin(beta) + 0.0005 : -trail * Math.sin(beta));
      for (let j = 0; j <= SPOKES; j++) {
        const a = (j / SPOKES) * Math.PI * 2;
        pos.push(r * Math.cos(a), y, -r * Math.sin(a));
        nor.push(0, side, 0);
        col.push(c.r, c.g, c.b);
        edge.push(Math.atan2(lead * Math.cos(beta), r), Math.atan2(trail * Math.cos(beta), r));
      }
    }
    for (let i = 0; i < RINGS; i++) {
      for (let j = 0; j < SPOKES; j++) {
        const a = first + i * (SPOKES + 1) + j;
        const b = a + SPOKES + 1;
        if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1);
        else idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('aEdge', new BufferAttribute(new Float32Array(edge), 2));
  g.setIndex(idx);
  return g;
};

/**
 * Share of the exposure during which a blade covers the angle `u`, seen from the blade and counted in its direction of
 * travel, after it has moved on by `sweep`. This is the exact motion blur of a rigid propeller; the shader does the same.
 */
export const coverage = (u: number, sweep: number, lead: number, trail: number, blades: number): number => {
  const period = (2 * Math.PI) / blades;
  const width = Math.min(lead + trail, period);
  const swept = (x: number): number => {
    const k = Math.floor(x / period);
    return k * width + Math.min(x - k * period, width);
  };
  return (swept(u + trail + sweep) - swept(u + trail)) / sweep;
};

/** Angle a blade travels during the exposure above which its solid mesh is no longer drawn. */
export const BLADE_LIMIT = 0.5;

/** Strength of the disc for a blade that travels `sweep` during the exposure: it takes over from the solid blade. */
export const discStrength = (sweep: number): number => smoothstep(0.1, 0.4, sweep);

/**
 * Material of the discs. Every instance needs `iRotor`: angle of the first blade, angle travelled during the exposure
 * (signed, counter-clockwise positive), number of blades (negative when the propeller turns backwards) and strength.
 */
export const discMaterial = (): MeshStandardMaterial => {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0, transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aEdge; attribute vec4 iRotor;
        varying vec2 vDisc; varying vec2 vEdge; flat varying vec4 vRotor;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vDisc = vec2(position.x, -position.z); vEdge = aEdge; vRotor = iRotor;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vDisc; varying vec2 vEdge; flat varying vec4 vRotor;
        float swept(float x, float period, float width) {
          float k = floor(x / period);
          return k * width + min(x - k * period, width);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float period = 6.28318531 / max(abs(vRotor.z), 1.0);
        vec2 edge = vRotor.z > 0.0 ? vEdge : vEdge.yx;
        float width = min(edge.x + edge.y, period);
        float sweep = max(abs(vRotor.y), 1e-3);
        float u = (atan(vDisc.y, vDisc.x) - vRotor.x) * sign(vRotor.y) + edge.y;
        float cover = (swept(u + sweep, period, width) - swept(u, period, width)) / sweep;
        // Two surfaces lie behind each other: together they are as dense as the blade.
        diffuseColor.a = 1.0 - sqrt(1.0 - clamp(0.93 * cover * vRotor.w, 0.0, 0.97));`);
  };
  return m;
};
