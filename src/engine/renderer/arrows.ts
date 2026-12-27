import { BufferAttribute, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial } from 'three';
import type { Disposer } from './disposer.ts';

const SIDES = 14;

/** Arrow along y: a shaft from part 0 to 1 and a head from 1 to 2. The shader puts the parts where they belong. */
const arrowGeometry = (): InstancedBufferGeometry => {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const ring = (part: number, r: number, up: number): number => {
    const first = pos.length / 3;
    for (let i = 0; i < SIDES; i++) {
      const a = (i / SIDES) * Math.PI * 2;
      pos.push(Math.cos(a) * r, part, Math.sin(a) * r);
      nor.push(Math.cos(a), up, Math.sin(a));
    }
    return first;
  };
  const join = (a: number, b: number): void => {
    for (let i = 0; i < SIDES; i++) {
      const j = (i + 1) % SIDES;
      idx.push(a + i, b + i, a + j, a + j, b + i, b + j);
    }
  };
  join(ring(0, 0, -1), ring(0, 1, -1));
  join(ring(0, 1, 0), ring(1, 1, 0));
  join(ring(1, 1, -1), ring(1, 2.7, -1));
  join(ring(1, 2.7, 0.45), ring(2, 0, 0.45));
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setIndex(idx);
  return g;
};

const VERT = /* glsl */ `
attribute vec3 iFrom; attribute vec3 iAlong; attribute vec4 iSkin;
varying vec3 vN; varying vec3 vColor;
void main() {
  float len = length(iAlong);
  vec3 dir = len > 1e-6 ? iAlong / len : vec3(0.0, 1.0, 0.0);
  vec3 side = normalize(abs(dir.y) < 0.9 ? cross(vec3(0.0, 1.0, 0.0), dir) : cross(vec3(1.0, 0.0, 0.0), dir));
  mat3 basis = mat3(side, dir, cross(side, dir));
  // A short arrow shrinks as a whole, so that it never turns into a head without a shaft.
  float width = min(iSkin.w, len * 0.12);
  float neck = len - width * 6.5;
  float y = position.y < 0.5 ? 0.0 : position.y < 1.5 ? neck : len;
  vec3 p = iFrom + basis * vec3(position.x * width, y, position.z * width);
  vN = normalize(normalMatrix * basis * normal);
  vColor = iSkin.rgb;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const FRAG = /* glsl */ `
varying vec3 vN; varying vec3 vColor;
void main() {
  float light = 0.62 + 0.38 * clamp(dot(normalize(vN), normalize(vec3(0.25, 0.8, 0.55))), 0.0, 1.0);
  gl_FragColor = vec4(vColor * light, 1.0);
}`;

/** Any number of arrows in one draw call. Fill it anew for every picture: `clear`, `add`, `commit`. */
export class Arrows {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly room: number;
  private readonly from: InstancedBufferAttribute;
  private readonly along: InstancedBufferAttribute;
  private readonly skin: InstancedBufferAttribute;
  private count = 0;

  constructor(own: Disposer, room: number, through = false) {
    this.room = room;
    const g = own.own(arrowGeometry());
    const make = (name: string, size: number): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(room * size), size);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.from = make('iFrom', 3);
    this.along = make('iAlong', 3);
    this.skin = make('iSkin', 4);
    g.instanceCount = 0;
    this.mesh = new Mesh(g, own.own(new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, depthTest: !through })));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 26;
    this.mesh.visible = false;
  }

  clear(): void {
    this.count = 0;
  }

  /** An arrow from (x, y, z) along (dx, dy, dz). `width` is the radius of the shaft. */
  add(x: number, y: number, z: number, dx: number, dy: number, dz: number, width: number, color: Color): void {
    const i = this.count;
    if (i >= this.room) return;
    this.count++;
    this.from.setXYZ(i, x, y, z);
    this.along.setXYZ(i, dx, dy, dz);
    this.skin.setXYZW(i, color.r, color.g, color.b, width);
  }

  commit(): void {
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.instanceCount = this.count;
    if (this.count > 0) this.from.needsUpdate = this.along.needsUpdate = this.skin.needsUpdate = true;
  }
}
