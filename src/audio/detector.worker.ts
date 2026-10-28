import { DetectorHost } from './detectorHost';
import type { ToWorker } from './protocol';

/** Worker detektora: wiadomości z wątku głównego i paczki próbek z workletu trafiają do `DetectorHost`. */
const scope = self as unknown as Worker;
const host = new DetectorHost((m, transfer = []) => scope.postMessage(m, transfer), { now: () => performance.now() });
let inPort: MessagePort | null = null;

scope.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  if (msg.type === 'init') {
    inPort?.close();
    inPort = msg.port ?? null;
    const port = inPort;
    if (port) {
      port.onmessage = (ev: MessageEvent<{ samples: Float32Array; time: number }>) => {
        const { samples, time } = ev.data;
        host.audio(samples, time);
        // bufor wraca do puli workletu — wątek audio nie alokuje co paczkę
        port.postMessage({ recycle: samples }, [samples.buffer]);
      };
    }
  }
  host.handle(msg);
};
