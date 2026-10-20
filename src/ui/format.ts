/** m:ss — długość utworu. */
export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** „5 min”, „1 h 20 min” — czas ćwiczeń. */
export function formatMinutes(seconds: number): string {
  const total = Math.round(seconds / 60);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Polska odmiana: 1 utwór, 2 utwory, 5 utworów. */
export function plural(n: number, one: string, few: string, many: string): string {
  const r10 = n % 10;
  const r100 = n % 100;
  if (n === 1) return one;
  if (r10 >= 2 && r10 <= 4 && (r100 < 12 || r100 > 14)) return few;
  return many;
}
