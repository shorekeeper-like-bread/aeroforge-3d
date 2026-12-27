import type { Object3D, WebGLRenderer } from 'three';
import { DepthFormat, DepthTexture, LessEqualCompare, LinearFilter, Matrix4, NearestFilter, OrthographicCamera, Scene, UnsignedIntType, Vector3, WebGLRenderTarget } from 'three';
import type { Dir } from '../../city/sky.ts';
import type { Disposer } from '../disposer.ts';

const BIAS = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

/** Depth map of the solid city as seen from the light. Drawn when the light or its place has moved, not in every frame. */
export class ShadowMap {
  readonly matrix = new Matrix4();
  /** Metres per texel. */
  texel = 1;
  readonly texture: DepthTexture;
  private readonly target: WebGLRenderTarget;
  private readonly camera = new OrthographicCamera();
  private readonly size: number;
  private readonly eye = new Vector3();

  constructor(own: Disposer, size: number) {
    this.size = size;
    this.texture = new DepthTexture(size, size, UnsignedIntType);
    this.texture.format = DepthFormat;
    this.texture.compareFunction = LessEqualCompare;
    this.texture.minFilter = LinearFilter;
    this.texture.magFilter = LinearFilter;
    this.target = own.own(new WebGLRenderTarget(size, size, { depthTexture: this.texture, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false }));
    own.own(this.texture);
  }

  /** Covers a square with half edge `half` around a place, from the ground up to `top`. */
  draw(gl: WebGLRenderer, casters: Scene, light: Dir, x: number, y: number, z: number, half: number, top: number): void {
    const cam = this.camera;
    this.texel = (2 * half) / this.size;
    cam.left = -half;
    cam.right = half;
    cam.bottom = -half;
    cam.top = half;
    this.eye.set(...light);
    // Nothing between the light and the square may be cut off, however low the sun stands.
    const reach = half * 1.5 + top / Math.max(light[1], 0.12);
    cam.near = 0;
    cam.far = reach * 2;
    cam.up.set(0, 1, 0);
    if (Math.abs(light[1]) > 0.98) cam.up.set(0, 0, -1);
    cam.position.set(x, y, z).addScaledVector(this.eye, reach);
    cam.lookAt(x, y, z);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    this.matrix.multiplyMatrices(BIAS, cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const before = gl.getRenderTarget();
    gl.setRenderTarget(this.target);
    gl.clear(true, true, false);
    gl.render(casters, cam);
    gl.setRenderTarget(before);
  }
}

export const casterScene = (...objects: Object3D[]): Scene => {
  const s = new Scene();
  s.matrixAutoUpdate = false;
  s.add(...objects);
  return s;
};
