import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineResult } from '../src/engine/ExerciseEngine';
import type { PlanStep, StepPlan } from '../src/music/stepPlan';
import { planProgress, plansStore, recordStep, type Plans } from '../src/store/plans';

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

function step(id: string, from = 1, to = 4): PlanStep {
  return { id, kind: 'hand', from, to, hands: 'R', mode: 'wait', tempo: 1, title: 'Prawa ręka', sub: 'Takty 1–4 · czekaj na mnie' };
}

function plan(...ids: string[]): StepPlan {
  return { phrases: [], steps: ids.map((id, i) => step(id, i + 1, i + 1)) };
}

function empty(): Plans {
  return { songs: {} };
}

beforeEach(() => {
  plansStore.set(empty());
});

afterEach(() => {
  plansStore.set(empty());
  vi.unstubAllGlobals();
});

describe('zapis kroków planu', () => {
  it('zapisuje najlepszy wynik, gwiazdki, liczbę prób i czas', () => {
    const before = Date.now();
    recordStep('utwor', 'hand:1-4:R:wait:100', result({ accuracy: 0.8, stars: 2 }));
    const rec = plansStore.get().songs.utwor['hand:1-4:R:wait:100'];
    expect(rec).toMatchObject({ best: 0.8, stars: 2, plays: 1 });
    expect(rec.last).toBeGreaterThanOrEqual(before);
    expect(rec.last).toBeLessThanOrEqual(Date.now());
  });

  it('nie pogarsza wyniku przy słabszej powtórce i liczy próby', () => {
    recordStep('utwor', 'krok', result({ accuracy: 0.92, stars: 3 }));
    recordStep('utwor', 'krok', result({ accuracy: 0.7, stars: 1 }));
    recordStep('utwor', 'krok', result({ accuracy: 0.95, stars: 3 }));
    expect(plansStore.get().songs.utwor.krok).toMatchObject({ best: 0.95, stars: 3, plays: 3 });
  });

  it('trzyma kroki różnych utworów osobno', () => {
    recordStep('a', 'krok', result({ accuracy: 0.9, stars: 2 }));
    recordStep('b', 'krok', result({ accuracy: 0.6, stars: 1 }));
    expect(plansStore.get().songs.a.krok).toMatchObject({ best: 0.9, stars: 2 });
    expect(plansStore.get().songs.b.krok).toMatchObject({ best: 0.6, stars: 1 });
  });

  it('zapisuje pod kluczem pianople.plans.v1', () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { getItem: () => null, setItem });
    recordStep('utwor', 'krok', result());
    expect(setItem).toHaveBeenCalledWith('pianople.plans.v1', expect.any(String));
    const saved = JSON.parse(setItem.mock.calls[0][1] as string) as Plans;
    expect(saved.songs.utwor.krok).toMatchObject({ best: 1, stars: 3, plays: 1 });
  });
});

describe('postęp planu', () => {
  it('liczy zaliczone kroki od 2 gwiazdek i wskazuje pierwszy brakujący', () => {
    const p = plan('a', 'b', 'c');
    expect(planProgress('utwor', p)).toEqual({ done: 0, total: 3, current: 0 });

    recordStep('utwor', 'a', result({ stars: 2, accuracy: 0.9 }));
    expect(planProgress('utwor', p)).toEqual({ done: 1, total: 3, current: 1 });

    recordStep('utwor', 'b', result({ stars: 1, accuracy: 0.75 }));
    expect(planProgress('utwor', p)).toEqual({ done: 1, total: 3, current: 1 });

    recordStep('utwor', 'b', result({ stars: 2, accuracy: 0.86 }));
    expect(planProgress('utwor', p)).toEqual({ done: 2, total: 3, current: 2 });

    recordStep('utwor', 'c', result({ stars: 3, accuracy: 1 }));
    expect(planProgress('utwor', p)).toEqual({ done: 3, total: 3, current: 3 });
  });

  it('pomija kroki spoza planu i nie miesza utworów', () => {
    const p = plan('a');
    recordStep('inny', 'a', result({ stars: 3 }));
    recordStep('utwor', 'stary-krok', result({ stars: 3 }));
    expect(planProgress('utwor', p)).toEqual({ done: 0, total: 1, current: 0 });
  });

  it('pusty plan kończy się od razu', () => {
    expect(planProgress('utwor', plan())).toEqual({ done: 0, total: 0, current: 0 });
  });
});
