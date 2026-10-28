/// <reference types="node" />
import { describe, it } from 'vitest';
import { PitchDetector } from '../../src/audio/PitchDetector';
import { checkGolden, detectorOptions, EVAL_SR as SR, reportHeader, requireData } from './harness';
import { decodeAudio, evalClips, pct, referenceNotes, scoreNotes } from './maestro';
import type { ClipResult } from './stats';
import { addNoise, VARIANTS } from './variants';

/**
 * Wolna gra (bez nut): detektor na żywo na nagraniach MAESTRO — precyzja i czułość początków nut. Ta sama polifonia
 * co w aplikacji (`POLY` zmienia). Warianty: VARIANT=nazwa albo domyślnie czyste, szum 20 dB i telefon.
 */
const NAMES = process.env.VARIANT ? [process.env.VARIANT] : ['czyste', 'szum SNR 20 dB', 'telefon'];

describe('wolna gra na nagraniach MAESTRO', () => {
  const clips = requireData('maestro', evalClips());
  console.log(`wolna gra — ${reportHeader()}`);
  for (const name of NAMES) it(name, () => freePlay(name, clips));
});

function freePlay(name: string, clips: ReturnType<typeof evalClips>): void {
  const variant = VARIANTS[name];
  let tp = 0;
  let ref = 0;
  let est = 0;
  const rows: string[] = [];
  const results: ClipResult[] = [];
  for (const clip of clips) {
    const raw = decodeAudio(clip.audio, SR, { filter: variant.filter });
    const sig = variant.snr !== undefined ? addNoise(raw, variant.snr) : raw;
    const det = new PitchDetector({ sampleRate: SR, a4: 440 * Math.pow(2, (variant.detune ?? 0) / 1200), ...detectorOptions() });
    det.setFreePlay(true);
    const notes: { midi: number; start: number }[] = [];
    for (let i = 0; i + 512 <= sig.length; i += 512) {
      for (const f of det.process(sig.subarray(i, i + 512))) for (const e of f.events) if (e.type === 'on') notes.push({ midi: e.midi, start: e.time });
    }
    const s = scoreNotes(referenceNotes(clip), notes, { duration: clip.duration });
    tp += s.tp;
    ref += s.ref;
    est += s.est;
    results.push({ name: clip.name, tp: s.tp, ref: s.ref, est: s.est, fp: s.est - s.tp });
    rows.push(`  ${clip.name.padEnd(13)} P ${pct(s.precision)} R ${pct(s.recall)} F1 ${pct(s.f1)} okt ${s.octaveErrors}`);
  }
  const notes = checkGolden('free', name, results);
  console.log(`wolna gra, ${name}: P ${pct(tp / est)} R ${pct(tp / ref)} F1 ${pct((2 * tp) / (ref + est))}\n${rows.join('\n')}\n  ${notes.join('\n  ')}`);
}
