/** Konfiguracja detektora: opcje, progi reguł (strojone na nagraniach — zob. tests/eval) i ich odcisk do diagnostyki. */

export interface DetectorOptions {
  sampleRate: number;
  a4?: number;
  minMidi?: number;
  maxMidi?: number;
  /** 0..1, domyślnie 0.5. Wyżej = czulej. */
  sensitivity?: number;
  maxPolyphony?: number;
  /** Diagnostyka: ramki zawierają dźwięki wybrane w analizie widma (przed regułami włączania). */
  debug?: boolean;
  /** Progi reguł (strojenie na nagraniach — zob. tests/eval). */
  tuning?: Partial<Tuning>;
  /** Przypuszczalne opóźnienie głośnik → mikrofon (s), zanim detektor zmierzy je na kliknięciach metronomu. */
  clickDelay?: number;
  /** Test: bez przycinania kandydatów w wyborze dźwięków (wynik musi być ten sam, tylko wolniej). */
  exhaustive?: boolean;
}

export interface Tuning {
  /** Minimalny przyrost (ln) energii alikwotów nowego dźwięku przy transjencie. */
  riseNew: number;
  /** To samo dla dźwięku, który niedawno brzmiał (ponowne uderzenie po wyciszeniu). */
  riseAgain: number;
  /** Mnożnik progów przyrostu dla dźwięków, które według nut mają być teraz uderzone. */
  strikeRise: number;
  /** Jak daleko przed pierwszym pojawieniem się dźwięku może leżeć jego transjent (s, ponad długość okna). */
  onsetLead: number;
  /** Przez ile pierwszych ramek dźwięk może „złapać” transjent. */
  onsetFrames: number;
  /** Dodatkowy detektor transjentów w pasmach tercjowych (odporny na szum tła). */
  bandOnset: boolean;
  /** Próg: mediana + bandK × (90. percentyl − mediana). */
  bandK: number;
  /** Minimalny strumień w pasmach (ln). */
  bandMin: number;
  /** Mnożnik mocy szumu pasma przed logarytmem. */
  bandNoise: number;
  /** Jak długo po transjencie dźwięk spoza nut czeka, aż detektor rozpozna dźwięk, który według nut jest uderzany (s). */
  strikeWait: number;
  /** Alikwot albo podharmoniczna brzmiącego dźwięku z nut musi mieć co najmniej tyle jego siły (szczytowej). */
  partialRel: number;
  /** Inny dźwięk spoza nut — co najmniej tyle siły świeżo uderzonego dźwięku z nut. */
  otherRel: number;
  /** Zejście od dźwięku z nut do niższej oktawy spoza nut wymaga tylu razy większej oceny niższej. */
  octaveDown: number;
  /**
   * „Rodzic” — dźwięk brzmiący albo wyłączony najwyżej `parentHold` s temu: jego alikwoty mogą jeszcze brzmieć. Jego siła
   * to siła szczytowa wygasająca z połowicznym czasem `parentHalf` s od uderzenia i `parentOffHalf` s od wyłączenia.
   */
  parentHold: number;
  parentHalf: number;
  parentOffHalf: number;

  // — widmo i wybór dźwięków —
  /** Minimalny SNR piku przy czułości 0; przy czułości s: `peakSnr − s × peakSnrSens`. */
  peakSnr: number;
  peakSnrSens: number;
  /** Minimalny SNR najsilniejszego alikwotu dźwięku (po odjęciu wybranych) przy czułości 0: `resSnr − s × resSnrSens`. */
  resSnr: number;
  resSnrSens: number;
  /** Mnożnik progu `resSnr` dla dźwięków z nut. */
  resSnrExp: number;
  /**
   * Słabe piki dla dźwięku, który według nut ma być teraz uderzony: w oknach jego `weakPartials` pierwszych alikwotów
   * piki od `weakSnr` × próg SNR pików — inaczej luz `resSnrExp` nie działa, bo słabszego piku w ogóle nie ma. Nie dla
   * dźwięku wyłączonego mniej niż `weakAfterOff` s temu: jego wybrzmiewanie zaliczałoby niezagrane powtórzenie.
   */
  weakSnr: number;
  weakPartials: number;
  weakAfterOff: number;
  /** Ocena = siła × (presentBase + presentGain × udział obecnych pierwszych alikwotów). */
  presentBase: number;
  presentGain: number;
  /** Poniżej C4 (tylko długie okno) dźwięk musi mieć co najmniej taki udział pierwszych alikwotów. */
  lowPresent: number;
  /** Premia oceny dla dźwięków z nut przy wyborze najsilniejszego. */
  expBonus: number;
  /** Kolejny dźwięk w ramce musi mieć co najmniej tyle siły pierwszego (spoza nut / z nut). */
  relFirst: number;
  relFirstExp: number;
  /**
   * Dowód, że dźwięk z nut leżący na k-tym alikwocie wybranego (oktawa, duodecyma…) naprawdę brzmi: alikwoty k, 2k, …
   * wybranego wystają średnio co najmniej tyle (log2) ponad sąsiadów. Bez niego odejmowanie wybranego nie zostawia mu
   * części piku, a jego próg siły jest jak dla dźwięku spoza nut — inaczej nieuderzona oktawa z nut się zalicza
   * (ewaluacja: 45 % fantomów oktawy, po zmianie 38 %, a zaliczeń przed uderzeniem o 14 % mniej).
   */
  sharedEvidence: number;

  // — transjenty (widmo ≈21 ms) —
  /** Ostry transjent: strumień widmowy > mediana × fluxK + fluxMin. */
  fluxK: number;
  fluxMin: number;
  /** Najkrótszy odstęp między transjentami jednego zegara (s). */
  onsetGap: number;
  /**
   * Czułość przesuwa też progi obu zegarów transjentów (strumienia i pasm): mnożnik 2^((0,5 − czułość) × onsetSens) —
   * przy 0,5 bez zmian, niższa czułość (kalibracja po fałszywych dźwiękach w ciszy) to rzadsze transjenty z szumu.
   */
  onsetSens: number;

  // — ponowne uderzenie brzmiącego dźwięku —
  /** Transjent ponownego uderzenia co najmniej tyle sekund po poprzednim uderzeniu (spoza nut / do uderzenia według nut). */
  restrikeAge: number;
  restrikeAgeStrike: number;
  /** Transjent ponownego uderzenia musi być świeższy niż tyle (s). */
  restrikeRecent: number;
  /** Siła względem dołka wokół transjentu (zwykle / mocny dowód: trzymany według nut). */
  restrikeSal: number;
  restrikeSalStrong: number;
  /** Ostry atak: skok (ln) alikwotu w widmie transjentów (≈21 ms) — w co najmniej 2 z 3 pierwszych w paśmie. */
  restrikeJump: number;
  /**
   * Przy ostrym ataku wystarczy siła ≥ tyle dołka wokół transjentu i własny wzrost alikwotów ponad tyle (ln) — spoza
   * nut / do uderzenia według nut.
   */
  restrikeSharpSal: number;
  restrikeSharpRise: number;
  restrikeSharpSalStrike: number;
  restrikeSharpRiseStrike: number;
  /**
   * Niższe progi ostrego ataku dźwięku do uderzenia wymagają nadwyżki alikwotów ponad trend wybrzmiewania sprzed
   * transjentu (ln, mediana alikwotów) — inaczej transjent innego klawisza albo kliknięcia „uderza” brzmiący dźwięk.
   */
  restrikeExcess: number;
  /** Własny wzrost alikwotów (ln) przy transjencie (zwykle / mocny dowód). */
  restrikeRise: number;
  restrikeRiseStrong: number;
  /** Siła względem szczytowej, poniżej której ponownego uderzenia nie szukamy (spoza nut / z nut). */
  restrikePeak: number;
  restrikePeakExp: number;

  // — dźwięk z nut „zasłonięty” alikwotami innych —
  /** Wzrost (ln) jego alikwotów przy transjencie. */
  maskedRise: number;
  /** Transjent sprzed co najmniej / najwyżej tylu sekund. */
  maskedFrom: number;
  maskedTo: number;
}

/**
 * Częstotliwość ramek, przy której dobrano liczby ramek w regułach: 44,1 kHz ze skokiem 512 (nagrania MAESTRO, na których
 * strojono progi). Przy innej częstotliwości próbkowania skok ma inną długość (48 kHz: 10,7 ms zamiast 11,6 ms) — liczby
 * ramek przelicza się na czas.
 */
export const REF_FPS = 44100 / 512;

/** Ile ramek przy `fps` trwa to, co przy 44,1 kHz trwało `n` ramek (przy 44,1 kHz dokładnie `n`). */
export function framesFor(n: number, fps: number): number {
  return Math.max(1, Math.round((n / REF_FPS) * fps));
}

/** Wartości dobrane na nagraniach MAESTRO z symulacją telefonu, pogłosu i szumu (docs/ewaluacja.md). */
export const DEFAULT_TUNING: Tuning = {
  riseNew: 0.5,
  riseAgain: 0.4,
  strikeRise: 0.4,
  onsetLead: 0.08,
  onsetFrames: 6,
  bandOnset: true,
  bandK: 0.35,
  bandMin: 0.03,
  bandNoise: 2,
  strikeWait: 0.35,
  partialRel: 1,
  otherRel: 0.3,
  octaveDown: 1,
  parentHold: 0.5,
  parentHalf: 0.4,
  parentOffHalf: 0.12,
  peakSnr: 5,
  peakSnrSens: 2.5,
  resSnr: 10,
  resSnrSens: 6,
  resSnrExp: 0.4,
  weakSnr: 0.6,
  weakPartials: 3,
  weakAfterOff: 1.5,
  presentBase: 0.35,
  presentGain: 0.65,
  lowPresent: 0.5,
  expBonus: 1.25,
  relFirst: 0.15,
  relFirstExp: 0.05,
  sharedEvidence: 0.3,
  fluxK: 2.2,
  fluxMin: 0.035,
  onsetGap: 0.05,
  onsetSens: 1,
  restrikeAge: 0.12,
  restrikeAgeStrike: 0.07,
  restrikeRecent: 0.14,
  restrikeSal: 1.35,
  restrikeSalStrong: 1.8,
  restrikeJump: 0.4,
  restrikeSharpSal: 1.1,
  restrikeSharpRise: 0.3,
  restrikeSharpSalStrike: 0.9,
  restrikeSharpRiseStrike: 0.15,
  restrikeExcess: 0.45,
  restrikeRise: 0.4,
  restrikeRiseStrong: 0.75,
  restrikePeak: 0.3,
  restrikePeakExp: 0.15,
  maskedRise: 0.8,
  maskedFrom: 0.05,
  maskedTo: 0.15,
};

/**
 * Progi z domyślnych i nadpisanych. Nieznany klucz albo wartość innego typu niż domyślna to błąd: literówka w `TUNE`
 * albo w ustawieniach nie może po cichu zostawić domyślnego progu.
 */
export function resolveTuning(over: Partial<Tuning> = {}): Tuning {
  const t: Tuning = { ...DEFAULT_TUNING };
  for (const [k, v] of Object.entries(over) as [keyof Tuning, unknown][]) {
    if (!(k in DEFAULT_TUNING)) throw new Error(`Detektor: nieznany próg „${k}”`);
    const want = typeof DEFAULT_TUNING[k];
    if (v === undefined) continue;
    if (typeof v !== want || (want === 'number' && !Number.isFinite(v as number))) throw new Error(`Detektor: próg „${k}” musi być typu ${want}`);
    (t as unknown as Record<string, unknown>)[k] = v;
  }
  return t;
}

/** Krótki odcisk progów (FNV-1a z kluczy w stałej kolejności) — w nagraniu diagnostycznym i raportach ewaluacji. */
export function tuningHash(t: Tuning): string {
  const s = (Object.keys(t) as (keyof Tuning)[])
    .sort()
    .map((k) => `${k}=${t[k]}`)
    .join(';');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Tylko progi różne od domyślnych (do zapisu w diagnostyce). */
export function tuningOverrides(t: Tuning): Partial<Tuning> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(DEFAULT_TUNING) as (keyof Tuning)[]) if (t[k] !== DEFAULT_TUNING[k]) out[k] = t[k];
  return out as Partial<Tuning>;
}
