import { describe, expect, it } from 'vitest';
import { FOLK_SONGS } from '../src/data/library/folk';
import { SONGS } from '../src/data/songs';
import { parseSong } from '../src/music/song';
import type { SongDef } from '../src/music/types';

const CATEGORIES = new Set(['dziecięce', 'ludowe', 'klasyka', 'świąteczne', 'okolicznościowe', 'ćwiczenie', 'własne']);

function parse(def: SongDef) {
  return parseSong(def).song;
}

function handRange(def: SongDef, hand: 'R' | 'L'): [number, number] | null {
  const notes = parse(def).notes.filter((n) => n.hand === hand);
  if (!notes.length) return null;
  return [Math.min(...notes.map((n) => n.midi)), Math.max(...notes.map((n) => n.midi))];
}

describe('biblioteka ludowa', () => {
  it('ma utwory na poziomach 1–3', () => {
    expect(FOLK_SONGS.length).toBeGreaterThanOrEqual(6);
    const level = (l: number) => FOLK_SONGS.filter((s) => s.level === l).length;
    expect(level(1)).toBeGreaterThanOrEqual(2);
    expect(level(2)).toBeGreaterThanOrEqual(2);
    expect(level(3)).toBeGreaterThanOrEqual(2);
    expect(level(4) + level(5)).toBe(0);
  });

  it('każdy utwór ma poprawny zapis i więcej niż 8 nut', () => {
    for (const def of FOLK_SONGS) {
      const { song, errors } = parseSong(def);
      expect(errors, def.id).toEqual([]);
      expect(song.notes.length, def.id).toBeGreaterThan(8);
      expect(song.R, def.id).toBeTruthy();
    }
  });

  it('identyfikatory są unikalne i w kebab-case', () => {
    const ids = FOLK_SONGS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(SONGS.map((s) => s.id)).size).toBe(SONGS.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });

  it('nie powtarza tytułów ani identyfikatorów z resztą biblioteki', () => {
    const others = SONGS.filter((s) => !FOLK_SONGS.includes(s));
    const otherIds = new Set(others.map((s) => s.id));
    const otherTitles = new Set(others.map((s) => s.title.toLowerCase()));
    for (const def of FOLK_SONGS) {
      expect(otherIds.has(def.id), def.id).toBe(false);
      expect(otherTitles.has(def.title.toLowerCase()), def.id).toBe(false);
    }
  });

  it('ma sensowne metadane', () => {
    for (const def of FOLK_SONGS) {
      expect(def.title.trim(), def.id).not.toBe('');
      expect(def.composer.trim(), def.id).not.toBe('');
      expect(CATEGORIES.has(def.category), def.id).toBe(true);
      expect(def.bpm, def.id).toBeGreaterThan(0);
      expect(def.timeSig[0], def.id).toBeGreaterThan(0);
      expect([2, 4, 8].includes(def.timeSig[1]), def.id).toBe(true);
      expect(def.skills?.length ?? 0, def.id).toBeGreaterThanOrEqual(2);
      expect(def.skills?.length ?? 0, def.id).toBeLessThanOrEqual(3);
      expect(def.description?.length ?? 0, def.id).toBeGreaterThan(20);
    }
  });

  it('poziom 1 to sama prawa ręka w jednej pozycji (≤ 7 półtonów)', () => {
    for (const def of FOLK_SONGS.filter((s) => s.level === 1)) {
      expect(def.L, def.id).toBeUndefined();
      const r = handRange(def, 'R')!;
      expect(r[1] - r[0], def.id).toBeLessThanOrEqual(7);
    }
  });

  it('mieści się w zakresach C4–C6 (prawa) i C2–C4 (lewa)', () => {
    for (const def of FOLK_SONGS) {
      const r = handRange(def, 'R');
      if (r) {
        expect(r[0], `${def.id} R`).toBeGreaterThanOrEqual(60);
        expect(r[1], `${def.id} R`).toBeLessThanOrEqual(84);
      }
      const l = handRange(def, 'L');
      if (l) {
        expect(l[0], `${def.id} L`).toBeGreaterThanOrEqual(36);
        expect(l[1], `${def.id} L`).toBeLessThanOrEqual(60);
      }
    }
  });

  it('nie ma tej samej wysokości w obu rękach jednocześnie', () => {
    for (const def of FOLK_SONGS) {
      const notes = parse(def).notes;
      for (let i = 0; i < notes.length; i++) {
        for (let j = i + 1; j < notes.length; j++) {
          const a = notes[i];
          const b = notes[j];
          if (a.midi !== b.midi || a.hand === b.hand) continue;
          const overlap = a.start < b.start + b.dur - 1e-6 && b.start < a.start + a.dur - 1e-6;
          expect(overlap, `${def.id}: ${a.midi}`).toBe(false);
        }
      }
    }
  });

  it('każdy utwór ma palcowanie na pierwszej nucie każdej ręki', () => {
    for (const def of FOLK_SONGS) {
      const song = parse(def);
      for (const hand of song.hands) {
        const first = song.notes.find((n) => n.hand === hand);
        expect(first?.finger, `${def.id} ${hand}`).toBeGreaterThanOrEqual(1);
        expect(first?.finger, `${def.id} ${hand}`).toBeLessThanOrEqual(5);
      }
    }
  });

  it('kategoria zgadza się z rodzajem melodii', () => {
    for (const def of FOLK_SONGS.filter((s) => s.category === 'świąteczne')) {
      expect(def.composer, def.id).toBe('Kolęda polska');
    }
    for (const def of FOLK_SONGS.filter((s) => s.category === 'ludowe')) {
      expect(def.composer, def.id).toBe('Melodia ludowa');
    }
  });
});
