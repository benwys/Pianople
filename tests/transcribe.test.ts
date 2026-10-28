import { describe, expect, it } from 'vitest';
import { assignHands } from '../src/audio/transcribe/hands';
import { anchorRolls, notesToParsedMidi } from '../src/audio/transcribe/rhythm';
import { posteriorToNotes, type Posteriorgram, type TranscribedNote } from '../src/audio/transcribe/notes';
import { TUNED_NOTE_PARAMS } from '../src/audio/transcribe/params';
import { getSongDef } from '../src/data/songs';
import { midiToSongDef } from '../src/music/midiToSong';
import { parseSong } from '../src/music/song';

/**
 * „Wykonanie” utworu z biblioteki: tempo płynie o ±drift, uderzenia nierówne o ±jitter (s), akordy rozłożone
 * ręką — każdy kolejny dźwięk akordu 60–100% `roll` po poprzednim.
 */
function perform(id: string, opts: { drift?: number; jitter?: number; seed?: number; roll?: number } = {}) {
  const { song } = parseSong(getSongDef(id)!);
  let s = opts.seed ?? 1;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const spb = 60 / song.bpm;
  // czas uderzenia b: całka z lokalnego tempa (sinusoidalne zwolnienia i przyspieszenia)
  const time = (b: number) => b * spb + (opts.drift ?? 0) * spb * 4 * Math.sin(b / 6);
  const inChord = new Map<number, number>();
  const notes: TranscribedNote[] = song.notes.map((n) => {
    const k = Math.round(n.start * 1000);
    const idx = inChord.get(k) ?? 0;
    inChord.set(k, idx + 1);
    return {
      midi: n.midi,
      start: 0.5 + time(n.start) + (opts.jitter ?? 0) * rand() + idx * (opts.roll ?? 0) * (0.8 + 0.2 * rand()),
      end: 0.5 + time(n.start + n.dur) - 0.03,
      velocity: 0.6 + 0.2 * (n.hand === 'L' ? 1 : 0),
    };
  });
  return { song, notes };
}

/** Odsetek nut źródła, które po imporcie leżą w tym samym miejscu taktu (dopuszczalne przesunięcie o całe takty). */
function rhythmAgreement(id: string, notes: TranscribedNote[]) {
  const { song } = parseSong(getSongDef(id)!);
  const { midi, grid } = notesToParsedMidi(notes);
  const { def } = midiToSongDef(midi, { grid: 'auto' });
  const back = parseSong(def).song;
  const key = (midi: number, beat: number) => `${midi}@${Math.round(beat * 12)}`;
  let best = 0;
  for (let shift = -2 * back.barLength; shift <= 2 * back.barLength; shift += 0.5) {
    const have = new Set(back.notes.map((n) => key(n.midi, n.start + shift)));
    const ok = song.notes.filter((n) => have.has(key(n.midi, n.start))).length;
    best = Math.max(best, ok / song.notes.length);
  }
  return { agreement: best, grid, def };
}

describe('nagranie → zapis nut: tempo, metrum, tonacja, kwantyzacja', () => {
  const cases: [string, 3 | 4, string][] = [
    ['oda-do-radosci', 4, 'C-dur'],
    ['gwiazdka', 4, 'C-dur'],
    ['jingle-bells', 4, 'G-dur'],
    ['sto-lat', 3, 'C-dur'],
    ['menuet-g', 3, 'G-dur'],
  ];
  for (const [id, meter, key] of cases) {
    it(`${id}: równe tempo`, () => {
      const { notes } = perform(id);
      const r = rhythmAgreement(id, notes);
      expect(r.def.timeSig[0]).toBe(meter);
      expect(r.def.keyName).toBe(key);
      expect(Math.abs(r.def.bpm - getSongDef(id)!.bpm)).toBeLessThanOrEqual(2);
      expect(r.agreement).toBeGreaterThanOrEqual(0.97);
    });
    it(`${id}: rubato ±5% i nierówne uderzenia ±25 ms`, () => {
      const { notes } = perform(id, { drift: 0.05, jitter: 0.025, seed: 7 });
      const r = rhythmAgreement(id, notes);
      expect(r.def.timeSig[0]).toBe(meter);
      expect(r.agreement).toBeGreaterThanOrEqual(0.9);
    });
  }

  // rozłożone akordy (arpeggio ręką) nie mogą podwoić tempa ani rozbić akordu na szesnastki z łukami
  for (const id of ['oda-akordy', 'aniol-pasterzom', 'menuet-gmoll', 'czerny-821-01']) {
    it(`${id}: rozłożone akordy (50 ms między dźwiękami) — tempo i zapis bez zmian`, () => {
      const { notes } = perform(id, { drift: 0.05, roll: 0.05, seed: 11 });
      const r = rhythmAgreement(id, notes);
      expect(r.def.bpm / getSongDef(id)!.bpm).toBeGreaterThan(0.9);
      expect(r.def.bpm / getSongDef(id)!.bpm).toBeLessThan(1.1);
      expect(r.agreement).toBeGreaterThanOrEqual(0.85);
    });
  }

  it('szybkie biegniki (szesnastki 180 BPM) zostają w swoim tempie', () => {
    const notes: TranscribedNote[] = [];
    const spb = 60 / 180;
    for (let beat = 0; beat < 48; beat++) {
      notes.push({ midi: 48 + (beat % 2) * 7, start: 0.5 + beat * spb, end: 0.5 + (beat + 1) * spb, velocity: 0.8 });
      for (let s = 0; s < 4; s++) {
        const i = beat * 4 + s;
        notes.push({ midi: 72 + [0, 2, 4, 5, 7, 9, 11, 12][i % 8], start: 0.5 + (beat + s / 4) * spb, end: 0.5 + (beat + (s + 1) / 4) * spb - 0.01, velocity: 0.6 });
      }
    }
    const { midi } = notesToParsedMidi(notes);
    expect(Math.abs(midi.bpm - 180)).toBeLessThanOrEqual(4);
  });

  it('rozłożony akord dostaje początek pierwszego dźwięku, gama i dźwięki, które ucichły — nie', () => {
    const n = (midi: number, start: number, end: number): TranscribedNote => ({ midi, start, end, velocity: 0.7 });
    const rolled = anchorRolls([n(48, 1, 3), n(55, 1.04, 3), n(64, 1.09, 3), n(72, 1.14, 3)]);
    expect(rolled.map((x) => x.start)).toEqual([1, 1, 1, 1]);
    const scale = anchorRolls([n(60, 1, 1.5), n(62, 1.04, 1.5), n(64, 1.08, 1.5)]);
    expect(scale.map((x) => x.start)).toEqual([1, 1.04, 1.08]);
    const staccato = anchorRolls([n(48, 1, 1.03), n(55, 1.05, 2)]);
    expect(staccato.map((x) => x.start)).toEqual([1, 1.05]);
    // dźwięki uderzone razem mogą tworzyć sekundę
    expect(anchorRolls([n(60, 1, 2), n(62, 1.01, 2)]).map((x) => x.start)).toEqual([1, 1]);
  });

  it('nuty przed pierwszym mocnym uderzeniem trafiają do przedtaktu, a nie są ściskane', () => {
    const notes: TranscribedNote[] = [{ midi: 67, start: 0.25, end: 0.5, velocity: 0.6 }];
    for (let bar = 0; bar < 8; bar++) {
      notes.push({ midi: 48, start: 0.5 + bar * 2, end: 2.4 + bar * 2, velocity: 0.9 });
      for (let b = 0; b < 4; b++) notes.push({ midi: 72 + (b % 3), start: 0.5 + bar * 2 + b * 0.5, end: 0.95 + bar * 2 + b * 0.5, velocity: 0.6 });
    }
    const { def } = midiToSongDef(notesToParsedMidi(notes).midi, { grid: 'auto' });
    const song = parseSong(def).song;
    const g = song.notes.find((n) => n.midi === 67)!;
    const c = song.notes.filter((n) => n.midi === 48).map((n) => n.start);
    expect(c.every((b) => b % 4 === 0)).toBe(true);
    expect(c[0] - g.start).toBeCloseTo(0.5, 5);
  });
});

describe('podział na ręce', () => {
  for (const id of ['menuet-g', 'oda-akordy', 'preludium-c', 'kanon-pachelbel', 'dla-elizy', 'greensleeves', 'menuet-gmoll', 'sonatina-clementi']) {
    it(`${id}: ręce jak w nutach`, () => {
      const { song, notes } = perform(id);
      const hands = assignHands(notes);
      const agree = song.notes.filter((n, i) => hands[i] === n.hand).length / song.notes.length;
      const split = song.notes.filter((n) => (n.midi >= 60 ? 'R' : 'L') === n.hand).length / song.notes.length;
      console.log(`${id}: zgodność ${Math.round(agree * 100)}% (stały podział C4: ${Math.round(split * 100)}%)`);
      expect(agree).toBeGreaterThanOrEqual(Math.min(0.92, split - 0.03));
    });
  }
});

describe('posteriorgram → nuty', () => {
  function post(T: number, events: { k: number; t: number; len: number; on?: number }[]): Posteriorgram {
    const frames = new Float32Array(T * 88);
    const onsets = new Float32Array(T * 88);
    for (const e of events) {
      onsets[e.t * 88 + e.k] = e.on ?? 0.9;
      onsets[(e.t - 1) * 88 + e.k] = (e.on ?? 0.9) * 0.4;
      onsets[(e.t + 1) * 88 + e.k] = (e.on ?? 0.9) * 0.4;
      for (let t = e.t; t < e.t + e.len; t++) frames[t * 88 + e.k] = 0.8;
    }
    const times = new Float64Array(T).map((_, i) => i * 0.0116);
    return { T, frameSec: 0.0116, times, frames, onsets };
  }

  it('pojedyncze nuty, długość z brzmienia, ponowne uderzenie tego samego klawisza', () => {
    const notes = posteriorToNotes(post(300, [{ k: 39, t: 10, len: 60 }, { k: 39, t: 80, len: 30 }, { k: 43, t: 10, len: 100 }]));
    expect(notes.map((n) => n.midi)).toEqual([60, 64, 60]);
    expect(notes[0].end - notes[0].start).toBeCloseTo(60 * 0.0116, 2);
    expect(notes[2].start).toBeCloseTo(80 * 0.0116, 3);
  });

  it('podwójny pik początku tego samego klawisza (< 80 ms) to jedno uderzenie, wolniejsze powtórzenie zostaje', () => {
    const twice = post(300, [{ k: 39, t: 10, len: 60 }, { k: 39, t: 15, len: 55, on: 0.95 }]);
    expect(posteriorToNotes(twice, { repeat: 0.08 }).map((n) => n.start)).toEqual([10 * 0.0116]);
    expect(posteriorToNotes(twice)).toHaveLength(2);
    const repeated = post(300, [{ k: 39, t: 10, len: 9 }, { k: 39, t: 20, len: 30 }]);
    expect(posteriorToNotes(repeated, { repeat: 0.08 })).toHaveLength(2);
  });

  it('klasyfikator: słaba oktawa nad brzmiącym basem to alikwot, wyraźna oktawa zostaje', () => {
    const weak = posteriorToNotes(post(200, [{ k: 27, t: 20, len: 80, on: 0.9 }, { k: 39, t: 21, len: 8, on: 0.35 }]), TUNED_NOTE_PARAMS);
    expect(weak.map((n) => n.midi)).toEqual([48]);
    const strong = posteriorToNotes(post(200, [{ k: 27, t: 20, len: 80, on: 0.8 }, { k: 39, t: 20, len: 80, on: 0.95 }]), TUNED_NOTE_PARAMS);
    expect(strong.map((n) => n.midi)).toEqual([48, 60]);
  });
});

describe('cały łańcuch: nagranie fortepianu (próbki) → sieć → nuty → zapis', () => {
  // Syntetyczne pianino z tests/pianoSynth.ts ma nienaturalnie silne wyższe alikwoty, na których sieć się myli —
  // dlatego test na nagraniu z próbek Salamander Grand (tests/fixtures/README.md).
  it('Menuet G-dur (obie ręce, 24 s) — nuty, tempo, metrum, tonacja', async () => {
    const { runModel, MODEL_SAMPLE_RATE } = await import('../src/audio/transcribe/basicPitch');
    const { nodeModel } = await import('./helpers/model');
    const { loadWav } = await import('./helpers/wav');
    const { sr, data } = loadWav(new URL('./fixtures/menuet-g-salamander.wav', import.meta.url));
    expect(sr).toBe(MODEL_SAMPLE_RATE);
    const { song } = parseSong(getSongDef('menuet-g')!);
    const spb = 60 / song.bpm;
    const end = data.length / sr - 0.5;
    // nagranie zaczyna się pół ćwierćnuty przed pierwszą nutą
    const truth = song.notes.map((n) => ({ midi: n.midi, start: (n.start + 0.5) * spb })).filter((t) => t.start < end);
    const notes = posteriorToNotes(await runModel(await nodeModel(), data), TUNED_NOTE_PARAMS).filter((n) => n.start < end);
    const match = (a: { midi: number; start: number }, b: { midi: number; start: number }) => a.midi === b.midi && Math.abs(a.start - b.start) < 0.05;
    const recall = truth.filter((t) => notes.some((n) => match(n, t))).length / truth.length;
    const precision = notes.filter((n) => truth.some((t) => match(n, t))).length / notes.length;
    console.log(`Menuet: czułość ${(recall * 100).toFixed(1)}%, precyzja ${(precision * 100).toFixed(1)}% (${notes.length} nut, wzorzec ${truth.length})`);
    expect(recall).toBeGreaterThanOrEqual(0.95);
    expect(precision).toBeGreaterThanOrEqual(0.82);
    const { def } = midiToSongDef(notesToParsedMidi(notes).midi, { grid: 'auto' });
    expect(def.timeSig).toEqual([3, 4]);
    expect(def.keyName).toBe('G-dur');
    expect(Math.abs(def.bpm - song.bpm)).toBeLessThanOrEqual(3);
  }, 120000);
});
