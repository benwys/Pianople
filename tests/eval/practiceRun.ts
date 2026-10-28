/// <reference types="node" />
import { PitchDetector } from '../../src/audio/PitchDetector';
import { ExerciseEngine } from '../../src/engine/ExerciseEngine';
import type { NoteEvent, Song } from '../../src/music/types';
import { detectorOptions, EVAL_SR as SR } from './harness';
import type { RefNote } from './maestro';

/**
 * Ćwiczenie „w tempie” na nagraniu: nuty z MIDI jako zapis ćwiczenia (1 ćwierćnuta = 1 s), nagranie przez detektor
 * z podpowiedzią z nut → silnik ćwiczeń. Używa go `practice.eval.ts` (złote liczby, zbiór testowy) i `ab.eval.ts`
 * (porównanie wersji na zbiorze walidacyjnym).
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
const PHANTOM_NAMES: Record<number, string> = { 12: 'oktawa', 7: 'kwinta', 1: 'półton', 5: 'inna', 0: 'powtórzenie' };
/** Najwyższy dźwięk, który detektor rozpoznaje — wyżej nuta-widmo nie sprawdza niczego. */
const TOP = new PitchDetector({ sampleRate: SR }).settings.maxMidi;

/**
 * `repeats` — dodatkowo niezagrane powtórzenia: co 7. nuta (inna niż widma) ma w zapisie drugie uderzenie tego samego
 * dźwięku 0,35–0,55 s później, którego w nagraniu nie ma (wybrzmiewanie nie może go zaliczyć).
 */
function withPhantoms(ref: RefNote[], repeats = false): { notes: RefNote[]; phantom: Map<number, number> } {
  const notes = ref.slice();
  const phantom = new Map<number, number>();
  if (repeats)
    ref.forEach((n, i) => {
      if (i % 7 !== 5) return;
      const start = n.start + 0.35 + ((i * 13) % 5) * 0.05;
      const busy = ref.some((m) => m.midi === n.midi && m !== n && Math.abs(m.start - start) < 0.6);
      if (busy || n.midi > TOP) return;
      phantom.set(notes.length, 0);
      notes.push({ ...n, start, end: start + Math.max(0.1, n.end - n.start) });
    });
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
export const TIMING = Number(process.env.TIMING ?? 50) / 1000;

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

export function practice(sig: Float32Array, real: RefNote[], detune = 0, name = '', opts: { repeats?: boolean } = {}) {
  const { notes: ref, phantom } = withPhantoms(real, opts.repeats);
  const shift = playerTiming(ref, TIMING, name);
  const song = songFrom(ref, shift);
  const engine = new ExerciseEngine(song, { hands: 'both', mode: 'tempo', tempo: 1, countIn: false });
  // startTime = 0 → czas nagrania (s) = takt (ćwierćnuty)
  engine.start(song.notes[0].start - 0.25);
  const det = new PitchDetector({ sampleRate: SR, a4: 440 * Math.pow(2, detune / 1200), debug: !!process.env.DIAG, ...detectorOptions() });
  const seen: { t: number; m: number[] }[] = [];
  const rej: { t: number; m: number; why: string }[] = [];
  const onsetsDbg: number[] = [];
  const ons: { t: number; m: number; at?: number; why?: string }[] = [];
  let wrong = 0;
  const kinds: Record<string, number> = {};
  for (let i = 0; i + 512 <= sig.length; i += 512) {
    const now = i / SR;
    det.setExpected(engine.expectedAt(now), engine.strikesAt(now));
    for (const f of det.process(sig.subarray(i, i + 512))) {
      if (f.detected) seen.push({ t: f.time, m: f.detected });
      if (f.onset !== undefined) onsetsDbg.push(f.onset);
      for (const r of f.rejected ?? []) rej.push({ t: f.time, m: r.midi, why: r.why });
      for (const e of f.events) if (e.type === 'on') ons.push({ t: e.time, m: e.midi, at: f.time, why: e.why });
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
      const etap = hit ? 'trafiona' : !inSpec ? 'brak w widmie' : !onAny ? 'w widmie, bez włączenia' : 'włączona, poza oknem/zużyta';
      add(`etap ${etap}`, hit);
      if (n.midi < 48) {
        add(`bas etap ${etap}`, hit);
        // co detektor widział zamiast niewidocznej nuty basu: interwał najsilniej reprezentowanego dźwięku w oknie
        if (!hit && !inSpec) {
          const iv = seen.filter((x) => x.t >= st && x.t <= st + 0.35).flatMap((x) => x.m.map((m) => m - n.midi)).filter((d) => Math.abs(d) <= 31 && d !== 0);
          const cnt: Record<number, number> = {};
          for (const d of iv) cnt[d] = (cnt[d] ?? 0) + 1;
          const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
          add(`bas brak, zamiast ${top ? (Number(top[0]) > 0 ? '+' : '') + top[0] : 'nic'}`, hit);
          const sel = rej.filter((x) => x.m === n.midi && x.t >= st && x.t <= st + 0.35 && x.why.startsWith('sel:')).map((x) => x.why);
          const selTop = sel.length ? Object.entries(sel.reduce((a: Record<string, number>, k) => ((a[k] = (a[k] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1])[0][0] : 'brak';
          add(`bas brak, ${selTop}`, hit);
          add(`bas brak ${n.midi < 36 ? '<C2' : 'C2-H2'}, ${selTop}`, hit);
        }
        if (!hit && inSpec && !onAny) {
          const w = rej.filter((x) => x.m === n.midi && x.t >= st && x.t <= st + 0.35).map((x) => x.why);
          const top = w.length ? Object.entries(w.reduce((a: Record<string, number>, k) => ((a[k] = (a[k] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1])[0][0] : 'brak zapisu';
          add(`bas powód ${top}`, hit);
        }
      }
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
      const err = errOf(n);
      if (err !== null && err < -EARLY && !phantom.has(n.id)) {
        const reg = n.midi < 36 ? '<C2' : n.midi < 48 ? 'C2-H2' : n.midi < 60 ? 'C3-H3' : '>=C4';
        const prevSame = real.filter((m) => m.midi === n.midi && m.start < ref[n.id].start - 0.05).map((m) => ref[n.id].start - m.start).sort((a, b) => a - b)[0];
        if (process.env.DIAG_EARLY && n.midi < 48) {
          const st = ref[n.id].start;
          const near = ons.filter((x) => x.m === n.midi && x.t > st - 0.8 && x.t < st + 0.5).map((x) => `on ${(x.t - st).toFixed(2)} (decyzja ${((x.at ?? 0) - st).toFixed(2)}, ${x.why})`);
          console.log(`WCZ ${name} midi ${n.midi} @${st.toFixed(2)} err ${err.toFixed(2)}: ${near.join('; ')}`);
        }
        add(`wcześnie ${reg} ${err < -0.25 ? '<-250' : err < -0.15 ? '-250..-150' : '-150..-100'} poprz.${prevSame === undefined ? 'brak' : prevSame < 0.5 ? '<0.5s' : prevSame < 1.5 ? '<1.5s' : 'dawno'}`, true);
      }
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
  // trafienia na czas według oktaw (C–H, numeracja naukowa: C4 = środkowe C)
  const byOctave: Record<string, [number, number]> = {};
  played.forEach((n, i) => {
    const k = `C${Math.floor(n.midi / 12) - 1}`;
    byOctave[k] ??= [0, 0];
    byOctave[k][1]++;
    if (onTime[i]) byOctave[k][0]++;
  });
  return { hits, total: played.length, early: appHits - hits, appHits, precise, wrong, kinds, ph, phHit, hitsArr, phKind, byOctave };
}

