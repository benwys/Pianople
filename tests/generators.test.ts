import { describe, expect, it } from 'vitest';
import { getDrill, getDrillDef, drillFamily } from '../src/data/drills';
import { ExerciseEngine } from '../src/engine/ExerciseEngine';
import { degreePitch, keyById, KEYS } from '../src/music/gen/keys';
import { hashSeed, mulberry32 } from '../src/music/gen/rng';
import { parseRhythmId, rhythmDef, RHYTHM_LEVELS } from '../src/music/gen/rhythm';
import { generateSightReading, parseSightId, SIGHT_LEVELS, sightLevel, type SightLevel } from '../src/music/gen/sightReading';
import { parseTechId, SCALE_FINGERS, TECH_KINDS, techId, techniqueDef, twoOctaveFingers, type TechSpec } from '../src/music/gen/technique';
import { parseSong } from '../src/music/song';
import type { NoteEvent, SongDef } from '../src/music/types';

function parsed(def: SongDef) {
  const { song, errors } = parseSong(def);
  expect(errors, def.id).toEqual([]);
  return song;
}

function sameTimeSamePitch(notes: NoteEvent[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < notes.length; i++)
    for (let j = i + 1; j < notes.length; j++) {
      const a = notes[i];
      const b = notes[j];
      if (a.midi === b.midi && a.start < b.start + b.dur - 1e-6 && b.start < a.start + a.dur - 1e-6) out.push(`${a.midi}@${a.start}`);
    }
  return out;
}

/** Idealne wykonanie w trybie „w tempie”: każda nuta dokładnie w swoim czasie. */
function perfectRun(def: SongDef) {
  const song = parsed(def);
  const e = new ExerciseEngine(song, { hands: 'both', mode: 'tempo', tempo: 1, countIn: false });
  e.start(10);
  for (const n of song.notes) e.noteOn(n.midi, e.beatToTime(n.start));
  e.update(e.beatToTime(song.totalBeats) + 5);
  return e.result();
}

const ALL_SPECS: TechSpec[] = TECH_KINDS.flatMap((k) => k.keys.flatMap((key) => k.hands.map((hands) => ({ kind: k.id, key, hands }))));

describe('losowanie deterministyczne', () => {
  it('mulberry32 daje te same liczby dla tego samego ziarna', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 5 }, () => a());
    expect(Array.from({ length: 5 }, () => b())).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(hashSeed('abc')).toBe(hashSeed('abc'));
    expect(hashSeed('abc')).not.toBe(hashSeed('abd'));
  });
});

describe('tonacje i stopnie', () => {
  it('pisze dźwięki zgodnie ze znakami przykluczowymi', () => {
    const g = keyById('g-dur')!;
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((d) => degreePitch(g, d, 4).token)).toEqual(['G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F#5', 'G5']);
    const bes = keyById('b-dur')!;
    expect([0, 3, 7].map((d) => degreePitch(bes, d, 4).token)).toEqual(['Bb4', 'Eb5', 'Bb5']);
    const d = keyById('d-moll')!;
    expect(degreePitch(d, 6, 4, true).token).toBe('C#5');
    expect(degreePitch(d, -1, 4, true).token).toBe('C#4');
    expect(degreePitch(d, 5, 4).token).toBe('Bb4');
    expect(KEYS).toHaveLength(14);
  });
});

describe('technika', () => {
  it('każde połączenie rodzaju, tonacji i rąk daje poprawny zapis z palcowaniem', () => {
    expect(ALL_SPECS.length).toBeGreaterThan(300);
    for (const spec of ALL_SPECS) {
      const def = techniqueDef(spec);
      const song = parsed(def);
      expect(song.notes.length, def.id).toBeGreaterThan(8);
      for (const n of song.notes) {
        expect(n.finger, `${def.id} ${n.midi}@${n.start}`).toBeGreaterThanOrEqual(1);
        expect(n.finger, `${def.id} ${n.midi}@${n.start}`).toBeLessThanOrEqual(5);
      }
      expect(song.range[0], def.id).toBeGreaterThanOrEqual(31);
      expect(song.range[1], def.id).toBeLessThanOrEqual(93);
      expect(sameTimeSamePitch(song.notes), def.id).toEqual([]);
      expect(parseTechId(def.id), def.id).toEqual(spec);
    }
  });

  it('gama C-dur ma standardowe palcowanie w górę i w dół', () => {
    const song = parsed(techniqueDef({ kind: 'gama', key: 'c-dur', hands: 'p' }));
    expect(song.notes.map((n) => n.finger)).toEqual([1, 2, 3, 1, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 1]);
    expect(song.notes.map((n) => n.midi)).toEqual([60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62, 60]);
  });

  it('gamy z czarnych klawiszy i mol harmoniczny mają właściwe dźwięki i palce', () => {
    const fR = parsed(techniqueDef({ kind: 'gama', key: 'f-dur', hands: 'p' }));
    expect(fR.notes.slice(0, 8).map((n) => n.finger)).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
    const bL = parsed(techniqueDef({ kind: 'gama', key: 'b-dur', hands: 'l' }));
    expect(bL.notes.slice(0, 8).map((n) => n.finger)).toEqual([3, 2, 1, 4, 3, 2, 1, 3]);
    expect(bL.notes[0].midi).toBe(46); // B2 (B♭)
    const a = parsed(techniqueDef({ kind: 'gama', key: 'a-moll', hands: 'p' }));
    expect(a.notes.slice(0, 8).map((n) => n.midi)).toEqual([69, 71, 72, 74, 76, 77, 80, 81]); // z Gis
    expect(twoOctaveFingers('f-dur', 'R')).toEqual([1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 4]);
    expect(twoOctaveFingers('c-dur', 'L')).toEqual([5, 4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1]);
    expect(twoOctaveFingers('b-dur', 'R')).toEqual([2, 1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4]);
    for (const [key, f] of Object.entries(SCALE_FINGERS)) {
      expect(f.R, key).toHaveLength(8);
      expect(f.L, key).toHaveLength(8);
    }
  });

  it('ruch przeciwny rozchodzi się od toniki z lustrzanym palcowaniem', () => {
    const song = parsed(techniqueDef({ kind: 'przeciwny', key: 'c-dur', hands: 'obie' }));
    const r = song.notes.filter((n) => n.hand === 'R');
    const l = song.notes.filter((n) => n.hand === 'L');
    expect(r.slice(0, 8).map((n) => n.midi)).toEqual([60, 62, 64, 65, 67, 69, 71, 72]);
    expect(l.slice(0, 8).map((n) => n.midi)).toEqual([48, 47, 45, 43, 41, 40, 38, 36]);
    expect(r.map((n) => n.finger)).toEqual(l.map((n) => n.finger));
  });

  it('Hanon nr 1 ma 16 taktów wzoru i końcową tonikę', () => {
    const song = parsed(techniqueDef({ kind: 'hanon', key: 'c-dur', hands: 'p' }));
    expect(song.totalBeats).toBe(17 * 4);
    expect(song.notes.slice(0, 8).map((n) => n.midi)).toEqual([60, 64, 65, 67, 69, 67, 65, 64]);
    expect(song.notes.at(-1)!.midi).toBe(60);
  });

  it('kadencja kończy się toniką, a dominanta ma prowadzący dźwięk', () => {
    const song = parsed(techniqueDef({ kind: 'kadencja', key: 'a-moll', hands: 'p' }));
    const chords = [...new Set(song.notes.map((n) => n.start))].map((t) => song.notes.filter((n) => n.start === t).map((n) => n.midi));
    expect(chords[3]).toEqual([68, 74, 76]); // Gis–D–E
    expect(chords.at(-1)).toEqual([69, 72, 76]);
  });

  it('idealne wykonanie daje 100%', () => {
    for (const kind of ['gama2', 'przewroty', 'kadencja', 'pasaz2'] as const) {
      const r = perfectRun(techniqueDef({ kind, key: kind === 'pasaz2' ? 'g-dur' : 'd-dur', hands: 'obie' }));
      expect(r.accuracy, kind).toBe(1);
    }
  });
});

describe('czytanie a vista', () => {
  for (const cfg of SIGHT_LEVELS) {
    it(`poziom ${cfg.level}: 120 ziaren bez awarii, w pozycji i z kadencją`, () => {
      const seen = new Set<string>();
      for (let seed = 1; seed <= 120; seed++) {
        const { def, fallback } = generateSightReading(cfg.level as SightLevel, seed);
        expect(fallback, def.id).toBe(false);
        const song = parsed(def);
        seen.add(`${def.R}|${def.L}`);
        const melodyHand = cfg.texture === 'alternate' ? ['R', 'L'] : ['R'];
        for (const hand of melodyHand) {
          const notes = song.notes.filter((n) => n.hand === hand);
          const span = Math.max(...notes.map((n) => n.midi)) - Math.min(...notes.map((n) => n.midi));
          expect(span, `${def.id} ${hand}`).toBeLessThanOrEqual(7);
          for (let i = 1; i < notes.length; i++) {
            expect(Math.abs(notes[i].midi - notes[i - 1].midi), def.id).toBeLessThanOrEqual(cfg.maxLeap === 2 ? 4 : cfg.maxLeap === 3 ? 5 : 7);
          }
          expect(notes[0].finger, def.id).toBeDefined();
        }
        // ostatni dźwięk melodii to tonika
        const melody = song.notes.filter((n) => n.hand === (cfg.texture === 'alternate' ? 'L' : 'R'));
        const tonicPc = keyPc(def.keyName);
        expect(((melody.at(-1)!.midi % 12) + 12) % 12, def.id).toBe(tonicPc);
        expect(sameTimeSamePitch(song.notes), def.id).toEqual([]);
        expect(generateSightReading(cfg.level as SightLevel, seed).def).toEqual(def);
      }
      expect(seen.size).toBeGreaterThanOrEqual(110);
    });
  }

  it('idealne wykonanie daje 100%', () => {
    for (const cfg of SIGHT_LEVELS) expect(perfectRun(generateSightReading(cfg.level as SightLevel, 7).def).accuracy).toBe(1);
  });

  it('identyfikatory poziomów i ziaren', () => {
    expect(parseSightId('v-3-42')).toEqual({ level: 3, seed: 42 });
    expect(parseSightId('v-9-1')).toBeNull();
    expect(sightLevel(5)?.fromStage).toBeGreaterThan(sightLevel(1)!.fromStage);
  });

  it('generowanie poziomu 2 nie zmienia planu harmonicznego poziomu 1', () => {
    const seeds = Array.from({ length: 20 }, (_, i) => i + 1);
    const before = seeds.map((seed) => generateSightReading(1, seed).def);
    for (let seed = 1; seed <= 40; seed++) generateSightReading(2, seed);
    const after = seeds.map((seed) => generateSightReading(1, seed).def);
    expect(after).toEqual(before);
  });
});

function keyPc(name: string): number {
  const pcs: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 10, H: 11, Es: 3 };
  const head = name.split('-')[0];
  const cap = head[0].toUpperCase() + head.slice(1);
  return pcs[cap];
}

describe('czytanie rytmu', () => {
  for (const cfg of RHYTHM_LEVELS) {
    it(`poziom ${cfg.level}: jeden dźwięk, pauzy nie obok siebie, start i koniec nutą`, () => {
      for (let seed = 1; seed <= 80; seed++) {
        const def = rhythmDef(cfg.level, seed);
        const song = parsed(def);
        expect(new Set(song.notes.map((n) => n.midi))).toEqual(new Set([67]));
        expect(song.notes[0].start).toBe(0);
        expect(song.notes.at(-1)!.start + song.notes.at(-1)!.dur).toBeCloseTo(song.totalBeats, 6);
        expect(def.R).not.toMatch(/r[whqes.]+ r/);
        expect(rhythmDef(cfg.level, seed)).toEqual(def);
      }
    });
  }

  it('identyfikatory', () => {
    expect(parseRhythmId('r-2-15')).toEqual({ level: 2, seed: 15 });
    expect(parseRhythmId('r-5-1')).toBeNull();
  });
});

describe('katalog ćwiczeń generowanych', () => {
  it('rozpoznaje rodziny i buduje kolejne ćwiczenia', () => {
    const id = techId({ kind: 'gama', key: 'g-dur', hands: 'obie' });
    expect(drillFamily(id)).toBe('technika');
    const tech = getDrill(id)!;
    expect(tech.def.keyName).toBe('G-dur');
    expect(tech.next?.id).toBe('t-gama-d-dur-obie');
    expect(getDrill('v-2-5')!.next?.id).toBe('v-2-6');
    expect(getDrill('r-1-1')!.initial.view).toBe('staff');
    expect(getDrillDef('t-gama-x-dur-p')).toBeUndefined();
    expect(getDrillDef('t-hanon-g-dur-p')).toBeUndefined();
    expect(getDrillDef('nie-ma')).toBeUndefined();
  });
});
