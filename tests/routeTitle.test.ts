import { describe, expect, it } from 'vitest';
import { routeTitle } from '../src/router';

describe('tytuł dokumentu z trasy', () => {
  it('nazywa ekran i dodaje nazwę aplikacji', () => {
    expect(routeTitle([])).toBe('Start — Pianople');
    expect(routeTitle(['biblioteka'])).toBe('Biblioteka — Pianople');
    expect(routeTitle(['lekcja', 's1-1'])).toBe('Lekcja — Pianople');
    expect(routeTitle(['utwor', 'menuet-g'])).toBe('Utwór — Pianople');
  });

  it('rozróżnia podstrony treningu', () => {
    expect(routeTitle(['trening'])).toBe('Trening — Pianople');
    expect(routeTitle(['trening', 'nuty'])).toBe('Czytanie nut — Pianople');
    expect(routeTitle(['trening', 'sluch'])).toBe('Trening słuchu — Pianople');
    expect(routeTitle(['trening', 'a-vista'])).toBe('Czytanie a vista — Pianople');
  });

  it('nieznana trasa pokazuje Start, tak jak router', () => {
    expect(routeTitle(['nie-ma-takiej'])).toBe('Start — Pianople');
    expect(routeTitle(['trening', 'nie-ma-takiej'])).toBe('Trening — Pianople');
  });
});
