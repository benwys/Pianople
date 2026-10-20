import type { Grade, NoteMark } from '../../engine/ExerciseEngine';
import type { Hand, HandSelection, NoteEvent } from '../../music/types';
import { PAL } from '../theme';

/** Czas życia efektu trafienia (s). */
export const HIT_FX_LIFE = 0.5;
/** Wyciszanie nietrafionej nuty po minięciu linii (s). */
export const MISS_FADE = 0.4;
/** Czas życia etykiety oceny czasu (s). */
export const POPUP_LIFE = 0.75;
/** Najmniejszy odstęp między etykietami w jednej ręce (s) — akordy nie robią stosu. */
export const POPUP_GAP = 0.15;
/** Czas przejścia podpowiedzi pozycji ręki (s). */
export const GUIDE_FADE = 0.28;

/** Kolory ocen czasu: idealnie = liść, dobrze = morze, blisko = ciemny ananas. */
export const FX_COLORS: Record<Grade, string> = {
  perfect: PAL.leaf,
  good: PAL.sea,
  ok: PAL.pineDk,
};

/** Wyblakły pomidor dla nietrafionych nut. */
export const MISS_COLOR = PAL.tomatoLt;

export interface TimingPopup {
  text: string;
  color: string;
  t: number;
  x: number;
}

export interface PianoFxState {
  /** note id → pierwsza chwila, w której zobaczyliśmy stan 'hit'. */
  hits: Map<number, number>;
  /** note id → pierwsza chwila, w której zobaczyliśmy stan 'missed'. */
  misses: Map<number, number>;
  popups: Partial<Record<Hand, TimingPopup>>;
  lastPopupAt: Partial<Record<Hand, number>>;
}

/** Świeży stan na mapę `marks`; gracz tworzy nową mapę dla każdego przejścia. */
const states = new WeakMap<Map<number, NoteMark>, PianoFxState>();

export function fxState(marks: Map<number, NoteMark>): PianoFxState {
  let s = states.get(marks);
  if (!s) {
    s = { hits: new Map(), misses: new Map(), popups: {}, lastPopupAt: {} };
    states.set(marks, s);
  }
  return s;
}

export const FRESH_HIT = 1;
export const FRESH_MISS = 2;

/** Zapamiętuje pierwsze zobaczenie stanu nuty; zwraca FRESH_HIT, FRESH_MISS albo 0. */
export function observeMark(fx: PianoFxState, id: number, mark: NoteMark, now: number): number {
  if (mark.state === 'hit') {
    if (fx.hits.has(id)) return 0;
    fx.hits.set(id, now);
    return FRESH_HIT;
  }
  if (mark.state === 'missed') {
    if (fx.misses.has(id)) return 0;
    fx.misses.set(id, now);
    return FRESH_MISS;
  }
  return 0;
}

/** Postęp efektu 0..1 albo null, gdy jeszcze się nie zaczął lub już minął. */
export function effectProgress(now: number, start: number, life: number): number | null {
  if (!(life > 0)) return null;
  const age = now - start;
  if (age < 0 || age > life) return null;
  return age / life;
}

/** Etykieta oceny czasu; w trybie „czekaj na mnie” błąd jest zerowy, więc etykiety nie ma. */
export function popupLabel(grade: Grade | undefined, error: number | undefined): string | null {
  if (grade === undefined || error === undefined || Math.abs(error) <= 1e-9) return null;
  if (grade === 'perfect') return 'Idealnie';
  if (grade === 'good') return 'Dobrze';
  return error < 0 ? 'Za wcześnie' : 'Za późno';
}

/** Rejestruje etykietę, jeśli w tej ręce nie było jej od POPUP_GAP. */
export function schedulePopup(fx: PianoFxState, hand: Hand, mark: NoteMark, now: number, x: number): TimingPopup | null {
  const text = popupLabel(mark.grade, mark.error);
  if (!text || mark.grade === undefined) return null;
  const last = fx.lastPopupAt[hand];
  if (last !== undefined && now - last < POPUP_GAP - 1e-9) return null;
  const popup: TimingPopup = { text, color: FX_COLORS[mark.grade], t: now, x };
  fx.popups[hand] = popup;
  fx.lastPopupAt[hand] = now;
  return popup;
}

/** Rozjaśnia kolor #rrggbb; zwraca rgb(). */
export function lighten(hex: string, amount: number): string {
  if (hex.length !== 7 || hex[0] !== '#') return hex;
  const n = parseInt(hex.slice(1), 16);
  if (!Number.isFinite(n)) return hex;
  const k = 255 * Math.max(0, Math.min(1, amount));
  const r = Math.min(255, Math.round(((n >> 16) & 255) + k));
  const g = Math.min(255, Math.round(((n >> 8) & 255) + k));
  const b = Math.min(255, Math.round((n & 255) + k));
  return `rgb(${r},${g},${b})`;
}

export interface PositionBand {
  /** Najniższy dźwięk pozycji pięciopalcowej. */
  lo: number;
  /** Najwyższy dźwięk pozycji pięciopalcowej. */
  hi: number;
}

/** Półtonowe odległości palców 1..5 w pozycji pięciopalcowej. */
const FINGER_STEPS = [0, 0, 2, 4, 5, 7];

/** Pozycja pięciopalcowa wynikająca z palca, którym zagramy nutę. */
export function fiveFingerBand(midi: number, finger: number | undefined): PositionBand | null {
  if (finger === undefined || !Number.isInteger(finger) || finger < 1 || finger > 5) return null;
  const lo = midi - FINGER_STEPS[finger];
  return { lo, hi: lo + 7 };
}

export type FingerNote = Pick<NoteEvent, 'midi' | 'hand' | 'start' | 'finger'>;

/** Najbliższe nuty z palcowaniem dla obu rąk (nut w kolejności rozpoczęcia). */
export function nextPositions(notes: readonly FingerNote[], beat: number, hands: HandSelection): { R: PositionBand | null; L: PositionBand | null } {
  const out: { R: PositionBand | null; L: PositionBand | null } = { R: null, L: null };
  for (const n of notes) {
    if (n.start < beat - 1e-6) continue;
    if (n.hand === 'R' && hands === 'L') continue;
    if (n.hand === 'L' && hands === 'R') continue;
    if (out[n.hand]) continue;
    const band = fiveFingerBand(n.midi, n.finger);
    if (band) out[n.hand] = band;
    if (out.R && out.L) break;
  }
  return out;
}

export interface GuideState extends PositionBand {
  prevLo: number | null;
  prevHi: number | null;
  since: number;
}

/** Śledzi zmianę pozycji; stare pasmo zostaje do wygaszenia w animacji. */
export function advanceGuide(prev: GuideState | null, band: PositionBand | null, now: number): GuideState | null {
  if (!band) return null;
  if (prev && prev.lo === band.lo && prev.hi === band.hi) return prev;
  return { lo: band.lo, hi: band.hi, prevLo: prev ? prev.lo : null, prevHi: prev ? prev.hi : null, since: now };
}
