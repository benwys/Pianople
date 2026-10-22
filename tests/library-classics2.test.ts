import { describe, expect, it } from 'vitest';
import { CLASSICS2_SONGS } from '../src/data/library/classics2';
import { SONGS } from '../src/data/songs';
import { parseSong } from '../src/music/song';
import type { SourceLicense, SongDef } from '../src/music/types';

interface Expectation {
  id: string;
  bars: number;
  timeSig: [number, number];
  keySig: number;
  keyName: string;
  license: SourceLicense;
  url: string;
  notesR: number;
  notesL: number;
}

// Liczby taktów, metrum i liczba nut odczytane z plików .ly Mutopia Project
// i potwierdzone wygenerowanym z nich zapisem (powtórzenia rozpisane).
const EXPECTATIONS: Expectation[] = [
  {
    id: 'preludium-h-moll',
    bars: 26, timeSig: [3, 4], keySig: 2, keyName: 'h-moll',
    license: 'domena publiczna',
    url: 'https://www.mutopiaproject.org/ftp/ChopinFF/O28/Chop-28-6/Chop-28-6-lys.zip',
    notesR: 122, notesL: 123,
  },
  {
    id: 'burgmuller-pastoralna',
    bars: 37, timeSig: [6, 8], keySig: 1, keyName: 'G-dur',
    license: 'domena publiczna',
    url: 'https://www.mutopiaproject.org/ftp/BurgmullerJFF/O100/25EF-03/25EF-03.ly',
    notesR: 149, notesL: 309,
  },
  {
    id: 'burgmuller-niewinnosc',
    bars: 32, timeSig: [3, 4], keySig: -1, keyName: 'F-dur',
    license: 'domena publiczna',
    url: 'https://www.mutopiaproject.org/ftp/BurgmullerJFF/O100/25EF-05/25EF-05.ly',
    notesR: 249, notesL: 165,
  },
  {
    id: 'burgmuller-pocieszenie',
    bars: 42, timeSig: [4, 4], keySig: 0, keyName: 'C-dur',
    license: 'domena publiczna',
    url: 'https://www.mutopiaproject.org/ftp/BurgmullerJFF/O100/25EF-13/25EF-13.ly',
    notesR: 286, notesL: 155,
  },
  {
    id: 'czerny-821-01',
    bars: 8, timeSig: [4, 4], keySig: 0, keyName: 'C-dur',
    license: 'domena publiczna',
    url: 'https://www.mutopiaproject.org/ftp/CzernyC/Op_821/Czerny_Op_821_No_001/Czerny_Op_821_No_001.ly',
    notesR: 121, notesL: 31,
  },
  {
    id: 'diabelli-149-03',
    bars: 88, timeSig: [2, 4], keySig: 0, keyName: 'C-dur',
    license: 'CC BY-SA 3.0',
    url: 'https://www.mutopiaproject.org/ftp/DiabelliA/O149/op149-3/op149-3.ly',
    notesR: 179, notesL: 394,
  },
];

function findDef(id: string): SongDef {
  const def = CLASSICS2_SONGS.find((s) => s.id === id);
  if (!def) throw new Error(`Brak utworu ${id}`);
  return def;
}

describe('klasyka — nowe transkrypcje z Mutopia', () => {
  it('ma 6 utworów na poziomach 3–4, wyłącznie w kategorii klasyka', () => {
    expect(CLASSICS2_SONGS).toHaveLength(6);
    for (const def of CLASSICS2_SONGS) {
      expect(def.category).toBe('klasyka');
      expect(def.level).toBeGreaterThanOrEqual(3);
      expect(def.level).toBeLessThanOrEqual(4);
    }
    expect(new Set(CLASSICS2_SONGS.map((s) => s.id)).size).toBe(CLASSICS2_SONGS.length);
  });

  it('identyfikatory są unikalne w całej bibliotece', () => {
    const ids = SONGS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const def of CLASSICS2_SONGS) expect(ids.filter((id) => id === def.id)).toHaveLength(1);
  });

  for (const exp of EXPECTATIONS) {
    describe(exp.id, () => {
      const def = findDef(exp.id);
      const { song, errors } = parseSong(def);

      it('ma poprawną notację i pełne takty', () => {
        expect(errors).toEqual([]);
        expect(song.totalBeats).toBeCloseTo(exp.bars * song.barLength, 9);
        expect(song.pickup).toBe(0);
        expect(song.barLength).toBe((exp.timeSig[0] * 4) / exp.timeSig[1]);
        expect(def.timeSig).toEqual(exp.timeSig);
        expect(def.keySig).toBe(exp.keySig);
        expect(def.keyName).toBe(exp.keyName);
      });

      it('ma nuty w obu rękach', () => {
        expect(song.notes.filter((n) => n.hand === 'R')).toHaveLength(exp.notesR);
        expect(song.notes.filter((n) => n.hand === 'L')).toHaveLength(exp.notesL);
        expect(song.notes.length).toBeGreaterThan(8);
      });

      it('ma źródło, licencję i adres', () => {
        expect(def.source?.license).toBe(exp.license);
        expect(def.source?.url).toBe(exp.url);
        expect(def.source?.ref.length).toBeGreaterThan(0);
        expect(def.source?.changes?.length).toBeGreaterThan(0);
      });
    });
  }

  it('akordy każdej ręki mieszczą się w decymie', () => {
    for (const def of CLASSICS2_SONGS) {
      const { song } = parseSong(def);
      for (const hand of ['R', 'L'] as const) {
        const notes = song.notes.filter((n) => n.hand === hand);
        for (const n of notes) {
          const sounding = notes.filter((m) => m.start <= n.start + 1e-9 && m.start + m.dur > n.start + 1e-9).map((m) => m.midi);
          expect(Math.max(...sounding) - Math.min(...sounding), `${def.id} ${hand} w ${n.start}`).toBeLessThanOrEqual(16);
        }
      }
    }
  });

  // Oba przebiegi powtórzenia muszą być takie same w obu rękach — przesunięcie głosu o takt to wykrywa.
  const passes: [string, [number, number], number][] = [
    ['burgmuller-pastoralna', [3, 10], 11],
    ['burgmuller-pocieszenie', [8, 15], 16],
    ['burgmuller-pocieszenie', [24, 30], 32],
  ];
  for (const [id, [from, to], again] of passes) {
    it(`${id}: takty ${from}–${to} powtarzają się od taktu ${again}`, () => {
      const { song } = parseSong(findDef(id));
      const shift = (again - from) * song.barLength;
      const bar = (n: { start: number }) => Math.floor(n.start / song.barLength + 1e-9) + 1;
      const key = (n: { hand: string; midi: number; start: number; dur: number }, d: number) => `${n.hand}${n.midi}@${(n.start - d).toFixed(3)}:${n.dur.toFixed(3)}`;
      const first = song.notes.filter((n) => bar(n) >= from && bar(n) <= to).map((n) => key(n, 0)).sort();
      const second = song.notes.filter((n) => bar(n) >= again && bar(n) <= again + to - from).map((n) => key(n, shift)).sort();
      expect(second).toEqual(first);
    });
  }

  it('w Preludium h-moll melodia w lewej ręce ma więcej nut w pierwszych 8 taktach', () => {
    const def = findDef('preludium-h-moll');
    const { song } = parseSong(def);
    const firstEight = 8 * song.barLength;
    const right = song.notes.filter((n) => n.hand === 'R' && n.start < firstEight).length;
    const left = song.notes.filter((n) => n.hand === 'L' && n.start < firstEight).length;
    expect(left).toBeGreaterThan(right);
  });
});
