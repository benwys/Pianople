import { keySignatureAlterations, spellingToMidi, type Spelling } from '../theory';

export type KeyId =
  | 'c-dur'
  | 'g-dur'
  | 'd-dur'
  | 'a-dur'
  | 'e-dur'
  | 'f-dur'
  | 'b-dur'
  | 'es-dur'
  | 'a-moll'
  | 'e-moll'
  | 'h-moll'
  | 'd-moll'
  | 'g-moll'
  | 'c-moll';

export interface KeyDef {
  id: KeyId;
  /** Polska nazwa tonacji (B-dur = B♭-dur, h-moll = b-moll w zapisie międzynarodowym). */
  name: string;
  mode: 'dur' | 'moll';
  keySig: number;
  /** Litera toniki 0..6 (C..H) i jej alteracja. */
  letter: number;
  acc: number;
}

export const KEYS: readonly KeyDef[] = [
  { id: 'c-dur', name: 'C-dur', mode: 'dur', keySig: 0, letter: 0, acc: 0 },
  { id: 'g-dur', name: 'G-dur', mode: 'dur', keySig: 1, letter: 4, acc: 0 },
  { id: 'd-dur', name: 'D-dur', mode: 'dur', keySig: 2, letter: 1, acc: 0 },
  { id: 'a-dur', name: 'A-dur', mode: 'dur', keySig: 3, letter: 5, acc: 0 },
  { id: 'e-dur', name: 'E-dur', mode: 'dur', keySig: 4, letter: 2, acc: 0 },
  { id: 'f-dur', name: 'F-dur', mode: 'dur', keySig: -1, letter: 3, acc: 0 },
  { id: 'b-dur', name: 'B-dur', mode: 'dur', keySig: -2, letter: 6, acc: -1 },
  { id: 'es-dur', name: 'Es-dur', mode: 'dur', keySig: -3, letter: 2, acc: -1 },
  { id: 'a-moll', name: 'a-moll', mode: 'moll', keySig: 0, letter: 5, acc: 0 },
  { id: 'e-moll', name: 'e-moll', mode: 'moll', keySig: 1, letter: 2, acc: 0 },
  { id: 'h-moll', name: 'h-moll', mode: 'moll', keySig: 2, letter: 6, acc: 0 },
  { id: 'd-moll', name: 'd-moll', mode: 'moll', keySig: -1, letter: 1, acc: 0 },
  { id: 'g-moll', name: 'g-moll', mode: 'moll', keySig: -2, letter: 4, acc: 0 },
  { id: 'c-moll', name: 'c-moll', mode: 'moll', keySig: -3, letter: 0, acc: 0 },
];

const BY_ID = new Map(KEYS.map((k) => [k.id, k]));

export function keyById(id: string): KeyDef | undefined {
  return BY_ID.get(id as KeyId);
}

export interface Pitch {
  midi: number;
  spelling: Spelling;
  /** Wysokość w zapisie Pianople, np. `Bb3`, `F#5`. */
  token: string;
}

const LETTER = 'CDEFGAB';
const ACC: Record<number, string> = { [-2]: 'bb', [-1]: 'b', 0: '', 1: '#', 2: '##' };

const mod7 = (n: number) => ((n % 7) + 7) % 7;

/**
 * Stopień gamy → dźwięk. `degree` 0 to tonika w oktawie `octave`, może być ujemny lub większy od 6.
 * W molu `harmonic` podwyższa VII stopień (Gis w a-moll).
 */
export function degreePitch(key: KeyDef, degree: number, octave: number, harmonic = false): Pitch {
  const letter = mod7(key.letter + degree);
  const oct = octave + Math.floor((key.letter + degree) / 7);
  let acc = keySignatureAlterations(key.keySig)[letter];
  if (harmonic && key.mode === 'moll' && mod7(degree) === 6) acc += 1;
  const spelling = { letter, acc };
  return { midi: spellingToMidi(spelling, oct), spelling, token: `${LETTER[letter]}${ACC[acc]}${oct}` };
}

/** Oktawa toniki prawej ręki: tonika między C4 a H4. */
export const RH_OCTAVE = 4;

/** Oktawa toniki lewej ręki: C–F w małej oktawie (3), G–H w wielkiej (2), żeby lewa ręka nie wchodziła na prawą. */
export function lhOctave(key: KeyDef): number {
  return key.letter <= 3 ? 3 : 2;
}
