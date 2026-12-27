import type { BufferGeometry, Material, Scene, Texture, WebGLRenderer } from 'three';
import { Group, Mesh, Points, Vector3, Vector4 } from 'three';
import type { City } from '../../city/cityGenerator.ts';
import { TAG } from '../../city/cityGenerator.ts';
import { QUAY } from '../../city/layout.ts';
import type { Daylight } from '../../city/sky.ts';
import { CITY_GLOW, daylight } from '../../city/sky.ts';
import { BUS, CAR, VAN, VEHICLE_SIZE } from '../../city/traffic.ts';
import { Disposer } from '../disposer.ts';
import { cityUniforms, solids } from './common.ts';
import { discMaterial, lightPoints, pointMaterial, rainMaterial, rainShape, shaftMaterial, zoneDiscs, zoneShafts } from './effects.ts';
import { facadeMaterial, facadePrepass, unitBox } from './facade.ts';
import { crownDepth, crownMaterial, crownShape, leafTexture, roundMaterial, roundShape, solidDepth } from './foliage.ts';
import { groundMaterial, groundPlane, parkMap, slabMaterial, slabShape } from './ground.ts';
import { lampMap, opennessMap } from './maps.ts';
import { ShadowMap, casterScene } from './shadows.ts';
import { SkyDome } from './skyDome.ts';
import { beamMaterial, beams, vehicleMaterial, vehicles } from './vehicles.ts';

export interface Weather {
  /** 0 to 24, solar time. */
  readonly hour: number;
  readonly haze: number;
  readonly cloud: number;
  readonly rain: number;
}

const FAR_SIZE = 4096;
const NEAR_SIZE = 2048;
const NEAR_HALF = 95;
/** The near shadows follow the drone in steps of this many metres. */
const NEAR_STEP = 14;
const RAINDROPS = 5000;

/** Everything of a city that can be seen, for one seed. Fixed number of draw calls, whatever the city looks like. */
export class CityView {
  readonly root = new Group();
  readonly u = cityUniforms();
  readonly sky: SkyDome;
  light: Daylight;
  /** Reflections for the drone. */
  environment: Texture;
  readonly city: City;
  private readonly own = new Disposer();
  private readonly gl: WebGLRenderer;
  private readonly far: ShadowMap;
  private readonly near: ShadowMap;
  private readonly casters: Scene;
  private readonly rain: Mesh;
  private readonly beams: Mesh;
  private readonly breeze = { value: new Vector4() };
  private readonly camVel = { value: new Vector3() };
  private readonly zoneState: Float32Array[] = [];
  private readonly zoneParts: Mesh[] = [];
  private readonly envSun = new Vector3(9, 9, 9);
  private envKey = '';
  private lightKey = '';
  private wet = 0;
  private raining = false;
  private nearX = Infinity;
  private nearY = 0;
  private nearZ = 0;

  constructor(gl: WebGLRenderer, city: City, weather: Weather) {
    this.gl = gl;
    this.city = city;
    const { own, u } = this;
    this.root.matrixAutoUpdate = false;
    u.uOpen.value = own.own(opennessMap(city));
    u.uPools.value = own.own(lampMap(city));
    const park = own.own(parkMap(city));
    const leaf = own.own(leafTexture());

    const add = (geometry: BufferGeometry, material: Material, order = 0): Mesh => {
      const m = new Mesh(own.own(geometry), own.own(material));
      // The city is one piece around the camera: there is nothing to cull.
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.renderOrder = order;
      this.root.add(m);
      return m;
    };
    const boxes = solids(city, own.own(unitBox()), (tag) => tag === TAG.wall || tag === TAG.trim || tag === TAG.lantern);
    const rounds = solids(city, own.own(roundShape()), (tag) => tag === TAG.trunk || tag === TAG.post || tag === TAG.tank);
    const crowns = solids(city, own.own(crownShape()), (tag) => tag === TAG.crown);
    add(boxes, facadePrepass(u), -2);
    add(boxes, facadeMaterial(u));
    add(rounds, roundMaterial(u), 1);
    add(crowns, crownMaterial(u, leaf, this.breeze), 2);
    this.slabs = add(solids(city, own.own(slabShape()), (tag) => tag === TAG.slab), slabMaterial(u, park), 3);
    this.ground = add(groundPlane(), groundMaterial(u, city), 3);
    for (const kind of [CAR, VAN, BUS] as const) add(vehicles(city, kind), vehicleMaterial(u, VEHICLE_SIZE[kind]!), 1);
    this.beams = add(beams(city), beamMaterial(u), 2);
    for (const [geometry, material] of [[zoneDiscs(city), discMaterial(u)], [zoneShafts(city), shaftMaterial(u)]] as const) {
      const m = add(geometry, material, 4);
      this.zoneParts.push(m);
      this.zoneState.push(m.geometry.getAttribute('iState').array as Float32Array);
    }
    const points = new Points(own.own(lightPoints(city)), own.own(pointMaterial(u)));
    points.frustumCulled = false;
    points.matrixAutoUpdate = false;
    points.renderOrder = 7;
    this.root.add(points);
    this.rain = add(rainShape(RAINDROPS), rainMaterial(u, this.breeze, this.camVel), 9);

    this.sky = new SkyDome(gl, own, u);
    this.root.add(this.sky.mesh);

    const depth = own.own(solidDepth());
    const caster = (geometry: BufferGeometry, material: Material): Mesh => {
      const m = new Mesh(geometry, material);
      m.frustumCulled = false;
      return m;
    };
    this.casters = casterScene(caster(boxes, depth), caster(rounds, depth), caster(crowns, own.own(crownDepth(leaf))));
    this.far = new ShadowMap(own, FAR_SIZE);
    this.near = new ShadowMap(own, NEAR_SIZE);
    u.uShadowFar.value = this.far.texture;
    u.uShadowNear.value = this.near.texture;
    u.uShadowFarM.value = this.far.matrix;
    u.uShadowNearM.value = this.near.matrix;
    u.uGlow.value.set(...CITY_GLOW);

    this.light = daylight(weather.hour, weather.haze, weather.cloud);
    this.environment = this.relight(weather);
  }

  readonly ground: Mesh;
  readonly slabs: Mesh;

  /** Follows the time of day and the weather. Cheap when nothing has changed. */
  relight(w: Weather): Texture {
    const { u, gl } = this;
    this.wet = w.rain;
    u.uWeather.value.w = w.rain;
    const key = `${w.hour.toFixed(4)} ${w.haze} ${w.cloud}`;
    if (key === this.lightKey) return this.environment;
    this.lightKey = key;
    const d = daylight(w.hour, w.haze, w.cloud);
    this.light = d;
    u.uSun.value.set(...d.sun);
    u.uMoon.value.set(...d.moon);
    u.uLight.value.set(...d.light);
    u.uLightColor.value.set(...d.color);
    d.ambient.forEach((c, i) => u.uAmbient.value[i]!.set(...c));
    u.uLamps.value = d.lamps;
    u.uRooms.value.set(...d.rooms);
    u.uWeather.value.x = w.cloud;
    u.uWeather.value.y = w.haze;
    this.beams.visible = d.lamps > 0.01;
    this.sky.stars = Math.min(1, Math.max(0, (-d.sun[1] - 0.03) / 0.12)) * (1 - w.cloud);
    this.sky.disc = d.sun[1] > -0.03 ? 1 - w.cloud : 0;
    this.sky.bake();
    this.far.draw(gl, this.casters, d.light, 0, 40, 0, QUAY * 1.18, 150);
    this.nearX = Infinity;
    // The environment costs far more than the rest, and nobody sees a degree of difference in a reflection.
    const env = `${w.haze} ${w.cloud}`;
    if (this.envSun.distanceToSquared(u.uSun.value) > 0.0003 || env !== this.envKey) {
      this.envKey = env;
      this.envSun.copy(u.uSun.value);
      this.environment = this.sky.environment();
    }
    return this.environment;
  }

  /** After the WebGL context was lost: everything that had been drawn into textures is gone. */
  restore(w: Weather): void {
    this.lightKey = '';
    this.envKey = '';
    this.relight(w);
  }

  /** State of the zones: 0 idle, 1 wanted, 2 delivered. */
  setZone(i: number, state: number): void {
    if (this.zoneState[0]![i] === state) return;
    this.zoneState.forEach((a, k) => {
      a[i] = state;
      this.zoneParts[k]!.geometry.getAttribute('iState').needsUpdate = true;
    });
  }

  /** `t` is the time of the simulation; the traffic follows it backwards as well. */
  update(t: number, dt: number, x: number, y: number, z: number, windX: number, windZ: number): void {
    const { u, breeze } = this;
    u.uTime.value = t;
    breeze.value.x += (windX - breeze.value.x) * Math.min(1, dt * 0.8);
    breeze.value.y += (windZ - breeze.value.y) * Math.min(1, dt * 0.8);
    // Streets take a while to get wet and longer to dry.
    const wet = u.uWeather.value.z;
    u.uWeather.value.z = wet + (Math.min(1, this.wet * 2.5) - wet) * Math.min(1, dt * (this.wet > 0 ? 0.6 : 0.15));
    if (u.uWeather.value.z < 0.004) u.uWeather.value.z = 0;
    this.rain.visible = this.wet > 0;
    if (Number.isFinite(x + y + z) && !(Math.abs(x - this.nearX) < NEAR_STEP && Math.abs(y - this.nearY) < NEAR_STEP * 2 && Math.abs(z - this.nearZ) < NEAR_STEP)) {
      this.nearX = x;
      this.nearY = y;
      this.nearZ = z;
      this.near.draw(this.gl, this.casters, this.light.light, x, y * 0.5, z, NEAR_HALF, 150);
      u.uShadowTexel.value.set(this.far.texel, this.near.texel);
    }
  }

  /** Only what stands above the ground belongs into its mirror image, and nothing in there mirrors again. */
  beginMirror(width: number, height: number): void {
    const { u } = this;
    this.ground.visible = this.slabs.visible = false;
    this.raining = this.rain.visible;
    this.rain.visible = false;
    u.uCut.value = 0;
    u.uMirrorOn.value = 0;
    u.uViewport.value.set(0, 0, width, height);
  }

  endMirror(): void {
    this.ground.visible = this.slabs.visible = true;
    this.rain.visible = this.raining;
    this.u.uCut.value = -1000;
  }

  setWet(x: number): void {
    this.u.uWeather.value.z = x;
  }

  get wetness(): number {
    return this.u.uWeather.value.z;
  }

  /** The camera as the rain sees it. */
  setCameraVelocity(x: number, y: number, z: number): void {
    this.camVel.value.set(x, y, z);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.own.dispose();
  }
}
