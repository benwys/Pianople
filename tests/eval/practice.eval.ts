/// <reference types="node" />
import { describe, it } from 'vitest';
import { checkGolden, EVAL_SR as SR, reportHeader, requireData } from './harness';
import { decodeAudio, evalClips, pct, referenceNotes } from './maestro';
import { practice, TIMING } from './practiceRun';
import type { ClipResult } from './stats';
import { applyVariant, VARIANTS } from './variants';

/**
 * Ćwiczenie „w tempie” na prawdziwym fortepianie (`practiceRun.ts`), zbiór testowy MAESTRO. Warianty nagrania
 * symulują telefon, a odchyłki grającego od nut — człowieka (TIMING). Wynik porównywany ze złotymi liczbami
 * (tests/eval/harness.ts).
 */

describe('ćwiczenie w tempie na nagraniach MAESTRO (detektor z nutami + silnik)', () => {
  const clips = requireData('maestro', evalClips());
  console.log(`ćwiczenie w tempie — ${reportHeader()}, odchyłki grającego σ ${Math.round(TIMING * 1000)} ms`);
  for (const [variant, cfg] of Object.entries(VARIANTS).filter(([v]) => !process.env.VARIANT || v === process.env.VARIANT)) {
    it(variant, () => {
      const rows: string[] = [];
      const results: ClipResult[] = [];
      const kinds: Record<string, [number, number]> = {};
      let H = 0;
      let T = 0;
      let W = 0;
      let E = 0;
      let A = 0;
      let X = 0;
      let P = 0;
      let PH = 0;
      for (const clip of clips) {
        const raw = decodeAudio(clip.audio, SR, { filter: cfg.filter });
        const sig = applyVariant(raw, cfg, SR);
        const r = practice(sig, referenceNotes(clip), cfg.detune ?? 0, clip.name);
        H += r.hits;
        T += r.total;
        W += r.wrong;
        E += r.early;
        A += r.appHits;
        X += r.precise;
        P += r.ph;
        PH += r.phHit;
        results.push({ name: clip.name, hits: r.hits, total: r.total, wrong: r.wrong, early: r.early, appHits: r.appHits, precise: r.precise, ph: r.ph, phHit: r.phHit, hitsArr: r.hitsArr });
        for (const [k, [h, n]] of Object.entries(r.phKind)) {
          kinds[k] ??= [0, 0];
          kinds[k][0] += h;
          kinds[k][1] += n;
        }
        rows.push(`  ${clip.name.padEnd(13)} trafione ${pct(r.hits / r.total)} (${r.hits}/${r.total}) przedwczesne ${r.early} błędne ${r.wrong} (${pct(r.wrong / r.total)})`);
        if (process.env.DIAG) rows.push('     ' + Object.entries(r.kinds).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
      }
      const byKind = Object.entries(kinds).map(([k, [h, n]]) => `${k} ${h}/${n}`).join(', ');
      const notes = checkGolden('practice', variant, results);
      console.log(
        `${variant}: trafione w czasie ${pct(H / T)} (w tym ±50 ms: ${pct(X / T)}), przedwczesne ${pct(E / T)} (aplikacja zaliczyłaby ${pct(A / T)}), ` +
          `błędne ${pct(W / T)}, zaliczone widma ${pct(PH / P)} (${PH}/${P}: ${byKind})\n${rows.join('\n')}\n  ${notes.join('\n  ')}`,
      );
    });
  }
});
