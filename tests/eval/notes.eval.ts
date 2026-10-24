/// <reference types="node" />
import { describe, it } from 'vitest';
import { candidates, FEATURES, keepProbability, posteriorToNotes, type NoteParams, type Posteriorgram } from '../../src/audio/transcribe/notes';
import { TUNED_NOTE_PARAMS } from '../../src/audio/transcribe/params';
import { loadPost } from './cache';
import { requireData } from './harness';
import { evalClips, pct, referenceNotes, scoreNotes, VAL_DIR, type EvalClip } from './maestro';

/**
 * Strojenie zamiany posteriorgramu na nuty: parametry dobierane na nagraniach walidacyjnych (VAL_DIR),
 * wynik raportowany na osobnym zbiorze testowym (EVAL_DIR). Posteriorgramy z tests/eval/cache.eval.ts.
 */
function evaluate(clips: { clip: EvalClip; post: Posteriorgram }[], params: Partial<NoteParams>) {
  let tp = 0;
  let ref = 0;
  let est = 0;
  const per = clips.map(({ clip, post }) => {
    const s = scoreNotes(referenceNotes(clip), posteriorToNotes(post, params), { duration: clip.duration });
    tp += s.tp;
    ref += s.ref;
    est += s.est;
    return { name: clip.name, s };
  });
  const P = tp / est;
  const R = tp / ref;
  return { P, R, F: (2 * P * R) / (P + R), per };
}

type Loaded = { clip: EvalClip; post: Posteriorgram };
const loaded = (clips: EvalClip[]) => clips.map((clip) => ({ clip, post: loadPost(clip) })).filter((x): x is Loaded => !!x.post);

describe('posteriorgram → nuty (Basic Pitch + reguły fortepianowe)', () => {
  const val = loaded(evalClips(VAL_DIR));
  // posteriorgramy liczy tests/eval/cache.eval.ts — bez nich nie ma czego oceniać
  const test = requireData('maestro', loaded(evalClips()));
  const show = (label: string, params: Partial<NoteParams>) => {
    const a = evaluate(val, params);
    const b = evaluate(test, params);
    console.log(`${label.padEnd(50)} walidacja F1 ${pct(a.F)} (P ${pct(a.P)} R ${pct(a.R)}) | test F1 ${pct(b.F)} (P ${pct(b.P)} R ${pct(b.R)})`);
  };

  it.skipIf(!val.length || !process.env.TUNE_NOTES)('trening klasyfikatora i progów na walidacji', () => {
    show('domyślne Basic Pitch', { onset: 0.5, frame: 0.3, gap: 11, minFrames: 5 });
    // 1. kandydaci z etykietami (prawdziwa nuta: ta sama wysokość, |Δt| ≤ 50 ms)
    const X: number[][] = [];
    const y: number[] = [];
    for (const { clip, post } of val) {
      const ref = referenceNotes(clip);
      const used = new Set<number>();
      for (const c of candidates(post, 0.2)) {
        const t = post.times[c.t];
        if (t < 0.3 || t > clip.duration - 0.3) continue;
        let hit = -1;
        let bd = 0.05;
        ref.forEach((r, i) => {
          if (r.midi !== c.k + 21 || used.has(i)) return;
          const d = Math.abs(r.start - t);
          if (d <= bd) {
            bd = d;
            hit = i;
          }
        });
        if (hit >= 0) used.add(hit);
        X.push(c.x);
        y.push(hit >= 0 ? 1 : 0);
      }
    }
    const nF = X[0].length;
    const H = Number(process.env.HIDDEN ?? 0);
    // 2. regresja logistyczna albo mała sieć (Adam, pełny batch, L2)
    const size = H ? H * nF + H + H + 1 : nF + 1;
    let seed = 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.4;
    const w = Array.from({ length: size }, () => (H ? rnd() : 0));
    const m = new Array(size).fill(0);
    const v = new Array(size).fill(0);
    const iters = H ? 1500 : 3000;
    for (let it = 1; it <= iters; it++) {
      const g = new Array(size).fill(0);
      for (let i = 0; i < X.length; i++) {
        const x = X[i];
        if (!H) {
          const e = keepProbability(x, w) - y[i];
          for (let j = 0; j < nF; j++) g[j] += e * x[j];
          g[nF] += e;
          continue;
        }
        const a = new Array(H);
        let z = w[size - 1];
        for (let j = 0; j < H; j++) {
          let s = w[H * nF + j];
          for (let k = 0; k < nF; k++) s += w[j * nF + k] * x[k];
          a[j] = Math.tanh(s);
          z += w[H * nF + H + j] * a[j];
        }
        const e = 1 / (1 + Math.exp(-z)) - y[i];
        g[size - 1] += e;
        for (let j = 0; j < H; j++) {
          g[H * nF + H + j] += e * a[j];
          const d = e * w[H * nF + H + j] * (1 - a[j] * a[j]);
          g[H * nF + j] += d;
          for (let k = 0; k < nF; k++) g[j * nF + k] += d * x[k];
        }
      }
      const lr = H ? 0.02 : 0.05;
      for (let j = 0; j < size; j++) {
        const gj = g[j] / X.length + 1e-4 * w[j];
        m[j] = 0.9 * m[j] + 0.1 * gj;
        v[j] = 0.999 * v[j] + 0.001 * gj * gj;
        w[j] -= (lr * (m[j] / (1 - 0.9 ** it))) / (Math.sqrt(v[j] / (1 - 0.999 ** it)) + 1e-8);
      }
    }
    const pos = y.filter((t) => t).length;
    console.log(`kandydaci ${X.length} (prawdziwe ${pos})`);
    if (!H) console.log(FEATURES.map((f, j) => `${f} ${w[j].toFixed(2)}`).join(', ') + `, wyraz wolny ${w[nF].toFixed(2)}`);
    // 3. progi na walidacji
    let best: Partial<NoteParams> = { ...TUNED_NOTE_PARAMS, weights: w };
    let bestF = 0;
    for (const onset of [0.2, 0.25, 0.3, 0.35, 0.4]) {
      for (const keep of [0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6]) {
        const cand = { ...best, onset, keep, weights: w };
        const F = evaluate(val, cand).F;
        if (F > bestF) {
          bestF = F;
          best = cand;
        }
      }
    }
    for (const key of ['frame', 'gap', 'minFrames', 'shift'] as const) {
      for (const val2 of { frame: [0.2, 0.25, 0.3, 0.35], gap: [4, 6, 11], minFrames: [2, 3, 5], shift: [-0.01, 0, 0.01] }[key]) {
        const cand = { ...best, [key]: val2 };
        const F = evaluate(val, cand).F;
        if (F > bestF) {
          bestF = F;
          best = cand;
        }
      }
    }
    show('klasyfikator', best);
    console.log(`export const TUNED_NOTE_PARAMS = ${JSON.stringify({ ...best, weights: w.map((x) => Math.round(x * 1000) / 1000) })};`);
  });

  it.skipIf(!test.length)('wynik na zbiorze testowym (parametry z params.ts)', () => {
    show('domyślne Basic Pitch', { onset: 0.5, frame: 0.3, gap: 11, minFrames: 5 });
    show('Pianople', TUNED_NOTE_PARAMS);
    for (const { name, s } of evaluate(test, TUNED_NOTE_PARAMS).per) {
      console.log(`  ${name.padEnd(13)} P ${pct(s.precision)} R ${pct(s.recall)} F1 ${pct(s.f1)} okt ${s.octaveErrors}`);
    }
  });
});
