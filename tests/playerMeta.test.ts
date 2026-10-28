import { describe, expect, it } from 'vitest';
import { ExerciseEngine, starsFor } from '../src/engine/ExerciseEngine';
import { parseSong } from '../src/music/song';
import type { Song, SongDef } from '../src/music/types';
import {
  learnedPractice,
  needsMicHelp,
  resultVerdict,
  runChanged,
  savedFormat,
  slowerTempo,
  starOutcome,
  starsThreshold,
} from '../src/ui/playerMeta';

function makeSong(r: string): Song {
  const def: SongDef = {
    id: 'meta-test',
    title: 'test',
    composer: 'x',
    level: 1,
    category: 'ćwiczenie',
    bpm: 60,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C',
    R: r,
  };
  const { song, errors } = parseSong(def);
  expect(errors).toEqual([]);
  return song;
}

describe('werdykt ekranu wyniku', () => {
  it('tłumaczy „wszystko trafione, ale za późno” i podaje brakujące punkty', () => {
    const v = resultVerdict({ mode: 'tempo', hits: 10, total: 10, missed: 0, wrong: 0, accuracy: 0.5, stars: 0, requiredStars: 1, meanMs: 200 });
    expect(v.text).toBe('Wszystkie 10 nut trafione, ale średnio 200 ms za późno.');
    expect(v.short).toBe('Do 1 gwiazdki zabrakło 20 p.p.');
  });

  it('najpierw mówi o pominiętych nutach', () => {
    const v = resultVerdict({ mode: 'tempo', hits: 7, total: 10, missed: 3, wrong: 0, accuracy: 0.7, stars: 1, requiredStars: 2, meanMs: null });
    expect(v.text).toBe('Pominięte 3 nuty, trafione 7 z 10.');
    expect(v.short).toBe('Do 2 gwiazdek zabrakło 15 p.p.');
  });

  it('przy zaliczeniu nie straszy brakiem punktów', () => {
    const v = resultVerdict({ mode: 'tempo', hits: 10, total: 10, missed: 0, wrong: 0, accuracy: 0.9, stars: 2, requiredStars: 2, meanMs: 12 });
    expect(v.text).toBe('Wszystkie 10 nut trafione.');
    expect(v.short).toBeNull();
  });

  it('wymienia pomyłki jako powód obniżonego wyniku', () => {
    const v = resultVerdict({ mode: 'wait', hits: 4, total: 4, missed: 0, wrong: 1, accuracy: 0.8, stars: 1, requiredStars: 2, meanMs: null });
    expect(v.text).toBe('Wszystkie 4 nuty trafione, 1 pomyłka.');
    expect(v.short).toBe('Do 2 gwiazdek zabrakło 5 p.p.');
  });

  it('w trybie „czekaj na mnie” nie mówi o milisekundach', () => {
    const v = resultVerdict({ mode: 'wait', hits: 4, total: 8, missed: 4, wrong: 0, accuracy: 0.5, stars: 0, requiredStars: 1, meanMs: 200 });
    expect(v.text).not.toContain('ms');
    expect(v.text).toContain('Pominięte 4 nuty');
  });

  it('próg gwiazdek zgadza się z silnikiem', () => {
    for (const stars of [1, 2, 3]) expect(starsFor(starsThreshold(stars))).toBe(stars);
  });

  it('wynik zależy od wymaganej liczby gwiazdek kroku planu', () => {
    expect(starOutcome(1, 2)).toBe('fail');
    expect(starOutcome(2, 2)).toBe('pass');
    expect(starOutcome(3, 2)).toBe('great');
    expect(starOutcome(1, 1)).toBe('pass');
    expect(starOutcome(0, 1)).toBe('fail');
  });
});

describe('pomocnicze decyzje ekranu ćwiczenia', () => {
  it('zwalnia tempo o 10% i nie schodzi poniżej 40%', () => {
    expect(slowerTempo(1)).toBe(0.9);
    expect(slowerTempo(0.45)).toBe(0.4);
    expect(slowerTempo(0.4)).toBe(0.4);
  });

  it('wykrywa zmiany, których „Wznów” nie zastosuje', () => {
    const run = { tempo: 0.8, mode: 'tempo' as const, hands: 'both' as const };
    expect(runChanged(null, run)).toBe(false);
    expect(runChanged(run, { ...run })).toBe(false);
    expect(runChanged(run, { ...run, tempo: 0.7 })).toBe(true);
    expect(runChanged(run, { ...run, mode: 'wait' })).toBe(true);
    expect(runChanged(run, { ...run, hands: 'R' })).toBe(true);
  });

  it('pomoc mikrofonu tylko bez MIDI i przy niedziałającym wejściu', () => {
    expect(needsMicHelp('off', false)).toBe(true);
    expect(needsMicHelp('denied', false)).toBe(true);
    expect(needsMicHelp('insecure', false)).toBe(true);
    expect(needsMicHelp('off', true)).toBe(false);
    expect(needsMicHelp('on', false)).toBe(false);
    expect(needsMicHelp('starting', false)).toBe(false);
  });

  it('zapisuje „nauczone” bez gubienia wybranego fragmentu', () => {
    expect(learnedPractice(undefined, { from: 2, to: 6 })).toEqual({ from: 2, to: 6, loop: false, accel: false, learned: true });
    expect(learnedPractice({ from: 1, to: 3, loop: true, accel: true }, { from: 2, to: 6 })).toEqual({
      from: 1,
      to: 3,
      loop: true,
      accel: true,
      learned: true,
    });
  });
});

describe('Feedback.expected przy błędnej nucie', () => {
  it('w trybie czekania podaje dźwięk bieżącego kroku', () => {
    const song = makeSong('C4q D4q E4q F4q |');
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'wait', tempo: 1, countIn: false });
    e.start(10);
    const fb = e.noteOn(63, 10.5);
    expect(fb).toMatchObject({ kind: 'wrong', midi: 63, expected: [60] });
    expect(fb.expected).toHaveLength(1);
  });

  it('nie dokłada nuty poprzedniego kroku do „czekano”', () => {
    const song = makeSong('C4q D4q E4q F4q |');
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'wait', tempo: 1, countIn: false });
    e.start(10);
    expect(e.noteOn(60, 10.5).kind).toBe('hit');
    expect(e.noteOn(64, 11.5)).toMatchObject({ kind: 'wrong', expected: [62] });
  });

  it('trafienie nie niesie listy oczekiwanych dźwięków', () => {
    const song = makeSong('C4q D4q E4q F4q |');
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'wait', tempo: 1, countIn: false });
    e.start(10);
    expect(e.noteOn(60, 10.5)).not.toHaveProperty('expected');
  });
});

describe('savedFormat', () => {
  const initial = { hands: 'R' as const, view: 'falling' as const, labels: true };

  it('bez zapisu zostawia domyślny widok', () => {
    expect(savedFormat(initial, undefined)).toEqual(initial);
  });

  it('zapamiętany widok i nazwy dźwięków wygrywają z domyślnymi', () => {
    expect(savedFormat(initial, { from: 1, to: 4, loop: false, accel: false, view: 'staff', labels: false })).toEqual({ ...initial, view: 'staff', labels: false });
  });

  it('ignoruje nieznany widok', () => {
    const saved = { from: 1, to: 4, loop: false, accel: false, view: 'grid' } as unknown as Parameters<typeof savedFormat>[1];
    expect(savedFormat(initial, saved).view).toBe('falling');
  });
});
