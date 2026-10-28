/**
 * Kliknięcia metronomu aplikacji słyszane przez mikrofon. Wiadomo, kiedy i na jakiej częstotliwości zabrzmią, więc ich
 * transjent nie jest uderzeniem klawisza, a alikwoty nie są dźwiękami (1175 Hz to 3. alikwot G4). Przy okazji mierzą
 * opóźnienie głośnik → mikrofon.
 */

/** Kliknięcie metronomu aplikacji. */
interface Click {
  /** Zaplanowany czas (zegar detektora, s). */
  at: number;
  /** Częstotliwość fali prostokątnej (Hz) — w widmie ona i jej nieparzyste wielokrotności. */
  freq: number;
  /** Zmierzone przyjście do mikrofonu albo NaN. */
  heard: number;
  /** Wynik pomiaru już oddany (take). */
  reported: boolean;
  /** Okno pomiaru minęło — wiadomo, czy mikrofon je usłyszał. */
  resolved: boolean;
}

/** Wynik pomiaru jednego kliknięcia: opóźnienie głośnik → mikrofon (s) albo null, gdy mikrofon go nie usłyszał. */
export interface ClickHeard {
  at: number;
  delay: number | null;
}

/** Jak długo brzmi kliknięcie razem z odbiciami (s). */
export const CLICK_LEN = 0.05;
/** Skok (ln) w prążku częstotliwości kliknięcia przy transjencie — +14 dB. */
const CLICK_JUMP = 1.6;
/**
 * O tyle (ln, ≈ 3 dB) mniej musi skoczyć prążek podwojonej częstotliwości: fala prostokątna nie ma parzystych
 * harmonicznych, a struna ma 2. alikwot — atak D6 (1175 Hz) albo A6 (1760 Hz) na beacie to nie kliknięcie.
 */
const CLICK_EVEN = 0.35;
/** Ostatnie pomiary kliknięć, z których liczymy medianę opóźnienia. */
const CLICK_KEEP = 9;
/** Pomiary starsze niż tyle sekund nie liczą się do mediany — trasa dźwięku mogła się zmienić. */
const DELAY_AGE = 15;
/**
 * Tyle kolejnych niesłyszanych kliknięć: mikrofon ich nie słyszy (słuchawki, wyciszony głośnik) — bez maski alikwotów
 * i bez flagi transjentów, a przy zmierzonym opóźnieniu — szukanie go od nowa szerokim oknem (Bluetooth, inne wyjście).
 */
const MISSES_OFF = 2;
/** Tyle kolejnych pomiarów zgodnych co do 15 ms kończy szukanie: nowe opóźnienie zastępuje stare pomiary. */
const REACQUIRE = 3;

export function medianOf(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN;
}

export class ClickTracker {
  private clicks: Click[] = [];
  /** Opóźnienie głośnik → mikrofon (s): mediana ostatnich pomiarów albo przypuszczenie. */
  delay: number;
  private delays: { at: number; d: number }[] = [];
  /** Kolejne rozstrzygnięte kliknięcia, których mikrofon nie usłyszał. */
  private misses = 0;
  /** Szukanie opóźnienia od nowa (zob. MISSES_OFF): szerokie okno, pomiary zbierane w `fresh`. */
  private searching = false;
  private fresh: number[] = [];

  constructor(guess: number) {
    this.delay = guess;
  }

  get active(): boolean {
    return this.clicks.length > 0;
  }

  add(at: number, freq: number): void {
    this.clicks.push({ at, freq, heard: NaN, reported: false, resolved: false });
  }

  /** Czy mikrofon słyszy kliknięcia (mniej niż MISSES_OFF ostatnich z rzędu przepadło). */
  get audible(): boolean {
    return this.misses < MISSES_OFF;
  }

  /** Przypuszczalne opóźnienie, dopóki nie ma pomiarów. */
  setGuess(d: number): void {
    if (!this.delays.length) this.delay = d;
  }

  /** Zmierzone opóźnienie: mediana i rozrzut (mediana odchyleń) w sekundach; null bez pomiarów. */
  get latency(): { delay: number; count: number; spread: number } | null {
    const d = this.delays.map((x) => x.d);
    if (!d.length) return null;
    const m = medianOf(d);
    return { delay: m, count: d.length, spread: medianOf(d.map((x) => Math.abs(x - m))) };
  }

  /** Kliknięcia, których pomiar właśnie się rozstrzygnął (usłyszane albo nie) — każde zwracane raz. */
  take(lastTime: number): ClickHeard[] {
    const out: ClickHeard[] = [];
    for (const c of this.clicks) {
      if (c.reported || (Number.isNaN(c.heard) && lastTime <= c.at + this.window()[1] + 0.03)) continue;
      c.reported = true;
      out.push({ at: c.at, delay: Number.isNaN(c.heard) ? null : c.heard - c.at });
    }
    return out;
  }

  /**
   * Rozstrzyga kliknięcia, których okno pomiaru minęło (liczy kolejne niesłyszane), zapomina stare pomiary. Zgłoszone
   * kliknięcia znikają, gdy przestają wpływać na widmo (`keepAfter`); niezgłoszone — po 3 s.
   */
  prune(time: number, keepAfter: number): void {
    const hi = this.window()[1];
    for (const c of this.clicks) {
      if (c.resolved || time <= c.at + hi + 0.03) continue;
      c.resolved = true;
      if (!Number.isNaN(c.heard)) continue;
      this.misses++;
      if (this.misses >= MISSES_OFF && this.narrow) {
        this.searching = true;
        this.fresh = [];
      }
    }
    while (this.delays.length && this.delays[0].at < time - DELAY_AGE) this.delays.shift();
    if (this.clicks.length) this.clicks = this.clicks.filter((c) => c.at > keepAfter || (!c.reported && c.at > time - 3));
  }

  /** Opóźnienie zmierzone i pewne: wąskie okno pomiaru. */
  private get narrow(): boolean {
    return this.delays.length >= 3 && !this.searching;
  }

  /** Gdzie szukać kliknięcia względem zaplanowanego czasu (s): wąsko, gdy opóźnienie jest już zmierzone. */
  private window(): [number, number] {
    return this.narrow ? [this.delay - 0.03, this.delay + 0.03] : [-0.01, 0.4];
  }

  /** Przewidywane przyjście kliknięcia do mikrofonu i niepewność (s). */
  private arrival(c: Click): [number, number] {
    if (!Number.isNaN(c.heard)) return [c.heard, 0.006];
    return [c.at + this.delay, this.narrow ? 0.015 : 0.06];
  }

  /** Kliknięcie wpływa na widmo i transjenty: usłyszane albo jeszcze nierozstrzygnięte, gdy mikrofon słyszy kliknięcia. */
  private counts(c: Click): boolean {
    return !Number.isNaN(c.heard) || (!c.resolved && this.audible);
  }

  /** Czy transjent z chwili `t` może być kliknięciem. */
  near(t: number): boolean {
    for (const c of this.clicks) {
      if (!this.counts(c)) continue;
      const [a, tol] = this.arrival(c);
      if (t >= a - tol - 0.01 && t <= a + tol + 0.015) return true;
    }
    return false;
  }

  /**
   * Alikwoty kliknięć, które brzmią w oknie widma [`start`, `time`] — do pominięcia przy szukaniu pików do `fMax`.
   */
  bands(start: number, time: number, fMax: number): number[] | undefined {
    let out: number[] | undefined;
    for (const c of this.clicks) {
      if (!this.counts(c)) continue;
      const [a, tol] = this.arrival(c);
      if (a - tol > time || a + CLICK_LEN + tol < start) continue;
      out ??= [];
      for (let h = 1; c.freq * h * 0.98 < fMax; h += 2) out.push(c.freq * h * 0.98, c.freq * h * 1.02);
    }
    return out;
  }

  /**
   * Pomiar kliknięcia: ostry transjent w chwili `at` w oknie oczekiwania z dużym skokiem w prążku częstotliwości
   * kliknięcia (`diff` — przyrost log-amplitudy prążków widma transjentów, `binHz` — ich rozdzielczość). Opóźnienie =
   * mediana ostatnich pomiarów, więc pojedyncze uderzenie klawisza w tym oknie go nie przestawi.
   */
  hear(at: number, diff: Float64Array, binHz: number): void {
    const [lo, hi] = this.window();
    // jeden transjent to jedno kliknięcie: to, którego przewidywane przyjście jest najbliżej
    let best: Click | null = null;
    for (const c of this.clicks) {
      if (!Number.isNaN(c.heard) || c.reported || at < c.at + lo || at > c.at + hi) continue;
      const k = Math.round(c.freq / binHz);
      let jump = 0;
      for (let b = k - 1; b <= k + 1; b++) jump = Math.max(jump, diff[b]);
      if (jump < CLICK_JUMP) continue;
      const k2 = Math.round((2 * c.freq) / binHz);
      let even = 0;
      if (k2 + 1 < diff.length) for (let b = k2 - 1; b <= k2 + 1; b++) even = Math.max(even, diff[b]);
      if (even > jump - CLICK_EVEN) continue;
      if (!best || Math.abs(at - c.at - this.delay) < Math.abs(at - best.at - this.delay)) best = c;
    }
    if (!best) return;
    best.heard = at;
    this.misses = 0;
    const d = at - best.at;
    if (this.searching) {
      this.fresh.push(d);
      if (this.fresh.length > REACQUIRE) this.fresh.shift();
      const m = medianOf(this.fresh);
      if (this.fresh.length < REACQUIRE || this.fresh.some((x) => Math.abs(x - m) > 0.015)) return;
      this.searching = false;
      this.delays = this.fresh.map((x) => ({ at: best.at, d: x }));
      this.fresh = [];
      this.delay = m;
      return;
    }
    this.delays.push({ at: best.at, d });
    if (this.delays.length > CLICK_KEEP) this.delays.shift();
    this.delay = medianOf(this.delays.map((x) => x.d));
  }

  /** Nowy strumień: zapomina kliknięcia i pomiary, wraca do przypuszczenia `guess`. */
  reset(guess: number): void {
    this.clicks = [];
    this.delays = [];
    this.misses = 0;
    this.searching = false;
    this.fresh = [];
    this.delay = guess;
  }
}
