import type { MicState } from '../audio/AudioEngine';
import type { PlayMode } from '../engine/ExerciseEngine';
import type { HandSelection } from '../music/types';
import type { SavedPractice } from '../store/practice';

/** Poniżej tego przesunięcia (ms) nie mówimy o „za późno / za wcześnie” — jak w `analyzeRun`. */
const TIMING_BIAS_MS = 35;

export interface VerdictInput {
  mode: PlayMode;
  hits: number;
  total: number;
  missed: number;
  wrong: number;
  accuracy: number;
  stars: number;
  requiredStars: number;
  /** Średni błąd czasu z `analyzeRun` (ms, + = za późno); tylko tryb „w tempie”. */
  meanMs?: number | null;
}

export interface ResultVerdict {
  /** Duże zdanie na ekranie wyniku — dlaczego tak, a nie inaczej. */
  text: string;
  /** Przy porażce: ile punktów procentowych zabrakło do wymaganej liczby gwiazdek. */
  short: string | null;
}

/** Próg gwiazdek w `ExerciseEngine.starsFor` (0.95 / 0.85 / 0.7). */
export function starsThreshold(stars: number): number {
  if (stars >= 3) return 0.95;
  if (stars === 2) return 0.85;
  return 0.7;
}

/**
 * Wynik ćwiczenia liczony z wymaganej liczby gwiazdek (krok planu wymaga 2, lekcja 1).
 * Wcześniej 1 gwiazdka dawała „Brawo!”, choć plan nie zaliczał kroku.
 */
export function starOutcome(stars: number, requiredStars: number): 'great' | 'pass' | 'fail' {
  if (stars < requiredStars) return 'fail';
  return stars === 3 ? 'great' : 'pass';
}

/** „nuta” / „nuty” / „nut” — komunikat ma brzmieć po polsku także przy 1 i 22. */
function nutWord(n: number): string {
  const r = n % 10;
  const s = n % 100;
  if (n === 1) return 'nuta';
  if (r >= 2 && r <= 4 && (s < 12 || s > 14)) return 'nuty';
  return 'nut';
}

function starsWord(n: number): string {
  return n === 1 ? 'gwiazdki' : 'gwiazdek';
}

function wrongWord(n: number): string {
  const r = n % 10;
  const s = n % 100;
  if (n === 1) return 'pomyłka';
  if (r >= 2 && r <= 4 && (s < 12 || s > 14)) return 'pomyłki';
  return 'pomyłek';
}

/**
 * Werdykt po ćwiczeniu: najpierw najważniejszy fakt (pominięcia, spóźnienie), potem brakujące punkty.
 * Czysta funkcja — ekran wyniku nie musi sam składać zdań z liczb.
 */
export function resultVerdict(v: VerdictInput): ResultVerdict {
  let text: string;
  if (v.missed > 0) {
    text = v.missed === 1 ? `Pominięta 1 nuta, trafione ${v.hits} z ${v.total}` : `Pominięte ${v.missed} ${nutWord(v.missed)}, trafione ${v.hits} z ${v.total}`;
    if (v.hits === 0) text = v.missed === 1 ? 'Pominięta 1 nuta' : `Pominięte ${v.missed} ${nutWord(v.missed)}`;
  } else if (v.total === 1 && v.hits === 1) {
    text = 'Jedyna nuta trafiona';
  } else if (v.hits >= v.total) {
    text = `Wszystkie ${v.total} ${nutWord(v.total)} trafione`;
  } else {
    text = `Trafione ${v.hits} z ${v.total}`;
  }

  if (v.mode === 'tempo' && v.meanMs !== undefined && v.meanMs !== null && Math.abs(v.meanMs) >= TIMING_BIAS_MS) {
    const ms = Math.round(Math.abs(v.meanMs));
    const late = v.meanMs > 0 ? 'za późno' : 'za wcześnie';
    const all = v.hits >= v.total && v.missed === 0;
    text += all ? `, ale średnio ${ms} ms ${late}` : ` — średnio ${ms} ms ${late}`;
  }
  if (v.wrong > 0) text += text.includes(', ale ') ? ` oraz ${v.wrong} ${wrongWord(v.wrong)}` : `, ${v.wrong} ${wrongWord(v.wrong)}`;
  text += '.';

  let short: string | null = null;
  if (v.stars < v.requiredStars) {
    const threshold = starsThreshold(v.requiredStars);
    const pp = Math.max(1, Math.ceil((threshold - v.accuracy) * 100 - 1e-9));
    short = `Do ${v.requiredStars} ${starsWord(v.requiredStars)} zabrakło ${pp} p.p.`;
  }
  return { text, short };
}

/** O 10% wolniej, ale nie poniżej dolnej granicy steppera tempa (40%). */
export function slowerTempo(tempo: number): number {
  return Math.max(0.4, Math.round((tempo - 0.1) * 100) / 100);
}

export interface RunConfig {
  tempo: number;
  mode: PlayMode;
  hands: HandSelection;
}

/** Czy ustawienia z pauzy różnią się od tego, co faktycznie gra silnik (wtedy „Wznów” ich nie zastosuje). */
export function runChanged(run: RunConfig | null | undefined, cfg: RunConfig): boolean {
  if (!run) return false;
  return Math.abs(run.tempo - cfg.tempo) > 1e-6 || run.mode !== cfg.mode || run.hands !== cfg.hands;
}

const MIC_HELP_STATES: readonly MicState[] = ['off', 'denied', 'insecure', 'error', 'unsupported'];

/** Czy w intro trzeba pokazać pomoc, zamiast udawać, że ćwiczenie słyszy pianino. */
export function needsMicHelp(state: MicState, hasMidi: boolean): boolean {
  return !hasMidi && MIC_HELP_STATES.includes(state);
}

/** Ponawianie ma sens tylko wtedy, gdy problem może zniknąć po zmianie ustawień przeglądarki. */
export function canRetryMic(state: MicState): boolean {
  return state !== 'insecure' && state !== 'unsupported';
}

export function micHelpText(state: MicState): string {
  switch (state) {
    case 'denied':
      return 'Zgoda na mikrofon jest zablokowana. W Safari dotknij aA → Ustawienia witryny → Mikrofon → Zezwól, potem wróć tutaj.';
    case 'insecure':
      return 'Mikrofon działa tylko przez HTTPS albo na localhost. Otwórz aplikację pod adresem https://…';
    case 'unsupported':
      return 'Ta przeglądarka nie udostępnia mikrofonu — zagraj na klawiaturze ekranowej.';
    case 'error':
      return 'Nie udało się uruchomić mikrofonu. Sprawdź, czy nie korzysta z niego inna aplikacja.';
    default:
      return 'Mikrofon jest wyłączony. Włącz go albo zagraj na klawiaturze ekranowej.';
  }
}

export type EventKind = 'hit' | 'wrong' | 'skip';

export interface LastEvent {
  kind: EventKind;
  midi?: number;
  /** Oczekiwane dźwięki z `Feedback.expected` — tylko przy pomyłce. */
  expected?: number[];
}

/** Tekst paska „ostatnie zdarzenie” (nazwy dźwięków podaje UI, zgodnie z ustawieniem `naming`). */
export function eventText(ev: LastEvent, name: (midi: number) => string): string {
  if (ev.kind === 'skip') return 'Pominięto nutę — gramy dalej';
  const note = ev.midi === undefined ? '' : name(ev.midi);
  if (ev.kind === 'hit') return `✓ ${note}`;
  const expected = [...new Set(ev.expected ?? [])].slice(0, 3).map(name);
  return expected.length ? `✗ ${note} — czekano ${expected.join(', ')}` : `✗ ${note}`;
}

/**
 * Wpis `practiceStore` po zaliczeniu nut w trybie „czekaj na mnie”. Bez wpisu tworzymy go od zera, żeby następne
 * wejście w lekcję wiedziało, że nuty są przerobione.
 */
export function learnedPractice(current: SavedPractice | undefined, range: { from: number; to: number }): SavedPractice {
  return { ...(current ?? { from: range.from, to: range.to, loop: false, accel: false }), learned: true };
}
