import { describe, expect, it } from 'vitest';
import { CLASSICAL_SONGS } from '../src/data/library/classical';
import { parseSong, computeSteps } from '../src/music/song';
import { parseTrack } from '../src/music/notation';
import type { Hand, SongDef } from '../src/music/types';

interface Expectation {
  id: string;
  bars: number;
  pickup: number;
  timeSig: [number, number];
  keySig: number;
  keyName: string;
  /** Pierwsze dźwięki każdego głosu ręki, w kolejności zapisu. */
  firstR: number[][];
  firstL: number[][];
  notesR: number;
  notesL: number;
}

// Liczby taktów i pierwsze dźwięki odczytane z plików .ly Mutopia Project
// i potwierdzone wygenerowanym z nich MIDI (patrz komentarze przy utworach).
const EXPECTATIONS: Expectation[] = [
  {
    id: 'menuet-gmoll',
    bars: 64, pickup: 0, timeSig: [3, 4], keySig: -2, keyName: 'g-moll',
    firstR: [[82], [62, 65]], firstL: [[55]], notesR: 236, notesL: 162,
  },
  {
    id: 'menuet-g-bwv116',
    bars: 80, pickup: 0, timeSig: [3, 4], keySig: 1, keyName: 'G-dur',
    firstR: [[67]], firstL: [[55]], notesR: 332, notesL: 288,
  },
  {
    id: 'musette-d',
    bars: 40, pickup: 0, timeSig: [2, 4], keySig: 2, keyName: 'D-dur',
    firstR: [[81]], firstL: [[38]], notesR: 182, notesL: 160,
  },
  {
    id: 'menuet-f-kv2',
    bars: 32, pickup: 0, timeSig: [3, 4], keySig: -1, keyName: 'F-dur',
    firstR: [[77]], firstL: [[53]], notesR: 114, notesL: 62,
  },
  {
    id: 'choral-poranny',
    bars: 24, pickup: 0, timeSig: [3, 4], keySig: 1, keyName: 'G-dur',
    firstR: [[67, 71], [62]], firstL: [[55, 62], [44]], notesR: 127, notesL: 119,
  },
  {
    id: 'sonatina-clementi',
    bars: 76, pickup: 0, timeSig: [2, 2], keySig: 0, keyName: 'C-dur',
    firstR: [[72]], firstL: [[48]], notesR: 454, notesL: 212,
  },
  {
    id: 'preludium-e-moll',
    bars: 25, pickup: 1, timeSig: [2, 2], keySig: 1, keyName: 'e-moll',
    firstR: [[59]], firstL: [[55, 59, 64], [52, 54, 59]], notesR: 77, notesL: 521,
  },
  {
    id: 'preludium-a-dur',
    bars: 16, pickup: 1, timeSig: [3, 4], keySig: 3, keyName: 'A-dur',
    firstR: [[64], [61, 70]], firstL: [[40]], notesR: 101, notesL: 66,
  },
  {
    id: 'preludium-c-moll',
    bars: 13, pickup: 0, timeSig: [4, 4], keySig: -3, keyName: 'c-moll',
    firstR: [[55, 60, 63, 67], [55, 59]], firstL: [[36, 48]], notesR: 186, notesL: 100,
  },
  {
    id: 'burgmuller-szczerosc',
    bars: 38, pickup: 0, timeSig: [4, 4], keySig: 0, keyName: 'C-dur',
    firstR: [[79], [75]], firstL: [[48, 52, 55]], notesR: 249, notesL: 159,
  },
  {
    id: 'burgmuller-arabeska',
    bars: 55, pickup: 0, timeSig: [2, 4], keySig: 0, keyName: 'a-moll',
    firstR: [[69]], firstL: [[57, 60, 64]], notesR: 180, notesL: 300,
  },
];

function voicesOf(def: SongDef, hand: Hand): string[] {
  const src = def[hand];
  if (!src) return [];
  return Array.isArray(src) ? src : [src];
}

/** Pierwszy krok (współbrzmienie) danego głosu ręki — z pominięciem pauz. */
function firstStep(def: SongDef, hand: Hand, voice: number): number[] {
  const { song } = parseSong(def);
  const notes = song.notes.filter((n) => n.hand === hand && n.voice === voice);
  return computeSteps(notes)[0]?.notes.map((n) => n.midi) ?? [];
}

function overlaps(def: SongDef): string[] {
  const { song } = parseSong(def);
  const issues: string[] = [];
  for (let i = 0; i < song.notes.length; i++) {
    const a = song.notes[i];
    for (let j = i + 1; j < song.notes.length; j++) {
      const b = song.notes[j];
      if (a.midi !== b.midi) continue;
      if (a.start < b.start + b.dur - 1e-6 && b.start < a.start + a.dur - 1e-6) {
        issues.push(`${def.id}: midi ${a.midi} w ${a.hand}@${a.start} i ${b.hand}@${b.start}`);
      }
    }
  }
  return issues;
}

describe('klasyka — transkrypcje z Mutopia', () => {
  it('ma 11 utworów na poziomach 3–5, wyłącznie w kategorii klasyka', () => {
    expect(CLASSICAL_SONGS).toHaveLength(11);
    for (const def of CLASSICAL_SONGS) {
      expect(def.category).toBe('klasyka');
      expect(def.level).toBeGreaterThanOrEqual(3);
      expect(def.level).toBeLessThanOrEqual(5);
    }
    expect(new Set(CLASSICAL_SONGS.map((s) => s.id)).size).toBe(CLASSICAL_SONGS.length);
  });

  for (const exp of EXPECTATIONS) {
    describe(exp.id, () => {
      const def = CLASSICAL_SONGS.find((s) => s.id === exp.id)!;
      const { song, errors } = parseSong(def);

      it('ma poprawną notację i pełne takty', () => {
        expect(def).toBeDefined();
        expect(errors).toEqual([]);
        expect(song.totalBeats).toBeCloseTo(exp.bars * song.barLength + exp.pickup, 9);
        expect(song.pickup).toBe(exp.pickup);
        expect(song.barLength).toBe((exp.timeSig[0] * 4) / exp.timeSig[1]);
        expect(def.timeSig).toEqual(exp.timeSig);
        expect(def.keySig).toBe(exp.keySig);
        expect(def.keyName).toBe(exp.keyName);
        for (const hand of ['R', 'L'] as Hand[]) {
          for (const voice of voicesOf(def, hand)) {
            const parsed = parseTrack(voice, song.barLength);
            expect(parsed.errors).toEqual([]);
            expect(parsed.length).toBeCloseTo(song.totalBeats, 9);
            expect(parsed.pickup).toBe(exp.pickup);
          }
        }
      });

      it('zaczyna się od właściwych dźwięków (pierwszy takt)', () => {
        expect(firstStep(def, 'R', 0)).toEqual(exp.firstR[0]);
        expect(firstStep(def, 'L', 0)).toEqual(exp.firstL[0]);
      });

      it('ma właściwe pierwsze dźwięki każdego głosu', () => {
        exp.firstR.forEach((expected, i) => expect(firstStep(def, 'R', i)).toEqual(expected));
        exp.firstL.forEach((expected, i) => expect(firstStep(def, 'L', i)).toEqual(expected));
      });

      it('ma oczekiwaną liczbę nut i zakres MIDI', () => {
        expect(song.notes.filter((n) => n.hand === 'R')).toHaveLength(exp.notesR);
        expect(song.notes.filter((n) => n.hand === 'L')).toHaveLength(exp.notesL);
        expect(song.notes.length).toBeGreaterThan(8);
        expect(song.range[0]).toBeGreaterThanOrEqual(24);
        expect(song.range[1]).toBeLessThanOrEqual(96);
      });

      it('nie ma tego samego dźwięku w obu rękach jednocześnie', () => {
        expect(overlaps(def)).toEqual([]);
      });
    });
  }
});
