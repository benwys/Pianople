import type { SongDef } from '../../music/types';

/**
 * Polskie piosenki ludowe, dziecięce i kolędy (domena publiczna).
 * Melodie i rytm sprawdzone z zapisami nutowymi (lead sheet) z nutyoddarka.pl; tam, gdzie zapis był
 * nieczytelny, z zapisem literowym z nuty-keyboard-i-flet.blogspot.com. Źródła podano nad utworami.
 */
export const FOLK_SONGS: SongDef[] = [
  // ───────────── Poziom 1 ─────────────
  {
    // https://nutyoddarka.pl/wp-content/uploads/2023/03/pije_kuba_do_jakuba_nuty_akordy.webp (takty 1–8)
    id: 'pije-kuba',
    title: 'Pije Kuba do Jakuba',
    composer: 'Melodia ludowa',
    level: 1,
    category: 'ludowe',
    bpm: 160,
    timeSig: [4, 4],
    keySig: 1,
    keyName: 'G-dur',
    description: 'Wesoła piosenka biesiadna (pierwsza część, bez refrenu „A kto nie wypije”); tylko prawa ręka w pozycji D–G.',
    skills: ['pozycja D–G', 'ćwierćnuty', 'Fis'],
    R: `G4q@4 G4q F#4q@3 D4q@1 | G4q@4 G4q F#4q@3 D4q@1 | E4q@2 E4q F#4q@3 F#4q | G4h@4 G4h |
        G4q@4 G4q F#4q@3 D4q@1 | G4q@4 G4q F#4q@3 D4q@1 | E4q@2 E4q F#4q@3 F#4q | G4h@4 G4h |`,
  },
  {
    // https://nutyoddarka.pl/wp-content/uploads/2023/03/stary_niedzwiedz_mocno_spi_nuty_akordy.webp (takty 1–3)
    id: 'stary-niedzwiedz',
    title: 'Stary niedźwiedź mocno śpi (pierwsza fraza)',
    composer: 'Melodia ludowa',
    level: 1,
    category: 'dziecięce',
    bpm: 160,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    description: 'Pierwsza fraza zabawy z niedźwiedziem, zagrana dwa razy — cała w pozycji C.',
    skills: ['pozycja C', 'cała nuta', 'powtórzenie frazy'],
    R: `C4q@1 E4q@3 E4q E4q | F4h@4 D4h@2 | C4w@1 |
        C4q@1 E4q@3 E4q E4q | F4h@4 D4h@2 | C4w@1 |`,
  },

  // ───────────── Poziom 2 ─────────────
  {
    // https://nutyoddarka.pl/wp-content/uploads/2023/03/mam_chusteczke_haftowana_nuty_akordy.webp (takty 1–4)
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
    description: 'Polska zabawa w kole na melodię amerykańskiej rymowanki; ósemki i proste basy.',
    skills: ['ósemki', 'basy C–A–D–G', 'zmiana pozycji'],
    R: `E4e@3 G4e@5 G4e G4e E4e G4e G4e G4e | A4e@5 G4e F4e@4 E4e F4q@4 D4q@2 |
        D4e@1 F4e@3 F4e F4e D4e F4e F4e F4e | G4e@4 F4e E4e@3 D4e E4q@2 C4q@1 |`,
    L: `C3w@5 | A2h@5 D3h@2 | G2h@5 D3h@2 | C3w@5 |`,
  },
  {
    // https://nutyoddarka.pl/wp-content/uploads/2023/03/lulajze_jezuniu_nuty_akordy.webp
    // Takty 13–16 zasłonięte w podglądzie — mają te same akordy co 5–8 (A7 Dm G7 C) i ten sam tekst melodii zwrotki.
    id: 'lulajze-jezuniu',
    title: 'Lulajże, Jezuniu',
    composer: 'Kolęda polska',
    level: 2,
    category: 'świąteczne',
    bpm: 80,
    timeSig: [3, 4],
    keySig: 0,
    keyName: 'C-dur',
    description: 'Kołysanka w metrum 3/4 — Chopin zacytował ją w Scherzu h-moll. Zwrotka w pozycji D–A, refren w pozycji F.',
    skills: ['metrum 3/4', 'ósemki', 'zmiana pozycji'],
    R: `E4q@2 E4q E4q | G4q@4 F4e@3 E4e@2 F4q@3 | D4q@1 D4q F4q@3 | A4q@5 G4h@4 |
        E4q@2 E4q E4q | G4q@4 F4e@3 E4e@2 F4q@3 | D4q@1 G4q.@4 F4e@3 | F4q E4h@2 |
        G4q@2 G4q C5e@5 B4e@4 | A4q@3 A4q. G4e@2 | F4q@1 F4q A4q@3 | A4q G4h@2 |
        E4q@2 E4q E4q | G4q@4 F4e@3 E4e@2 F4q@3 | D4q@1 G4q.@4 F4e@3 | F4q E4h@2 |`,
    L: `C3h.@2 | D3h.@1 | G2h.@5 | C3h.@2 | A2h.@4 | D3h.@1 | G2h.@5 | C3h.@2 |
        C3h. | F2h.@5 | G2h.@4 | C3h.@2 | A2h.@4 | D3h.@1 | G2h.@5 | C3h.@2 |`,
  },

  // ───────────── Poziom 3 ─────────────
  {
    // https://nutyoddarka.pl/wp-content/uploads/2023/03/przybiezeli_do_betlejem_nuty_akordy.webp (rytm, akordy)
    // http://nuty-keyboard-i-flet.blogspot.com/2010/12/przybiezeli-do-betlejem.html (dźwięki „a pokój na ziemi”)
    id: 'przybiezeli-do-betlejem',
    title: 'Przybieżeli do Betlejem',
    composer: 'Kolęda polska',
    level: 3,
    category: 'świąteczne',
    bpm: 120,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    description: 'Żywa kolęda z ósemkami i refrenem „Chwała na wysokości”; melodia przeniesiona o oktawę wyżej.',
    skills: ['ósemki', 'zmiany pozycji', 'bas na zmianę'],
    R: `C5e@2 B4e@1 C5e@2 D5e@3 E5e@4 D5e@3 E5e@4 F5e@5 | G5q@3 A5q@4 G5h@3 |
        C5e@2 B4e@1 C5e@2 D5e@3 E5e@4 D5e@3 E5e@4 F5e@5 | G5q@3 A5q@4 G5h@3 |
        C6q@5 G5e@3 G5e A5e@4 G5e@3 F5e@2 E5e@1 | F5q@3 F5e A5e@5 G5e@4 F5e@3 E5e@2 D5e@1 |
        E5q@2 F5q@3 G5h@4 | E5q@3 D5q@2 C5h@1 |`,
    L: `C3w@1 | F2h@5 C3h@1 | C3w | F2h@5 C3h@1 | C3h@1 A2h@3 | D3h@1 G2h@4 | C3q@1 F2q@5 C3h@1 | C3q@1 G2q@4 C3h@1 |`,
  },
  {
    // https://nutyoddarka.pl/wp-content/uploads/2023/03/pojdzmy_wszyscy_do_stajenki_nuty_akordy.webp
    id: 'pojdzmy-wszyscy',
    title: 'Pójdźmy wszyscy do stajenki',
    composer: 'Kolęda polska',
    level: 3,
    category: 'świąteczne',
    bpm: 120,
    timeSig: [4, 4],
    keySig: 1,
    keyName: 'G-dur',
    description: 'Radosna kolęda w G-dur: ćwierćnuty z kropką, skok o kwartę i Fis; proste basy.',
    skills: ['ćwierćnuta z kropką', 'skok o kwartę', 'Fis'],
    R: `D4q@1 E4q@2 D4q E4q | D4q.@1 G4e@4 B4q@5 G4q@4 | D4q@1 E4q@2 D4q E4q | D4q.@1 G4e@4 B4q@5 G4q@4 |
        C5q.@5 B4e@4 A4q@3 A4q | B4q.@4 A4e@3 G4q@2 G4q | F#4q@1 F#4q E4q@1 F#4q@2 | G4q.@3 A4e@4 B4q@5 B4q |
        C5q.@5 B4e@4 A4q@3 A4q | B4q.@4 A4e@3 G4q@2 G4q | F#4q@1 F#4q E4q@1 F#4q@2 | G4q.@3 A4e@4 B4q@5 G4q@3 |`,
    L: `G2w@5 | G2w | G2w | G2w | A2h@5 D3h@2 | G2h@5 E3h@2 | D3w@2 | G2h@5 E3h@2 | A2h@5 D3h@2 | G2h@5 E3h@2 | D3w@2 | G2w@5 |`,
  },
];
