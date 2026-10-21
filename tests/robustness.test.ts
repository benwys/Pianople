import { describe, expect, it } from 'vitest';
import { PitchDetector } from '../src/audio/PitchDetector';
import { getSongDef } from '../src/data/songs';
import { ExerciseEngine } from '../src/engine/ExerciseEngine';
import { parseSong } from '../src/music/song';
import { loadWav } from './helpers/wav';

/**
 * Prawdziwe próbki fortepianu zamiast syntezy: Menuet G-dur (BWV Anh. 114, obie ręce), pierwsze 24 s,
 * wyrenderowany bankiem Salamander Grand Piano (Alexander Holm, CC BY 3.0; tests/fixtures/README.md).
 * Syntetyczne pianino ma idealnie ostre uderzenia i nie pokazuje, jak detektor radzi sobie z szumem tła —
 * stara wersja przy SNR 20 dB gubiła tu większość nut (pomiary na nagraniach: docs/ewaluacja.md).
 */
/** Różowy szum o zadanym SNR (RMS) — jak wentylator albo ulica za oknem. */
function withNoise(sig: Float32Array, snr: number): Float32Array {
  let e = 0;
  for (const x of sig) e += x * x;
  const g = (Math.sqrt(e / sig.length) * Math.pow(10, -snr / 20)) / 0.427;
  let seed = 9;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  const out = sig.slice();
  for (let i = 0; i < out.length; i++) {
    const w = ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    out[i] += (b0 + b1 + b2 + w * 0.1848) * g * 0.25;
  }
  return out;
}

function practice(sig: Float32Array, sr: number) {
  const song = parseSong(getSongDef('menuet-g')!).song;
  const engine = new ExerciseEngine(song, { hands: 'both', mode: 'tempo', tempo: 1, countIn: false });
  // nagranie zaczyna się pół ćwierćnuty przed pierwszą nutą
  engine.start(0);
  const shift = engine.beatToTime(0) - 0.5 * engine.secondsPerBeat;
  const det = new PitchDetector({ sampleRate: sr });
  const end = sig.length / sr;
  let wrong = 0;
  for (let i = 0; i + 256 <= sig.length; i += 256) {
    const now = i / sr + shift;
    det.setExpected(engine.expectedAt(now), engine.strikesAt(now));
    for (const f of det.process(sig.subarray(i, i + 256))) {
      for (const e of f.events) if (e.type === 'on' && engine.noteOn(e.midi, e.time + shift).kind === 'wrong') wrong++;
    }
    engine.update(now);
  }
  const inside = song.notes.filter((n) => engine.beatToTime(n.start) - shift < end - 0.5);
  const hits = inside.filter((n) => engine.marks.get(n.id)!.state === 'hit').length;
  return { hits, total: inside.length, wrong };
}

describe('nagranie fortepianu (próbki) z szumem tła — ćwiczenie w tempie', () => {
  const { sr, data } = loadWav(new URL('./fixtures/menuet-g-salamander.wav', import.meta.url));
  for (const [label, snr, minHits] of [
    // progi nieco poniżej obecnych wyników (94/94, 93/94, 92/94); stara wersja: 92, 82 i 15 na 94
    ['bez szumu', Infinity, 0.95],
    ['SNR 20 dB', 20, 0.92],
    ['SNR 12 dB', 12, 0.88],
  ] as const) {
    it(label, () => {
      const r = practice(Number.isFinite(snr) ? withNoise(data, snr) : data, sr);
      console.log(`${label}: trafione ${r.hits}/${r.total}, błędne ${r.wrong}`);
      expect(r.hits / r.total).toBeGreaterThanOrEqual(minHits);
      expect(r.wrong).toBeLessThanOrEqual(Math.ceil(r.total * 0.08));
    });
  }
});
