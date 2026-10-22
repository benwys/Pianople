import { DiagRecorder } from './diag';
import { PitchDetector } from './PitchDetector';
import type { FromWorker, ToWorker } from './protocol';

let det: PitchDetector | null = null;
let sampleRate = 48000;
let base: number | null = null;
let consumed = 0;
let latency = 0.04;
let lastPost = 0;
let a4 = 440;
let sensitivity = 0.5;
let expected: number[] = [];
let strikes: number[] = [];
let rec: DiagRecorder | null = null;
let inPort: MessagePort | null = null;

const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

function fresh(): void {
  // zanim detektor zmierzy kliknięcia, opóźnienie głośnik → mikrofon to ustawiona kompensacja
  det = new PitchDetector({ sampleRate, a4, sensitivity, clickDelay: latency });
  det.setExpected(expected, strikes);
  base = null;
  consumed = 0;
}

function finishDiag(): void {
  if (!rec) return;
  const { meta, samples } = rec.finish();
  rec = null;
  post({ type: 'diag', capture: meta, samples }, [samples.buffer]);
}

function onAudio(samples: Float32Array, time: number) {
  if (!det) return;
  const expectedBase = time - consumed / sampleRate;
  // pierwsza paczka albo utracone próbki → ponowna synchronizacja zegara
  if (base === null || Math.abs(expectedBase - base) > 0.05) base = expectedBase;
  if (rec && !rec.push(samples, base)) finishDiag();
  const frames = det.process(samples);
  consumed += samples.length;
  for (const c of det.takeClicks()) post({ type: 'click', when: c.at + base, delay: c.delay });
  for (const f of frames) {
    const shift = base - latency;
    const t = f.time + shift;
    const events = f.events.map((e) => ({ ...e, time: e.time + shift }));
    rec?.frame(t, events, f.levelDb);
    // ramki bez zdarzeń wysyłamy co ~30 ms (podgląd poziomu i aktywnych klawiszy)
    if (!f.events.length && t - lastPost < 0.03) continue;
    lastPost = t;
    post({ type: 'frame', time: t, active: f.active, levelDb: f.levelDb, events, pitch: f.pitch });
  }
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  try {
    switch (msg.type) {
      case 'init':
        sampleRate = msg.sampleRate;
        latency = msg.latency;
        a4 = msg.a4;
        sensitivity = msg.sensitivity;
        expected = [];
        strikes = [];
        // ponowne uruchomienie mikrofonu w trakcie nagrania: nagrywamy dalej z nowym detektorem; inna częstotliwość
        // próbkowania nie zmieści się w jednym pliku WAV — wtedy nagranie się kończy
        if (rec && rec.sampleRate !== sampleRate) finishDiag();
        fresh();
        rec?.reset({ a4, sensitivity, latency });
        inPort?.close();
        inPort = msg.port ?? null;
        if (msg.port) {
          msg.port.onmessage = (ev: MessageEvent<{ samples: Float32Array; time: number }>) => onAudio(ev.data.samples, ev.data.time);
        }
        post({ type: 'ready' });
        break;
      case 'audio':
        onAudio(msg.samples, msg.time);
        break;
      case 'expected':
        expected = msg.midis;
        strikes = msg.strikes;
        det?.setExpected(msg.midis, msg.strikes);
        rec?.expected(msg.midis, msg.strikes);
        break;
      case 'config':
        if (msg.a4 !== undefined) {
          a4 = msg.a4;
          det?.setA4(msg.a4);
        }
        if (msg.sensitivity !== undefined) {
          sensitivity = msg.sensitivity;
          det?.setSensitivity(msg.sensitivity);
        }
        if (msg.latency !== undefined) {
          latency = msg.latency;
          det?.setClickDelay(msg.latency);
        }
        rec?.config({ a4: msg.a4, sensitivity: msg.sensitivity, latency: msg.latency });
        break;
      case 'reset':
        det?.reset();
        break;
      case 'click':
        // przed pierwszą paczką próbek zegar detektora nie jest jeszcze związany z zegarem AudioContext
        if (det && base !== null) det.addClick(msg.when - base, msg.freq);
        break;
      case 'diag-start':
        finishDiag();
        if (!det) break;
        fresh();
        rec = new DiagRecorder(sampleRate, msg.maxSeconds, { a4, sensitivity, latency }, { midis: expected, strikes });
        break;
      case 'diag-stop':
        if (rec) finishDiag();
        else post({ type: 'diag', capture: emptyMeta(), samples: new Int16Array(0) });
        break;
    }
  } catch (err) {
    post({ type: 'error', message: String(err) });
  }
};

function emptyMeta() {
  return new DiagRecorder(sampleRate, 1, { a4, sensitivity, latency }, { midis: expected, strikes }).finish().meta;
}
