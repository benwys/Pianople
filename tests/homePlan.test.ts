import { describe, expect, it } from 'vitest';
import { buildDailyPicks, dailyStatus } from '../src/data/dailyPlan';
import { planItems } from '../src/ui/screens/home/data';
import type { Progress } from '../src/store/progress';

function emptyProgress(): Progress {
  return { lessons: {}, songs: {}, practiceSeconds: 0, days: [], history: [], daySeconds: {}, achievements: {} };
}

const NOW = new Date(2026, 0, 5, 9);

describe('lista planu na Starcie', () => {
  it('pokazuje cztery pozycje, w tym lekcję, i licznik zgadza się z listą', () => {
    const p = emptyProgress();
    const picks = buildDailyPicks(p, NOW, 10);
    const status = dailyStatus(p, picks, NOW);
    const items = planItems(picks, status);

    expect(items.map((it) => it.key)).toEqual(['warmup', 'lesson', 'review', 'game']);
    expect(items).toHaveLength(status.total);
    expect(items.filter((it) => it.done)).toHaveLength(status.done);
    expect(items.reduce((sum, it) => sum + it.minutes, 0)).toBe(10);
  });

  it('po wszystkich czterech sesjach licznik pokazuje 4/4', () => {
    const p = emptyProgress();
    const picks = buildDailyPicks(p, NOW, 10);
    p.history = [
      { t: NOW.getTime(), kind: 'practice', id: picks.warmup.id, seconds: 60 },
      { t: NOW.getTime(), kind: 'lesson', id: picks.lesson.id, stars: 1, seconds: 60 },
      { t: NOW.getTime(), kind: 'song', id: 'gorace-buleczki', stars: 1, seconds: 60 },
      { t: NOW.getTime(), kind: 'practice', id: picks.game.id, seconds: 60 },
    ];
    const status = dailyStatus(p, picks, NOW);
    const items = planItems(picks, status);
    expect(items.filter((it) => it.done)).toHaveLength(items.length);
    expect(status.complete).toBe(true);
  });
});
