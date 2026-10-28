/**
 * Poziom gry przekazany w adresie ekranu, np. `/trening/nuty/3`.
 * Plan dnia zna polecany poziom i może dopisać go jako trzeci segment trasy.
 */
export function parseLevelParam(raw: string | undefined, min = 1, max = 5): number | null {
  if (raw === undefined || !/^\d+$/.test(raw)) return null;
  const level = Number(raw);
  return level >= min && level <= max ? level : null;
}
