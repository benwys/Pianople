import type { DynamicMark, Hairpin, PedalMark } from './marks';
import type { Spelling } from './theory';

export type Hand = 'R' | 'L';
export type HandSelection = 'R' | 'L' | 'both';

export interface NoteEvent {
  id: number;
  midi: number;
  /** Początek i długość w ćwierćnutach. */
  start: number;
  dur: number;
  hand: Hand;
  voice: number;
  finger?: number;
  spelling: Spelling;
}

export type SongCategory = 'dziecięce' | 'ludowe' | 'klasyka' | 'świąteczne' | 'okolicznościowe' | 'ćwiczenie' | 'własne' | 'prywatne';

export type Level = 1 | 2 | 3 | 4 | 5;

export interface SongDef {
  id: string;
  title: string;
  original?: string;
  composer: string;
  level: Level;
  category: SongCategory;
  /** Ćwierćnuty na minutę. */
  bpm: number;
  timeSig: [number, number];
  keySig: number;
  keyName: string;
  /**
   * Przesunięcie numeracji taktów: pierwszy pełny takt ma numer `1 + barOffset`.
   * Fragment wycięty z taktów 9–16 ma 8, żeby pięciolinia i wyniki pokazywały numery z całości.
   */
  barOffset?: number;
  /** Takty źródłowe fragmentu (numery z całego utworu); ustawiane przez `excerpt`. */
  sourceBars?: [number, number];
  R?: string | string[];
  L?: string | string[];
  description?: string;
  skills?: string[];
  /** Pochodzenie zapisu nut (wymagane w bibliotece wbudowanej). */
  source?: SongSource;
}

export type SourceLicense = 'domena publiczna' | 'CC BY-SA 2.5' | 'CC BY-SA 3.0' | 'CC BY-SA 4.0' | 'opracowanie własne';

/** Skąd pochodzą nuty: zbiór albo plik, z którego je przepisano, i jego licencja. Same kompozycje są w domenie publicznej. */
export interface SongSource {
  ref: string;
  url?: string;
  license: SourceLicense;
  /** Zmiany w Pianople: transpozycja, uproszczenie, dopisany bas, skrót. */
  changes?: string;
}

export interface Song extends SongDef {
  notes: NoteEvent[];
  totalBeats: number;
  barLength: number;
  pickup: number;
  /** Puls metronomu w ćwierćnutach (np. 1.5 w 6/8). */
  pulse: number;
  hands: Hand[];
  range: [number, number];
  stats: SongStats;
  /** Pedał (prawy, tłumiki), jeśli zapis go podaje. */
  pedal?: PedalMark[];
  dynamics?: DynamicMark[];
  hairpins?: Hairpin[];
}

export interface SongStats {
  noteCount: number;
  seconds: number;
  notesPerSecond: number;
  maxChord: number;
  blackKeys: number;
  span: number;
  /** Surowa złożoność wyliczana z nut (tempo, akordy, zmiany pozycji, znaki chromatyczne). */
  complexity: number;
}

export interface Step {
  index: number;
  start: number;
  notes: NoteEvent[];
}
