import { CircleGeometry, Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, Scene } from 'three';
import type { Disposer } from './disposer.ts';
import type { RenderHost } from './host.ts';

/** Cutting mat with a 10 mm grid that dissolves into the background. */
const matMaterial = (): MeshStandardMaterial => {
  const m = new MeshStandardMaterial({ color: 0x1a2023, roughness: 0.88, metalness: 0, transparent: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = (modelMatrix * vec4(position, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vMat;
        float ruled(vec2 p, float pitch, float width) {
          vec2 g = p / pitch;
          vec2 w = fwidth(g);
          vec2 d = abs(fract(g - 0.5) - 0.5) / max(w, vec2(1e-6));
          float fade = 1.0 - smoothstep(0.18, 0.5, max(w.x, w.y));
          return (1.0 - min(min(d.x, d.y) / width, 1.0)) * fade;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rim = length(vMat);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.021, 0.028, 0.031), ruled(vMat, 0.01, 1.0) * 0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.036, 0.048, 0.052), ruled(vMat, 0.05, 1.2) * 0.85);
        diffuseColor.a *= 1.0 - smoothstep(0.45, 1.25, rim);`);
  };
  return m;
};

/** Workshop surroundings shared by the assembly bench and the test rig: light, mat and background. */
export class Stage {
  readonly scene = new Scene();
  private readonly key: DirectionalLight;

  constructor(host: RenderHost, own: Disposer) {
    this.scene.background = new Color(0x14181a);
    this.scene.environment = host.library.studio;
    own.defer(host.onRestore(() => (this.scene.environment = host.library.studio)));
    this.scene.environmentIntensity = 0.62;
    this.key = new DirectionalLight(0xfff1de, 2.5);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0002;
    this.key.shadow.normalBias = 0.0006;
    this.key.shadow.radius = 3;
    const rim = new DirectionalLight(0x9cc6ff, 0.9);
    rim.position.set(-0.7, 0.5, -0.9);
    const floor = new Mesh(own.own(new CircleGeometry(1.4, 64)), own.own(matMaterial()));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.0002;
    floor.receiveShadow = true;
    this.scene.add(this.key, this.key.target, rim, new HemisphereLight(0xbfd3dc, 0x22282b, 0.35), floor);
    own.own(this.key);
    this.fit(0.25);
  }

  /** Tightens the shadow camera around a drone of this radius whose centre floats `height` above the mat. */
  fit(radius: number, height = 0): void {
    const s = this.key.shadow.camera;
    const r = radius * 1.25 + height * 0.45;
    const y = radius * 0.2 + height * 0.5;
    this.key.position.set(r * 1.1, y + r * 3, r * 0.9);
    this.key.target.position.set(0, y, 0);
    s.left = s.bottom = -r;
    s.right = s.top = r;
    s.near = 0.01;
    s.far = r * 6;
    s.updateProjectionMatrix();
  }
}
