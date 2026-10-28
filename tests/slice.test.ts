import { describe, expect, it } from 'vitest';
import { ExerciseEngine } from '../src/engine/ExerciseEngine';
import { barEnd, barOfBeat, barRange } from '../src/music/bars';
import { sliceSong } from '../src/music/slice';
import { parseSong } from '../src/music/song';
import type { SongDef } from '../src/music/types';

const base: SongDef = {
  id: 'slice-base',
  title: 'Slice',
  composer: 'x',
  level: 1,
  category: 'ćwiczenie',
  bpm: 60,
  timeSig: [4, 4],
  keySig: 0,
  keyName: 'C',
  R: 'C4w | D4w | E4w | F4w |',
  L: 'C3w | rw | E3w | rw |',
};

const pickupDef: SongDef = {
  id: 'slice-pickup',
  title: 'Slice z przedtaktem',
  composer: 'x',
  level: 1,
  category: 'ćwiczenie',
  bpm: 60,
  timeSig: [4, 4],
  keySig: 0,
  keyName: 'C',
  R: 'G4q | C4h D4h | E4w | F4h G4h |',
};

const shortDef: SongDef = {
  id: 'slice-short',
  title: 'Slice z krótkim ostatnim taktem',
  composer: 'x',
  level: 1,
  category: 'ćwiczenie',
  bpm: 60,
  timeSig: [4, 4],
  keySig: 0,
  keyName: 'C',
  R: 'C4w | D4w | E4h |',
};

const baseSong = parseSong(base).song;
const pickupSong = parseSong(pickupDef).song;
const shortSong = parseSong(shortDef).song;

describe('sliceSong', () => {
  it('wycina takty bez przedtaktu i zachowuje id oraz oryginalne początki', () => {
    const sliced = sliceSong(baseSong, 2, 3);
    const expected = baseSong.notes.filter((n) => n.start >= 4 && n.start < 12);
    expect(sliced.notes.map((n) => [n.id, n.midi, n.start, n.hand])).toEqual(expected.map((n) => [n.id, n.midi, n.start, n.hand]));
    expect(sliced.notes.map((n) => [n.spelling.letter, n.spelling.acc, n.finger])).toEqual(
      expected.map((n) => [n.spelling.letter, n.spelling.acc, n.finger]),
    );
    expect(sliced.totalBeats).toBe(barEnd(baseSong, 3));
    expect(sliced.notes.map((n) => n.start)).toEqual([4, 8, 8]);
  });

  it('przedtakt jest taktem 0, a jego wycinek kończy się na pickupie', () => {
    expect(barRange(pickupSong)).toEqual({ first: 0, last: 3 });
    const pickup = sliceSong(pickupSong, 0, 0);
    expect(pickup.notes.map((n) => [n.midi, n.start])).toEqual([[67, 0]]);
    expect(pickup.totalBeats).toBe(pickupSong.pickup);
    expect(pickup.pickup).toBe(pickupSong.pickup);
    expect(pickup.barLength).toBe(pickupSong.barLength);

    const bars = sliceSong(pickupSong, 1, 2);
    expect(bars.notes.map((n) => [n.midi, n.start])).toEqual([
      [60, 1],
      [62, 3],
      [64, 5],
    ]);
    expect(bars.totalBeats).toBe(9);
  });

  it('pomija nuty spoza zakresu i przelicza ręce, zakres oraz statystyki', () => {
    const sliced = sliceSong(baseSong, 2, 3);
    expect(sliced.notes.every((n) => n.start >= 4 && n.start < 12)).toBe(true);
    expect(sliced.hands).toEqual(['R', 'L']);
    expect(sliced.range).toEqual([52, 64]);
    expect(sliced.stats.noteCount).toBe(3);
    expect(sliced.stats.seconds).toBe((12 * 60) / 60);
    expect(sliced.stats.maxChord).toBe(2);

    const rightOnly = sliceSong(baseSong, 2, 2);
    expect(rightOnly.hands).toEqual(['R']);
    expect(rightOnly.range).toEqual([62, 62]);
    expect(rightOnly.stats.noteCount).toBe(1);
    expect(rightOnly.notes[0].finger).toBe(baseSong.notes.find((n) => n.midi === 62)!.finger);
  });

  it('krótki ostatni takt kończy wycinek na końcu utworu', () => {
    expect(shortSong.totalBeats).toBe(10);
    expect(barRange(shortSong)).toEqual({ first: 1, last: 3 });
    const sliced = sliceSong(shortSong, 2, 3);
    expect(sliced.notes.map((n) => [n.midi, n.start])).toEqual([
      [62, 4],
      [64, 8],
    ]);
    expect(sliced.totalBeats).toBe(10);
  });

  it('cały zakres zwraca ten sam obiekt, a zakresy spoza utworu są przycinane', () => {
    expect(sliceSong(baseSong, 1, 4)).toBe(baseSong);
    expect(sliceSong(baseSong, -3, 99)).toBe(baseSong);
    expect(sliceSong(baseSong, 4, 1)).toBe(baseSong);
    expect(sliceSong(baseSong, 2, 99).notes.map((n) => n.start)).toEqual([4, 8, 8, 12]);
    expect(sliceSong(baseSong, 99, 99).notes.map((n) => n.start)).toEqual([12]);
  });

  it('zachowuje przesunięcie numeracji przy wycinaniu fragmentu', () => {
    const shifted = parseSong({ ...base, id: 'slice-offset', barOffset: 8 }).song;
    const sliced = sliceSong(shifted, 10, 11);
    expect(sliced.barOffset).toBe(8);
    expect(barOfBeat(sliced, 4)).toBe(10);
    expect(barOfBeat(sliced, 8)).toBe(11);
  });

  it('silnik na wycinku kończy tryb „czekaj na mnie” po zagraniu dokładnie jego nut', () => {
    const sliced = sliceSong(baseSong, 2, 4);
    const e = new ExerciseEngine(sliced, { hands: 'both', mode: 'wait', tempo: 1, countIn: false });
    e.start(0);
    expect(e.steps[0].start).toBe(4);
    for (const n of sliced.notes) e.noteOn(n.midi, 1);
    expect(e.done).toBe(true);
    const r = e.result();
    expect(r.hits).toBe(sliced.notes.length);
    expect(r.total).toBe(sliced.notes.length);
    expect(r.missed).toBe(0);
    expect(r.wrong).toBe(0);
  });
});
