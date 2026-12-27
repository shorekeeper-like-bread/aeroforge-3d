import type { MissionInfo } from '../../src/engine/firmware/hardwareInfo.ts';
import { NO_MISSION, describeHardware } from '../../src/engine/firmware/hardwareInfo.ts';
import { DirectLink } from '../../src/engine/firmware/link.ts';
import type { FirmwareModule } from '../../src/engine/firmware/runtime.ts';
import { compileDrone } from '../../src/engine/physics/droneModel.ts';
import type { WindSettings } from '../../src/engine/physics/urbanWind.ts';
import type { RigMode } from '../../src/engine/physics/testRig.ts';
import { CollisionWorld } from '../../src/engine/physics/world.ts';
import type { SimEvent } from '../../src/engine/sim/simSession.ts';
import { DT, SimSession } from '../../src/engine/sim/simSession.ts';
import type { DroneBuild } from '../../src/engine/workbench/build.ts';

export const CALM: WindSettings = { speed: 0, fromDeg: 0, turbulence: 0 };

export interface FlightOptions {
  build: DroneBuild;
  /** Called on every boot, like the evaluation of a module. */
  firmware: () => FirmwareModule;
  world?: CollisionWorld;
  wind?: WindSettings;
  seed?: number;
  mission?: MissionInfo;
  home?: { x: number; y: number; z: number };
  rig?: RigMode;
}

export class Flight {
  readonly session: SimSession;
  readonly link: DirectLink;
  readonly events: SimEvent[] = [];
  readonly logs: string[] = [];
  readonly warnings: string[] = [];

  constructor(o: FlightOptions) {
    const mission = o.mission ?? NO_MISSION;
    this.link = new DirectLink(o.firmware, describeHardware(compileDrone(o.build), mission), {
      log: (t) => this.logs.push(t), warn: (t) => this.warnings.push(t), plotName: () => {},
    });
    this.session = new SimSession({
      build: o.build, world: o.world ?? new CollisionWorld(), home: o.home ?? { x: 0, y: 0, z: 0 }, mission,
      seed: o.seed ?? 1, wind: o.wind ?? CALM, link: this.link, ...(o.rig && { rig: o.rig }),
    });
    this.session.onEvent = (e) => this.events.push(e);
  }

  run(seconds: number, each?: (s: SimSession) => void): this {
    const n = Math.round(seconds / DT);
    for (let i = 0; i < n; i++) {
      const r = this.session.advance();
      if (r) throw new Error('A direct link must answer synchronously');
      each?.(this.session);
    }
    return this;
  }

  /** Waits for the boot and flips the arm switch. */
  arm(): this {
    this.run(1.2);
    this.session.sticks.arm = true;
    return this.run(0.05);
  }
}

/** Autonomy firmware from a mission function. */
export const mission = (step: NonNullable<FirmwareModule['missionLoop']>, init?: FirmwareModule['init']) => (): FirmwareModule =>
  init ? { init, missionLoop: step } : { missionLoop: step };
