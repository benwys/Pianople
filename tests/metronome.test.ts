import { describe, expect, it } from 'vitest';
import { PitchDetector, type DetectorEvent } from '../src/audio/PitchDetector';
import { ExerciseEngine } from '../src/engine/ExerciseEngine';
import { parseSong } from '../src/music/song';
import type { SongDef } from '../src/music/types';
import { addClicks, renderFp10, SR } from './helpers/fp10';

/**
 * Metronom aplikacji przez głośnik telefonu: mikrofon słyszy każde kliknięcie (nagrania z iPhone'a 14: 80 ms po
 * zaplanowaniu, w paśmie kliknięcia ok. 36 dB ponad tło). Przed poprawką transjent kliknięcia „zabierał” czas uderzenia
 * niskim dźwiękom (widocznym dopiero w długim oknie): bas zagrany 150 ms przed kliknięciem dostawał czas kliknięcia,
 * a często w ogóle się nie włączał (wzrost alikwotów liczony od kliknięcia), a kliknięcie 1175 Hz — 3. alikwot G4 —
 * włączało G4 nad wybrzmiewającym akordem C na końcu ćwiczenia.
 */
const def: SongDef = {
  id: 't-oktawy',
  title: 't',
  composer: 'x',
  level: 1,
  category: 'ćwiczenie',
  bpm: 80,
  timeSig: [4, 4],
  keySig: 0,
  keyName: 'C',
  R: 'C4q D4q E4q F4q | G4w | G4q F4q E4q D4q | C4w |',
  L: 'C3q D3q E3q F3q | G3w | G3q F3q E3q D3q | C3w |',
};

const DELAY = 0.08;

/**
 * Uczeń gra oktawy `early` s przed kliknięciem, które słyszy; metronom klika od dwóch taktów przed nutami do dwóch po
 * nich. Mikrofon dostaje i kliknięcia, i pianino `DELAY` s później względem zegara aplikacji.
 */
function exercise(early: number, clickGuess: number, informed = true) {
  const song = parseSong(def).song;
  const engine = new ExerciseEngine(song, { hands: 'both', mode: 'tempo', tempo: 1, countIn: false });
  const lead = 2 * song.barLength * engine.secondsPerBeat;
  engine.start(lead);
  const played: [number, number, number][] = engine.notes.map((n) => [
    n.midi,
    engine.beatToTime(n.start) + DELAY - early,
    n.dur * engine.secondsPerBeat - 0.05,
  ]);
  const clicks: { when: number; accent: boolean }[] = [];
  for (let b = -2 * song.barLength; b < song.totalBeats + 2 * song.barLength; b++) clicks.push({ when: engine.beatToTime(b), accent: b % song.barLength === 0 });
  const end = clicks[clicks.length - 1].when + 1;
  const sig = renderFp10(played, -62, end);
  addClicks(sig, clicks, DELAY);

  // jak worker: kliknięcia trafiają do detektora przy planowaniu (z wyprzedzeniem), zdarzenia — o kompensację wcześniej
  const det = new PitchDetector({ sampleRate: SR, sensitivity: 0.4, clickDelay: clickGuess });
  const events: DetectorEvent[] = [];
  let ci = 0;
  for (let i = 0; i + 512 <= sig.length; i += 512) {
    const now = (i + 512) / SR;
    while (informed && ci < clicks.length && clicks[ci].when - 0.1 <= now) det.addClick(clicks[ci].when, clicks[ci].accent ? 1760 : 1175), ci++;
    engine.update(now);
    det.setExpected(engine.expectedAt(now), engine.strikesAt(now));
    for (const f of det.process(sig.subarray(i, i + 512))) {
      for (const e of f.events) {
        const ev = { ...e, time: e.time - DELAY };
        events.push(ev);
        if (e.type === 'on') engine.noteOn(ev.midi, ev.time);
      }
    }
  }
  engine.update(end + 1);
  const errors = engine.notes.map((n) => engine.marks.get(n.id)!.error ?? NaN);
  const lastStart = Math.max(...played.map(([, t]) => t)) - DELAY;
  return { engine, errors, latency: det.clickLatency, after: events.filter((e) => e.type === 'on' && e.time > lastStart + 0.3) };
}

describe('metronom słyszany przez mikrofon telefonu', () => {
  it('oktawy zagrane przed kliknięciem: wszystkie trafione, z prawdziwym czasem, bez fałszywych dźwięków', () => {
    const r = exercise(0.15, DELAY);
    expect(r.engine.stats.hits).toBe(r.engine.notes.length);
    expect(r.engine.stats.wrong).toBe(0);
    // czas uderzenia z dźwięku, nie z kliknięcia (dla obu rąk, także basu w długim oknie)
    for (const e of r.errors) expect(Math.abs(e + 0.15)).toBeLessThanOrEqual(0.03);
    // akord C wybrzmiewa pod kliknięciami — 1175 Hz to 3. alikwot G4, ale G4 się nie włącza
    expect(r.after).toEqual([]);
  });

  it('detektor sam mierzy opóźnienie głośnik → mikrofon, nawet gdy ustawienie jest złe', () => {
    const r = exercise(0.05, 0.13);
    expect(r.latency).not.toBeNull();
    expect(r.latency!.count).toBeGreaterThanOrEqual(5);
    expect(Math.abs(r.latency!.delay - DELAY)).toBeLessThanOrEqual(0.006);
    expect(r.engine.stats.hits).toBe(r.engine.notes.length);
  });
});
