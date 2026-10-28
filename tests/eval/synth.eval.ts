/// <reference types="node" />
import { describe, it } from 'vitest';
import { posteriorToNotes } from '../../src/audio/transcribe/notes';
import { TUNED_NOTE_PARAMS } from '../../src/audio/transcribe/params';
import { notesToParsedMidi } from '../../src/audio/transcribe/rhythm';
import { midiToSongDef } from '../../src/music/midiToSong';
import { parseSong } from '../../src/music/song';
import { loadPost } from './cache';
import { requireData } from './harness';
import { evalClips, pct, referenceNotes, scoreNotes, SYNTH_DIR } from './maestro';

/**
 * Warunki „jak aranżacje z sieci”: te same utwory co w teście MAESTRO i trzy testy w stylu Rush E
 * (160–200 BPM, biegniki, repetycje, klastry) wyrenderowane próbkami fortepianu (Salamander Grand,
 * Upright KW) i zakodowane do MP3 128 kb/s.
 */
describe('nagrania renderowane próbkami fortepianu (MP3)', () => {
  it('transkrypcja', () => {
    const groups: Record<string, { tp: number; ref: number; est: number; tpBP: number; estBP: number }> = {};
    const rows: string[] = [];
    for (const clip of requireData('synth', evalClips(SYNTH_DIR))) {
      const post = loadPost(clip);
      if (!post) continue;
      const ref = referenceNotes(clip);
      const ours = posteriorToNotes(post, TUNED_NOTE_PARAMS);
      const bp = posteriorToNotes(post, { onset: 0.5, frame: 0.3, gap: 11, minFrames: 5 });
      const s = scoreNotes(ref, ours, { duration: clip.duration });
      const b = scoreNotes(ref, bp, { duration: clip.duration });
      const [piece, inst] = clip.name.split('.');
      const kind = piece.startsWith('rushlike') ? 'Rush-E-podobne' : 'MAESTRO-MIDI';
      for (const key of [`${kind} ${inst}`, `${kind}`, 'razem']) {
        const g = (groups[key] ??= { tp: 0, ref: 0, est: 0, tpBP: 0, estBP: 0 });
        g.tp += s.tp;
        g.ref += s.ref;
        g.est += s.est;
        g.tpBP += b.tp;
        g.estBP += b.est;
      }
      let tempo = '';
      if (kind === 'Rush-E-podobne') {
        const { midi } = notesToParsedMidi(ours);
        const { def } = midiToSongDef(midi, { grid: 'auto' });
        const song = parseSong(def).song;
        // zgodność zapisu: wysokość i miejsce w takcie (w ćwierćnutach), z dopuszczalnym przesunięciem o takty
        const truthBpm = 140 + 20 * Number(piece.slice(-1));
        const truth = ref.map((r) => ({ midi: r.midi, beat: Math.round((r.start * truthBpm) / 60 * 4) / 4 }));
        const scale = def.bpm / truthBpm > 1.5 ? 2 : def.bpm / truthBpm < 0.7 ? 0.5 : 1;
        let agree = 0;
        for (let shift = -8; shift <= 8; shift += 0.25) {
          const have = new Set(song.notes.map((n) => `${n.midi}@${Math.round((n.start / scale + shift) * 4)}`));
          agree = Math.max(agree, truth.filter((t) => have.has(`${t.midi}@${Math.round(t.beat * 4)}`)).length / truth.length);
        }
        tempo = ` tempo ${midi.bpm} BPM, metrum ${midi.timeSig.join('/')}, nuty w zapisie na swoim miejscu ${pct(agree)}`;
      }
      rows.push(`  ${clip.name.padEnd(22)} P ${pct(s.precision)} R ${pct(s.recall)} F1 ${pct(s.f1)} (Basic Pitch F1 ${pct(b.f1)}) Δt ${s.meanOnsetErrMs.toFixed(0)} ms${tempo}`);
    }
    const f1 = (tp: number, ref: number, est: number) => (2 * tp) / (ref + est);
    console.log(rows.join('\n'));
    for (const [k, g] of Object.entries(groups).sort()) console.log(`${k.padEnd(26)} F1 ${pct(f1(g.tp, g.ref, g.est))} (P ${pct(g.tp / g.est)} R ${pct(g.tp / g.ref)}) | Basic Pitch F1 ${pct(f1(g.tpBP, g.ref, g.estBP))}`);
  });
});
