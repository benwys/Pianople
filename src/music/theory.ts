export type NamingSystem = 'pl' | 'intl' | 'solfege';

/** Litera 0..6 (C..B) oraz alteracja w półtonach (-2..2). */
export interface Spelling {
  letter: number;
  acc: number;
}

export const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
const LETTERS_INTL = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTERS_PL = ['C', 'D', 'E', 'F', 'G', 'A', 'H'];
const SOLFEGE = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
const BLACK = new Set([1, 3, 6, 8, 10]);

const SHARP_SPELL: Spelling[] = [
  { letter: 0, acc: 0 }, { letter: 0, acc: 1 }, { letter: 1, acc: 0 }, { letter: 1, acc: 1 },
  { letter: 2, acc: 0 }, { letter: 3, acc: 0 }, { letter: 3, acc: 1 }, { letter: 4, acc: 0 },
  { letter: 4, acc: 1 }, { letter: 5, acc: 0 }, { letter: 5, acc: 1 }, { letter: 6, acc: 0 },
];
const FLAT_SPELL: Spelling[] = [
  { letter: 0, acc: 0 }, { letter: 1, acc: -1 }, { letter: 1, acc: 0 }, { letter: 2, acc: -1 },
  { letter: 2, acc: 0 }, { letter: 3, acc: 0 }, { letter: 4, acc: -1 }, { letter: 4, acc: 0 },
  { letter: 5, acc: -1 }, { letter: 5, acc: 0 }, { letter: 6, acc: -1 }, { letter: 6, acc: 0 },
];

export const pitchClass = (midi: number) => ((midi % 12) + 12) % 12;
export const octaveOf = (midi: number) => Math.floor(midi / 12) - 1;
export const isBlack = (midi: number) => BLACK.has(pitchClass(midi));

export function midiToFreq(midi: number, a4 = 440): number {
  return a4 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq: number, a4 = 440): number {
  return 69 + 12 * Math.log2(freq / a4);
}

export function defaultSpelling(midi: number, preferFlats = false): Spelling {
  return (preferFlats ? FLAT_SPELL : SHARP_SPELL)[pitchClass(midi)];
}

/** Oktawa zapisu (dla Cb/B# różni się od oktawy brzmiącej). */
export function spelledOctave(midi: number, s: Spelling): number {
  return Math.round((midi - LETTER_PC[s.letter] - s.acc) / 12) - 1;
}

export function spellingToMidi(s: Spelling, octave: number): number {
  return (octave + 1) * 12 + LETTER_PC[s.letter] + s.acc;
}

function plName(s: Spelling): string {
  const base = LETTERS_PL[s.letter];
  if (s.acc === 0) return base;
  if (s.acc > 0) return base + 'is'.repeat(s.acc);
  // bemole po polsku: Des, Es, Fes, Ges, As, B (=H♭), Ces
  if (s.letter === 6) return s.acc === -1 ? 'B' : 'Heses';
  if (s.letter === 2) return 'E' + 's'.repeat(-s.acc).replace('ss', 'ses');
  if (s.letter === 5) return 'A' + 's'.repeat(-s.acc).replace('ss', 'ses');
  return base + 'es'.repeat(-s.acc);
}

function accSymbol(acc: number): string {
  if (acc === 0) return '';
  return acc > 0 ? '♯'.repeat(acc) : '♭'.repeat(-acc);
}

export interface NameOptions {
  system: NamingSystem;
  spelling?: Spelling;
  preferFlats?: boolean;
  octave?: boolean;
}

export function noteName(midi: number, opts: NameOptions): string {
  const s = opts.spelling ?? defaultSpelling(midi, opts.preferFlats);
  let name: string;
  switch (opts.system) {
    case 'pl':
      name = plName(s);
      break;
    case 'solfege':
      name = SOLFEGE[s.letter] + accSymbol(s.acc);
      break;
    default:
      name = LETTERS_INTL[s.letter] + accSymbol(s.acc);
  }
  return opts.octave ? name + spelledOctave(midi, s) : name;
}

/** Polska nazwa oktawy dla danego dźwięku (np. „razkreślna”). */
export function polishOctaveName(midi: number): string {
  const names = ['subkontra', 'kontra', 'wielka', 'mała', 'razkreślna', 'dwukreślna', 'trzykreślna', 'czterokreślna', 'pięciokreślna'];
  return names[octaveOf(midi)] ?? '';
}

const PITCH_RE = /^([A-G])(##|#|bb|b|n)?(-?\d)$/;

export function parsePitch(token: string): { midi: number; spelling: Spelling } | null {
  const m = PITCH_RE.exec(token);
  if (!m) return null;
  const letter = 'CDEFGAB'.indexOf(m[1]);
  const accTok = m[2] ?? '';
  const acc = accTok === '#' ? 1 : accTok === '##' ? 2 : accTok === 'b' ? -1 : accTok === 'bb' ? -2 : 0;
  const octave = parseInt(m[3], 10);
  const spelling = { letter, acc };
  return { midi: spellingToMidi(spelling, octave), spelling };
}

/** Znaki przykluczowe: litery z krzyżykami/bemolami dla danej liczby (dodatnia = krzyżyki). */
export function keySignatureAlterations(keySig: number): number[] {
  const alt = [0, 0, 0, 0, 0, 0, 0];
  const sharpOrder = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E H
  const flatOrder = [6, 2, 5, 1, 4, 0, 3]; // B Es As Des Ges Ces Fes
  if (keySig > 0) for (let i = 0; i < keySig; i++) alt[sharpOrder[i]] = 1;
  if (keySig < 0) for (let i = 0; i < -keySig; i++) alt[flatOrder[i]] = -1;
  return alt;
}

export function centsOff(freq: number, midi: number, a4 = 440): number {
  return 1200 * Math.log2(freq / midiToFreq(midi, a4));
}
