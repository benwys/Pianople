/**
 * Statystyka porównań dwóch wersji detektora na tych samych nutach: dokładny test McNemara na parach (nuta trafiona
 * w jednej, chybiona w drugiej) i przedział ufności różnicy odsetka trafień z bootstrapu po fragmentach (nuty jednego
 * utworu nie są niezależne). Bez zależności — używa go też tests/eval/compare.ts uruchamiany wprost przez Node.
 */

/** Wynik jednego fragmentu: liczby i wektor trafień per nuta („0101…”, w kolejności nut). */
export interface ClipResult {
  name: string;
  hits?: number;
  total?: number;
  wrong?: number;
  ph?: number;
  phHit?: number;
  hitsArr?: string;
  tp?: number;
  ref?: number;
  est?: number;
  fp?: number;
  [k: string]: unknown;
}

function logFact(n: number): number {
  let s = 0;
  for (let i = 2; i <= n; i++) s += Math.log(i);
  return s;
}

/** Dwustronny dokładny test McNemara: `lost` — trafione w A, chybione w B; `gained` — odwrotnie. */
export function mcnemarP(lost: number, gained: number): number {
  const n = lost + gained;
  if (!n) return 1;
  const k = Math.min(lost, gained);
  const lf = logFact(n);
  let p = 0;
  for (let i = 0; i <= k; i++) p += Math.exp(lf - logFact(i) - logFact(n - i) - n * Math.log(2));
  return Math.min(1, 2 * p);
}

/** Pary nut z wektorów trafień (fragmenty po nazwie, nuty po kolejności). */
export function mcnemar(a: ClipResult[], b: ClipResult[]): { lost: number; gained: number; p: number } {
  let lost = 0;
  let gained = 0;
  for (const ca of a) {
    const cb = b.find((x) => x.name === ca.name);
    if (!cb || !ca.hitsArr || !cb.hitsArr || ca.hitsArr.length !== cb.hitsArr.length) continue;
    for (let i = 0; i < ca.hitsArr.length; i++) {
      if (ca.hitsArr[i] === '1' && cb.hitsArr[i] === '0') lost++;
      else if (ca.hitsArr[i] === '0' && cb.hitsArr[i] === '1') gained++;
    }
  }
  return { lost, gained, p: mcnemarP(lost, gained) };
}

/**
 * 95% przedział ufności różnicy (B − A) statystyki `stat` z bootstrapu po fragmentach (domyślnie odsetek trafień).
 * Stałe ziarno — ten sam wynik przy każdym uruchomieniu.
 */
export function bootstrapDiff(
  a: ClipResult[],
  b: ClipResult[],
  stat: (cs: ClipResult[]) => number = (cs) => cs.reduce((s, c) => s + (c.hits ?? 0), 0) / Math.max(1, cs.reduce((s, c) => s + (c.total ?? 0), 0)),
  iters = 2000,
): [number, number] {
  const pairs = a.map((ca) => [ca, b.find((x) => x.name === ca.name)] as const).filter((p): p is readonly [ClipResult, ClipResult] => !!p[1]);
  const n = pairs.length;
  if (!n) return [0, 0];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const d: number[] = [];
  for (let it = 0; it < iters; it++) {
    const idx = Array.from({ length: n }, () => Math.floor(rnd() * n));
    d.push(stat(idx.map((i) => pairs[i][1])) - stat(idx.map((i) => pairs[i][0])));
  }
  d.sort((x, y) => x - y);
  return [d[Math.floor(iters * 0.025)], d[Math.floor(iters * 0.975)]];
}

/** F1 z sumy fragmentów (wolna gra). */
export function f1Of(cs: ClipResult[]): number {
  let tp = 0;
  let ref = 0;
  let est = 0;
  for (const c of cs) {
    tp += c.tp ?? 0;
    ref += c.ref ?? 0;
    est += c.est ?? 0;
  }
  return ref + est ? (2 * tp) / (ref + est) : 0;
}
