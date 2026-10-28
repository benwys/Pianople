import { describe, expect, it } from 'vitest';
import { ExerciseEngine } from '../src/engine/ExerciseEngine';
import { computeSteps, parseSong } from '../src/music/song';
import type { Song, SongDef } from '../src/music/types';

function songOf(R: string, L?: string, bpm = 60, timeSig: [number, number] = [4, 4]): Song {
  const def: SongDef = {
    id: 'engine-review',
    title: 'test',
    composer: 'x',
    level: 1,
    category: 'ćwiczenie',
    bpm,
    timeSig,
    keySig: 0,
    keyName: 'C',
    R,
    ...(L ? { L } : {}),
  };
  const { song, errors } = parseSong(def);
  expect(errors).toEqual([]);
  return song;
}

const wait = (song: Song, hands: 'R' | 'L' | 'both' = 'R') => {
  const e = new ExerciseEngine(song, { hands, mode: 'wait', tempo: 1, countIn: false });
  e.start(10);
  return e;
};

describe('review: powtórzone zdarzenie tej samej nuty', () => {
  it('w trybie czekania nie zalicza kolejnych nut, dopóki nie ma nowego ataku', () => {
    const e = wait(songOf('C4q C4q C4q C4q |'));
    expect(e.noteOn(60, 11).kind).toBe('hit');
    expect(e.noteOn(60, 11.05).kind).toBe('ignored');
    expect(e.noteOn(60, 11.1).kind).toBe('ignored');
    expect(e.stepIndex).toBe(1);
    expect(e.noteOn(60, 11.2).kind).toBe('hit');
    expect(e.noteOn(60, 11.3).kind).toBe('ignored');
    expect(e.noteOn(60, 11.5).kind).toBe('hit');
    expect(e.noteOn(60, 11.8).kind).toBe('hit');
    expect(e.done).toBe(true);
    expect(e.result()).toMatchObject({ hits: 4, wrong: 0, missed: 0, accuracy: 1 });
  });

  it('w trybie w tempie duplikat nie kradnie trafienia następnej nucie o tej samej wysokości', () => {
    const song = songOf('C4e C4e C4e C4e |', undefined, 120, [2, 4]);
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'tempo', tempo: 1, countIn: false });
    e.start(0);
    const t0 = e.beatToTime(0);
    expect(e.noteOn(60, t0).kind).toBe('hit');
    expect(e.noteOn(60, t0 + 0.12).kind).toBe('ignored');
    expect(e.noteOn(60, t0 + 0.25).kind).toBe('hit'); // prawdziwa druga ósemka
    expect(e.noteOn(60, t0 + 0.375).kind).toBe('ignored');
    expect(e.noteOn(60, t0 + 0.5).kind).toBe('hit');
    expect(e.noteOn(60, t0 + 0.75).kind).toBe('hit');
    e.update(t0 + 5);
    expect(e.result()).toMatchObject({ hits: 4, wrong: 0, missed: 0 });
    // duplikat nie może przesunąć oceny prawdziwych uderzeń na późniejsze nuty
    for (const n of song.notes) expect(e.marks.get(n.id)!.error).toBeCloseTo(0, 6);
  });

  it('źródło MIDI nie jest ograniczane odstępem mikrofonu', () => {
    const e = wait(songOf('C4q C4q C4q C4q |'));
    expect(e.noteOn(60, 11, 'midi').kind).toBe('hit');
    expect(e.noteOn(60, 11.05, 'midi').kind).toBe('hit');
  });

  it('alikwot trafionej nuty nie zalicza wcześniej przyszłej nuty o tej wysokości', () => {
    const song = songOf('C3q G4q rq rq |');
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'tempo', tempo: 1, countIn: false });
    e.start(0);
    const t0 = e.beatToTime(0);
    expect(e.noteOn(48, t0).kind).toBe('hit');
    expect(e.noteOn(67, t0 + 0.75).kind).toBe('ignored'); // G4 to 19 półtonów nad C3, jeszcze przed nutą
    expect(e.noteOn(67, t0 + 1).kind).toBe('hit'); // prawdziwa nuta
    e.update(t0 + 3);
    expect(e.result()).toMatchObject({ hits: 2, missed: 0, wrong: 0 });
  });
});

describe('review: brak wykrycia nuty akordu i przejście do następnego kroku', () => {
  it('nuta następnego kroku pomija brakującą nutę akordu (bez błędu) i zostaje zaliczona', () => {
    const song = songOf('[C4 E4]q F4q G4q rq |');
    const e = wait(song);
    const c4 = song.notes.find((n) => n.midi === 60)!;
    expect(e.noteOn(64, 10.5).kind).toBe('hit');
    expect(e.stats.missed).toBe(0);
    expect(e.noteOn(65, 11).kind).toBe('hit'); // F4 z następnego kroku
    expect(e.stepIndex).toBe(2);
    expect(e.marks.get(c4.id)?.state).toBe('missed');
    expect(e.stepDoneAt[0]).toBe(11);
    expect(e.stats).toMatchObject({ hits: 2, missed: 1, wrong: 0 });
    expect(e.noteOn(67, 12).kind).toBe('hit');
    expect(e.done).toBe(true);
    expect(e.result()).toMatchObject({ hits: 3, missed: 1, wrong: 0, accuracy: 0.75 });
  });

  it('nuta dwóch kroków w przód pomija także krok pomiędzy', () => {
    const song = songOf('[C4 E4]q F4q G4q rq |');
    const e = wait(song);
    const c4 = song.notes.find((n) => n.midi === 60)!;
    const f4 = song.notes.find((n) => n.midi === 65)!;
    expect(e.noteOn(64, 10.5).kind).toBe('hit');
    expect(e.noteOn(67, 11).kind).toBe('hit'); // G4 — dwa kroki w przód
    expect(e.done).toBe(true);
    expect(e.marks.get(c4.id)?.state).toBe('missed');
    expect(e.marks.get(f4.id)?.state).toBe('missed');
    expect(e.stats).toMatchObject({ hits: 2, missed: 2, wrong: 0 });
  });

  it('powtarzająca się wysokość poprzedniej nuty nie uruchamia pominięcia (to alikwot)', () => {
    const song = songOf('[C3 E4]q G4q rq rq |');
    const e = wait(song);
    expect(e.noteOn(64, 10.5).kind).toBe('hit');
    expect(e.noteOn(67, 11).kind).toBe('ignored'); // G4 = 19 półtonów nad brakującym C3
    expect(e.stepIndex).toBe(0);
    e.update(11.3);
    expect(e.stats.wrong).toBe(0);
    expect(e.noteOn(48, 11.5).kind).toBe('hit');
    expect(e.noteOn(67, 12).kind).toBe('hit');
    expect(e.done).toBe(true);
    expect(e.stats).toMatchObject({ hits: 3, missed: 0, wrong: 0 });
  });

  it('zagranie tej samej wysokości, której brakuje, trafia bieżącą nutę, a nie pomija kroku', () => {
    const song = songOf('[C3 E4]q C3q rq rq |');
    const e = wait(song);
    expect(e.noteOn(64, 10.5).kind).toBe('hit');
    expect(e.noteOn(48, 11).kind).toBe('hit');
    expect(e.stats.missed).toBe(0);
    expect(e.noteOn(48, 11.2).kind).toBe('hit'); // powtórzenie po 0,2 s to już nowe uderzenie
    expect(e.done).toBe(true);
    expect(e.result()).toMatchObject({ hits: 3, missed: 0, wrong: 0, accuracy: 1 });
  });

  it('bez żadnego trafienia w kroku pomyłka nie jest traktowana jak przejście dalej', () => {
    const e = wait(songOf('C4q D4q E4q F4q |'));
    expect(e.noteOn(62, 10.5).kind).toBe('wrong');
    expect(e.stepIndex).toBe(0);
    expect(e.stats).toMatchObject({ hits: 0, missed: 0, wrong: 1 });
  });
});

describe('review: ręczne pominięcie i licznik oczekiwania', () => {
  it('skip oznacza nuty jako pominięte, nie jako błąd, i przechodzi dalej', () => {
    const e = wait(songOf('C4q D4q E4q F4q |'));
    expect(e.stuckFor(11)).toBeCloseTo(1);
    expect(e.noteOn(60, 10.5).kind).toBe('hit');
    expect(e.stuckFor(12.5)).toBeCloseTo(2);
    e.skip(12.5);
    expect(e.stepIndex).toBe(2);
    expect(e.stats).toMatchObject({ hits: 1, missed: 1, wrong: 0 });
    expect(e.stuckFor(13)).toBeCloseTo(0.5);
    e.skip(13);
    e.skip(14);
    expect(e.done).toBe(true);
    expect(e.result()).toMatchObject({ hits: 1, total: 4, missed: 3, wrong: 0, accuracy: 0.25, stars: 0 });
  });

  it('skip w pauzie przesuwa początek nowego kroku dopiero po wznowieniu', () => {
    const e = wait(songOf('C4q D4q E4q F4q |'));
    expect(e.noteOn(60, 10.5).kind).toBe('hit');
    e.pause(11);
    expect(e.stuckFor(100)).toBeCloseTo(0.5);
    e.skip(100);
    expect(e.stats.missed).toBe(1);
    e.resume(100);
    expect(e.stuckFor(101)).toBeCloseTo(1);
    expect(e.stepIndex).toBe(2);
  });
});

describe('review: późna nuta poza oknem', () => {
  it('właściwa wysokość po oknie daje jedno pominięcie, nie pomyłkę i pominięcie', () => {
    const song = songOf('C4q D4q E4q F4q |');
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'tempo', tempo: 1, countIn: false });
    e.start(0);
    const t0 = e.beatToTime(0);
    for (let i = 0; i < 3; i++) expect(e.noteOn(song.notes[i].midi, t0 + i).kind).toBe('hit');
    expect(e.noteOn(65, t0 + 3.31).kind).toBe('ignored');
    e.update(t0 + 6);
    expect(e.result()).toMatchObject({ hits: 3, missed: 1, wrong: 0, accuracy: 0.75 });
  });
});

describe('review: zegar, pauza i czas', () => {
  it('wznowienie w tempie wraca o jedną ćwierćnutę przed miejsce pauzy (chwila na położenie rąk)', () => {
    const song = songOf('C4q D4q E4q F4q |');
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'tempo', tempo: 1, countIn: false });
    e.start(0);
    e.pause(e.beatToTime(3.5));
    e.resume(20);
    expect(e.timeToBeat(20)).toBeCloseTo(2.5, 6);
    expect(e.beatToTime(4)).toBeCloseTo(20 + 1.5 * e.secondsPerBeat, 6);
  });

  it('pauza nie przesuwa czasu odroczonego alikwotu (bez fałszywego błędu po wznowieniu)', () => {
    const song = songOf('C3q D3q E3q F3q |');
    const e = wait(song, 'R');
    expect(e.noteOn(67, 11).kind).toBe('ignored'); // G4 = alikwot C3, który ma zabrzmieć
    e.pause(11.2);
    e.resume(20);
    e.update(20.1);
    expect(e.stats.wrong).toBe(0);
    expect(e.noteOn(48, 20.2).kind).toBe('hit');
    expect(e.stats.wrong).toBe(0);
  });

  it('czas pauzy nie wchodzi do result().seconds (oba tryby)', () => {
    const song = songOf('C4w | D4w | E4w | F4w |');
    for (const mode of ['tempo', 'wait'] as const) {
      const e = new ExerciseEngine(song, { hands: 'R', mode, tempo: 1, countIn: false });
      e.start(0);
      e.update(5);
      e.pause(5);
      e.update(95);
      expect(e.result().seconds).toBeCloseTo(5);
      e.resume(95);
      e.update(96);
      expect(e.result().seconds).toBeCloseTo(6);
    }
  });
});

describe('review: unizon tej samej wysokości o tym samym starcie', () => {
  const song = songOf('C4q D4q E4q F4q |', 'C4q rq rq rq |');

  it('computeSteps zachowuje obie nuty', () => {
    expect(computeSteps(song.notes)[0].notes.map((n) => n.midi)).toEqual([60, 60]);
  });

  it('w czekaniu jedno uderzenie zalicza obie nuty unizonu', () => {
    const e = new ExerciseEngine(song, { hands: 'both', mode: 'wait', tempo: 1, countIn: false });
    e.start(10);
    expect(e.steps[0].notes).toHaveLength(2);
    expect(e.noteOn(60, 11).kind).toBe('hit');
    expect(e.stats.hits).toBe(2);
    expect(e.noteOn(62, 12).kind).toBe('hit');
    expect(e.noteOn(64, 13).kind).toBe('hit');
    expect(e.noteOn(65, 14).kind).toBe('hit');
    expect(e.done).toBe(true);
    expect(e.result()).toMatchObject({ total: 5, hits: 5, missed: 0, wrong: 0, accuracy: 1 });
  });

  it('w tempie jedno uderzenie zalicza obie nuty unizonu', () => {
    const e = new ExerciseEngine(song, { hands: 'both', mode: 'tempo', tempo: 1, countIn: false });
    e.start(0);
    expect(e.noteOn(60, e.beatToTime(0)).kind).toBe('hit');
    expect(e.stats.hits).toBe(2);
    e.update(e.beatToTime(6));
    expect(e.result()).toMatchObject({ total: 5, hits: 2, missed: 3, wrong: 0 });
  });
});
