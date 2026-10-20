import { PitchDetector } from './PitchDetector';
import type { FromWorker, ToWorker } from './protocol';

let det: PitchDetector | null = null;
let sampleRate = 48000;
let base: number | null = null;
let consumed = 0;
let latency = 0.04;
let lastPost = 0;

const post = (m: FromWorker) => (self as unknown as Worker).postMessage(m);

function onAudio(samples: Float32Array, time: number) {
  if (!det) return;
  const expectedBase = time - consumed / sampleRate;
  // pierwsza paczka albo utracone próbki → ponowna synchronizacja zegara
  if (base === null || Math.abs(expectedBase - base) > 0.05) base = expectedBase;
  const frames = det.process(samples);
  consumed += samples.length;
  for (const f of frames) {
    const shift = base - latency;
    const t = f.time + shift;
    // ramki bez zdarzeń wysyłamy co ~30 ms (podgląd poziomu i aktywnych klawiszy)
    if (!f.events.length && t - lastPost < 0.03) continue;
    lastPost = t;
    post({
      type: 'frame',
      time: t,
      active: f.active,
      levelDb: f.levelDb,
      events: f.events.map((e) => ({ ...e, time: e.time + shift })),
      pitch: f.pitch,
    });
  }
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  try {
    switch (msg.type) {
      case 'init':
        sampleRate = msg.sampleRate;
        latency = msg.latency;
        det = new PitchDetector({ sampleRate, a4: msg.a4, sensitivity: msg.sensitivity });
        base = null;
        consumed = 0;
        if (msg.port) {
          msg.port.onmessage = (ev: MessageEvent<{ samples: Float32Array; time: number }>) => onAudio(ev.data.samples, ev.data.time);
        }
        post({ type: 'ready' });
        break;
      case 'audio':
        onAudio(msg.samples, msg.time);
        break;
      case 'expected':
        det?.setExpected(msg.midis, msg.strikes);
        break;
      case 'config':
        if (msg.a4 !== undefined) det?.setA4(msg.a4);
        if (msg.sensitivity !== undefined) det?.setSensitivity(msg.sensitivity);
        if (msg.latency !== undefined) latency = msg.latency;
        break;
      case 'reset':
        det?.reset();
        break;
    }
  } catch (err) {
    post({ type: 'error', message: String(err) });
  }
};
