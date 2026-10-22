import { describe, expect, it } from 'vitest';
import { defaultSpelling } from '../src/music/theory';
import type { Hand, NoteEvent } from '../src/music/types';
import {
  accidentalColumns,
  barSpans,
  beamGroups,
  beatGroupLength,
  restsFor,
  secondOffsets,
  spacingMap,
  splitIntoSymbols,
  stemDirection,
  tripletGroups,
  xAt,
} from '../src/ui/render/staffLayout';

let nextId = 1;

function note(hand: Hand, voice: number, start: number, dur: number, midi = 60): NoteEvent {
  return { id: nextId++, midi, start, dur, hand, voice, spelling: defaultSpelling(midi) };
}

function durations(symbols: { dur: number }[]): number[] {
  return symbols.map((s) => Math.round(s.dur * 1000) / 1000);
}

describe('barSpans', () => {
  it('numeruje przedtakt jako 0, a pierwszy pełny takt jako 1', () => {
    expect(barSpans(0.5, 1.5, 3.5)).toEqual([
      { index: 0, start: 0, end: 0.5 },
      { index: 1, start: 0.5, end: 2 },
      { index: 2, start: 2, end: 3.5 },
    ]);
  });

  it('bez przedtaktu zaczyna od taktu 1', () => {
    expect(barSpans(0, 4, 8)).toEqual([
      { index: 1, start: 0, end: 4 },
      { index: 2, start: 4, end: 8 },
    ]);
  });

  it('grupa metryczna: ćwierćnuta w metrach prostych, ćwierćnuta z kropką w złożonych', () => {
    expect(beatGroupLength([2, 4])).toBe(1);
    expect(beatGroupLength([3, 4])).toBe(1);
    expect(beatGroupLength([4, 4])).toBe(1);
    expect(beatGroupLength([3, 8])).toBe(1.5);
    expect(beatGroupLength([6, 8])).toBe(1.5);
    expect(beatGroupLength([9, 8])).toBe(1.5);
    expect(beatGroupLength([12, 8])).toBe(1.5);
  });
});

describe('splitIntoSymbols', () => {
  it('dzieli 2,5 ćwierćnuty na półnutę i ósemkę', () => {
    const s = splitIntoSymbols(0, 2.5, [0, 4, 8], 1);
    expect(s.map((x) => [x.base, x.dots])).toEqual([[2, 0], [0.5, 0]]);
    expect(durations(s)).toEqual([2, 0.5]);
  });

  it('dzieli nutę na linii taktowej', () => {
    const s = splitIntoSymbols(3.5, 2.5, [0, 4, 8], 1);
    expect(durations(s)).toEqual([0.5, 2]);
    expect(s[0].start).toBe(3.5);
    expect(s[1].start).toBe(4);
  });

  it('zapisuje wartości z kropką, gdy mieszczą się w strukturze', () => {
    const dottedEighth = splitIntoSymbols(0, 0.75, [0, 4], 1);
    expect(dottedEighth).toEqual([{ start: 0, dur: 0.75, base: 0.5, dots: 1, triplet: false }]);
    expect(splitIntoSymbols(0, 1.5, [0, 4], 1)[0]).toMatchObject({ base: 1, dots: 1 });
    expect(splitIntoSymbols(0, 3, [0, 4], 1)[0]).toMatchObject({ base: 2, dots: 1 });
  });

  it('rozpoczyna podział od pulsu, gdy nuta zaczyna się na „i”', () => {
    const s = splitIntoSymbols(0.5, 2, [0, 4], 1);
    expect(durations(s)).toEqual([0.5, 1.5]);
    expect(s[1].start).toBe(1);
  });

  it('w 6/8 cały takt to półnuta z kropką, a puls to ćwierćnuta z kropką', () => {
    const wholeBar = splitIntoSymbols(0, 3, [0, 3, 6], beatGroupLength([6, 8]));
    expect(wholeBar).toHaveLength(1);
    expect(wholeBar[0]).toMatchObject({ dur: 3, base: 2, dots: 1 });
    const oneBeat = splitIntoSymbols(0, 1.5, [0, 3, 6], beatGroupLength([6, 8]));
    expect(oneBeat[0]).toMatchObject({ dur: 1.5, base: 1, dots: 1 });
  });

  it('zostawia triolę jako jeden symbol o nominalnej wartości', () => {
    const s = splitIntoSymbols(0, 1 / 3, [0, 4], 1);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ base: 0.5, dots: 0, triplet: true });
  });

  it('nie używa kropek dłuższych niż dozwolone (pauzy)', () => {
    const s = splitIntoSymbols(1, 3, [0], 1, { maxDottedValue: 1 });
    expect(durations(s)).toEqual([2, 1]);
    expect(s.every((x) => x.dots === 0)).toBe(true);
  });
});

describe('grupy belek', () => {
  const eighths = (from: number, count: number) =>
    Array.from({ length: count }, (_, i) => ({ start: from + i * 0.5, dur: 0.5, voice: 0 }));

  it('4/4 — ósemki wiąże w obrębie ćwierćnuty', () => {
    const groups = beamGroups(eighths(0, 8), [4, 4], 0);
    expect(groups.map((g) => g.length)).toEqual([2, 2, 2, 2]);
    expect(groups.map((g) => g[0].start)).toEqual([0, 1, 2, 3]);
  });

  it('3/4 — ósemki nie przekraczają pulsu', () => {
    const groups = beamGroups(eighths(0, 5), [3, 4], 0);
    expect(groups.map((g) => g.length)).toEqual([2, 2]);
  });

  it('6/8 — grupa to ćwierćnuta z kropką (3 ósemki)', () => {
    const groups = beamGroups(eighths(0, 6), [6, 8], 0);
    expect(groups.map((g) => g.length)).toEqual([3, 3]);
    expect(groups[0].map((g) => g.start)).toEqual([0, 0.5, 1]);
  });

  it('3/8 — cały takt to jedna grupa', () => {
    const groups = beamGroups(eighths(0, 3), [3, 8], 0);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toHaveLength(3);
  });

  it('pauza i przerwa w brzmieniu przerywają belkę', () => {
    const withRest = beamGroups(
      [
        { start: 0, dur: 0.5, voice: 0 },
        { start: 0.5, dur: 0.5, voice: 0, rest: true },
        { start: 1, dur: 0.5, voice: 0 },
        { start: 1.5, dur: 0.5, voice: 0 },
      ],
      [4, 4],
      0,
    );
    expect(withRest.map((g) => g.map((x) => x.start))).toEqual([[1, 1.5]]);
    expect(beamGroups(eighths(0, 1).concat(eighths(1, 1)), [4, 4], 0)).toEqual([]);
  });

  it('szesnastki i grupy mieszane', () => {
    const sixteenths = beamGroups(
      [0, 0.25, 0.5, 0.75].map((start) => ({ start, dur: 0.25, voice: 0 })),
      [4, 4],
      0,
    );
    expect(sixteenths).toHaveLength(1);
    expect(sixteenths[0]).toHaveLength(4);
    const mixed = beamGroups(
      [
        { start: 0, dur: 0.5, voice: 0 },
        { start: 0.5, dur: 0.25, voice: 0 },
        { start: 0.75, dur: 0.25, voice: 0 },
      ],
      [4, 4],
      0,
    );
    expect(mixed).toHaveLength(1);
    expect(mixed[0]).toHaveLength(3);
  });
});

describe('pauzy', () => {
  it('pusty pełny takt dostaje pauzę całotaktową', () => {
    const notes = [note('R', 0, 0, 1)];
    const rests = restsFor(notes, { hands: 'R', barLength: 4, pickup: 0, totalBeats: 8, beatGroup: 1 });
    const whole = rests.filter((r) => r.wholeBar);
    expect(whole).toHaveLength(1);
    expect(whole[0]).toMatchObject({ start: 4, dur: 4 });
  });

  it('pusty krótki takt końcowy dostaje pauzę całotaktową', () => {
    const notes = [note('R', 0, 0, 1)];
    const rests = restsFor(notes, { hands: 'R', barLength: 4, pickup: 0, totalBeats: 5, beatGroup: 1 });
    expect(rests.find((r) => r.start === 4)).toMatchObject({ dur: 1, wholeBar: true });
  });

  it('przedtakt wypełnia zwykła pauza, nie całotaktowa', () => {
    const notes = [note('R', 0, 0.5, 1.5)];
    const rests = restsFor(notes, { hands: 'R', barLength: 1.5, pickup: 0.5, totalBeats: 3.5, beatGroup: 1.5 });
    expect(rests[0]).toMatchObject({ start: 0, dur: 0.5, wholeBar: false });
    expect(rests.some((r) => r.wholeBar && r.start === 2)).toBe(true);
  });

  it('wypełnia przerwę zgodnie z pulsami, nie od początku pauzy', () => {
    const notes = [note('R', 0, 0, 1.5), note('R', 0, 2.5, 1.5)];
    const rests = restsFor(notes, { hands: 'R', barLength: 4, pickup: 0, totalBeats: 4, beatGroup: 1 });
    expect(rests.map((r) => [r.start, r.dur])).toEqual([
      [1.5, 0.5],
      [2, 0.5],
    ]);
  });

  it('pauzy głosu 1 tylko w taktach, w których ten głos gra', () => {
    const notes = [note('R', 0, 0, 8), note('R', 1, 5, 1, 64)];
    const rests = restsFor(notes, { hands: 'R', barLength: 4, pickup: 0, totalBeats: 8, beatGroup: 1 });
    expect(rests.every((r) => r.voice === 1)).toBe(true);
    expect(rests.every((r) => r.start >= 4 && !r.wholeBar)).toBe(true);
    expect(rests.map((r) => [r.start, r.dur])).toEqual([
      [4, 1],
      [6, 2],
    ]);
  });

  it('nie tworzy pauz dla niewyświetlanej dłoni', () => {
    const notes = [note('R', 0, 0, 4), note('L', 0, 0, 1)];
    const rests = restsFor(notes, { hands: 'R', barLength: 4, pickup: 0, totalBeats: 8, beatGroup: 1 });
    expect(rests.every((r) => r.hand === 'R')).toBe(true);
  });
});

describe('kierunek laseczki i sekundy', () => {
  it('dwa głosy: 0 do góry, 1 w dół', () => {
    expect(stemDirection([10, 40], 34, 0, true)).toBe(true);
    expect(stemDirection([40], 34, 1, true)).toBe(false);
  });

  it('jeden głos według średniej wysokości', () => {
    expect(stemDirection([20, 21], 34, 0, false)).toBe(true);
    expect(stemDirection([40, 41], 34, 0, false)).toBe(false);
  });

  it('oznacza nuty o sekundę od sąsiada, naprzemiennie', () => {
    expect(secondOffsets([30, 31])).toEqual([0, 1]);
    expect(secondOffsets([31, 30])).toEqual([1, 0]);
    expect(secondOffsets([30, 31, 32])).toEqual([0, 1, 0]);
    expect(secondOffsets([30, 32])).toEqual([0, 0]);
  });

  it('przy lasce w dół przesuwa w lewo niższą nutę sekundy (liczy od góry)', () => {
    expect(secondOffsets([30, 31], false)).toEqual([1, 0]);
    expect(secondOffsets([30, 31, 32], false)).toEqual([0, 1, 0]);
    expect(secondOffsets([29, 30, 31, 32], false)).toEqual([1, 0, 1, 0]);
  });
});

describe('znaki chromatyczne w akordzie', () => {
  it('znaki co najmniej o septymę dzielą kolumnę', () => {
    expect(accidentalColumns([30, 37])).toEqual([0, 0]);
  });

  it('bliższe znaki idą do kolejnych kolumn, od najwyższego', () => {
    expect(accidentalColumns([30, 32, 34])).toEqual([2, 1, 0]);
    expect(accidentalColumns([30, 34, 37])).toEqual([0, 1, 0]);
  });
});

describe('mapa odstępów', () => {
  it('bez kolizji odstępy są proporcjonalne do czasu', () => {
    const map = spacingMap([{ beat: 0, left: 0.7, right: 0.7 }, { beat: 1, left: 0.7, right: 0.7 }, { beat: 3, left: 0.7, right: 0.7 }], 4);
    expect(map.xs).toEqual([0, 4, 12]);
    expect(xAt(map, 2)).toBeCloseTo(8);
  });

  it('rozsuwa kolumny, gdy symbole by się zderzyły', () => {
    const map = spacingMap([{ beat: 0, left: 0.7, right: 0.7 }, { beat: 0.25, left: 3, right: 0.7 }], 4);
    expect(map.xs[1]).toBeCloseTo(0.7 + 3 + 0.4);
  });

  it('łączy kolumny w tym samym miejscu i ekstrapoluje poza mapą', () => {
    const map = spacingMap([{ beat: 1, left: 0.5, right: 0.5 }, { beat: 1, left: 2, right: 1 }, { beat: 0, left: 0, right: 0 }], 3);
    expect(map.beats).toEqual([0, 1]);
    expect(map.xs[1]).toBeCloseTo(3);
    expect(xAt(map, -1)).toBeCloseTo(-3);
    expect(xAt(map, 2)).toBeCloseTo(6);
  });
});

describe('triole', () => {
  const triplet = (start: number, dur = 1 / 3) => ({ start, dur, voice: 0, triplet: true });

  it('grupuje trzy ósemki triolowe', () => {
    const groups = tripletGroups([triplet(0), triplet(1 / 3), triplet(2 / 3)], 4, 0);
    expect(groups).toHaveLength(1);
    expect(groups[0].start).toBe(0);
    expect(groups[0].end).toBe(1);
    expect(groups[0].notes).toHaveLength(3);
  });

  it('sześć triol tworzy dwie grupy', () => {
    const events = [0, 1, 2, 3, 4, 5].map((i) => triplet(i / 3));
    const groups = tripletGroups(events, 4, 0);
    expect(groups).toHaveLength(2);
    expect(groups[0].notes[0].start).toBe(0);
    expect(groups[1].notes[0].start).toBe(1);
  });

  it('przerwa przerywa grupę', () => {
    const groups = tripletGroups([triplet(0), triplet(0.5), triplet(1)], 4, 0);
    expect(groups).toEqual([]);
  });

  it('obsługuje triole ćwierćnutowe i nie miesza taktów', () => {
    const quarters = tripletGroups([triplet(0, 2 / 3), triplet(2 / 3, 2 / 3), triplet(4 / 3, 2 / 3)], 4, 0);
    expect(quarters).toHaveLength(1);
    const acrossBar = tripletGroups([triplet(3.8, 1 / 3), triplet(4.1, 1 / 3), triplet(4.4, 1 / 3)], 4, 0);
    expect(acrossBar).toEqual([]);
  });
});
