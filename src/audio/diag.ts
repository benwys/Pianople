/**
 * Nagranie diagnostyczne: surowy dźwięk z mikrofonu i wszystko, co zrobili detektor i ćwiczenie, w jednym pliku WAV
 * z blokiem RIFF „pnpl” (JSON). Czyste funkcje — używa ich worker detektora, aplikacja i odtwarzanie offline
 * (tests/eval/phone.eval.ts).
 */
import type { DetectorEvent, Tuning } from './PitchDetector';

export const DIAG_VERSION = 1;

export interface DiagInit {
  a4: number;
  sensitivity: number;
  /** Ustawiona kompensacja opóźnienia (s); worker stosuje zmierzoną, gdy pomiar kliknięć jest pewny. */
  latency: number;
  /** Progi różne od domyślnych — odtworzenie offline używa tych samych. */
  tuning?: Partial<Tuning>;
  /** Odcisk pełnych progów detektora (inny niż w odtwarzającym = inne progi domyślne, zdarzenia mogą się różnić). */
  tuningHash?: string;
  /** Gra swobodna (`PitchDetector.setFreePlay`); brak — nie. */
  freePlay?: boolean;
}

/** Podpowiedź z nut, którą worker dostał tuż przed próbką `sample` nagrania. */
export interface DiagExpected {
  sample: number;
  midis: number[];
  strikes: number[];
}

export interface DiagConfig {
  sample: number;
  a4?: number;
  sensitivity?: number;
  latency?: number;
  /** Tryb oszczędny detektora (worker nie nadążał) — od tej próbki. */
  load?: number;
  freePlay?: boolean;
}

/** Zegar workera: od próbki `sample` czas próbki n = base + n / sampleRate (zegar AudioContext). */
export interface DiagBase {
  sample: number;
  base: number;
}

/** Zdarzenie detektora wysłane do aplikacji (czas już w zegarze AudioContext, po kompensacji opóźnienia). */
export interface DiagEvent extends DetectorEvent {
  /** Czas ramki, w której zdarzenie powstało. */
  frame: number;
}

/** Wpis z wątku głównego: ćwiczenie, syntezator, stan mikrofonu. `t` — zegar AudioContext, `wall` — Date.now(). */
export interface DiagMark {
  t: number;
  wall: number;
  kind: string;
  data?: Record<string, unknown>;
}

/**
 * Od próbki `sample` działa nowy detektor: `init` — mikrofon uruchomiony ponownie (podpowiedź i pomiar kliknięć od
 * nowa), `reset` — ten sam strumień od nowa (krok kalibracji, nowe progi, błąd analizy, nadrabianie zaległości);
 * brak — starsze nagrania (`init`).
 */
export interface DiagReset {
  sample: number;
  init: DiagInit;
  kind?: 'init' | 'reset';
}

export interface DiagMeta {
  version: number;
  sampleRate: number;
  init: DiagInit;
  resets: DiagReset[];
  bases: DiagBase[];
  expected: DiagExpected[];
  configs: DiagConfig[];
  events: DiagEvent[];
  /** Poziom sygnału co ~50 ms: [czas ramki, dBFS]. */
  levels: [number, number][];
  /** Co ~1 s: [czas ramki, spóźnienie analizy (ms), obciążenie workera (%)]. */
  stats?: [number, number, number][];
  marks: DiagMark[];
  context: Record<string, unknown>;
  /** Nagranie urwał limit długości. */
  truncated: boolean;
}

export interface DiagCapture {
  meta: DiagMeta;
  samples: Int16Array;
}

/** Zbieranie nagrania w workerze: próbki jako Int16, zmiany podpowiedzi i ustawień z numerem próbki. */
export class DiagRecorder {
  readonly sampleRate: number;
  private readonly max: number;
  private chunks: Int16Array[] = [];
  private length = 0;
  private lastLevel = -Infinity;
  private readonly meta: Omit<DiagMeta, 'marks' | 'context'>;
  done = false;

  constructor(sampleRate: number, maxSeconds: number, init: DiagInit, expected: { midis: number[]; strikes: number[] }) {
    this.sampleRate = sampleRate;
    this.max = Math.max(1, Math.round(maxSeconds * sampleRate));
    this.meta = {
      version: DIAG_VERSION,
      sampleRate,
      init: { ...init },
      resets: [],
      bases: [],
      expected: [{ sample: 0, midis: [...expected.midis], strikes: [...expected.strikes] }],
      configs: [],
      events: [],
      levels: [],
      stats: [],
      truncated: false,
    };
  }

  /** Liczba nagranych próbek — numer następnej. */
  get sample(): number {
    return this.length;
  }

  get seconds(): number {
    return this.length / this.sampleRate;
  }

  /**
   * Dopisuje paczkę próbek (z zegarem workera); false — limit osiągnięty, nagranie zakończone. Zaokrągla próbki
   * w miejscu do 16 bitów — detektor na żywo słyszy wtedy dokładnie to, co trafi do pliku.
   */
  push(samples: Float32Array, base: number): boolean {
    if (this.done) return false;
    const last = this.meta.bases[this.meta.bases.length - 1];
    if (!last || last.base !== base) this.meta.bases.push({ sample: this.length, base });
    const n = Math.min(samples.length, this.max - this.length);
    const out = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      const q = Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768)));
      out[i] = q;
      samples[i] = q / 32768;
    }
    this.chunks.push(out);
    this.length += n;
    if (this.length >= this.max) {
      this.meta.truncated = true;
      this.done = true;
      return false;
    }
    return true;
  }

  /**
   * Worker utworzył nowy detektor — nagranie trwa dalej. `init`: ponowne uruchomienie mikrofonu (podpowiedź pusta),
   * `reset`: ten sam strumień od nowa (podpowiedź zostaje — dopisuje ją worker).
   */
  reset(init: DiagInit, kind: 'init' | 'reset' = 'init'): void {
    if (this.done) return;
    const list = this.meta.resets;
    // kilka restartów między paczkami — liczy się ostatni
    if (list.length && list[list.length - 1].sample === this.length) list.pop();
    list.push({ sample: this.length, init: { ...init }, kind });
    if (kind === 'init') this.expected([], []);
  }

  /** Spóźnienie analizy i obciążenie workera (co ~1 s). */
  stats(time: number, lagMs: number, loadPct: number): void {
    if (this.done) return;
    this.meta.stats!.push([round(time), Math.round(lagMs), Math.round(loadPct)]);
  }

  /** Podpowiedź z nut; `ahead` — ile ostatnich nagranych próbek leży już za chwilą, od której obowiązuje. */
  expected(midis: number[], strikes: number[], ahead = 0): void {
    if (this.done) return;
    const list = this.meta.expected;
    const sample = Math.max(0, this.length - ahead);
    // kilka zmian w tej samej chwili — liczy się ostatnia
    while (list.length && list[list.length - 1].sample >= sample) list.pop();
    list.push({ sample, midis: [...midis], strikes: [...strikes] });
  }

  config(c: Omit<DiagConfig, 'sample'>): void {
    if (this.done) return;
    this.meta.configs.push({ sample: this.length, ...c });
  }

  /** Ramka wysłana do aplikacji: zdarzenia zawsze, poziom co ~50 ms. */
  frame(time: number, events: DetectorEvent[], levelDb: number): void {
    if (this.done) return;
    for (const e of events) this.meta.events.push({ ...e, frame: round(time) });
    if (time - this.lastLevel >= 0.05) {
      this.lastLevel = time;
      this.meta.levels.push([round(time), Math.round(levelDb * 10) / 10]);
    }
  }

  finish(): { meta: Omit<DiagMeta, 'marks' | 'context'>; samples: Int16Array } {
    this.done = true;
    const samples = new Int16Array(this.length);
    let p = 0;
    for (const c of this.chunks) {
      samples.set(c, p);
      p += c.length;
    }
    this.chunks = [];
    return { meta: this.meta, samples };
  }
}

const round = (t: number) => Math.round(t * 10000) / 10000;

const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

/** Nagłówek WAV (PCM 16 bit mono) z blokiem „pnpl” — próbki dokłada `diagWavParts`/`encodeDiagWav`. */
function wavHeader(capture: DiagCapture): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify(capture.meta));
  const pad = json.length & 1;
  const dataBytes = capture.samples.length * 2;
  const total = 12 + (8 + 16) + (8 + json.length + pad) + (8 + dataBytes);
  const out = new Uint8Array(total - dataBytes);
  const v = new DataView(out.buffer);
  let p = 0;
  const tag = (s: string) => {
    out.set(ascii(s), p);
    p += 4;
  };
  tag('RIFF');
  v.setUint32(p, total - 8, true);
  p += 4;
  tag('WAVE');
  tag('fmt ');
  v.setUint32(p, 16, true);
  v.setUint16(p + 4, 1, true);
  v.setUint16(p + 6, 1, true);
  v.setUint32(p + 8, capture.meta.sampleRate, true);
  v.setUint32(p + 12, capture.meta.sampleRate * 2, true);
  v.setUint16(p + 16, 2, true);
  v.setUint16(p + 18, 16, true);
  p += 20;
  tag('pnpl');
  v.setUint32(p, json.length, true);
  p += 4;
  out.set(json, p);
  p += json.length + pad;
  tag('data');
  v.setUint32(p, dataBytes, true);
  return out;
}

/**
 * Gotowe części pliku WAV: nagłówek i próbki bez kopiowania. `File`/`Blob` przyjmuje obie, więc wysyłka nie
 * alokuje dodatkowego bufora równego całemu nagraniu.
 */
export function diagWavParts(capture: DiagCapture): BlobPart[] {
  return [wavHeader(capture) as BlobPart, capture.samples as BlobPart];
}

/** Cały plik WAV w jednym buforze (odtwarzanie offline, testy); do wysyłki użyj `diagWavParts`. */
export function encodeDiagWav(capture: DiagCapture): Uint8Array {
  const header = wavHeader(capture);
  const out = new Uint8Array(header.length + capture.samples.length * 2);
  out.set(header);
  const v = new DataView(out.buffer);
  for (let i = 0, p = header.length; i < capture.samples.length; i++, p += 2) v.setInt16(p, capture.samples[i], true);
  return out;
}

export function decodeDiagWav(bytes: Uint8Array): { sampleRate: number; samples: Float32Array; meta: DiagMeta } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const str = (p: number) => String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3]);
  if (bytes.length < 12 || str(0) !== 'RIFF' || str(8) !== 'WAVE') throw new Error('To nie jest plik WAV.');
  let p = 12;
  let sampleRate = 0;
  let bits = 0;
  let channels = 0;
  let meta: DiagMeta | null = null;
  let samples: Float32Array | null = null;
  while (p + 8 <= bytes.length) {
    const id = str(p);
    const size = v.getUint32(p + 4, true);
    const body = p + 8;
    if (id === 'fmt ') {
      channels = v.getUint16(body + 2, true);
      sampleRate = v.getUint32(body + 4, true);
      bits = v.getUint16(body + 14, true);
    } else if (id === 'pnpl') {
      meta = JSON.parse(new TextDecoder().decode(bytes.subarray(body, body + size))) as DiagMeta;
    } else if (id === 'data') {
      if (bits !== 16 || channels !== 1) throw new Error('Nagranie diagnostyczne musi być PCM 16 bit mono.');
      const n = Math.floor(Math.min(size, bytes.length - body) / 2);
      samples = new Float32Array(n);
      for (let i = 0; i < n; i++) samples[i] = v.getInt16(body + i * 2, true) / 32768;
    }
    p = body + size + (size & 1);
  }
  if (!meta) throw new Error('Ten plik WAV nie jest nagraniem diagnostycznym Pianople (brak bloku „pnpl”).');
  if (!samples) throw new Error('Brak dźwięku w nagraniu.');
  return { sampleRate, samples, meta };
}

/** Nazwa pliku: pianople-diagnostyka-RRRR-MM-DD-GGMMSS.wav (czas lokalny). */
export function diagFileName(d: Date): string {
  const z = (n: number) => String(n).padStart(2, '0');
  return `pianople-diagnostyka-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.wav`;
}
