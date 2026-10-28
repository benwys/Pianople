import { describe, expect, it } from 'vitest';
import {
  accuracy,
  answerLetterLabel,
  applyAnswer,
  averageResponse,
  bestKey,
  checkAnswer,
  checkNameAnswer,
  emptyStats,
  keyboardRange,
  levelDef,
  levelRange,
  noteKey,
  noteLabel,
  notesForLevel,
  pickNote,
  quizNote,
  scoreForAnswer,
  summarize,
  updateWeights,
  weightOf,
} from '../src/games/noteQuiz';

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('zakresy poziomów', () => {
  it('ma zdefiniowane zakresy dla każdego poziomu i klucza', () => {
    expect(levelRange(1, 'treble')).toEqual([60, 67]);
    expect(levelRange(1, 'bass')).toEqual([53, 60]);
    expect(levelRange(2, 'treble')).toEqual([60, 72]);
    expect(levelRange(2, 'bass')).toEqual([48, 60]);
    expect(levelRange(3, 'treble')).toEqual([57, 84]);
    expect(levelRange(3, 'bass')).toEqual([40, 60]);
    expect(levelRange(4, 'treble')).toEqual([53, 88]);
    expect(levelRange(4, 'bass')).toEqual([36, 64]);
    expect(levelRange(5, 'treble')).toEqual(levelRange(4, 'treble'));
    expect(levelRange(5, 'bass')).toEqual(levelRange(4, 'bass'));
  });

  it('poziom 1 to pięć nut w każdym kluczu', () => {
    expect(notesForLevel(levelDef(1, 'treble')).map((n) => n.midi)).toEqual([60, 62, 64, 65, 67]);
    expect(notesForLevel(levelDef(1, 'bass')).map((n) => n.midi)).toEqual([53, 55, 57, 59, 60]);
  });

  it('poziom 2 to oktawa od środkowego C', () => {
    const treble = notesForLevel(levelDef(2, 'treble'));
    const bass = notesForLevel(levelDef(2, 'bass'));
    expect(treble[0].midi).toBe(60);
    expect(treble[treble.length - 1].midi).toBe(72);
    expect(treble).toHaveLength(8);
    expect(bass[0].midi).toBe(48);
    expect(bass[bass.length - 1].midi).toBe(60);
    expect(bass).toHaveLength(8);
  });

  it('poziom 3 obejmuje całą pięciolinię z pierwszymi liniami dodanymi', () => {
    const treble = notesForLevel(levelDef(3, 'treble'));
    expect(treble.some((n) => n.midi === 57)).toBe(true); // A3
    expect(treble.some((n) => n.midi === 84)).toBe(true); // C6
    const bass = notesForLevel(levelDef(3, 'bass'));
    expect(bass.some((n) => n.midi === 40)).toBe(true); // E2
    expect(bass.some((n) => n.midi === 60)).toBe(true); // C4
  });

  it('poziom 5 dodaje krzyżyki i bemole, ale nie dziwne zapisy', () => {
    const def = levelDef(5, 'treble');
    const notes = notesForLevel(def);
    expect(def.accidentals).toBe(true);
    expect(notes.some((n) => n.spelling.acc === 1)).toBe(true);
    expect(notes.some((n) => n.spelling.acc === -1)).toBe(true);
    expect(notes.every((n) => n.midi >= def.lo && n.midi <= def.hi)).toBe(true);
    expect(notes.some((n) => n.spelling.letter === 2 && n.spelling.acc === 1)).toBe(false); // E#
    expect(notes.some((n) => n.spelling.letter === 6 && n.spelling.acc === 1)).toBe(false); // B#
    expect(notes.some((n) => n.spelling.letter === 0 && n.spelling.acc === -1)).toBe(false); // Cb
    expect(notes.some((n) => n.spelling.letter === 3 && n.spelling.acc === -1)).toBe(false); // Fb
  });

  it('kolejne poziomy zawierają poprzednie zakresy', () => {
    const keys = (level: 1 | 2 | 3 | 4, clef: 'treble' | 'bass') =>
      new Set(notesForLevel(levelDef(level, clef)).map((n) => noteKey(n)));
    for (const clef of ['treble', 'bass'] as const) {
      const l1 = keys(1, clef);
      const l2 = keys(2, clef);
      const l3 = keys(3, clef);
      const l4 = keys(4, clef);
      for (const k of l1) expect(l2.has(k)).toBe(true);
      for (const k of l2) expect(l3.has(k)).toBe(true);
      for (const k of l3) expect(l4.has(k)).toBe(true);
    }
  });
});

describe('losowanie nut', () => {
  it('nie powtarza tej samej nuty dwa razy z rzędu', () => {
    const def = levelDef(1, 'treble');
    const rng = seeded(7);
    let prev = null;
    for (let i = 0; i < 300; i++) {
      const note = pickNote(def, {}, prev, rng);
      expect(note.clef).toBe('treble');
      expect(note.midi).toBeGreaterThanOrEqual(def.lo);
      expect(note.midi).toBeLessThanOrEqual(def.hi);
      if (prev) expect(note.midi).not.toBe(prev.midi);
      prev = note;
    }
  });

  it('nie powtarza nuty także na poziomie z krzyżykami', () => {
    const def = levelDef(5, 'bass');
    const rng = seeded(11);
    let prev = null;
    for (let i = 0; i < 500; i++) {
      const note = pickNote(def, {}, prev, rng);
      if (prev) {
        expect(note.midi).not.toBe(prev.midi);
        expect(noteKey(note)).not.toBe(noteKey(prev));
      }
      prev = note;
    }
  });

  it('wagi adaptacyjne faworyzują nuty z błędami', () => {
    const def = levelDef(1, 'treble');
    const note = notesForLevel(def)[0]; // C4
    let weights: Record<string, number> = {};
    for (let i = 0; i < 3; i++) weights = updateWeights(weights, note, false, 4);
    expect(weightOf(weights, note)).toBe(8);

    const rng = seeded(42);
    const counts = new Map<number, number>();
    let prev = null;
    for (let i = 0; i < 4000; i++) {
      const drawn = pickNote(def, weights, prev, rng);
      counts.set(drawn.midi, (counts.get(drawn.midi) ?? 0) + 1);
      prev = drawn;
    }
    const missed = counts.get(note.midi) ?? 0;
    const others = [...counts.entries()].filter(([midi]) => midi !== note.midi).map(([, n]) => n);
    expect(missed).toBeGreaterThan(Math.max(...others) * 1.5);
  });

  it('szybka poprawna odpowiedź zmniejsza wagę, wolna zwiększa', () => {
    const note = notesForLevel(levelDef(1, 'treble'))[0];
    expect(weightOf(updateWeights({}, note, true, 1), note)).toBeLessThan(1);
    expect(weightOf(updateWeights({}, note, true, 9), note)).toBeGreaterThan(1);
    expect(weightOf(updateWeights({}, note, false, 1), note)).toBeGreaterThan(1);
  });
});

describe('sprawdzanie odpowiedzi', () => {
  const cis4 = quizNote('treble', { letter: 0, acc: 1 }, 4); // MIDI 61
  const des4 = quizNote('treble', { letter: 1, acc: -1 }, 4); // też MIDI 61, inny zapis

  it('dokładna odpowiedź wymaga właściwej oktawy, dowolna — tylko klasy wysokości', () => {
    expect(cis4.midi).toBe(61);
    expect(checkAnswer(cis4, 61, false)).toBe(true);
    expect(checkAnswer(cis4, 73, false)).toBe(false);
    expect(checkAnswer(cis4, 73, true)).toBe(true);
    expect(checkAnswer(cis4, 49, true)).toBe(true);
    expect(checkAnswer(cis4, 62, true)).toBe(false);
  });

  it('nazwa porównuje zapis, a nie brzmienie enharmoniczne', () => {
    expect(checkNameAnswer(cis4, 0, 1)).toBe(true);
    expect(checkNameAnswer(cis4, 0, 0)).toBe(false);
    expect(checkNameAnswer(cis4, 1, -1)).toBe(false); // Des mimo tego samego MIDI
    expect(checkNameAnswer(des4, 1, -1)).toBe(true);
    expect(checkNameAnswer(des4, 0, 1)).toBe(false);
    expect(noteLabel(des4, 'pl')).toBe('Des4');
    expect(noteKey(cis4)).not.toBe(noteKey(des4));
  });

  it('po polsku H to naturalne, a B to bemol', () => {
    const h4 = quizNote('treble', { letter: 6, acc: 0 }, 4); // H4 = 71
    const b4 = quizNote('treble', { letter: 6, acc: -1 }, 4); // B4 = B♭4 = 70
    expect(checkNameAnswer(h4, 6, 0)).toBe(true);
    expect(checkNameAnswer(h4, 6, -1)).toBe(false);
    expect(checkNameAnswer(b4, 6, -1)).toBe(true);
    expect(checkNameAnswer(b4, 6, 0)).toBe(false);
    expect(answerLetterLabel(6, 0, 'pl')).toBe('H');
    expect(answerLetterLabel(6, -1, 'pl')).toBe('B');
    expect(noteLabel(h4, 'pl')).toBe('H4');
    expect(noteLabel(b4, 'pl')).toBe('B4');
    expect(answerLetterLabel(6, 0, 'intl')).toBe('B');
    expect(answerLetterLabel(6, -1, 'intl')).toBe('B♭');
    expect(answerLetterLabel(0, 1, 'pl')).toBe('Cis');
  });
});

describe('punktacja i podsumowanie', () => {
  const c4 = quizNote('treble', { letter: 0, acc: 0 }, 4);
  const d4 = quizNote('treble', { letter: 1, acc: 0 }, 4);

  it('punktuje poprawność, serię i szybkość', () => {
    expect(scoreForAnswer(true, 1, 1)).toBe(16);
    expect(scoreForAnswer(true, 3, 2)).toBe(14);
    expect(scoreForAnswer(false, 1, 5)).toBe(0);
  });

  it('aktualizuje statystyki i zlicza błędy', () => {
    let s = emptyStats();
    s = applyAnswer(s, c4, true, 1);
    expect(s.score).toBe(16);
    expect(s.streak).toBe(1);
    s = applyAnswer(s, d4, true, 3);
    expect(s.score).toBe(30);
    expect(s.streak).toBe(2);
    expect(s.bestStreak).toBe(2);
    s = applyAnswer(s, c4, false, 4);
    expect(s.score).toBe(30);
    expect(s.streak).toBe(0);
    expect(accuracy(s)).toBeCloseTo(2 / 3);
    expect(averageResponse(s)).toBeCloseTo(8 / 3);
    expect(s.mistakes[noteKey(c4)].count).toBe(1);
    const summary = summarize(s);
    expect(summary.answered).toBe(3);
    expect(summary.correct).toBe(2);
    expect(summary.wrong).toBe(1);
    expect(summary.mistakes).toHaveLength(1);
    expect(summary.mistakes[0].note.midi).toBe(60);
  });

  it('klawiatura dostaje zakres poziomu z zapasem', () => {
    expect(keyboardRange(levelDef(1, 'treble'))).toEqual([57, 69]);
    expect(keyboardRange(levelDef(1, 'bass'))).toEqual([50, 62]);
  });

  it('rekord rozróżnia sposób odpowiedzi i dowolną oktawę', () => {
    expect(bestKey('treble', 1, 'training', 'instrument', false)).not.toBe(bestKey('treble', 1, 'training', 'name', false));
    expect(bestKey('treble', 1, 'training', 'instrument', false)).not.toBe(bestKey('treble', 1, 'training', 'instrument', true));
    // przy odpowiedzi nazwą oktawa nie ma znaczenia
    expect(bestKey('treble', 1, 'training', 'name', true)).toBe(bestKey('treble', 1, 'training', 'name', false));
  });
});
