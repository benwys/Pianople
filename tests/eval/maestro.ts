/// <reference types="node" />
/**
 * Ewaluacja transkrypcji na prawdziwych nagraniach fortepianu (MAESTRO v3, CC BY-NC-SA 4.0 — pliki nie są
 * w repozytorium; `scripts/eval/fetch-maestro.sh` pobiera fragmenty do katalogu z PIANOPLE_EVAL_DIR).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { PedalMark } from '../../src/music/marks';
import { parseMidi, type ParsedMidi } from '../../src/music/midifile';

export interface RefNote {
  midi: number;
  start: number;
  end: number;
  velocity: number;
}

export interface EvalClip {
  name: string;
  audio: string;
  midi: string;
  /** Początek fragmentu w pliku MIDI (s) i długość. */
  offset: number;
  duration: number;
}

export const EVAL_DIR = process.env.PIANOPLE_EVAL_DIR ?? join(homedir(), 'data', 'maestro');

/** Zbiór testowy (EVAL_DIR) i walidacyjny do strojenia (VAL_DIR). picks.tsv: nazwa, audio, midi[, początek fragmentu]. */
export const VAL_DIR = process.env.PIANOPLE_VAL_DIR ?? join(homedir(), 'data', 'maestro-val');
/** Te same utwory i „testy w stylu Rush E” wyrenderowane próbkami fortepianu (jak aranżacje z sieci), MP3 128 kb/s. */
export const SYNTH_DIR = process.env.PIANOPLE_SYNTH_DIR ?? join(homedir(), 'data', 'synthset');

export function evalClips(dir = EVAL_DIR): EvalClip[] {
  const list = join(dir, 'picks.tsv');
  if (!existsSync(list)) return [];
  const only = process.env.CLIPS?.split(',');
  return readFileSync(list, 'utf8')
    .trim()
    .split('\n')
    .map((l) => l.split('\t'))
    .map(([name, a, m, off]) => ({
      name,
      // kolumny 2–3: pliki w katalogu zbioru albo (MAESTRO) ścieżki w archiwum — wtedy <nazwa>.mp3/.midi
      audio: a && existsSync(join(dir, a)) ? join(dir, a) : join(dir, `${name}.mp3`),
      midi: m && existsSync(join(dir, m)) ? join(dir, m) : join(dir, `${name}.midi`),
      offset: off ? Number(off) : 15,
      duration: 40,
    }))
    .filter((c) => existsSync(c.audio) && (!only || only.includes(c.name)));
}

/** Dekoduje dowolny plik audio do mono float32 przez ffmpeg. */
export function decodeAudio(path: string, sampleRate: number, opts: { filter?: string } = {}): Float32Array {
  const args = ['-loglevel', 'error', '-i', path, '-ac', '1', '-ar', String(sampleRate)];
  if (opts.filter) args.push('-af', opts.filter);
  args.push('-f', 'f32le', '-');
  const buf = execFileSync('ffmpeg', args, { maxBuffer: 1 << 30 });
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength >> 2).slice();
}

/** Tick pliku MIDI → sekundy (mapa tempa). */
function seconds(parsed: ParsedMidi): (tick: number) => number {
  const tempos = parsed.tempos;
  return (tick) => {
    let sec = 0;
    for (let i = 0; i < tempos.length; i++) {
      const t0 = tempos[i].tick;
      const t1 = i + 1 < tempos.length ? tempos[i + 1].tick : Infinity;
      if (tick <= t0) break;
      sec += ((Math.min(tick, t1) - t0) / parsed.ppq) * (tempos[i].usPerQuarter / 1e6);
    }
    return sec;
  };
}

/** Nuty z pliku MIDI w sekundach (mapa tempa), przycięte do fragmentu [offset, offset+duration). */
export function referenceNotes(clip: EvalClip): RefNote[] {
  const parsed = parseMidi(new Uint8Array(readFileSync(clip.midi)));
  const toSec = seconds(parsed);
  const out: RefNote[] = [];
  for (const tr of parsed.tracks) {
    for (const n of tr.notes) {
      const s = toSec(n.start) - clip.offset;
      if (s < 0 || s >= clip.duration) continue;
      out.push({ midi: n.midi, start: s, end: Math.min(clip.duration, toSec(n.end) - clip.offset), velocity: n.velocity });
    }
  }
  return out.sort((a, b) => a.start - b.start || a.midi - b.midi);
}

/**
 * Pedał prawy z pliku MIDI jako znaczniki `Song.pedal` w sekundach fragmentu (utwór ewaluacji ma 60 BPM: ćwierćnuta =
 * sekunda). Pedał wciśnięty przed początkiem fragmentu — znacznik w chwili 0.
 */
export function referencePedal(clip: EvalClip): PedalMark[] {
  const parsed = parseMidi(new Uint8Array(readFileSync(clip.midi)));
  const toSec = seconds(parsed);
  const changes = parsed.tracks.flatMap((t) => t.pedal ?? []).sort((a, b) => a.tick - b.tick);
  // zmiany w tej samej chwili fragmentu (wszystkie sprzed jego początku to chwila 0) — liczy się ostatnia
  const states: { at: number; down: boolean }[] = [];
  for (const c of changes) {
    const at = Math.max(0, toSec(c.tick) - clip.offset);
    if (at >= clip.duration) break;
    const last = states[states.length - 1];
    if (last && last.at === at) last.down = c.down;
    else states.push({ at, down: c.down });
  }
  const out: PedalMark[] = [];
  let down = false;
  for (const st of states) {
    if (st.down === down) continue;
    down = st.down;
    out.push({ beat: st.at, kind: down ? 'down' : 'up' });
  }
  return out;
}

export interface Score {
  ref: number;
  est: number;
  tp: number;
  precision: number;
  recall: number;
  f1: number;
  /** Fałszywe trafienia o oktawę / kwintę od nuty wzorcowej brzmiącej w tym czasie. */
  octaveErrors: number;
  /** Średni błąd czasu trafionych początków (ms). */
  meanOnsetErrMs: number;
}

/**
 * Dopasowanie nut po początkach jak w mir_eval.transcription (bez końców): ta sama wysokość,
 * |Δt| ≤ tol, dopasowanie zachłanne po najmniejszym błędzie (dla nut fortepianu wystarcza).
 * Nuty w pierwszych/ostatnich `edge` s fragmentu są pomijane po obu stronach (ucięte uderzenia).
 */
export function scoreNotes(ref: RefNote[], est: { midi: number; start: number }[], opts: { tol?: number; edge?: number; duration?: number } = {}): Score {
  const tol = opts.tol ?? 0.05;
  const edge = opts.edge ?? 0.3;
  const dur = opts.duration ?? Infinity;
  const inside = (t: number) => t >= edge && t <= dur - edge;
  const R = ref.filter((n) => inside(n.start));
  const E = est.filter((n) => inside(n.start));
  const pairs: { i: number; j: number; d: number }[] = [];
  for (let i = 0; i < R.length; i++) {
    for (let j = 0; j < E.length; j++) {
      if (E[j].midi !== R[i].midi) continue;
      const d = Math.abs(E[j].start - R[i].start);
      if (d <= tol) pairs.push({ i, j, d });
    }
  }
  pairs.sort((a, b) => a.d - b.d);
  const usedR = new Set<number>();
  const usedE = new Set<number>();
  let errSum = 0;
  for (const p of pairs) {
    if (usedR.has(p.i) || usedE.has(p.j)) continue;
    usedR.add(p.i);
    usedE.add(p.j);
    errSum += p.d;
  }
  const tp = usedR.size;
  let octaveErrors = 0;
  for (let j = 0; j < E.length; j++) {
    if (usedE.has(j)) continue;
    const e = E[j];
    const sounding = R.filter((r) => r.start - 0.05 <= e.start && r.end + 0.05 >= e.start);
    if (sounding.some((r) => [12, -12, 19, 24].includes(e.midi - r.midi))) octaveErrors++;
  }
  const precision = E.length ? tp / E.length : 0;
  const recall = R.length ? tp / R.length : 0;
  return {
    ref: R.length,
    est: E.length,
    tp,
    precision,
    recall,
    f1: precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0,
    octaveErrors,
    meanOnsetErrMs: tp ? (errSum / tp) * 1000 : 0,
  };
}

export const pct = (x: number) => `${(x * 100).toFixed(1)}%`.padStart(6);
