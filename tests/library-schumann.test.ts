import { describe, expect, it } from 'vitest';
import { SCHUMANN_SONGS } from '../src/data/library/schumann';
import { parseSong } from '../src/music/song';
import { parseTrack } from '../src/music/notation';
import type { Hand, SongDef } from '../src/music/types';

interface Expectation {
  id: string;
  bars: number;
  totalBeats: number;
  pickup: number;
  timeSig: [number, number];
  keySig: number;
  keyName: string;
  level: number;
}

// Liczby taktów i długości odczytane z plików .ly Mutopia Project
// i potwierdzone wygenerowanym z nich MIDI.
const EXPECTATIONS: Expectation[] = [
  { id: 'schumann-68-01', bars: 24, totalBeats: 96, pickup: 0, timeSig: [4, 4], keySig: 0, keyName: 'C-dur', level: 3 },
  { id: 'schumann-68-02', bars: 48, totalBeats: 96, pickup: 0, timeSig: [2, 4], keySig: 1, keyName: 'G-dur', level: 3 },
  { id: 'schumann-68-03', bars: 24, totalBeats: 96, pickup: 0, timeSig: [4, 4], keySig: 0, keyName: 'C-dur', level: 3 },
  { id: 'schumann-68-05', bars: 25, totalBeats: 97, pickup: 3, timeSig: [4, 4], keySig: 0, keyName: 'C-dur', level: 4 },
  { id: 'schumann-68-06', bars: 33, totalBeats: 64, pickup: 0.5, timeSig: [2, 4], keySig: 0, keyName: 'a-moll', level: 4 },
  { id: 'schumann-68-09', bars: 24, totalBeats: 96, pickup: 0, timeSig: [4, 4], keySig: -1, keyName: 'd-moll', level: 4 },
  { id: 'schumann-68-10', bars: 21, totalBeats: 80.5, pickup: 0.5, timeSig: [4, 4], keySig: -1, keyName: 'F-dur', level: 4 },
  { id: 'schumann-68-14', bars: 96, totalBeats: 288, pickup: 0, timeSig: [6, 8], keySig: 1, keyName: 'G-dur', level: 5 },
  { id: 'schumann-68-16', bars: 49, totalBeats: 96, pickup: 0.5, timeSig: [2, 4], keySig: 1, keyName: 'e-moll', level: 4 },
];

function voicesOf(def: SongDef, hand: Hand): string[] {
  const src = def[hand];
  if (!src) return [];
  return Array.isArray(src) ? src : [src];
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

describe('Schumann — Album dla młodzieży op. 68', () => {
  it('ma 9 utworów w kolejności numerów, na poziomach 1–5', () => {
    expect(SCHUMANN_SONGS).toHaveLength(9);
    expect(SCHUMANN_SONGS.map((s) => s.id)).toEqual(EXPECTATIONS.map((e) => e.id));
    expect(new Set(SCHUMANN_SONGS.map((s) => s.id)).size).toBe(SCHUMANN_SONGS.length);
    for (const def of SCHUMANN_SONGS) {
      expect(def.category).toBe('klasyka');
      expect(def.level).toBeGreaterThanOrEqual(1);
      expect(def.level).toBeLessThanOrEqual(5);
      expect(def.bpm).toBeGreaterThan(0);
    }
  });

  for (const exp of EXPECTATIONS) {
    describe(exp.id, () => {
      const def = SCHUMANN_SONGS.find((s) => s.id === exp.id)!;
      const { song, errors } = parseSong(def);

      it('ma poprawną notację, metrum i liczbę taktów', () => {
        expect(def).toBeDefined();
        expect(errors).toEqual([]);
        expect(def.level).toBe(exp.level);
        expect(def.timeSig).toEqual(exp.timeSig);
        expect(def.keySig).toBe(exp.keySig);
        expect(def.keyName).toBe(exp.keyName);
        expect(song.barLength).toBeCloseTo((exp.timeSig[0] * 4) / exp.timeSig[1], 9);
        expect(song.pickup).toBeCloseTo(exp.pickup, 9);
        expect(song.totalBeats).toBeCloseTo(exp.totalBeats, 9);
        for (const hand of ['R', 'L'] as Hand[]) {
          for (const voice of voicesOf(def, hand)) {
            const parsed = parseTrack(voice, song.barLength);
            expect(parsed.errors).toEqual([]);
            expect(parsed.bars).toHaveLength(exp.bars);
            expect(parsed.pickup).toBeCloseTo(exp.pickup, 9);
            expect(parsed.length).toBeCloseTo(song.totalBeats, 9);
          }
        }
      });

      it('ma nuty w obu rękach i mieści się w klawiaturze', () => {
        expect(song.notes.filter((n) => n.hand === 'R').length).toBeGreaterThan(10);
        expect(song.notes.filter((n) => n.hand === 'L').length).toBeGreaterThan(10);
        expect(song.range[0]).toBeGreaterThanOrEqual(24);
        expect(song.range[1]).toBeLessThanOrEqual(96);
      });

      it('nie dubluje tego samego dźwięku jednocześnie', () => {
        expect(overlaps(def)).toEqual([]);
      });
    });
  }

  it('ma udokumentowane źródło Mutopia i dozwoloną licencję', () => {
    for (const def of SCHUMANN_SONGS) {
      expect(def.source, def.id).toBeDefined();
      expect(def.source!.ref, def.id).toContain('Mutopia Project');
      expect(def.source!.url, def.id).toMatch(/^https:\/\/www\.mutopiaproject\.org\//);
      expect(['CC BY-SA 2.5', 'CC BY-SA 3.0'], def.id).toContain(def.source!.license);
      expect(def.source!.changes, def.id).toBeTruthy();
    }
  });
});
