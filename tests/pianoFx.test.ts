import { describe, expect, it } from 'vitest';
import type { NoteMark } from '../src/engine/ExerciseEngine';
import {
  advanceGuide,
  effectProgress,
  fiveFingerBand,
  FRESH_HIT,
  FRESH_MISS,
  FX_COLORS,
  fxState,
  HIT_FX_LIFE,
  lighten,
  nextPositions,
  observeMark,
  POPUP_GAP,
  popupLabel,
  schedulePopup,
} from '../src/ui/render/pianoFx';

const hit = (grade: 'perfect' | 'good' | 'ok', error: number): NoteMark => ({ state: 'hit', grade, error });

describe('efekty trafień i etykiety czasu', () => {
  it('liczy postęp efektu i kończy go po czasie życia', () => {
    expect(effectProgress(0.5, 0.5, HIT_FX_LIFE)).toBe(0);
    expect(effectProgress(0.75, 0.5, HIT_FX_LIFE)).toBeCloseTo(0.5);
    expect(effectProgress(1, 0.5, HIT_FX_LIFE)).toBe(1);
    expect(effectProgress(1.01, 0.5, HIT_FX_LIFE)).toBeNull();
    expect(effectProgress(0.4, 0.5, HIT_FX_LIFE)).toBeNull();
    expect(effectProgress(1, 0.5, 0)).toBeNull();
  });

  it('rejestruje tylko pierwsze zobaczenie trafienia i chybienia', () => {
    const marks = new Map<number, NoteMark>();
    const fx = fxState(marks);
    expect(fxState(marks)).toBe(fx);
    expect(fxState(new Map())).not.toBe(fx);

    expect(observeMark(fx, 1, { state: 'pending' }, 1)).toBe(0);
    expect(observeMark(fx, 1, hit('perfect', 0), 2)).toBe(FRESH_HIT);
    expect(fx.hits.get(1)).toBe(2);
    expect(observeMark(fx, 1, hit('perfect', 0), 3)).toBe(0);
    expect(observeMark(fx, 2, { state: 'missed' }, 4)).toBe(FRESH_MISS);
    expect(fx.misses.get(2)).toBe(4);
    expect(observeMark(fx, 2, { state: 'missed' }, 5)).toBe(0);
  });

  it('dobiera polskie etykiety oceny czasu', () => {
    expect(popupLabel('perfect', 0.03)).toBe('Idealnie');
    expect(popupLabel('good', -0.12)).toBe('Dobrze');
    expect(popupLabel('ok', -0.25)).toBe('Za wcześnie');
    expect(popupLabel('ok', 0.25)).toBe('Za późno');
    expect(popupLabel('perfect', 0)).toBeNull();
    expect(popupLabel(undefined, 0.1)).toBeNull();
    expect(popupLabel('perfect', undefined)).toBeNull();
    expect(FX_COLORS.good).toBe('#3fd0b0');
  });

  it('dławi etykiety w jednej ręce, ale nie w drugiej', () => {
    const fx = fxState(new Map());
    expect(schedulePopup(fx, 'R', hit('perfect', 0.01), 10, 100)?.text).toBe('Idealnie');
    expect(fx.popups.R).toMatchObject({ text: 'Idealnie', t: 10, x: 100 });
    expect(schedulePopup(fx, 'R', hit('good', -0.04), 10.1, 120)).toBeNull();
    expect(schedulePopup(fx, 'L', hit('ok', 0.2), 10.1, 300)?.text).toBe('Za późno');
    expect(schedulePopup(fx, 'R', hit('good', -0.04), 10 + POPUP_GAP, 120)?.text).toBe('Dobrze');
    // w trybie „czekaj na mnie” błąd jest zerowy — etykieta nie zajmuje okna
    expect(schedulePopup(fx, 'L', hit('perfect', 0), 11, 300)).toBeNull();
    expect(schedulePopup(fx, 'L', hit('good', 0.04), 11, 300)?.text).toBe('Dobrze');
  });
});

describe('pozycja pięciopalcowa', () => {
  it('wylicza pasmo z palca i nuty', () => {
    expect(fiveFingerBand(60, 1)).toEqual({ lo: 60, hi: 67 });
    expect(fiveFingerBand(64, 3)).toEqual({ lo: 60, hi: 67 });
    expect(fiveFingerBand(67, 1)).toEqual({ lo: 67, hi: 74 });
    expect(fiveFingerBand(60, 5)).toEqual({ lo: 53, hi: 60 });
    expect(fiveFingerBand(60, undefined)).toBeNull();
    expect(fiveFingerBand(60, 0)).toBeNull();
    expect(fiveFingerBand(60, 6)).toBeNull();
  });

  it('bierze najbliższą nutę z palcowaniem dla każdej ręki', () => {
    const notes = [
      { midi: 60, hand: 'R' as const, start: 0, finger: 1 },
      { midi: 48, hand: 'L' as const, start: 2, finger: 1 },
      { midi: 62, hand: 'R' as const, start: 0.75, finger: undefined },
      { midi: 67, hand: 'R' as const, start: 4, finger: 1 },
    ];
    expect(nextPositions(notes, 0, 'both')).toEqual({ R: { lo: 60, hi: 67 }, L: { lo: 48, hi: 55 } });
    expect(nextPositions(notes, 1.5, 'both')).toEqual({ R: { lo: 67, hi: 74 }, L: { lo: 48, hi: 55 } });
    expect(nextPositions(notes, 4.5, 'R')).toEqual({ R: null, L: null });
    expect(nextPositions(notes, 0, 'L')).toEqual({ R: null, L: { lo: 48, hi: 55 } });
  });

  it('animuje zmianę pasma, zachowując poprzednie', () => {
    const first = advanceGuide(null, { lo: 60, hi: 67 }, 1);
    expect(first).toEqual({ lo: 60, hi: 67, prevLo: null, prevHi: null, since: 1 });
    expect(advanceGuide(first, { lo: 60, hi: 67 }, 2)).toBe(first);
    const next = advanceGuide(first, { lo: 67, hi: 74 }, 3);
    expect(next).toMatchObject({ lo: 67, hi: 74, prevLo: 60, prevHi: 67, since: 3 });
    expect(advanceGuide(next, null, 4)).toBeNull();
  });
});

describe('kolory efektów', () => {
  it('rozjaśnia kolor i przycina zakres', () => {
    expect(lighten('#000000', 1)).toBe('rgb(255,255,255)');
    expect(lighten('#000000', 0)).toBe('rgb(0,0,0)');
    expect(lighten('#336699', 0.5)).toBe('rgb(179,230,255)');
    expect(lighten('#336699', -1)).toBe('rgb(51,102,153)');
    expect(lighten('#336699', 2)).toBe('rgb(255,255,255)');
    expect(lighten('red', 0.5)).toBe('red');
  });
});
