/// <reference types="node" />
import { describe, it } from 'vitest';
import { PitchDetector } from '../../src/audio/PitchDetector';
import { ExerciseEngine } from '../../src/engine/ExerciseEngine';
import type { NoteEvent, Song } from '../../src/music/types';
import { checkGolden, detectorOptions, EVAL_SR as SR, reportHeader, requireData } from './harness';
import { decodeAudio, evalClips, pct, referenceNotes, type RefNote } from './maestro';
import type { ClipResult } from './stats';
import { addNoise, VARIANTS } from './variants';

/**
 * Ćwiczenie „w tempie” na prawdziwym fortepianie: nuty z MIDI jako zapis ćwiczenia (1 ćwierćnuta = 1 s),
 * nagranie przez detektor z podpowiedzią z nut → silnik ćwiczeń. Warianty nagrania symulują telefon, a odchyłki
 * grającego od nut — człowieka (TIMING). Wynik porównywany ze złotymi liczbami (tests/eval/harness.ts).
 *
 * Trafienie liczy się „w czasie”: zdarzenie najwyżej `EARLY` s przed prawdziwym uderzeniem (z nagrania). Silnik
 * zalicza nutę do 0,3 s przed czasem z nut, więc zdarzenie sprzed uderzenia — alikwot innego dźwięku albo
 * wybrzmiewanie poprzedniego uderzenia tej samej nuty — też by się zaliczyło; takie są osobno jako przedwczesne
 * (błąd detektora, którego aplikacja nie widzi).
 *
 *   TIMING=50 — odchyłki grającego od nut: σ w ms (domyślnie 50; 0 — gra idealnie z nutami)
 */

/** Nuty-widma: w zapisie, ale nie w nagraniu — co 7. nuta dostaje towarzysza (oktawa, kwinta, półton, losowa). */
export const PHANTOMS = [12, 7, 1, 5] as const;
const PHANTOM_NAMES: Record<number, string> = { 12: 'oktawa', 7: 'kwinta', 1: 'półton', 5: 'inna' };
/** Najwyższy dźwięk, który detektor rozpoznaje — wyżej nuta-widmo nie sprawdza niczego. */
const TOP = new PitchDetector({ sampleRate: SR }).settings.maxMidi;

function withPhantoms(ref: RefNote[]): { notes: RefNote[]; phantom: Map<number, number> } {
  const notes = ref.slice();
  const phantom = new Map<number, number>();
  ref.forEach((n, i) => {
    if (i % 7 !== 3) return;
    const kind = PHANTOMS[(i / 7) % PHANTOMS.length | 0];
    const midi = n.midi + (kind === 5 ? 3 + ((i * 7) % 5) : kind);
    const busy = ref.some((m) => m.midi === midi && m.start - 0.6 < n.start && m.end + 0.3 > n.start);
    if (busy || midi > TOP) return;
    phantom.set(notes.length, kind);
    notes.push({ ...n, midi });
  });
  return { notes, phantom };
}

/** Zdarzenie wcześniejsze niż tyle sekund przed uderzeniem to nie ten klawisz. */
const EARLY = 0.1;
const TIMING = Number(process.env.TIMING ?? 50) / 1000;

/**
 * Odchyłki grającego od nut (s, dodatnie — zagrał przed czasem z nut): proces AR(1) po kolejnych chwilach uderzeń
 * (człowiek przyspiesza i zwalnia płynnie), akord razem z rozrzutem kilku ms. Stałe ziarno z nazwy fragmentu.
 */
export function playerTiming(ref: RefNote[], sigma: number, name: string): number[] {
  const out = new Array<number>(ref.length).fill(0);
  if (!sigma) return out;
  let seed = 1;
  for (const ch of name) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const order = ref.map((_, i) => i).sort((a, b) => ref[a].start - ref[b].start);
  const rho = 0.7;
  let d = 0;
  let last = -Infinity;
  for (const i of order) {
    if (ref[i].start - last > 0.03) {
      d = rho * d + Math.sqrt(1 - rho * rho) * sigma * gauss();
      last = ref[i].start;
    }
    out[i] = d + 0.008 * gauss();
  }
  return out;
}

/** Zapis ćwiczenia z nut nagrania; `shift` — odchyłka grającego per nuta (nuta w zapisie o tyle później). */
function songFrom(ref: RefNote[], shift: number[]): Song {
  const notes: NoteEvent[] = ref.map((n, id) => ({
    id,
    midi: n.midi,
    start: n.start + shift[id],
    dur: Math.max(0.05, n.end - n.start),
    hand: n.midi >= 60 ? 'R' : 'L',
    voice: 0,
    spelling: { letter: 0, acc: 0, octave: 4 } as never,
  }));
  // silnik zakłada nuty w kolejności czasu — nuty-widma dopisane na końcu nie trafiałyby do podpowiedzi
  notes.sort((a, b) => a.start - b.start || a.midi - b.midi);
  const end = Math.max(...notes.map((n) => n.start + n.dur));
  return {
    id: 'eval', title: 'eval', composer: '', level: 5, category: 'klasyka', bpm: 60, timeSig: [4, 4], keySig: 0, keyName: 'C-dur',
    notes, totalBeats: end, barLength: 4, pickup: 0, pulse: 1, hands: ['R', 'L'], range: [21, 108],
    stats: { noteCount: notes.length, seconds: end, notesPerSecond: 0, maxChord: 0, blackKeys: 0, span: 0, complexity: 0 },
  };
}

/** Rodzaj błędnej nuty względem nut brzmiących (wg nagrania) w chwili jej wykrycia. */
function classify(ref: RefNote[], midi: number, t: number): string {
  const near = ref.filter((n) => n.start - 0.3 <= t && n.end + 0.1 >= t);
  const same = ref.filter((n) => n.midi === midi && Math.abs(n.start - t) < 0.4);
  if (same.length) return 'ten sam (czas)';
  if (near.some((n) => n.midi === midi)) return 'ponowne (trzymany)';
  const d = near.map((n) => midi - n.midi);
  if (d.some((x) => x === 12 || x === 24 || x === 19 || x === 28 || x === 31)) return 'alikwot';
  if (d.some((x) => x === -12 || x === -19 || x === -24)) return 'podharmoniczna';
  if (d.some((x) => Math.abs(x) <= 2)) return 'sąsiad';
  return 'inne';
}

export function practice(sig: Float32Array, real: RefNote[], detune = 0, name = '') {
  const { notes: ref, phantom } = withPhantoms(real);
  const shift = playerTiming(ref, TIMING, name);
  const song = songFrom(ref, shift);
  const engine = new ExerciseEngine(song, { hands: 'both', mode: 'tempo', tempo: 1, countIn: false });
  // startTime = 0 → czas nagrania (s) = takt (ćwierćnuty)
  engine.start(song.notes[0].start - 0.25);
  const det = new PitchDetector({ sampleRate: SR, a4: 440 * Math.pow(2, detune / 1200), debug: !!process.env.DIAG, ...detectorOptions() });
  const seen: { t: number; m: number[] }[] = [];
  const rej: { t: number; m: number; why: string }[] = [];
  const onsetsDbg: number[] = [];
  const ons: { t: number; m: number }[] = [];
  let wrong = 0;
  const kinds: Record<string, number> = {};
  for (let i = 0; i + 512 <= sig.length; i += 512) {
    const now = i / SR;
    det.setExpected(engine.expectedAt(now), engine.strikesAt(now));
    for (const f of det.process(sig.subarray(i, i + 512))) {
      if (f.detected) seen.push({ t: f.time, m: f.detected });
      if (f.onset !== undefined) onsetsDbg.push(f.onset);
      for (const r of f.rejected ?? []) rej.push({ t: f.time, m: r.midi, why: r.why });
      for (const e of f.events) if (e.type === 'on') ons.push({ t: e.time, m: e.midi });
      for (const e of f.events) {
        if (e.type !== 'on' || engine.noteOn(e.midi, e.time).kind !== 'wrong') continue;
        wrong++;
        const k = classify(ref, e.midi, e.time) + ':' + e.why;
        if (process.env.DIAG === '2' && k.startsWith('ten sam')) {
          const same = song.notes.filter((n) => n.midi === e.midi && Math.abs(n.start - e.time) < 0.6);
          console.log(`   ${e.midi}@${e.time.toFixed(2)} ${e.why}: ` + same.map((n) => `${n.start.toFixed(2)}[${engine.marks.get(n.id)!.state}${engine.marks.get(n.id)!.time !== undefined ? '@' + engine.marks.get(n.id)!.time!.toFixed(2) : ''}]`).join(' '));
        }
        kinds[k] = (kinds[k] ?? 0) + 1;
      }
    }
    engine.update(now);
  }
  engine.update(sig.length / SR + 3);
  let ph = 0;
  let phHit = 0;
  for (const [id] of phantom) {
    ph++;
    if (engine.marks.get(id)!.state === 'hit') phHit++;
  }
  // błąd czasu względem prawdziwego uderzenia: silnik mierzy od czasu z nut, a grający był o `shift` wcześniej
  const played = song.notes.filter((n) => !phantom.has(n.id));
  const errOf = (n: NoteEvent) => {
    const m = engine.marks.get(n.id)!;
    return m.state === 'hit' ? (m.error ?? 0) + shift[n.id] : null;
  };
  const onTime = played.map((n) => {
    const e = errOf(n);
    return e !== null && e >= -EARLY;
  });
  const appHits = played.filter((n) => errOf(n) !== null).length;
  const hits = onTime.filter(Boolean).length;
  const precise = played.filter((n) => Math.abs(errOf(n) ?? 1) <= 0.05).length;
  const hitsArr = onTime.map((h) => (h ? '1' : '0')).join('');
  const phKind: Record<string, [number, number]> = {};
  for (const [id, kind] of phantom) {
    const k = PHANTOM_NAMES[kind];
    phKind[k] ??= [0, 0];
    phKind[k][1]++;
    if (engine.marks.get(id)!.state === 'hit') phKind[k][0]++;
  }
  if (process.env.DIAG === '3') {
    const miss: Record<string, [number, number]> = {};
    const add = (k: string, hit: boolean) => {
      miss[k] ??= [0, 0];
      miss[k][1]++;
      if (!hit) miss[k][0]++;
    };
    for (const n of song.notes) {
      const hit = engine.marks.get(n.id)!.state === 'hit';
      const chord = song.notes.filter((m) => Math.abs(m.start - n.start) < 0.04).length;
      const prevSame = song.notes.some((m) => m.midi === n.midi && m.start < n.start - 0.01 && n.start - m.start < 0.5);
      const vel = ref[n.id].velocity;
      add(`rej ${n.midi < 48 ? '<C3' : n.midi < 60 ? 'C3-H3' : n.midi < 72 ? 'C4-H4' : n.midi < 84 ? 'C5-H5' : '>=C6'}`, hit);
      add(`akord ${Math.min(chord, 5)}`, hit);
      add(`powt<0.5s ${prevSame}`, hit);
      const st = n.start;
      const inSpec = seen.some((x) => x.t >= st && x.t <= st + 0.35 && x.m.includes(n.midi));
      const onAny = ons.some((x) => x.m === n.midi && Math.abs(x.t - st) < 0.6);
      add(`etap ${hit ? 'trafiona' : !inSpec ? 'brak w widmie' : !onAny ? 'w widmie, bez włączenia' : 'włączona, poza oknem/zużyta'}`, hit);
      if (!hit && inSpec && !onAny) {
        const w = rej.filter((x) => x.m === n.midi && x.t >= st && x.t <= st + 0.35).map((x) => x.why);
        const top = w.length ? Object.entries(w.reduce((a: Record<string, number>, k) => ((a[k] = (a[k] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1])[0][0] : 'brak zapisu';
        add(`powód ${top}`, hit);
      }
      if (!hit && onAny) {
        const dt = ons.filter((x) => x.m === n.midi).map((x) => x.t - st).reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a), 9);
        const b = Math.round(dt * 10) / 10;
        add(`dt ${b >= 0 ? '+' : ''}${b.toFixed(1)}`, hit);
      }
      add(`vel ${vel < 40 ? '<40' : vel < 60 ? '40-59' : vel < 80 ? '60-79' : '80+'}`, hit);
    }
    // transjenty: skupiska początków nut (±30 ms) trafione przez wykryty transjent w ±60 ms
    const clusters: number[] = [];
    for (const n of song.notes) if (!clusters.length || n.start - clusters[clusters.length - 1] > 0.03) clusters.push(n.start);
    const found = clusters.filter((c) => onsetsDbg.some((o) => Math.abs(o - c) < 0.06)).length;
    const spurious = onsetsDbg.filter((o) => !clusters.some((c) => Math.abs(o - c) < 0.06)).length;
    add(`transjenty wykryte`, true);
    miss['transjenty wykryte'] = [clusters.length - found, clusters.length];
    miss['transjenty fałszywe'] = [spurious, onsetsDbg.length];
    console.log(Object.entries(miss).sort().map(([k, [m, t]]) => `${k}: ${m}/${t} (${Math.round((m / t) * 100)}%)`).join('\n'));
  }
  return { hits, total: played.length, early: appHits - hits, appHits, precise, wrong, kinds, ph, phHit, hitsArr, phKind };
}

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
        const sig = cfg.snr !== undefined ? addNoise(raw, cfg.snr) : raw;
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
