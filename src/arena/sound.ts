import { getSpec } from '../engine/catalog/registry.ts';
import type { DroneModel } from '../engine/physics/droneModel.ts';
import { TEL } from '../engine/sim/telemetry.ts';
import { findPart } from '../engine/workbench/build.ts';

const TAU = Math.PI * 2;
/** Time constant of all changes: fast enough for a throttle blip, slow enough not to crackle. */
const GLIDE_S = 0.03;

/** Motors and buzzer, made from the speed of the real rotors. One saw-tooth per propeller at its blade frequency. */
export class DroneSound {
  private readonly ctx = new AudioContext();
  private readonly out: GainNode;
  private readonly voices: { readonly osc: OscillatorNode; readonly gain: GainNode; readonly blades: number; readonly index: number }[] = [];
  private readonly beep: GainNode;

  constructor(model: DroneModel) {
    const { ctx } = this;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 2600;
    soft.connect(this.out).connect(ctx.destination);
    for (const site of model.sites) {
      if (!site.rotor) continue;
      const prop = findPart(model.build, `prop:${site.index + 1}`);
      const blades = prop ? getSpec(prop.componentId, 'prop').bladeCount : 2;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 0;
      gain.gain.value = 0;
      osc.connect(gain).connect(soft);
      osc.start();
      this.voices.push({ osc, gain, index: site.index, blades });
    }
    this.beep = ctx.createGain();
    this.beep.gain.value = 0;
    if (findPart(model.build, 'buzzer')) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 2700;
      osc.connect(this.beep).connect(this.out);
      osc.start();
    }
  }

  /** `speed` is the speed of time, 0 while the picture stands still. */
  update(rec: Float32Array, distance: number, speed: number): void {
    const { ctx, voices } = this;
    // Started by a click on the switch, but the browser may have put it to sleep since.
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime;
    this.out.gain.setTargetAtTime(speed > 0 ? 0.5 / (1 + (distance / 4) ** 2) + 0.02 : 0, t, GLIDE_S);
    for (const v of voices) {
      const turns = Math.abs(rec[TEL.rotor + v.index]!) / TAU;
      v.osc.frequency.setTargetAtTime(Math.min(9000, turns * v.blades * speed), t, GLIDE_S);
      v.gain.gain.setTargetAtTime(Math.min(0.3, (turns / 500) ** 2 * 0.35), t, GLIDE_S);
    }
    this.beep.gain.setTargetAtTime(rec[TEL.buzzer]! > 0.5 ? 0.08 : 0, t, 0.004);
  }

  silence(): void {
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, GLIDE_S);
  }

  dispose(): void {
    void this.ctx.close();
  }
}
