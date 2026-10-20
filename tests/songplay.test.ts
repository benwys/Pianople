import { describe, expect, it } from 'vitest';
import { PitchDetector, type DetectorEvent } from '../src/audio/PitchDetector';
import { getSongDef } from '../src/data/songs';
import { ExerciseEngine } from '../src/engine/ExerciseEngine';
import { parseSong } from '../src/music/song';
import { render, type RenderOptions } from './pianoSynth';

const SR = 48000;

/** Odpowiednik „Pokazu” offline: syntetyczne wykonanie utworu → detektor → silnik ćwiczeń w tempie. */
function perform(id: string, o: RenderOptions) {
  const song = parseSong(getSongDef(id)!).song;
  const engine = new ExerciseEngine(song, { hands: 'both', mode: 'tempo', tempo: 1, countIn: false });
  engine.start(0);
  const t0 = engine.beatToTime(0);
  const spb = engine.secondsPerBeat;
  const sig = render(
    song.notes.map((n) => ({ midi: n.midi, start: t0 + n.start * spb, dur: Math.min(1.5, n.dur * spb * 0.92), vel: 0.72 })),
    { ...o, sampleRate: SR, tail: 1 },
  );
  const det = new PitchDetector({ sampleRate: SR });
  const wrong: string[] = [];
  const chunk = 512;
  for (let i = 0; i + chunk <= sig.length; i += chunk) {
    const now = i / SR;
    det.setExpected(engine.expectedAt(now), engine.strikesAt(now));
    for (const f of det.process(sig.subarray(i, i + chunk))) {
      for (const e of f.events as DetectorEvent[]) {
        if (e.type !== 'on') continue;
        const fb = engine.noteOn(e.midi, e.time);
        if (fb.kind === 'wrong') wrong.push(`${e.midi}@${engine.timeToBeat(e.time).toFixed(2)}:${e.why}`);
      }
    }
    engine.update(now);
  }
  engine.update(sig.length / SR + 2);
  const r = engine.result();
  const byId = new Map(song.notes.map((n) => [n.id, n]));
  const missed = [...engine.marks.entries()].filter(([, m]) => m.state === 'missed').map(([id]) => `${byId.get(id)!.midi}@${byId.get(id)!.start}`);
  if (missed.length) console.log(`  brak (${id}): ${missed.slice(0, 16).join(' ')}`);
  console.log(`${id}${o.harmonic ? ' (harmoniczne)' : ''}: trafione ${r.hits}/${r.total}, idealnie ${r.perfect}, błędne ${r.wrong}, skuteczność ${Math.round(r.accuracy * 100)}% ${wrong.slice(0, 12).join(' ')}`);
  return r;
}

describe('symulowane wykonanie utworów (detektor + silnik)', () => {
  for (const id of ['oda-do-radosci', 'sto-lat', 'jingle-bells', 'cicha-noc']) {
    // progi nieco poniżej obecnych wyników — test pilnuje regresji detektora
    it(`${id} — syntezator harmoniczny (jak „Pokaz”)`, () => {
      const r = perform(id, { harmonic: true });
      expect(r.hits / r.total).toBeGreaterThanOrEqual(0.9);
      expect(r.wrong).toBeLessThanOrEqual(Math.ceil(r.total * 0.06));
    });
    it(`${id} — pianino z pogłosem i szumem`, () => {
      const r = perform(id, { noiseDb: -52, reverb: 0.25, highpass: 120 });
      expect(r.hits / r.total).toBeGreaterThanOrEqual(0.8);
      expect(r.wrong).toBeLessThanOrEqual(Math.ceil(r.total * 0.14));
    });
  }
});
