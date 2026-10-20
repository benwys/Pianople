import { describe, expect, it } from 'vitest';
import { ADVANCED_STAGES } from '../src/data/curriculumAdvanced';
import { STAGES, resolveSongDef } from '../src/data/curriculum';
import type { StageDef } from '../src/data/lessonKit';
import { getSongDef } from '../src/data/songs';
import { parseSong } from '../src/music/song';
import type { SongDef } from '../src/music/types';

const FINALS: Record<string, string> = {
  s9: 'greensleeves',
  s10: 'kanon-pachelbel',
  s11: 'preludium-c',
  s12: 'dla-elizy',
};

function rangeOf(def: SongDef): [number, number] {
  return parseSong(def).song.range;
}

function finalOf(stage: StageDef): string {
  const song = stage.lessons.at(-1)!.song;
  expect(typeof song).toBe('string');
  return song as string;
}

describe('etapy zaawansowane 9–12', () => {
  it('ma cztery kolejne etapy o numerach 9–12', () => {
    expect(ADVANCED_STAGES.map((s) => s.n)).toEqual([9, 10, 11, 12]);
    expect(ADVANCED_STAGES.map((s) => s.id)).toEqual(['s9', 's10', 's11', 's12']);
    expect(STAGES.slice(8, 12)).toEqual(ADVANCED_STAGES);
    for (const st of ADVANCED_STAGES) {
      expect(st.lessons.length).toBeGreaterThanOrEqual(4);
      expect(st.lessons.length).toBeLessThanOrEqual(6);
      expect(st.lessons.at(-1)!.kind).toBe('piece');
      expect(st.title.length).toBeGreaterThan(0);
      expect(st.subtitle.length).toBeGreaterThan(0);
      expect(st.goal.length).toBeGreaterThan(0);
      expect(st.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(new Set(ADVANCED_STAGES.map((s) => s.color)).size).toBe(4);
    expect(new Set(STAGES.map((s) => s.color)).size).toBe(STAGES.length);
  });

  it('kończy etapy właściwymi utworami z biblioteki', () => {
    for (const st of ADVANCED_STAGES) {
      const final = st.lessons.at(-1)!;
      expect(final.id).toBe(`${st.id}-final`);
      expect(final.kind).toBe('piece');
      expect(final.song).toBe(FINALS[st.id]);
      const def = getSongDef(FINALS[st.id]);
      expect(def).toBeDefined();
      expect(parseSong(def!).errors).toEqual([]);
    }
  });

  it('ma unikalne identyfikatory lekcji i ćwiczeń', () => {
    const lessonIds = STAGES.flatMap((s) => s.lessons.map((l) => l.id));
    expect(new Set(lessonIds).size).toBe(lessonIds.length);
    for (const st of ADVANCED_STAGES) {
      expect(st.lessons.map((l) => l.id)).toEqual(st.lessons.map((_, i) => `${st.id}-${i + 1 === st.lessons.length ? 'final' : i + 1}`));
    }

    const exerciseIds = ADVANCED_STAGES.flatMap((st) => st.lessons.slice(0, -1).map((l) => (typeof l.song === 'string' ? l.song : l.song.id)));
    expect(exerciseIds.every((id) => id.startsWith('ex-'))).toBe(true);
    expect(new Set(exerciseIds).size).toBe(exerciseIds.length);
    expect(new Set([...lessonIds, ...exerciseIds]).size).toBe(lessonIds.length + exerciseIds.length);
  });

  it('mieści każde ćwiczenie w zakresie utworu ± oktawa', () => {
    for (const st of ADVANCED_STAGES) {
      const [lo, hi] = rangeOf(getSongDef(finalOf(st))!);
      for (const lesson of st.lessons.slice(0, -1)) {
        const [exLo, exHi] = rangeOf(resolveSongDef(lesson));
        expect(exLo, lesson.id).toBeGreaterThanOrEqual(lo - 12);
        expect(exHi, lesson.id).toBeLessThanOrEqual(hi + 12);
      }
    }
  });

  it('ma w każdym etapie lekcję w tempie i lekcję z pięciolinią', () => {
    for (const st of ADVANCED_STAGES) {
      expect(st.lessons.some((l) => l.mode === 'tempo'), st.id).toBe(true);
      expect(st.lessons.some((l) => l.view === 'staff'), st.id).toBe(true);
      for (const l of st.lessons) {
        if (l.tempo !== undefined) {
          expect(l.tempo, l.id).toBeGreaterThanOrEqual(0.6);
          expect(l.tempo, l.id).toBeLessThanOrEqual(0.85);
        }
      }
    }
  });
});
