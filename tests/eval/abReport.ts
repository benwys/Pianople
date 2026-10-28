/**
 * Raport porównania wersji detektora z plików `ab.eval.ts` (JSON w liniach):
 *
 *   node tests/eval/abReport.ts a.jsonl [b.jsonl]
 *
 * Dla każdej wersji: J i jego składniki w każdym warunku ćwiczenia, trafienia według oktaw, F1 wolnej gry. Przy dwóch
 * plikach także różnice, test McNemara na parach nut i 95% przedział ufności zmiany trafień (bootstrap po fragmentach).
 */
import { readFileSync } from 'node:fs';
import { bootstrapDiff, mcnemar, type ClipResult } from './stats.ts';

interface Row extends ClipResult {
  label: string;
  suite: string;
  variant: string;
  clip: string;
  byOctave?: Record<string, [number, number]>;
}

const files = process.argv.slice(2);
if (!files.length) {
  console.error('użycie: node tests/eval/abReport.ts a.jsonl [b.jsonl]');
  process.exit(2);
}
const runs = files.map((f) =>
  readFileSync(f, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Row)
    .map((r) => ({ ...r, name: r.clip })),
);

const sum = (rows: Row[], k: string) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
const J = (rows: Row[]) => sum(rows, 'hits') - sum(rows, 'early') - sum(rows, 'wrong') - sum(rows, 'phHit') - sum(rows, 'repHit');
const variants = (suite: string) => [...new Set(runs.flatMap((rs) => rs.filter((r) => r.suite === suite).map((r) => r.variant)))];
const pick = (rs: Row[], suite: string, v: string) => rs.filter((r) => r.suite === suite && r.variant === v);
const signed = (x: number, d = 0) => (x > 0 ? '+' : '') + x.toFixed(d);

const lines: string[] = [`wersje: ${runs.map((rs, i) => `${'AB'[i]} = ${rs[0]?.label ?? files[i]}`).join(', ')}`];
const total: number[] = runs.map(() => 0);
for (const v of variants('practice')) {
  const rows = runs.map((rs) => pick(rs, 'practice', v));
  lines.push(`\nćwiczenie, ${v} (${rows[0].length} fragmentów, ${sum(rows[0], 'total')} nut, widm ${sum(rows[0], 'ph')}, powtórzeń ${sum(rows[0], 'rep')})`);
  lines.push('       J  na czas  za wcześnie  błędy  widma  powtórzenia');
  rows.forEach((r, i) => {
    total[i] += J(r);
    lines.push(`  ${'AB'[i]} ${String(J(r)).padStart(6)} ${String(sum(r, 'hits')).padStart(8)} ${String(sum(r, 'early')).padStart(12)} ${String(sum(r, 'wrong')).padStart(6)} ${String(sum(r, 'phHit')).padStart(6)} ${String(sum(r, 'repHit')).padStart(12)}`);
  });
  if (rows.length === 2) {
    const [a, b] = rows;
    const m = mcnemar(a, b);
    const [lo, hi] = bootstrapDiff(a, b);
    lines.push(
      `  Δ  ${signed(J(b) - J(a)).padStart(6)} ${signed(sum(b, 'hits') - sum(a, 'hits')).padStart(8)} ${signed(sum(b, 'early') - sum(a, 'early')).padStart(12)} ${signed(sum(b, 'wrong') - sum(a, 'wrong')).padStart(6)} ${signed(sum(b, 'phHit') - sum(a, 'phHit')).padStart(6)} ${signed(sum(b, 'repHit') - sum(a, 'repHit')).padStart(12)}` +
        `   nuty −${m.lost}/+${m.gained} p=${m.p.toPrecision(2)}, trafienia 95% [${signed(lo * 100, 2)}; ${signed(hi * 100, 2)}] p.p.`,
    );
  }
  const oct = runs.map((rs) => {
    const acc: Record<string, [number, number]> = {};
    for (const r of pick(rs, 'practice', v)) for (const [k, [h, n]] of Object.entries(r.byOctave ?? {})) {
      acc[k] ??= [0, 0];
      acc[k][0] += h;
      acc[k][1] += n;
    }
    return acc;
  });
  const keys = Object.keys(oct[0]).sort((x, y) => Number(x.slice(1)) - Number(y.slice(1)));
  lines.push('  oktawy: ' + keys.map((k) => `${k} ${oct.map((o) => (o[k] ? `${o[k][0]}` : '-')).join('→')}/${oct[0][k][1]}`).join(', '));
}
if (variants('practice').length) lines.push(`\nJ razem: ${total.map((t, i) => `${'AB'[i]} ${t}`).join(', ')}${total.length === 2 ? ` (Δ ${signed(total[1] - total[0])})` : ''}`);
for (const v of variants('free')) {
  const f1 = runs.map((rs) => {
    const r = pick(rs, 'free', v);
    const tp = sum(r, 'tp');
    return { f1: (2 * tp) / Math.max(1, sum(r, 'ref') + sum(r, 'est')), p: tp / Math.max(1, sum(r, 'est')), r: tp / Math.max(1, sum(r, 'ref')) };
  });
  lines.push(`wolna gra, ${v}: ` + f1.map((x, i) => `${'AB'[i]} F1 ${(x.f1 * 100).toFixed(1)}% (P ${(x.p * 100).toFixed(1)}, R ${(x.r * 100).toFixed(1)})`).join(', '));
}
console.log(lines.join('\n'));
