import type { SimCommand, SimNote, SimSetup } from './simHost.ts';
import { RecordRing, SCAN_HZ, SCAN_STRIDE, TEL_HZ, TEL_SECONDS, TEL_STRIDE } from './telemetry.ts';

/** Time the simulation gets to end its firmware thread by itself. */
const FAREWELL_MS = 500;

/** Shared memory needs a cross-origin isolated page. Everything also works without, a little slower. */
export const canShare = (): boolean => typeof SharedArrayBuffer !== 'undefined' && globalThis.crossOriginIsolated;

/** The main thread's end of a running simulation. One client, one worker, one flight record. */
export class SimClient {
  readonly ring: RecordRing;
  /** LiDAR hit points; null outside the city. */
  readonly scans: RecordRing | null;
  readonly shared: boolean;
  private readonly worker: Worker;
  private readonly onNote: (note: SimNote) => void;
  private closed = false;

  constructor(setup: Omit<SimSetup, 'records' | 'scans'>, onNote: (note: SimNote) => void, shared = canShare()) {
    this.onNote = onNote;
    this.shared = shared;
    const capacity = TEL_HZ * TEL_SECONDS;
    const buffers = RecordRing.allocate(TEL_STRIDE, capacity, shared);
    this.ring = new RecordRing(TEL_STRIDE, capacity, buffers);
    const room = TEL_SECONDS * SCAN_HZ + 4;
    const points = setup.scene.kind === 'city' ? RecordRing.allocate(SCAN_STRIDE, room, shared) : null;
    this.scans = points && new RecordRing(SCAN_STRIDE, room, points);
    this.worker = new Worker(new URL('./simWorker.ts', import.meta.url), { type: 'module', name: 'aeroforge-simulation' });
    this.worker.onmessage = (e: MessageEvent<SimNote>) => this.receive(e.data);
    this.worker.onerror = (e) => {
      e.preventDefault();
      this.receive({ type: 'broken', message: e.message || 'The simulation thread could not be loaded.' });
    };
    this.send({ type: 'start', setup: { ...setup, records: shared ? { buffers, capacity } : null, scans: shared && points ? { buffers: points, capacity: room } : null } });
  }

  private receive(note: SimNote): void {
    if (this.closed) return;
    if (note.type === 'records') {
      const { ring } = this;
      for (let i = 0; i < note.data.length; i += TEL_STRIDE) {
        ring.data.set(note.data.subarray(i, i + TEL_STRIDE), ring.offset(ring.count));
        ring.commit();
      }
    } else if (note.type === 'scan') {
      const { scans } = this;
      if (!scans) return;
      scans.data.set(note.data, scans.offset(scans.count));
      scans.commit();
    } else this.onNote(note);
  }

  send(command: SimCommand): void {
    if (!this.closed) this.worker.postMessage(command);
  }

  dispose(): void {
    if (this.closed) return;
    this.send({ type: 'stop' });
    this.closed = true;
    // `stop` takes the firmware thread down with it. If the simulation itself hangs, this ends both.
    setTimeout(() => this.worker.terminate(), FAREWELL_MS);
  }
}
