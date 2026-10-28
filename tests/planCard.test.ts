import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { starsFor } from '../src/engine/ExerciseEngine';
import type { PlanStep } from '../src/music/stepPlan';
import { STEP_PASS_STARS } from '../src/music/stepPlan';
import { StepCard, STEP_PASS_ACCURACY, stepScore } from '../src/ui/screens/PlanScreen';
import type { StepRecord } from '../src/store/plans';

const STEP: PlanStep = {
  id: 'tempo:1-4:both:tempo:70',
  kind: 'tempo',
  from: 1,
  to: 4,
  hands: 'both',
  mode: 'tempo',
  tempo: 0.7,
  title: 'Obie ręce w tempie',
  sub: 'Takty 1–4 · w tempie 70%',
};

function record(over: Partial<StepRecord>): StepRecord {
  return { best: 0, stars: 0, plays: 1, last: 0, ...over };
}

describe('wynik kroku planu', () => {
  it('próg planu zgadza się z gwiazdkami silnika', () => {
    expect(starsFor(STEP_PASS_ACCURACY)).toBe(STEP_PASS_STARS);
    expect(starsFor(STEP_PASS_ACCURACY - 0.001)).toBeLessThan(STEP_PASS_STARS);
  });

  it('liczy brak do progu 2 gwiazdek (85%)', () => {
    expect(stepScore(undefined)).toMatchObject({ bestPct: 0, missingPct: 85, done: false, played: false });
    expect(stepScore(record({ best: 0.83, stars: 1 }))).toMatchObject({ bestPct: 83, missingPct: 2, done: false, played: true });
    expect(stepScore(record({ best: 0.849, stars: 1 }))).toMatchObject({ bestPct: 84, missingPct: 1, done: false });
    expect(stepScore(record({ best: 0.85, stars: 2 }))).toMatchObject({ bestPct: 85, missingPct: 0, done: true });
    expect(stepScore(record({ best: 1, stars: 3 }))).toMatchObject({ bestPct: 100, missingPct: 0, done: true });
  });

  it('karta pokazuje najlepszy wynik przed zaliczeniem i ile brakuje', () => {
    const html = renderToStaticMarkup(
      createElement(StepCard, { id: 'utwor', step: STEP, index: 0, record: record({ best: 0.83, stars: 1 }), current: false, i: 0 }),
    );
    expect(html).toContain('83%');
    expect(html).toContain('brak 2 p.p.');
    expect(html).toContain('Najlepszy wynik 83%');
    expect(html).toContain('do zaliczenia brakuje 2 punktów procentowych');
    expect(html).not.toContain('kp-step enter done');
  });

  it('po zaliczeniu pokazuje wynik bez braku i znacznik done', () => {
    const html = renderToStaticMarkup(
      createElement(StepCard, { id: 'utwor', step: STEP, index: 0, record: record({ best: 0.9, stars: 2 }), current: false, i: 0 }),
    );
    expect(html).toContain('90%');
    expect(html).toContain('kp-step enter done');
    expect(html).not.toContain('brak 0 p.p.');
    expect(html).not.toContain('punktów procentowych');
  });
});
