import { DirectionalLight, HalfFloatType, HemisphereLight, LinearFilter, Matrix4, PerspectiveCamera, Scene, Vector3, WebGLRenderTarget } from 'three';
import type { City } from '../city/cityGenerator.ts';
import { getSpec } from '../catalog/registry.ts';
import { clamp } from '../math/index.ts';
import type { DroneModel } from '../physics/droneModel.ts';
import { staticPoint } from '../physics/performance.ts';
import type { CollisionWorld } from '../physics/world.ts';
import type { Playback } from '../sim/playback.ts';
import { sampleRing } from '../sim/renderClock.ts';
import type { RecordRing } from '../sim/telemetry.ts';
import { TEL, TEL_HZ, TEL_STRIDE } from '../sim/telemetry.ts';
import type { DroneBuild } from '../workbench/build.ts';
import { findPart } from '../workbench/build.ts';
import { reach } from '../workbench/pose.ts';
import { ChaseView, FpvView, OrbitView } from './cameras.ts';
import type { Weather } from './city/cityView.ts';
import { CityView } from './city/cityView.ts';
import { Disposer } from './disposer.ts';
import { DroneRig } from './droneRig.ts';
import type { Overlay } from './flightOverlays.ts';
import { FlightOverlays } from './flightOverlays.ts';
import type { RenderHost, View } from './host.ts';

export type Screen = 'chase' | 'orbit' | 'fpv' | 'split';

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** What the scene tells the interface after every picture. */
export interface ArenaEvents {
  /** `inner` is what the video link shows: an older moment. Null while no FPV picture is on screen. */
  drawn(rec: Float32Array, inner: Float32Array | null, dt: number): void;
}

/** Time the shutter stays open. */
const EXPOSURE_S = 1 / 120;
/** The mirror image is only worth its price close to the street. */
const MIRROR_TOP = 70;
const NO_RECT: Rect = { x: 0, y: 0, w: 0, h: 0 };

const v = new Vector3();
const flipped = new Matrix4();

/** The drone in its city. Lives outside React; the store of the arena tells it what to show. */
export class ArenaScene implements View {
  /** Part of the canvas with the FPV picture, 0..1 from the upper left. */
  fpv: Rect = NO_RECT;
  readonly overlays: FlightOverlays;
  city: CityView | null = null;

  private readonly host: RenderHost;
  private readonly events: ArenaEvents;
  private readonly playback: Playback;
  private readonly own = new Disposer();
  private readonly scene = new Scene();
  private readonly sun = new DirectionalLight(0xffffff, Math.PI);
  /** Light of the street lamps from below. */
  private readonly street = new HemisphereLight(0x000000, 0xffd9a0, 0);
  private readonly orbit: OrbitView;
  private readonly chase = new ChaseView();
  private readonly inner = new FpvView();
  private readonly mirror: WebGLRenderTarget;
  private readonly mirrorCam = new PerspectiveCamera();

  private world: CollisionWorld | null = null;
  private weather: Weather = { hour: 17.6, haze: 2, cloud: 0, rain: 0 };
  private drone: DroneRig | null = null;
  private radius = 0.2;
  private footing = 0.02;
  private fullThrust = 1;
  private ring: RecordRing | null = null;
  private scans: RecordRing | null = null;
  private screen: Screen = 'chase';
  private outside: 'chase' | 'orbit' = 'chase';
  /** Records between the moment in front of the lens and its picture in the goggle. */
  private delay = 0;
  private analog = true;
  private readonly rec = new Float32Array(TEL_STRIDE);
  private readonly late = new Float32Array(TEL_STRIDE);
  private width = 1;
  private height = 1;
  private shownAt = NaN;
  private dirty = true;
  private ready = false;
  /** From the camera to the drone, metres. */
  distance = 1;
  private lit = 1;
  private open = 1;
  private readonly eye = new Vector3(NaN, 0, 0);

  constructor(host: RenderHost, playback: Playback, events: ArenaEvents) {
    this.host = host;
    this.playback = playback;
    this.events = events;
    const { own } = this;
    this.overlays = new FlightOverlays(own);
    this.orbit = new OrbitView(own, host.canvas, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.orbit.enabled = false;
    const { sun } = this;
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.0008;
    sun.shadow.radius = 2;
    own.own(sun);
    this.scene.add(sun, sun.target, this.street, this.overlays.root);
    this.mirror = own.own(new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter }));
    own.defer(() => {
      this.city?.dispose();
      this.drone?.dispose();
      host.library.setLed(0, 0, 0);
      host.library.setBrightness(1);
    });
    own.defer(host.onRestore(() => {
      this.city?.restore(this.weather);
      this.scene.environment = this.city?.environment ?? null;
      this.overlays.forget();
      this.dirty = true;
    }));
  }

  mount(container: HTMLElement): void {
    const { gl } = this.host;
    gl.shadowMap.autoUpdate = false;
    this.own.defer(this.host.attach(container, this));
    this.own.defer(() => (gl.shadowMap.autoUpdate = true));
  }

  /** What is flying. */
  get model(): DroneModel | null {
    return this.drone?.model ?? null;
  }

  // ── State from the interface ────────────────────────────────────────────────────────────────

  /** Builds the picture of a city. Takes a moment. */
  setCity(city: City, world: CollisionWorld): void {
    this.city?.dispose();
    this.world = world;
    this.city = new CityView(this.host.gl, city, this.weather);
    this.scene.environment = this.city.environment;
    this.scene.add(this.city.root);
    this.home(true);
  }

  /** Compiles the shaders while the page stays usable. Nothing is drawn until that is done. */
  async warm(): Promise<void> {
    const { host } = this;
    this.ready = false;
    // The programs depend on what they draw into.
    host.post.begin();
    const done = host.gl.compileAsync(this.scene, this.chase.camera);
    host.gl.setRenderTarget(null);
    await done;
    this.ready = true;
    this.dirty = true;
  }

  setWeather(w: Weather): void {
    this.weather = w;
    if (this.city) this.scene.environment = this.city.relight(w);
    this.dirty = true;
  }

  setBuild(build: DroneBuild): void {
    this.drone?.dispose();
    const drone = (this.drone = new DroneRig(this.host.library, build));
    this.scene.add(drone.root);
    this.overlays.mountOn(drone);
    this.radius = reach(build);
    const { model } = drone;
    this.footing = model.com.y - model.footY;
    this.fullThrust = Math.max(0.1, staticPoint(model, 1).thrustN / Math.max(1, model.sites.filter((s) => s.rotor && s.pin > 0).length));
    const part = findPart(build, 'camera');
    const spec = part && getSpec(part.componentId, 'camera');
    this.inner.fov = spec?.fovDeg ?? 100;
    this.analog = spec?.analog ?? true;
    this.delay = ((spec?.latencyMs ?? 0) / 1000) * TEL_HZ;
    this.home(true);
    this.resize(this.width, this.height);
  }

  /** Level on the pad, until the simulation says otherwise. */
  private home(camera: boolean): void {
    const { rec, city, drone } = this;
    if (!city || !drone) return;
    const { home } = city.city;
    rec.fill(0);
    rec[TEL.pos] = home.x;
    rec[TEL.pos + 1] = home.y + this.footing;
    rec[TEL.pos + 2] = home.z;
    rec[TEL.quat + 3] = 1;
    rec[TEL.skyView] = 1;
    rec.fill(NaN, TEL.gps, TEL.gps + 3);
    rec.fill(NaN, TEL.belief, TEL.belief + 3);
    rec.fill(NaN, TEL.parcel, TEL.parcel + 7);
    rec.fill(NaN, TEL.pack, TEL.pack + 7);
    if (camera) this.look();
    this.shownAt = NaN;
    this.dirty = true;
  }

  /** Flight record to show. */
  follow(ring: RecordRing | null, scans: RecordRing | null): void {
    this.ring = ring;
    this.scans = scans;
    this.overlays.forget();
    this.home(false);
  }

  setScreen(screen: Screen): void {
    if (screen === 'chase' || screen === 'orbit') {
      if (screen === 'orbit' && this.outside === 'chase') {
        // The free camera takes over where the other one stands.
        const { rec } = this;
        this.orbit.camera.position.copy(this.chase.camera.position);
        this.orbit.adopt(rec[TEL.pos]!, rec[TEL.pos + 1]!, rec[TEL.pos + 2]!);
      }
      this.outside = screen;
    }
    this.screen = screen;
    this.chase.reset();
    this.eye.x = NaN;
    this.resize(this.width, this.height);
  }

  setOverlays(on: Record<Overlay, boolean>): void {
    Object.assign(this.overlays.on, on);
    this.dirty = true;
  }

  /** First view of the outside cameras. */
  look(): void {
    const { rec } = this;
    this.orbit.reset(this.radius, rec[TEL.pos]!, rec[TEL.pos + 1]!, rec[TEL.pos + 2]!);
    this.chase.reset();
    this.dirty = true;
  }

  readonly invalidate = (): void => {
    this.dirty = true;
  };

  // ── View ────────────────────────────────────────────────────────────────────────────────────

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    const { screen } = this;
    const wide = width >= height;
    this.fpv = screen === 'fpv' ? { x: 0, y: 0, w: 1, h: 1 } : screen !== 'split' ? NO_RECT : wide ? { x: 0.5, y: 0, w: 0.5, h: 1 } : { x: 0, y: 0.5, w: 1, h: 0.5 };
    const r = this.fpv;
    if (r.w > 0) this.inner.setAspect((r.w * width) / (r.h * height));
    const o = this.outer();
    for (const cam of [this.orbit.camera, this.chase.camera]) {
      cam.aspect = (o.w * width) / Math.max(1, o.h * height);
      // A tall picture must not become a keyhole.
      cam.fov = cam.aspect < 1 ? 72 : 58;
      cam.updateProjectionMatrix();
    }
    this.orbit.enabled = this.outside === 'orbit' && screen !== 'fpv';
    this.mirror.setSize(Math.max(4, this.host.post.width >> 1), Math.max(4, this.host.post.height >> 1));
    this.dirty = true;
  }

  private outer(): Rect {
    const { fpv, screen } = this;
    if (screen !== 'split') return { x: 0, y: 0, w: 1, h: 1 };
    return fpv.x > 0 ? { x: 0, y: 0, w: 0.5, h: 1 } : { x: 0, y: 0, w: 1, h: 0.5 };
  }

  frame(dt: number): boolean {
    const { city, drone, world, playback, ring, rec, host } = this;
    if (!city || !drone || !world || !this.ready) return false;
    const running = playback.advance(dt) && ring !== null;
    const { at } = playback;
    if (running) sampleRing(ring, at, rec);
    const [x, y, z] = [rec[TEL.pos]!, rec[TEL.pos + 1]!, rec[TEL.pos + 2]!];
    const usesOrbit = this.orbit.update(x, y, z) && this.outside === 'orbit';
    const still = running && playback.state === 'paused' && at === this.shownAt;
    if (still && !this.dirty && !usesOrbit) return false;
    this.dirty = false;
    const passed = running && Number.isFinite(this.shownAt) ? (at - this.shownAt) / TEL_HZ : 0;
    this.shownAt = running ? at : NaN;

    const shutter = EXPOSURE_S * playback.speed;
    drone.update(rec, Math.abs(passed) < 0.5 ? passed : 0, shutter);
    this.light(dt, rec);
    // The weather goes on while the flight is paused, but the traffic does not.
    city.update(running ? at / TEL_HZ : 0, playback.state === 'paused' ? 0 : dt, x, y, z, rec[TEL.wind]!, rec[TEL.wind + 2]!);
    if (this.outside === 'chase') this.chase.update(rec, dt, this.radius, world);

    const { post, gl } = host;
    const { exposure } = city.light;
    // Eyes and cameras open up between the houses.
    const seen = exposure * (1 + 0.3 * (1 - this.open));
    post.defaults();
    post.exposure = seen;
    post.threshold = 1.5 / exposure;
    post.tone = 1;
    post.bloom = 0.55;
    post.time += dt;
    host.library.setBrightness(1 / Math.sqrt(exposure));
    const inside = this.fpv.w > 0;
    const outside = this.outside === 'orbit' ? this.orbit.camera : this.chase.camera;
    const dist = outside.position.distanceTo(v.set(x, y, z));
    this.distance = this.screen === 'fpv' ? 0 : dist;
    const scale = clamp(dist / (this.radius * 11), 1, 400);
    if (ring && running) this.overlays.update(rec, drone.model, ring, this.scans, at, this.radius, this.fullThrust, scale, seen);
    this.overlays.root.visible = running;
    gl.shadowMap.needsUpdate = true;

    if (this.screen !== 'fpv') this.pass(outside, this.outer(), dt * (playback.state === 'live' ? playback.speed : 1), seen, false);
    let late: Float32Array | null = null;
    if (inside) {
      late = rec;
      if (running && this.delay > 0 && ring) {
        late = this.late;
        sampleRing(ring, Math.max(ring.first, at - this.delay), late);
        drone.update(late, 0, shutter);
      }
      const r = this.fpv;
      if (this.inner.update(drone)) {
        const video = running ? late[TEL.video]! : 1;
        post.goggle.set(r.x, 1 - r.y - r.h, r.w, r.h);
        post.analog = this.analog;
        post.static = clamp(1.15 * (1 - video), 0, 1);
        this.pass(this.inner.camera, r, dt, seen, true);
      } else this.blank(r);
    }
    post.finish();
    this.events.drawn(rec, late, dt);
    return true;
  }

  /** Sun or moon on the drone, unless a house stands in between; reflections of the sky as far as it can be seen. */
  private light(dt: number, rec: Float32Array): void {
    const { sun, scene, street } = this;
    const { u, light } = this.city!;
    const [x, y, z] = [rec[TEL.pos]!, rec[TEL.pos + 1]!, rec[TEL.pos + 2]!];
    const [lx, ly, lz] = light.light;
    const ease = 1 - Math.exp(-dt * 12);
    const seen = ly > 0 && this.world!.distance(x, y + 0.03, z, lx, ly, lz, 900) >= 900 ? 1 : 0;
    this.lit += (seen - this.lit) * ease;
    this.open += (clamp(rec[TEL.skyView]!, 0, 1) - this.open) * (1 - Math.exp(-dt * 3));
    sun.color.setRGB(light.color[0] * this.lit, light.color[1] * this.lit, light.color[2] * this.lit);
    scene.environmentIntensity = 0.35 + 0.65 * this.open;
    street.intensity = light.lamps * 0.5 * Math.exp(-Math.max(0, y) / 14);

    const R = this.radius * 1.35;
    sun.target.position.set(x, y, z);
    sun.position.set(x + lx * R * 4, y + ly * R * 4, z + lz * R * 4);
    const cam = sun.shadow.camera;
    if (cam.right !== R) {
      cam.left = cam.bottom = -R;
      cam.right = cam.top = R;
      cam.near = R * 0.5;
      cam.far = R * 8;
      cam.updateProjectionMatrix();
    }
    // Made by the first picture, used by the streets from the second one on.
    u.uShadowDrone.value = sun.shadow.map?.depthTexture ?? null;
    u.uShadowDroneM.value = sun.shadow.matrix;
    u.uDrone.value.set(x, y, z, sun.shadow.map?.depthTexture && this.lit > 0.01 ? R : 0);
  }

  private pass(camera: PerspectiveCamera, r: Rect, dt: number, exposure: number, inside: boolean): void {
    const { post, gl } = this.host;
    const city = this.city!;
    const [w, h] = [post.width, post.height];
    const { u } = city;
    camera.updateMatrixWorld();
    if (!inside || this.screen === 'fpv') {
      // The rain falls past a moving camera at a slant. After a cut there is no speed.
      if (dt > 0) v.copy(camera.position).sub(this.eye).divideScalar(dt);
      if (!(v.lengthSq() < 3600) || dt <= 0) v.set(0, 0, 0);
      this.eye.copy(camera.position);
      city.setCameraVelocity(v.x, v.y, v.z);
    }
    const mirrored = city.wetness > 0.05 && camera.position.y < MIRROR_TOP;
    if (mirrored) this.reflect(camera, r);
    u.uMirrorOn.value = mirrored ? 1 : 0;
    u.uViewport.value.set(Math.round(r.x * w), Math.round((1 - r.y - r.h) * h), Math.round(r.w * w), Math.round(r.h * h));
    this.overlays.prepare(r.w * w, r.h * h, exposure, inside);
    post.begin();
    post.region(r.x, 1 - r.y - r.h, r.w, r.h);
    gl.render(this.scene, camera);
  }

  /** The city upside down for the wet street: seen from below the ground, with everything under it cut away. */
  private reflect(camera: PerspectiveCamera, r: Rect): void {
    const { gl, post } = this.host;
    const city = this.city!;
    const { u } = city;
    const { mirror, mirrorCam: m } = this;
    const e = camera.matrixWorld.elements;
    // Mirrored in the ground, and the up axis turned over once more: a proper rotation, so faces keep their winding.
    flipped.set(e[0]!, -e[4]!, e[8]!, e[12]!, -e[1]!, e[5]!, -e[9]!, -e[13]!, e[2]!, -e[6]!, e[10]!, e[14]!, 0, 0, 0, 1);
    m.matrixAutoUpdate = false;
    m.matrix.copy(flipped);
    m.matrixWorld.copy(flipped);
    m.matrixWorldInverse.copy(flipped).invert();
    m.projectionMatrix.copy(camera.projectionMatrix);
    m.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    m.matrixWorldAutoUpdate = false;
    const [w, h] = [Math.max(4, (r.w * post.width) >> 1), Math.max(4, (r.h * post.height) >> 1)];
    if (mirror.width !== w || mirror.height !== h) mirror.setSize(w, h);
    city.beginMirror(w, h);
    gl.setRenderTarget(mirror);
    gl.render(city.root, m);
    city.endMirror();
    u.uMirror.value = mirror.texture;
  }

  /** A drone without a camera sends no picture. */
  private blank(r: Rect): void {
    const { post, gl } = this.host;
    post.begin();
    post.region(r.x, 1 - r.y - r.h, r.w, r.h);
    gl.setClearColor(0x000000, 1);
    gl.clear();
  }

  dispose(): void {
    this.own.dispose();
  }
}
