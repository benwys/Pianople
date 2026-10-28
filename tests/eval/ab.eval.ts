/// <reference types="node" />
import { appendFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { PitchDetector } from '../../src/audio/PitchDetector';
import { codeVersion, detectorOptions, EVAL_SR as SR, reportHeader, requireData, TUNE } from './harness';
import { decodeAudio, evalClips, referenceNotes, scoreNotes, VAL_DIR } from './maestro';
import { practice } from './practiceRun';
import { applyVariant, VARIANTS } from './variants';

/**
 * Porównanie wersji detektora na zbiorze walidacyjnym MAESTRO (strojenie bez podglądania zbioru testowego).
 * Ćwiczenie w tempie z jitterem grającego, nutami-widmami i niezagranymi powtórzeniami w trzech warunkach oraz wolna
 * gra; wynik per fragment dopisywany do `AB_OUT` (JSON w liniach). Zwykle przez `scripts/eval/ab.sh` (równolegle
 * i z raportem `tests/eval/abReport.ts`).
 *
 *   AB_OUT=plik.jsonl  AB_LABEL=nazwa  AB_PART=practice:czyste | free:czyste (domyślnie wszystko po kolei)
 *
 * Miara zbiorcza J = trafienia na czas − zaliczone ponad 100 ms przed uderzeniem − błędy − zaliczone widma −
 * zaliczone niezagrane powtórzenia.
 */
export const AB_PRACTICE = ['czyste', 'szum SNR 20 dB', 'telefon+pogłos+szum 20 dB'];
export const AB_FREE = ['czyste', 'szum SNR 20 dB'];

const OUT = process.env.AB_OUT;
const LABEL = process.env.AB_LABEL ?? codeVersion();
const PART = process.env.AB_PART;

function signal(path: string, variant: string): Float32Array {
  const cfg = VARIANTS[variant];
  const raw = decodeAudio(path, SR, { filter: cfg.filter });
  return applyVariant(raw, cfg, SR);
}

function write(row: Record<string, unknown>): void {
  if (OUT) appendFileSync(OUT, JSON.stringify({ label: LABEL, tune: TUNE ?? null, ...row }) + '\n');
}

describe('A/B detektora na zbiorze walidacyjnym MAESTRO', () => {
  const clips = requireData('maestro', evalClips(VAL_DIR));
  console.log(`A/B „${LABEL}” — ${reportHeader()}, ${clips.length} fragmentów`);
  const parts = PART ? PART.split(',') : [...AB_PRACTICE.map((v) => `practice:${v}`), ...AB_FREE.map((v) => `free:${v}`)];
  for (const part of parts) {
    const [suite, variant] = part.split(':');
    it(part, () => {
      for (const clip of clips) {
        const sig = signal(clip.audio, variant);
        const ref = referenceNotes(clip);
        if (suite === 'practice') {
          const r = practice(sig, ref, VARIANTS[variant].detune ?? 0, clip.name, { repeats: true });
          const rep = r.phKind['powtórzenie'] ?? [0, 0];
          write({
            suite, variant, clip: clip.name, hits: r.hits, total: r.total, early: r.early, wrong: r.wrong,
            phHit: r.phHit - rep[0], ph: r.ph - rep[1], repHit: rep[0], rep: rep[1], hitsArr: r.hitsArr, byOctave: r.byOctave, phKind: r.phKind,
          });
        } else {
          const det = new PitchDetector({ sampleRate: SR, ...detectorOptions() });
          det.setFreePlay(true);
          const notes: { midi: number; start: number }[] = [];
          for (let i = 0; i + 512 <= sig.length; i += 512)
            for (const f of det.process(sig.subarray(i, i + 512))) for (const e of f.events) if (e.type === 'on') notes.push({ midi: e.midi, start: e.time });
          const s = scoreNotes(ref, notes, { duration: clip.duration });
          write({ suite, variant, clip: clip.name, tp: s.tp, ref: s.ref, est: s.est });
        }
      }
    });
  }
});
