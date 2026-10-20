import { describe, expect, it } from 'vitest';
import { barEnd, barOfBeat, barRange, barStart } from '../src/music/bars';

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
});
