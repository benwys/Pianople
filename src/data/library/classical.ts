import type { SongDef } from '../../music/types';

/** Klasyka z domeny publicznej (poziomy 3–5), przepisana z plików LilyPond z Mutopia Project oznaczonych jako domena publiczna. */
export const CLASSICAL_SONGS: SongDef[] = [
  // https://www.mutopiaproject.org/ftp/BachJS/BWVAnh115/anna-magdalena-05/anna-magdalena-05.ly
  {
    id: 'menuet-gmoll',
    title: 'Menuet g-moll',
    original: 'BWV Anh. 115, z Notatnika Anny Magdaleny Bach',
    composer: 'Christian Petzold (przypisywany J.S. Bachowi)',
    level: 4,
    bpm: 100,
    category: 'klasyka',
    timeSig: [3, 4],
    keySig: -2,
    keyName: 'g-moll',
    source: { ref: 'Mutopia Project: anna-magdalena-05.ly (wg Bach-Gesellschaft)', url: 'https://www.mutopiaproject.org/ftp/BachJS/BWVAnh115/anna-magdalena-05/anna-magdalena-05.ly', license: 'domena publiczna', changes: 'powtórzenia rozpisane, głos akordowy wydzielony' },
    R: [
      `Bb5q A5q G5q | A5q D5q D5q | G5q G4e A4e Bb4e C5e | D5h. | Eb5q F5e Eb5e D5e C5e | D5q Eb5e D5e C5e Bb4e | C5q D5e C5e Bb4e C5e | A4h. |
      Bb5q A5q G5q | A5q D5q D5q | G5q G4e A4e Bb4e C5e | D5h. | F5q G5e F5e Eb5e D5e | Eb5q F5e Eb5e D5e C5e | D5q G5q C5q | Bb4h. |
      Bb5q A5q G5q | A5q D5q D5q | G5q G4e A4e Bb4e C5e | D5h. | Eb5q F5e Eb5e D5e C5e | D5q Eb5e D5e C5e Bb4e | C5q D5e C5e Bb4e C5e | A4h. |
      Bb5q A5q G5q | A5q D5q D5q | G5q G4e A4e Bb4e C5e | D5h. | F5q G5e F5e Eb5e D5e | Eb5q F5e Eb5e D5e C5e | D5q G5q C5q | Bb4h. |
      D5q Bb4e C5e D5e E5e | F5q G5q A5q | Bb5q G5e A5e Bb5e G5e | A5q G5e A5e F5q | F4e G4e A4e Bb4e C5e D5e | Eb5q D5q C5q | F5q Bb4q A4q | Bb4h. |
      G4q D5e C5e D5q | G4q Eb5e D5e Eb5q | G4e D5e F#4e C5e G4e Bb4e | A4h rq | D4e E4e F#4e G4e A4e Bb4e | C5q Bb4q A4q | Bb4e C5s D5s G4q F#4q | G4h. |
      D5q Bb4e C5e D5e E5e | F5q G5q A5q | Bb5q G5e A5e Bb5e G5e | A5q G5e A5e F5q | F4e G4e A4e Bb4e C5e D5e | Eb5q D5q C5q | F5q Bb4q A4q | Bb4h. |
      G4q D5e C5e D5q | G4q Eb5e D5e Eb5q | G4e D5e F#4e C5e G4e Bb4e | A4h rq | D4e E4e F#4e G4e A4e Bb4e | C5q Bb4q A4q | Bb4e C5s D5s G4q F#4q | G4h. |`,
      `rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. |
      rh. | rh. | rh. | rh. | rh. | rh. | rh. | [D4 F4]h. |
      rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. |
      rh. | rh. | rh. | rh. | rh. | rh. | rh. | [D4 F4]h. |
      rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. |
      rh. | rh. | rh. | rh. | rh. | rh. | rh. | [Bb3 D4]h. |
      rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. |
      rh. | rh. | rh. | rh. | rh. | rh. | rh. | [Bb3 D4]h. |`,
    ],
    L: `G3h. | F3h. | Eb3h. | D3q D4e C4e Bb3e A3e | [G3 Bb3]h A3q | Bb3h G3q | A3q F#3q G3q | D3q D4e C4e Bb3e A3e |
      G3h. | F3h. | Eb3h. | D3q D4e C4e B3e A3e | [B3 D4]h G3q | C4q A3q F3q | Bb3q Eb3q [F3 A3]q | Bb3q Bb2h |
      G3h. | F3h. | Eb3h. | D3q D4e C4e Bb3e A3e | [G3 Bb3]h A3q | Bb3h G3q | A3q F#3q G3q | D3q D4e C4e Bb3e A3e |
      G3h. | F3h. | Eb3h. | D3q D4e C4e B3e A3e | [B3 D4]h G3q | C4q A3q F3q | Bb3q Eb3q [F3 A3]q | Bb3q Bb2h |
      Bb3h. | A3q G3q F3q | G3q E3q C3q | F3h rq | A3q G3q F3q | G3q F3q Eb3q | D3q Eb3q F3q | Bb2q D4q C4q |
      [B3 D4]h. | C4h. | Bb3q A3q G3q | D4q A3e G3e F#3e E3e | D3h rq | Eb3q D3q C3q | Bb2q C3q D3q | G3q G2h |
      Bb3h. | A3q G3q F3q | G3q E3q C3q | F3h rq | A3q G3q F3q | G3q F3q Eb3q | D3q Eb3q F3q | Bb2q D4q C4q |
      [B3 D4]h. | C4h. | Bb3q A3q G3q | D4q A3e G3e F#3e E3e | D3h rq | Eb3q D3q C3q | Bb2q C3q D3q | G3q G2h |`,
    description: 'Menuet g-moll z Notatnika Anny Magdaleny Bach; powtórzenia zapisane w całości, głos akordowy wydzielony. Źródło: Mutopia Project (anna-magdalena-05.ly).',
    skills: ['dwie części', 'ósemki', 'akordy', 'g-moll'],
  },
  // https://www.mutopiaproject.org/ftp/BachJS/BWVAnh116/anna-magdalena-07/anna-magdalena-07.ly
  {
    id: 'menuet-g-bwv116',
    title: 'Menuet G-dur (BWV Anh. 116)',
    original: 'BWV Anh. 116, z Notatnika Anny Magdaleny Bach',
    composer: 'Autor nieznany (przypisywany J.S. Bachowi)',
    level: 4,
    bpm: 96,
    category: 'klasyka',
    timeSig: [3, 4],
    keySig: 1,
    keyName: 'G-dur',
    source: { ref: 'Mutopia Project: anna-magdalena-07.ly (wg Bach-Gesellschaft)', url: 'https://www.mutopiaproject.org/ftp/BachJS/BWVAnh116/anna-magdalena-07/anna-magdalena-07.ly', license: 'domena publiczna', changes: 'powtórzenia rozpisane' },
    R: `G4e B4e D5e G5e A4e F#5e | G5q G4q G4q | G4e B4e D5e G5e A4e F#5e | G5q G4q G4q | E5q E5q E5e G5e | D5q D5q D5e G5e | C5q D5e C5e B4e C5e | A4h. |
      G4e B4e D5e G5e A4e F#5e | G5q G4q G4q | G4e B4e D5e G5e A4e F#5e | G5q G4q G4q | E5q D5e C5e B4e A4e | D5q C5e B4e A4e G4e | A4e3 B4e3 C5e3 D4q F#4q | G4h. |
      G4e B4e D5e G5e A4e F#5e | G5q G4q G4q | G4e B4e D5e G5e A4e F#5e | G5q G4q G4q | E5q E5q E5e G5e | D5q D5q D5e G5e | C5q D5e C5e B4e C5e | A4h. |
      G4e B4e D5e G5e A4e F#5e | G5q G4q G4q | G4e B4e D5e G5e A4e F#5e | G5q G4q G4q | E5q D5e C5e B4e A4e | D5q C5e B4e A4e G4e | A4e3 B4e3 C5e3 D4q F#4q | G4h. |
      G4e A4e B4e A4e G4e F#4e | G4q E4q E4q | G5e F#5e E5e G5e F#5e E5e | F#5q B4q B4q | G5e F#5e E5e G5e F#5e E5e | F#5q B4q E5q | F#5e3 G5e3 A5e3 B4q D#5q | E5q D#5e E5e F#5q |
      G5q G5e F#5e E5e D5e | E5q E5e D5e C5e B4e | C5q C5e B4e A4e G4e | F#4q E4e F#4e D4q | A4q D4q D4q | B4q D4q D4q | C5q D5e C5e B4e C5e | A4h. |
      G4e B4e D5e G5e A4e F#5e | G5q G4q G4q | G4e B4e D5e G5e A4e F#5e | G5q G4q G4q | E5q D5e C5e B4e A4e | D5q C5e B4e A4e G4e | A4e B4e D4q F#4q | G4h. |
      G4e A4e B4e A4e G4e F#4e | G4q E4q E4q | G5e F#5e E5e G5e F#5e E5e | F#5q B4q B4q | G5e F#5e E5e G5e F#5e E5e | F#5q B4q E5q | F#5e3 G5e3 A5e3 B4q D#5q | E5q D#5e E5e F#5q |
      G5q G5e F#5e E5e D5e | E5q E5e D5e C5e B4e | C5q C5e B4e A4e G4e | F#4q E4e F#4e D4q | A4q D4q D4q | B4q D4q D4q | C5q D5e C5e B4e C5e | A4h. |
      G4e B4e D5e G5e A4e F#5e | G5q G4q G4q | G4e B4e D5e G5e A4e F#5e | G5q G4q G4q | E5q D5e C5e B4e A4e | D5q C5e B4e A4e G4e | A4e B4e D4q F#4q | G4h. |`,
    L: `G3h D3q | G2e B2e D3e G3e D3e B2e | G2h D3q | G2e B2e D3e G3e D3e B2e | C3q G3q C3q | B2q G3q B2q | A2q F#3q G3q | D3e E3e F#3e D3e E3e F#3e |
      G3h D3q | G2e B2e D3e G3e D3e B2e | G2h D3q | G2e B2e D3e G3e D3e B2e | C3q E3q G3q | B2q D3q G3q | C3q C3q D3q | G3q D3q G2q |
      G3h D3q | G2e B2e D3e G3e D3e B2e | G2h D3q | G2e B2e D3e G3e D3e B2e | C3q G3q C3q | B2q G3q B2q | A2q F#3q G3q | D3e E3e F#3e D3e E3e F#3e |
      G3h D3q | G2e B2e D3e G3e D3e B2e | G2h D3q | G2e B2e D3e G3e D3e B2e | C3q E3q G3q | B2q D3q G3q | C3q C3q D3q | G3q D3q G2q |
      E3q D#3q B2q | E3q B2q E2q | E3q G3q B3q | B2e D#3e F#3e B3e F#3e D#3e | E3q G3q B3q | B2q A3q G3q | A3q B3q B2q | E3h. |
      B2q D3q G3q | C3q D3q E3q | A2q B2q C3q | D3q A2q D2q | F#3e D3e F#3e D3e F#3e D3e | G3e D3e G3e D3e G3e D3e | F#3q D3q G3q | D3e E3e F#3e D3e E3e F#3e |
      G3h D3q | G2e B2e D3e G3e D3e B2e | G2h D3q | G2e B2e D3e G3e D3e B2e | C3q E3q G3q | B2q D3q G3q | C3h D3q | G3q D3q G2q |
      E3q D#3q B2q | E3q B2q E2q | E3q G3q B3q | B2e D#3e F#3e B3e F#3e D#3e | E3q G3q B3q | B2q A3q G3q | A3q B3q B2q | E3h. |
      B2q D3q G3q | C3q D3q E3q | A2q B2q C3q | D3q A2q D2q | F#3e D3e F#3e D3e F#3e D3e | G3e D3e G3e D3e G3e D3e | F#3q D3q G3q | D3e E3e F#3e D3e E3e F#3e |
      G3h D3q | G2e B2e D3e G3e D3e B2e | G2h D3q | G2e B2e D3e G3e D3e B2e | C3q E3q G3q | B2q D3q G3q | C3h D3q | G3q D3q G2q |`,
    description: 'Menuet G-dur z Notatnika Anny Magdaleny Bach, z triolowymi przebiegami i powtórzeniami zapisanymi w całości. Źródło: Mutopia Project (anna-magdalena-07.ly).',
    skills: ['szesnastki', 'skoki', 'G-dur', 'powtórzenia'],
  },
  // https://www.mutopiaproject.org/ftp/BachJS/BWVAnh126/anna-magdalena-22/anna-magdalena-22.ly
  {
    id: 'musette-d',
    title: 'Musette D-dur',
    original: 'BWV Anh. 126, z Notatnika Anny Magdaleny Bach',
    composer: 'Autor nieznany (przypisywany J.S. Bachowi)',
    level: 3,
    bpm: 92,
    category: 'klasyka',
    timeSig: [2, 4],
    keySig: 2,
    keyName: 'D-dur',
    source: { ref: 'Mutopia Project: anna-magdalena-22.ly (wg Bach-Gesellschaft)', url: 'https://www.mutopiaproject.org/ftp/BachJS/BWVAnh126/anna-magdalena-22/anna-magdalena-22.ly', license: 'domena publiczna', changes: 'powtórzenia rozpisane' },
    R: `A5q G5s F#5s E5s D5s | A5q G5s F#5s E5s D5s | F#4s G4s A4e G4e F#4e | E4e A4e F#4e D4e | A5q G5s F#5s E5s D5s | A5q G5s F#5s E5s D5s | F#4s G4s A4e G4e F#4e | E4e A4e D4q |
      A5q G5s F#5s E5s D5s | A5q G5s F#5s E5s D5s | F#4s G4s A4e G4e F#4e | E4e A4e F#4e D4e | A5q G5s F#5s E5s D5s | A5q G5s F#5s E5s D5s | F#4s G4s A4e G4e F#4e | E4e A4e D4q |
      C#5s D5s E5e C#5s D5s E5e | A5e E5e E5q | A5e E5e A5e E5e | D5s C#5s B4s A4s B4e E4e | E5e D#5e E4e D5e~ | D5e C#5e A5e G#5e | E5e D#5e E4e D5e~ | D5e C#5e A5e G#5e |
      E5s D#5s C#5s D#5s E5s D#5s C#5s D#5s | E5e G#4e A4e D5e | C#5s D5s E5e A4e D4e | C#4s D4s E4e A3q | C#5s D5s E5e C#5s D5s E5e | A5e E5e E5q | A5e E5e A5e E5e | D5s C#5s B4s A4s B4e E4e |
      E5e D#5e E4e D5e~ | D5e C#5e A5e G#5e | E5e D#5e E4e D5e~ | D5e C#5e A5e G#5e | E5s D#5s C#5s D#5s E5s D#5s C#5s D#5s | E5e G#4e A4e D5e | C#5s D5s E5e A4e D4e | C#4s D4s E4e A3q |`,
    L: `D2e D3e D2e D3e | D2e D3e D2e D3e | F#3s G3s A3e G3e F#3e | E3e A3e F#3e D3e | D2e D3e D2e D3e | D2e D3e D2e D3e | F#3s G3s A3e G3e F#3e | E3e A3e D3q |
      D2e D3e D2e D3e | D2e D3e D2e D3e | F#3s G3s A3e G3e F#3e | E3e A3e F#3e D3e | D2e D3e D2e D3e | D2e D3e D2e D3e | F#3s G3s A3e G3e F#3e | E3e A3e D3q |
      A2e A3e A2e A3e | A2e A3e A2e A3e | A2e A3e A2e A3e | A2e A3e E2e E3e | E2e E3e E2e E3e | E2e E3e E2e E3e | E2e E3e E2e E3e | E2e E3e E2e E3e |
      E2e E3e E2e E3e | E2e D3e C#3e D3e | E3q A2e D3e | C#3s D3s E3e A2q | A2e A3e A2e A3e | A2e A3e A2e A3e | A2e A3e A2e A3e | A2e A3e E2e E3e |
      E2e E3e E2e E3e | E2e E3e E2e E3e | E2e E3e E2e E3e | E2e E3e E2e E3e | E2e E3e E2e E3e | E2e D3e C#3e D3e | E3q A2e D3e | C#3s D3s E3e A2q |`,
    description: 'Musette D-dur z Notatnika Anny Magdaleny Bach; powtórzenia rozwinięte, szesnastki i fermata na końcu pierwszej części. Źródło: Mutopia Project (anna-magdalena-22.ly).',
    skills: ['szesnastki', 'D-dur', 'powtórzenia', 'fermata'],
  },
  // https://www.mutopiaproject.org/ftp/MozartWA/KV2/menuet_k2/menuet_k2.ly
  {
    id: 'menuet-f-kv2',
    title: 'Menuet F-dur',
    original: 'KV 2',
    composer: 'Wolfgang Amadeus Mozart',
    level: 3,
    bpm: 96,
    category: 'klasyka',
    timeSig: [3, 4],
    keySig: -1,
    keyName: 'F-dur',
    source: { ref: 'Mutopia Project: menuet_k2.ly (wg Breitkopf & Härtel, 1877–1910)', url: 'https://www.mutopiaproject.org/ftp/MozartWA/KV2/menuet_k2/menuet_k2.ly', license: 'domena publiczna', changes: 'ozdobniki pominięte' },
    R: `F5e A5e C5q C5q | D5e F5e Bb4q Bb4q | A4e C5e F4q E4q | E4h F4q | C4e E4e G4q G4q | C4e F4e A4q A4q | C4e3 E4e3 G4e3 Bb4q A4q | A4h G4q |
      F5e A5e C5q C5q | D5e F5e Bb4q Bb4q | A4e C5e F4q E4q | E4h F4q | C4e E4e G4q G4q | C4e F4e A4q A4q | C4e3 E4e3 G4e3 Bb4q A4q | A4h G4q |
      C5e Eb5e A4q A4q | Bb4e D5e G4q G4q | A4e C5e F#4q F#4q | F#4h G4q | Bb4e D5e G4q G4q | A4e C5e F4q F4q | G4e Bb4e E4q E4q | E4h F4q |
      F5e A5e C5q C5q | D5e F5e Bb4q Bb4q | A4e C5e F4q E4q | E4h F4q | F5e A5e C5q C5q | D5e F5e Bb4q Bb4q | A4e C5e F4q E4q | E4h F4q |`,
    L: `F3h A3q | Bb3h Bb3q | C4h C3q | F3q C3q F2q | C3h. | C3h. | C3q E3q F3q | C4q G3q C3q |
      F3h A3q | Bb3h Bb3q | C4h C3q | F3q C3q F2q | C3h. | C3h. | C3q E3q F3q | C4q G3q C3q |
      F#3h. | G3h. | C4q D4q D3q | G3q D3q G2q | E3h. | F3h. | Bb3q C4q C3q | F3q C3q F2q |
      A3h. | Bb3h. | C4h C3q | D3h. | A3h. | Bb3h. | C4h C3q | F3q C3q F2q |`,
    description: 'Menuet F-dur KV 2 (styczeń 1762), jeden z najwcześniejszych utworów Mozarta; pierwsza część powtórzona, druga zapisana raz. Źródło: Mutopia Project (menuet_k2.ly).',
    skills: ['F-dur', 'ósemki', 'triola', 'ornamenty'],
  },
  // https://www.mutopiaproject.org/ftp/TchaikovskyPI/O39/01MorningPrayer/01MorningPrayer.ly
  {
    id: 'choral-poranny',
    title: 'Poranna modlitwa',
    original: 'op. 39 nr 1, z Albumu dla młodzieży',
    composer: 'Piotr Czajkowski',
    level: 4,
    bpm: 52,
    category: 'klasyka',
    timeSig: [3, 4],
    keySig: 1,
    keyName: 'G-dur',
    source: { ref: 'Mutopia Project: 01MorningPrayer.ly (wg Schirmer, 1904)', url: 'https://www.mutopiaproject.org/ftp/TchaikovskyPI/O39/01MorningPrayer/01MorningPrayer.ly', license: 'domena publiczna', changes: 'pedał i dynamika ze źródła' },
    R: [
      `!p [G4 B4]q [G4 B4]q. [F#4 A4]e | [G4 C5]q [G4 B4]h | !< [F#4 A4]q [E4 G4]q [E4 A4]q | !! [D#4 B4]h. | !mp !> B4q E4q. !! A4e | !< A4q D4q. F#4e | G4q G4q E5e. !! A4s | A4h. |
      !p [G4 B4]q [G4 B4]q. [F#4 A4]e | !< [G4 C5]q [G4 B4]q. [G4 B4]e | [G4 C5]q [G4 B4 D5]q !! [G4 C5 E5]q | !f F#5h F#5q | D#5q !> E5q. C#5e | D5q B4q C5q | B4e. A4s A4q F#4q | !! G4q rq G5q |
      F#5e. C5s C5q B4e A4e | B4q rq !mf G4q | F#4e. C4s C4q B3e A3e | [G3 B3]q [G3 E4]q [G3 D4]q | [C#4 E4]h [C4 F#4]q | G4h rq | rq G4q [G4 B4]q | !pp [G4 B4 D5]h. |`,
      `rh. | rh. | rh. | rh. | D4q C#4h | C4q B3q C4q | D4q E4q G4q | G4q !> F#4e E4e !! F#4q |
      rh. | rh. | rh. | [F#4 C#5]h. | B4q B4q A4q | A4q G4q G4q | E4h D4e C4e | B3q rq !f B4q |
      C5e. rq rs F#4q | G4q rq !mf B3q | C4e. rq rs F#3q | rh. | rh. | B3h B3q | [B3 D4]h rq | rh. |`,
    ],
    L: [
      `[G3 D4]q [G3 D4]q. [D3 D4]e | [E3 C4]q [G3 D4]h | [D3 D4]q [E3 B3]q [C3 E3]q | [B2 F#3]h. | E3q E3h | D3q D3h | [B2 G3]q [C3 G3]q [C#3 A3]q | A3h D4q |
      [G3 D4]q [G3 D4]q. [D3 D4]e | [E3 C4]q [G3 D4]q F4q | E4q D4q C4e B3e | A#3h. | F#4q E4h | [F#3 D4]q [G3 D4]q [E3 C4]q | G3h D3q~ | D3q rq D3q |
      !> Eb3h. | !! D3q rq D3q | Eb3h. | D3q C3q B2q | Bb2h A2q | rq D3h | D3h. | D3h. |`,
      `rh. | rh. | rh. | rh. | G#2q A2q G2q | F#2q G2q A2q | rh. | D3h. |
      rh. | rh. | rh. | rh. | A3q G#3q G3q | rh. | C3h rq | G2e G2e G2e G2e G2e G2e |
      G2e G2e G2e G2e G2e G2e | G2e G2e G2e G2e G2e G2e | G2e G2e G2e G2e G2e G2e | G2e G2e G2e G2e G2e G2e | G2e G2e G2e G2e G2e G2e | P G2h. | G2h. | * G2h. |`,
    ],
    description: 'Poranna modlitwa z Albumu dla młodzieży op. 39; dwa niezależne głosy w każdej ręce, bez powtórzeń. Źródło: Mutopia Project (01MorningPrayer.ly).',
    skills: ['niezależne głosy', 'akordy', 'legato', 'G-dur'],
  },
  // https://www.mutopiaproject.org/ftp/ClementiM/O36/sonatina-1/sonatina-1.ly
  {
    id: 'sonatina-clementi',
    title: 'Sonatina C-dur — cz. I',
    original: 'op. 36 nr 1, cz. I',
    composer: 'Muzio Clementi',
    level: 5,
    bpm: 120,
    category: 'klasyka',
    timeSig: [2, 2],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Mutopia Project: sonatina-1.ly (wg Sonatina Album, Schirmer, 1893)', url: 'https://www.mutopiaproject.org/ftp/ClementiM/O36/sonatina-1/sonatina-1.ly', license: 'domena publiczna', changes: 'powtórzenia rozpisane' },
    R: `C5q E5e C5e G4q G4q | C5q E5e C5e G4q G5q | F5e E5e D5e C5e B4e C5e B4e C5e | D5e C5e B4e A4e G4q rq | C5q E5e C5e G4q G4q | E5q G5e E5e C5q E5e C5e | D5e B4e C5e A4e B4e G4e A4e F#4e | G4e A4e B4e C5e D5e E5e F#5e G5e |
      A4q A5q A5q A5q | B4e C5e D5e E5e F#5e G5e A5e B5e | C5q C6q C6q C6q | D5e G5e B5e D6e C6e B5e A5e G5e | F#5e E5e G5e F#5e A5e G5e F#5e E5e | E5e D5e C5e B4e D5e C5e B4e A4e | G4h rh | C5q E5e C5e G4q G4q |
      C5q E5e C5e G4q G5q | F5e E5e D5e C5e B4e C5e B4e C5e | D5e C5e B4e A4e G4q rq | C5q E5e C5e G4q G4q | E5q G5e E5e C5q E5e C5e | D5e B4e C5e A4e B4e G4e A4e F#4e | G4e A4e B4e C5e D5e E5e F#5e G5e | A4q A5q A5q A5q |
      B4e C5e D5e E5e F#5e G5e A5e B5e | C5q C6q C6q C6q | D5e G5e B5e D6e C6e B5e A5e G5e | F#5e E5e G5e F#5e A5e G5e F#5e E5e | E5e D5e C5e B4e D5e C5e B4e A4e | G4h rh | B4q D5e B4e G4q G4q | C5q Eb5e C5e G4q G5q |
      F5q D5q Eb5q C5q | B4e C5e D5e B4e G4q G4q | G5e G4e G5e G4e G5e G4e G5e G4e | G5e G4e G5e G4e G5e G4e G5e G4e | D5e Eb5e F5e D5e F5e Eb5e D5e C5e | [B4 G5]q rq rh | C4q E4e C4e G3q G3q | C4q E4e C4e G3q G4q |
      F4e E4e D4e C4e B3e C4e B3e C4e | D4e C4e B3e A3e G3q rq | C4q G3e C4e E4q E4q | E4q C4e E4e G4q C5q | [E4 G4]q [D4 F4]q [C4 E4]q [B3 D4]q | C4e D4e E4e F4e G4e A4e B4e C5e | D4q D5q D5q D5q | E4e F4e G4e A4e B4e C5e D5e E5e |
      F4q F5q F5q F5q | G4e C5e E5e G5e F5e E5e D5e C5e | A5e G5e F5e E5e D5e C5e B4e A4e | G4e A4e F4e G4e E4e F4e D4e E4e | C4q rq rh | B4q D5e B4e G4q G4q | C5q Eb5e C5e G4q G5q | F5q D5q Eb5q C5q |
      B4e C5e D5e B4e G4q G4q | G5e G4e G5e G4e G5e G4e G5e G4e | G5e G4e G5e G4e G5e G4e G5e G4e | D5e Eb5e F5e D5e F5e Eb5e D5e C5e | [B4 G5]q rq rh | C4q E4e C4e G3q G3q | C4q E4e C4e G3q G4q | F4e E4e D4e C4e B3e C4e B3e C4e |
      D4e C4e B3e A3e G3q rq | C4q G3e C4e E4q E4q | E4q C4e E4e G4q C5q | [E4 G4]q [D4 F4]q [C4 E4]q [B3 D4]q | C4e D4e E4e F4e G4e A4e B4e C5e | D4q D5q D5q D5q | E4e F4e G4e A4e B4e C5e D5e E5e | F4q F5q F5q F5q |
      G4e C5e E5e G5e F5e E5e D5e C5e | A5e G5e F5e E5e D5e C5e B4e A4e | G4e A4e F4e G4e E4e F4e D4e E4e | C4q rq rh |`,
    L: `C3q rq rh | C3q rq rh | C3q rq C3q rq | G2q rq G3e F3e E3e D3e | C3q rq rh | C4q rq rq F#3q | G3q C3q D3q D2q | G2q rq rh |
      F#3e D4e A3e D4e F#3e D4e A3e D4e | G3q rq rh | A3e D4e C4e D4e A3e D4e C4e D4e | B3q rq rh | C4q rq C3q rq | D3q rq D2q rq | G2e B2e D3e G3e G2q rq | C3q rq rh |
      C3q rq rh | C3q rq C3q rq | G2q rq G3e F3e E3e D3e | C3q rq rh | C4q rq rq F#3q | G3q C3q D3q D2q | G2q rq rh | F#3e D4e A3e D4e F#3e D4e A3e D4e |
      G3q rq rh | A3e D4e C4e D4e A3e D4e C4e D4e | B3q rq rh | C4q rq C3q rq | D3q rq D2q rq | G2e B2e D3e G3e G2q rq | F4w | Eb4w |
      B3h C4h | G3h rh | F4q G3q D4q G3q | Eb4q G3q C4q G3q | B3q rq C4q rq | G3q G2q G3e F3e E3e D3e | C3q rq rh | C3q rq rh |
      C3q rq C3q rq | G2q rq G2e F2e E2e D2e | C2q rq rh | C3q rq rh | G3q rq G2q rq | C3q rq rh | B2e G3e D3e G3e B2e G3e D3e G3e | C3q rq rh |
      D3e G3e F3e G3e D3e G3e F3e G3e | E3q rq rh | F3q rq F3q rq | G3q rq G2q rq | C2e E2e G2e C3e C2q rq | F4w | Eb4w | B3h C4h |
      G3h rh | F4q G3q D4q G3q | Eb4q G3q C4q G3q | B3q rq C4q rq | G3q G2q G3e F3e E3e D3e | C3q rq rh | C3q rq rh | C3q rq C3q rq |
      G2q rq G2e F2e E2e D2e | C2q rq rh | C3q rq rh | G3q rq G2q rq | C3q rq rh | B2e G3e D3e G3e B2e G3e D3e G3e | C3q rq rh | D3e G3e F3e G3e D3e G3e F3e G3e |
      E3q rq rh | F3q rq F3q rq | G3q rq G2q rq | C2e E2e G2e C3e C2q rq |`,
    description: 'Pierwsza część Sonatiny C-dur op. 36 nr 1; obie połowy powtórzone, łącznie 76 taktów. Źródło: Mutopia Project (sonatina-1.ly).',
    skills: ['szesnastki', 'biegniki', '2/2', 'powtórzenia'],
  },
  // https://www.mutopiaproject.org/ftp/ChopinFF/O28/Chop-28-4/Chop-28-4.ly
  {
    id: 'preludium-e-moll',
    title: 'Preludium e-moll',
    original: 'op. 28 nr 4',
    composer: 'Fryderyk Chopin',
    level: 5,
    bpm: 48,
    category: 'klasyka',
    timeSig: [2, 2],
    keySig: 1,
    keyName: 'e-moll',
    source: { ref: 'Mutopia Project: Chop-28-4.ly (wg Peters, 1879)', url: 'https://www.mutopiaproject.org/ftp/ChopinFF/O28/Chop-28-4/Chop-28-4.ly', license: 'domena publiczna', changes: 'przednutki pominięte, pedał i dynamika ze źródła' },
    R: `!p B3e. B4s | B4h. C5q | B4h. C5q | B4h. C5q | B4h. Bb4q | A4h. B4q | A4h. B4q | A4h. B4e. A4s |
      A4h. G#4q~ | G#4q !< A4e B4e !! !> D5e C5e E4e !! A4e | F#4h. A4q | F#4h. A4q | G4e F#4e !< C4e B3e D#4e !! F#4e !> D5e3 C5e3 !! B4e3 | !p B4h. C5q | B4h. C5q | B4h. C5q |
      B4e. A#4s A#4q !> G##5q F#5e. !! E5s | !f !< E5e D#5e C6e !! D#5e !> D#5e E5e G5e B4e | D5e C5e E5e3 E4e3 !! A4e3 F#4q. A4e | !p F#4h. A4q | F#4h..~ !< F#4s !! E4s | !> E4h. F#4q | !! E4h. F#4q | E4h rh |
      !pp E4h D#4h | E4w |`,
    L: [
      `rq | P [G3 B3 E4]e [G3 B3 E4]e [G3 B3 E4]e [G3 B3 E4]e [G3 B3 E4]e [G3 B3 E4]e * [G3 B3 E4]e [G3 B3 E4]e | P [F#3 A3 E4]e [F#3 A3 E4]e [F#3 A3 E4]e * [F#3 A3 E4]e P [F#3 A3 D#4]e [F#3 A3 D#4]e [F#3 A3 D#4]e * [F#3 A3 D#4]e | P [F3 A3 D#4]e [F3 A3 D#4]e [F3 A3 D#4]e * [F3 A3 D#4]e P [F3 A3 D4]e [F3 A3 D4]e [F3 G#3 D4]e * [F3 G#3 D4]e | P [E3 G#3 D4]e [E3 G#3 D4]e [E3 G#3 D4]e * [E3 G#3 D4]e P [E3 G3 D4]e [E3 G3 D4]e [E3 G3 C#4]e * [E3 G3 C#4]e | P [E3 G3 C4]e [E3 G3 C4]e [E3 G3 C4]e * [E3 G3 C4]e P [E3 F#3 C4]e [E3 F#3 C4]e [E3 F#3 C4]e * [E3 F#3 C4]e | P [E3 F#3 C4]e [E3 F#3 C4]e [E3 F#3 C4]e * [E3 F#3 C4]e P [D#3 F#3 C4]e [D#3 F#3 C4]e [D#3 F#3 C4]e * [D#3 F#3 C4]e | P [D3 F#3 C4]e [D3 F#3 C4]e [D3 F#3 C4]e [D3 F#3 C4]e [D3 F#3 C4]e [D3 F#3 C4]e * [D3 F#3 C4]e [D3 F#3 C4]e |
      P [D3 F3 C4]e [D3 F3 C4]e [D3 F3 C4]e * [D3 F3 C4]e [D3 F3 B3]e [D3 F3 B3]e [D3 F3 B3]e [D3 F3 B3]e | [C3 E3 B3]e [C3 E3 B3]e [C3 E3 A3]e [C3 E3 A3]e [C3 E3 A3]e [C3 E3 A3]e [C3 E3 A3]e [C3 E3 A3]e | [B2 E3 A3]e [B2 E3 A3]e [B2 D#3 A3]e [B2 D#3 A3]e P [C3 E3 A3]e [C3 E3 A3]e [C3 E3 A3]e * [C3 E3 A3]e | P [B2 D#3 A3]e [B2 D#3 A3]e [B2 D#3 A3]e * [B2 D#3 A3]e P [C3 E3 A3]e [C3 E3 A3]e [C3 E3 A3]e * [C3 E3 A3]e | [B2 D#3 A3]q rq rh | P [G3 B3 E4]e [G3 B3 E4]e [G3 B3 E4]e [G3 B3 E4]e [G3 B3 E4]e [G3 B3 E4]e * [G3 B3 E4]e [G3 B3 E4]e | P [F#3 A3 E4]e [F#3 A3 E4]e [F#3 A3 E4]e * [F#3 A3 E4]e P [F3 A3 D#4]e [F3 A3 D#4]e [F3 A3 D#4]e * [F3 A3 D#4]e | [F3 G#3 D#4]e [F3 G#3 D#4]e [F3 G#3 D4]e [F3 G#3 D4]e P [E3 G#3 D4]e [E3 G#3 D4]e [E3 G#3 D4]e * [E3 G#3 D4]e |
      [E3 G3 D4]e [E3 G3 D4]e [E3 G3 C#4]e [E3 G3 C#4]e [C#3 E3 A#3]e [C#3 E3 A#3]e [C3 E3 A3]e [C3 E3 A3]e | P [B1 B2]e [A3 C4 F#4 A4]e [A3 C4 F#4 A4]e * [A3 C4 F#4 A4]e [G3 B3 D#4 F#4]e [G3 B3 E4]e [G3 B3 E4]e [G3 B3 E4]e | [A3 C4 E4]e [A3 C4 E4]e P A2e * [E3 F#3 C4]e [B2 E3 B3]e [B2 E3 B3]e [C3 E3 A3]e [C3 E3 A3]e | P [B2 E3 B3]e [B2 E3 B3]e [B2 E3 B3]e * [B2 E3 B3]e [C3 E3 A3]e [C3 E3 A3]e [C3 E3 A3]e [C3 E3 A3]e | P [B2 E3 B3]e [B2 E3 B3]e [B2 E3 B3]e * [B2 E3 B3]e P [B2 D#3 B3]e [B2 D#3 B3]e [B2 D#3 A3]e * [B2 D#3 A3]e | P [C3 G3]e [C3 G3]e [C3 G3]e [C3 G3]e [C3 Bb3]e [C3 Bb3]e * [C3 E3 A3]e [C3 E3 A3]e | [B2 E3 A3]e [B2 E3 A3]e [B2 E3 G#3]e [B2 E3 G#3]e P [B2 E3 G3]e [B2 E3 G3]e [B2 E3 G3]e * [B2 E3 G3]e | [Bb2 C3 G3]h rh |
      [B1 B2]h [B1 F#2 B2]h | [E1 E2]w |`,
      `rq | rw | rw | rw | rw | rw | rw | rw |
      rw | rw | rw | rw | rw | rw | rw | rw |
      rw | rw | rw | rw | rw | rw | rw | rw |
      [E3 F#3 B3]h [D#3 F#3 B3]h | [E3 G3 B3]w |`,
    ],
    description: 'Preludium e-moll op. 28 nr 4; przednutki pominięte, akordy przeniesione między pięcioliniami zgodnie ze źródłem. Źródło: Mutopia Project (Chop-28-4.ly).',
    skills: ['akordy', 'chromatyka', 'pedał', 'e-moll'],
  },
  // https://www.mutopiaproject.org/ftp/ChopinFF/O28/Chop-28-7/Chop-28-7-lys.zip
  {
    id: 'preludium-a-dur',
    title: 'Preludium A-dur',
    original: 'op. 28 nr 7',
    composer: 'Fryderyk Chopin',
    level: 4,
    bpm: 66,
    category: 'klasyka',
    timeSig: [3, 4],
    keySig: 3,
    keyName: 'A-dur',
    source: { ref: 'Mutopia Project: Chop-28-7 (wg Edition Peters)', url: 'https://www.mutopiaproject.org/ftp/ChopinFF/O28/Chop-28-7/Chop-28-7-lys.zip', license: 'domena publiczna', changes: 'przednutka pominięta, pedał i dynamika ze źródła' },
    R: [
      `E4q | C#5e. D5s [D4 G#4 B4]q [D4 G#4 B4]q | [D4 G#4 B4]h [D5 F#5]q | [B#4 D#5]e. [C#5 E5]s [C#5 A5]q [C#5 A5]q |
      [C#5 A5]h [E4 C#5]q | rq [F#4 D5]q [F#4 D5]q | [F#4 D5]h [D4 G#4]q | [D4 G#4]e. [C#4 A4]s [C#4 C#5]q [C#4 C#5]q |
      [C#4 C#5]h rq | C#5e. D5s rh | rh [D5 F#5]q | rq [A5 C#6]q [A5 C#6]q |
      [A#4 C#5]h [A#4 C#5]q | [A#4 C#5]e. [B4 D5]s [B4 F#5]q [A4 F#5]q | [G#4 F#5]h [D4 G#4]q | [D4 B4]e. [C#4 A4]s [C#5 A5]q [C#5 A5]q |
      [C#5 A5]h rq |`,
      `rq | rh. | rh. | rh. |
      rh. | [C#4 A#4]e. [D4 B4]s~ D4h~ | D4h rq | rh. |
      rh E4q~ | [E4 G#4]q [D4 G#4 B4]q [D4 G#4 B4]q | [D4 G#4 B4]h rq | [B#4 D#5]e. [C#5 E5]s~ [C#5 E5]h |
      [E5 A#5 C#6]h rq | rh. | rh. | rq A4h~ |
      A4h rq |`,
    ],
    L: `!p rq | P E2q [E3 E4]q [E3 E4]q | [E3 E4]h * rq | P A2q [A3 E4]q [A3 E4]q |
      [A3 E4]h * rq | P E2q [E3 B3]q [E3 B3]q | [E3 B3]h * rq | P A1q [E3 A3 E4]q [E3 A3 E4]q |
      [E3 A3 E4]h * rq | P E2q [E3 E4]q [E3 E4]q | [E3 E4]h * rq | P !< A2q [A3 E4 A4]q * [A3 E4 A4]q |
      !! P [F#3 C#4 E4 F#4]h * rq | P B1q [F#3 D4]q [F#3 B3 D4]q | [E3 B3 D4]h * rq | P A1q [E3 A3 E4]q [A3 E4]q |
      [A3 E4]h * rq |`,
    description: 'Najkrótsze z Preludiów Chopina: 16 taktów w rytmie mazurka, z przedtaktem. Prawa ręka gra akordy z melodią w górnym głosie, lewa — bas i akordy na drugą i trzecią miarę.',
    skills: ['akordy w prawej ręce', 'przedtakt', 'A-dur'],
  },
  // https://www.mutopiaproject.org/ftp/ChopinFF/O28/Chop-28-20/Chop-28-20.ly
  {
    id: 'preludium-c-moll',
    title: 'Preludium c-moll',
    original: 'op. 28 nr 20',
    composer: 'Fryderyk Chopin',
    level: 5,
    bpm: 46,
    category: 'klasyka',
    timeSig: [4, 4],
    keySig: -3,
    keyName: 'c-moll',
    source: { ref: 'Mutopia Project: Chop-28-20.ly (wg Edition Peters)', url: 'https://www.mutopiaproject.org/ftp/ChopinFF/O28/Chop-28-20/Chop-28-20.ly', license: 'domena publiczna', changes: 'pedał i dynamika ze źródła' },
    R: [
      `!ff [G3 C4 Eb4 G4]q [Ab3 C4 Eb4 Ab4]q [Eb4 G4]e. [D4 F4]s [Eb3 G3 C4 Eb4]q | [Eb3 Ab3 C4 Eb4]q [F3 Ab3 Db4 F4]q [C4 Eb4]e. [Bb3 Db4]s [C3 Eb3 Ab3 C4]q | !< [D3 F3 B3 D4]q [E3 G3 Bb3 C4 E4]q G4e. F4s [G3 C4 Eb4]q | [F#3 C4 D4]q [G3 B3 D4 G4]q !! B4e. A4s [B3 D4 G4]q |
      !p [Eb4 G4 Eb5]q [Eb4 Ab4 Eb5]q [D4 D5]q [D4 G4 D5]q | [C4 G4 C5]q [C4 D4 F#4 D5]q [D4 G4 B4]e. [C4 A4]s [B3 D4 G4]q | [C4 G4 C5]q [Ab3 C4 Ab4]q [G3 D4]q [G3 C4 Eb4]q | [Eb3 Ab3 C4 Eb4]q [F3 Ab3 Db4 F4]q Eb4e. D4s [Eb3 G3 C4]q |
      !pp [Eb4 G4 Eb5]q [Eb4 Ab4 Eb5]q [D4 D5]q [D4 G4 D5]q | [C4 G4 C5]q [C4 D4 F#4 D5]q [D4 G4 B4]e. [C4 A4]s [B3 D4 G4]q | [C4 G4 C5]q [Ab3 C4 Ab4]q !< [G3 D4]q [G3 C4 Eb4]q | [Eb3 Ab3 C4 Eb4]q [F3 Ab3 Db4 F4]q Eb4e. D4s !! [Eb3 G3 C4]q |
      [C4 Eb4 G4 C5]w |`,
      `rh [G3 B3]q rq | rh [Db3 Eb3 G3]q rq | rh [Ab3 C4]q rq | rh [C4 D4 F#4]q rq |
      rh Ab4e. F#4s rq | rw | rh G4e. F4s rq | rh [F3 G3 B3]q rq |
      rh Ab4e. F#4s rq | rw | rh G4e. F4s rq | rh [F3 G3 B3]q rq |
      rw |`,
    ],
    L: `P [C2 C3]q ^ [F1 F2]q ^ [G1 G2]q ^ [C2 G2 C3]q | ^ [Ab1 Ab2]q * [Db1 Db2]q [Eb1 Eb2]q [Ab1 Ab2]q | [G1 G2]q [C1 C2]q [F1 F2]q [C2 C3]q | [D2 A2 D3]q [G1 G2]q [D1 D2]q [G1 G2]q |
      [C2 C3]q [C3 C4]q [B2 B3]q [Bb2 Bb3]q | [A2 A3]q [Ab2 Ab3]q [G2 G3]q [F2 F3]q | [Eb2 Eb3]q [F2 F3]q [B1 B2]q [C2 C3]q | [Ab1 Ab2]q [Db1 Db2]q [G1 G2]q [C1 C2]q |
      [C2 C3]q [C3 C4]q [B2 B3]q [Bb2 Bb3]q | [A2 A3]q [Ab2 Ab3]q [G2 G3]q [F2 F3]q | [Eb2 Eb3]q [F2 F3]q [B1 B2]q [C2 C3]q | [Ab1 Ab2]q [Db1 Db2]q [G1 G2]q P [C1 C2]q |
      * [C3 G3]w |`,
    description: 'Trzynaście taktów uroczystych akordów, od fortissimo do pianissimo. Prawa ręka gra cztery dźwięki naraz, lewa — oktawy w basie.',
    skills: ['akordy czterodźwiękowe', 'oktawy w lewej ręce', 'c-moll'],
  },
  // https://www.mutopiaproject.org/ftp/BurgmullerJFF/O100/25EF-01/25EF-01.ly
  {
    id: 'burgmuller-szczerosc',
    title: 'Szczerość',
    original: 'La candeur, op. 100 nr 1',
    composer: 'Friedrich Burgmüller',
    level: 4,
    bpm: 120,
    category: 'klasyka',
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Mutopia Project: 25EF-01.ly (wg Collection Litolff, XIX w.)', url: 'https://www.mutopiaproject.org/ftp/BurgmullerJFF/O100/25EF-01/25EF-01.ly', license: 'domena publiczna', changes: 'powtórzenia rozpisane' },
    R: [
      `G5e E5e D5e C5e G5e E5e D5e C5e | C6e A5e G5e F5e C6e A5e G5e F5e | G5e E5e D5e C5e B4e C5e E5e F5e | G5e E5e D5e C5e B4e C5e D5e E5e |
      G5e F5e E5e D5e G5e F5e E5e D5e | F5e E5e D5e C5e F5e E5e D5e C5e | B4e A4e C5e B4e D5e C5e B4e A4e | G4e B4e C5e D5e G5q rq |
      G5e E5e D5e C5e G5e E5e D5e C5e | C6e A5e G5e F5e C6e A5e G5e F5e | G5e E5e D5e C5e B4e C5e E5e F5e | G5e E5e D5e C5e B4e C5e D5e E5e |
      G5e F5e E5e D5e G5e F5e E5e D5e | F5e E5e D5e C5e F5e E5e D5e C5e | B4e A4e C5e B4e D5e C5e B4e A4e | G4e B4e C5e D5e G5q rq |
      F5e D5e C5e B4e F5e D5e C5e B4e | [C5 E5]w | F5e D5e C5e B4e F5e D5e C5e B4e | [C5 E5]w |
      G5h F#5h | A5e G5e C5e D5e F5e E5e G4e A4e | C5e B4e G4e A4e C5e B4e E5e D5e | E5h. rq |
      F5e D5e C5e B4e F5e D5e C5e B4e | [C5 E5]w | F5e D5e C5e B4e F5e D5e C5e B4e | [C5 E5]w |
      G5h F#5h | A5e G5e C5e D5e F5e E5e G4e A4e | C5e B4e G4e A4e C5e B4e E5e D5e | C5e B4e C5e D5e E5e F5e G5e C5e |
      F5e D5e C5e B4e F5e D5e C5e B4e | C5e B4e C5e D5e E5e F5e G5e C5e | F5e D5e C5e B4e F5e D5e C5e B4e | C5q rq rh |
      [G4 C5 E5]h rh | [E4 C5]w |`,
      `rw | rw | rw | rw |
      rw | rw | rw | rw |
      rw | rw | rw | rw |
      rw | rw | rw | rw |
      rw | rw | rw | rw |
      re Eb5e D5e C5e re Eb5e D5e C5e | rw | rw | rw |
      rw | rw | rw | rw |
      re Eb5e D5e C5e re Eb5e D5e C5e | rw | rw | rw |
      rw | rw | rw | rw |
      rw | rw |`,
    ],
    L: `[C3 E3 G3]w | [C3 F3 A3]w | [C3 E3 G3]w~ | [C3 E3 G3]w |
      [B2 F3 G3]w | [C3 E3 G3]w | [D3 F#3 C4]w | [G3 B3]h. rq |
      [C3 E3 G3]w | [C3 F3 A3]w | [C3 E3 G3]w~ | [C3 E3 G3]w |
      [B2 F3 G3]w | [C3 E3 G3]w | [D3 F#3 C4]w | [G3 B3]h. rq |
      G3e B3e C4e D4e G3e B3e C4e D4e | G3e A3e B3e C4e D4e C4e E4e C4e | G3e B3e C4e D4e G3e B3e C4e D4e | G3e A3e B3e C4e D4e C4e E4e C4e |
      A3h [A3 C4]h | [G3 C4 E4]w | [G3 F4]h [G3 F4]h | C4e E4e F4e G4e C4q rq |
      G3e B3e C4e D4e G3e B3e C4e D4e | G3e A3e B3e C4e D4e C4e E4e C4e | G3e B3e C4e D4e G3e B3e C4e D4e | G3e A3e B3e C4e D4e C4e E4e C4e |
      A3h [A3 C4]h | [G3 C4 E4]w | [G3 F4]h [G3 F4]h | [C4 E4]h rh |
      [C4 F4 Ab4]h [C4 F4 Ab4]h | [C4 E4 G4]w | [C4 F4 Ab4]h [C4 F4 Ab4]h | [C4 E4 G4]q rq C3e E3e F3e G3e |
      C3h C3e E3e F3e G3e~ | [G3 C3]w |`,
    description: 'Pierwsza z 25 łatwych etiud op. 100: płynne ósemki prawej ręki nad akordami lewej, potem melodia w lewej ręce. Uczy równości palców i spokojnej frazy.',
    skills: ['ósemki legato', 'akordy w lewej ręce', 'powtórzenia'],
  },
  // https://www.mutopiaproject.org/ftp/BurgmullerJFF/O100/25EF-02/25EF-02.ly
  {
    id: 'burgmuller-arabeska',
    title: 'Arabeska',
    original: 'L’arabesque, op. 100 nr 2',
    composer: 'Friedrich Burgmüller',
    level: 5,
    bpm: 96,
    category: 'klasyka',
    timeSig: [2, 4],
    keySig: 0,
    keyName: 'a-moll',
    source: { ref: 'Mutopia Project: 25EF-02.ly (wg Collection Litolff, XIX w.)', url: 'https://www.mutopiaproject.org/ftp/BurgmullerJFF/O100/25EF-02/25EF-02.ly', license: 'domena publiczna', changes: 'powtórzenia rozpisane' },
    R: `rh | rh | A4s B4s C5s B4s A4e re | A4s B4s C5s D5s E5e re | D5s E5s F5s G5s A5e re | A5s B5s C6s D6s E6e re |
      re E5e E5e F5e | D5e re D5q~ | D5e G5e D5e E5e | C5e re E5q | A4s B4s C5s B4s A4e re | A4s B4s C5s D5s E5e re |
      D5s E5s F5s G5s A5e re | A5s B5s C6s D6s E6e re | re E5e E5e F5e | D5e re D5q~ | D5e G5e D5e E5e | C5q C6e re |
      E5q. B4e | C5q. A4e | E5q. B4e | C5q. A4e | A5q. E5e | F5q. E5e |
      D5e C5e B4e A4e | G#4q E5q | A4s B4s C5s B4s A4e re | A4s B4s C5s D5s E5e re | D5s E5s F5s G5s A5e re | A5s B5s C6s D6s E6e re |
      re B4e B4e C5e | A4q E5q~ | E5e B4e B4e C5e | A4h | E5q. B4e | C5q. A4e |
      E5q. B4e | C5q. A4e | A5q. E5e | F5q. E5e | D5e C5e B4e A4e | G#4q E5q |
      A4s B4s C5s B4s A4e re | A4s B4s C5s D5s E5e re | D5s E5s F5s G5s A5e re | A5s B5s C6s D6s E6e re | re B4e B4e C5e | A4q E5q~ |
      E5e B4e B4e C5e | A4s B4s C5s B4s A4e re | D5s E5s F5s G5s A5e re | A5s B5s C6s B5s A5e re | D6s E6s F6s G6s A6e re | E4s D4s C4s B3s A3e re |
      [C5 A5]h |`,
    L: `[A3 C4 E4]q [A3 C4 E4]q | [A3 C4 E4]q [A3 C4 E4]q | [A3 C4 E4]q [A3 C4 E4]q | [A3 C4 E4]q [A3 C4 E4]q | [A3 D4 F4]q [A3 D4 F4]q | [A3 C4 E4]q [A3 C4 E4]q |
      [G3 C4 E4]q [G3 C4 E4]q | [G3 B3 F4]q [G3 B3 F4]q | [G3 B3 F4]q [G3 B3 F4]q | [C4 E4]e re E4q | [A3 C4 E4]q [A3 C4 E4]q | [A3 C4 E4]q [A3 C4 E4]q |
      [A3 D4 F4]q [A3 D4 F4]q | [A3 C4 E4]q [A3 C4 E4]q | [G3 C4 E4]q [G3 C4 E4]q | [G3 B3 F4]q [G3 B3 F4]q | [G3 B3 F4]q [G3 B3 F4]q | [C4 E4]q. re |
      G#3s A3s B3s A3s G#3e re | A3s B3s C4s D4s E4e re | G#3s A3s B3s A3s G#3e re | A3s B3s C4s D4s E4e re | C#4s D4s E4s D4s C#4e re | D4s E4s F4s G4s A4e G4e |
      F4e E4e D4e D#4e | E4e D4e C4e B3e | [A3 C4 E4]q [A3 C4 E4]q | [A3 C4 E4]q [A3 C4 E4]q | [A3 D4 F4]q [A3 D4 F4]q | [A3 C4 E4]q [A3 C4 E4]q |
      [A3 D4 E4]q [A3 D4 E4]q | [A3 C4 E4]q [A3 C4 E4]q | [A3 D4 E4]q [A3 D4 E4]q | [A3 C4 E4]q [A3 C4 E4]q | G#3s A3s B3s A3s G#3e re | A3s B3s C4s D4s E4e re |
      G#3s A3s B3s A3s G#3e re | A3s B3s C4s D4s E4e re | C#4s D4s E4s D4s C#4e re | D4s E4s F4s G4s A4e G4e | F4e E4e D4e D#4e | E4e D4e C4e B3e |
      [A3 C4 E4]q [A3 C4 E4]q | [A3 C4 E4]q [A3 C4 E4]q | [A3 D4 F4]q [A3 D4 F4]q | [A3 C4 E4]q [A3 C4 E4]q | [A3 D4 E4]q [A3 D4 E4]q | [A3 C4 E4]q [A3 C4 E4]q |
      [A3 D4 E4]q [A3 D4 E4]q | [A3 C4 E4]q [A3 C4 E4]q | [A3 D4 F4]q [A3 D4 F4]q | [A3 C4 E4]q [A3 C4 E4]q | [A3 D4 F4]q [A3 D4 F4]q | E3s D3s C3s B2s A2e re |
      [A3 E4]h |`,
    description: 'Żywa etiuda w a-moll: szesnastkowe figury przechodzą z prawej ręki do lewej, a akordy grane są krótko. Jedna z najpopularniejszych etiud dla uczniów.',
    skills: ['szesnastki', 'figura w lewej ręce', 'a-moll'],
  },
];
