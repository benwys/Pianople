/**
 * Czyste funkcje kreatora kalibracji mikrofonu.
 * Bez DOM, bez obiektów audio — dzięki temu reguły można testować w Node.
 */

export interface SensitivityInput {
  /** Mediana poziomu tła w 4-sekundowej ciszy (dBFS). */
  noiseMedianDb: number;
  /** 90. percentyl poziomu tła (dBFS). */
  noiseP90Db: number;
  /** Poziomy szczytowe poprawnie usłyszanych pojedynczych dźwięków (dBFS). */
  noteLevelsDb: number[];
  /** Liczba fałszywych zdarzeń note-on w ciszy. */
  falseEvents: number;
  /** Liczba pominiętych dźwięków w krokach 3 i 4. */
  misses: number;
  /** Obecna czułość 0…1. */
  current: number;
}

export interface LatencyInput {
  /** Zaplanowane czasy kliknięć w zegarze AudioContext (s). */
  clickTimes: number[];
  /** Czasy note-on z mikrofonu, już przesunięte o bieżącą kompensację (s). */
  eventTimes: number[];
  /** Opóźnienie wyjścia AudioContext (s); 0, gdy przeglądarka go nie podaje. */
  outputLatency: number;
  /** Bieżąca wartość latencyMs, użyta podczas pomiaru. */
  currentLatencyMs: number;
}

export interface LatencyEstimate {
  /** Rekomendowane opóźnienie, 0…200 ms (z gry — wielokrotność 10 ms, z kliknięć — co do milisekundy). */
  latencyMs: number;
  /** Liczba par (albo usłyszanych kliknięć) po odrzuceniu odstających. */
  pairs: number;
  /** Odporny rozrzut (1,4826 · MAD) w milisekundach. */
  spreadMs: number;
  /** Skąd pomiar: mikrofon usłyszał kliknięcia albo gracz grał razem z nimi. */
  source: 'clicks' | 'playing';
}

export interface ChordCheck {
  ok: boolean;
  /** Usłyszane dźwięki w kolejności `expected`. */
  heard: number[];
  missing: number[];
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Percentyl z interpolacją liniową. `p` w 0…1 (0 = minimum, 1 = maksimum). */
export function percentile(values: number[], p: number): number {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return NaN;
  const q = Number.isFinite(p) ? clamp(p, 0, 1) : 0;
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function median(values: number[]): number {
  return percentile(values, 0.5);
}

/**
 * Rekomendacja czułości. Startujemy od bieżącej wartości:
 * - ≥6 fałszywych dźwięków w 4 s ciszy → −0,2; 2–5 → −0,1,
 * - bardzo głośne stałe tło (mediana > −35 dBFS) → −0,05,
 * - zapas dźwięku nad 90. percentylem szumu < 12 dB → +0,2; < 18 dB → +0,1,
 * - każdy pominięty dźwięk → +0,1 (łącznie najwyżej +0,2).
 * Wynik zaokrąglamy do 0,05 i ograniczamy do 0,2–0,9.
 */
export function recommendSensitivity(input: SensitivityInput): number {
  let next = clamp(Number.isFinite(input.current) ? input.current : 0.5, 0.2, 0.9);

  if (input.falseEvents >= 6) next -= 0.2;
  else if (input.falseEvents >= 2) next -= 0.1;

  if (Number.isFinite(input.noiseMedianDb) && input.noiseMedianDb > -35) next -= 0.05;

  const levels = input.noteLevelsDb.filter((v) => Number.isFinite(v));
  const margin = levels.length && Number.isFinite(input.noiseP90Db) ? median(levels) - input.noiseP90Db : null;
  if (margin !== null) {
    if (margin < 12) next += 0.2;
    else if (margin < 18) next += 0.1;
  }

  next += Math.min(0.2, 0.1 * Math.max(0, Number.isFinite(input.misses) ? input.misses : 0));

  return clamp(Math.round(next * 20) / 20, 0.2, 0.9);
}

/** Odchyłka częstotliwości `freq` od dźwięku `midi` w stroju `a4` (centy). */
export function centsFrom(freq: number, midi: number, a4: number): number {
  return 1200 * Math.log2(freq / (a4 * Math.pow(2, (midi - 69) / 12)));
}

/** Próbka stroju: odchyłka jednej ramki (centy, w bieżącym stroju) od dźwięku `midi`, który wtedy brzmiał. */
export interface TuningSample {
  midi: number;
  cents: number;
}

export interface TuningEstimate {
  /** Proponowane A4 (Hz, co 0,1 Hz, 415–466). */
  a4: number;
  /** Mediana median dźwięków — odchyłka stroju pianina od bieżącego A4 (centy). */
  cents: number;
  /** Mediana każdego dźwięku z wystarczającą liczbą ramek, rosnąco po `midi`. */
  notes: { midi: number; cents: number; frames: number }[];
  /** Rozrzut median dźwięków (max − min, centy). */
  spread: number;
}

/** Ramek (≈ 0,1 s) jednego dźwięku potrzebnych do jego mediany. */
export const TUNING_MIN_FRAMES = 8;
/** Różnych dźwięków potrzebnych do A4 — jeden dźwięk może być rozstrojony względem reszty pianina. */
export const TUNING_MIN_NOTES = 3;
/** Rozrzut median dźwięków (centy), od którego strój jest nierówny i A4 tylko uśrednia. */
export const TUNING_SPREAD_WARN = 15;

/** Mediana każdego dźwięku, który brzmiał co najmniej `TUNING_MIN_FRAMES` ramek. */
export function tuningByNote(samples: TuningSample[]): TuningEstimate['notes'] {
  const byNote = new Map<number, number[]>();
  for (const s of samples) {
    if (!Number.isFinite(s.cents) || !Number.isInteger(s.midi)) continue;
    const list = byNote.get(s.midi);
    if (list) list.push(s.cents);
    else byNote.set(s.midi, [s.cents]);
  }
  return [...byNote]
    .filter(([, list]) => list.length >= TUNING_MIN_FRAMES)
    .map(([midi, list]) => ({ midi, cents: median(list), frames: list.length }))
    .sort((a, b) => a.midi - b.midi);
}

/**
 * A4 z próbek stroju (kreator zbiera je względem dźwięku, który ma zabrzmieć, |cents| < 70). Każdy dźwięk waży tyle
 * samo — mediana jego ramek, potem mediana dźwięków — więc długo trzymana nuta nie ustawia stroju całego pianina.
 * Poniżej `TUNING_MIN_NOTES` dźwięków wynik jest zbyt niepewny.
 */
export function estimateA4(samples: TuningSample[], currentA4: number): TuningEstimate | null {
  const notes = tuningByNote(samples);
  if (notes.length < TUNING_MIN_NOTES) return null;
  const cents = median(notes.map((n) => n.cents));
  const base = Number.isFinite(currentA4) ? currentA4 : 440;
  const a4 = clamp(Math.round(base * Math.pow(2, cents / 1200) * 10) / 10, 415, 466);
  const spread = Math.max(...notes.map((n) => n.cents)) - Math.min(...notes.map((n) => n.cents));
  return { a4, cents, notes, spread };
}

/**
 * Opóźnienie z pary kliknięcie → dźwięk z mikrofonu.
 * Kliknięcie jest słyszalne dopiero po `outputLatency`, więc odchyłkę mierzymy względem
 * usłyszanego kliknięcia, a przy rekomendacji dodajemy to opóźnienie z powrotem —
 * beaty aplikacji są zaplanowane wcześniej, a zdarzenia z mikrofonu mają być do nich wyrównane.
 * Dzięki temu wynik to `current + mediana(event − click)`, czyli outputLatency + spóźnienie gracza.
 */
export function estimateLatency(input: LatencyInput): LatencyEstimate | null {
  const clicks = input.clickTimes.filter((v) => Number.isFinite(v));
  const events = input.eventTimes.filter((v) => Number.isFinite(v));
  if (!clicks.length || !events.length) return null;

  const output = Number.isFinite(input.outputLatency) ? Math.max(0, input.outputLatency) : 0;
  const heard = clicks.map((t) => t + output);

  const offsets: number[] = [];
  for (const t of events) {
    let nearest = NaN;
    let distance = Infinity;
    for (const c of heard) {
      const d = Math.abs(t - c);
      if (d < distance) {
        distance = d;
        nearest = c;
      }
    }
    if (distance <= 0.25) offsets.push(t - nearest);
  }
  if (offsets.length < 5) return null;

  const center = median(offsets);
  const mad = median(offsets.map((v) => Math.abs(v - center)));
  // Przy idealnie równym klikaniu MAD = 0; minimalny rozrzut 10 ms chroni przed
  // odrzuceniem naturalnego jitteru rzędu kilkunastu milisekund.
  const limit = 2.5 * Math.max(mad, 0.01);
  const kept = offsets.filter((v) => Math.abs(v - center) <= limit);
  if (kept.length < 5) return null;

  const centerKept = median(kept);
  const madKept = median(kept.map((v) => Math.abs(v - centerKept)));
  const current = Number.isFinite(input.currentLatencyMs) ? input.currentLatencyMs : 0;
  const latencyMs = clamp(Math.round((current + (centerKept + output) * 1000) / 10) * 10, 0, 200);

  return {
    latencyMs,
    pairs: kept.length,
    spreadMs: Math.round(madKept * 1.4826 * 1000 * 10) / 10,
    source: 'playing',
  };
}

/**
 * Opóźnienie z kliknięć metronomu usłyszanych przez mikrofon. Detektor mierzy, po jakim czasie od zaplanowania
 * kliknięcie z głośnika dociera do mikrofonu — to dokładnie przesunięcie, które trzeba odjąć od czasów dźwięków
 * (opóźnienie wyjścia + wejścia), bez zgadywania, jak równo gra uczeń. Wymaga co najmniej 5 usłyszanych kliknięć
 * zgodnych co do kilku milisekund; null — mikrofon ich nie słyszy (słuchawki, cichy głośnik) albo pomiar jest niespójny.
 */
export function latencyFromClicks(delays: (number | null)[]): LatencyEstimate | null {
  const heard = delays.filter((d): d is number => d !== null && Number.isFinite(d));
  if (heard.length < 5) return null;
  const center = median(heard);
  const kept = heard.filter((d) => Math.abs(d - center) <= 0.015);
  if (kept.length < 5 || kept.length < heard.length * 0.6) return null;
  const c = median(kept);
  const mad = median(kept.map((d) => Math.abs(d - c)));
  if (mad > 0.006) return null;
  return {
    latencyMs: clamp(Math.round(c * 1000), 0, 200),
    pairs: kept.length,
    spreadMs: Math.round(mad * 1.4826 * 1000 * 10) / 10,
    source: 'clicks',
  };
}

/** Akord zaliczony, gdy któryś zestaw aktywnych dźwięków zawiera wszystkie oczekiwane. */
export function checkChord(expected: number[], heardSets: number[][]): ChordCheck {
  const unique = [...new Set(expected)];
  const heard = new Set<number>();
  let ok = false;
  for (const set of heardSets) {
    const active = new Set(set);
    for (const m of active) if (unique.includes(m)) heard.add(m);
    if (unique.length > 0 && unique.every((m) => active.has(m))) ok = true;
  }
  return {
    ok,
    heard: unique.filter((m) => heard.has(m)),
    missing: unique.filter((m) => !heard.has(m)),
  };
}
