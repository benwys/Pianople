import { describe, expect, it } from 'vitest';
import { SONGS } from '../src/data/songs';
import { STAGES, resolveSongDef } from '../src/data/curriculum';
import { parseSong, computeSteps } from '../src/music/song';
import { parseTrack } from '../src/music/notation';
import type { SongDef } from '../src/music/types';

function overlaps(def: SongDef): string[] {
  const { song } = parseSong(def);
  const issues: string[] = [];
  const byMidi = new Map<number, typeof song.notes>();
  for (const n of song.notes) {
    const list = byMidi.get(n.midi) ?? [];
    for (const o of list) {
      if (n.start < o.start + o.dur - 1e-6 && o.start < n.start + n.dur - 1e-6) {
        issues.push(`${def.id}: midi ${n.midi} w ${o.hand}@${o.start} i ${n.hand}@${n.start}`);
      }
    }
    list.push(n);
    byMidi.set(n.midi, list);
  }
  return issues;
}

describe('notacja', () => {
  it('liczy długości, kropki, triole i łuki', () => {
    const r = parseTrack('C4q D4e. E4s | F4h~ F4q G4e3 G4e3 G4e3 |', 4);
    expect(r.errors).toEqual([]);
    expect(r.pickup).toBe(2);
    const f = r.notes.find((n) => n.midi === 65)!;
    expect(f.dur).toBe(3);
    expect(r.notes.filter((n) => n.midi === 67)).toHaveLength(3);
  });

  it('rozpoznaje przedtakt i akordy z palcowaniem', () => {
    const r = parseTrack('G4e. G4s | [C3 E3 G3]h.@5,3,1 |', 3);
    expect(r.errors).toEqual([]);
    expect(r.pickup).toBe(1);
    expect(r.notes.slice(2).map((n) => n.finger)).toEqual([5, 3, 1]);
  });

  it('zgłasza błędne takty', () => {
    expect(parseTrack('C4q C4q | C4h C4h | C4w |', 4).errors).toEqual([]);
    expect(parseTrack('C4w | C4h C4q | C4w |', 4).errors).toHaveLength(1);
  });
});

describe('baza utworów', () => {
  for (const def of SONGS) {
    it(`${def.id} — poprawny zapis`, () => {
      const { song, errors } = parseSong(def);
      expect(errors).toEqual([]);
      expect(song.notes.length).toBeGreaterThan(8);
      expect(overlaps(def)).toEqual([]);
      expect(song.range[0]).toBeGreaterThanOrEqual(24);
      expect(song.range[1]).toBeLessThanOrEqual(96);
    });
  }

  it('każdy utwór ma udokumentowane źródło i dozwoloną licencję', () => {
    const allowed = new Set(['domena publiczna', 'CC BY-SA 2.5', 'CC BY-SA 3.0', 'CC BY-SA 4.0', 'opracowanie własne']);
    for (const def of SONGS) {
      expect(def.source, def.id).toBeDefined();
      expect(def.source!.ref.trim().length, def.id).toBeGreaterThan(5);
      expect(allowed.has(def.source!.license), def.id).toBe(true);
      if (def.source!.license.startsWith('CC') || def.source!.ref.startsWith('Mutopia')) {
        expect(def.source!.url, def.id).toMatch(/^https:\/\//);
      }
    }
  });

  it('ma utwory na każdym poziomie', () => {
    for (const lvl of [1, 2, 3, 4, 5]) expect(SONGS.some((s) => s.level === lvl)).toBe(true);
    expect(new Set(SONGS.map((s) => s.id)).size).toBe(SONGS.length);
  });

  it('Preludium C-dur ma 35 taktów', () => {
    const { song } = parseSong(SONGS.find((s) => s.id === 'preludium-c')!);
    expect(song.totalBeats).toBe(35 * 4);
  });

  it('Menuet ma 32 takty, Dla Elizy zaczyna się od przedtaktu', () => {
    const menuet = parseSong(SONGS.find((s) => s.id === 'menuet-g')!).song;
    expect(menuet.totalBeats).toBe(32 * 3);
    const elise = parseSong(SONGS.find((s) => s.id === 'dla-elizy')!).song;
    expect(elise.pickup).toBe(0.5);
    expect(elise.notes[0].midi).toBe(76);
  });
});

describe('ścieżka nauki', () => {
  it('każdy etap kończy się utworem', () => {
    for (const st of STAGES) {
      expect(st.lessons.at(-1)!.kind).toBe('piece');
      expect(st.lessons.length).toBeGreaterThanOrEqual(4);
    }
  });

  for (const st of STAGES) {
    for (const l of st.lessons) {
      it(`${l.id} — poprawne ćwiczenie`, () => {
        const def = resolveSongDef(l);
        const { song, errors } = parseSong(def);
        expect(errors).toEqual([]);
        expect(overlaps(def)).toEqual([]);
        const notes = l.hands && l.hands !== 'both' ? song.notes.filter((n) => n.hand === l.hands) : song.notes;
        expect(computeSteps(notes).length).toBeGreaterThan(3);
      });
    }
  }
});
