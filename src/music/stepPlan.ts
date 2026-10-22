import { barEnd, barRange, barStart } from './bars';
import type { Hand, HandSelection, Song } from './types';

const EPS = 1e-6;
/** Startowa długość frazy w taktach (krótkie takty dostają dłuższą frazę). */
const START_BARS = 4;
const NARROW_BAR = 1.5;
/** Powyżej tylu nut jednej ręki fraza jest za gęsta i dzieli się na pół. */
const DENSE_NOTES = 24;
const MAX_PHRASES = 12;
/** Twardy limit kroków planu — po nim skracamy mniej ważne kroki. */
export const MAX_STEPS = 30;
/** Krok zalicza się od tylu gwiazdek (jak w planie). */
export const STEP_PASS_STARS = 2;

export type StepMode = 'wait' | 'tempo';
export type StepKind = 'hand' | 'both' | 'tempo' | 'join' | 'whole';

/** Jedna fraza planu; powtórka wskazuje wcześniejszą frazę o tym samym przebiegu. */
export interface PlanPhrase {
  from: number;
  to: number;
  repeatOf?: { from: number; to: number };
}

export interface PlanStep {
  id: string;
  kind: StepKind;
  /** Zakres taktów jak w nutach (przedtakt to takt 0). */
  from: number;
  to: number;
  hands: HandSelection;
  mode: StepMode;
  /** Mnożnik tempa: 1 = 100%. */
  tempo: number;
  title: string;
  sub: string;
}

export interface StepPlan {
  phrases: PlanPhrase[];
  steps: PlanStep[];
}

function barLabel(from: number, to: number): string {
  return from === to ? `Takt ${from}` : `Takty ${from}–${to}`;
}

function percent(tempo: number): number {
  return Math.round(tempo * 100);
}

/** Nuty frazy (początek liczy się do frazy, koniec już nie). */
function phraseNotes(song: Song, phrase: PlanPhrase) {
  const lo = barStart(song, phrase.from);
  const hi = barEnd(song, phrase.to);
  return song.notes.filter((n) => n.start >= lo - EPS && n.start < hi - EPS);
}

function handCount(song: Song, phrase: PlanPhrase, hand: Hand): number {
  const lo = barStart(song, phrase.from);
  const hi = barEnd(song, phrase.to);
  return song.notes.filter((n) => n.hand === hand && n.start >= lo - EPS && n.start < hi - EPS).length;
}

/** Ciągłe fragmenty po `len` taktów; przedtakt (takt 0) dołącza do pierwszej frazy. */
function splitPhrases(song: Song, len: number): PlanPhrase[] {
  const { first, last } = barRange(song);
  const out: PlanPhrase[] = [];
  let from = first;
  while (from <= last) {
    const to = Math.min(last, from + len - 1);
    out.push({ from, to });
    from = to + 1;
  }
  // końcówka krótsza niż połowa frazy wraca do poprzedniej
  if (out.length > 1) {
    const lastPhrase = out[out.length - 1];
    if (lastPhrase.to - lastPhrase.from + 1 < len / 2) {
      out[out.length - 2].to = lastPhrase.to;
      out.pop();
    }
  }
  return out;
}

function tooDense(song: Song, phrases: PlanPhrase[]): boolean {
  return phrases.some((p) => handCount(song, p, 'R') > DENSE_NOTES || handCount(song, p, 'L') > DENSE_NOTES);
}

function choosePhrases(song: Song): PlanPhrase[] {
  let len = song.barLength <= NARROW_BAR + EPS ? START_BARS * 2 : START_BARS;
  let phrases = splitPhrases(song, len);
  if (tooDense(song, phrases)) {
    len = Math.max(1, Math.floor(len / 2));
    phrases = splitPhrases(song, len);
  }
  // zbyt wiele fraz to zbyt wiele kroków — wydłużamy je dwukrotnie
  for (let i = 0; i < 6 && phrases.length > MAX_PHRASES; i++) {
    len *= 2;
    phrases = splitPhrases(song, len);
  }
  return phrases;
}

/** Podpis frazy: wysokości, ręce, czasy względem jej początku i długości (bez palcowania). */
function signature(song: Song, phrase: PlanPhrase): string {
  const start = barStart(song, phrase.from);
  const notes = phraseNotes(song, phrase)
    .map((n) => `${n.hand}:${n.midi}:${Math.round((n.start - start) * 1e6)}:${Math.round(n.dur * 1e6)}`)
    .sort();
  return notes.join('|');
}

function markRepeats(song: Song, phrases: PlanPhrase[]): void {
  const seen = new Map<string, PlanPhrase>();
  for (const phrase of phrases) {
    const sig = signature(song, phrase);
    if (!sig) continue;
    const earlier = seen.get(sig);
    if (earlier) phrase.repeatOf = { from: earlier.from, to: earlier.to };
    else seen.set(sig, phrase);
  }
}

function step(kind: StepKind, from: number, to: number, hands: HandSelection, mode: StepMode, tempo: number, title: string): PlanStep {
  return {
    id: `${kind}:${from}-${to}:${hands}:${mode}:${percent(tempo)}`,
    kind,
    from,
    to,
    hands,
    mode,
    tempo,
    title,
    sub: `${barLabel(from, to)} · ${mode === 'wait' ? 'czekaj na mnie' : `w tempie ${percent(tempo)}%`}`,
  };
}

interface BuildOptions {
  /** Po ilu nowych frazach łączyć je w jeden krok (0 = bez łączenia). */
  joinEvery: number;
  /** Czy dodawać krok „obie ręce (czekaj)”. */
  bothWait: boolean;
  /** Czy dodawać osobne kroki rąk. */
  handSteps: boolean;
}

function handTitle(hand: Hand): string {
  return hand === 'R' ? 'Prawa ręka' : 'Lewa ręka';
}

function buildSteps(song: Song, phrases: PlanPhrase[], opts: BuildOptions): PlanStep[] {
  const wholeHands: HandSelection = song.hands.length > 1 ? 'both' : (song.hands[0] ?? 'R');
  const steps: PlanStep[] = [];
  const fresh: PlanPhrase[] = [];

  for (const phrase of phrases) {
    if (phrase.repeatOf) continue;
    const notes = phraseNotes(song, phrase);
    if (!notes.length) continue;
    fresh.push(phrase);
    const r = handCount(song, phrase, 'R');
    const l = handCount(song, phrase, 'L');

    if (song.hands.length > 1) {
      if (opts.handSteps) {
        if (r > 2) steps.push(step('hand', phrase.from, phrase.to, 'R', 'wait', 1, handTitle('R')));
        if (l > 2) steps.push(step('hand', phrase.from, phrase.to, 'L', 'wait', 1, handTitle('L')));
      }
      if (opts.bothWait) steps.push(step('both', phrase.from, phrase.to, 'both', 'wait', 1, 'Obie ręce'));
      steps.push(step('tempo', phrase.from, phrase.to, 'both', 'tempo', 0.7, 'Obie ręce w tempie'));
    } else {
      const hand = song.hands[0] ?? 'R';
      if (opts.handSteps) steps.push(step('hand', phrase.from, phrase.to, hand, 'wait', 1, handTitle(hand)));
      steps.push(step('tempo', phrase.from, phrase.to, hand, 'tempo', 0.7, `${handTitle(hand)} w tempie`));
    }

    // łączenie po każdej pełnej grupie nowych fraz (powtórki nie liczą się jako nowe)
    if (opts.joinEvery > 0 && fresh.length % opts.joinEvery === 0) {
      const first = fresh[fresh.length - opts.joinEvery];
      steps.push(step('join', first.from, phrase.to, wholeHands, 'tempo', 0.8, `Połącz takty ${first.from}–${phrase.to}`));
    }
  }

  const { first, last } = barRange(song);
  steps.push(step('whole', first, last, wholeHands, 'tempo', 0.9, 'Cały utwór'));
  steps.push(step('whole', first, last, wholeHands, 'tempo', 1, 'Cały utwór'));
  return steps;
}

/** Usuwa nadmiarowe kroki rąk od końca planu (najpierw lewa ręka), nie ruszając tempa, łączenia i całości. */
function trimHandSteps(steps: PlanStep[], limit: number): PlanStep[] {
  const out = [...steps];
  for (const hand of ['L', 'R'] as const) {
    for (let i = out.length - 1; i >= 0 && out.length > limit; i--) {
      if (out[i].kind === 'hand' && out[i].hands === hand) out.splice(i, 1);
    }
  }
  return out;
}

/**
 * Plan nauki utworu frazami: ręce osobno, razem, coraz szybciej, łączenie fraz i całość.
 * Powtórzone frazy nie dostają własnych kroków — tylko powtarzają kroki wcześniejszej frazy.
 */
export function buildStepPlan(song: Song): StepPlan {
  const phrases = choosePhrases(song);
  markRepeats(song, phrases);

  const base: BuildOptions = { joinEvery: 2, bothWait: true, handSteps: true };
  let steps = buildSteps(song, phrases, base);
  if (steps.length > MAX_STEPS) {
    steps = buildSteps(song, phrases, { ...base, joinEvery: 3 });
  }
  if (steps.length > MAX_STEPS) {
    steps = buildSteps(song, phrases, { ...base, joinEvery: 3, bothWait: false });
  }
  if (steps.length > MAX_STEPS) {
    // nadal za dużo: skracamy osobne kroki rąk (najpierw lewej), zostawiając tempo i łączenie
    steps = trimHandSteps(steps, MAX_STEPS);
  }
  if (steps.length > MAX_STEPS) {
    steps = buildSteps(song, phrases, { ...base, joinEvery: 0, bothWait: false, handSteps: false });
  }
  // ostatnia deska ratunku: bardzo długi utwór zachowuje ostatnie kroki (w tym całość)
  if (steps.length > MAX_STEPS) steps = steps.slice(steps.length - MAX_STEPS);

  return { phrases, steps };
}
