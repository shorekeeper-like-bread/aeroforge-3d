import { parentPort } from 'node:worker_threads';
import { serveFirmware } from '../../src/engine/firmware/workerCore.ts';
import type { FirmwareRequest } from '../../src/engine/firmware/workerCore.ts';

/** The product's firmware thread on Node: same code, other doorbell. */
const port = parentPort!;
serveFirmware({
  post: (note, transfer) => port.postMessage(note, transfer ?? []),
  listen: (fn) => port.on('message', (r: FirmwareRequest) => fn(r)),
});
