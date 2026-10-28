import { describe, expect, it } from 'vitest';
import { activeTrack, nextLessonId, type Progress } from '../src/store/progress';

function emptyProgress(): Progress {
  return { lessons: {}, songs: {}, practiceSeconds: 0, days: [], history: [], daySeconds: {}, achievements: {} };
}

function lesson(p: Progress, id: string, stars: number, last: number): void {
  p.lessons[id] = { stars, best: stars >= 1 ? 1 : 0.5, plays: 1, last };
}

describe('„Kontynuuj” a wybór toru', () => {
  it('próba z 0 gwiazdkami nie przeskakuje na tor zaawansowany', () => {
    const p = emptyProgress();
    lesson(p, 's1-1', 1, 10);
    lesson(p, 's19-1', 0, 100);

    expect(activeTrack(p).id).toBe('podstawy');
    expect(nextLessonId(p)).toBe('s1-2');
  });

  it('0 gwiazdek bez żadnego zaliczenia zostawia pierwszy tor', () => {
    const p = emptyProgress();
    lesson(p, 's19-1', 0, 100);
    expect(activeTrack(p).id).toBe('podstawy');
    expect(nextLessonId(p)).toBe('s1-1');
  });

  it('zaliczona lekcja w innym torze przełącza „Kontynuuj”', () => {
    const p = emptyProgress();
    lesson(p, 's1-1', 1, 10);
    lesson(p, 's13-1', 1, 100);

    expect(activeTrack(p).id).toBe('sredni');
    expect(nextLessonId(p)).toBe('s13-2');
  });

  it('nieudane powtórzenie zaliczonej lekcji nie liczy się jako ostatnie zaliczenie', () => {
    const p = emptyProgress();
    lesson(p, 's1-1', 1, 300);
    lesson(p, 's13-1', 1, 200);
    p.history = [
      { t: 100, kind: 'lesson', id: 's1-1', stars: 1, seconds: 60 },
      { t: 200, kind: 'lesson', id: 's13-1', stars: 1, seconds: 60 },
      { t: 300, kind: 'lesson', id: 's1-1', stars: 0, seconds: 60 },
    ];

    expect(activeTrack(p).id).toBe('sredni');
    expect(nextLessonId(p)).toBe('s13-2');
  });
});
