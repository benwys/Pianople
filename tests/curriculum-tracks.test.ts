import { describe, expect, it } from 'vitest';
import { resolveSongDef, STAGES, TRACKS } from '../src/data/curriculum';
import { CHOPIN_STAGES, INTERMEDIATE_STAGES, SCHUMANN_STAGES } from '../src/data/curriculumTracks';
import { excerpt } from '../src/data/lessonKit';
import { getSongDef } from '../src/data/songs';
import { barOfBeat, barRange } from '../src/music/bars';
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
  s22: 'preludium-h-moll',
  s23: 'schumann-68-01',
  s24: 'schumann-68-02',
  s25: 'schumann-68-06',
  s26: 'schumann-68-10',
  s27: 'schumann-68-14',
};

/** Identyfikatory lekcji sprzed dodania etapu s22 i toru IV — żaden nie może zniknąć ani się przesunąć. */
const OLD_LESSON_IDS = [
  's1-1', 's1-2', 's1-3', 's1-4', 's1-5', 's1-6', 's1-final',
  's2-1', 's2-2', 's2-3', 's2-4', 's2-final',
  's3-1', 's3-2', 's3-3', 's3-4', 's3-final',
  's4-1', 's4-2', 's4-3', 's4-4', 's4-final',
  's5-1', 's5-2', 's5-3', 's5-4', 's5-final',
  's6-1', 's6-2', 's6-3', 's6-4', 's6-final',
  's7-1', 's7-2', 's7-3', 's7-4', 's7-final',
  's8-1', 's8-2', 's8-3', 's8-4', 's8-final',
  's9-1', 's9-2', 's9-3', 's9-4', 's9-5', 's9-final',
  's10-1', 's10-2', 's10-3', 's10-4', 's10-final',
  's11-1', 's11-2', 's11-3', 's11-4', 's11-final',
  's12-1', 's12-2', 's12-3', 's12-4', 's12-5', 's12-final',
  's13-1', 's13-2', 's13-3', 's13-4', 's13-5', 's13-final',
  's14-1', 's14-2', 's14-3', 's14-4', 's14-5', 's14-final',
  's15-1', 's15-2', 's15-3', 's15-4', 's15-5', 's15-final',
  's16-1', 's16-2', 's16-3', 's16-4', 's16-final',
  's17-1', 's17-2', 's17-3', 's17-4', 's17-final',
  's18-1', 's18-2', 's18-3', 's18-4', 's18-final',
  's19-1', 's19-2', 's19-3', 's19-4', 's19-5', 's19-final',
  's20-1', 's20-2', 's20-3', 's20-4', 's20-5', 's20-final',
  's21-1', 's21-2', 's21-3', 's21-4', 's21-5', 's21-final',
];

const NEW_STAGES = [...INTERMEDIATE_STAGES, ...CHOPIN_STAGES, ...SCHUMANN_STAGES];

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
  it('dzieli etapy na cztery tory z ciągłą numeracją', () => {
    expect(TRACKS.map((t) => t.id)).toEqual(['podstawy', 'sredni', 'chopin', 'schumann']);
    expect(TRACKS.map((t) => t.roman)).toEqual(['I', 'II', 'III', 'IV']);
    expect(TRACKS.map((t) => t.stages.length)).toEqual([12, 6, 4, 5]);
    expect(TRACKS.map((t) => t.stages.reduce((n, s) => n + s.lessons.length, 0))).toEqual([64, 33, 25, 30]);
    expect(STAGES).toEqual(TRACKS.flatMap((t) => t.stages));
    expect(STAGES.map((s) => s.n)).toEqual(Array.from({ length: 27 }, (_, i) => i + 1));
    expect(STAGES.map((s) => s.id)).toEqual(STAGES.map((s) => `s${s.n}`));
    for (const t of TRACKS) expect(t.desc.length).toBeGreaterThan(20);
  });

  it('zachowuje wszystkie identyfikatory lekcji sprzed zmiany', () => {
    const ids = lessonIds(STAGES);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.slice(0, OLD_LESSON_IDS.length)).toEqual(OLD_LESSON_IDS);
    expect(ids.length).toBe(OLD_LESSON_IDS.length + 37);
  });

  it('kończy każdy nowy etap utworem z biblioteki i zaczyna rozgrzewką techniczną', () => {
    for (const st of NEW_STAGES) {
      expect(st.lessons.length, st.id).toBeGreaterThanOrEqual(5);
      expect(st.lessons.length, st.id).toBeLessThanOrEqual(7);
      expect(st.lessons.length - 2, `${st.id} fragmenty`).toBeGreaterThanOrEqual(3);
      expect(st.lessons.length - 2, `${st.id} fragmenty`).toBeLessThanOrEqual(5);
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

  it('zostawia w każdym fragmencie nuty wybranej ręki', () => {
    for (const st of NEW_STAGES) {
      for (const l of st.lessons) {
        const hands = l.hands ?? 'both';
        const song = buildSong(resolveSongDef(l));
        if (hands === 'R' || hands === 'both') expect(song.notes.some((n) => n.hand === 'R'), l.id).toBe(true);
        if (hands === 'L' || hands === 'both') expect(song.notes.some((n) => n.hand === 'L'), l.id).toBe(true);
      }
    }
  });

  it('zachowuje w fragmentach numerację taktów z całego utworu', () => {
    const cases: [string, number, number, number][] = [
      ['preludium-a-dur', 1, 8, 0],
      ['preludium-a-dur', 9, 16, 8],
      ['menuet-f-kv2', 17, 32, 16],
      ['schumann-68-10', 13, 20, 12],
    ];
    for (const [id, from, to, offset] of cases) {
      const def = getSongDef(id)!;
      const cut = excerpt('ex-offset', 'test', def, from, to);
      expect(cut.sourceBars).toEqual([from, to]);
      expect(cut.barOffset).toBe(offset);
      const song = parseSong(cut).song;
      const expectedFirst = song.pickup > 0 && from === 1 ? 0 : from;
      expect(barRange(song), `${id} ${from}–${to}`).toEqual({ first: expectedFirst, last: to });
      expect(barOfBeat(song, 0), `${id} ${from}–${to}`).toBe(expectedFirst);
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
      ['preludium-h-moll', 1, 8],
      ['preludium-h-moll', 9, 16],
      ['preludium-h-moll', 17, 26],
      ['schumann-68-01', 1, 8],
      ['schumann-68-05', 1, 8],
      ['schumann-68-06', 9, 12],
      ['schumann-68-10', 9, 12],
      ['schumann-68-14', 1, 8],
      ['schumann-68-16', 1, 8],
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
    done(p, lessonIds(TRACKS[1].stages));
    done(p, lessonIds(TRACKS[2].stages));
    expect(isLessonUnlocked(p, 's23-2')).toBe(false);
    done(p, ['s23-1']);
    expect(isLessonUnlocked(p, 's23-2')).toBe(true);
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
    done(finished, lessonIds(TRACKS[2].stages));
    expect(nextLessonId(finished)).toBe('s23-1');
    done(finished, ['s23-1'], 40);
    expect(activeTrack(finished).id).toBe('schumann');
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
    expect(achievementById('tor-schumann')!.predicate(p)).toBe(false);
    done(p, lessonIds(TRACKS[3].stages));
    expect(achievementById('tor-schumann')!.predicate(p)).toBe(true);
  });
});
