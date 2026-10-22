import type { SongDef } from '../../music/types';

/** Utwory z „Albumu dla młodzieży” op. 68 Roberta Schumanna (Mutopia Project, CC BY-SA 2.5/3.0). */
export const SCHUMANN_SONGS: SongDef[] = [
  // https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-01-melodie/schumann-op68-01-melodie.ly
  {
    id: 'schumann-68-01',
    title: 'Melodia',
    original: 'Mélodie, op. 68 nr 1 z Albumu dla młodzieży',
    composer: 'Robert Schumann',
    level: 3,
    bpm: 60,
    category: 'klasyka',
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Mutopia Project: schumann-op68-01-melodie.ly (wg Peters, 1848)', url: 'https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-01-melodie/schumann-op68-01-melodie.ly', license: 'CC BY-SA 2.5', changes: 'powtórzenia rozpisane, głos wewnętrzny wydzielony, unisona połączone' },
    R: [
      `E5q D5q C5q B4q |
      A4e C5e B4e D5e C5q G4q |
      G5q F5q E5q C5q |
      B4q [F#4 A4]q G4q rq |
      E5q D5q C5q B4q |
      A4e C5e B4e D5e C5q G4q |
      G5q F5q E5q C5q |
      B4q [F#4 A4]q G4q rq |
      D5q C5q B4q rq |
      F5q E5q D5q rq |
      A5q G5q F5q E5q |
      D5e F5e E5e G5e F5q. re |
      [C5 E5]q D5q C5q B4q |
      A4e C5e B4e D5e C5q G4q |
      A5q G5q [B4 F5]q [C5 E5]q |
      D5e F5e B4e D5e C5q rq |
      D5q C5q B4q rq |
      F5q E5q D5q rq |
      A5q G5q F5q E5q |
      D5e F5e E5e G5e F5q. re |
      [C5 E5]q D5q C5q B4q |
      A4e C5e B4e D5e C5q G4q |
      A5q G5q [B4 F5]q [C5 E5]q |
      D5e F5e B4e D5e C5q rq |`,
      `rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rh A4e C5e B4e D5e |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rh A4e C5e B4e D5e |
      rw |
      rw |
      rw |
      rw |`,
    ],
    L: `C4e G4e F4e G4e E4e G4e C4e E4e |
      F4e D4e G4e F4e E4e F4e E4e D4e |
      E4e G4e D4e G4e C4e G4e E4e G4e |
      D4e G4e C4e D4e B3e D4e G3q |
      C4e G4e F4e G4e E4e G4e C4e E4e |
      F4e D4e G4e F4e E4e F4e E4e D4e |
      E4e G4e D4e G4e C4e G4e E4e G4e |
      D4e G4e C4e D4e B3e D4e G3q |
      F4e G4e E4e G4e D4e G4e F#4e G4e |
      D4e G4e C4e G4e B3e G4e F#4e G4e |
      F4e G4e E4e G4e D4e G4e C4e G4e |
      B3e G4e C4e C#4e D4q G4q |
      C4e G4e F4e G4e E4e G4e C4e E4e |
      F4e D4e G4e F4e E4e F4e E4e C4e |
      F4e C5e E4e C5e D4e G4e C4e G4e |
      F4e A4e G4e F4e E4e G4e C4e E4e |
      F4e G4e E4e G4e D4e G4e F#4e G4e |
      D4e G4e C4e G4e B3e G4e F#4e G4e |
      F4e G4e E4e G4e D4e G4e C4e G4e |
      B3e G4e C4e C#4e D4q G4q |
      C4e G4e F4e G4e E4e G4e C4e E4e |
      F4e D4e G4e F4e E4e F4e E4e C4e |
      F4e C5e E4e C5e D4e G4e C4e G4e |
      F4e A4e G4e F4e E4e G4e C4q |`,
    description: 'Pierwsza miniatura z Albumu dla młodzieży: śpiewna melodia w C-dur z lekkim akompaniamentem i krótkim głosem wewnętrznym.',
    skills: ['legato', 'ósemki', 'dwugłos', 'C-dur'],
  },
  // https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-02-marche-militaire/schumann-op68-02-marche-militaire.ly
  {
    id: 'schumann-68-02',
    title: 'Marsz żołnierski',
    original: 'Marche militaire, op. 68 nr 2 z Albumu dla młodzieży',
    composer: 'Robert Schumann',
    level: 3,
    bpm: 120,
    category: 'klasyka',
    timeSig: [2, 4],
    keySig: 1,
    keyName: 'G-dur',
    source: { ref: 'Mutopia Project: schumann-op68-02-marche-militaire.ly (wg Peters, 1848)', url: 'https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-02-marche-militaire/schumann-op68-02-marche-militaire.ly', license: 'CC BY-SA 2.5', changes: 'powtórzenia rozpisane' },
    R: `[G4 B4]e. [G4 C5]s [G4 D5]e re |
      [G4 E5]e re [G4 D5]e re |
      [F#4 C5]e re [G4 B4]e re |
      [F#4 A4]e re G4e re |
      [G4 B4]e. [G4 C5]s [G4 D5]e re |
      [G4 E5]e re [G4 D5]e re |
      [E5 G5]e re [D5 F#5]e re |
      [C#5 E5]e re D5e re |
      [G4 B4]e. [G4 C5]s [G4 D5]e re |
      [G4 E5]e re [G4 D5]e re |
      [F#4 C5]e re [G4 B4]e re |
      [F#4 A4]e re G4e re |
      [G4 B4]e. [G4 C5]s [G4 D5]e re |
      [G4 E5]e re [G4 D5]e re |
      [E5 G5]e re [D5 F#5]e re |
      [C#5 E5]e re D5e re |
      D4e. E4s F#4q |
      E4q D4q |
      [F#4 E5]e re [G4 D5]e re |
      [A4 C5]e re [G4 B4]e re |
      [D4 F#4 A4]e. E4s F#4q |
      E4q D4q |
      [A4 C5]e re [G4 B4]e re |
      [F#4 A4]e re [G4 B4]e re |
      [G4 B4]e. [G4 C5]s [G4 D5]e re |
      [G4 E5]e re [G4 D5]e re |
      [F#4 C5]e re [G4 B4]e re |
      [F#4 A4]e re G4e re |
      C4e. D4s E4q |
      D4q C4q |
      D4q [A4 D5 F#5]e re |
      [B4 D5 G5]e re rq |
      D4e. E4s F#4q |
      E4q D4q |
      [F#4 E5]e re [G4 D5]e re |
      [A4 C5]e re [G4 B4]e re |
      [D4 F#4 A4]e. E4s F#4q |
      E4q D4q |
      [A4 C5]e re [G4 B4]e re |
      [F#4 A4]e re [G4 B4]e re |
      [G4 B4]e. [G4 C5]s [G4 D5]e re |
      [G4 E5]e re [G4 D5]e re |
      [F#4 C5]e re [G4 B4]e re |
      [F#4 A4]e re G4e re |
      C4e. D4s E4q |
      D4q C4q |
      D4q [A4 D5 F#5]e re |
      [B4 D5 G5]e re rq |`,
    L: `G3e. A3s B3e re |
      C4e re B3e re |
      A3e re G3e re |
      [D3 C4]e re [G3 B3]e re |
      G3e. A3s B3e re |
      C4e re B3e re |
      C#4e re D4e re |
      [A3 G4]e re [D4 F#4]e re |
      G3e. A3s B3e re |
      C4e re B3e re |
      A3e re G3e re |
      [D3 C4]e re [G3 B3]e re |
      G3e. A3s B3e re |
      C4e re B3e re |
      C#4e re D4e re |
      [A3 G4]e re [D4 F#4]e re |
      D3e. E3s F#3q |
      E3q D3q |
      C4e re B3e re |
      [F#3 D4]e re [G3 D4]e re |
      D3e. E3s F#3q |
      E3q D3q |
      [F#3 D4]e re [G3 D4]e re |
      [D3 D4]e re [G3 D4]e re |
      G3e. A3s B3e re |
      C4e re B3e re |
      A3e re G3e re |
      [D3 C4]e re [G3 B3]e re |
      C3e. D3s E3q |
      D3q C3q |
      D3q D4e re |
      G3e re rq |
      D3e. E3s F#3q |
      E3q D3q |
      C4e re B3e re |
      [F#3 D4]e re [G3 D4]e re |
      D3e. E3s F#3q |
      E3q D3q |
      [F#3 D4]e re [G3 D4]e re |
      [D3 D4]e re [G3 D4]e re |
      G3e. A3s B3e re |
      C4e re B3e re |
      A3e re G3e re |
      [D3 C4]e re [G3 B3]e re |
      C3e. D3s E3q |
      D3q C3q |
      D3q D4e re |
      G3e re rq |`,
    description: 'Marsz w G-dur z wyrazistym rytmem punktowanym, akordami i rozpisanymi powtórzeniami.',
    skills: ['rytm marszowy', 'akordy', 'G-dur', 'powtórzenia'],
  },
  // https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-03-chanson-fredonnee/schumann-op68-03-chanson-fredonnee.ly
  {
    id: 'schumann-68-03',
    title: 'Piosenka do nucenia',
    original: 'Chanson fredonnée, op. 68 nr 3 z Albumu dla młodzieży',
    composer: 'Robert Schumann',
    level: 3,
    bpm: 70,
    category: 'klasyka',
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Mutopia Project: schumann-op68-03-chanson-fredonnee.ly (wg Peters, 1848)', url: 'https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-03-chanson-fredonnee/schumann-op68-03-chanson-fredonnee.ly', license: 'CC BY-SA 3.0', changes: 'głos środkowy wydzielony, unisona połączone' },
    R: [
      `E5q D5q C5q D5q |
      E5q F5q G5h |
      F5q G5q E5q F5q |
      D5q F5q C5q D5q |
      E5q D5q C5q D5q |
      E5q F5q G5h |
      F5q G5q E5q F5q |
      D5h C5q rq |
      B4q A4q G4q A4q |
      B4q C5q D5h |
      C5q D5q B4q C5q |
      A4q C5q G4q A4q |
      B4q A4q G4q A4q |
      B4q C5q D5q E5q |
      C5q D5q B4q C5q |
      [F#4 A4]h G4e B4e C5e D5e |
      E5q D5q C5q D5q |
      E5q F5q G5h |
      F5q G5q E5q F5q |
      D5q F5q C5q D5q |
      E5q D5q C5q D5q |
      E5q F5q G5q A5q |
      F5q G5q E5q F5q |
      D5h C5q rq |`,
      `rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      re D4e re D4e re D4e re D4e |
      re G4e re G4e re G4e F#4e G4e |
      re G4e re A4e re G4e re G4e |
      re D4e re D4e re D4e re D4e |
      re D4e re D4e re D4e re D4e |
      re G4e re G4e re G4e re G4e |
      re G4e re F#4e re G4e re G4e |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |`,
    ],
    L: `C4e G4e B3e G4e A3e G4e B3e G4e |
      C4e G4e D4e G4e E4e G4e E4e G4e |
      D4e G4e B3e G4e C4e G4e A3e G4e |
      B3e G4e D4e G4e A3e G4e B3e G4e |
      C4e G4e B3e G4e A3e G4e B3e G4e |
      C4e G4e D4e G4e E4e G4e E4e G4e |
      D4e G4e B3e G4e C4e G4e A3e G4e |
      B3e G4e B3e F4e [C4 E4]q rq |
      G3q F#3q E3q F#3q |
      G3q A3q B3h |
      E3q F#3q G3q E3q |
      F#3q A3q E3q F#3q |
      G3q F#3q E3q F#3q |
      G3q A3q B3q C4q |
      A3q B3q G3q E3q |
      [D3 C4]h [G3 B3]e G3e A3e B3e |
      C4e G4e B3e G4e A3e G4e B3e G4e |
      C4e G4e D4e G4e E4e G4e E4e G4e |
      D4e G4e B3e G4e C4e G4e A3e G4e |
      B3e G4e D4e G4e A3e G4e B3e G4e |
      C4e G4e B3e G4e A3e G4e B3e G4e |
      C4e G4e D4e G4e E4e G4e F4e G4e |
      D4e G4e B3e G4e C4e G4e A3e G4e |
      B3e G4e G3e F4e [C4 E4]q rq |`,
    description: 'Piosenka do nucenia w C-dur: powtarzalna melodia i ruchliwy głos środkowy.',
    skills: ['śpiewna melodia', 'dwugłos', 'ósemki', 'C-dur'],
  },
  // https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-05-petite-piece/schumann-op68-05-petite-piece.ly
  {
    id: 'schumann-68-05',
    title: 'Kawałek',
    original: 'Petite pièce, op. 68 nr 5 z Albumu dla młodzieży',
    composer: 'Robert Schumann',
    level: 4,
    bpm: 68,
    category: 'klasyka',
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Mutopia Project: schumann-op68-05-petite-piece.ly (wg Peters, 1848)', url: 'https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-05-petite-piece/schumann-op68-05-petite-piece.ly', license: 'CC BY-SA 2.5', changes: 'głos basowy wydzielony' },
    R: `rq E5q F5q |
      G5q A5q D5q E5q |
      F5h C5q D5q |
      E5q E5q D5q A4q |
      C5q B4q E5q F5q |
      G5q A5q D5q E5q |
      F5h C5q D5q |
      E5q E5q D5q B4q |
      D5q C5q B4q C5q |
      D5q E5q C5q D5q |
      E5h C5q D5q |
      E5q F5q D5q E5q |
      F5q D5q E5q F5q |
      G5q A5q D5q E5q |
      F5h C5q D5q |
      E5q E5q D5q B4q |
      D5q C5q B4q C5q |
      D5q E5q C5q D5q |
      E5h C5q D5q |
      E5q F5q D5q E5q |
      F5q D5q E5q F5q |
      G5q A5q D5q E5q |
      F5h C5q D5q |
      E5q E5q D5q B4q |
      D5q C5q |`,
    L: [
      `rq C4e G4e D4e G4e |
      E4e G4e F4e G4e B3e G4e C4e G4e |
      D4e G4e D4e G4e A3e G4e B3e G4e |
      C4e G4e C4e G4e D4e F#4e D4e F#4e |
      G3e G4e G3e G4e C4e G4e D4e G4e |
      E4e G4e F4e G4e B3e G4e C4e G4e |
      D4e G4e D4e G4e A3e G4e B3e G4e |
      C4e G4e E4e G4e F3e F4e G3e D4e |
      F4q E4q G3e G4e A3e G4e |
      B3e G4e C4e G4e A3e G4e B3e G4e |
      C4e G4e C4e G4e A3e G4e B3e G4e |
      C4e G4e D4e G4e B3e G4e C4e G4e |
      D4e G4e B3e G4e C4e G4e D4e G4e |
      E4e G4e F4e G4e B3e G4e C#4e G4e |
      D4e G4e D4e G4e A3e G4e B3e G4e |
      C4e G4e E4e G4e F3e F4e G3e D4e |
      F4q E4q G3e G4e A3e G4e |
      B3e G4e C4e G4e A3e G4e B3e G4e |
      C4e G4e C4e G4e A3e G4e B3e G4e |
      C4e G4e D4e G4e B3e G4e C4e G4e |
      D4e G4e B3e G4e C4e G4e D4e G4e |
      E4e G4e F4e G4e B3e G4e C#4e G4e |
      D4e G4e D4e G4e A3e G4e B3e G4e |
      C4e G4e E4e G4e F3e F4e G3e D4e |
      F4q E4q |`,
      `rh. |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      C4h rh |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      C4h rh |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      C4h |`,
    ],
    description: 'Krótki kawałek w C-dur z przedtaktem, biegnącym basem i zmianami faktury.',
    skills: ['przedtakt', 'szesnastki', 'biegnący bas', 'C-dur'],
  },
  // https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-06-pauvre-orpheline/schumann-op68-06-pauvre-orpheline.ly
  {
    id: 'schumann-68-06',
    title: 'Biedna sierotka',
    original: 'Pauvre orpheline, op. 68 nr 6 z Albumu dla młodzieży',
    composer: 'Robert Schumann',
    level: 4,
    bpm: 40,
    category: 'klasyka',
    timeSig: [2, 4],
    keySig: 0,
    keyName: 'a-moll',
    source: { ref: 'Mutopia Project: schumann-op68-06-pauvre-orpheline.ly (wg Peters, 1848)', url: 'https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-06-pauvre-orpheline/schumann-op68-06-pauvre-orpheline.ly', license: 'CC BY-SA 2.5', changes: 'powtórzenia rozpisane, dwugłos wydzielony, dwie 32-ki zapisane jako szesnastki, unisona połączone' },
    R: [
      `A4s B4s |
      [A4 C5]e [G#4 B4]e A4e A4s B4s |
      [A4 C5]e [B4 D5]e [C5 E5]e E5s F5s |
      [E5 G5]q [D5 F5]q |
      B4q. A4s B4s |
      [A4 C5]e [G#4 B4]e A4e A4s B4s |
      [A4 C5]e [B4 D5]e [C5 E5]e E5s F5s |
      [E5 G5]q [D5 F5]q |
      B4e. C5s re [E4 G#4]s [E4 A4]s |
      [E4 B4]e [E4 C5]e [E4 D5]e F5e |
      E5e [E4 C5]e [E4 B4]e [E4 G#4]s [E4 A4]s |
      [E4 B4]e [E4 C5]e [E4 D5]e [A4 F5]e |
      [G#4 B4]q. [E4 A4]s [G#4 B4]s |
      [A4 C5]e [G#4 B4]e A4e A4s B4s |
      [A4 C5]e [B4 D5]e [C5 E5]e E5s F5s |
      [E5 G5]q [D5 F5]q |
      B4q. A4s B4s |
      [A4 C5]e [G#4 B4]e A4e A4s B4s |
      [A4 C5]e [B4 D5]e [C5 E5]e E5s F5s |
      [E5 G5]q [D5 F5]q |
      B4e. C5s re [E4 G#4]s [E4 A4]s |
      [E4 B4]e [E4 C5]e [E4 D5]e F5e |
      E5e [E4 C5]e [E4 B4]e [E4 G#4]s [E4 A4]s |
      [E4 B4]e [E4 C5]e [E4 D5]e [A4 F5]e |
      [G#4 B4]q. [E4 A4]s [G#4 B4]s |
      [A4 C5]e [G#4 B4]e A4e A4s B4s |
      [A4 C5]e [B4 D5]e [C5 E5]e E5s F5s |
      [E5 G5]q [D5 F5]q |
      B4q. A4s B4s |
      [A4 C5]e [G#4 B4]e A4e A4s B4s |
      [A4 C5]e [B4 D5]e [C5 E5]e E5s F5s |
      [E5 G5]q [D5 F5]q |
      B4e. C5s re |`,
      `re |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      G#4q A4e re |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      G#4q A4e re |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      G#4q A4e |`,
    ],
    L: [
      `re |
      [A3 E4]e [E3 D4]e [A3 C4]e re |
      [A3 E4]e [G3 G4]e [C4 G4]e re |
      C5q B4e. A4s |
      G#4q. re |
      [A3 E4]e [E3 D4]e [A3 C4]e re |
      [A3 E4]e [G3 G4]e [C4 G4]e re |
      C5q B4e. A4s |
      re. D4s C4e E3s F#3s |
      G#3e A3e B3e [D4 E4]e |
      [C4 E4]e [A3 C4]e [G#3 B3]e E3s F#3s |
      G#3e A3e B3e E4e |
      rh |
      A3e [E3 D4]e [A3 C4]e re |
      [A3 E4]e [G3 G4]e [C4 G4]e re |
      C5q B4e. A4s |
      G#4q. re |
      [A3 E4]e [E3 D4]e [A3 C4]e re |
      [A3 E4]e [G3 G4]e [C4 G4]e re |
      C5q B4e. A4s |
      re. D4s C4e E3s F#3s |
      G#3e A3e B3e [D4 E4]e |
      [C4 E4]e [A3 C4]e [G#3 B3]e E3s F#3s |
      G#3e A3e B3e E4e |
      rh |
      A3e [E3 D4]e [A3 C4]e re |
      [A3 E4]e [G3 G4]e [C4 G4]e re |
      C5q B4e. A4s |
      G#4q. re |
      [A3 E4]e [E3 D4]e [A3 C4]e re |
      [A3 E4]e [G3 G4]e [C4 G4]e re |
      C5q B4e. A4s |
      re. D4s C4e |`,
      `re |
      rh |
      rh |
      C4q D4q |
      E4q. re |
      rh |
      rh |
      C4q D4q |
      E4q A3e re |
      rh |
      rh |
      rq. C4s D4s |
      E4q~ E4s D4s C4s B3s |
      rh |
      rh |
      C4q D4q |
      E4q. re |
      rh |
      rh |
      C4q D4q |
      E4q A3e re |
      rh |
      rh |
      rq. C4s D4s |
      E4q~ E4s D4s C4s B3s |
      rh |
      rh |
      C4q D4q |
      E4q. re |
      rh |
      rh |
      C4q D4q |
      E4q A3e |`,
    ],
    description: 'Smutna, prosta pieśń w a-moll z opadającą melodią i zmianami tempa.',
    skills: ['a-moll', 'legato', 'zmiany tempa', 'dwugłos'],
  },
  // https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-09-chanson-populaire/schumann-op68-09-chanson-populaire.ly
  {
    id: 'schumann-68-09',
    title: 'Piosenka ludowa',
    original: 'Chanson populaire, op. 68 nr 9 z Albumu dla młodzieży',
    composer: 'Robert Schumann',
    level: 4,
    bpm: 60,
    category: 'klasyka',
    timeSig: [4, 4],
    keySig: -1,
    keyName: 'd-moll',
    source: { ref: 'Mutopia Project: schumann-op68-09-chanson-populaire.ly (wg Peters, 1848)', url: 'https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-09-chanson-populaire/schumann-op68-09-chanson-populaire.ly', license: 'CC BY-SA 2.5', changes: 'ozdobniki pominięte, 32-ki zapisane jako szesnastki, unisona połączone' },
    R: [
      `A4q D5q E5h |
      F5q G5q E5h |
      A5q [C#5 G5]q [G4 E5]q [F4 D5]q |
      [G4 Bb4]q [D4 G4]q [E4 A4]h |
      A4q D5q E5h |
      F5q G5q E5h |
      A5q [C#5 G5]q [G4 E5]q [F4 D5]q |
      [Bb4 D5 E5]q [A4 C#5 F5]q [A4 D5]h |
      A5s F#5s D5e D5q E5h |
      A5s F#5s D5e D5q rh |
      D6s B5s G5e F#5s A5s D6e B5s G5s E5e D5s F#5s A5e |
      G5s E5s B4e D5e E5s F#5s E5e C#5e A4q |
      A5s F#5s D5e D5q E5h |
      A5s F#5s D5e D5q rh |
      D6s B5s G5e F#5s A5s D6e B5s G5s E5e D5s F#5s A5e |
      G5s E5s B4e D5e E5s F#5s E5e C#5e A4q |
      rq [F4 A4 D5]q [A4 C#5]h |
      rq [Bb4 E5]q [A4 C#5]h |
      rq C#5q D5q F5q |
      [D5 G5]q [D5 Bb5]q [C#5 A5]h |
      A4q [F4 A4 D5]q [A4 C#5 E5]h |
      [A4 D5 F5]q [Bb4 D5 G5]q [A4 C#5 E5]h |
      A5q [A4 C#5 G5]q [A4 D5 F5]q [A4 D5]q |
      [Bb4 D5 E5]q [A4 C#5 F5]q [A4 D5]h |`,
      `rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rq. E5s F#5s re C#5e rq |
      rq. E5s F#5s E5h |
      rw |
      rw |
      rq. E5s F#5s re C#5e rq |
      rq. E5s F#5s E5h |
      rw |
      rw |
      rw |
      rw |
      rq A4h A4q |
      rw |
      rw |
      rw |
      rw |
      rw |`,
    ],
    L: [
      `rq [D4 F4]e re rq [C#4 E4 A4]e re |
      [D4 F4 A4]e re [Bb3 D4 G4]e re rq [A3 C#4 E4]e re |
      F4q E4q [A3 C#4]q [Bb3 D4]q |
      [G3 D4]q Bb3q [A3 C#4]h |
      rq [D4 F4]e re rq [C#4 E4 A4]e re |
      [D4 F4 A4]e re [Bb3 D4 G4]e re rq [A3 C#4 E4]e re |
      F4q E4q [A3 C#4]q [Bb3 D4]q |
      G3q A3q [D4 F4]h |
      rq [D4 F#4 A4]e re rq [C#4 E4 A4]q |
      rq [D4 F#4 A4]e re rq [C#4 E4 A4]e re |
      [G4 B4]q [F#4 A4]q [E4 G4 C#5]q [F#4 A4]q |
      [G3 E4 G4]q [G#3 D4 F#4]q [A3 C#4 E4]h |
      rq [D4 F#4 A4]e re rq [C#4 E4 A4]q |
      rq [D4 F#4 A4]e re rq [C#4 E4 A4]e re |
      [G4 B4]q [F#4 A4]q [E4 G4 C#5]q [F#4 A4]q |
      [G3 E4 G4]q [G#3 D4 F#4]q [A3 C#4 E4]h |
      A3q [A3 D4]q [A3 E4]h |
      F4q [G3 G4]q [A3 E4]h |
      A4q G4q F4q D4q |
      Bb3q G3q A3h |
      A3q [A3 D4]q [A3 C#4 E4]h~ |
      [A3 D4 F4]q [G3 D4 G4]q [A3 C#4 E4]h |
      A4q [A3 E4 G4]q [D4 F4]q F4q |
      [G3 D4 E4]q [A3 C#4 F4]q [D4 F4]h |`,
      `rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      D4h rh |
      rw |
      rw |
      rw |
      D4h rh |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |`,
    ],
    description: 'Ludowa piosenka w d-moll z ozdobnikami i żywszą częścią środkową.',
    skills: ['d-moll', 'ozdobniki', 'szesnastki', 'część środkowa'],
  },
  // https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-10-gai-laboureur/schumann-op68-10-gai-laboureur.ly
  {
    id: 'schumann-68-10',
    title: 'Wesoły rolnik',
    original: 'Le gai laboureur, op. 68 nr 10 z Albumu dla młodzieży',
    composer: 'Robert Schumann',
    level: 4,
    bpm: 100,
    category: 'klasyka',
    timeSig: [4, 4],
    keySig: -1,
    keyName: 'F-dur',
    source: { ref: 'Mutopia Project: schumann-op68-10-gai-laboureur.ly (wg Peters, 1848)', url: 'https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-10-gai-laboureur/schumann-op68-10-gai-laboureur.ly', license: 'CC BY-SA 2.5', changes: 'dwugłos wydzielony, unisona połączone; pierwszy dźwięk basu w przedtaktu jako ósemka' },
    R: [
      `re |
      re [C4 F4 A4]e [C4 F4 A4]e re re [F4 A4 C5]e [F4 A4 C5]e re |
      re [F4 Bb4 D5]e [Bb4 D5]e re re [F4 A4 C5]e [F4 A4 C5]e re |
      re [Bb3 C4 E4]e [Bb3 C4 E4]q re [C4 F4 A4]e [C4 F4 A4]q |
      re [C4 G4]e re [F4 G4 B4]e re [E4 G4 C5]e [E4 G4 C5]q |
      re [C4 F4 A4]e [C4 F4 A4]e re re [F4 A4 C5]e [F4 A4 C5]e re |
      re [F4 Bb4 D5]e [Bb4 D5]e re re [F4 A4 C5]e [F4 A4 C5]e re |
      re [E4 Bb4 C5]e [E4 Bb4 C5]q re [C4 F4 A4]e [C4 F4 A4]q |
      re [C4 G4]e re [F4 G4 B4]e re [E4 G4 C5]e [E4 G4 C5]e C4e |
      Bb4q. A4e G4q. C4e |
      Bb4e A4e G4e F4e G4q. C4e |
      F4q. A4e C5q. F4e |
      Bb4e D5e F5e D5e C5q. re |
      re [E4 Bb4 C5]e [E4 Bb4 C5]q re [C4 F4 A4]e [C4 F4 A4]e [C4 F4 A4]e |
      re [D4 G4]e re [Bb3 C4]e re [A3 C4 F4]e [A3 C4 F4]e C4e |
      Bb4q. A4e G4q. C4e |
      Bb4e A4e G4e F4e G4q. C4e |
      F4q. A4e C5q. F4e |
      Bb4e D5e F5e D5e C5q. re |
      re [E4 Bb4 C5]e [E4 Bb4 C5]q re [C4 F4 A4]e [C4 F4 A4]e [C4 F4 A4]e |
      re [D4 G4]e re [Bb3 C4]e re [A3 C4 F4]e [A3 C4 F4]e re |`,
      `re |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      re [C4 E4]e [C4 E4]e re re [Bb3 C4]e [Bb3 C4]e re |
      re C4e C4e B3e re C4e C4e re |
      re [A3 C4]e [A3 C4]e re re [F4 A4]e [F4 A4]e re |
      re [F4 Bb4]e re [F4 Bb4]e re [F4 A4]e [F4 A4]e re |
      rw |
      rw |
      re [C4 E4]e [C4 E4]e re re [Bb3 C4]e [Bb3 C4]e re |
      re C4e C4e B3e re C4e C4e re |
      re [A3 C4]e [A3 C4]e re re [F4 A4]e [F4 A4]e re |
      re [F4 Bb4]e re [F4 Bb4]e re [F4 A4]e [F4 A4]e re |
      rw |
      rw |`,
    ],
    L: [
      `C3e |
      F3q. A3e C4q. F3e |
      Bb3e D4e F4e D4e C4q. A3e |
      Bb3e G3e C3e re A3e F3e C3e A3e |
      E3q D3q C3q re C3e |
      F3q. A3e C4q. F3e |
      Bb3e D4e F4e D4e C4q. A3e |
      Bb3e G3e C3e Bb3e A3e F3e C3e A3e |
      E3q D3q C3q re C3e |
      G3q. F3e E3q. C3e |
      G3e F3e E3e D3e E3q. C3e |
      F3q. A3e C4q. F3e |
      Bb3e D4e F4e D4e C4q. A3e |
      Bb3e G3e C3e Bb3e A3e F3e C3e A3e |
      G3q E3q F3q re C3e |
      G3q. F3e E3q. C3e |
      G3e F3e E3e D3e E3q. C3e |
      F3q. A3e C4q. F3e |
      Bb3e D4e F4e D4e C4q. A3e |
      Bb3e G3e C3e Bb3e A3e F3e C3e A3e |
      G3q E3q F3q rq |`,
      `re |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      rw |
      Bb2q C3q rh |
      rw |
      rw |
      rw |
      rw |
      rw |
      Bb2q C3q rh |`,
    ],
    description: 'Wesoły obrazek wiejski w F-dur z rytmicznym basem, akordami i przedtaktem.',
    skills: ['F-dur', 'akordy', 'przedtakt', 'ósemki'],
  },
  // https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-14-petite-etude/schumann-op68-14-petite-etude.ly
  {
    id: 'schumann-68-14',
    title: 'Mała etiuda',
    original: 'Petite étude, op. 68 nr 14 z Albumu dla młodzieży',
    composer: 'Robert Schumann',
    level: 5,
    bpm: 160,
    category: 'klasyka',
    timeSig: [6, 8],
    keySig: 1,
    keyName: 'G-dur',
    source: { ref: 'Mutopia Project: schumann-op68-14-petite-etude.ly (wg Peters, 1848)', url: 'https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-14-petite-etude/schumann-op68-14-petite-etude.ly', license: 'CC BY-SA 2.5', changes: 'powtórzenia rozpisane, ręce rozdzielone według pięciolinii, głosy na pięciolinii połączone w akordy' },
    R: `G3e B3e D4e B4e G4e D4e |
      rq. C5e G4e E4e |
      rq. E5e C5e A4e |
      rq. D5e B4e G4e |
      rq. G5e D5e B4e |
      B3e D#4e G4e D#5e B4e G4e |
      C4e E4e G4e E5e C5e G4e |
      B3e C4e E4e C5e G4e E4e |
      rq. A4e E4e C4e |
      rq. A4e E4e C4e |
      rq. C5e A4e D4e |
      rq. B4e F4e D4e |
      rq. A4e E4e C4e |
      rq. E4e A3e G3e |
      rq. A4e D4e C4e |
      rq. D4e F#4e A#4e |
      rq. B4e G4e D4e |
      rq. C5e G4e E4e |
      rq. E5e C5e A4e |
      rq. D5e B4e G4e |
      rq. G5e D5e B4e |
      B3e D#4e G4e D#5e B4e G4e |
      C4e E4e G4e E5e C5e G4e |
      B3e C4e E4e C5e G4e E4e |
      rq. A4e E4e C4e |
      rq. A4e E4e C4e |
      rq. C5e A4e D4e |
      rq. B4e F4e D4e |
      rq. A4e E4e C4e |
      rq. E4e A3e G3e |
      rq. A4e D4e C4e |
      rq. A4e D4e C4e |
      rq. A4e D4e C4e |
      rq. G4e D4e C4e |
      rq. F#4e D4e C4e |
      rq. E4e C4e G3e |
      rq. C5e D4e C4e |
      rq. G#4e D4e B3e |
      rq. A4e D4e C4e |
      rq. B4e G4e F4e |
      C4e E4e G4e E5e C5e G4e |
      C4e Eb4e F#4e A4e F#4e Eb4e |
      B3e D4e G4e D5e B4e G4e |
      Bb3e C#4e E4e G4e E4e C#4e |
      rq. F#4e D4e C4e |
      rq. G4e D4e C4e |
      rq. A4e D4e C4e |
      G4q. A4q. |
      rq. B4e G4e D4e |
      rq. C5e G4e E4e |
      rq. E5e C5e A4e |
      rq. D5e B4e G4e |
      rq. G5e D5e B4e |
      B3e D#4e G4e D#5e B4e G4e |
      C4e E4e G4e E5e C5e G4e |
      rq. B4e G#4e D4e |
      rq. C5e A4e E4e |
      rq. G#4e E4e D4e |
      rq. A4e E4e C4e |
      rq. E4e A3e G3e |
      rq. A4e D4e C4e |
      rq. B4e D4e C4e |
      rq. G4e D4e B3e |
      rh. |
      rq. A4e D4e C4e |
      rq. G4e D4e C4e |
      rq. F#4e D4e C4e |
      rq. E4e C4e G3e |
      rq. C5e D4e C4e |
      rq. G#4e D4e B3e |
      rq. A4e D4e C4e |
      rq. B4e G4e F4e |
      C4e E4e G4e E5e C5e G4e |
      C4e Eb4e F#4e A4e F#4e Eb4e |
      B3e D4e G4e D5e B4e G4e |
      Bb3e C#4e E4e G4e E4e C#4e |
      rq. F#4e D4e C4e |
      rq. G4e D4e C4e |
      rq. A4e D4e C4e |
      G4q. A4q. |
      rq. B4e G4e D4e |
      rq. C5e G4e E4e |
      rq. E5e C5e A4e |
      rq. D5e B4e G4e |
      rq. G5e D5e B4e |
      B3e D#4e G4e D#5e B4e G4e |
      C4e E4e G4e E5e C5e G4e |
      rq. B4e G#4e D4e |
      rq. C5e A4e E4e |
      rq. G#4e E4e D4e |
      rq. A4e E4e C4e |
      rq. E4e A3e G3e |
      rq. A4e D4e C4e |
      rq. B4e D4e C4e |
      rq. G4e D4e B3e |
      rh. |`,
    L: `rh. |
      G3e C4e E4e rq. |
      G3e C4e F#4e rq. |
      G3e B3e G4e rq. |
      G3e B3e G4e rq. |
      rh. |
      rh. |
      rh. |
      A3e C4e E4e rq. |
      G3e C4e E4e rq. |
      F#3e A3e D4e rq. |
      G#3e B3e D4e rq. |
      A3e C4e E4e rq. |
      C3e G3e A3e rq. |
      D3e F#3e A3e rq. |
      D3e F#3e A#3e rq. |
      G3e B3e D4e rq. |
      G3e C4e E4e rq. |
      G3e C4e F#4e rq. |
      G3e B3e G4e rq. |
      G3e B3e G4e rq. |
      rh. |
      rh. |
      rh. |
      A3e C4e E4e rq. |
      G3e C4e E4e rq. |
      F#3e A3e D4e rq. |
      G#3e B3e D4e rq. |
      A3e C4e E4e rq. |
      C3e G3e A3e rq. |
      D3e G3e A3e rq. |
      D3e F#3e A3e rq. |
      D3e F#3e C4e rq. |
      D3e E3e C4e rq. |
      D3e A3e C4e rq. |
      D3e G3e C4e rq. |
      D3e F#3e C4e rq. |
      D3e E#3e B3e rq. |
      D3e F#3e C4e rq. |
      D3e F3e B3e rq. |
      rh. |
      rh. |
      rh. |
      rh. |
      A3e C4e D4e rq. |
      G3e C4e D4e rq. |
      F#3e C4e D4e rq. |
      E3q. F#3q. |
      G3e B3e D4e rq. |
      G3e C4e E4e rq. |
      G3e C4e F#4e rq. |
      G3e B3e G4e rq. |
      G3e B3e G4e rq. |
      rh. |
      rh. |
      B3e D4e E4e rq. |
      A3e C4e E4e rq. |
      B3e D4e E4e rq. |
      C3e E3e A3e rq. |
      C#3e G3e A3e rq. |
      D3e G3e C4e rq. |
      D3e F#3e C4e rq. |
      G3e B3e D4e rq. |
      G2e re re rq re |
      D3e F#3e C4e rq. |
      D3e E3e C4e rq. |
      D3e A3e C4e rq. |
      D3e G3e C4e rq. |
      D3e F#3e C4e rq. |
      D3e E#3e B3e rq. |
      D3e F#3e C4e rq. |
      D3e F3e B3e rq. |
      rh. |
      rh. |
      rh. |
      rh. |
      A3e C4e D4e rq. |
      G3e C4e D4e rq. |
      F#3e C4e D4e rq. |
      E3q. F#3q. |
      G3e B3e D4e rq. |
      G3e C4e E4e rq. |
      G3e C4e F#4e rq. |
      G3e B3e G4e rq. |
      G3e B3e G4e rq. |
      rh. |
      rh. |
      B3e D4e E4e rq. |
      A3e C4e E4e rq. |
      B3e D4e E4e rq. |
      C3e E3e A3e rq. |
      C#3e G3e A3e rq. |
      D3e G3e C4e rq. |
      D3e F#3e C4e rq. |
      G3e B3e D4e rq. |
      G2e re re rq re |`,
    description: 'Etiuda w G-dur w rytmie 6/8: powtarzane figury i równa praca obu rąk.',
    skills: ['6/8', 'G-dur', 'etiuda', 'obie ręce'],
  },
  // https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-16-premier-chagrin/schumann-op68-16-premier-chagrin.ly
  {
    id: 'schumann-68-16',
    title: 'Pierwsza strata',
    original: 'Premier chagrin, op. 68 nr 16 z Albumu dla młodzieży',
    composer: 'Robert Schumann',
    level: 4,
    bpm: 74,
    category: 'klasyka',
    timeSig: [2, 4],
    keySig: 1,
    keyName: 'e-moll',
    source: { ref: 'Mutopia Project: schumann-op68-16-premier-chagrin.ly (wg Peters, 1848)', url: 'https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-16-premier-chagrin/schumann-op68-16-premier-chagrin.ly', license: 'CC BY-SA 2.5', changes: 'powtórzenia rozpisane, dwugłos wydzielony, unisona połączone' },
    R: [
      `G5e |
      F#5e E5e D#5e E5e |
      B4q. E5e |
      C5q. E5e |
      B4q. B4e |
      C5e C5e B4e A4e |
      G4e G4e F#4e E4e |
      D#4q. E4e |
      [D#4 F#4]q. G5e |
      F#5e E5e D#5e E5e |
      B4q. E5e |
      C5q. E5e |
      B4q. B4e |
      C5e C5e B4e A4e |
      G4e G4e F#4e E4e |
      D#4q. F#4e |
      E4q re E5e |
      D5e C5e B4e C5e |
      A4e [F4 B4]e [E4 C5]e E5e |
      D5e C5e B4e C5e |
      E4e [D#4 F#4]e [E4 G4]e re |
      rq rq |
      rh |
      rh |
      rq. G5e |
      F#5e E5e D#5e E5e |
      B4q. E5e |
      C5q. E5e |
      B4q. E4e |
      [E4 D5]e [E4 C5]e re E4e |
      [D#4 C5]e [E4 B4]e [C4 F#4 A4]e [C#4 E4 G4]e |
      [B3 E4 G4]q [A3 B3 D#4 F#4]q |
      [G3 B3 E4]q re E5e |
      D5e C5e B4e C5e |
      A4e [F4 B4]e [E4 C5]e E5e |
      D5e C5e B4e C5e |
      E4e [D#4 F#4]e [E4 G4]e re |
      rq rq |
      rh |
      rh |
      rq. G5e |
      F#5e E5e D#5e E5e |
      B4q. E5e |
      C5q. E5e |
      B4q. E4e |
      [E4 D5]e [E4 C5]e re E4e |
      [D#4 C5]e [E4 B4]e [C4 F#4 A4]e [C#4 E4 G4]e |
      [B3 E4 G4]q [A3 B3 D#4 F#4]q |
      [G3 B3 E4]q re |`,
      `re |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rq. G5e |
      F#5e E5e D#5e E5e |
      D5e C5e B4e C5e |
      B4e A4e G4e A4e |
      G4h |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rq. G5e |
      F#5e E5e D#5e E5e |
      D5e C5e B4e C5e |
      B4e A4e G4e A4e |
      G4h |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rq. |`,
    ],
    L: [
      `re |
      rh |
      re G4q. |
      re A4q. |
      re G4q. |
      re F#4e D#4e F#4e |
      re E4e A3e A#3e |
      re A#3e B3q~ |
      B3e B3e B2e re |
      rh |
      re G4q. |
      re A4q. |
      re G4q. |
      re F#4e D#4e F#4e |
      re E4e A3e A#3e |
      re A#3e B3e A3e |
      [E3 G3]e E3e E2e re |
      rq re E4e |
      F4e D4e C4e re |
      rq re A3e |
      C4e A3e E3e G4e |
      F#4e E4e D#4e E4e |
      rq. G4e |
      F#4e E4e D#4e E4e |
      D4e C4e re D#4e |
      rh |
      re G4q. |
      re A4q. |
      re G4q re |
      [G#3 B3]e [A3 C4]e re E3e |
      [F#3 A3]e [G3 B3]e A2e A#2e |
      B2q B2q~ |
      B2e E3e E2e re |
      rq re E4e |
      F4e D4e C4e re |
      rq re A3e |
      C4e A3e E3e G4e |
      F#4e E4e D#4e E4e |
      rq. G4e |
      F#4e E4e D#4e E4e |
      D4e C4e re D#4e |
      rh |
      re G4q. |
      re A4q. |
      re G4q re |
      [G#3 B3]e [A3 C4]e re E3e |
      [F#3 A3]e [G3 B3]e A2e A#2e |
      B2q B2q~ |
      B2e E3e E2e |`,
      `re |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      C4h |
      B3h |
      A3h~ |
      A3q B3q |
      E4h |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      C4h |
      B3h |
      A3h~ |
      A3q B3q |
      E4h |
      rh |
      rh |
      rh |
      rh |
      rh |
      rh |
      rq. |`,
    ],
    description: 'Pierwsza strata: liryczna miniatura w e-moll z dwugłosem i zmianą tempa.',
    skills: ['e-moll', 'legato', 'dwugłos', 'zmiana tempa'],
  },
];
