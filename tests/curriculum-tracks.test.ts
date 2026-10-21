import { describe, expect, it } from 'vitest';
import { resolveSongDef, STAGES, TRACKS } from '../src/data/curriculum';
import { CHOPIN_STAGES, INTERMEDIATE_STAGES } from '../src/data/curriculumTracks';
import { excerpt } from '../src/data/lessonKit';
import { getSongDef } from '../src/data/songs';
import { buildSong, parseSong } from '../src/music/song';
import type { SongDef } from '../src/music/types';
import { achievementById } from '../src/store/achievements';
import { activeTrack, isLessonUnlocked, nextLessonId, type Progress } from '../src/store/progress';

const FINALS: Record<string, string> = {
  s13: 'menuet-f-kv2',
  s14: 'menuet-gmoll',
  s15: 'choral-poranny',
  s16: 'burgmuller-szczerosc',
  s17: 'sonatina-clementi',
  s18: 'burgmuller-arabeska',
  s19: 'preludium-a-dur',
  s20: 'preludium-e-moll',
  s21: 'preludium-c-moll',
};

const NEW_STAGES = [...INTERMEDIATE_STAGES, ...CHOPIN_STAGES];

function emptyProgress(): Progress {
  return { lessons: {}, songs: {}, practiceSeconds: 0, days: [], history: [], daySeconds: {}, achievements: {} };
}

function done(p: Progress, ids: string[], last = 1): Progress {
  for (const id of ids) p.lessons[id] = { stars: 3, best: 1, plays: 1, last };
  return p;
}

const lessonIds = (stages: typeof STAGES) => stages.flatMap((s) => s.lessons.map((l) => l.id));

/** Nuty utworu w oknie taktów, przesunięte do zera — tego oczekujemy od `excerpt`. */
function windowNotes(def: SongDef, from: number, to: number) {
  const song = buildSong(def);
  const start = song.pickup > 0 ? (from === 1 ? 0 : song.pickup + (from - 1) * song.barLength) : (from - 1) * song.barLength;
  const end = song.pickup > 0 ? song.pickup + to * song.barLength : to * song.barLength;
  return song.notes
    .filter((n) => n.start >= start - 1e-6 && n.start < end - 1e-6)
    .map((n) => ({ midi: n.midi, hand: n.hand, start: +(n.start - start).toFixed(4), dur: +Math.min(n.dur, end - n.start).toFixed(4) }));
}

describe('tory nauki', () => {
  it('dzieli etapy na trzy tory z ciągłą numeracją', () => {
    expect(TRACKS.map((t) => t.id)).toEqual(['podstawy', 'sredni', 'chopin']);
    expect(TRACKS.map((t) => t.roman)).toEqual(['I', 'II', 'III']);
    expect(TRACKS.map((t) => t.stages.length)).toEqual([12, 6, 3]);
    expect(STAGES).toEqual(TRACKS.flatMap((t) => t.stages));
    expect(STAGES.map((s) => s.n)).toEqual(Array.from({ length: STAGES.length }, (_, i) => i + 1));
    expect(STAGES.map((s) => s.id)).toEqual(STAGES.map((s) => `s${s.n}`));
    for (const t of TRACKS) expect(t.desc.length).toBeGreaterThan(20);
  });

  it('kończy każdy nowy etap utworem z biblioteki i zaczyna rozgrzewką techniczną', () => {
    for (const st of NEW_STAGES) {
      expect(st.lessons.length, st.id).toBeGreaterThanOrEqual(5);
      expect(st.lessons.length, st.id).toBeLessThanOrEqual(6);
      expect(st.lessons.map((l) => l.id)).toEqual(st.lessons.map((_, i) => `${st.id}-${i + 1 === st.lessons.length ? 'final' : i + 1}`));
      const final = st.lessons.at(-1)!;
      expect(final.kind).toBe('piece');
      expect(final.song).toBe(FINALS[st.id]);
      expect(final.plan, st.id).toBeTruthy();
      const warm = resolveSongDef(st.lessons[0]);
      expect(warm.id).toBe(`ex-${st.id}-1`);
      expect(warm.category).toBe('ćwiczenie');
      expect(st.lessons[0].mode).toBe('tempo');
      for (const l of st.lessons) {
        expect(l.view, l.id).toBe('staff');
        expect(l.labels, l.id).toBe(false);
        expect(l.intro.length, l.id).toBeGreaterThan(40);
        expect(l.tips?.length, l.id).toBe(2);
      }
    }
  });

  it('ma unikalne identyfikatory ćwiczeń, które parsują się bez błędów', () => {
    const ids = NEW_STAGES.flatMap((st) => st.lessons.slice(0, -1).map((l) => resolveSongDef(l).id));
    expect(ids.every((id) => id.startsWith('ex-s'))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    for (const st of NEW_STAGES) {
      const [lo, hi] = parseSong(getSongDef(FINALS[st.id])!).song.range;
      for (const l of st.lessons) {
        const { song, errors } = parseSong(resolveSongDef(l));
        expect(errors, l.id).toEqual([]);
        expect(song.notes.length, l.id).toBeGreaterThan(0);
        expect(song.range[0], l.id).toBeGreaterThanOrEqual(lo - 12);
        expect(song.range[1], l.id).toBeLessThanOrEqual(hi + 12);
      }
    }
  });

  it('wycina fragmenty nuta w nutę z utworów końcowych', () => {
    const cases: [string, number, number][] = [
      ['menuet-gmoll', 33, 48],
      ['choral-poranny', 17, 24],
      ['sonatina-clementi', 31, 38],
      ['preludium-a-dur', 1, 8],
      ['preludium-a-dur', 9, 16],
      ['preludium-e-moll', 13, 25],
      ['burgmuller-szczerosc', 1, 8],
    ];
    for (const [id, from, to] of cases) {
      const def = getSongDef(id)!;
      const cut = buildSong(excerpt('ex-test', 'test', def, from, to));
      const got = cut.notes.map((n) => ({ midi: n.midi, hand: n.hand, start: +n.start.toFixed(4), dur: +n.dur.toFixed(4) }));
      const want = windowNotes(def, from, to);
      const key = (n: { midi: number; hand: string; start: number }) => `${n.hand}${n.midi}@${n.start}`;
      const extra = got.filter((n) => !want.some((w) => key(w) === key(n)));
      // jedyne dodatkowe nuty to dźwięki związane łukiem z taktem przed fragmentem — zaczynają się na samym początku
      expect(extra.every((n) => n.start === 0), `${id} ${from}–${to}`).toBe(true);
      for (const w of want) {
        const g = got.find((n) => key(n) === key(w));
        expect(g, `${id} ${from}–${to} ${key(w)}`).toBeDefined();
        expect(g!.dur, `${id} ${from}–${to} ${key(w)}`).toBe(w.dur);
      }
    }
  });

  it('odblokowuje lekcje po kolei w obrębie każdego toru', () => {
    const p = emptyProgress();
    for (const t of TRACKS) expect(isLessonUnlocked(p, t.stages[0].lessons[0].id), t.id).toBe(true);
    expect(isLessonUnlocked(p, 's13-2')).toBe(false);
    done(p, ['s13-1']);
    expect(isLessonUnlocked(p, 's13-2')).toBe(true);
    expect(isLessonUnlocked(p, 's1-2')).toBe(false);
    done(p, lessonIds(TRACKS[0].stages));
    expect(isLessonUnlocked(p, 's19-2')).toBe(false);
  });

  it('prowadzi „Kontynuuj” do toru, w którym ostatnio grano', () => {
    const p = emptyProgress();
    expect(nextLessonId(p)).toBe('s1-1');
    done(p, ['s1-1', 's1-2'], 10);
    expect(nextLessonId(p)).toBe('s1-3');
    done(p, ['s13-1'], 20);
    expect(activeTrack(p).id).toBe('sredni');
    expect(nextLessonId(p)).toBe('s13-2');
    done(p, ['s1-3'], 30);
    expect(nextLessonId(p)).toBe('s1-4');

    const finished = done(emptyProgress(), lessonIds(TRACKS[0].stages));
    expect(nextLessonId(finished)).toBe('s13-1');
    done(finished, lessonIds(TRACKS[1].stages));
    expect(nextLessonId(finished)).toBe('s19-1');
  });

  it('przyznaje odznaki za ukończenie każdego toru osobno', () => {
    const p = done(emptyProgress(), lessonIds(TRACKS[0].stages));
    expect(achievementById('wszystkie-etapy')!.predicate(p)).toBe(true);
    expect(achievementById('tor-sredni')!.predicate(p)).toBe(false);
    done(p, lessonIds(TRACKS[1].stages));
    expect(achievementById('tor-sredni')!.predicate(p)).toBe(true);
    expect(achievementById('tor-chopin')!.predicate(p)).toBe(false);
    done(p, lessonIds(TRACKS[2].stages));
    expect(achievementById('tor-chopin')!.predicate(p)).toBe(true);
  });
});
