import { describe, expect, it } from 'vitest';
import { barEnd, barOfBeat, barRange, barStart, displayBarNumber } from '../src/music/bars';

describe('numeracja taktów', () => {
  it('bez przedtaktu zaczyna od taktu 1', () => {
    const s = { pickup: 0, barLength: 4, totalBeats: 16 };
    expect(barRange(s)).toEqual({ first: 1, last: 4 });
    expect(barOfBeat(s, 0)).toBe(1);
    expect(barOfBeat(s, 3.99)).toBe(1);
    expect(barOfBeat(s, 4)).toBe(2);
    expect(barStart(s, 3)).toBe(8);
    expect(barEnd(s, 4)).toBe(16);
  });

  it('przedtakt to takt 0', () => {
    const s = { pickup: 0.5, barLength: 1.5, totalBeats: 0.5 + 1.5 * 3 };
    expect(barRange(s)).toEqual({ first: 0, last: 3 });
    expect(barOfBeat(s, 0.25)).toBe(0);
    expect(barOfBeat(s, 0.5)).toBe(1);
    expect(barStart(s, 0)).toBe(0);
    expect(barStart(s, 2)).toBe(2);
    expect(barEnd(s, 0)).toBe(0.5);
  });

  it('krótki ostatni takt jest przycięty', () => {
    const s = { pickup: 1, barLength: 3, totalBeats: 1 + 3 * 2 + 2 };
    expect(barRange(s).last).toBe(3);
    expect(barEnd(s, 3)).toBe(9);
  });

  it('barOffset przesuwa numerację fragmentu bez zmiany czasów', () => {
    const s = { pickup: 0, barLength: 4, totalBeats: 32, barOffset: 8 };
    expect(barRange(s)).toEqual({ first: 9, last: 16 });
    expect(barOfBeat(s, 0)).toBe(9);
    expect(barOfBeat(s, 4)).toBe(10);
    expect(barOfBeat(s, 15.99)).toBe(12);
    expect(barStart(s, 9)).toBe(0);
    expect(barStart(s, 10)).toBe(4);
    expect(barEnd(s, 16)).toBe(32);
  });

  it('barOffset działa też z przedtaktem', () => {
    const s = { pickup: 1, barLength: 3, totalBeats: 1 + 2 * 3, barOffset: 2 };
    expect(barRange(s)).toEqual({ first: 2, last: 4 });
    expect(barOfBeat(s, 0)).toBe(2);
    expect(barOfBeat(s, 1)).toBe(3);
    expect(barStart(s, 2)).toBe(0);
    expect(barStart(s, 3)).toBe(1);
    expect(barEnd(s, 2)).toBe(1);
    expect(barEnd(s, 4)).toBe(7);
    expect(displayBarNumber(1, 2)).toBe(3);
  });
});
