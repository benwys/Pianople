import { beforeEach, describe, expect, it } from 'vitest';
import { drillsStore, lastSeed, levelKey, markDrillOpened, nextSeed } from '../src/store/drills';

beforeEach(() => {
  drillsStore.replace({ tech: {}, levels: {}, opened: {} });
});

describe('ziarna ćwiczeń generowanych', () => {
  it('nowe ćwiczenie nie powtarza otwartego bez wyniku, a „powtórz” wraca do ostatniego otwartego', () => {
    expect(nextSeed('a-vista', 1)).toBe(1);
    markDrillOpened('a-vista', 1, 4);
    expect(lastSeed('a-vista', 1)).toBe(4);
    expect(nextSeed('a-vista', 1)).toBe(5);

    drillsStore.set({
      levels: { [levelKey('a-vista', 1)]: { plays: 1, sum: 1, best: 1, seed: 4 } },
    });
    expect(nextSeed('a-vista', 1)).toBe(5);

    markDrillOpened('a-vista', 1, 9);
    expect(lastSeed('a-vista', 1)).toBe(9);
    expect(nextSeed('a-vista', 1)).toBe(10);
  });

  it('starszy zapisany wynik nie cofa ostatnio otwartego ziarna', () => {
    drillsStore.set({
      levels: { [levelKey('rytm', 2)]: { plays: 2, sum: 1.5, best: 0.8, seed: 7 } },
    });
    expect(lastSeed('rytm', 2)).toBe(7);
    expect(nextSeed('rytm', 2)).toBe(8);
  });
});
