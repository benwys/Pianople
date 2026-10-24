/**
 * Porównanie dwóch przebiegów ewaluacji (pliki z EVAL_OUT) na tych samych nutach:
 *
 *   EVAL_OUT=a.json npm run eval -- tests/eval/practice   (wersja A)
 *   EVAL_OUT=b.json npm run eval -- tests/eval/practice   (wersja B)
 *   npm run eval:compare -- a.json b.json
 *
 * Dla każdego wariantu: zmiana trafień, test McNemara na parach nut i 95% przedział ufności z bootstrapu po
 * fragmentach. Zmiana progów domyślnych (DEFAULT_TUNING) wymaga przedziału, który nie obejmuje pogorszenia.
 */
import { readFileSync } from 'node:fs';
import { bootstrapDiff, f1Of, mcnemar, type ClipResult } from './stats.ts';

type Run = Record<string, { code: string; sr: number; clips: ClipResult[] }>;

const [fa, fb] = process.argv.slice(2);
if (!fa || !fb) {
  console.error('użycie: npm run eval:compare -- a.json b.json');
  process.exit(2);
}
const A = JSON.parse(readFileSync(fa, 'utf8')) as Run;
const B = JSON.parse(readFileSync(fb, 'utf8')) as Run;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const ci = ([lo, hi]: [number, number]) => `CI95 [${(lo * 100).toFixed(2)}; ${(hi * 100).toFixed(2)}] p.p.`;
const total = (cs: ClipResult[], k: keyof ClipResult) => cs.reduce((s, c) => s + (Number(c[k]) || 0), 0);

for (const key of Object.keys(A)) {
  const a = A[key];
  const b = B[key];
  if (!b) continue;
  if (key.startsWith('free/')) {
    console.log(`${key}: F1 ${pct(f1Of(a.clips))} → ${pct(f1Of(b.clips))}, różnica ${ci(bootstrapDiff(a.clips, b.clips, f1Of))}`);
    continue;
  }
  const m = mcnemar(a.clips, b.clips);
  const range = bootstrapDiff(a.clips, b.clips);
  const dh = total(b.clips, 'hits') - total(a.clips, 'hits');
  const dw = total(b.clips, 'wrong') - total(a.clips, 'wrong');
  // ćwiczenie: zaliczenia sprzed uderzenia i nut-widm (zapisanych, niezagranych)
  const extra = (['early', 'phHit'] as const)
    .filter((k) => a.clips.some((c) => c[k] !== undefined))
    .map((k) => {
      const d = total(b.clips, k) - total(a.clips, k);
      return `, ${k === 'early' ? 'przedwczesne' : 'zaliczone widma'} ${d >= 0 ? '+' : ''}${d}`;
    })
    .join('');
  console.log(
    `${key}: trafione ${dh >= 0 ? '+' : ''}${dh} (utracone ${m.lost}, nowe ${m.gained}, McNemar p=${m.p.toFixed(3)}, ${ci(range)}), błędne ${dw >= 0 ? '+' : ''}${dw}${extra}` +
      (a.sr !== b.sr ? `  [uwaga: ${a.sr} vs ${b.sr} Hz]` : ''),
  );
}
