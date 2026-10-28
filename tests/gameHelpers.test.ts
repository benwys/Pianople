import { describe, expect, it } from 'vitest';
import { parseLevelParam } from '../src/games/levelParam';
import { PRACTICE_IDLE_CAP_SECONDS, idleSeconds } from '../src/games/practice';

describe('poziom z trasy', () => {
  it('przyjmuje tylko liczbę całkowitą z dozwolonego zakresu', () => {
    expect(parseLevelParam('3', 1, 5)).toBe(3);
    expect(parseLevelParam('1', 1, 3)).toBe(1);
    expect(parseLevelParam(undefined)).toBeNull();
    expect(parseLevelParam('0')).toBeNull();
    expect(parseLevelParam('6')).toBeNull();
    expect(parseLevelParam('3.5')).toBeNull();
    expect(parseLevelParam('x')).toBeNull();
  });
});

describe('czas praktyki', () => {
  it('liczy sekundy i dociąga przerwę do limitu bezczynności', () => {
    expect(idleSeconds(1_000, 11_000)).toBe(10);
    expect(idleSeconds(1_000, 1_000 + (PRACTICE_IDLE_CAP_SECONDS + 60) * 1000)).toBe(PRACTICE_IDLE_CAP_SECONDS);
    expect(idleSeconds(11_000, 1_000)).toBe(0);
  });
});
