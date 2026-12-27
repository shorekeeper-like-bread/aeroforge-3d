import type { FirmwareRequest } from './workerCore.ts';
import { serveFirmware } from './workerCore.ts';

/** Browser entry of the firmware thread. */
const post = self.postMessage.bind(self) as (message: unknown, transfer?: Transferable[]) => void;

serveFirmware({
  post: (note, transfer) => (transfer ? post(note, transfer) : post(note)),
  listen: (fn) => {
    self.onmessage = (e: MessageEvent<FirmwareRequest>) => fn(e.data);
  },
});
