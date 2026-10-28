import { describe, expect, it } from 'vitest';
import { ExerciseEngine } from '../src/engine/ExerciseEngine';
import { analyzeRun } from '../src/engine/analysis';
import { parseSong } from '../src/music/song';
import type { Song, SongDef } from '../src/music/types';

function makeSong(r: string, l?: string, bpm = 60): Song {
  const def: SongDef = {
    id: 'analysis-test',
    title: 'test',
    composer: 'x',
    level: 1,
    category: 'ćwiczenie',
    bpm,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C',
    R: r,
    ...(l ? { L: l } : {}),
  };
  const { song, errors } = parseSong(def);
  expect(errors).toEqual([]);
  return song;
}

const TWO_BARS = 'C4q D4q E4q F4q | G4q A4q B4q C5q |';
const FOUR_BARS = 'C4q D4q E4q F4q | G4q A4q B4q C5q | D5q E5q F5q G5q | A5q B5q C6q D6q |';
const EIGHT_NOTES = 'C4q D4q E4q F4q | G4q A4q B4q C5q |';

describe('analyzeRun — tryb „czekaj na mnie”', () => {
  it('liczy skuteczność taktów, pomyłki i czas szukania', () => {
    const song = makeSong(TWO_BARS);
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'wait', tempo: 1, countIn: false });
    e.start(10);
    for (let i = 0; i < 4; i++) e.noteOn(song.notes[i].midi, 10 + i);
    expect(e.noteOn(50, 14).kind).toBe('wrong');
    for (let i = 4; i < 8; i++) e.noteOn(song.notes[i].midi, 11 + i);
    expect(e.done).toBe(true);

    const a = analyzeRun(e);
    expect(a.bars.map((r) => r.bar)).toEqual([1, 2]);
    expect(a.bars[0]).toMatchObject({ bar: 1, notes: 4, hits: 4, missed: 0, wrong: 0, accuracy: 1 });
    expect(a.bars[1]).toMatchObject({ bar: 2, notes: 4, hits: 4, missed: 0, wrong: 1 });
    expect(a.bars[1].accuracy).toBeCloseTo(4 / 5);
    expect(a.bars[0].hesitationS).toBeCloseTo(3);
    expect(a.bars[1].hesitationS).toBeCloseTo(5);
    expect(a.bars[0].meanErrorMs).toBeUndefined();
    expect(a.timing).toBeNull();
    expect(a.worstRange).toEqual({ fromBar: 2, toBar: 2 });

    // nowe dane silnika: czas trafienia, log pomyłki i ukończenia kroków
    expect(e.marks.get(song.notes[0].id)?.time).toBe(10);
    expect(e.wrongLog[0]).toMatchObject({ midi: 50, time: 14, beat: 4, step: 4 });
    expect(e.stepDoneAt).toHaveLength(8);
    expect(e.stepDoneAt[0]).toBe(10);
    expect(e.stepDoneAt[7]).toBe(18);
    expect(e.stepStartedAt[0]).toBe(10);

    const d3 = a.troubleNotes.find((t) => t.midi === 50);
    expect(d3).toMatchObject({ wrong: 1, misses: 0 });
    expect(a.tips[0]).toBe('Najwięcej pomyłek w takcie 2.');
  });
});

describe('analyzeRun — tryb „w tempie”', () => {
  it('przypisuje pomyłki i pominięcia do właściwych taktów oraz liczy błędy czasu', () => {
    const song = makeSong(TWO_BARS);
    const e = new ExerciseEngine(song, { hands: 'both', mode: 'tempo', tempo: 1, countIn: false });
    e.start(10);
    const t0 = e.beatToTime(0);
    e.noteOn(60, t0 + 0.03);
    e.noteOn(62, t0 + 0.9); // −100 ms
    e.noteOn(64, t0 + 2.05);
    e.noteOn(65, t0 + 3);
    expect(e.noteOn(50, t0 + 4.5).kind).toBe('wrong');
    e.noteOn(69, t0 + 5.02);
    e.noteOn(71, t0 + 6);
    e.noteOn(72, t0 + 7);
    e.update(t0 + 9);
    expect(e.done).toBe(true);

    const a = analyzeRun(e);
    expect(a.bars[0]).toMatchObject({ bar: 1, notes: 4, hits: 4, missed: 0, wrong: 0 });
    expect(a.bars[0].accuracy).toBeCloseTo(0.95); // ważone oceny: 1 + 0.8 + 1 + 1
    expect(a.bars[0].meanErrorMs).toBeCloseTo(-5);
    expect(a.bars[1]).toMatchObject({ bar: 2, notes: 4, hits: 3, missed: 1, wrong: 1 });
    expect(a.bars[1].accuracy).toBeCloseTo(3 / 4.5);
    expect(a.bars[1].meanErrorMs).toBeCloseTo(20 / 3);
    expect(a.bars[0].hesitationS).toBeUndefined();

    expect(a.timing).not.toBeNull();
    expect(a.timing!.n).toBe(7);
    expect(a.timing!.meanMs).toBeCloseTo(0);
    expect(a.timing!.earlyShare).toBeCloseTo(1 / 7);
    expect(a.timing!.lateShare).toBeCloseTo(3 / 7);

    expect(e.wrongLog[0].beat).toBeCloseTo(4.5);
    expect(e.wrongLog[0].step).toBe(0);
    expect(e.marks.get(song.notes[0].id)?.time).toBeCloseTo(t0 + 0.03);

    expect(a.troubleNotes[0]).toMatchObject({ midi: 67, misses: 1, wrong: 0 });
    expect(a.troubleNotes.find((t) => t.midi === 50)).toMatchObject({ wrong: 1 });
    expect(a.worstRange).toEqual({ fromBar: 2, toBar: 2 });
    expect(a.tips).toContain('Pominięty dźwięk G4 — zagraj go osobno.');
  });

  it('raportuje średnie spóźnienie i wskazówkę o pośpiechu', () => {
    const song = makeSong(EIGHT_NOTES);
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'tempo', tempo: 1, countIn: false });
    e.start(0);
    const t0 = e.beatToTime(0);
    for (const n of song.notes) e.noteOn(n.midi, t0 + n.start + 0.07);
    e.update(t0 + 10);

    const a = analyzeRun(e);
    expect(a.timing).toMatchObject({ n: 8, earlyShare: 0, lateShare: 1 });
    expect(a.timing!.meanMs).toBeCloseTo(70, 6);
    expect(a.timing!.sdMs).toBeCloseTo(0, 6);
    expect(a.bars.every((r) => r.accuracy === 1)).toBe(true);
    expect(a.worstRange).toBeNull();
    expect(a.tips[0]).toBe('Średnio grasz 70 ms za późno — nie czekaj na dźwięk, graj równo z metronomem.');
  });

  it('przy dużym rozrzucie bez przesunięcia sugeruje metronom', () => {
    const song = makeSong(EIGHT_NOTES);
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'tempo', tempo: 1, countIn: false });
    e.start(0);
    const t0 = e.beatToTime(0);
    song.notes.forEach((n, i) => e.noteOn(n.midi, t0 + n.start + (i % 2 === 0 ? -0.1 : 0.1)));
    e.update(t0 + 10);

    const a = analyzeRun(e);
    expect(a.timing!.meanMs).toBeCloseTo(0, 6);
    expect(a.timing!.sdMs).toBeCloseTo(100, 6);
    expect(a.timing!.earlyShare).toBeCloseTo(0.5);
    expect(a.timing!.lateShare).toBeCloseTo(0.5);
    expect(a.tips.some((t) => t.includes('rozrzut ±100 ms'))).toBe(true);
    expect(a.worstRange).toEqual({ fromBar: 1, toBar: 2 });
  });
});

describe('analyzeRun — najsłabszy fragment i przycięty utwór', () => {
  it('wybiera parę sąsiednich taktów, gdy oba są równie słabe', () => {
    const song = makeSong(FOUR_BARS);
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'wait', tempo: 1, countIn: false });
    e.start(0);
    const wrongs = [30, 31, 32, 33, 34, 35, 36, 37];
    for (let bar = 0; bar < 4; bar++) {
      if (bar === 1 || bar === 2) {
        // czekamy na pierwszy dźwięk taktu i mylimy się cztery razy
        for (let k = 0; k < 4; k++) e.noteOn(wrongs[(bar - 1) * 4 + k], bar * 4 + 0.1 + k * 0.1);
      }
      for (let k = 0; k < 4; k++) e.noteOn(song.notes[bar * 4 + k].midi, bar * 4 + 1 + k);
    }
    expect(e.done).toBe(true);

    const a = analyzeRun(e);
    expect(a.bars.map((r) => r.accuracy)).toEqual([1, 0.5, 0.5, 1]);
    expect(a.worstRange).toEqual({ fromBar: 2, toBar: 3 });
    expect(a.tips[0]).toBe('Najwięcej pomyłek w taktach 2–3.');
  });

  it('wylicza takty z zachowanych oryginalnych pozycji nut (wycinek od taktu 3)', () => {
    const full = makeSong(FOUR_BARS);
    const sliced: Song = { ...full, notes: full.notes.filter((n) => n.start >= 8) };
    const e = new ExerciseEngine(sliced, { hands: 'R', mode: 'wait', tempo: 1, countIn: false });
    e.start(20);
    expect(e.wrongLog).toHaveLength(0);
    expect(e.noteOn(50, 20.2).kind).toBe('wrong');
    for (let i = 0; i < 8; i++) e.noteOn(sliced.notes[i].midi, 21 + i);
    expect(e.done).toBe(true);

    const a = analyzeRun(e);
    expect(a.bars.map((r) => r.bar)).toEqual([3, 4]);
    expect(a.bars[0]).toMatchObject({ bar: 3, notes: 4, hits: 4, wrong: 1 });
    expect(a.bars[1]).toMatchObject({ bar: 4, notes: 4, hits: 4, wrong: 0 });
    expect(e.wrongLog[0]).toMatchObject({ beat: 8, step: 0 });
    expect(a.worstRange).toEqual({ fromBar: 3, toBar: 3 });
  });

  it('numeruje takty wycinka numerami z całości utworu (barOffset)', () => {
    const shifted: Song = { ...makeSong(TWO_BARS), barOffset: 8 };
    const e = new ExerciseEngine(shifted, { hands: 'R', mode: 'wait', tempo: 1, countIn: false });
    e.start(0);
    for (const [i, n] of shifted.notes.entries()) e.noteOn(n.midi, 1 + i);
    expect(e.done).toBe(true);

    const a = analyzeRun(e);
    expect(a.bars.map((r) => r.bar)).toEqual([9, 10]);
    expect(a.worstRange).toBeNull();
  });
});

describe('analyzeRun — spójność wyniku z paskiem taktów', () => {
  it('pominięte nuty obniżają skuteczność tak samo w silniku i w analizie', () => {
    const song = makeSong('C4q D4q E4q F4q |');
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'wait', tempo: 1, countIn: false });
    e.start(10);
    expect(e.noteOn(60, 10.5).kind).toBe('hit');
    expect(e.result().accuracy).toBeCloseTo(0.25); // nie 1, choć nie ma ani jednej pomyłki
    e.skip(11);
    e.skip(12);
    e.skip(13);
    expect(e.done).toBe(true);
    expect(e.result()).toMatchObject({ hits: 1, total: 4, missed: 3, wrong: 0, accuracy: 0.25, stars: 0 });

    const a = analyzeRun(e);
    expect(a.bars[0]).toMatchObject({ notes: 4, hits: 1, missed: 3, wrong: 0, accuracy: 0.25 });
    expect(a.bars[0].accuracy).toBeCloseTo(e.result().accuracy);
    expect(a.troubleNotes.map((t) => t.midi)).toContain(62);
  });
});

describe('analyzeRun — czas szukania w akordzie', () => {
  it('wskazuje nutę, na którą naprawdę czekano, a nie cały akord', () => {
    const song = makeSong('[C4 E4]q F4q G4q rq |');
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'wait', tempo: 1, countIn: false });
    e.start(10);
    e.noteOn(60, 10.05);
    e.noteOn(64, 12);
    e.noteOn(65, 12.1);
    e.noteOn(67, 12.2);
    expect(e.done).toBe(true);

    const a = analyzeRun(e);
    expect(a.tips.some((t) => t.includes('Najdłużej szukasz dźwięku E4'))).toBe(true);
    expect(a.tips.some((t) => t.includes('Najdłużej szukasz dźwięku C4'))).toBe(false);
  });

  it('liczy też nieukończony krok (bez stepDoneAt)', () => {
    const song = makeSong('[C4 E4 G4]q F4q G4q rq |');
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'wait', tempo: 1, countIn: false });
    e.start(10);
    e.noteOn(60, 10.05);
    e.noteOn(64, 12);
    e.update(12);
    expect(e.done).toBe(false);

    const a = analyzeRun(e);
    expect(a.tips.some((t) => t.includes('Najdłużej szukasz dźwięku E4'))).toBe(true);
  });
});
