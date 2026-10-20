import type { SongDef } from '../../music/types';

/**
 * Polskie piosenki ludowe, dziecięce i kolędy. Melodie są w domenie publicznej; basy i palcowanie są własne.
 * Kolędy i mazurek przepisano z zapisów w polskiej Wikipedii (CC BY-SA 4.0), które opierają się na śpiewnikach
 * z lat 1833–1940 — źródło każdego utworu jest w polu `source` i w docs/tresci.md.
 */
export const FOLK_SONGS: SongDef[] = [
  // ───────────── Poziom 1 ─────────────
  {
    id: 'pije-kuba',
    title: 'Pije Kuba do Jakuba',
    composer: 'Melodia ludowa',
    level: 1,
    category: 'ludowe',
    bpm: 160,
    timeSig: [4, 4],
    keySig: 1,
    keyName: 'G-dur',
    source: { ref: 'Melodia biesiadna (nagrania od 1915 r.)', license: 'opracowanie własne', changes: 'tylko pierwsza część, bez refrenu' },
    description: 'Wesoła piosenka biesiadna (pierwsza część, bez refrenu „A kto nie wypije”); tylko prawa ręka w pozycji D–G.',
    skills: ['pozycja D–G', 'ćwierćnuty', 'Fis'],
    R: `G4q@4 G4q F#4q@3 D4q@1 | G4q@4 G4q F#4q@3 D4q@1 | E4q@2 E4q F#4q@3 F#4q | G4h@4 G4h |
        G4q@4 G4q F#4q@3 D4q@1 | G4q@4 G4q F#4q@3 D4q@1 | E4q@2 E4q F#4q@3 F#4q | G4h@4 G4h |`,
  },
  {
    id: 'stary-niedzwiedz',
    title: 'Stary niedźwiedź mocno śpi (pierwsza fraza)',
    composer: 'Melodia ludowa',
    level: 1,
    category: 'dziecięce',
    bpm: 160,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Melodia ludowa (zabawa dziecięca)', license: 'opracowanie własne', changes: 'tylko pierwsza fraza' },
    description: 'Pierwsza fraza zabawy z niedźwiedziem, zagrana dwa razy — cała w pozycji C.',
    skills: ['pozycja C', 'cała nuta', 'powtórzenie frazy'],
    R: `C4q@1 E4q@3 E4q E4q | F4h@4 D4h@2 | C4w@1 |
        C4q@1 E4q@3 E4q E4q | F4h@4 D4h@2 | C4w@1 |`,
  },

  // ───────────── Poziom 2 ─────────────
  {
    id: 'mam-chusteczke',
    title: 'Mam chusteczkę haftowaną',
    original: 'A-Tisket, A-Tasket',
    composer: 'Melodia tradycyjna (USA)',
    level: 2,
    category: 'dziecięce',
    bpm: 100,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Melodia tradycyjna (USA, XIX w.), polska zabawa w kole', license: 'opracowanie własne' },
    description: 'Polska zabawa w kole na melodię amerykańskiej rymowanki; ósemki i proste basy.',
    skills: ['ósemki', 'basy C–A–D–G', 'zmiana pozycji'],
    R: `E4e@3 G4e@5 G4e G4e E4e G4e G4e G4e | A4e@5 G4e F4e@4 E4e F4q@4 D4q@2 |
        D4e@1 F4e@3 F4e F4e D4e F4e F4e F4e | G4e@4 F4e E4e@3 D4e E4q@2 C4q@1 |`,
    L: `C3w@5 | A2h@5 D3h@2 | G2h@5 D3h@2 | C3w@5 |`,
  },
  // ───────────── Poziom 3 ─────────────
  {
    id: 'lulajze-jezuniu',
    title: 'Lulajże, Jezuniu',
    composer: 'Kolęda polska',
    level: 3,
    category: 'świąteczne',
    bpm: 84,
    timeSig: [3, 4],
    keySig: -1,
    keyName: 'F-dur',
    source: { ref: 'Najstarsze polskie kolędy z nutami (1940), s. 12 — wg zapisu w Wikipedii (pl)', url: 'https://pl.wikipedia.org/wiki/Lulaj%C5%BCe,_Jezuniu', license: 'CC BY-SA 4.0', changes: 'refren bez powtórzenia, bas własny' },
    description: 'Kołysanka w metrum 3/4 — tę melodię Chopin zacytował w Scherzu h-moll op. 20. Prawa ręka zmienia pozycję po każdej frazie, lewa gra bas F–B–C.',
    skills: ['metrum 3/4', 'ćwierćnuta z kropką', 'zmiana pozycji'],
    R: `A4q@3 A4q A4q | Bb4q@4 Bb4q. A4e@3 | G4q@2 G4q G4q | Bb4q@4 A4q@3 rq |
        F4q@3 F4q F4q | G4q@4 G4q. F4e@3 | E4q@2 D4q@1 E4q@2 | G4q@4 F4q@3 rq |
        C5q@4 C5q C5q | D5q@5 D5q. C5e@4 | Bb4q@3 Bb4q D5q@5 | D5q@5 C5q@4 rq |
        A4q@2 A4q A4q | Bb4q@3 Bb4q. A4e@2 | G4q@1 C5q.@4 Bb4e@3 | Bb4q@3 A4q@2 rq |`,
    L: `F2h.@5 | Bb2h.@2 | C3h.@1 | C3q@1 F2h@5 | F2h. | C3h.@1 | C3h. | C3q@1 F2h@5 |
        F2h.@5 | Bb2h.@2 | Bb2h. | Bb2q@2 F2h@5 | F2h. | Bb2h.@2 | C3h.@1 | C3q@1 F2h@5 |`,
  },
  {
    id: 'przybiezeli-do-betlejem',
    title: 'Przybieżeli do Betlejem',
    composer: 'Kolęda polska',
    level: 3,
    category: 'świąteczne',
    bpm: 120,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Najstarsze polskie kolędy z nutami (1940), s. 10 — wg zapisu w Wikipedii (pl)', url: 'https://pl.wikipedia.org/wiki/Przybie%C5%BCeli_do_Betlejem', license: 'CC BY-SA 4.0', changes: 'transpozycja z Es-dur do C-dur, oktawę wyżej, dwa takty 2/4 w jednym takcie 4/4, bez powtórzeń, bas własny' },
    description: 'Żywa kolęda z ósemkami i refrenem „Chwała na wysokości”; melodia przeniesiona o oktawę wyżej.',
    skills: ['ósemki', 'zmiany pozycji', 'bas na zmianę'],
    R: `C5e@2 B4e@1 C5e@2 D5e@3 E5e@4 D5e@3 E5e@4 F5e@5 | G5q@3 A5q@4 G5h@3 |
        C5e@2 B4e@1 C5e@2 D5e@3 E5e@4 D5e@3 E5e@4 F5e@5 | G5q@3 A5q@4 G5h@3 |
        C6q@5 G5e@3 G5e A5e@4 G5e@3 F5e@2 E5e@1 | F5q@3 F5e F5e G5e@4 F5e@3 E5e@2 D5e@1 |
        E5q@2 F5q@3 G5h@4 | E5q@3 D5q@2 C5h@1 |`,
    L: `C3w@1 | F2h@5 C3h@1 | C3w | F2h@5 C3h@1 | C3h@1 A2h@3 | D3h@1 G2h@4 | C3q@1 F2q@5 C3h@1 | C3q@1 G2q@4 C3h@1 |`,
  },
  {
    id: 'pojdzmy-wszyscy',
    title: 'Pójdźmy wszyscy do stajenki',
    composer: 'Kolęda polska',
    level: 3,
    category: 'świąteczne',
    bpm: 120,
    timeSig: [4, 4],
    keySig: 1,
    keyName: 'G-dur',
    source: { ref: 'Kolęda polska (XIX w.)', license: 'opracowanie własne' },
    description: 'Radosna kolęda w G-dur: ćwierćnuty z kropką, skok o kwartę i Fis; proste basy.',
    skills: ['ćwierćnuta z kropką', 'skok o kwartę', 'Fis'],
    R: `D4q@1 E4q@2 D4q E4q | D4q.@1 G4e@4 B4q@5 G4q@4 | D4q@1 E4q@2 D4q E4q | D4q.@1 G4e@4 B4q@5 G4q@4 |
        C5q.@5 B4e@4 A4q@3 A4q | B4q.@4 A4e@3 G4q@2 G4q | F#4q@1 F#4q E4q@1 F#4q@2 | G4q.@3 A4e@4 B4q@5 B4q |
        C5q.@5 B4e@4 A4q@3 A4q | B4q.@4 A4e@3 G4q@2 G4q | F#4q@1 F#4q E4q@1 F#4q@2 | G4q.@3 A4e@4 B4q@5 G4q@3 |`,
    L: `G2w@5 | G2w | G2w | G2w | A2h@5 D3h@2 | G2h@5 E3h@2 | D3w@2 | G2h@5 E3h@2 | A2h@5 D3h@2 | G2h@5 E3h@2 | D3w@2 | G2w@5 |`,
  },

  // ───────────── Kolędy i mazurek z udokumentowanych zapisów (Wikipedia, śpiewniki 1833–1940) ─────────────
  {
    id: 'aniol-pasterzom',
    title: 'Anioł pasterzom mówił',
    composer: 'Kolęda polska',
    level: 2,
    category: 'świąteczne',
    bpm: 90,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Najstarsze polskie kolędy z nutami (1940), s. 7 — wg zapisu w Wikipedii (pl)', url: 'https://pl.wikipedia.org/wiki/Anio%C5%82_pasterzom_m%C3%B3wi%C5%82', license: 'CC BY-SA 4.0', changes: 'transpozycja z F-dur do C-dur, druga część bez powtórzenia, bas własny' },
    description: 'Jedna z najstarszych polskich kolęd: słowa z XVI wieku, melodia znana z XVII-wiecznej tabulatury organowej. Same ćwierćnuty i półnuty; w czwartym takcie pojawia się Fis.',
    skills: ['ćwierćnuty i półnuty', 'pozycje C i D', 'krzyżyk przygodny'],
    R: `C4q@1 C4q D4q@2 D4q | E4q@3 D4q@2 C4h@1 | G4q@4 G4q A4q@5 A4q | G4q@4 F#4q@3 G4h@4 |
        G4q@4 G4q A4h@5 | G4q@4 G4q F4q@3 F4q | E4q@2 E4q D4h@1 | G4q@4 G4q F4q@3 F4q | E4q@2 E4q D4h@1 |
        G4h@4 E4q@2 F4q@3 | E4q@3 D4q@2 C4h@1 |`,
    L: `C3h@5 G3h@1 | C3w@5 | C3h@5 F3h@2 | G3w@1 |
        C3h@5 F3h@2 | C3h@5 G3h@1 | C3h G3h | C3h G3h | C3h G3h | C3h.@5 G3q@1 | C3q@5 G3q@1 C3h@5 |`,
  },
  {
    id: 'gdy-sie-chrystus-rodzi',
    title: 'Gdy się Chrystus rodzi',
    composer: 'Kolęda polska',
    level: 2,
    category: 'świąteczne',
    bpm: 100,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Najstarsze polskie kolędy z nutami (1940), s. 14 — wg zapisu w Wikipedii (pl)', url: 'https://pl.wikipedia.org/wiki/Gdy_si%C4%99_Chrystus_rodzi', license: 'CC BY-SA 4.0', changes: 'transpozycja z D-dur do C-dur, bas własny' },
    description: 'Kolęda z refrenem „Gloria in excelsis Deo” — jej melodię nazywa się czasem starofrancuską. Cała mieści się w oktawie C4–C5, a lewa ręka gra długie dźwięki C, F i G.',
    skills: ['ćwierćnuta z kropką', 'zmiana pozycji', 'oktawa C4–C5'],
    R: `G4q@2 E4q@1 C5q.@5 A4e@3 | A4h@3 G4q@2 rq | E4q@3 E4q F4q.@4 D4e@2 | D4h@2 C4q@1 rq |
        G4q@2 E4q@1 C5q.@5 A4e@3 | A4h@3 G4q@2 rq | E4q@3 E4q F4q.@4 D4e@2 | D4h@2 C4q@1 rq |
        D4q@2 D4q F4q@4 D4q@2 | E4q@3 E4q G4q@5 E4q@3 | D4q@2 D4q F4q@4 D4q@2 | E4q@3 E4q G4q@5 E4q@3 |
        G4q.@3 G4e G4h | A4q.@4 A4e A4h | B4q.@5 B4e B4h | A4q@4 G4q@3 A4q@4 F4q@2 | E4h@3 D4h@2 | C4h.@1 rq |`,
    L: `C3w@5 | F3h@2 C3h@5 | C3h G3h@1 | G3h C3h@5 | C3w | F3h@2 C3h@5 | C3h G3h@1 | G3h C3h@5 |
        G3w@1 | C3w@5 | G3w@1 | C3w@5 |
        C3w@5 | F3w@2 | G3w@1 | F3w@2 | C3h@5 G3h@1 | C3h.@5 rq |`,
  },
  {
    id: 'wsrod-nocnej-ciszy',
    title: 'Wśród nocnej ciszy',
    composer: 'Kolęda polska',
    level: 3,
    category: 'świąteczne',
    bpm: 88,
    timeSig: [2, 4],
    keySig: 0,
    keyName: 'C-dur',
    source: { ref: 'Najstarsze polskie kolędy z nutami (1940), s. 9 (pierwodruk 1853, Śpiewnik kościelny ks. M.M. Mioduszewskiego) — wg zapisu w Wikipedii (pl)', url: 'https://pl.wikipedia.org/wiki/W%C5%9Br%C3%B3d_nocnej_ciszy', license: 'CC BY-SA 4.0', changes: 'transpozycja z B-dur do C-dur, bas własny' },
    description: 'Kolęda z przełomu XVIII i XIX wieku w metrum 2/4: spokojna zwrotka i żywszy refren z rytmem punktowanym. Melodia mieści się na pięciolinii, od G do F.',
    skills: ['metrum 2/4', 'rytm punktowany', 'pozycja rozszerzona'],
    R: `C5q@2 D5e@3 B4e@1 | C5q@2 G4q@1 | E5e@4 E5e F5e@5 D5e@3 | E5q@4 rq |
        C5q@2 D5e@3 B4e@1 | C5q@2 G4q@1 | E5e@4 E5e F5e@5 D5e@3 | E5q@4 rq |
        C5e@2 E5e@4 C5e E5e | F5e.@5 D5s@3 B4e@2 G4e@1 | C5e@2 E5e@4 C5e E5e | F5e.@5 D5s@3 B4e@2 G4e@1 | C5e@2 C5e D5e@3 D5e | C5q@2 rq |
        C5e@2 E5e@4 C5e E5e | F5e.@5 D5s@3 B4e@2 G4e@1 | C5e@2 E5e@4 C5e E5e | F5e.@5 D5s@3 B4e@2 G4e@1 | C5e@2 C5e D5e@3 D5e | C5q@2 rq |`,
    L: `C3h@2 | C3h | C3q G2q@5 | C3h@2 | C3h | C3h | C3q G2q@5 | C3h@2 |
        C3h | G2h@5 | C3h@2 | G2h@5 | C3q@2 G2q@5 | C3h@2 |
        C3h | G2h@5 | C3h@2 | G2h@5 | C3q@2 G2q@5 | C3h@2 |`,
  },
  {
    id: 'dzisiaj-w-betlejem',
    title: 'Dzisiaj w Betlejem',
    composer: 'Kolęda polska',
    level: 3,
    category: 'świąteczne',
    bpm: 112,
    timeSig: [3, 4],
    keySig: 1,
    keyName: 'G-dur',
    source: { ref: 'Najstarsze polskie kolędy z nutami (1940), s. 20 (tekst w śpiewniku ks. J. Siedleckiego, 1878) — wg zapisu w Wikipedii (pl)', url: 'https://pl.wikipedia.org/wiki/Dzisiaj_w_Betlejem', license: 'CC BY-SA 4.0', changes: 'refren bez powtórzenia, bas własny' },
    description: 'Radosna kolęda w metrum 3/4: zwrotka powtórzona dwa razy, potem refren „Chrystus się rodzi, nas oswobodzi”. Dużo ósemek i dwie pozycje prawej ręki.',
    skills: ['metrum 3/4', 'ósemki', 'zmiana pozycji'],
    R: `G4q@4 G4e D4e@1 G4e@4 A4e@5 | B4q@2 B4e A4e@1 B4e@2 C5e@3 | D5e@4 E5e@5 D5q@4 C5q@3 | B4q@2 A4q@1 rq |
        G4q@4 G4e D4e@1 G4e@4 A4e@5 | B4q@2 B4e A4e@1 B4e@2 C5e@3 | D5e@4 E5e@5 D5q@4 C5q@3 | B4q@2 A4q@1 rq |
        D5q@4 D5e C5e@3 B4e@2 A4e@1 | G4q@4 G4e D4e@1 G4e@4 B4e@5 | D5q@4 D5e C5e@3 B4e@2 A4e@1 | G4q@4 G4e D4e@1 G4e@4 B4e@5 |
        C5e@3 E5e@5 D5e@4 C5e@3 B4e@2 C5e@3 | C5e@3 E5e@5 D5e@4 C5e@3 B4e@2 C5e@3 | D5e@4 D5e E5q@5 D5q@4 | C5q@3 B4q@2 A4q@1 | G4h@1 rq |`,
    L: `G2h.@5 | G2h. | D3h.@1 | G2q@5 D3h@1 | G2h.@5 | G2h. | D3h.@1 | G2q@5 D3h@1 |
        D3h.@1 | G2h.@5 | D3h.@1 | G2h.@5 | C3h.@2 | C3h. | D3h.@1 | D3h. | G2h@5 rq |`,
  },
  {
    id: 'jezus-malusienki',
    title: 'Jezus malusieńki',
    composer: 'Kolęda polska',
    level: 3,
    category: 'świąteczne',
    bpm: 90,
    timeSig: [3, 4],
    keySig: 0,
    keyName: 'a-moll',
    source: { ref: 'Pastorałka z XVIII-wiecznych rękopisów — wg zapisu w Wikipedii (pl)', url: 'https://pl.wikipedia.org/wiki/Jezus_malusie%C5%84ki', license: 'CC BY-SA 4.0', changes: 'transpozycja z c-moll do a-moll, bas własny' },
    description: 'Pastorałka znana z XVIII-wiecznych rękopisów krakowskich karmelitanek. Zaczyna się w a-moll z podwyższonym Gis, a druga część kończy się w C-dur — posłuchaj, jak zmienia się nastrój.',
    skills: ['a-moll z Gis', 'ósemki', 'zmiana pozycji'],
    R: `C5e@5 B4e@4 A4q@3 G#4e@2 A4e@3 | B4q@4 E4h@1 | C5e@5 B4e@4 A4q@3 G#4e@2 A4e@3 | B4q@4 E4h@1 |
        D4e@1 E4e@2 F4q@3 F4q | E4e@2 F4e@3 G4q@4 G4q | A4e@5 G4e@4 F4q@3 E4q@2 | D4q@2 C4h@1 |
        D4e@1 E4e@2 F4q@3 F4q | E4e@2 F4e@3 G4q@4 G4q | A4e@5 G4e@4 F4q@3 E4q@2 | D4q@2 C4h@1 |`,
    L: `A2h.@5 | E3h.@1 | A2h.@5 | E3h.@1 |
        D3h.@4 | C3h.@5 | F3h.@2 | G3q@1 C3h@5 | D3h.@4 | C3h.@5 | F3h.@2 | G3q@1 C3h@5 |`,
  },
  {
    id: 'w-zlobie-lezy',
    title: 'W żłobie leży',
    composer: 'Kolęda polska',
    level: 3,
    category: 'świąteczne',
    bpm: 100,
    timeSig: [3, 4],
    keySig: 1,
    keyName: 'G-dur',
    source: { ref: 'Najstarsze polskie kolędy z nutami (1940), s. 11 — wg zapisu w Wikipedii (pl)', url: 'https://pl.wikipedia.org/wiki/W_%C5%BC%C5%82obie_le%C5%BCy', license: 'CC BY-SA 4.0', changes: 'refren bez powtórzenia, bas własny' },
    description: 'Kolęda z XVII–XVIII wieku, tradycyjnie przypisywana Piotrowi Skardze, w rytmie poloneza. Ósemki na początku taktu i spokojny bas G–C–D w lewej ręce.',
    skills: ['rytm poloneza', 'ósemki', 'zmiana pozycji'],
    R: `D4e@1 D4e G4e@3 A4e@4 B4q@5 | A4e@2 G4e@1 A4e@2 B4e@3 C5q@4 | B4e@3 C5e@4 D5q@5 C5q@4 | B4e@3 A4e@2 G4h@1 |
        D4e@1 D4e G4e@3 A4e@4 B4q@5 | A4e@2 G4e@1 A4e@2 B4e@3 C5q@4 | B4e@3 C5e@4 D5q@5 C5q@4 | B4e@3 A4e@2 G4h@1 |
        D5q.@5 B4e@3 C5e@4 D5e@5 | E5e@5 D5e@4 C5e@3 B4e@2 C5q@3 | C5q.@3 A4e@1 B4e@2 C5e@3 | D5e@4 C5e@3 B4e@2 A4e@1 B4q@2 |
        B4e@2 C5e@3 D5q@4 C5q@3 | B4e@3 A4e@2 G4h@1 |`,
    L: `G2h.@5 | D3h.@1 | G2h@5 D3q@1 | D3q@1 G2h@5 | G2h.@5 | D3h.@1 | G2h@5 D3q@1 | D3q@1 G2h@5 |
        G2h.@5 | C3h.@2 | D3h.@1 | G2h.@5 | G2h@5 D3q@1 | D3q@1 G2h@5 |`,
  },
  {
    id: 'gdy-sliczna-panna',
    title: 'Gdy śliczna Panna',
    composer: 'Kolęda polska',
    level: 3,
    category: 'świąteczne',
    bpm: 80,
    timeSig: [4, 4],
    keySig: 1,
    keyName: 'G-dur',
    source: { ref: 'Najstarsze polskie kolędy z nutami (1940), s. 16 — wg zapisu w Wikipedii (pl)', url: 'https://pl.wikipedia.org/wiki/Gdy_%C5%9Bliczna_Panna', license: 'CC BY-SA 4.0', changes: 'bas własny' },
    description: 'Kołysanka z początku XVIII wieku z refrenem „Lili, lili, laj”. Spokojne ósemki, Fis w tonacji G-dur i kilka zmian pozycji prawej ręki.',
    skills: ['ósemki', 'Fis', 'zmiana pozycji'],
    R: `D4q@1 E4e@2 F#4e@3 G4q@4 G4q | A4e@2 C5e@4 B4e@3 A4e@2 A4q@2 G4q@1 |
        D4q@1 E4e@2 F#4e@3 G4q@4 G4q | A4e@2 C5e@4 B4e@3 A4e@2 A4q@2 G4q@1 |
        B4e@3 A4e@2 B4e@3 G4e@1 A4h@2 | F#4e@3 A4e@5 G4e@4 F#4e@3 E4q@2 D4q@1 |
        B4e@3 A4e@2 B4e@3 G4e@1 C5h@4 | B4e@3 D5e@5 C5e@4 B4e@3 A4q@2 G4q@1 |`,
    L: `D3h@1 G2h@5 | D3h.@1 G2q@5 | D3h@1 G2h@5 | D3h.@1 G2q@5 |
        G2h@5 D3h@1 | D3w@1 | G2h@5 C3h@2 | G2h@5 D3q@1 G2q@5 |`,
  },
  {
    id: 'bog-sie-rodzi',
    title: 'Bóg się rodzi',
    original: 'Pieśń o Narodzeniu Pańskim',
    composer: 'Kolęda polska',
    level: 3,
    category: 'świąteczne',
    bpm: 96,
    timeSig: [3, 4],
    keySig: -1,
    keyName: 'F-dur',
    source: { ref: 'Najstarsze polskie kolędy z nutami (1940), s. 8 — wg zapisu w Wikipedii (pl)', url: 'https://pl.wikipedia.org/wiki/Pie%C5%9B%C5%84_o_Narodzeniu_Pa%C5%84skim', license: 'CC BY-SA 4.0', changes: 'transpozycja z Es-dur do F-dur, bas własny' },
    description: 'Pastorałka do słów Franciszka Karpińskiego (1792) w rytmie poloneza; melodię przypisuje się Karolowi Kurpińskiemu. Zaczyna się skokiem o oktawę.',
    skills: ['rytm poloneza', 'skok o oktawę', 'dźwięk B w F-dur'],
    R: `F4e@1 F5e@5 F5q@5 E5e@4 D5e@3 | D5e@3 D5e D5q C5e@2 Bb4e@1 | A4e@1 C5e@2 F5e@5 C5e@3 Bb4e@2 A4e@1 | A4q@2 G4q@1 rq |
        F4e@1 F5e@5 F5q@5 E5e@4 D5e@3 | D5e@3 D5e D5q C5e@2 Bb4e@1 | A4e@1 C5e@2 F5e@5 C5e@3 Bb4e@2 A4e@1 | A4q@2 G4q@1 rq |
        Bb4q.@4 G4e@2 A4e@3 Bb4e@4 | C5e@5 C5e A4q@3 C5q@5 | Bb4q.@4 G4e@2 A4e@3 Bb4e@4 | C5e@5 C5e A4q@3 C5q@5 |
        Bb4q.@4 G4e@2 A4e@3 Bb4e@4 | C5e@5 C5e A4q@3 C5q@5 | Bb4q.@4 G4e@2 A4e@3 Bb4e@4 | C5e@5 E4e@1 G4q@3 F4q@2 |`,
    L: `F2h.@5 | Bb2h.@2 | F2h.@5 | F2q@5 C3h@1 | F2h.@5 | Bb2h.@2 | F2h.@5 | F2q@5 C3h@1 |
        C3h.@1 | F2h.@5 | C3h.@1 | F2h.@5 | C3h.@1 | F2h.@5 | C3h.@1 | C3h@1 F2q@5 |`,
  },
  {
    id: 'przepioreczka',
    title: 'Uciekła mi przepióreczka',
    composer: 'Melodia ludowa',
    level: 3,
    category: 'ludowe',
    bpm: 96,
    timeSig: [3, 4],
    keySig: -1,
    keyName: 'd-moll',
    source: { ref: 'K.J. Lipiński, Pieśni polskie i ruskie ludu galicyjskiego (Lwów 1833) — wg zapisu w Wikipedii (pl)', url: 'https://pl.wikipedia.org/wiki/Uciek%C5%82a_mi_przepi%C3%B3reczka_(piosenka)', license: 'CC BY-SA 4.0', changes: 'wartości podwojone (3/8 → 3/4), oktawę niżej, bas własny' },
    description: 'Ludowy mazurek z Galicji, zapisany przez Karola Lipińskiego w 1833 roku. Tonacja d-moll z podwyższonym Cis i zawadiacki rytm punktowany na początku taktu.',
    skills: ['d-moll z Cis', 'rytm mazurka', 'rytm punktowany'],
    R: `D4e.@1 E4s@2 F4q@3 F4q | G4e@4 F4e@3 E4q@2 D4q@1 | E4h@2 A4q@5 | E4h@2 A4q@5 |
        D4e.@1 E4s@2 F4q@3 F4q | G4e@5 F4e@4 E4e@3 D4e@2 C#4e@1 E4e@3 | D4h@2 D4q | D4h@2 D4q |`,
    L: `D3h.@2 | A2h@5 D3q@2 | A2h.@5 | A2h. | D3h.@2 | A2h.@5 | D3h.@2 | D3h. |`,
  },
];
