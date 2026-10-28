import type { ExerciseEngine, Grade } from './ExerciseEngine';
import { barOfBeat } from '../music/bars';
import { noteName, type NamingSystem, type Spelling } from '../music/theory';

export interface BarAnalysis {
  bar: number;
  /** Wszystkie oceniane nuty w takcie (po filtrze rąk). */
  notes: number;
  hits: number;
  missed: number;
  /** Błędne uderzenia przypisane do taktu (na podstawie `wrongLog`). */
  wrong: number;
  /** Skuteczność 0–1; w tempie ważona ocenami, jak w `ExerciseEngine.result()`. */
  accuracy: number;
  /** Średni błąd czasu trafionych nut (ms, + = za późno); tylko tryb „w tempie”. */
  meanErrorMs?: number;
  /** Łączny czas oczekiwania na dźwięki w takcie (s); tylko tryb „czekaj na mnie”. */
  hesitationS?: number;
}

export interface TimingAnalysis {
  meanMs: number;
  /** Odchylenie standardowe (populacyjne) błędów w ms. */
  sdMs: number;
  /** Udział trafień zagranych przed czasem (błąd < 0). */
  earlyShare: number;
  /** Udział trafień zagranych po czasie (błąd > 0). */
  lateShare: number;
  n: number;
}

export interface TroubleNote {
  midi: number;
  /** Pisownia z nuty, jeśli dźwięk występuje w utworze (dla `noteName`). */
  spelling?: Spelling;
  misses: number;
  wrong: number;
  /** `misses + wrong` — miara, po której sortujemy. */
  score: number;
}

export interface BarRange {
  fromBar: number;
  toBar: number;
}

export interface RunAnalysis {
  /** Tylko takty zawierające oceniane nuty, rosnąco. */
  bars: BarAnalysis[];
  /** `null` w trybie „czekaj na mnie” oraz gdy nie ma ani jednego trafienia z błędem. */
  timing: TimingAnalysis | null;
  troubleNotes: TroubleNote[];
  /** Najsłabszy takt lub para sąsiednich taktów; `null`, gdy wszystko na 100 %. */
  worstRange: BarRange | null;
  /** Maks. 3 konkretne wskazówki po polsku. */
  tips: string[];
}

export interface AnalyzeOptions {
  /** System nazw dźwięków w wskazówkach (domyślnie polski). */
  naming?: NamingSystem;
}

/** Spójne z `ExerciseEngine.result()` — pasek taktów ma pokazywać tę samą jakość, co wynik. */
const GRADE_POINTS: Record<Grade, number> = { perfect: 1, good: 0.8, ok: 0.5 };
const WRONG_WEIGHT = { tempo: 0.5, wait: 1 };
/** Poniżej 35 ms średnia różnica jest zbyt mała, żeby mówić o tendencji. */
const TIMING_BIAS_MS = 35;
/** Statystyka tempa ma sens dopiero przy kilku uderzeniach. */
const TIMING_MIN_HITS = 8;
/** Duży rozrzut przy braku wyraźnego przesunięcia oznacza nierówne granie. */
const TIMING_SPREAD_MS = 90;
/** Poniżej 1,2 s szukanie dźwięku uznajemy za normalne. */
const HESITATION_S = 1.2;
const EPS = 1e-9;

interface RangeCandidate extends BarRange {
  accuracy: number;
  notes: number;
  bonus: number;
}

interface SlowestNote {
  midi: number;
  avg: number;
  steps: number;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const pct = (v: number) => `${Math.round(v * 100)}%`;

/** „takt 5” / „takty 5–6”. */
function rangeLabel(r: BarRange): string {
  return r.fromBar === r.toBar ? `takt ${r.fromBar}` : `takty ${r.fromBar}–${r.toBar}`;
}

/** „w takcie 5” / „w taktach 5–6”. */
function rangeIn(r: BarRange): string {
  return r.fromBar === r.toBar ? `w takcie ${r.fromBar}` : `w taktach ${r.fromBar}–${r.toBar}`;
}

function noteLabel(midi: number, spelling: Spelling | undefined, naming: NamingSystem): string {
  return noteName(midi, { system: naming, octave: true, spelling });
}

/**
 * Największy średni czas oczekiwania na pojedynczy dźwięk. Liczymy per nuta (nie cały akord), z zapisanego przy
 * trafieniu/pominięciu czasu oczekiwania — przeżywa pauzę i działa też dla nieukończonego kroku.
 */
function slowestNote(engine: ExerciseEngine): SlowestNote | null {
  const acc = new Map<number, { total: number; steps: number }>();
  const add = (midi: number, duration: number) => {
    const a = acc.get(midi) ?? { total: 0, steps: 0 };
    a.total += duration;
    a.steps++;
    acc.set(midi, a);
  };
  // zapas dla przebiegów bez `wait` (starsze dane): koniec kroku albo ostatnie znane zdarzenie
  let latest = 0;
  for (const m of engine.marks.values()) if (m.time !== undefined && Number.isFinite(m.time)) latest = Math.max(latest, m.time);
  for (const done of engine.stepDoneAt) if (Number.isFinite(done)) latest = Math.max(latest, done);
  for (const step of engine.steps) {
    const started = engine.stepStartedAt[step.index];
    if (!Number.isFinite(started)) continue;
    const done = engine.stepDoneAt[step.index];
    const fallback = Math.max(0, (Number.isFinite(done) ? done : latest) - started);
    const seen = new Set<number>();
    for (const n of step.notes) {
      if (seen.has(n.midi)) continue;
      seen.add(n.midi);
      const mark = engine.marks.get(n.id);
      add(n.midi, mark?.wait !== undefined && Number.isFinite(mark.wait) ? mark.wait : fallback);
    }
  }
  let best: SlowestNote | null = null;
  for (const [midi, a] of acc) {
    const average = a.total / a.steps;
    if (!best || average > best.avg || (average === best.avg && midi < best.midi)) best = { midi, avg: average, steps: a.steps };
  }
  return best;
}

function buildTips(
  engine: ExerciseEngine,
  rows: BarAnalysis[],
  timing: TimingAnalysis | null,
  troubleNotes: TroubleNote[],
  worstRange: BarRange | null,
  worstAccuracy: number,
  naming: NamingSystem,
): string[] {
  const tips: string[] = [];
  const push = (tip: string) => {
    if (!tips.includes(tip)) tips.push(tip);
  };

  if (timing && timing.n >= TIMING_MIN_HITS) {
    if (Math.abs(timing.meanMs) >= TIMING_BIAS_MS) {
      const ms = Math.round(Math.abs(timing.meanMs));
      push(
        timing.meanMs > 0
          ? `Średnio grasz ${ms} ms za późno — nie czekaj na dźwięk, graj równo z metronomem.`
          : `Średnio grasz ${ms} ms za wcześnie — słuchaj metronomu i nie spiesz się.`,
      );
    } else if (timing.sdMs >= TIMING_SPREAD_MS) {
      push(`Twoje uderzenia mają rozrzut ±${Math.round(timing.sdMs)} ms — ćwicz z metronomem w wolniejszym tempie.`);
    }
  }

  // Pomyłki mają pierwszeństwo przed ogólnym „najsłabszym fragmentem”, bo wskazują konkretny problem.
  const wrongByBar = new Map<number, number>();
  for (const w of engine.wrongLog) {
    const bar = barOfBeat(engine.song, w.beat);
    wrongByBar.set(bar, (wrongByBar.get(bar) ?? 0) + 1);
  }
  let wrongRange: BarRange | null = null;
  if (wrongByBar.size) {
    const max = Math.max(...wrongByBar.values());
    const bars = [...wrongByBar.entries()].filter(([, c]) => c === max).map(([b]) => b).sort((a, b) => a - b);
    let fromBar = bars[0];
    let toBar = bars[0];
    for (let i = 0; i < bars.length - 1; i++) {
      if (bars[i + 1] === bars[i] + 1) {
        fromBar = bars[i];
        toBar = bars[i + 1];
        break;
      }
    }
    wrongRange = { fromBar, toBar };
    push(`Najwięcej pomyłek ${rangeIn(wrongRange)}.`);
  }

  const sameAsWrong = !!wrongRange && !!worstRange && wrongRange.fromBar === worstRange.fromBar && wrongRange.toBar === worstRange.toBar;
  if (worstRange && !sameAsWrong) {
    push(`Najsłabszy fragment to ${rangeLabel(worstRange)} (${pct(worstAccuracy)}) — zagraj go osobno w wolniejszym tempie.`);
  }

  const spellingByMidi = new Map<number, Spelling>();
  for (const n of engine.notes) if (!spellingByMidi.has(n.midi)) spellingByMidi.set(n.midi, n.spelling);

  let slowMidi: number | null = null;
  if (engine.opts.mode === 'wait') {
    const slow = slowestNote(engine);
    if (slow && slow.avg >= HESITATION_S) {
      slowMidi = slow.midi;
      push(`Najdłużej szukasz dźwięku ${noteLabel(slow.midi, spellingByMidi.get(slow.midi), naming)} — zagraj go kilka razy osobno.`);
    }
  }

  const mostMissed = [...troubleNotes].filter((t) => t.misses > 0).sort((a, b) => b.misses - a.misses || a.midi - b.midi)[0];
  if (mostMissed && mostMissed.midi !== slowMidi) {
    const name = noteLabel(mostMissed.midi, mostMissed.spelling, naming);
    push(
      mostMissed.misses === 1
        ? `Pominięty dźwięk ${name} — zagraj go osobno.`
        : `Najczęściej pomijasz dźwięk ${name} (${mostMissed.misses}×) — zwolnij w tym miejscu.`,
    );
  }

  const played = engine.stats.hits + engine.stats.missed;
  if (!tips.length && played > 0) {
    const clean = rows.every((r) => r.accuracy >= 0.95);
    if (clean) {
      push(
        engine.opts.mode === 'tempo'
          ? 'Bardzo równo — spróbuj teraz tempa o 10% szybszego.'
          : 'Wszystko trafione — spróbuj tego fragmentu w trybie „W tempie”.',
      );
    } else {
      push('Zagraj jeszcze raz najsłabsze takty wolniej i bez pośpiechu.');
    }
  }
  return tips.slice(0, 3);
}

/** Czysta analiza wykonania — nie zmienia silnika, tylko czyta jego publiczne dane. */
export function analyzeRun(engine: ExerciseEngine, opts: AnalyzeOptions = {}): RunAnalysis {
  const naming = opts.naming ?? 'pl';
  const tempo = engine.opts.mode === 'tempo';
  const rowsByBar = new Map<number, BarAnalysis>();
  const pointsByBar = new Map<number, number>();
  const errorsByBar = new Map<number, number[]>();
  const errors: number[] = [];
  const spellingByMidi = new Map<number, Spelling>();

  for (const note of engine.notes) {
    if (!spellingByMidi.has(note.midi)) spellingByMidi.set(note.midi, note.spelling);
    const bar = barOfBeat(engine.song, note.start);
    let row = rowsByBar.get(bar);
    if (!row) {
      row = { bar, notes: 0, hits: 0, missed: 0, wrong: 0, accuracy: 1 };
      rowsByBar.set(bar, row);
      pointsByBar.set(bar, 0);
    }
    row.notes++;
    const mark = engine.marks.get(note.id);
    if (mark?.state === 'hit') {
      row.hits++;
      pointsByBar.set(bar, (pointsByBar.get(bar) ?? 0) + GRADE_POINTS[mark.grade ?? 'perfect']);
      if (tempo && mark.error !== undefined && Number.isFinite(mark.error)) {
        errors.push(mark.error * 1000);
        const list = errorsByBar.get(bar) ?? [];
        list.push(mark.error * 1000);
        errorsByBar.set(bar, list);
      }
    } else if (mark?.state === 'missed') {
      row.missed++;
    }
  }

  for (const w of engine.wrongLog) {
    const row = rowsByBar.get(barOfBeat(engine.song, w.beat));
    if (row) row.wrong++;
  }

  if (!tempo) {
    for (const row of rowsByBar.values()) row.hesitationS = 0;
    for (const step of engine.steps) {
      const started = engine.stepStartedAt[step.index];
      const done = engine.stepDoneAt[step.index];
      if (!Number.isFinite(started) || !Number.isFinite(done) || done < started) continue;
      const row = rowsByBar.get(barOfBeat(engine.song, step.start));
      if (row) row.hesitationS = (row.hesitationS ?? 0) + (done - started);
    }
  }

  for (const row of rowsByBar.values()) {
    const denominator = tempo ? row.notes + row.wrong * WRONG_WEIGHT.tempo : row.notes + row.wrong * WRONG_WEIGHT.wait;
    const numerator = tempo ? (pointsByBar.get(row.bar) ?? 0) : row.hits;
    row.accuracy = clamp01(numerator / Math.max(1, denominator));
    const errs = errorsByBar.get(row.bar);
    if (tempo && errs?.length) row.meanErrorMs = avg(errs);
  }

  const bars = [...rowsByBar.values()].sort((a, b) => a.bar - b.bar);

  let timing: TimingAnalysis | null = null;
  if (tempo && errors.length) {
    const meanMs = avg(errors);
    const sdMs = Math.sqrt(avg(errors.map((e) => (e - meanMs) ** 2)));
    const n = errors.length;
    timing = {
      meanMs,
      sdMs,
      earlyShare: errors.filter((e) => e < -EPS).length / n,
      lateShare: errors.filter((e) => e > EPS).length / n,
      n,
    };
  }

  const trouble = new Map<number, TroubleNote>();
  const touch = (midi: number): TroubleNote => {
    let t = trouble.get(midi);
    if (!t) {
      t = { midi, spelling: spellingByMidi.get(midi), misses: 0, wrong: 0, score: 0 };
      trouble.set(midi, t);
    }
    return t;
  };
  for (const note of engine.notes) {
    if (engine.marks.get(note.id)?.state === 'missed') touch(note.midi).misses++;
  }
  for (const w of engine.wrongLog) touch(w.midi).wrong++;
  for (const t of trouble.values()) t.score = t.misses + t.wrong;
  const troubleNotes = [...trouble.values()]
    .sort((a, b) => b.score - a.score || b.misses - a.misses || a.midi - b.midi)
    .slice(0, 3);

  let worstRange: BarRange | null = null;
  let worstAccuracy = 1;
  if (bars.length && !bars.every((r) => r.accuracy >= 1 - 1e-9)) {
    const candidates: RangeCandidate[] = bars.map((r) => ({ fromBar: r.bar, toBar: r.bar, accuracy: r.accuracy, notes: r.notes, bonus: 0 }));
    for (let i = 0; i < bars.length - 1; i++) {
      const a = bars[i];
      const b = bars[i + 1];
      if (b.bar !== a.bar + 1) continue;
      const denominator = tempo
        ? a.notes + b.notes + (a.wrong + b.wrong) * WRONG_WEIGHT.tempo
        : a.notes + b.notes + (a.wrong + b.wrong) * WRONG_WEIGHT.wait;
      const numerator = tempo ? (pointsByBar.get(a.bar) ?? 0) + (pointsByBar.get(b.bar) ?? 0) : a.hits + b.hits;
      candidates.push({ fromBar: a.bar, toBar: b.bar, accuracy: clamp01(numerator / Math.max(1, denominator)), notes: a.notes + b.notes, bonus: 1 });
    }
    let best = candidates[0];
    for (const c of candidates.slice(1)) {
      const less = c.accuracy < best.accuracy - EPS;
      const same = Math.abs(c.accuracy - best.accuracy) <= EPS;
      if (less || (same && (c.notes > best.notes || (c.notes === best.notes && c.bonus > best.bonus)))) best = c;
    }
    worstRange = { fromBar: best.fromBar, toBar: best.toBar };
    worstAccuracy = best.accuracy;
  }

  const tips = buildTips(engine, bars, timing, troubleNotes, worstRange, worstAccuracy, naming);
  return { bars, timing, troubleNotes, worstRange, tips };
}

/** Eksport pomocniczy dla UI: nazwa dźwięku w wybranym systemie. */
export function troubleName(note: TroubleNote, naming: NamingSystem): string {
  return noteLabel(note.midi, note.spelling, naming);
}
