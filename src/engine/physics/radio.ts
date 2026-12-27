import type { AntennaSpec, RxSpec, VtxSpec } from '../catalog/types.ts';
import { getSpec } from '../catalog/registry.ts';
import { IN } from '../firmware/fcFrame.ts';
import type { V3 } from '../math/index.ts';
import { clamp, len3 } from '../math/index.ts';
import { findPart } from '../workbench/build.ts';
import type { DroneModel } from './droneModel.ts';
import type { CollisionWorld } from './world.ts';

/** What the pilot's hands are doing. */
export interface Sticks {
  /** 0 to 1. */
  throttle: number;
  /** −1 to 1. */
  roll: number;
  pitch: number;
  yaw: number;
  aux1: number;
  aux2: number;
  aux3: number;
  aux4: number;
  arm: boolean;
}

export const neutralSticks = (): Sticks => ({ throttle: 0, roll: 0, pitch: 0, yaw: 0, aux1: 0, aux2: 0, aux3: 0, aux4: 0, arm: false });

const CHANNELS = 9;
const SLOTS = 32;
const FAILSAFE_S = 0.25;
const CHECK_PERIOD = 0.1;

/** Position of a stick or switch. A transmitter that sends nonsense counts as centred. */
const channel = (x: number, lo: number): number => (Number.isNaN(x) ? 0 : clamp(x, lo, 1));

/** Control link: delay, range, buildings in the way, and failsafe. */
export class RadioLink {
  rssi = 0;
  /** Picture quality of the video link, 0 to 1. */
  video = 0;
  /** Set from the fault panel. */
  jammed = false;
  /** Arm switch as received. The session decides whether the drone really arms. */
  armSwitch = false;

  private readonly world: CollisionWorld;
  private readonly pilot: V3;
  private readonly line = new Float64Array(SLOTS * CHANNELS);
  private at = 0;
  private silent = Infinity;
  private nextCheck = 0;
  private blocked = false;
  private model: DroneModel | null = null;
  private rx: RxSpec | null = null;
  private vtx: VtxSpec | null = null;
  private antenna: AntennaSpec | null = null;
  private powerMw = 0;

  /** `pilot` is the position of the transmitter and the goggles. */
  constructor(world: CollisionWorld, pilot: V3) {
    this.world = world;
    this.pilot = { ...pilot };
  }

  reset(): void {
    this.line.fill(0);
    this.silent = Infinity;
    this.nextCheck = 0;
    this.rssi = 0;
    this.armSwitch = false;
  }

  private refit(m: DroneModel): void {
    this.model = m;
    const rx = findPart(m.build, 'rx');
    const vtx = findPart(m.build, 'vtx');
    const antenna = findPart(m.build, 'antenna');
    this.rx = rx && m.circuit.devices.rx?.ok ? getSpec(rx.componentId, 'rx') : null;
    this.vtx = vtx && m.circuit.video.live ? getSpec(vtx.componentId, 'vtx') : null;
    this.antenna = antenna && m.circuit.video.antenna ? getSpec(antenna.componentId, 'antenna') : null;
    this.powerMw = vtx?.config.vtxPowerMw ?? 200;
  }

  /** Free-space path loss at 5.8 GHz against a −88 dBm receiver, with 15 dB for walls and 34 dB for a missing antenna. */
  private videoQuality(d: number): number {
    if (!this.vtx) return 0;
    const loss = 20 * Math.log10(Math.max(d, 1)) + 47.7;
    const margin = 10 * Math.log10(this.powerMw) + (this.antenna ? this.antenna.gainDbi : -34) + 3 - loss - (this.blocked ? 15 : 0) + 88;
    return clamp(margin / 16, 0, 1);
  }

  update(time: number, dt: number, m: DroneModel, pos: V3, sticks: Sticks, powered: boolean, out: Float64Array): void {
    if (m !== this.model) this.refit(m);
    if (time >= this.nextCheck) {
      this.nextCheck = time + CHECK_PERIOD - 1e-9;
      const { pilot } = this;
      const d = len3(pos.x - pilot.x, pos.y - pilot.y, pos.z - pilot.z);
      this.blocked = this.world.blocked(pilot.x, pilot.y, pilot.z, pos.x, pos.y, pos.z);
      this.rssi = this.rx && !this.jammed ? clamp(clamp(1 - d / this.rx.rangeM, 0, 1) - (this.blocked ? this.rx.obstructionLoss : 0), 0, 1) : 0;
      this.video = powered ? this.videoQuality(d) : 0;
    }
    const { line } = this;
    this.at = (this.at + 1) % SLOTS;
    let o = this.at * CHANNELS;
    line[o] = channel(sticks.throttle, 0);
    line[o + 1] = channel(sticks.roll, -1);
    line[o + 2] = channel(sticks.pitch, -1);
    line[o + 3] = channel(sticks.yaw, -1);
    line[o + 4] = channel(sticks.aux1, -1);
    line[o + 5] = channel(sticks.aux2, -1);
    line[o + 6] = channel(sticks.aux3, -1);
    line[o + 7] = channel(sticks.aux4, -1);
    line[o + 8] = sticks.arm ? 1 : 0;

    const alive = powered && this.rx !== null && this.rssi > 0.05;
    this.silent = alive ? 0 : this.silent + dt;
    if (alive) {
      const lag = Math.min(SLOTS - 1, Math.round(this.rx!.latencyMs / 1000 / dt));
      o = ((this.at - lag + SLOTS) % SLOTS) * CHANNELS;
      for (let i = 0; i < 4; i++) out[IN.rc + i] = line[o + i]!;
      for (let i = 0; i < 4; i++) out[IN.rcAux + i] = line[o + 4 + i]!;
    }
    out[IN.rcLink] = this.silent < FAILSAFE_S ? 1 : 0;
    out[IN.rcRssi] = alive ? this.rssi : 0;
    if (alive) this.armSwitch = line[o + 8]! > 0;
  }
}
