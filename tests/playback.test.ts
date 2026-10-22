import { describe, expect, it } from 'vitest';
import { pedalPressedAt, pedalSpans, playbackNotes } from '../src/music/playback';
import { defaultSpelling } from '../src/music/theory';
import type { DynamicLevel, DynamicMark, Hairpin, PedalMark } from '../src/music/marks';
import type { Hand, NoteEvent, Song, SongStats } from '../src/music/types';

let nextId = 1;

function note(hand: Hand, start: number, dur: number, midi = 60): NoteEvent {
  return { id: nextId++, midi, start, dur, hand, voice: 0, spelling: defaultSpelling(midi) };
}

const STATS: SongStats = { noteCount: 0, seconds: 0, notesPerSecond: 0, maxChord: 0, blackKeys: 0, span: 0, complexity: 0 };

function makeSong(
  notes: NoteEvent[],
  extra: Partial<Pick<Song, 'pedal' | 'dynamics' | 'hairpins' | 'bpm' | 'totalBeats'>> = {},
): Song {
  return {
    id: 'test',
    title: 'Test',
    composer: 'Test',
    level: 1,
    category: 'ćwiczenie',
    bpm: 60,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C',
    notes,
    totalBeats: 8,
    barLength: 4,
    pickup: 0,
    pulse: 1,
    hands: ['R', 'L'],
    range: [48, 72],
    stats: STATS,
    ...extra,
  };
}

const dynamic = (beat: number, level: DynamicLevel, hand: Hand = 'R'): DynamicMark => ({ beat, level, hand });

function pedal(points: [number, PedalMark['kind']][]): PedalMark[] {
  return points.map(([beat, kind]) => ({ beat, kind }));
}

function hairpin(start: number, end: number, kind: Hairpin['kind'], hand: Hand = 'R'): Hairpin {
  return { start, end, kind, hand };
}

describe('pedalSpans', () => {
  it('łączy wciśnięcie z puszczeniem i dzieli na zmianie', () => {
    expect(pedalSpans(pedal([[0, 'down'], [2, 'change'], [5, 'up']]), 8)).toEqual([
      { start: 0, end: 2, change: true },
      { start: 2, end: 5 },
    ]);
  });

  it('domyka pedał na końcu utworu i ignoruje puszczenie bez wciśnięcia', () => {
    expect(pedalSpans(pedal([[1, 'up'], [2, 'down']]), 8)).toEqual([{ start: 2, end: 8 }]);
  });
});

describe('playbackNotes', () => {
  it('bez znaczników zostawia nuty bez zmian i siłę mf', () => {
    const song = makeSong([note('R', 0, 1, 60), note('L', 1, 2, 48)]);
    expect(playbackNotes(song)).toEqual([
      { midi: 60, start: 0, dur: 1, vel: 0.7 },
      { midi: 48, start: 1, dur: 2, vel: 0.7 },
    ]);
  });

  it('pedał wydłuża nuty do puszczenia, ale nie te rozpoczęte po puszczeniu', () => {
    const song = makeSong([note('R', 0, 1), note('R', 1, 0.5), note('R', 5, 1)], {
      pedal: pedal([
        [0, 'down'],
        [4, 'up'],
      ]),
    });
    const out = playbackNotes(song);
    expect(out.map((n) => n.dur)).toEqual([4, 3, 1]);
  });

  it('zmiana pedału ucina wybrzmiewanie poprzednich nut i od razu podtrzymuje następne', () => {
    const song = makeSong([note('R', 0, 1), note('R', 2, 1)], {
      pedal: pedal([
        [0, 'down'],
        [2, 'change'],
        [6, 'up'],
      ]),
    });
    expect(playbackNotes(song).map((n) => n.dur)).toEqual([2, 4]);
  });

  it('nuta trzymana palcem dłużej niż pedał brzmi do puszczenia klawisza', () => {
    const song = makeSong([note('R', 0, 4), note('R', 2, 1)], {
      pedal: pedal([
        [0, 'down'],
        [2, 'change'],
        [6, 'up'],
      ]),
    });
    expect(playbackNotes(song).map((n) => n.dur)).toEqual([4, 4]);
  });

  it('ogranicza podtrzymanie do 6 s w tempie utworu', () => {
    const slow = makeSong([note('R', 0, 1)], {
      bpm: 60,
      pedal: pedal([
        [0, 'down'],
        [20, 'up'],
      ]),
    });
    expect(playbackNotes(slow)[0].dur).toBe(6);

    const fast = makeSong([note('R', 0, 1)], {
      bpm: 120,
      pedal: pedal([
        [0, 'down'],
        [20, 'up'],
      ]),
    });
    expect(playbackNotes(fast)[0].dur).toBe(12);
  });

  it('bierze dynamikę obowiązującą w chwili nuty, osobno dla rąk', () => {
    const song = makeSong([note('R', 0, 1, 60), note('L', 0, 1, 48), note('R', 4, 1, 62), note('L', 4, 1, 50)], {
      dynamics: [dynamic(0, 'pp', 'R'), dynamic(0, 'ff', 'L'), dynamic(4, 'mf', 'R')],
    });
    expect(playbackNotes(song).map((n) => n.vel)).toEqual([0.35, 1, 0.7, 1]);
  });

  it('interpoluje dynamikę w widełkach do następnego znaku', () => {
    const song = makeSong([note('R', 0, 1), note('R', 2, 1), note('R', 4, 1)], {
      dynamics: [dynamic(0, 'p', 'R'), dynamic(4, 'f', 'R')],
      hairpins: [hairpin(0, 4, 'cresc', 'R')],
    });
    const vels = playbackNotes(song).map((n) => n.vel);
    expect(vels[0]).toBeCloseTo(0.5, 6);
    expect(vels[1]).toBeCloseTo(0.675, 6);
    expect(vels[2]).toBeCloseTo(0.85, 6);
  });

  it('bez następnej dynamiki idzie o jeden stopień i trzyma osiągnięty poziom', () => {
    const song = makeSong([note('R', 2, 1), note('R', 4, 1), note('R', 6, 1)], {
      hairpins: [hairpin(0, 4, 'cresc', 'R')],
    });
    const vels = playbackNotes(song).map((n) => n.vel);
    expect(vels[0]).toBeCloseTo(0.775, 6);
    expect(vels[1]).toBeCloseTo(0.85, 6);
    expect(vels[2]).toBeCloseTo(0.85, 6);
  });

  it('kolejne widełki startują z poziomu osiągniętego przez poprzednie', () => {
    const song = makeSong([note('R', 1, 1), note('R', 2, 1), note('R', 3, 1)], {
      hairpins: [hairpin(0, 2, 'cresc', 'R'), hairpin(2, 4, 'dim', 'R')],
    });
    const vels = playbackNotes(song).map((n) => n.vel);
    expect(vels[0]).toBeCloseTo(0.775, 6);
    expect(vels[1]).toBeCloseTo(0.85, 6);
    expect(vels[2]).toBeCloseTo(0.775, 6);
  });

  it('dwa widełki jednej ręki zaczęte w tej samej chwili (dwa głosy) nie zapętlają liczenia', () => {
    const song = makeSong([note('R', 1, 1), note('R', 3, 1)], {
      hairpins: [hairpin(0, 4, 'cresc', 'R'), hairpin(0, 2, 'dim', 'R')],
    });
    const vels = playbackNotes(song).map((n) => n.vel);
    // pierwsze z równoczesnych widełek ma pierwszeństwo; poziom startowy to mf z braku dynamiki
    expect(vels[0]).toBeCloseTo(0.7 + (0.85 - 0.7) * 0.25, 6);
    expect(vels[1]).toBeCloseTo(0.7 + (0.85 - 0.7) * 0.75, 6);
  });

  it('widełki i dynamika jednej ręki nie zmieniają drugiej', () => {
    const song = makeSong([note('R', 2, 1, 60), note('L', 2, 1, 48)], {
      dynamics: [dynamic(0, 'ff', 'L')],
      hairpins: [hairpin(0, 4, 'dim', 'R')],
    });
    const vels = playbackNotes(song).map((n) => n.vel);
    expect(vels[0]).toBeCloseTo(0.65, 6);
    expect(vels[1]).toBe(1);
  });

  it('przetwarza tylko podane nuty (np. wybraną rękę)', () => {
    const song = makeSong([note('R', 0, 1, 60), note('L', 1, 1, 48)], {
      pedal: pedal([
        [0, 'down'],
        [4, 'up'],
      ]),
    });
    expect(playbackNotes(song, [song.notes[1]])).toEqual([{ midi: 48, start: 1, dur: 3, vel: 0.7 }]);
  });
});

describe('pedalPressedAt', () => {
  const marks = pedal([
    [0, 'down'],
    [2, 'up'],
    [3, 'down'],
    [4, 'change'],
  ]);

  it('świeci między wciśnięciem a puszczeniem oraz od zmiany', () => {
    expect(pedalPressedAt(marks, 0)).toBe(true);
    expect(pedalPressedAt(marks, 1.9)).toBe(true);
    expect(pedalPressedAt(marks, 2)).toBe(false);
    expect(pedalPressedAt(marks, 3.5)).toBe(true);
    expect(pedalPressedAt(marks, 4)).toBe(true);
  });

  it('bez pedału jest zawsze zgaszony', () => {
    expect(pedalPressedAt(undefined, 1)).toBe(false);
    expect(pedalPressedAt([], 1)).toBe(false);
  });
});
