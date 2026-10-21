/// <reference types="node" />
import { it } from 'vitest';
import { PitchDetector } from '../../src/audio/PitchDetector';
import { decodeAudio, evalClips, pct, referenceNotes, scoreNotes } from './maestro';
import { addNoise, VARIANTS } from './variants';

/** Wolna gra (bez nut): detektor na żywo na nagraniach MAESTRO — precyzja i czułość początków nut. */
const SR = 44100;
const name = process.env.VARIANT ?? 'czyste';
const variant = VARIANTS[name];

it(`wolna gra — ${name}`, () => {
  let tp = 0;
  let ref = 0;
  let est = 0;
  const rows: string[] = [];
  for (const clip of evalClips()) {
    const raw = decodeAudio(clip.audio, SR, { filter: variant.filter });
    const sig = variant.snr !== undefined ? addNoise(raw, variant.snr) : raw;
    const det = new PitchDetector({
      sampleRate: SR,
      maxPolyphony: 10,
      a4: 440 * Math.pow(2, (variant.detune ?? 0) / 1200),
      tuning: process.env.TUNE ? JSON.parse(process.env.TUNE) : undefined,
    });
    const notes: { midi: number; start: number }[] = [];
    for (let i = 0; i + 512 <= sig.length; i += 512) {
      for (const f of det.process(sig.subarray(i, i + 512))) for (const e of f.events) if (e.type === 'on') notes.push({ midi: e.midi, start: e.time });
    }
    const s = scoreNotes(referenceNotes(clip), notes, { duration: clip.duration });
    tp += s.tp;
    ref += s.ref;
    est += s.est;
    rows.push(`  ${clip.name.padEnd(13)} P ${pct(s.precision)} R ${pct(s.recall)} F1 ${pct(s.f1)} okt ${s.octaveErrors}`);
  }
  console.log(`wolna gra, ${name}: P ${pct(tp / est)} R ${pct(tp / ref)} F1 ${pct((2 * tp) / (ref + est))}\n${rows.join('\n')}`);
});
