import type { SongDef } from '../../music/types';

/** Klasyka z domeny publicznej i CC BY-SA 3.0 (poziomy 3–4), przepisana z plików LilyPond z Mutopia Project. */
export const CLASSICS2_SONGS: SongDef[] = [
  {
    id: 'preludium-h-moll',
    title: 'Preludium h-moll',
    original: 'op. 28 nr 6',
    composer: 'Fryderyk Chopin',
    level: 4,
    bpm: 45,
    category: 'klasyka',
    timeSig: [3, 4],
    keySig: 2,
    keyName: 'h-moll',
    source: { ref: 'Mutopia Project: chopin_prelude_op28_no6.ly (wg Edition Peters)', url: 'https://www.mutopiaproject.org/ftp/ChopinFF/O28/Chop-28-6/Chop-28-6-lys.zip', license: 'domena publiczna', changes: 'melodia w lewej ręce; górny głos repetycyjny prawej ręki pominięty (zostają akordy), przednutki pominięte, pedał nie jest oceniany' },
    R: `      [D4 F#4]q F#4q F#4q | [D4 F#4]q [D4 F#4]q [D4 F#4]q | [D4 F#4]e. rs B4q B4q | [F#4 B4]q [F#4 B4]q [F#4 B4]q |
      [G4 B4]q B4q B4q | [G#4 B4]q [G#4 B4]q G4q | [G4 A#4]e [G4 B4]e [G4 A#4]e [F#4 C#5]e [F#4 B4]e F#4e | rh. |
      [D4 F#4]q F#4q F#4q | [D4 F#4]q [D4 F#4]q [D4 F#4]q | [D4 G4]q G4q G4q | G4q [E4 G4]q [E4 G4]q |
      [E4 G4]q G4q [E4 G4]q | G4q G4q G4q | [C#4 G4]q [C#4 F#4]q [D4 F#4]q | [C#4 G4]q [C#4 G4]q [D4 G4]q |
      [D4 G4]q [C#4 F#4]q [C#4 E4]q | [C#4 E4]q [B3 D4]q [D4 G4]q | [C#4 G4]q [C#4 G4]q [D4 F#4]q |
      [C#4 G4]q [C#4 G4]q [D4 G4]q | [D4 G4]q [C#4 F#4]q [C#4 F#4]q | [D4 F#4]q [D4 F#4]q [D4 F#4]q | D4q rh |
      D4q D4q D4q | D4q rq D4q | D4q rh |`,
    L: `      B2s D3s F#3s B3s D4q C#4e. D4s | B3q. F#3e D3e C#3e | B2s F#3s B3s D4s F#4q E4e. F#4s | D4q. B3e F#3e D3e |
      G2s D3s B3s D4s G4q F#4q | F#4q E#4q E4e D4e | C#4e D4e C#4e A#3e B3e D3e | E3e E#3e F#3q D3e C#3e |
      B2s D3s F#3s B3s D4q C#4e. D4s | B3q. F#3e D3e B2e | G2s D3s G3s B3s D4q E4e F4e | E4q re C4e G3e C3e |
      C2s G2s E3s G3s E4q C2s G2s E3s G3s | E4h rq | E3q. F#3e E3s D3s C#3s B2s | E3q. F#3e E3s D3s C#3s B2s |
      A2s G2s D2s E2s F#2h | G2h G3q | E3q. F#3e E3s D3s C#3s B2s | E3q. F#3e E3s D3s C#3s B2s |
      A2s G2s D2s E2s F#2h | B1h.~ | B1s B2s F#3s B3s D4q C#4e. D4s | B3q. F#3e D3e C#3e | B2h.~ | B2q rh |`,
    description: 'Preludium h-moll z melodią w lewej ręce i akordowym akompaniamentem prawej; 26 taktów w tempie Assai Lento.',
    skills: ['melodia w lewej ręce', 'akordy w prawej ręce', 'h-moll', 'legato'],
  },
  {
    id: 'burgmuller-pastoralna',
    title: 'Pastorałka',
    original: 'La pastorale, op. 100 nr 3',
    composer: 'Friedrich Burgmüller',
    level: 3,
    bpm: 100,
    category: 'klasyka',
    timeSig: [6, 8],
    keySig: 1,
    keyName: 'G-dur',
    source: { ref: 'Mutopia Project: 25EF-03.ly (wg Collection Litolff, XIX w.)', url: 'https://www.mutopiaproject.org/ftp/BurgmullerJFF/O100/25EF-03/25EF-03.ly', license: 'domena publiczna', changes: 'powtórzenia rozpisane, także w lewej ręce, która w źródle nie ma własnych znaków powtórzenia; przednutki pominięte' },
    R: `      G4e B4e C5e D5e B4e E5e | D5e G5e E5e D5e B4e C5e | D5q. B4e D5e E5e | D5q. G5e D5e B4e | A4q. C5e A4e B4e |
      G4q. G4e B4e C5e | D5q. B4e D5e E5e | D5q. D5e B4e G5e | F#5q. E5e F#5e E5e | D5q. D6q re | D5q. B4e D5e E5e |
      D5q. G5e D5e B4e | A4q. C5e A4e B4e | G4q. G4e B4e C5e | D5q. B4e D5e E5e | D5q. D5e B4e G5e |
      F#5q. E5e F#5e E5e | D5q. D6q re | A5q. C5e E5e D5e | B4q. D5e C#5e D5e | A5q. C5e E5e D5e |
      B4q. D5e E5e D5e | C#5h. | D5e Eb5e Eb5e Eb5e D5e C5e | B4e C5e D5e F#5e E5e C5e | B4q. A4e D5e D5e |
      D5q. B4e D5e E5e | D5q. G5e D5e B4e | A4q. C5e A4e B4e | G4q. G4e B4e C5e | D5q. B4e D5e E5e |
      D5q. C5e E5e G5e | G5e D5e B4e B4q A4e | G4q. A4e E4e F#4e | G4q. A4e E4e F#4e | G4e B4e D5e G5e B5e D6e |
      G6q rh |`,
    L: [
      `rh. | rh. | [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]q. | [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]q. |
      [G3 C4 D4]e [G3 C4 D4]e [G3 C4 D4]e [G3 C4 D4]q. | [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]q. |
      [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]q. | [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]q. |
      A3e A4e A4e G4e A4e G4e | F#4e A4e F#4e D4q re | [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]q. |
      [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]q. | [G3 C4 D4]e [G3 C4 D4]e [G3 C4 D4]e [G3 C4 D4]q. |
      [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]q. | [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]q. |
      [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]q. | A3e A4e A4e G4e A4e G4e | F#4e A4e F#4e D4q re | [F#3 C4]h. |
      [G3 B3]h. | [F#3 C4]h. | [G3 B3]h. | re Bb4e Bb4e Bb4e A4e G4e | F#4h. | G4q. [C4 E4]q. | re G4e G4e F#4q re |
      [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]q. | [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]q. |
      [G3 C4 D4]e [G3 C4 D4]e [G3 C4 D4]e [G3 C4 D4]q. | [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]q. |
      [F3 G3 B3 D4]e [F3 G3 B3 D4]e [F3 G3 B3 D4]e [F3 G3 B3 D4]q. | [E3 G3 C4]e [E3 G3 C4]e [E3 G3 C4]e [E3 G3 C4]q. |
      [D3 G3 B3]q. D3e D4e C4e | [G3 B3]e [G3 B3 D4]e [G3 B3 D4]e [G3 C4 D4]q. |
      [G3 B3 D4]e [G3 B3 D4]e [G3 B3 D4]e [G3 C4 D4]q. | [G3 B3 D4]q re [G3 B3 D4]q re | G2q rh |`,
      `rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. |
      re D4e D4e D4q. | re D4e D4e D4q. | re D4e D4e D4q. | re D4e D4e D4q. | rh. | rh. | rh. | D4q.~ D4q re | rh. | rh. |
      rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. |`,
    ],
    description: 'Trzecia z 25 łatwych etiud op. 100: pastelowa pastorale w 6/8, melodia w prawej ręce nad akordowym akompaniamentem.',
    skills: ['6/8', 'akordy w lewej ręce', 'G-dur', 'pastorale'],
  },
  {
    id: 'burgmuller-niewinnosc',
    title: 'Niewinność',
    original: 'L’innocence, op. 100 nr 5',
    composer: 'Friedrich Burgmüller',
    level: 3,
    bpm: 112,
    category: 'klasyka',
    timeSig: [3, 4],
    keySig: -1,
    keyName: 'F-dur',
    source: { ref: 'Mutopia Project: 25EF-05.ly (wg Collection Litolff, XIX w.)', url: 'https://www.mutopiaproject.org/ftp/BurgmullerJFF/O100/25EF-05/25EF-05.ly', license: 'domena publiczna', changes: 'powtórzenia i obie wersje zakończenia rozpisane, także w lewej ręce, która w źródle nie ma własnych znaków powtórzenia' },
    R: `      A5s G5s F5s E5s F5s E5s D5s C5s D5s C5s Bb4s A4s | C5e Bb4e Bb4q rq |
      G5s F5s E5s D5s C5s D5s E5s F5s G5s A5s Bb5s C6s | Bb5e A5e A5q rq | A5s G5s F5s E5s F5s E5s D5s C#5s D5q |
      G5s F5s E5s D5s E5s D5s C5s B4s C5s B4s A4s G4s | Ab4e G4e A4e G4e E5e D5e | C5q rh |
      A5s G5s F5s E5s F5s E5s D5s C5s D5s C5s Bb4s A4s | C5e Bb4e Bb4q rq |
      G5s F5s E5s D5s C5s D5s E5s F5s G5s A5s Bb5s C6s | Bb5e A5e A5q rq | A5s G5s F5s E5s F5s E5s D5s C#5s D5q |
      G5s F5s E5s D5s E5s D5s C5s B4s C5s B4s A4s G4s | Ab4e G4e A4e G4e E5e D5e | C5e C5e B4e C5e D5e C5e |
      C5e C5s D5s E5e E5s F5s G5q | F5e F5s G5s A5e A5s Bb5s C6q | C6e C6s D6s E6e E6s F6s G6q |
      F6e F6s G6s A6e A6s Bb6s C7q | C7s Bb6s A6s G6s F6s E6s D6s C6s Bb5s A5s G5s F5s |
      D6e D6s C6s Bb5e Bb5s A5s G5e G5s F5s | E5s D5s C5s D5s E5s F5s G5s A5s Bb5s C6s D6s E6s |
      F6e re [A3 F4]q rq | C5e C5s D5s E5e E5s F5s G5q | F5e F5s G5s A5e A5s Bb5s C6q |
      C6e C6s D6s E6e E6s F6s G6q | F6e F6s G6s A6e A6s Bb6s C7q |
      C7s Bb6s A6s G6s F6s E6s D6s C6s Bb5s A5s G5s F5s | D6e D6s C6s Bb5e Bb5s A5s G5e G5s F5s |
      E5s D5s C5s D5s E5s F5s G5s A5s Bb5s C6s D6s E6s | F6e re [A3 F4]q rq |`,
    L: `      [F3 A3 C4]h. | [F3 G3 D4]q [F3 G3 D4]q [F3 G3 D4]q | [E3 Bb3 C4]h. | [F3 A3 C4]q [F3 A3 C4]q [F3 A3 C#4]q |
      [F3 A3 D4]h [F3 A3 D4]q | [G3 C4 E4]h [G3 C4 E4]q | [G3 B3 F4]q [G3 B3 F4]q [G3 B3 F4]q |
      [C4 E4]e C4e B3e C4e Bb3e G3e | [F3 A3 C4]h. | [F3 G3 D4]q [F3 G3 D4]q [F3 G3 D4]q | [E3 Bb3 C4]h. |
      [F3 A3 C4]q [F3 A3 C4]q [F3 A3 C#4]q | [F3 A3 D4]h [F3 A3 D4]q | [G3 C4 E4]h [G3 C4 E4]q |
      [G3 B3 F4]q [G3 B3 F4]q [G3 B3 F4]q | [C4 E4]e rh re | Bb3e C4e Bb3e C4e Bb3e C4e | A3e C4e A3e C4e A3e C4e |
      Bb3e C4e Bb3e C4e Bb3e C4e | A3e C4e A3e C4e A3e C4e | [F3 A3]h. | [Bb3 D4]e rh re | [C3 Bb3]h. |
      [F3 A3]e re F2q rq | Bb3e C4e Bb3e C4e Bb3e C4e | A3e C4e A3e C4e A3e C4e | Bb3e C4e Bb3e C4e Bb3e C4e |
      A3e C4e A3e C4e A3e C4e | [F3 A3]h. | [Bb3 D4]e rh re | [C3 Bb3]h. | [F3 A3]e re F2q rq |`,
    description: 'Piąta etiuda op. 100: gracja i równość szesnastek, powtórzenia z dwiema wersjami zakończenia.',
    skills: ['szesnastki', 'F-dur', 'powtórzenia', 'legato'],
  },
  {
    id: 'burgmuller-pocieszenie',
    title: 'Pocieszenie',
    original: 'Consolation, op. 100 nr 13',
    composer: 'Friedrich Burgmüller',
    level: 4,
    bpm: 152,
    category: 'klasyka',
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Mutopia Project: 25EF-13.ly (wg Collection Litolff, XIX w.)', url: 'https://www.mutopiaproject.org/ftp/BurgmullerJFF/O100/25EF-13/25EF-13.ly', license: 'domena publiczna', changes: 'powtórzenia i obie wersje zakończenia rozpisane, także w głosach bez własnych znaków powtórzenia; unisona głosów połączone' },
    R: `      G4e~ [G4 D5]e~ [G4 E5]e~ [G4 D5]e~ [G4 E5]e~ [G4 D5]e~ [G4 E5]e~ [G4 D5]e |
      G4e~ [G4 C5]e~ [G4 D5]e~ [G4 C5]e~ [G4 D5]e~ [G4 C5]e~ [G4 D5]e~ [G4 C5]e |
      B4e~ [B4 F5]e~ [B4 G5]e~ [B4 F5]e~ [B4 G5]e~ [B4 F5]e~ [B4 G5]e~ [B4 F5]e |
      C5e~ [C5 E5]e~ [C5 F5]e~ [C5 E5]e~ [C5 F5]e~ [C5 E5]e~ [C5 F5]e~ [C5 E5]e |
      A4e~ [A4 E5]e~ [A4 F5]e~ [A4 E5]e~ [A4 D#5]e~ [A4 E5]e~ [A4 F5]e~ [A4 E5]e | E5e D5e C#5e D5e B5e A5e F5e D5e |
      C5e G4e B4e C5e E5e~ [G4 E5]e D5e~ [G4 D5]e | re G4e C5e~ [G4 C5]e D5e~ [G4 D5]e E5e~ [G4 E5]e |
      E5e~ [G4 E5]e D5e~ [G4 D5]e C#5e~ [G4 C#5]e D5e~ [G4 D5]e | C5e~ [G4 C5]e B4e~ [G4 B4]e A4e~ [G4 A4]e B4e~ [G4 B4]e |
      D5e~ [G4 D5]e C5e~ [G4 C5]e A4e G4e F#4e G4e | A4e G4e C5e~ [G4 C5]e D5e~ [G4 D5]e E5e~ [G4 E5]e |
      E5e~ [G4 E5]e B4e~ [G4 B4]e C5e~ [G4 C5]e B4e~ [G4 B4]e | B4e A#4e B4e C5e B4e A5e G5e F#5e | E5e B4e G5e B4e E5q rq |
      re G4e C5e~ [G4 C5]e D5e~ [G4 D5]e E5e~ [G4 E5]e | E5e~ [G4 E5]e D5e~ [G4 D5]e C#5e~ [G4 C#5]e D5e~ [G4 D5]e |
      C5e~ [G4 C5]e B4e~ [G4 B4]e A4e~ [G4 A4]e B4e~ [G4 B4]e | D5e~ [G4 D5]e C5e~ [G4 C5]e A4e G4e F#4e G4e |
      A4e G4e C5e~ [G4 C5]e D5e~ [G4 D5]e E5e~ [G4 E5]e | E5e~ [G4 E5]e B4e~ [G4 B4]e C5e~ [G4 C5]e B4e~ [G4 B4]e |
      B4e A#4e B4e C5e B4e A5e G5e F#5e | E5e B4e G5e B4e E5q rq | D5q C#5q D5q B4q | C5q B4q C5q A4q | B4q C5q C#5q D5q |
      C5q D5q D#5q E5q | D5e~ [D5 G5]e C#5e~ [C#5 G5]e D5e~ [D5 G5]e B4e~ [B4 G5]e |
      C5e~ [C5 G5]e B4e~ [B4 G5]e C5e~ [C5 G5]e A4e~ [A4 G5]e | B4e C5e D5e E5e F5e D5e A4e B4e | C5e G4e E5e G4e C5q rq |
      D5q C#5q D5q B4q | C5q B4q C5q A4q | B4q C5q C#5q D5q | C5q D5q D#5q E5q |
      D5e~ [D5 G5]e C#5e~ [C#5 G5]e D5e~ [D5 G5]e B4e~ [B4 G5]e | C5e~ [C5 G5]e B4e~ [B4 G5]e C5e~ [C5 G5]e A4e~ [A4 G5]e |
      B4e C5e D5e E5e F5e D5e A4e B4e | C5e G4e E5e G4e D5e A4e B4e G4e | C5e G4e E5e G4e D5e A4e B4e G4e |
      C5e B4e C5e E5e G5e D#5e E5e G5e | C6q rh. |`,
    L: `      [G3 F4]w | [G3 E4]w | [G3 D4]w | [G3 C4]w | [G3 A3 C#4]w | [F3 A3 D4]w | [G3 C4 E4]h [G3 B3 F4]h | [C4 E4]w |
      [B3 F4]w | [G3 F4]w | [C4 E4]w | [C4 E4]w | [B3 E4]w | [B3 D#4]h~ [B3 D#4]e F#4e B4e A4e | [E4 G4]h. rq | [C4 E4]w |
      [B3 F4]w | [G3 F4]w | [C4 E4]w | [C4 E4]w | [B3 E4]w | [B3 D#4]h~ [B3 D#4]e F#4e B4e A4e | [E4 G4]h. rq |
      F4e~ [F4 G4]e E4e~ [E4 G4]e F4e~ [F4 G4]e D4e~ [D4 G4]e | E4e~ [E4 G4]e D4e~ [D4 G4]e E4e~ [E4 G4]e C4e~ [C4 G4]e |
      D4e~ [D4 G4]e E4e~ [E4 G4]e E4e~ [E4 G4]e F4e~ [F4 G4]e | E4e~ [E4 G4]e B3e~ [B3 G4]e B3e~ [B3 G4]e C4e~ [C4 G4]e |
      F4q E4q F4q D4q | E4q D4q E4q C4q | D4h G3h | [C4 E4]h. rq | F4e~ [F4 G4]e E4e~ [E4 G4]e F4e~ [F4 G4]e D4e~ [D4 G4]e |
      E4e~ [E4 G4]e D4e~ [D4 G4]e E4e~ [E4 G4]e C4e~ [C4 G4]e | D4e~ [D4 G4]e E4e~ [E4 G4]e E4e~ [E4 G4]e F4e~ [F4 G4]e |
      E4e~ [E4 G4]e B3e~ [B3 G4]e B3e~ [B3 G4]e C4e~ [C4 G4]e | F4q E4q F4q D4q | E4q D4q E4q C4q | D4h G3h |
      [C4 E4]h [G3 F4]h | [C4 E4]h [G3 F4]h | [C4 E4]h rh | C3q rh. |`,
    description: 'Trzynasta etiuda op. 100: spokojna melodia nad rozłożonymi akordami, z rozbudowaną częścią środkową.',
    skills: ['akordy rozłożone', 'C-dur', 'powtórzenia', 'artykulacja'],
  },
  {
    id: 'czerny-821-01',
    title: 'Ćwiczenie nr 1',
    original: 'op. 821 nr 1, z 160 ośmiotaktowych ćwiczeń',
    composer: 'Carl Czerny',
    level: 3,
    bpm: 110,
    category: 'klasyka',
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Mutopia Project: Czerny_Op_821_No_001.ly (wg Edition Peters, 1888)', url: 'https://www.mutopiaproject.org/ftp/CzernyC/Op_821/Czerny_Op_821_No_001/Czerny_Op_821_No_001.ly', license: 'domena publiczna', changes: 'palcowanie i dynamika pominięte; fragment pod 8va w t. 6 oktawę niżej (zakres wykrywania)' },
    R: `      E5s G5s F5s G5s E5s F5s D5s E5s C5s C6s B5s C6s A5s B5s G5s A5s |
      F5s A5s G5s A5s F5s G5s E5s F5s D5s F5s E5s F5s D5s E5s C5s D5s |
      B4s D5s C5s D5s B4s C5s A4s B4s G4s B4s A4s B4s G4s A4s F4s G4s |
      E4s G4s F4s G4s E4s F4s D4s E4s C4s E4s D4s E4s C4s D4s B3s C4s |
      A3s D4s C#4s E4s D4s F4s E4s G4s F4s A4s G#4s B4s A4s D5s C#5s E5s |
      D5s F5s E5s G5s F5s A5s G#5s B5s A5s D6s C#6s E6s D6s E6s F6s D6s |
      A6s G6s F6s E6s D6s C6s B5s A5s G5s F5s E5s D5s C5s B4s A4s B4s | C5s D5s C5s B4s C5s E5s G5s C6s C5e rq. |`,
    L: `      [C4 G4]q rq [E4 G4]q rq | [D4 A4]q rq [F3 A3]q rq | [G3 D4]q rq [B2 D3 G3]q rq | [C3 G3]q rq [E3 G3]q rq |
      [F2 A2 D3]q rh. | [F3 A3 D4]q rh. | [G3 C4 E4]q rq [G3 D4 F4]q rq | [C4 E4]q rh. |`,
    description: 'Pierwsze z 160 ośmiotaktowych ćwiczeń op. 821: biegnik szesnastkowy prawej ręki nad akordami lewej.',
    skills: ['szesnastki', 'biegnik', 'C-dur', 'płynność'],
  },
  {
    id: 'diabelli-149-03',
    title: '28 melodii ćwiczeniowych (nr 3)',
    original: 'op. 149 nr 3',
    composer: 'Anton Diabelli',
    level: 3,
    bpm: 120,
    category: 'klasyka',
    timeSig: [2, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Mutopia Project: op149-3.ly (28 melodische Übungsstücke)', url: 'https://www.mutopiaproject.org/ftp/DiabelliA/O149/op149-3/op149-3.ly', license: 'CC BY-SA 3.0', changes: 'duet w wersji dla jednej osoby: prawa ręka gra melodię primo (bez dublowania oktawę wyżej), lewa — górną partię secondo (akompaniament, bez basu); powtórzenia rozpisane; palcowanie pominięte' },
    R: `      C5q E5q | G5q E5q | F5q D5q | G5h | E5q C5q | F5q E5q | D5q E5q | D5h | C5e re E5e re | G5e re E5e re |
      F5e re D5e re | G5e re F5e re | E5e re G5e re | D5e re G5e re | C5e re E5e re | C5q rq | C5q E5q | G5q E5q |
      F5q D5q | G5h | E5q C5q | F5q E5q | D5q E5q | D5h | C5e re E5e re | G5e re E5e re | F5e re D5e re |
      G5e re F5e re | E5e re G5e re | D5e re G5e re | C5e re E5e re | C5q rq | E5q E5q | F5q E5e D5e | C5q D5q |
      E5h | D5q D5q | E5e D5e C5e D5e | E5h | F5q D5q | C5e re E5e re | G5e re E5e re | F5e re D5e re |
      G5e re F5e re | E5e re G5e re | D5e re G5e re | C5e re E5e re | C5q rq | E5q E5q | F5q E5e D5e | C5q D5q |
      E5h | D5q D5q | E5e D5e C5e D5e | E5h | F5q D5q | C5e re E5e re | G5e re E5e re | F5e re D5e re |
      G5e re F5e re | E5e re G5e re | D5e re G5e re | C5e re E5e re | C5q rq | F5q E5q | F5q G5q | G5q E5e re |
      E5q C5e re | D5q D5q | F5q E5e D5e | C5e D5e E5e F5e | G5q rq | F5q E5q | F5q G5q | E5q G5q | C5q E5q |
      D5q D5e. D5s | E5q E5q | G5q F5e. D5s | C5q E5e. F5s | G5q F5e. D5s | C5q E5e. F5s | G5q F5e. D5s | C5q E5q |
      C5q E5q | C5q rq | [C5 E5 G5]q rq | [C5 E5 G5]h |`,
    L: `      E3e G3e C4e G3e | E4e G3e C4e G3e | D4e G3e B3e G3e | D4e G3e D4e G3e | C4e G3e E4e G3e | G4e G3e C4e G3e |
      B3e G3e C4e G3e | B3e G3e G4e F4e | E4e G4e C4e G4e | E4e G4e C4e G4e | D4e G4e B3e G4e | D4e G4e D4e G4e |
      C4e G4e C4e G4e | [B3 F4]e G4e [B3 D4 F4]e G4e | [C4 E4]e G4e [C4 E4]e G4e | [C4 E4]q rq | E3e G3e C4e G3e |
      E4e G3e C4e G3e | D4e G3e B3e G3e | D4e G3e D4e G3e | C4e G3e E4e G3e | G4e G3e C4e G3e | B3e G3e C4e G3e |
      B3e G3e G4e F4e | E4e G4e C4e G4e | E4e G4e C4e G4e | D4e G4e B3e G4e | D4e G4e D4e G4e | C4e G4e C4e G4e |
      [B3 F4]e G4e [B3 D4 F4]e G4e | [C4 E4]e G4e [C4 E4]e G4e | [C4 E4]q rq | C4e E4e C4e A3e | B3e D4e B3e E4e |
      A3e E4e B3e E4e | C4e E4e A3e E4e | A3e D4e A4e D4e | A3e A4e A3e A4e | G#4e B3e E4e G#4e | G4e B3e F4e B3e |
      E4e G4e C4e G4e | E4e G4e C4e G4e | D4e G4e B3e G4e | D4e G4e D4e G4e | C4e G4e C4e G4e |
      [B3 F4]e G4e [B3 D4 F4]e G4e | [C4 E4]e G4e [C4 E4]e G4e | [C4 E4]q rq | C4e E4e C4e A3e | B3e D4e B3e E4e |
      A3e E4e B3e E4e | C4e E4e A3e E4e | A3e D4e A4e D4e | A3e A4e A3e A4e | G#4e B3e E4e G#4e | G4e B3e F4e B3e |
      E4e G4e C4e G4e | E4e G4e C4e G4e | D4e G4e B3e G4e | D4e G4e D4e G4e | C4e G4e C4e G4e |
      [B3 F4]e G4e [B3 D4 F4]e G4e | [C4 E4]e G4e [C4 E4]e G4e | [C4 E4]q rq | D4e G3e C#4e G3e | D4e G3e B3e G3e |
      E4e G3e C4e G3e | G4e G3e E4e G3e | [B3 F4]e G3e [B3 F4]e G3e | [B3 F4]e G3e [B3 F4]e G3e |
      [C4 E4]e G3e [C4 E4]e G3e | [C4 E4]e G3e [C4 E4]e G3e | D4e G3e C#4e G3e | D4e G3e B3e G3e | re G3e [C4 E4]e G3e |
      re A3e [C4 E4]e A3e | re [A3 C4 D4]e re [A3 C4 D4]e | re [G3 C4 E4]e re [G3 C4 E4]e | re [G3 B3 F4]e re [G3 B3 F4]e |
      re [G3 C4 E4]e [G3 C4 E4]e [G3 C4 E4]e | re [G3 B3 F4]e [G3 B3 F4]e [G3 B3 F4]e |
      re [G3 C4 E4]e [G3 C4 E4]e [G3 C4 E4]e | re [G3 B3 F4]e [G3 B3 F4]e [G3 B3 F4]e | [C4 E4]e G3e G4e G3e |
      E4e G3e G4e G3e | E4q rq | [G3 C4 E4]q rq | [G3 C4 E4]h |`,
    description: 'Trzeci z 28 melodische Übungsstücke op. 149: duet w wersji dla jednej osoby — melodia primo w prawej ręce, akompaniament secondo w lewej.',
    skills: ['duet', '2/4', 'C-dur', 'akompaniament'],
  },
];
