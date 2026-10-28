import { parseSong } from '../music/song';
import type { Level, SongDef } from '../music/types';
import { CLASSICAL_SONGS } from './library/classical';
import { CLASSICS2_SONGS } from './library/classics2';
import { SCHUMANN_SONGS } from './library/schumann';
import { FOLK_SONGS } from './library/folk';
import { getPackSongDef } from './packs';
import { getUserSongDef } from './userSongs';

export const LEVELS: Record<Level, { name: string; hint: string }> = {
  1: { name: 'Pierwsze kroki', hint: 'jedna ręka, pozycja C, proste rytmy' },
  2: { name: 'Początkujący', hint: 'obie ręce na zmianę, rozszerzona pozycja' },
  3: { name: 'Łatwy', hint: 'ręce razem, ósemki, akordy, przedtakt' },
  4: { name: 'Średni', hint: 'zmiany pozycji, znaki chromatyczne, niezależne ręce' },
  5: { name: 'Zaawansowany', hint: 'oryginalna literatura klasyczna' },
};

const rep = (s: string, n: number) => Array.from({ length: n }, () => s).join(' ');

/** Preludium C-dur BWV 846: każdy takt to ten sam wzór rozłożonego akordu [bas, tenor, a, b, c]. */
const PRELUDE_BARS: [string, string, string, string, string][] = [
  ['C4', 'E4', 'G4', 'C5', 'E5'], ['C4', 'D4', 'A4', 'D5', 'F5'], ['B3', 'D4', 'G4', 'D5', 'F5'], ['C4', 'E4', 'G4', 'C5', 'E5'],
  ['C4', 'E4', 'A4', 'E5', 'A5'], ['C4', 'D4', 'F#4', 'A4', 'D5'], ['B3', 'D4', 'G4', 'D5', 'G5'], ['B3', 'C4', 'E4', 'G4', 'C5'],
  ['A3', 'C4', 'E4', 'G4', 'C5'], ['D3', 'A3', 'D4', 'F#4', 'C5'], ['G3', 'B3', 'D4', 'G4', 'B4'], ['G3', 'Bb3', 'E4', 'G4', 'C#5'],
  ['F3', 'A3', 'D4', 'A4', 'D5'], ['F3', 'Ab3', 'D4', 'F4', 'B4'], ['E3', 'G3', 'C4', 'G4', 'C5'], ['E3', 'F3', 'A3', 'C4', 'F4'],
  ['D3', 'F3', 'A3', 'C4', 'F4'], ['G2', 'D3', 'G3', 'B3', 'F4'], ['C3', 'E3', 'G3', 'C4', 'E4'], ['C3', 'G3', 'Bb3', 'C4', 'E4'],
  ['F2', 'F3', 'A3', 'C4', 'E4'], ['F#2', 'C3', 'A3', 'C4', 'Eb4'], ['Ab2', 'F3', 'B3', 'C4', 'D4'], ['G2', 'F3', 'G3', 'B3', 'D4'],
  ['G2', 'E3', 'G3', 'C4', 'E4'], ['G2', 'D3', 'G3', 'C4', 'F4'], ['G2', 'D3', 'G3', 'B3', 'F4'], ['G2', 'Eb3', 'A3', 'C4', 'F#4'],
  ['G2', 'E3', 'G3', 'C4', 'G4'], ['G2', 'D3', 'G3', 'C4', 'F4'], ['G2', 'D3', 'G3', 'B3', 'F4'], ['C2', 'C3', 'G3', 'Bb3', 'E4'],
];

function prelude(): { R: string; L: string[] } {
  const R: string[] = [];
  const bass: string[] = [];
  const tenor: string[] = [];
  for (const [b, t, x, y, z] of PRELUDE_BARS) {
    const half = `re ${x}s ${y}s ${z}s ${x}s ${y}s ${z}s`;
    R.push(`${half} ${half} |`);
    bass.push(`${b}h ${b}h |`);
    tenor.push(`rs ${t}e.~ ${t}q rs ${t}e.~ ${t}q |`);
  }
  R.push('re F3s A3s C4s F4s C4s A3s C4s A3s F3s A3s F3s D3s F3s D3s |');
  R.push('re G4s B4s D5s F5s D5s B4s D5s B4s G4s B4s D4s F4s E4s D4s |');
  R.push('[E4 G4 C5]w |');
  bass.push('C2w | C2w | C2w |');
  tenor.push('rs C3e.~ C3q~ C3h | rs B2e.~ B2q~ B2h | C3w |');
  return { R: R.join(' '), L: [bass.join(' '), tenor.join(' ')] };
}

const PRELUDE = prelude();

// Für Elise — część A i B (wg wyd. Breitkopf & Härtel 1888), bez części C/D.
const ELISE_A_R = `E5s D#5s E5s B4s D5s C5s | A4e rs C4s E4s A4s | B4e rs E4s G#4s B4s | C5e rs E4s E5s D#5s |
  E5s D#5s E5s B4s D5s C5s | A4e rs C4s E4s A4s | B4e rs E4s C5s B4s |`;
const ELISE_A_L = `rq. | A2s E3s A3s rs re | E2s E3s G#3s rs re | A2s E3s A3s rs re |
  rq. | A2s E3s A3s rs re | E2s E3s G#3s rs re |`;
const ELISE_B_R = `E5e. G4s F5s E5s | D5e. F4s E5s D5s | C5e. E4s D5s C5s | B4e rs E4s E5s rs |
  rs E5s E6s rs rs D#5s | E5e rs D#5s E5s D#5s | ${ELISE_A_R}`;
const ELISE_B_L = `C3s G3s C4s rs re | G2s G3s B3s rs re | A2s E3s A3s rs re | E2s E3s E4s rs rs E4s |
  E5s rs rs D#5s E5s rs | rs D#5s E5s rs re | ${ELISE_A_L}`;

const CORE_SONGS: SongDef[] = [
  // ───────────── Poziom 1 ─────────────
  {
    id: 'gorace-buleczki',
    title: 'Gorące bułeczki',
    original: 'Hot Cross Buns',
    composer: 'Melodia tradycyjna (Anglia)',
    level: 1,
    category: 'dziecięce',
    bpm: 92,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Melodia tradycyjna (Anglia)', license: 'opracowanie własne' },
    description: 'Tylko trzy dźwięki — E, D i C. Idealny pierwszy utwór.',
    skills: ['3 palce prawej ręki', 'ósemki'],
    R: `E4q@3 D4q@2 C4h@1 | E4q@3 D4q@2 C4h@1 | C4e@1 C4e C4e C4e D4e@2 D4e D4e D4e | E4q@3 D4q@2 C4h@1 |`,
  },
  {
    id: 'wlazl-kotek',
    title: 'Wlazł kotek na płotek',
    composer: 'Melodia ludowa',
    level: 1,
    category: 'dziecięce',
    bpm: 104,
    timeSig: [3, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Melodia ludowa wg zapisu w Wikipedii (pl)', url: 'https://pl.wikipedia.org/wiki/Wlaz%C5%82_kotek_na_p%C5%82otek', license: 'CC BY-SA 4.0', changes: 'bas własny' },
    description: 'Najbardziej znana polska piosenka dziecięca — cała w pozycji C.',
    skills: ['pozycja C', 'metrum 3/4'],
    R: `G4q@5 E4q@3 E4q | F4q@4 D4q@2 D4q | C4q@1 E4q@3 G4q@5 |
        G4q E4q E4q | F4q D4q D4q | C4q E4q C4q@1 |
        C4q@1 E4q@3 E4q | D4q@2 F4q@4 F4q | C4q@1 E4q@3 G4q@5 |
        G4q E4q E4q | F4q D4q D4q | C4q E4q C4q@1 |`,
    L: `C3h.@5 | G3h.@1 | C3h.@5 | C3h. | G3h. | C3h. | C3h. | G3h. | C3h. | C3h. | G3h. | C3h. |`,
  },
  {
    id: 'mary-baranek',
    title: 'Mary miała baranka',
    original: 'Mary Had a Little Lamb',
    composer: 'Melodia tradycyjna (USA)',
    level: 1,
    category: 'dziecięce',
    bpm: 100,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Melodia tradycyjna (USA, XIX w.)', license: 'opracowanie własne' },
    description: 'Krokami po sąsiednich klawiszach, z jednym skokiem do G.',
    skills: ['pozycja C', 'półnuty'],
    R: `E4q@3 D4q@2 C4q@1 D4q@2 | E4q@3 E4q E4h | D4q@2 D4q D4h | E4q@3 G4q@5 G4h |
        E4q@3 D4q@2 C4q@1 D4q@2 | E4q@3 E4q E4q E4q | D4q@2 D4q E4q@3 D4q@2 | C4w@1 |`,
    L: `C3w@5 | C3w | G3w@1 | C3w@5 | C3w | C3w | G3w@1 | C3w@5 |`,
  },

  // ───────────── Poziom 2 ─────────────
  {
    id: 'oda-do-radosci',
    title: 'Oda do radości',
    original: 'IX Symfonia, finał',
    composer: 'Ludwig van Beethoven',
    level: 2,
    category: 'klasyka',
    bpm: 100,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'L. van Beethoven, IX Symfonia op. 125 (1824), temat finału', license: 'opracowanie własne', changes: 'melodia w pozycji C, prosty bas' },
    description: 'Hymn Europy w wersji na pięć palców, z prostym basem.',
    skills: ['pozycja C', 'rytm punktowany', 'bas w lewej ręce'],
    R: `E4q@3 E4q F4q@4 G4q@5 | G4q F4q E4q D4q@2 | C4q@1 C4q D4q E4q | E4q.@3 D4e@2 D4h |
        E4q@3 E4q F4q G4q | G4q F4q E4q D4q | C4q C4q D4q E4q | D4q.@2 C4e@1 C4h |
        D4q@2 D4q E4q@3 C4q@1 | D4q@2 E4e@3 F4e@4 E4q@3 C4q@1 | D4q@2 E4e F4e E4q D4q | C4q@1 D4q@2 G3h@1 |
        E4q@3 E4q F4q G4q | G4q F4q E4q D4q | C4q C4q D4q E4q | D4q. C4e C4h |`,
    L: `C3w@5 | G3w@1 | C3w@5 | C3h G3h | C3w | G3w | C3w | G3h C3h |
        G3h C3h | G3h C3h | G3w | C3w | C3w | G3w | C3w | G3h C3h |`,
  },
  {
    id: 'panie-janie',
    title: 'Panie Janie',
    original: 'Frère Jacques',
    composer: 'Melodia tradycyjna (Francja)',
    level: 2,
    category: 'dziecięce',
    bpm: 100,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Melodia tradycyjna (Francja, XVIII w.)', license: 'opracowanie własne' },
    description: 'Rozszerzona pozycja prawej ręki: piąty palec sięga do A.',
    skills: ['rozszerzona pozycja', 'ósemki'],
    R: `C4q@1 D4q@2 E4q@3 C4q@1 | C4q D4q E4q C4q | E4q@3 F4q@4 G4h@5 | E4q@3 F4q@4 G4h@5 |
        G4e@4 A4e@5 G4e@4 F4e@3 E4q@2 C4q@1 | G4e@4 A4e@5 G4e@4 F4e@3 E4q@2 C4q@1 | C4q G3q C4h | C4q G3q C4h |`,
  },
  {
    id: 'au-clair',
    title: 'W świetle księżyca',
    original: 'Au clair de la lune',
    composer: 'Melodia tradycyjna (Francja)',
    level: 2,
    category: 'dziecięce',
    bpm: 100,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Melodia tradycyjna (Francja, XVIII w.)', license: 'opracowanie własne', changes: 'środkowa fraza w lewej ręce' },
    description: 'Ręce na zmianę: zwrotki gra prawa, środkową frazę lewa.',
    skills: ['ręce na zmianę', 'klucz basowy'],
    R: `C4q@1 C4q C4q D4q@2 | E4h@3 D4h@2 | C4q@1 E4q@3 D4q@2 D4q | C4w@1 |
        C4q C4q C4q D4q | E4h D4h | C4q E4q D4q D4q | C4w |
        rw | rw | rw | rw |
        C4q@1 C4q C4q D4q@2 | E4h@3 D4h@2 | C4q@1 E4q@3 D4q@2 D4q | C4w@1 |`,
    L: `rw | rw | rw | rw | rw | rw | rw | rw |
        D3q@1 D3q D3q D3q | A2h@4 A2h | D3q@1 C3q@2 B2q@3 A2q@4 | G2w@5 |
        rw | rw | rw | rw |`,
  },
  {
    id: 'gwiazdka',
    title: 'Mrugaj, gwiazdko',
    original: 'Twinkle, Twinkle, Little Star',
    composer: 'Melodia francuska (XVIII w.)',
    level: 2,
    category: 'dziecięce',
    bpm: 100,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Melodia francuska „Ah! vous dirai-je, maman” (XVIII w.)', license: 'opracowanie własne' },
    description: 'Melodia, na której Mozart napisał 12 wariacji. Lewa ręka gra bas.',
    skills: ['ręce razem', 'skok o kwintę'],
    R: `C4q@1 C4q G4q@4 G4q | A4q@5 A4q G4h@4 | F4q@4 F4q E4q@3 E4q | D4q@2 D4q C4h@1 |
        G4q@5 G4q F4q@4 F4q | E4q@3 E4q D4h@2 | G4q@5 G4q F4q@4 F4q | E4q@3 E4q D4h@2 |
        C4q@1 C4q G4q@4 G4q | A4q@5 A4q G4h@4 | F4q@4 F4q E4q@3 E4q | D4q@2 D4q C4h@1 |`,
    L: `C3w@5 | F3h@2 C3h@5 | F3h@2 C3h@5 | G3h@1 C3h@5 |
        C3h F3h | C3h G3h | C3h F3h | C3h G3h |
        C3w | F3h C3h | F3h C3h | G3h C3h |`,
  },
  {
    id: 'most-londynski',
    title: 'Most londyński',
    original: 'London Bridge Is Falling Down',
    composer: 'Melodia tradycyjna (Anglia)',
    level: 2,
    category: 'dziecięce',
    bpm: 104,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Melodia tradycyjna (Anglia)', license: 'opracowanie własne' },
    description: 'Wesoła piosenka z rytmem punktowanym.',
    skills: ['rytm punktowany', 'ręce razem'],
    R: `G4q. A4e G4q F4q | E4q F4q G4h | D4q E4q F4h | E4q F4q G4h |
        G4q. A4e G4q F4q | E4q F4q G4h | D4h G4h | E4q C4h. |`,
    L: `C3w | C3w | G3w | C3w | C3w | C3w | G3h C3h | C3w |`,
  },
  {
    id: 'plyn-lodko',
    title: 'Płyń, łódko',
    original: 'Row, Row, Row Your Boat',
    composer: 'Melodia tradycyjna',
    level: 2,
    category: 'dziecięce',
    bpm: 120,
    timeSig: [6, 8],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Melodia tradycyjna (E.O. Lyte, 1881)', license: 'opracowanie własne' },
    description: 'Kołyszące metrum 6/8 i skok o oktawę.',
    skills: ['metrum 6/8', 'oktawa'],
    R: `C4q.@1 C4q. | C4q D4e@2 E4q.@3 | E4q@3 D4e@2 E4q@3 F4e@4 | G4h.@5 |
        C5e C5e C5e G4e G4e G4e | E4e E4e E4e C4e C4e C4e | G4q@5 F4e@4 E4q@3 D4e@2 | C4h.@1 |`,
  },

  // ───────────── Poziom 3 ─────────────
  {
    id: 'jingle-bells',
    title: 'Dzwonki sań (refren)',
    original: 'Jingle Bells',
    composer: 'James Lord Pierpont (1857)',
    level: 3,
    category: 'świąteczne',
    bpm: 120,
    timeSig: [4, 4],
    keySig: 1,
    keyName: 'G-dur',
    source: { ref: 'J.L. Pierpont, „Jingle Bells” (1857), refren', license: 'opracowanie własne', changes: 'transpozycja do G-dur, bas G–D' },
    description: 'Pozycja G w prawej ręce, bas G–D w lewej.',
    skills: ['pozycja G', 'ósemki', 'rytm punktowany'],
    R: `B4q@3 B4q B4h | B4q B4q B4h | B4q@3 D5q@5 G4q.@1 A4e@2 | B4w@3 |
        C5q@4 C5q C5q. C5e | C5q B4q@3 B4q B4e B4e | B4q A4q@2 A4q B4q@3 | A4h@2 D5h@5 |
        B4q@3 B4q B4h | B4q B4q B4h | B4q D5q@5 G4q.@1 A4e@2 | B4w@3 |
        C5q@4 C5q C5q. C5e | C5q B4q B4q B4e B4e | D5q@5 D5q C5q@4 A4q@2 | G4w@1 |`,
    L: `G2h@5 D3h@1 | G2h D3h | G2h D3h | G2w | C3w@2 | G2h D3h | D3h A2h@4 | D3w@1 |
        G2h D3h | G2h D3h | G2h D3h | G2w | C3w | G2h D3h | D3w | G2w@5 |`,
  },
  {
    id: 'sto-lat',
    title: 'Sto lat',
    composer: 'Melodia ludowa',
    level: 3,
    category: 'okolicznościowe',
    bpm: 112,
    timeSig: [3, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Melodia ludowa', license: 'opracowanie własne', changes: 'akordy C, F, G7 w lewej ręce' },
    description: 'Melodia w prawej ręce, trójdźwięki C, F i G7 w lewej.',
    skills: ['akordy C–F–G7', 'zmiana pozycji'],
    R: `G4q@3 E4h@1 | G4q@3 E4h@1 | G4q@3 A4e@4 G4e@3 F4e@2 E4e@1 | F4h.@2 |
        F4q@3 D4h@1 | F4q@3 D4h@1 | F4q@3 G4e@4 F4e@3 E4e@2 D4e@1 | E4h.@2 |
        G4e@2 G4e E4h@1 | G4e@2 G4e E4h@1 | G4q@1 C5e@4 B4e@3 A4e@2 G4e@1 | A4h.@2 |
        B4q@3 B4q B4q | C5h.@4 |`,
    L: `[C3 E3 G3]h.@5,3,1 | [C3 E3 G3]h. | [C3 E3 G3]h. | [B2 F3 G3]h.@5,2,1 |
        [B2 F3 G3]h. | [B2 F3 G3]h. | [B2 F3 G3]h. | [C3 E3 G3]h.@5,3,1 |
        [C3 E3 G3]h. | [C3 E3 G3]h. | [C3 E3 G3]h. | [C3 F3 A3]h.@5,2,1 |
        [B2 F3 G3]h.@5,2,1 | [C3 E3 G3]h.@5,3,1 |`,
  },
  {
    id: 'happy-birthday',
    title: 'Happy Birthday',
    original: 'Good Morning to All',
    composer: 'Mildred J. Hill, Patty Hill',
    level: 3,
    category: 'okolicznościowe',
    bpm: 100,
    timeSig: [3, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'M.J. Hill, P. Hill, „Good Morning to All” (1893)', license: 'opracowanie własne' },
    description: 'Przedtakt i rytm punktowany; melodia sięga oktawy wyżej.',
    skills: ['przedtakt', 'rytm punktowany', 'zmiana pozycji'],
    R: `G4e. G4s | A4q G4q C5q | B4h G4e. G4s | A4q G4q D5q | C5h G4e. G4s |
        G5q E5q C5q | B4q A4q F5e. F5s | E5q C5q D5q | C5h |`,
    L: `rq | C3h.@5 | G3h.@1 | G3h. | C3h.@5 | C3h. | F3h.@2 | C3q G3h | C3h |`,
  },
  {
    id: 'wesolych-swiat',
    title: 'Wesołych Świąt',
    original: 'We Wish You a Merry Christmas',
    composer: 'Melodia tradycyjna (Anglia)',
    level: 3,
    category: 'świąteczne',
    bpm: 120,
    timeSig: [3, 4],
    keySig: 1,
    keyName: 'G-dur',
    source: { ref: 'Melodia tradycyjna (Anglia)', license: 'opracowanie własne' },
    description: 'Tonacja G-dur z krzyżykiem przy F i przedtaktem.',
    skills: ['krzyżyk (Fis)', 'przedtakt', 'ósemki'],
    R: `D4q | G4q G4e A4e G4e F#4e | E4q C4q E4q | A4q A4e B4e A4e G4e | F#4q D4q F#4q |
        B4q B4e C5e B4e A4e | G4q E4q D4e D4e | E4q A4q F#4q | G4h |`,
    L: `rq | G2h.@5 | C3h.@2 | A2h.@4 | D3h.@1 | B2h.@3 | C3h.@2 | D3h.@1 | G2h@5 |`,
  },
  {
    id: 'oda-akordy',
    title: 'Oda do radości — z akordami',
    original: 'IX Symfonia, finał',
    composer: 'Ludwig van Beethoven',
    level: 3,
    category: 'klasyka',
    bpm: 92,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'L. van Beethoven, IX Symfonia op. 125 (1824), temat finału', license: 'opracowanie własne', changes: 'akordy C i G7 w lewej ręce' },
    description: 'Ta sama melodia, ale z pełnymi akordami C i G7 w lewej ręce.',
    skills: ['akordy C–G7', 'ręce razem'],
    R: `E4q@3 E4q F4q@4 G4q@5 | G4q F4q E4q D4q@2 | C4q@1 C4q D4q E4q | E4q.@3 D4e@2 D4h |
        E4q@3 E4q F4q G4q | G4q F4q E4q D4q | C4q C4q D4q E4q | D4q.@2 C4e@1 C4h |
        D4q@2 D4q E4q@3 C4q@1 | D4q@2 E4e@3 F4e@4 E4q@3 C4q@1 | D4q@2 E4e F4e E4q D4q | C4q@1 D4q@2 G3h@1 |
        E4q@3 E4q F4q G4q | G4q F4q E4q D4q | C4q C4q D4q E4q | D4q. C4e C4h |`,
    L: `[C3 E3 G3]w@5,3,1 | [B2 F3 G3]w@5,2,1 | [C3 E3 G3]w | [C3 E3 G3]h [B2 F3 G3]h |
        [C3 E3 G3]w | [B2 F3 G3]w | [C3 E3 G3]w | [B2 F3 G3]h [C3 E3 G3]h |
        [B2 F3 G3]h [C3 E3 G3]h | [B2 F3 G3]h [C3 E3 G3]h | [B2 F3 G3]w | [C3 E3 G3]h rh |
        [C3 E3 G3]w | [B2 F3 G3]w | [C3 E3 G3]w | [B2 F3 G3]h [C3 E3 G3]h |`,
  },

  // ───────────── Poziom 4 ─────────────
  {
    id: 'cicha-noc',
    title: 'Cicha noc',
    original: 'Stille Nacht',
    composer: 'Franz Xaver Gruber (1818)',
    level: 4,
    category: 'świąteczne',
    bpm: 84,
    timeSig: [6, 8],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'F.X. Gruber, „Stille Nacht” (1818)', license: 'opracowanie własne', changes: 'transpozycja do C-dur, bas własny' },
    description: 'Kolęda w metrum 6/8. Prawa ręka wędruje od C4 do F5.',
    skills: ['metrum 6/8', 'zmiany pozycji', 'rytm punktowany'],
    R: `G4q.@3 A4e@4 G4q@3 | E4h.@1 | G4q.@3 A4e@4 G4q@3 | E4h.@1 |
        D5h@5 D5q | B4h.@3 | C5h@4 C5q | G4h.@1 |
        A4h A4q | C5q. B4e A4q | G4q. A4e G4q | E4h. |
        A4h A4q | C5q. B4e A4q | G4q. A4e G4q | E4h. |
        D5h D5q | F5q. D5e B4q | C5h. | E5h. |
        C5q. G4e E4q | G4q. F4e D4q | C4h.~ | C4h. |`,
    L: `C3h.@5 | C3h. | C3h. | C3h. | G3h.@1 | G3h. | C3h.@5 | C3h. |
        F3h.@2 | F3h. | C3h.@5 | C3h. | F3h.@2 | F3h. | C3h.@5 | C3h. |
        G3h.@1 | G3h. | C3h.@5 | C3h. | C3h. | G3h.@1 | C3h.@5~ | C3h. |`,
  },
  {
    id: 'panie-janie-kanon',
    title: 'Panie Janie — kanon',
    original: 'Frère Jacques (kanon)',
    composer: 'Melodia tradycyjna (Francja)',
    level: 4,
    category: 'dziecięce',
    bpm: 96,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Melodia tradycyjna (Francja, XVIII w.)', license: 'opracowanie własne', changes: 'kanon na dwie ręce' },
    description: 'Lewa ręka powtarza melodię dwa takty później — pierwsze prawdziwe dwugłosowe granie.',
    skills: ['niezależność rąk', 'kanon'],
    R: `C4q@1 D4q@2 E4q@3 C4q@1 | C4q D4q E4q C4q | E4q@3 F4q@4 G4h@5 | E4q F4q G4h |
        G4e@4 A4e@5 G4e F4e@3 E4q@2 C4q@1 | G4e A4e G4e F4e E4q C4q | C5q G4q C5h | C5q G4q C5h | C5q G4q C5h | C5w |`,
    L: `rw | rw | C3q@5 D3q@4 E3q@3 C3q@5 | C3q D3q E3q C3q | E3q@3 F3q@2 G3h@1 | E3q F3q G3h |
        G3e@2 A3e@1 G3e@2 F3e@3 E3q@4 C3q@5 | G3e A3e G3e F3e E3q C3q | C3q G2q C3h | C3q G2q C3h |`,
  },
  {
    id: 'greensleeves',
    title: 'Greensleeves',
    composer: 'Melodia tradycyjna (Anglia, XVI w.)',
    level: 4,
    category: 'ludowe',
    bpm: 108,
    timeSig: [3, 4],
    keySig: 0,
    keyName: 'a-moll',
    source: { ref: 'Melodia tradycyjna (Anglia, XVI w.)', license: 'opracowanie własne', changes: 'bas w całych taktach' },
    description: 'Tonacja a-moll z podwyższonymi stopniami Fis i Gis.',
    skills: ['tonacja molowa', 'krzyżyki', 'przedtakt'],
    R: `A4q |
        C5h D5q | E5q. F5e E5q | D5h B4q | G4q. A4e B4q | C5h A4q | A4q. G#4e A4q | B4h G#4q | E4h A4q |
        C5h D5q | E5q. F5e E5q | D5h B4q | G4q. A4e B4q | C5q. B4e A4q | G#4q. F#4e G#4q | A4h.~ | A4h. |
        G5h. | G5q. F#5e E5q | D5h B4q | G4q. A4e B4q | C5h A4q | A4q. G#4e A4q | B4h G#4q | E4h. |
        G5h. | G5q. F#5e E5q | D5h B4q | G4q. A4e B4q | C5q. B4e A4q | G#4q. F#4e G#4q | A4h.~ | A4h |`,
    L: `rq |
        A2h. | C3h. | G2h. | E3h. | A2h. | E3h. | E3h. | A2h. |
        A2h. | C3h. | G2h. | E3h. | A2h. | E3h. | A2h.~ | A2h. |
        C3h. | E3h. | G2h. | E3h. | A2h. | E3h. | E3h. | E3h. |
        C3h. | E3h. | G2h. | E3h. | A2h. | E3h. | A2h.~ | A2h |`,
  },
  {
    id: 'kanon-pachelbel',
    title: 'Kanon (wersja uproszczona)',
    original: 'Kanon D-dur, przeniesiony do C-dur',
    composer: 'Johann Pachelbel',
    level: 4,
    category: 'klasyka',
    bpm: 84,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'J. Pachelbel, Kanon D-dur (ok. 1700)', license: 'opracowanie własne', changes: 'transpozycja do C-dur, temat i jedna wariacja' },
    description: 'Słynny bas ostinato w lewej ręce, a w prawej temat i jedna wariacja w ćwierćnutach.',
    skills: ['ostinato', 'niezależność rąk', 'wariacje'],
    R: `E5h D5h | C5h B4h | A4h G4h | A4h B4h |
        C5h B4h | A4h G4h | F4h E4h | F4h G4h |
        C4q E4q G4q F4q | E4q C4q E4q D4q | C4q A3q C4q G4q | F4q A4q G4q F4q |
        [C4 E4 G4 C5]w |`,
    L: `${rep('C3h G2h | A2h E2h | F2h C3h | F2h G2h |', 3)} C3w |`,
  },

  // ───────────── Poziom 5 ─────────────
  {
    id: 'menuet-g',
    title: 'Menuet G-dur',
    original: 'BWV Anh. 114, z Notatnika Anny Magdaleny Bach',
    composer: 'Christian Petzold (przypisywany J.S. Bachowi)',
    level: 5,
    category: 'klasyka',
    bpm: 112,
    timeSig: [3, 4],
    keySig: 1,
    keyName: 'G-dur',
    source: { ref: 'Notatnik Anny Magdaleny Bach (1725), BWV Anh. 114 — wydanie Bach-Gesellschaft', license: 'domena publiczna', changes: 'bez powtórzeń' },
    description: 'Klasyk każdego ucznia: dwie części po 16 taktów (bez powtórzeń).',
    skills: ['ósemki', 'polifonia', 'G-dur i D-dur'],
    R: `D5q@5 G4e@1 A4e@2 B4e@3 C5e@4 | D5q@5 G4q@1 G4q | E5q@5 C5e@1 D5e@2 E5e@3 F#5e@4 | G5q@5 G4q@1 G4q |
        C5q@4 D5e@5 C5e@4 B4e@3 A4e@2 | B4q@3 C5e@4 B4e@3 A4e@2 G4e@1 | F#4q@2 G4e@1 A4e@2 B4e@3 G4e@1 | A4h.@2 |
        D5q@5 G4e@1 A4e@2 B4e@3 C5e@4 | D5q@5 G4q@1 G4q | E5q@5 C5e@1 D5e@2 E5e@3 F#5e@4 | G5q@5 G4q@1 G4q |
        C5q D5e C5e B4e A4e | B4q C5e B4e A4e G4e | A4q B4e A4e G4e F#4e | G4h. |
        B5q G5e A5e B5e G5e | A5q D5e E5e F#5e D5e | G5q E5e F#5e G5e D5e | C#5q B4e C#5e A4q |
        A4e B4e C#5e D5e E5e F#5e | G5q F#5q E5q | F#5q A4q C#5q | D5h. |
        D5q G4e F#4e G4q | E5q G4e F#4e G4q | D5q C5q B4q | A4e G4e F#4e G4e A4q |
        D4e E4e F#4e G4e A4e B4e | C5q B4q A4q | B4e D5e G4q F#4q | [B3 D4 G4]h. |`,
    L: [
      `[G3 B3 D4]h@5,3,1 A3q@4 | B3h.@3 | C4h.@2 | B3h.@3 | A3h.@4 | G3h.@5 | D4q@1 B3q@3 G3q@5 | D4q@1 D3e@5 C4e@1 B3e@2 A3e@3 |
       B3h A3q | G3q B3q G3q | C4h. | B3q C4e B3e A3e G3e | A3h F#3q | G3h B3q | C4q D4q D3q | G3h G2q |
       G3h. | F#3h. | E3q G3q E3q | A3h A2q | A3h. | B3q D4q C#4q | D4q F#3q A3q | D4q D3q C4q |
       B3h B3q | C4h C4q | B3q A3q G3q | D4h rq | D3h. | E3q G3q F#3q | G3q B2q D3q | G3q D3q G2q |`,
      `${rep('rh. |', 24)} rq D4h | rq E4h | rh. | rh. | rq rq F#3q | rh. | rh. | rh. |`,
    ],
  },
  {
    id: 'preludium-c',
    title: 'Preludium C-dur',
    original: 'Das Wohltemperierte Klavier I, BWV 846',
    composer: 'Johann Sebastian Bach',
    level: 5,
    category: 'klasyka',
    bpm: 66,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'J.S. Bach, Das Wohltemperierte Klavier I (1722), BWV 846 — wydanie Bach-Gesellschaft', license: 'domena publiczna' },
    description: 'Cały utwór zbudowany z jednego wzoru rozłożonych akordów — 35 taktów harmonii.',
    skills: ['szesnastki', 'rozłożone akordy', 'długie dźwięki w lewej ręce'],
    R: PRELUDE.R,
    L: PRELUDE.L,
  },
  {
    id: 'dla-elizy',
    title: 'Dla Elizy',
    original: 'Für Elise, WoO 59 (części A i B)',
    composer: 'Ludwig van Beethoven',
    level: 5,
    category: 'klasyka',
    bpm: 66,
    timeSig: [3, 8],
    keySig: 0,
    keyName: 'a-moll',
    source: { ref: 'L. van Beethoven, Für Elise WoO 59 — wydanie Breitkopf & Härtel (1888)', license: 'domena publiczna', changes: 'części A i B, powtórzenia rozpisane' },
    description: 'Temat i pierwszy epizod, z powtórzeniami zapisanymi w całości.',
    skills: ['szesnastki', 'przekładanie rąk', 'pedał (opcjonalnie)'],
    R: `E5s D#5s | ${ELISE_A_R} A4q E5s D#5s | ${ELISE_A_R} A4e rs B4s C5s D5s |
        ${ELISE_B_R} A4e rs B4s C5s D5s | ${ELISE_B_R} A4e re |`,
    L: `re | ${ELISE_A_L} A2s E3s A3s rs re | ${ELISE_A_L} A2s E3s A3s rs re |
        ${ELISE_B_L} A2s E3s A3s rs re | ${ELISE_B_L} A2s E3s A3s rs |`,
  },
];

/** Wbudowana biblioteka: utwory podstawowe, ludowe i kolędy, klasyka. */
export const SONGS: SongDef[] = [...CORE_SONGS, ...FOLK_SONGS, ...CLASSICAL_SONGS, ...CLASSICS2_SONGS, ...SCHUMANN_SONGS];

export const SONG_MAP = new Map(SONGS.map((s) => [s.id, s]));

/** Utwór wbudowany, z prywatnego pakietu albo zaimportowany przez użytkownika („Moje utwory”). */
export function getSongDef(id: string): SongDef | undefined {
  return SONG_MAP.get(id) ?? getPackSongDef(id) ?? getUserSongDef(id);
}

let difficultyCache: Map<string, number> | null = null;
let levelComplexity: Map<Level, { lo: number; hi: number }> = new Map();

/**
 * Trudność 1–100 spójna z poziomami: każdy poziom zajmuje swój przedział 20 punktów,
 * a w jego obrębie utwory są rozłożone według złożoności wyliczonej z nut.
 * Dla utworów użytkownika i z pakietów złożoność jest normalizowana względem wbudowanych utworów tego samego poziomu.
 */
export function difficultyOf(id: string): number {
  if (!difficultyCache) {
    difficultyCache = new Map();
    levelComplexity = new Map();
    const raw = SONGS.map((d) => ({ d, c: parseSong(d).song.stats.complexity }));
    for (const lvl of [1, 2, 3, 4, 5] as Level[]) {
      const group = raw.filter((x) => x.d.level === lvl);
      const lo = Math.min(...group.map((x) => x.c));
      const hi = Math.max(...group.map((x) => x.c));
      levelComplexity.set(lvl, { lo, hi });
      for (const x of group) {
        const t = hi > lo ? (x.c - lo) / (hi - lo) : 0.5;
        difficultyCache.set(x.d.id, Math.round((lvl - 1) * 20 + 3 + t * 15));
      }
    }
  }
  const builtIn = difficultyCache.get(id);
  if (builtIn !== undefined) return builtIn;

  const def = getPackSongDef(id) ?? getUserSongDef(id);
  if (!def) return 0;
  const complexity = parseSong(def).song.stats.complexity;
  const band = levelComplexity.get(def.level);
  if (!band) return Math.round((def.level - 1) * 20 + 10);
  const t = band.hi > band.lo ? Math.max(0, Math.min(1, (complexity - band.lo) / (band.hi - band.lo))) : 0.5;
  return Math.round((def.level - 1) * 20 + 3 + t * 15);
}
