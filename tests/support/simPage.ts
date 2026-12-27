import type { FirmwareImage } from '../../src/engine/firmware/compile.ts';
import type { SimCommand, SimNote } from '../../src/engine/sim/simHost.ts';
import { SimHost } from '../../src/engine/sim/simHost.ts';
import { RecordRing, TEL, TEL_STRIDE } from '../../src/engine/sim/telemetry.ts';
import type { DroneBuild } from '../../src/engine/workbench/build.ts';
import { CALM } from './flight.ts';
import { compileOk, nodeThread } from './nodeThread.ts';

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The host in real time, as the page drives it. */
export class Page {
  readonly notes: SimNote[] = [];
  readonly ring: RecordRing;
  readonly host: SimHost;

  constructor(build: DroneBuild, image: FirmwareImage) {
    const buffers = RecordRing.allocate(TEL_STRIDE, 8192, true);
    this.ring = new RecordRing(TEL_STRIDE, 8192, buffers);
    this.host = new SimHost({ spawnFirmware: nodeThread, post: (n) => this.notes.push(n) });
    this.send({ type: 'start', setup: { build, image, scene: { kind: 'bench', rig: 'tether' }, seed: 2, wind: CALM, records: { buffers, capacity: 8192 } } });
  }

  send(c: SimCommand): void {
    this.host.receive(c);
  }

  get rec(): Float32Array {
    const o = this.ring.offset(this.ring.count - 1);
    return this.ring.data.slice(o, o + TEL_STRIDE);
  }

  count(ok: (n: SimNote) => boolean): number {
    return this.notes.filter(ok).length;
  }

  /** The flight controller runs. */
  readonly running = (): boolean => this.ring.count > 0 && this.rec[TEL.phase] === 2;

  async until(what: string, ok: () => boolean, ms = 8000): Promise<void> {
    const end = performance.now() + ms;
    while (!ok()) {
      if (performance.now() > end) throw new Error(`Waited in vain for: ${what}\n${JSON.stringify(this.notes.slice(-6))}`);
      await sleep(5);
    }
  }
}

const pages: Page[] = [];
/** A bench with the drone on the 3-axis stand and `source` flashed. */
export const openPage = async (source: string, build: DroneBuild): Promise<Page> => {
  const p = new Page(build, await compileOk(source));
  pages.push(p);
  return p;
};
export const closePages = (): void => {
  for (const p of pages.splice(0)) p.host.stop();
};
