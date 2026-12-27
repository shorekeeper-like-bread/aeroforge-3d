import type { FirmwareNote } from '../firmware/workerCore.ts';
import type { FirmwareThread } from '../firmware/workerLink.ts';
import type { SimCommand } from './simHost.ts';
import { SimHost } from './simHost.ts';

/** Browser entry of the simulation thread. It owns the firmware threads. */
const spawnFirmware = (): FirmwareThread => {
  const worker = new Worker(new URL('../firmware/firmwareWorker.ts', import.meta.url), { type: 'module', name: 'aeroforge-firmware' });
  const thread: FirmwareThread = {
    post: (r, transfer) => worker.postMessage(r, transfer ?? []),
    terminate: () => worker.terminate(),
    onNote: () => {},
    onDeath: () => {},
  };
  worker.onmessage = (e: MessageEvent<FirmwareNote>) => thread.onNote(e.data);
  worker.onerror = (e) => {
    e.preventDefault();
    thread.onDeath(e.message || 'it could not be loaded.');
  };
  return thread;
};

const post = self.postMessage.bind(self) as (message: unknown, transfer: Transferable[]) => void;
const host = new SimHost({ post: (note, transfer) => post(note, transfer ?? []), spawnFirmware });
self.onmessage = (e: MessageEvent<SimCommand>) => host.receive(e.data);
