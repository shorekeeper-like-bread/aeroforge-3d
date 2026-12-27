import {
  AdditiveBlending, DoubleSide, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, NormalBlending, PMREMGenerator, ShaderMaterial, Color, Vector2,
} from 'three';
import type { Material, Texture, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ComponentSpec } from '../catalog/types.ts';
import type { DroneBuild } from '../workbench/build.ts';
import { paintDecals } from './decals.ts';
import type { MeshVariant, PartMesh } from './hardware/index.ts';
import { buildPartMesh, meshKey } from './hardware/index.ts';
import { gearKey, landingGear } from './hardware/landingGear.ts';
import type { Mat, Piece } from './kit.ts';
import { brushedTexture, canvasTexture, carbonTextures } from './textures.ts';

/** Brightness of small lamps on the boards. */
const GLOW = 2.4;

/** Translucent hull with a bright rim; used for the airframe while wiring. */
const xrayMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: NormalBlending,
    uniforms: { uColor: { value: new Color(0x9fc3cf) }, uOpacity: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vN = normalMatrix * normal; vV = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity; varying vec3 vN; varying vec3 vV;
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        gl_FragColor = vec4(uColor * (0.5 + 0.8 * f * f), (0.035 + 0.3 * f * f * f) * uOpacity);
      }`,
  });

/**
 * Materials, textures and geometry of every catalog part, built once per page and shared by the Workbench, the bench rig
 * and the arena. Nothing in here belongs to a workspace, so nothing in here is disposed when one closes.
 */
export class HardwareLibrary {
  readonly materials: Record<Mat, Material>;
  readonly xray: ShaderMaterial;
  /** Half-transparent preview of a part that is not installed yet. */
  readonly ghost: Record<'ok' | 'warn' | 'bad', MeshBasicMaterial>;
  /** Reflections of the workshop. Replaced after a context loss. */
  studio: Texture;
  private readonly gl: WebGLRenderer;
  private readonly led: MeshBasicMaterial;
  private readonly glow: MeshBasicMaterial;
  private brightness = 1;
  private readonly cache = new Map<string, PartMesh>();
  private readonly gears = new Map<string, Piece[]>();

  constructor(gl: WebGLRenderer) {
    this.gl = gl;
    const carbon = carbonTextures();
    const brushed = brushedTexture();
    const art = paintDecals();
    const decalMap = canvasTexture(art.color, true);
    const decalSurface = canvasTexture(art.surface, false);
    const glow = new MeshBasicMaterial({ vertexColors: true });
    this.glow = glow;
    glow.color.setScalar(GLOW);
    this.led = new MeshBasicMaterial({ color: 0x10140c });
    this.materials = {
      carbon: new MeshPhysicalMaterial({ map: carbon.map, normalMap: carbon.normal, normalScale: new Vector2(0.55, 0.55), vertexColors: true, roughness: 0.46, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.24 }),
      plastic: new MeshStandardMaterial({ vertexColors: true, roughness: 0.56, metalness: 0 }),
      metal: new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 1, roughnessMap: brushed }),
      decal: new MeshStandardMaterial({ map: decalMap, roughnessMap: decalSurface, metalnessMap: decalSurface, vertexColors: true, roughness: 1, metalness: 1, alphaTest: 0.35 }),
      glass: new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.42, clearcoat: 1, clearcoatRoughness: 0.04, depthWrite: false }),
      glow,
      led: this.led,
      prop: new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, metalness: 0, transparent: true, opacity: 0.93, side: DoubleSide, forceSinglePass: true, clearcoat: 0.3, clearcoatRoughness: 0.2 }),
    };
    this.xray = xrayMaterial();
    const ghost = (color: number): MeshBasicMaterial => new MeshBasicMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false, blending: AdditiveBlending });
    this.ghost = { ok: ghost(0x3ddc97), warn: ghost(0xf5a524), bad: ghost(0xff5a4d) };
    this.studio = this.reflect();
  }

  private reflect(): Texture {
    const pmrem = new PMREMGenerator(this.gl);
    const room = new RoomEnvironment();
    const { texture } = pmrem.fromScene(room, 0.03);
    room.dispose();
    pmrem.dispose();
    return texture;
  }

  /** Draws the reflections again; scenes that use them have to pick up the new texture. */
  relight(): void {
    this.studio.dispose();
    this.studio = this.reflect();
  }

  /** Lamps on the drone against the exposure of the picture: 1 on the workbench, less at night when the shutter stays open. */
  setBrightness(k: number): void {
    this.brightness = k;
    this.glow.color.setScalar(GLOW * k);
  }

  /** Colour of the programmable strip, as a linear multiple so that it blooms. */
  setLed(r: number, g: number, b: number, gain = 3.2): void {
    const k = gain * this.brightness;
    this.led.color.setRGB(r * k + 0.012, g * k + 0.014, b * k + 0.012);
  }

  part(spec: ComponentSpec, variant: MeshVariant): PartMesh {
    const key = meshKey(spec, variant);
    let mesh = this.cache.get(key);
    if (!mesh) {
      mesh = buildPartMesh(spec, variant);
      this.cache.set(key, mesh);
    }
    return mesh;
  }

  gear(build: DroneBuild): Piece[] {
    const key = gearKey(build);
    let pieces = this.gears.get(key);
    if (!pieces) {
      pieces = landingGear(build);
      this.gears.set(key, pieces);
    }
    return pieces;
  }
}

/** The boards are printed with the interface fonts, so those have to be there before the first picture is painted. */
export const loadPrintFonts = async (): Promise<void> => {
  const fonts = ['600 24px "Barlow Condensed"', '700 24px "Barlow Condensed"', '500 24px "Barlow Condensed"', '500 16px "JetBrains Mono"'];
  const all = Promise.allSettled(fonts.map((f) => document.fonts.load(f, 'AEROFORGE 0123')));
  await Promise.race([all, new Promise((r) => setTimeout(r, 2500))]);
};
