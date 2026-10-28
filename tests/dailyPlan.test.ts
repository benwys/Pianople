import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DAY_MS,
  buildDailyPicks,
  dailyPlanFor,
  dailyStatus,
  keyOfLesson,
  pickReview,
  planMinutesForGoal,
  reviewCandidates,
} from '../src/data/dailyPlan';
import { STAGES } from '../src/data/curriculum';
import { ACHIEVEMENTS, achievementById } from '../src/store/achievements';
import { dailyStore, ensureDailyPlan, pruneDaily, watchDayRollover, type DailyMap } from '../src/store/daily';
import {
  exportProgress,
  parseProgressBackup,
  progressStore,
  recordDailyPlan,
  resetProgress,
  type Progress,
} from '../src/store/progress';
import { DEFAULT_SETTINGS, settingsStore } from '../src/store/settings';
import { onToast } from '../src/ui/toast';

function emptyProgress(): Progress {
  return { lessons: {}, songs: {}, practiceSeconds: 0, days: [], history: [], daySeconds: {}, achievements: {} };
}

function markStars(p: Progress, stageCount: number, stars = 1): void {
  for (const stage of STAGES.slice(0, stageCount)) {
    for (const lesson of stage.lessons) p.lessons[lesson.id] = { stars, best: 1, plays: 1, last: 100 };
  }
}

function passLesson(p: Progress, id: string, stars: number, t: number): void {
  p.lessons[id] = { stars, best: 1, plays: 1, last: t };
  p.history.push({ t, kind: 'lesson', id, stars, seconds: 60 });
}

const NOW = new Date(2026, 0, 5, 9);

describe('wybór pozycji planu', () => {
  it('nowy użytkownik: pierwsza lekcja, pozycja pięciopalcowa i wybór utworu', () => {
    const picks = buildDailyPicks(emptyProgress(), NOW);
    expect(picks.lesson.id).toBe('s1-1');
    expect(picks.warmup).toMatchObject({ id: 't-kroki-c-dur-p', hands: 'p', path: '/cwiczenie/t-kroki-c-dur-p' });
    expect(picks.review).toMatchObject({ kind: 'picker', title: 'Wybierz utwór', path: '/biblioteka' });
    expect(picks.game.id).toMatch(/^gra:(nuty|sluch|a-vista)$/);
    expect(picks.game.level).toBe(1);
    expect(picks.game.minutes).toBeGreaterThan(0);
  });

  it('środek toru: tonacja utworu z lekcji i obie ręce od etapu 4', () => {
    const p = emptyProgress();
    markStars(p, 4);
    const picks = buildDailyPicks(p, NOW);
    expect(picks.lesson.id).toBe('s5-1');
    expect(picks.warmup.id).toBe('t-kroki-g-dur-obie');
    expect(picks.warmup.title).toContain('G-dur');
  });

  it('po etapie 5 w torze I wybiera gamę, a w torze II rotuje gamy, kadencję i pasaż', () => {
    const core = emptyProgress();
    markStars(core, 6);
    expect(buildDailyPicks(core, NOW).warmup.id).toBe('t-gama-c-dur-obie');

    const trackII = emptyProgress();
    passLesson(trackII, 's13-1', 1, 1000);
    const monday = buildDailyPicks(trackII, new Date(2026, 0, 5, 9));
    expect(monday.lesson.id).toBe('s13-2');
    expect(monday.warmup.id).toMatch(/^t-(gama2|kadencja|pasaz)-f-dur-obie$/);

    const kinds = new Set<string>();
    for (let i = 0; i < 3; i++) {
      const picks = buildDailyPicks(trackII, new Date(2026, 0, 5 + i, 9));
      kinds.add(picks.warmup.id.split('-')[1]);
    }
    expect([...kinds].sort()).toEqual(['gama2', 'kadencja', 'pasaz']);
  });

  it('nieznana tonacja lekcji spada do C-dur', () => {
    const song = {
      id: 'test-key',
      title: 'Test',
      composer: 'Test',
      level: 1 as const,
      category: 'ćwiczenie' as const,
      bpm: 80,
      timeSig: [4, 4] as [number, number],
      keySig: 0,
      keyName: 'H-dur',
    };
    expect(keyOfLesson({ id: 'test-key', title: 'Test', kind: 'exercise', intro: '', song })).toBe('c-dur');
  });

  it('gra zmienia się wg dnia — trzy kolejne dni to trzy różne gry', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 3; i++) ids.add(buildDailyPicks(emptyProgress(), new Date(2026, 0, 5 + i, 9)).game.id);
    expect([...ids].sort()).toEqual(['gra:a-vista', 'gra:nuty', 'gra:sluch']);
  });
});

describe('stały plan w ciągu dnia', () => {
  it('zapisany plan nie zmienia się po ukończeniu lekcji', () => {
    const p = emptyProgress();
    passLesson(p, 's1-1', 1, NOW.getTime());
    const morning = buildDailyPicks(p, new Date(2026, 0, 5, 8));
    expect(morning.lesson.id).toBe('s1-2');

    const later = emptyProgress();
    passLesson(later, 's1-1', 1, NOW.getTime());
    passLesson(later, 's1-2', 3, NOW.getTime() + 1000);
    const stuck = dailyPlanFor(later, new Date(2026, 0, 5, 20), { [morning.date]: morning });
    expect(stuck).toEqual(morning);
    expect(stuck.lesson.id).toBe('s1-2');
  });

  it('ten sam dzień i ten sam postęp dają identyczny plan', () => {
    const p = emptyProgress();
    markStars(p, 4);
    expect(buildDailyPicks(p, new Date(2026, 0, 5, 6))).toEqual(buildDailyPicks(p, new Date(2026, 0, 5, 22)));
  });

  it('magazyn zapisuje plan przy pierwszym wyliczeniu dnia', () => {
    const p = emptyProgress();
    const first = ensureDailyPlan(p, new Date(2026, 0, 5, 7));
    expect(dailyStore.get()['2026-01-05']).toEqual(first);

    const later = emptyProgress();
    passLesson(later, 's1-1', 1, new Date(2026, 0, 5, 9).getTime());
    expect(ensureDailyPlan(later, new Date(2026, 0, 5, 21))).toEqual(first);
  });
});

describe('plan dopasowany do dziennego celu', () => {
  const total = (p: ReturnType<typeof buildDailyPicks>) =>
    p.warmup.minutes + p.lesson.minutes + p.review.minutes + p.game.minutes;

  it('suma minut planu równa się celowi dla wszystkich wartości z ustawień', () => {
    for (const goal of [5, 10, 15, 20, 30]) {
      const picks = buildDailyPicks(emptyProgress(), NOW, goal);
      expect(total(picks)).toBe(goal);
      expect(planMinutesForGoal(goal)).toMatchObject({ warmup: expect.any(Number), lesson: expect.any(Number) });
      for (const m of Object.values(planMinutesForGoal(goal))) expect(m).toBeGreaterThan(0);
    }
  });

  it('krótszy cel skraca pozycje, dłuższy je wydłuża — bez zmiany wyboru materiału', () => {
    const p = emptyProgress();
    markStars(p, 4);
    const short = buildDailyPicks(p, NOW, 5);
    const long = buildDailyPicks(p, NOW, 30);
    expect(total(short)).toBe(5);
    expect(total(long)).toBe(30);
    expect(long.lesson.minutes).toBeGreaterThan(short.lesson.minutes);
    expect(long.review.minutes).toBeGreaterThan(short.review.minutes);
    const ids = (x: typeof short) => [x.warmup.id, x.lesson.id, `${x.review.kind}:${x.review.id}`, x.game.id];
    expect(ids(long)).toEqual(ids(short));
  });

  it('zapisany plan nie zmienia się po zmianie celu w ciągu dnia', () => {
    const p = emptyProgress();
    const morning = buildDailyPicks(p, new Date(2026, 0, 5, 8), 10);
    expect(total(morning)).toBe(10);
    expect(dailyPlanFor(p, new Date(2026, 0, 5, 20), { [morning.date]: morning }, 30)).toEqual(morning);
  });

  it('magazyn dnia buduje plan z aktualnego celu w ustawieniach', () => {
    settingsStore.set({ dailyGoalMin: 30 });
    const picks = ensureDailyPlan(emptyProgress(), new Date(2026, 0, 6, 7));
    expect(total(picks)).toBe(30);
    settingsStore.set({ dailyGoalMin: 5 });
    dailyStore.replace({});
    const short = ensureDailyPlan(emptyProgress(), new Date(2026, 0, 6, 7));
    expect(total(short)).toBe(5);
  });
});

describe('interwały powtórek', () => {
  it('baza 1 / 3 / 7 dni rośnie za kolejne dni z zaliczeniem, a nie za każdą próbę', () => {
    const t0 = new Date(2026, 0, 1, 12).getTime();
    const p = emptyProgress();
    passLesson(p, 's1-1', 1, t0);

    const first = reviewCandidates(p, new Date(t0 + 2 * DAY_MS), 's1-3').find((c) => c.id === 's1-1')!;
    expect(first.intervalDays).toBe(1);
    expect(first.due).toBe(t0 + DAY_MS);
    expect(first.overdueDays).toBeCloseTo(1, 6);

    p.history.push({ t: t0 + DAY_MS, kind: 'lesson', id: 's1-1', stars: 1, seconds: 60 });
    const second = reviewCandidates(p, new Date(t0 + 4 * DAY_MS), 's1-3').find((c) => c.id === 's1-1')!;
    expect(second.intervalDays).toBe(2);
    expect(second.due).toBe(t0 + 3 * DAY_MS);

    p.lessons['s1-1'].stars = 3;
    p.history = [{ t: t0, kind: 'lesson', id: 's1-1', stars: 3, seconds: 60 }];
    const hard = reviewCandidates(p, new Date(t0 + 2 * DAY_MS), 's1-3').find((c) => c.id === 's1-1')!;
    expect(hard.intervalDays).toBe(7);
  });

  it('pięć prób w jednym dniu liczy się jak jeden dzień powtórki', () => {
    const t0 = new Date(2026, 0, 1, 9).getTime();
    const p = emptyProgress();
    passLesson(p, 's1-1', 1, t0);
    for (let i = 1; i <= 4; i++) p.history.push({ t: t0 + i * 3_600_000, kind: 'lesson', id: 's1-1', stars: 1, seconds: 60 });

    const c = reviewCandidates(p, new Date(t0 + DAY_MS), 's1-3').find((x) => x.id === 's1-1')!;
    expect(c.intervalDays).toBe(1);
    expect(c.due).toBe(t0 + 4 * 3_600_000 + DAY_MS);
  });

  it('niezdana powtórka skraca odstęp do jednego dnia i nie liczy się do serii', () => {
    const t0 = new Date(2026, 0, 1, 12).getTime();
    const p = emptyProgress();
    passLesson(p, 's1-1', 2, t0);
    p.history.push({ t: t0 + DAY_MS, kind: 'lesson', id: 's1-1', stars: 2, seconds: 60 });
    p.history.push({ t: t0 + 3 * DAY_MS, kind: 'lesson', id: 's1-1', stars: 0, seconds: 60 });

    const failed = reviewCandidates(p, new Date(t0 + 4 * DAY_MS), 's1-3').find((c) => c.id === 's1-1')!;
    expect(failed.intervalDays).toBe(1);
    expect(failed.due).toBe(t0 + 4 * DAY_MS);

    // Po niezdanej zaliczenie wraca do bazy 3 dni, a dopiero następny dzień ją podwaja.
    p.history.push({ t: t0 + 4 * DAY_MS, kind: 'lesson', id: 's1-1', stars: 2, seconds: 60 });
    const again = reviewCandidates(p, new Date(t0 + 5 * DAY_MS), 's1-3').find((c) => c.id === 's1-1')!;
    expect(again.intervalDays).toBe(3);
    p.history.push({ t: t0 + 5 * DAY_MS, kind: 'lesson', id: 's1-1', stars: 2, seconds: 60 });
    const nextDay = reviewCandidates(p, new Date(t0 + 6 * DAY_MS), 's1-3').find((c) => c.id === 's1-1')!;
    expect(nextDay.intervalDays).toBe(6);
  });

  it('bierze gwiazdki z ostatniej powtórki, a nie z rekordu max', () => {
    const t0 = new Date(2026, 0, 1, 12).getTime();
    const p = emptyProgress();
    passLesson(p, 's1-1', 3, t0);
    p.lessons['s1-1'].stars = 3;
    p.history.push({ t: t0 + DAY_MS, kind: 'lesson', id: 's1-1', stars: 1, seconds: 60 });

    const c = reviewCandidates(p, new Date(t0 + 2 * DAY_MS), 's1-3').find((x) => x.id === 's1-1')!;
    expect(c.intervalDays).toBe(2);
  });

  it('bez historii (stare dane) wraca do rekordu i daty ostatniej sesji', () => {
    const t0 = new Date(2026, 0, 1, 12).getTime();
    const p = emptyProgress();
    p.lessons['s1-1'] = { stars: 2, best: 1, plays: 2, last: t0 };

    const c = reviewCandidates(p, new Date(t0 + DAY_MS), 's1-3').find((x) => x.id === 's1-1')!;
    expect(c.intervalDays).toBe(3);
    expect(c.due).toBe(t0 + 3 * DAY_MS);
  });

  it('ogranicza odstęp do 60 dni nawet po dwudziestu powtórkach', () => {
    const t0 = new Date(2026, 0, 1, 12).getTime();
    const p = emptyProgress();
    passLesson(p, 's1-1', 3, t0);
    for (let i = 1; i <= 25; i++) p.history.push({ t: t0 + i * DAY_MS, kind: 'lesson', id: 's1-1', stars: 3, seconds: 60 });

    const c = reviewCandidates(p, new Date(t0 + 30 * DAY_MS), 's1-3').find((x) => x.id === 's1-1')!;
    expect(c.intervalDays).toBe(60);
  });

  it('wybiera element najbardziej po terminie i pomija bieżącą lekcję', () => {
    const now = new Date(2026, 0, 10, 12);
    const t = now.getTime();
    const p = emptyProgress();
    passLesson(p, 's1-1', 1, t - 2 * DAY_MS);
    passLesson(p, 's1-2', 3, t - 10 * DAY_MS);
    expect(pickReview(p, now, 's1-3').id).toBe('s1-2');
    expect(pickReview(p, now, 's1-2').id).toBe('s1-1');
    expect(pickReview(p, now, 's1-1').id).toBe('s1-2');
  });

  it('bierze też utwór z biblioteki, gdy jest bardziej zaległy', () => {
    const now = new Date(2026, 0, 10, 12);
    const t = now.getTime();
    const p = emptyProgress();
    passLesson(p, 's1-1', 1, t - 2 * DAY_MS);
    p.songs['sto-lat|R'] = { stars: 2, best: 1, plays: 1, last: t - 20 * DAY_MS };
    p.history.push({ t: t - 20 * DAY_MS, kind: 'song', id: 'sto-lat', hands: 'R', stars: 2, seconds: 60 });
    const review = pickReview(p, now, 's1-3');
    expect(review).toMatchObject({ kind: 'song', id: 'sto-lat', title: 'Sto lat', stars: 2 });
    expect(review.path).toBe('/utwor/sto-lat');
  });
});

describe('wykrywanie zrobionych pozycji', () => {
  it('liczy cztery wpisy z dzisiejszą datą i pasującym id', () => {
    const now = new Date(2026, 0, 5, 18);
    const picks = buildDailyPicks(emptyProgress(), now);
    const p = emptyProgress();
    p.history = [
      { t: now.getTime(), kind: 'practice', id: picks.warmup.id, seconds: 120 },
      { t: now.getTime(), kind: 'lesson', id: picks.lesson.id, stars: 1, seconds: 60 },
      { t: now.getTime(), kind: 'song', id: 'gorace-buleczki', stars: 1, seconds: 60 },
      { t: now.getTime(), kind: 'practice', id: picks.game.id, seconds: 60 },
    ];
    const status = dailyStatus(p, picks, now);
    expect(status).toMatchObject({ warmup: true, lesson: true, review: true, game: true, done: 4, total: 4, complete: true });
  });

  it('lekcja bez gwiazdki i wpis z innego dnia się nie liczą', () => {
    const now = new Date(2026, 0, 5, 18);
    const picks = buildDailyPicks(emptyProgress(), now);
    const p = emptyProgress();
    p.history = [
      { t: now.getTime() - 2 * DAY_MS, kind: 'practice', id: picks.warmup.id, seconds: 120 },
      { t: now.getTime(), kind: 'lesson', id: picks.lesson.id, stars: 0, seconds: 60 },
      { t: now.getTime(), kind: 'practice', id: picks.game.id, seconds: 60 },
    ];
    const status = dailyStatus(p, picks, now);
    expect(status).toMatchObject({ warmup: false, lesson: false, review: false, game: true, done: 1, complete: false });
  });

  it('powtórka konkretnej lekcji wymaga jej id i zaliczenia', () => {
    const now = new Date(2026, 0, 5, 18);
    const picks = buildDailyPicks(emptyProgress(), now);
    const review = { ...picks.review, kind: 'lesson' as const, id: 's1-2', title: 'C, D, E', path: '/lekcja/s1-2' };
    const p = emptyProgress();
    p.history = [{ t: now.getTime(), kind: 'song', id: 'gorace-buleczki', stars: 1, seconds: 60 }];
    expect(dailyStatus(p, { ...picks, review }, now).review).toBe(false);
    p.history.push({ t: now.getTime(), kind: 'lesson', id: 's1-2', stars: 0, seconds: 60 });
    expect(dailyStatus(p, { ...picks, review }, now).review).toBe(false);
    p.history[p.history.length - 1].stars = 1;
    expect(dailyStatus(p, { ...picks, review }, now).review).toBe(true);
  });

  it('niezdana powtórka nie odhacza pozycji w planie', () => {
    const now = new Date(2026, 0, 5, 18);
    const picks = buildDailyPicks(emptyProgress(), now);
    const review = { ...picks.review, kind: 'lesson' as const, id: 's1-2', title: 'C, D, E', path: '/lekcja/s1-2' };
    const p = emptyProgress();
    p.history = [{ t: now.getTime(), kind: 'lesson', id: 's1-2', stars: 0, seconds: 60 }];
    expect(dailyStatus(p, { ...picks, review }, now)).toMatchObject({ review: false, done: 0 });
  });
});

describe('odznaki i kopia zapasowa planów', () => {
  it('ma odznaki pierwszego planu i siedmiu różnych dni', () => {
    const first = achievementById('plan-dnia');
    const week = achievementById('tydzien-planow');
    expect(first && week).toBeTruthy();
    expect(first!.predicate({ ...emptyProgress(), dailyPlans: ['2026-01-05'] })).toBe(true);
    expect(week!.predicate({ ...emptyProgress(), dailyPlans: Array.from({ length: 6 }, (_, i) => `2026-01-0${i + 1}`) })).toBe(false);
    expect(week!.predicate({ ...emptyProgress(), dailyPlans: Array.from({ length: 7 }, (_, i) => `2026-01-0${i + 1}`) })).toBe(true);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });

  it('zapisuje datę raz dziennie i pokazuje komunikat Pino', () => {
    const messages: string[] = [];
    const off = onToast((m) => {
      if (m) messages.push(m.text);
    });
    expect(recordDailyPlan('2026-01-05')).toBe(true);
    expect(recordDailyPlan('2026-01-05')).toBe(false);
    off();

    const p = progressStore.get();
    expect(p.dailyPlans).toEqual(['2026-01-05']);
    expect(p.achievements['plan-dnia']).toBe(Date.now());
    expect(messages.filter((m) => m === 'Plan dnia zrobiony!')).toHaveLength(1);
  });

  it('przyznaje tydzień planów po siedmiu różnych dniach', () => {
    for (let i = 0; i < 7; i++) recordDailyPlan(`2026-01-${String(i + 5).padStart(2, '0')}`);
    const p = progressStore.get();
    expect(p.dailyPlans).toHaveLength(7);
    expect(p.achievements['tydzien-planow']).toBeDefined();
  });

  it('waliduje dailyPlans w kopii zapasowej', () => {
    const p = { ...emptyProgress(), dailyPlans: ['2026-01-05', '2026-01-06'] };
    const res = parseProgressBackup(exportProgress(p));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.progress.dailyPlans).toEqual(['2026-01-05', '2026-01-06']);

    const plain = parseProgressBackup(exportProgress(emptyProgress()));
    expect(plain.ok).toBe(true);
    if (plain.ok) expect(plain.progress.dailyPlans).toBeUndefined();

    const good = JSON.parse(exportProgress(emptyProgress(), new Date(0))) as { progress: Record<string, unknown> };
    for (const bad of ['2026-01-05', ['2026-02-30'], [1], [{ date: '2026-01-05' }], Array(401).fill('2026-01-05')]) {
      const broken = parseProgressBackup(JSON.stringify({ ...good, progress: { ...good.progress, dailyPlans: bad } }));
      expect(broken.ok, JSON.stringify(bad).slice(0, 40)).toBe(false);
    }
  });
});

describe('magazyn planów', () => {
  it('trzyma tylko 14 ostatnich dni', () => {
    const picks = buildDailyPicks(emptyProgress(), NOW);
    const map: DailyMap = {};
    for (let i = 0; i < 20; i++) map[`2026-01-${String(i + 1).padStart(2, '0')}`] = { ...picks, date: `2026-01-${String(i + 1).padStart(2, '0')}` };
    const pruned = pruneDaily(map);
    expect(Object.keys(pruned)).toHaveLength(14);
    expect(Object.keys(pruned)[0]).toBe('2026-01-07');
    expect(Object.keys(pruned).at(-1)).toBe('2026-01-20');
  });

  it('zapis planu usuwa z pamięci dni starsze niż 14', () => {
    const picks = buildDailyPicks(emptyProgress(), NOW);
    const map: DailyMap = {};
    for (let i = 0; i < 20; i++) map[`2025-12-${String(i + 1).padStart(2, '0')}`] = { ...picks, date: `2025-12-${String(i + 1).padStart(2, '0')}` };
    dailyStore.replace(map);
    ensureDailyPlan(progressStore.get());
    const keys = Object.keys(dailyStore.get());
    expect(keys).toHaveLength(14);
    expect(keys).toContain('2026-01-05');
    expect(keys).not.toContain('2025-12-07');
  });

  it('plan nowego dnia zamraża się o północy, zanim zmienią się postępy', () => {
    const listeners = new Set<() => void>();
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: (_: string, l: () => void) => listeners.add(l),
      removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    });
    try {
      vi.setSystemTime(new Date(2026, 0, 5, 23, 59, 50));
      const stop = watchDayRollover();
      expect(dailyStore.get()['2026-01-06']).toBeUndefined();
      vi.advanceTimersByTime(15_000);
      const frozen = dailyStore.get()['2026-01-06'];
      expect(frozen).toEqual(buildDailyPicks(progressStore.get(), new Date(2026, 0, 6, 0, 0, 1)));
      stop();
      expect(listeners.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('zerowanie postępów usuwa też daty zrobionych planów', () => {
    progressStore.set({ dailyPlans: ['2026-01-04'] });
    resetProgress();
    expect(progressStore.get().dailyPlans).toBeUndefined();
  });
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 0, 5, 12));
  resetProgress();
  dailyStore.replace({});
  settingsStore.set({ dailyGoalMin: DEFAULT_SETTINGS.dailyGoalMin });
});

afterEach(() => {
  resetProgress();
  vi.clearAllTimers();
  vi.useRealTimers();
});
