import { describe, expect, it } from 'vitest';
import { PitchDetector } from '../src/audio/PitchDetector';
import { ExerciseEngine, type PlayMode } from '../src/engine/ExerciseEngine';
import { parseSong } from '../src/music/song';
import type { SongDef } from '../src/music/types';

/**
 * Pianino cyfrowe przez mikrofon telefonu: widmo zmierzone na nagraniu diagnostycznym (Roland FP-10, iPhone 14 na
 * pulpicie, E3): 7. alikwot tak silny jak ton podstawowy, 5. i 6. tylko 5–6 dB słabsze, składowa oktawę niżej −10 dB,
 * bardzo cichy sygnał (nuty ok. −55 dBFS, tło −80 dBFS). Przed poprawką detektor zgłaszał alikwoty (D6, Gis5, E4…)
 * przed samą nutą basu, a tryb „czekaj na mnie” liczył je jako błędy — ok. 45 na 26 nut.
 */
const SR = 48000;
const PARTIAL_DB = [0, -9, -9, -13, -6, -5, 0, -34, -25, -21, -22, -27];
const SUB_DB = -10;

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Nuty jak z FP-10 przez telefon: `notes` — [midi, początek s, długość s]. */
function renderFp10(notes: [number, number, number][], level = -62): Float32Array {
  const end = Math.max(...notes.map(([, t, d]) => t + d)) + 1;
  const out = new Float32Array(Math.ceil(end * SR));
  const rand = rng(7);
  const amp0 = Math.pow(10, level / 20) * 0.9;
  for (const [midi, t0, dur] of notes) {
    const f0 = 440 * Math.pow(2, (midi - 69) / 12);
    const comps: [number, number, number][] = PARTIAL_DB.map((db, i) => {
      const k = i + 1;
      return [k * f0 * Math.sqrt(1 + 0.0002 * k * k), Math.pow(10, db / 20), 1.6 / (1 + 0.25 * i)];
    });
    comps.push([f0 / 2, Math.pow(10, SUB_DB / 20), 0.5]);
    const i0 = Math.round(t0 * SR);
    const iOff = Math.round((t0 + dur) * SR);
    for (const [f, a, tau] of comps) {
      const w = (2 * Math.PI * f) / SR;
      const ph = rand() * 2 * Math.PI;
      let env = a * amp0;
      const dec = Math.exp(-1 / (tau * SR));
      const decOff = Math.exp(-1 / (0.08 * SR));
      for (let i = i0; i < Math.min(out.length, iOff + SR * 0.6); i++) {
        const t = i - i0;
        const att = t < SR * 0.004 ? t / (SR * 0.004) : 1;
        // głośny atak i szybki spadek o ok. 8 dB w pierwszych 100 ms (jak na nagraniu), potem wolne wybrzmiewanie
        const burst = 0.4 + 0.6 * Math.exp(-t / (SR * 0.04));
        out[i] += env * att * burst * Math.sin(w * t + ph);
        env *= i < iOff ? dec : decOff;
      }
    }
  }
  // tło jak w pokoju z nagrania: dudnienie basu (−6 dB na oktawę, pasmo 40–80 Hz najgłośniejsze) i szum −85 dBFS
  const noise = rng(3);
  const gw = Math.pow(10, -85 / 20) * 1.7;
  const gb = Math.pow(10, -66 / 20) * 0.08;
  let brown = 0;
  for (let i = 0; i < out.length; i++) {
    const wv = noise() * 2 - 1;
    brown = brown * 0.996 + wv;
    out[i] += wv * gw + brown * gb;
  }
  return out;
}

/** Jak aplikacja: silnik ćwiczeń podpowiada detektorowi nuty, zdarzenia z mikrofonu wracają do silnika. */
function practice(def: SongDef, sig: Float32Array, mode: PlayMode, sensitivity: number) {
  const song = parseSong(def).song;
  const engine = new ExerciseEngine(song, { hands: 'L', mode, tempo: 1, countIn: false });
  engine.start(0);
  const det = new PitchDetector({ sampleRate: SR, sensitivity });
  const ons: number[] = [];
  for (let i = 0; i + 512 <= sig.length; i += 512) {
    const now = (i + 512) / SR;
    engine.update(now);
    det.setExpected(engine.expectedAt(now), engine.strikesAt(now));
    for (const f of det.process(sig.subarray(i, i + 512))) {
      for (const e of f.events) {
        if (e.type !== 'on') continue;
        ons.push(e.midi);
        engine.noteOn(e.midi, e.time);
      }
    }
  }
  engine.update(sig.length / SR + 1);
  const inScore = new Set(engine.notes.map((n) => n.midi));
  return { stats: engine.stats, foreign: ons.filter((m) => !inScore.has(m)) };
}

const LEFT = 'E3q D3q C3q D3q | E3q E3q E3h | D3q D3q D3h | E3q G3q G3h |';
const def: SongDef = { id: 't-fp10', title: 't', composer: 'x', level: 1, category: 'ćwiczenie', bpm: 90, timeSig: [4, 4], keySig: 0, keyName: 'C', L: LEFT };
const MIDI = [52, 50, 48, 50, 52, 52, 52, 50, 50, 50, 52, 55, 55];

/** Uczeń gra co 0,7 s, legato (klawisz puszczany tuż przed następnym). */
function performance(midis: number[], step = 0.7): [number, number, number][] {
  return midis.map((m, i) => [m, 0.6 + i * step, step - 0.04]);
}

describe('pianino cyfrowe przez mikrofon telefonu — alikwoty basu nie są błędami', () => {
  for (const sensitivity of [0.15, 0.5]) {
    it(`czekaj na mnie, czułość ${sensitivity}`, () => {
      const r = practice(def, renderFp10(performance(MIDI)), 'wait', sensitivity);
      expect(r.stats.hits).toBe(MIDI.length);
      expect(r.stats.wrong).toBeLessThanOrEqual(1);
      // klawisze spoza nut nie zapalają się na klawiaturze
      expect(r.foreign.length).toBeLessThanOrEqual(1);
    });
  }

  it('prawdziwa pomyłka zostaje błędem: F3 zamiast E3, A3 zamiast G3', () => {
    // E3 D3 C3 D3 | F3 (pomyłka) E3 E3 E3 | … ; A3 przed drugim G3
    const played = [52, 50, 48, 50, 53, 52, 52, 52, 50, 50, 50, 52, 55, 57, 55];
    const r = practice(def, renderFp10(performance(played, 0.8)), 'wait', 0.5);
    expect(r.stats.hits).toBe(MIDI.length);
    expect(r.stats.wrong).toBe(2);
  });
});
