import { describe, expect, it } from 'vitest';
import {
  INTERVAL_NAMES,
  INTERVAL_SETS,
  TRIAD_LABELS,
  TRIAD_SETS,
  acceptOnset,
  bestKey,
  checkNoteAnswer,
  classifyTriad,
  generateQuestion,
  intervalName,
  rotateTriad,
  scoreChoice,
  scoreEcho,
  scoreMelody,
  scoreNoteAttempt,
  summarizeSession,
  updateBest,
  type Exercise,
  type Level,
  type Rng,
} from '../src/games/earTraining';
import { isBlack } from '../src/music/theory';

/** Mały deterministyczny generator, żeby testy nie zależały od Math.random. */
function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LEVELS: Level[] = [1, 2, 3];
const WHITE_C_MAJOR = new Set([0, 2, 4, 5, 7, 9, 11]);

describe('nazwy interwałów', () => {
  it('ma tabelę 0–12 półtonów po polsku', () => {
    expect(INTERVAL_NAMES).toEqual([
      'pryma',
      'sekunda mała',
      'sekunda wielka',
      'tercja mała',
      'tercja wielka',
      'kwarta czysta',
      'tryton',
      'kwinta czysta',
      'seksta mała',
      'seksta wielka',
      'septyma mała',
      'septyma wielka',
      'oktawa',
    ]);
    for (let semitones = 0; semitones <= 12; semitones++) {
      expect(intervalName(semitones)).toBe(INTERVAL_NAMES[semitones]);
    }
  });
});

describe('generator „Powtórz dźwięk”', () => {
  it('trzyma się zakresu poziomu i zawsze gra odniesienie C4', () => {
    const ranges: Record<Level, [number, number]> = { 1: [60, 67], 2: [60, 72], 3: [55, 79] };
    for (const level of LEVELS) {
      const rng = seeded(100 + level);
      for (let i = 0; i < 300; i++) {
        const q = generateQuestion('note', level, rng);
        expect(q.exercise).toBe('note');
        expect(q.reference).toBe(60);
        expect(q.play[0].midi).toBe(60);
        expect(q.play[1].midi).toBe(q.expected[0]);
        expect(q.expected[0]).toBeGreaterThanOrEqual(ranges[level][0]);
        expect(q.expected[0]).toBeLessThanOrEqual(ranges[level][1]);
        expect(q.reveal).toEqual(q.expected);
        expect(q.maxAttempts).toBe(3);
      }
    }
  });

  it('na poziomach 1–2 gra tylko białe klawisze, a na trzecim dopuszcza czarne', () => {
    for (const level of [1, 2] as Level[]) {
      const rng = seeded(7 + level);
      for (let i = 0; i < 300; i++) expect(isBlack(generateQuestion('note', level, rng).expected[0])).toBe(false);
    }
    const rng = seeded(7);
    let black = 0;
    for (let i = 0; i < 300; i++) if (isBlack(generateQuestion('note', 3, rng).expected[0])) black++;
    expect(black).toBeGreaterThan(0);
  });
});

describe('generator „Interwały”', () => {
  it('używa wyłącznie interwałów i przycisków przypisanych do poziomu', () => {
    for (const level of LEVELS) {
      const rng = seeded(200 + level);
      for (let i = 0; i < 400; i++) {
        const q = generateQuestion('interval', level, rng);
        expect(q.exercise).toBe('interval');
        expect(q.choices).toEqual(INTERVAL_SETS[level].map(intervalName));
        expect(q.interval).toBeTypeOf('number');
        expect(INTERVAL_SETS[level]).toContain(q.interval);
        expect(q.answer).toBe(intervalName(q.interval!));
        expect(q.play.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('poziom 1 gra tylko w górę, a poziom 2 i 3 także w dół', () => {
    let descending = 0;
    for (const level of [2, 3] as Level[]) {
      const rng = seeded(300 + level);
      for (let i = 0; i < 500; i++) {
        const q = generateQuestion('interval', level, rng);
        if (q.play.length === 2 && !q.harmonic && q.play[1].midi < q.play[0].midi) descending++;
        if (level === 2) expect(q.harmonic ?? false).toBe(false);
      }
    }
    expect(descending).toBeGreaterThan(0);

    const rng = seeded(301);
    for (let i = 0; i < 300; i++) {
      const q = generateQuestion('interval', 1, rng);
      expect(q.play[1].midi).toBeGreaterThan(q.play[0].midi);
    }
  });

  it('na poziomie 3 potrafi zagrać interwał harmonicznie', () => {
    const rng = seeded(303);
    let harmonic = 0;
    for (let i = 0; i < 500; i++) {
      const q = generateQuestion('interval', 3, rng);
      if (q.harmonic && q.play.length === 2) {
        harmonic++;
        expect(q.play[0].at).toBe(q.play[1].at);
      }
    }
    expect(harmonic).toBeGreaterThan(0);
  });
});

describe('generator „Echo melodii”', () => {
  it('ma właściwą liczbę nut i gra je równo', () => {
    for (const level of LEVELS) {
      const rng = seeded(400 + level);
      for (let i = 0; i < 200; i++) {
        const q = generateQuestion('melody', level, rng);
        expect(q.exercise).toBe('melody');
        expect(q.expected).toHaveLength(q.play.length);
        if (level === 1) expect(q.expected).toHaveLength(3);
        else if (level === 2) expect(q.expected).toHaveLength(4);
        else expect([5, 6]).toContain(q.expected.length);
        expect(q.start).toBe(q.expected[0]);
        expect(q.reveal).toEqual(q.expected);
        for (let n = 1; n < q.play.length; n++) {
          expect(q.play[n].at - q.play[n - 1].at).toBeCloseTo(0.62);
          expect(q.play[n].dur).toBe(q.play[0].dur);
        }
      }
    }
  });

  it('trzyma się pięciofingeru lub gamy C-dur (poziom 3)', () => {
    for (const level of LEVELS) {
      const rng = seeded(500 + level);
      for (let i = 0; i < 200; i++) {
        const q = generateQuestion('melody', level, rng);
        for (const midi of q.expected) {
          expect(WHITE_C_MAJOR.has(((midi % 12) + 12) % 12)).toBe(true);
          if (level === 3) {
            expect(midi).toBeGreaterThanOrEqual(60);
            expect(midi).toBeLessThanOrEqual(72);
          } else {
            expect(midi).toBeGreaterThanOrEqual(60);
            expect(midi).toBeLessThanOrEqual(67);
          }
        }
      }
    }
  });
});

describe('generator „Dur czy moll?”', () => {
  it('buduje trójdźwięk w rejestrze C3–C5 i zawsze daje rozpoznawalną jakość', () => {
    for (const level of LEVELS) {
      const rng = seeded(600 + level);
      for (let i = 0; i < 300; i++) {
        const q = generateQuestion('triad', level, rng);
        const midis = q.play.map((n) => n.midi);
        expect(q.exercise).toBe('triad');
        expect(Math.min(...midis)).toBeGreaterThanOrEqual(48);
        expect(Math.max(...midis)).toBeLessThanOrEqual(88);
        expect(q.play).toHaveLength(3);
        expect(midis).toEqual(q.reveal);
        expect(q.choices).toEqual(TRIAD_SETS[level].map((quality) => TRIAD_LABELS[quality]));
        expect(TRIAD_SETS[level]).toContain(q.quality);
        expect(q.answer).toBe(TRIAD_LABELS[q.quality!]);
        expect(classifyTriad(midis)).toBe(q.quality);
      }
    }
  });

  it('poziom 1 gra postać zasadniczą, a poziom 2 przewroty', () => {
    for (const level of [1, 3] as Level[]) {
      const rng = seeded(610 + level);
      for (let i = 0; i < 200; i++) expect(generateQuestion('triad', level, rng).inversion).toBe(0);
    }
    const inversions = new Set<number>();
    const rng = seeded(612);
    for (let i = 0; i < 300; i++) {
      const q = generateQuestion('triad', 2, rng);
      expect([1, 2]).toContain(q.inversion);
      inversions.add(q.inversion!);
      expect(classifyTriad(q.play.map((n) => n.midi))).toBe(q.quality);
    }
    expect([...inversions].sort()).toEqual([1, 2]);
    // przewrót naprawdę zmienia najniższy dźwięk: to nie jest ta sama pryma co w postaci zasadniczej
    expect(rotateTriad([0, 4, 7], 1)).toEqual([4, 7, 12]);
    expect(rotateTriad([0, 4, 7], 2)).toEqual([7, 12, 16]);
  });

  it('poziom 1 i 2 nie gra zmniejszonego ani zwiększonego', () => {
    for (const level of [1, 2] as Level[]) {
      const rng = seeded(700 + level);
      for (let i = 0; i < 300; i++) {
        const q = generateQuestion('triad', level, rng);
        expect(['major', 'minor']).toContain(q.quality);
      }
    }
  });

  it('poziom 3 miesza cztery jakości i oba sposoby gry', () => {
    const rng = seeded(703);
    const qualities = new Set<string>();
    let block = 0;
    let broken = 0;
    for (let i = 0; i < 500; i++) {
      const q = generateQuestion('triad', 3, rng);
      qualities.add(q.quality!);
      expect(q.play).toHaveLength(3);
      if (q.play[0].at === q.play[1].at && q.play[1].at === q.play[2].at) block++;
      else broken++;
    }
    expect([...qualities].sort()).toEqual(['augmented', 'diminished', 'major', 'minor']);
    expect(block).toBeGreaterThan(0);
    expect(broken).toBeGreaterThan(0);
  });
});

describe('bramka ataków', () => {
  it('przyjmuje pierwszy atak, a dwa w tej samej chwili albo bardzo blisko to jeden atak', () => {
    expect(acceptOnset(null, 1000)).toBe(true);
    expect(acceptOnset(1000, 1000)).toBe(false);
    expect(acceptOnset(1000, 1120)).toBe(false);
    expect(acceptOnset(1000, 1150)).toBe(true);
    expect(acceptOnset(1000, 2000)).toBe(true);
  });
});

describe('ocena echa melodii', () => {
  it('przyznaje częściowe punkty za nuty we właściwej kolejności', () => {
    expect(scoreEcho([60, 62, 64], [60, 62, 64])).toEqual({ matched: 3, total: 3, extras: 0, ratio: 1, perfect: true });
    const partial = scoreEcho([60, 62, 64], [60, 61, 64]);
    expect(partial.matched).toBe(2);
    expect(partial.ratio).toBeCloseTo(2 / 3);
    expect(partial.perfect).toBe(false);
  });

  it('dodatkowe dźwięki nie zjadają poprawnych nut, ale psują „idealnie”', () => {
    const extra = scoreEcho([60, 62, 64], [60, 60, 62, 64]);
    expect(extra.matched).toBe(3);
    expect(extra.extras).toBe(1);
    expect(extra.perfect).toBe(false);
  });

  it('liczy kolejność, a nie tylko zbiór dźwięków', () => {
    const reversed = scoreEcho([60, 62, 64], [64, 62, 60]);
    expect(reversed.matched).toBe(1);
    expect(reversed.perfect).toBe(false);
    const swapped = scoreEcho([60, 62, 64], [60, 64, 62]);
    expect(swapped.matched).toBe(2);
    expect(swapped.perfect).toBe(false);
  });
});

describe('rozpoznawanie trójdźwięku', () => {
  it('rozpoznaje cztery jakości i odrzuca inne kształty', () => {
    expect(classifyTriad([60, 64, 67])).toBe('major');
    expect(classifyTriad([60, 63, 67])).toBe('minor');
    expect(classifyTriad([60, 63, 66])).toBe('diminished');
    expect(classifyTriad([60, 64, 68])).toBe('augmented');
    expect(classifyTriad([60, 62, 67])).toBe('unknown');
    expect(classifyTriad([60, 64])).toBe('unknown');
  });

  it('rozpoznaje jakość także w przewrotach', () => {
    expect(classifyTriad([64, 67, 72])).toBe('major'); // C-dur, I przewrót
    expect(classifyTriad([67, 72, 76])).toBe('major'); // C-dur, II przewrót
    expect(classifyTriad([63, 67, 72])).toBe('minor'); // c-moll, I przewrót
    expect(classifyTriad([67, 72, 75])).toBe('minor'); // c-moll, II przewrót
  });
});

describe('tolerancja oktawowa mikrofonu', () => {
  const micNote = { source: 'mic', exercise: 'note' } as const;

  it('wybacza oktawę tylko dla niskiego dźwięku z mikrofonu w „Powtórz dźwięk”', () => {
    expect(checkNoteAnswer(55, 43, micNote)).toEqual({ correct: true, octaveForgiven: true });
    expect(checkNoteAnswer(55, 43, { source: 'midi', exercise: 'note' })).toEqual({ correct: false, octaveForgiven: false });
    expect(checkNoteAnswer(55, 43, { source: 'mic', exercise: 'melody' })).toEqual({ correct: false, octaveForgiven: false });
    expect(checkNoteAnswer(60, 48, micNote).correct).toBe(false); // C3 to jeszcze nie „poniżej C3”
    expect(checkNoteAnswer(55, 47, micNote).correct).toBe(false); // inna klasa wysokości
    expect(checkNoteAnswer(55, 55, micNote)).toEqual({ correct: true, octaveForgiven: false });
  });
});

describe('punktacja', () => {
  it('kara za podpowiedź i kolejne próby jest przewidywalna', () => {
    expect(scoreChoice(true)).toBe(1);
    expect(scoreChoice(true, 1)).toBeCloseTo(0.8);
    expect(scoreChoice(false, 2)).toBe(0);
    expect(scoreNoteAttempt(1)).toBe(1);
    expect(scoreNoteAttempt(2)).toBe(0.7);
    expect(scoreNoteAttempt(3)).toBe(0.4);
    expect(scoreNoteAttempt(1, 1)).toBeCloseTo(0.8);
    expect(scoreMelody(2, 3)).toBeCloseTo(2 / 3);
    expect(scoreMelody(2, 3, 1)).toBeCloseTo((2 / 3) * 0.8);
  });
});

describe('wyniki i rekordy', () => {
  it('aktualizuje rekord tylko dla wyższego wyniku i osobno dla poziomów', () => {
    const first = updateBest({}, 'note', 1, 0.8);
    expect(first.record).toBe(true);
    expect(first.percent).toBe(80);
    expect(first.best[bestKey('note', 1)]).toBe(80);

    const lower = updateBest(first.best, 'note', 1, 0.7);
    expect(lower.record).toBe(false);
    expect(lower.best[bestKey('note', 1)]).toBe(80);

    const higher = updateBest(lower.best, 'note', 1, 0.92);
    expect(higher.record).toBe(true);
    expect(higher.best[bestKey('note', 1)]).toBe(92);

    const otherLevel = updateBest(higher.best, 'note', 2, 0.5);
    expect(otherLevel.record).toBe(true);
    expect(otherLevel.best[bestKey('note', 1)]).toBe(92);
    expect(otherLevel.best[bestKey('note', 2)]).toBe(50);
  });

  it('podsumowuje sesję z częściowymi punktami', () => {
    const summary = summarizeSession([
      { score: 1, correct: true, hints: 0, firstTry: true },
      { score: 0.5, correct: false, hints: 1 },
      { score: 0.8, correct: true, hints: 1 },
    ]);
    expect(summary.total).toBe(3);
    expect(summary.correct).toBe(2);
    expect(summary.firstTry).toBe(1);
    expect(summary.hinted).toBe(2);
    expect(summary.accuracy).toBeCloseTo(2.3 / 3);
    expect(summary.points).toBeCloseTo(7.7);
  });
});

describe('generator jest deterministyczny dla tego samego ziarna', () => {
  it('daje identyczne pytania', () => {
    const exercises: Exercise[] = ['note', 'interval', 'melody', 'triad'];
    for (const exercise of exercises) {
      const a = generateQuestion(exercise, 2, seeded(1234));
      const b = generateQuestion(exercise, 2, seeded(1234));
      expect(a).toEqual(b);
    }
  });
});
