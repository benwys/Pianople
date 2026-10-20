import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SONGS } from '../src/data/songs';
import { STAGES } from '../src/data/curriculum';
import type { EngineResult } from '../src/engine/ExerciseEngine';
import { ACHIEVEMENTS, achievementById, pendingAchievements } from '../src/store/achievements';
import {
  dailySeries,
  exportProgress,
  localDate,
  parseProgressBackup,
  progressStore,
  recordLesson,
  recordPractice,
  recordSong,
  resetProgress,
  streak,
  weeklyMinutes,
  type Progress,
} from '../src/store/progress';
import { onToast } from '../src/ui/toast';

function emptyProgress(): Progress {
  return { lessons: {}, songs: {}, practiceSeconds: 0, days: [], history: [], daySeconds: {}, achievements: {} };
}

function result(over: Partial<EngineResult> = {}): EngineResult {
  return {
    total: 10,
    hits: 10,
    missed: 0,
    wrong: 0,
    perfect: 10,
    good: 0,
    ok: 0,
    streak: 10,
    bestStreak: 10,
    accuracy: 1,
    stars: 3,
    seconds: 60,
    mode: 'wait',
    ...over,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 0, 5, 12, 0));
  resetProgress();
});

afterEach(() => {
  resetProgress();
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('historia sesji', () => {
  it('zapisuje lekcję, utwór i ćwiczenie oraz aktualizuje podsumowania', () => {
    const t0 = Date.now();
    recordLesson('s1-1', result({ stars: 1, accuracy: 0.8, seconds: 90, bestStreak: 12 }));
    recordSong('gorace-buleczki', 'R', result({ stars: 2, accuracy: 0.9, seconds: 120, mode: 'tempo', bestStreak: 30 }));
    recordPractice(45);

    const p = progressStore.get();
    expect(p.history).toHaveLength(3);
    expect(p.history[0]).toMatchObject({ t: t0, kind: 'lesson', id: 's1-1', mode: 'wait', accuracy: 0.8, stars: 1, seconds: 90, bestStreak: 12 });
    expect(p.history[1]).toMatchObject({
      t: t0,
      kind: 'song',
      id: 'gorace-buleczki',
      hands: 'R',
      mode: 'tempo',
      accuracy: 0.9,
      stars: 2,
      seconds: 120,
      bestStreak: 30,
    });
    expect(p.history[2]).toEqual({ t: t0, kind: 'practice', seconds: 45 });
    expect(p.practiceSeconds).toBe(255);
    expect(p.daySeconds[localDate()]).toBe(255);
    expect(p.lessons['s1-1']).toMatchObject({ stars: 1, best: 0.8, plays: 1 });
    expect(p.songs['gorace-buleczki|R']).toMatchObject({ stars: 2, best: 0.9, plays: 1 });
  });

  it('ogranicza historię do ostatnich 1000 sesji', () => {
    for (let i = 0; i < 1005; i++) recordPractice(1);
    const p = progressStore.get();
    expect(p.history).toHaveLength(1000);
    expect(p.history[0].t).toBe(Date.now());
    expect(p.history.at(-1)).toMatchObject({ kind: 'practice', seconds: 1 });
    expect(p.practiceSeconds).toBe(1005);
    expect(p.daySeconds[localDate()]).toBe(1005);
  });

  it('grupuje sekundy po lokalnej dacie, także po północy', () => {
    vi.setSystemTime(new Date(2026, 9, 20, 23, 55));
    recordPractice(60);
    vi.setSystemTime(new Date(2026, 9, 21, 0, 5));
    recordPractice(120);

    const p = progressStore.get();
    expect(p.daySeconds).toEqual({ '2026-10-20': 60, '2026-10-21': 120 });
    expect(p.days).toEqual(['2026-10-20', '2026-10-21']);
    expect(p.history.map((s) => localDate(new Date(s.t)))).toEqual(['2026-10-20', '2026-10-21']);
  });

  it('trzyma sekundy tylko z ostatnich 400 dni', () => {
    for (let i = 0; i < 405; i++) {
      vi.setSystemTime(new Date(2025, 0, 1 + i, 12));
      recordPractice(60);
    }
    const keys = Object.keys(progressStore.get().daySeconds);
    expect(keys).toHaveLength(400);
    expect(keys).not.toContain(localDate(new Date(2025, 0, 1, 12)));
    expect(keys).toContain(localDate(new Date(2025, 0, 405, 12)));
  });
});

describe('seria dni i wykresy', () => {
  it('liczy serię dni z rzędu (dziś albo wczoraj jako ostatni dzień)', () => {
    vi.setSystemTime(new Date(2026, 0, 1, 12));
    recordPractice(10);
    expect(streak(progressStore.get())).toBe(1);

    vi.setSystemTime(new Date(2026, 0, 2, 12));
    recordPractice(10);
    expect(streak(progressStore.get())).toBe(2);

    vi.setSystemTime(new Date(2026, 0, 3, 12));
    expect(streak(progressStore.get())).toBe(2);

    vi.setSystemTime(new Date(2026, 0, 4, 12));
    expect(streak(progressStore.get())).toBe(0);
  });

  it('liczy minuty tygodnia i tworzy serię do wykresu', () => {
    const p = emptyProgress();
    p.daySeconds = { '2026-01-04': 300, '2026-01-05': 120, '2026-01-06': 60, '2026-01-07': 180 };
    const now = new Date(2026, 0, 7, 12);
    expect(weeklyMinutes(p, now)).toBe(6);

    const series = dailySeries(3, p, now);
    expect(series.map((x) => x.date)).toEqual(['2026-01-05', '2026-01-06', '2026-01-07']);
    expect(series.map((x) => x.label)).toEqual(['pn', 'wt', 'śr']);
    expect(series.map((x) => x.minutes)).toEqual([2, 1, 3]);
    expect(dailySeries(14, p, now)).toHaveLength(14);
  });
});

describe('odznaki', () => {
  it('ma unikalne identyfikatory i komplet definicji', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(16);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) {
      expect(a.title.length).toBeGreaterThan(0);
      expect(a.description.length).toBeGreaterThan(0);
      expect(a.icon.length).toBeGreaterThan(0);
    }
  });

  it('wykrywa nowe odznaki i pokazuje jeden toast dla jednej gwiazdki', () => {
    const messages: string[] = [];
    const off = onToast((m) => {
      if (m) messages.push(m.text);
    });
    const before = pendingAchievements(progressStore.get()).map((a) => a.id);
    expect(before).toEqual([]);

    recordLesson('s1-1', result({ stars: 1, accuracy: 0.8, bestStreak: 5, seconds: 30 }));
    off();

    const p = progressStore.get();
    expect(p.achievements['pierwsza-gwiazdka']).toBe(Date.now());
    expect(pendingAchievements(p)).toEqual([]);
    expect(messages).toEqual(['Nowa odznaka: Pierwsza gwiazdka']);
  });

  it('odblokowuje kilka odznak naraz i nie powtarza ich przy kolejnej sesji', () => {
    const messages: string[] = [];
    const off = onToast((m) => {
      if (m) messages.push(m.text);
    });
    recordSong('gorace-buleczki', 'both', result({ stars: 3, accuracy: 1, mode: 'tempo', seconds: 1000, bestStreak: 60 }));
    off();

    const p = progressStore.get();
    for (const id of ['pierwsza-gwiazdka', 'dzien-15-minut', 'seria-50', 'sto-procent-tempo', 'obie-rece-trzy-gwiazdki']) {
      expect(p.achievements[id], id).toBe(Date.now());
    }
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatch(/^Nowe odznaki: \d+$/);
    expect(Number(messages[0].split(': ')[1])).toBeGreaterThanOrEqual(2);

    const first = p.achievements['seria-50'];
    vi.setSystemTime(Date.now() + 1000);
    recordSong('gorace-buleczki', 'both', result({ stars: 3, accuracy: 1, mode: 'tempo', seconds: 10, bestStreak: 60 }));
    expect(progressStore.get().achievements['seria-50']).toBe(first);
  });

  it('odblokowuje odznakę po trzech dniach ćwiczeń z rzędu', () => {
    vi.setSystemTime(new Date(2026, 0, 1, 12));
    recordPractice(10);
    vi.setSystemTime(new Date(2026, 0, 2, 12));
    recordPractice(10);
    vi.setSystemTime(new Date(2026, 0, 3, 12));
    recordPractice(10);
    const p = progressStore.get();
    expect(p.achievements['dni-3']).toBe(Date.now());
    expect(p.achievements['dni-7']).toBeUndefined();
  });

  it('sprawdza odznaki etapowe i biblioteczne', () => {
    const p = emptyProgress();
    for (const st of STAGES) {
      for (const l of st.lessons) p.lessons[l.id] = { stars: 3, best: 1, plays: 1, last: 0 };
    }
    expect(achievementById('pierwszy-etap')!.predicate(p)).toBe(true);
    expect(achievementById('etapy-1-4')!.predicate(p)).toBe(true);
    expect(achievementById('wszystkie-etapy')!.predicate(p)).toBe(true);
    expect(achievementById('final-na-trzy')!.predicate(p)).toBe(true);

    const level4 = SONGS.find((s) => s.level === 4)!;
    const level5 = SONGS.find((s) => s.level === 5)!;
    p.songs[`${level4.id}|R`] = { stars: 1, best: 0.8, plays: 1, last: 0 };
    expect(achievementById('poziom-4')!.predicate(p)).toBe(true);
    expect(achievementById('poziom-5')!.predicate(p)).toBe(false);
    p.songs[`${level5.id}|R`] = { stars: 1, best: 0.8, plays: 1, last: 0 };
    expect(achievementById('poziom-5')!.predicate(p)).toBe(true);
  });

  it('nie zgłasza odznak już zapisanych', () => {
    const p = emptyProgress();
    p.lessons['s1-1'] = { stars: 1, best: 0.8, plays: 1, last: 0 };
    expect(pendingAchievements(p).map((a) => a.id)).toContain('pierwsza-gwiazdka');
    p.achievements['pierwsza-gwiazdka'] = 123;
    expect(pendingAchievements(p).map((a) => a.id)).not.toContain('pierwsza-gwiazdka');
  });
});

describe('kopia zapasowa', () => {
  it('eksportuje i importuje postępy bez zmian', () => {
    recordLesson('s1-1', result({ stars: 2, accuracy: 0.9, seconds: 90 }));
    recordPractice(30);
    const p = progressStore.get();
    const json = exportProgress(p);
    expect(JSON.parse(json)).toMatchObject({ app: 'pianople', version: 1 });

    const res = parseProgressBackup(json);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.progress).toEqual(p);
  });

  it('odrzuca uszkodzone kopie zapasowe', () => {
    const good = JSON.parse(exportProgress(emptyProgress(), new Date(0))) as { progress: Record<string, unknown> };
    const cases = [
      'nie json',
      JSON.stringify(null),
      JSON.stringify({ ...good, app: 'inna' }),
      JSON.stringify({ ...good, version: 2 }),
      JSON.stringify({ ...good, progress: {} }),
      JSON.stringify({ ...good, progress: { ...good.progress, days: [1] } }),
      JSON.stringify({ ...good, progress: { ...good.progress, days: ['2026-99-99'] } }),
      JSON.stringify({ ...good, progress: { ...good.progress, practiceSeconds: '10' } }),
      JSON.stringify({ ...good, progress: { ...good.progress, lessons: { a: { stars: 9, best: 1, plays: 0, last: 0 } } } }),
      JSON.stringify({ ...good, progress: { ...good.progress, history: [{ t: 1, kind: 'other', seconds: 1 }] } }),
      JSON.stringify({ ...good, progress: { ...good.progress, daySeconds: { zle: 1 } } }),
      JSON.stringify({ ...good, progress: { ...good.progress, achievements: [] } }),
      JSON.stringify({ ...good, progress: { ...good.progress, achievements: { 'pierwsza-gwiazdka': 1e20 } } }),
    ];
    for (const c of cases) {
      const res = parseProgressBackup(c);
      expect(res.ok, c.slice(0, 80)).toBe(false);
      if (!res.ok) expect(res.error.length).toBeGreaterThan(0);
    }
  });

  it('czyści wszystko przez resetProgress', () => {
    recordLesson('s1-1', result({ stars: 2, accuracy: 0.9, seconds: 90 }));
    recordSong('gorace-buleczki', 'R', result({ stars: 1, seconds: 30 }));
    recordPractice(15);
    expect(progressStore.get().history.length).toBe(3);

    resetProgress();
    expect(progressStore.get()).toEqual(emptyProgress());
  });

  it('ładuje stare zapisy bez nowych pól z domyślnymi wartościami', async () => {
    const saved = {
      lessons: { 's1-1': { stars: 2, best: 0.9, plays: 3, last: 1 } },
      songs: {},
      practiceSeconds: 120,
      days: ['2026-01-01'],
    };
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => (key === 'pianople.progress.v1' ? JSON.stringify(saved) : null),
      setItem: () => {},
    });
    vi.resetModules();
    const fresh = await import('../src/store/progress');
    const p = fresh.progressStore.get();
    expect(p.lessons['s1-1'].stars).toBe(2);
    expect(p.practiceSeconds).toBe(120);
    expect(p.days).toEqual(['2026-01-01']);
    expect(p.history).toEqual([]);
    expect(p.daySeconds).toEqual({});
    expect(p.achievements).toEqual({});
    vi.unstubAllGlobals();
  });
});
