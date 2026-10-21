import { ex, type StageDef } from './lessonKit';

/** Dwugłosowa lewa ręka: `ex` przyjmuje jeden zapis, więc drugi głos dokładamy tutaj. */
const S11_TWO_VOICES = ex('ex-s11-3', 'Lewa ręka: dwa głosy', undefined, undefined, {
  bpm: 60,
  keyName: 'C-dur',
});
S11_TWO_VOICES.L = [
  `C3w@5 | G2w@5 | C3w@5 | G2w@5 |`,
  `rs E3e.@1~ E3q rs E3e.~ E3q | rs D3e.@1~ D3q rs D3e.~ D3q |
   rs E3e.@1~ E3q rs E3e.~ E3q | rs D3e.@1~ D3q rs D3e.~ D3q |`,
];

const S11_BOTH_HANDS = ex(
  'ex-s11-4',
  'Preludium: pierwsze dwa takty',
  `re G4s@1 C5s@2 E5s@3 G4s C5s E5s re G4s C5s E5s G4s C5s E5s |
   re A4s@1 D5s@2 F5s@3 A4s D5s F5s re A4s D5s F5s A4s D5s F5s |`,
  undefined,
  { bpm: 66, keyName: 'C-dur' },
);
S11_BOTH_HANDS.L = [
  `C4h@5 C4h@5 | C4h@5 C4h@5 |`,
  `rs E4e.@1~ E4q rs E4e.~ E4q | rs D4e.@1~ D4q rs D4e.~ D4q |`,
];

/** Etapy 9+ ścieżki nauki (po Menuecie G-dur). */
export const ADVANCED_STAGES: StageDef[] = [
  {
    id: 's9',
    n: 9,
    title: 'Tonacje molowe',
    subtitle: 'a-moll, krzyżyki i Greensleeves',
    goal: 'Poznasz dźwięki a-moll, podwyższony Gis i zagrasz Greensleeves obiema rękami.',
    color: '#e9a36f',
    lessons: [
      {
        id: 's9-1',
        title: 'Gama a-moll',
        kind: 'exercise',
        intro:
          'Gama a-moll naturalna ma te same dźwięki co C-dur, tylko zaczyna się od A. W wersji harmonicznej siódmy stopień podwyższamy do Gis — to on nadaje mollowi charakterystyczny, napinający smak. Graj powoli i śpiewaj nazwy dźwięków.',
        tips: ['Palcowanie gamy: 1-2-3, kciuk pod spód, 1-2-3-4-5.', 'Gis to czarny klawisz między G a A.'],
        song: ex(
          'ex-s9-1',
          'Gama a-moll naturalna i harmoniczna',
          `A4q@1 B4q@2 C5q@3 D5q@1 | E5q@2 F5q@3 G5q@4 A5q@5 | A5q@5 G5q@4 F5q@3 E5q@2 | D5q@1 C5q@3 B4q@2 A4q@1 |
           A4q@1 B4q@2 C5q@3 D5q@1 | E5q@2 F5q@3 G#5q@4 A5q@5 | A5q@5 G#5q@4 F5q@3 E5q@2 | D5q@1 C5q@3 B4q@2 A4q@1 |`,
          undefined,
          { bpm: 76, keyName: 'a-moll' },
        ),
        view: 'staff',
        labels: false,
      },
      {
        id: 's9-2',
        title: 'Trójdźwięki w a-moll',
        kind: 'exercise',
        intro:
          'W a-moll najważniejsze akordy to a-moll (A–C–E), e-moll (E–G–H), d-moll (D–F–A) i E-dur (E–Gis–H). Ostatni z nich ma Gis i dlatego tak mocno prowadzi z powrotem do A. Wciskaj trzy klawisze naraz, palcami 1-3-5.',
        tips: ['E-dur w a-moll to dominanta — graj go nieco mocniej.', 'Po każdym akordzie rozluźnij dłoń na chwilę.'],
        song: ex(
          'ex-s9-2',
          'Akordy a-moll, e-moll, d-moll i E-dur',
          `[A4 C5 E5]h@1,3,5 [A4 C5 E5]h | [E4 G4 B4]h@1,3,5 [E4 G4 B4]h |
           [D4 F4 A4]h@1,3,5 [D4 F4 A4]h | [E4 G#4 B4]h@1,3,5 [E4 G#4 B4]h |
           [A4 C5 E5]h@1,3,5 [D4 F4 A4]h@1,3,5 | [E4 G#4 B4]h@1,3,5 [A4 C5 E5]h@1,3,5 |
           [A4 C5 E5]w@1,3,5 |`,
          undefined,
          { bpm: 72, keyName: 'a-moll' },
        ),
        labels: true,
      },
      {
        id: 's9-3',
        title: 'Melodia z przedtaktem',
        kind: 'exercise',
        intro:
          'To cała pierwsza część Greensleeves: przedtakt, rytm ćwierćnuta z kropką i ósemka oraz dwa krzyżyki — Gis i Fis. Licz „raz, dwa, trzy” i prowadź melodię równo, bez pośpiechu na ósemkach po kropce. Dłuższe dźwięki niech wybrzmią.',
        tips: ['Kropka wydłuża nutę o połowę — ćwierćnuta z kropką trwa półtora uderzenia.', 'Ósemkę po kropce zagraj lekko, jak oddech.'],
        song: ex(
          'ex-s9-3',
          'Greensleeves — melodia',
          `A4q@1 |
           C5h@2 D5q@3 | E5q.@4 F5e@5 E5q@4 | D5h@3 B4q@2 | G4q.@1 A4e@2 B4q@3 | C5h@4 A4q@2 |
           A4q.@3 G#4e@2 A4q@3 | B4h@4 G#4q@2 | E4h@1 A4q@1 |
           C5h@2 D5q@3 | E5q.@4 F5e@5 E5q@4 | D5h@3 B4q@2 | G4q.@1 A4e@2 B4q@4 | C5q.@5 B4e@4 A4q@3 |
           G#4q.@2 F#4e@1 G#4q@2 | A4h.@3~ | A4h. |`,
          undefined,
          { timeSig: [3, 4], bpm: 88, keyName: 'a-moll' },
        ),
        mode: 'tempo',
        tempo: 0.8,
        labels: true,
      },
      {
        id: 's9-4',
        title: 'Greensleeves: lewa ręka',
        kind: 'exercise',
        intro:
          'Lewa ręka Greensleeves gra tylko cztery dźwięki: A, C, G i E, każdy przez cały takt. Trzymaj klawisz do końca taktu i słuchaj, jak bas zmienia kolor harmonii. Mały palec prowadzi A i G, a C i E bierz trzecim lub drugim palcem — dłoń przesuwa się spokojnie.',
        tips: ['A i G bierz piątym palcem, C i E — trzecim lub drugim.', 'Nie podnoś dłoni wysoko między taktami.'],
        song: ex(
          'ex-s9-4',
          'Greensleeves — bas',
          undefined,
          `rq | A2h.@5 | C3h.@3 | G2h.@5 | E3h.@2 | A2h.@5 | E3h.@2 | E3h.@2 | A2h.@5 |`,
          { timeSig: [3, 4], bpm: 88, keyName: 'a-moll' },
        ),
        hands: 'L',
        labels: true,
      },
      {
        id: 's9-5',
        title: 'Greensleeves: obie ręce',
        kind: 'exercise',
        intro:
          'Połącz melodię z basem w pierwszych ośmiu taktach. Prawa ręka prowadzi frazę, lewa trzyma długie dźwięki — najważniejsze, żeby bas nie zgubił rytmu. Zacznij w tempie 70% i dopiero potem przyspieszaj.',
        tips: ['Przed startem policz jeden takt w myślach.', 'Jeśli ręce się rozjeżdżają, zagraj najpierw sam bas, a potem dołóż melodię.'],
        song: ex(
          'ex-s9-5',
          'Greensleeves — pierwsza fraza',
          `A4q@1 | C5h@2 D5q@3 | E5q.@4 F5e@5 E5q@4 | D5h@3 B4q@2 | G4q.@1 A4e@2 B4q@3 |
           C5h@4 A4q@2 | A4q.@3 G#4e@2 A4q@3 | B4h@4 G#4q@2 | E4h@1 A4q@1 |`,
          `rq | A2h.@5 | C3h.@3 | G2h.@5 | E3h.@2 | A2h.@5 | E3h.@2 | E3h.@2 | A2h.@5 |`,
          { timeSig: [3, 4], bpm: 84, keyName: 'a-moll' },
        ),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.7,
        labels: true,
      },
      {
        id: 's9-final',
        plan: 'takty 1–16 razem w 70% tempa → 17–32 (melodia wyżej) osobno → całość, potem tempo +5%.',
        title: 'Greensleeves',
        kind: 'piece',
        intro:
          'Utwór końcowy etapu: pełne Greensleeves w a-moll. Melodia ma przedtakt, kropki i krzyżyki, a lewa ręka gra spokojne dźwięki podtrzymywane przez cały takt. Zagraj najpierw wolno, potem w tempie — najważniejszy jest płynny oddech frazy.',
        tips: ['W drugiej części melodia wchodzi wyżej — słuchaj, czy nie napinasz ramion.', 'Fraza kończy się na Gis–Fis–Gis–A: podwyższony Gis prowadzi do toniki.'],
        song: 'greensleeves',
        hands: 'both',
        labels: false,
      },
    ],
  },
  {
    id: 's10',
    n: 10,
    title: 'Harmonia: progresja akordów',
    subtitle: 'Kanon: I–V–vi–iii–IV–I–IV–V',
    goal: 'Usłyszysz powtarzalną progresję I–V–vi–iii–IV–I–IV–V i zagrasz melodię Kanonu nad basem ostinato.',
    color: '#ec8f78',
    lessons: [
      {
        id: 's10-1',
        title: 'Bas ostinato',
        kind: 'exercise',
        intro:
          'Cały Kanon stoi na ośmiu dźwiękach basu: C–G–A–E–F–C–F–G. Każdy dźwięk trwa pół taktu, a cały wzór powtarza się w kółko. Graj lewą ręką równo i cicho — to fundament, na którym później oprze się melodia.',
        tips: ['Bas skacze o kwartę i kwintę — palcowanie pokazuje, kiedy przesunąć dłoń.', 'Słuchaj, jak co cztery takty wzór wraca od C.'],
        song: ex(
          'ex-s10-1',
          'Kanon — bas',
          undefined,
          `C3h@1 G2h@5 | A2h@3 E2h@5 | F2h@4 C3h@1 | F2h@5 G2h@4 |
           C3h@1 G2h@5 | A2h@3 E2h@5 | F2h@4 C3h@1 | F2h@5 G2h@4 | C3w@1 |`,
          { bpm: 72, keyName: 'C-dur' },
        ),
        hands: 'L',
        view: 'staff',
        labels: false,
      },
      {
        id: 's10-2',
        title: 'Przewroty akordów',
        kind: 'exercise',
        intro:
          'Ten sam akord można zagrać w różnym układzie — to przewroty. Zamiast skakać z C–E–G na G–H–D, przesuń tylko palce tak, żeby wspólne dźwięki zostały blisko siebie. Wysłuchaj, jak progresja C–G–a-moll–e-moll–F–C–F–G prowadzi do domu.',
        tips: ['Akordy w przewrotach mają mniej skoków, ale te same dźwięki.', 'W przewrotach pomagają palce 1-2-5; nie unoś kciuka.'],
        song: ex(
          'ex-s10-2',
          'Kanon — progresja i przewroty',
          `[C4 E4 G4]w@1,3,5 | [B3 D4 G4]w@1,2,5 | [A3 C4 E4]w@1,3,5 | [G3 B3 E4]w@1,2,5 |
           [A3 C4 F4]w@1,2,5 | [G3 C4 E4]w@1,3,5 | [A3 C4 F4]w@1,2,5 | [B3 D4 G4]w@1,2,5 |`,
          undefined,
          { bpm: 66, keyName: 'C-dur' },
        ),
        labels: true,
      },
      {
        id: 's10-3',
        title: 'Melodia nad akordami',
        kind: 'exercise',
        intro:
          'Melodia Kanonu to długie, spokojne dźwięki opadające po gamie. Prawa ręka gra je na półnuty, a lewa trzyma bas — razem tworzą pełną harmonię. Graj wolno i słuchaj, czy każda nuta melodii pasuje do akordu w basie.',
        tips: ['Pierwsze trzy takty to opadanie E–D–C–H–A–G.', 'W trybie „W tempie” licz na głos i nie zatrzymuj się przy błędzie.'],
        song: ex(
          'ex-s10-3',
          'Kanon — melodia i bas',
          `E5h@5 D5h@4 | C5h@3 B4h@2 | A4h@1 G4h@1 | A4h@2 B4h@3 |
           C5h@4 B4h@3 | A4h@2 G4h@1 | F4h@3 E4h@2 | F4h@3 G4h@4 |`,
          `C3h@1 G2h@5 | A2h@3 E2h@5 | F2h@4 C3h@1 | F2h@5 G2h@4 |
           C3h@1 G2h@5 | A2h@3 E2h@5 | F2h@4 C3h@1 | F2h@5 G2h@4 |`,
          { bpm: 84, keyName: 'C-dur' },
        ),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.8,
        labels: true,
      },
      {
        id: 's10-4',
        title: 'Kanon: wariacje',
        kind: 'exercise',
        intro:
          'Druga część Kanonu zmienia melodię na ruchliwe ćwierćnuty, a bas zostaje ten sam. To doskonałe ćwiczenie niezależności rąk: lewa ręka nie może przyspieszać razem z prawą. Zagraj najpierw każdą rękę osobno, potem razem.',
        tips: ['Po niskie A sięgnij trzecim palcem nad kciukiem, a potem wróć kciukiem na C.', 'Ostatni akord C-dur zagraj razem, spokojnie.'],
        song: ex(
          'ex-s10-4',
          'Kanon — wariacje',
          `C4q@1 E4q@3 G4q@5 F4q@4 | E4q@3 C4q@1 E4q@3 D4q@2 |
           C4q@1 A3q@3 C4q@1 G4q@4 | F4q@3 A4q@5 G4q@4 F4q@3 | [C4 E4 G4 C5]w@1,2,3,5 |`,
          `C3h@1 G2h@5 | A2h@3 E2h@5 | F2h@4 C3h@1 | F2h@5 G2h@4 | C3w@1 |`,
          { bpm: 84, keyName: 'C-dur' },
        ),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.75,
        labels: true,
      },
      {
        id: 's10-final',
        plan: 'sam bas ostinato → temat (takty 1–8) razem → wariacja (9–12) → całość.',
        title: 'Kanon',
        kind: 'piece',
        intro:
          'Utwór końcowy etapu: uproszczony Kanon Pachelbela — temat i jedna wariacja. Bas ostinato powtarza się przez cały utwór, a prawa ręka gra melodię i jej odmianę. Słuchaj powtarzającej się progresji i pozwól, żeby ręce oddychały razem.',
        tips: ['Graj wolniej, jeśli bas i melodia zaczynają się rozpadać.', 'Ostatni akord to C-dur — przygotuj go wcześniej.'],
        song: 'kanon-pachelbel',
        hands: 'both',
        labels: false,
      },
    ],
  },
  {
    id: 's11',
    n: 11,
    title: 'Akordy łamane i szesnastki',
    subtitle: 'Preludium C-dur: drobne nuty i dwa głosy',
    goal: 'Opanujesz równy wzór rozłożonego akordu i trzymane dźwięki lewej ręki w Preludium C-dur.',
    color: '#e6cf6a',
    lessons: [
      {
        id: 's11-1',
        title: 'Akord łamany w ósemkach',
        kind: 'exercise',
        intro:
          'Zanim wejdą szesnastki, przećwicz rozłożony akord w ósemkach. Kciuk prowadzi dół figury, a palce 2-3-5 układają się na kolejnych dźwiękach akordu. Graj równo, jakbyś odliczał „raz-i, dwa-i” — każda nuta ma taką samą siłę.',
        tips: ['Nie podnoś palców wysoko — zostają blisko klawiszy.', 'Słuchaj, czy najwyższy dźwięk nie jest mocniejszy od pozostałych.'],
        song: ex(
          'ex-s11-1',
          'Preludium — akord łamany',
          `C4e@1 E4e@2 G4e@3 C5e@5 G4e@3 E4e@2 C4e@1 E4e@2 | G3e@1 C4e@2 E4e@3 G4e@5 E4e@3 C4e@2 G3e@1 C4e@2 |
           A3e@1 C4e@2 E4e@3 A4e@5 E4e@3 C4e@2 A3e@1 C4e@2 | F3e@1 A3e@2 C4e@3 F4e@5 C4e@3 A3e@2 F3e@1 A3e@2 |`,
          undefined,
          { bpm: 60, keyName: 'C-dur' },
        ),
        view: 'staff',
        labels: true,
      },
      {
        id: 's11-2',
        title: 'Równe szesnastki',
        kind: 'exercise',
        intro:
          'Teraz ten sam wzór w szesnastkach, czyli cztery nuty na jedno uderzenie. W Preludium każda połowa taktu zaczyna się krótką pauzą, po której następuje sześć równych szesnastek. Graj bardzo wolno i pilnuj, żeby palce nie wyprzedzały metronomu.',
        tips: ['Licz po cichu „1-2-3-4” na cztery szesnastki w jednym uderzeniu.', 'Pauza na początku połowy taktu jest częścią rytmu — nie skracaj jej.'],
        song: ex(
          'ex-s11-2',
          'Preludium — szesnastki',
          `re G4s@1 C5s@2 E5s@3 G4s C5s E5s re G4s C5s E5s G4s C5s E5s |
           re G4s C5s E5s G4s C5s E5s re G4s C5s E5s G4s C5s E5s |`,
          undefined,
          { bpm: 66, keyName: 'C-dur' },
        ),
        mode: 'tempo',
        tempo: 0.7,
        labels: true,
      },
      {
        id: 's11-3',
        title: 'Lewa ręka: dwa głosy',
        kind: 'exercise',
        intro:
          'Lewa ręka w Preludium ma dwa głosy: długi bas i powtarzany wyższy dźwięk. Bas trzymaj przez cały takt, a górny głos graj lekko, łącząc powtórzenia łukiem. To nauka słuchania dwóch linii jedną ręką.',
        tips: ['Kciuk gra górny głos, mały palec bas.', 'Łuk oznacza, że dźwięk trwa, a nie że trzeba go powtórzyć.'],
        song: S11_TWO_VOICES,
        hands: 'L',
        labels: true,
      },
      {
        id: 's11-4',
        title: 'Preludium: obie ręce',
        kind: 'exercise',
        intro:
          'Połóż ręce razem na pierwszych dwóch taktach Preludium. Prawa ręka gra rozłożony akord, lewa trzyma bas i nutę środkową. Zacznij w tempie 65% — równe szesnastki są ważniejsze niż szybkość.',
        tips: ['Przygotuj palce na następny akord, zanim wybrzmi ostatnia szesnastka.', 'Słuchaj basu jak metronomu.'],
        song: S11_BOTH_HANDS,
        hands: 'both',
        mode: 'tempo',
        tempo: 0.65,
        labels: true,
      },
      {
        id: 's11-final',
        plan: 'po cztery takty w 60% tempa (1–4, 5–8…) → takty 1–19 → 20–35 → całość.',
        title: 'Preludium C-dur',
        kind: 'piece',
        intro:
          'Utwór końcowy: Preludium C-dur BWV 846, zbudowane z jednego powtarzanego wzoru. Każdy takt to nowa harmonia, a lewa ręka trzyma dwa głosy. Graj spokojnie, równo i pozwól, żeby akordy zmieniały się co takt — to cała tajemnica tego utworu.',
        tips: ['Zacznij od pierwszych czterech taktów, potem dodawaj kolejne.', 'Jeśli szesnastki się rozjeżdżają, wróć do ćwiczenia w ósemkach.'],
        song: 'preludium-c',
        hands: 'both',
        labels: false,
      },
    ],
  },
  {
    id: 's12',
    n: 12,
    title: 'Przekładanie rąk i metrum 3/8',
    subtitle: 'Dla Elizy: chromatyka i przedtakt',
    goal: 'Nauczysz się liczyć w 3/8, zagrasz chromatyczne E–Dis i przekażesz melodię między rękami w utworze Dla Elizy.',
    color: '#c9b28a',
    lessons: [
      {
        id: 's12-1',
        title: 'Metrum 3/8',
        kind: 'exercise',
        intro:
          'W metrum 3/8 takt ma tylko trzy ósemki — licz „raz, dwa, trzy” i nie zwalniaj na końcu. Zagraj prosty wzór A–C–E, a potem A–E–A, żeby dłoń przyzwyczaiła się do trzech równych kroków. To ten sam puls, który usłyszysz w całym utworze.',
        tips: ['Jedna ósemka to jeden krótki krok, nie pół taktu.', 'Po trzech ósemkach od razu zaczyna się następny takt — bez przerwy.'],
        song: ex(
          'ex-s12-1',
          'Trzy ósemki w takcie',
          `A4e@1 C5e@2 E5e@3 | E5e@3 C5e@2 A4e@1 | A4e@3 E4e@1 A4e@3 |
           E4e@1 G#4e@2 B4e@3 | A4e@1 C5e@2 E5e@3 | A4e@3 E4e@1 A4e@3 |`,
          undefined,
          { timeSig: [3, 8], bpm: 76, keyName: 'a-moll' },
        ),
        view: 'staff',
        labels: false,
      },
      {
        id: 's12-2',
        title: 'Chromatyczne E–Dis',
        kind: 'exercise',
        intro:
          'Słynny motyw Dla Elizy to naprzemienne E i Dis, a potem opadająca fraza. Dis to czarny klawisz tuż przed E — w notacji zapisany jako D#. Graj palcami 5-4-5 i słuchaj, czy oba dźwięki mają podobną siłę.',
        tips: ['E i Dis leżą obok siebie — nie podnoś palca za wysoko.', 'Przedtakt to dwie szesnastki; zacznij od razu w tempie.'],
        song: ex(
          'ex-s12-2',
          'Dla Elizy — motyw',
          `E5s@5 D#5s@4 | E5s@5 D#5s@4 E5s@5 B4s@1 D5s@3 C5s@2 | A4e@1 rs C4s@1 E4s@2 A4s@3 |
           B4e@1 rs E4s@1 G#4s@2 B4s@3 | C5e@2 rs E4s@1 E5s@5 D#5s@4 |`,
          undefined,
          { timeSig: [3, 8], bpm: 80, keyName: 'a-moll' },
        ),
        mode: 'tempo',
        tempo: 0.7,
        labels: true,
      },
      {
        id: 's12-3',
        title: 'Arpeggio A–E–A',
        kind: 'exercise',
        intro:
          'W lewej ręce motyw podtrzymuje arpeggio A–E–A: niski A, kwinta E i oktawa A. Graj je spokojnie, z naciskiem na pierwsze A, a potem przygotuj dłoń do E–E–Gis. To koło harmoniczne napędza cały temat.',
        tips: ['Mały palec na A2 i E2, kciuk na najwyższym dźwięku.', 'Pauzy między arpeggiami są częścią rytmu — nie wypełniaj ich.'],
        song: ex(
          'ex-s12-3',
          'Dla Elizy — arpeggia lewej ręki',
          undefined,
          `rq. | A2s@5 E3s@2 A3s@1 rs re | E2s@5 E3s@2 G#3s@1 rs re |
           A2s@5 E3s@2 A3s@1 rs re | E2s@5 E3s@2 G#3s@1 rs re | A2s@5 E3s@2 A3s@1 rs re |`,
          { timeSig: [3, 8], bpm: 84, keyName: 'a-moll' },
        ),
        hands: 'L',
        labels: true,
      },
      {
        id: 's12-4',
        title: 'Melodia między rękami',
        kind: 'exercise',
        intro:
          'W części B melodia przechodzi z prawej ręki do lewej i z powrotem — obie dłonie grają motyw E–Dis w wysokim rejestrze. Patrz na moment przekazania: jedna ręka kończy, zanim druga zaczyna. Zagraj to najpierw bardzo wolno, bez pedału.',
        tips: ['Zaznacz wzrokiem miejsce, w którym melodia przechodzi do lewej ręki.', 'Nie unoś obu dłoni naraz — jedna zawsze zostaje blisko klawiatury.'],
        song: ex(
          'ex-s12-4',
          'Dla Elizy — przekazanie melodii',
          `rs E5s@1 E6s@5 rs rs D#5s@1 | E5e@1 rs D#5s@2 E5s@1 D#5s@2 |`,
          `E5s@1 rs rs D#5s@2 E5s@1 rs | rs D#5s@2 E5s@1 rs re |`,
          { timeSig: [3, 8], bpm: 72, keyName: 'a-moll' },
        ),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.65,
        labels: true,
      },
      {
        id: 's12-5',
        title: 'Dla Elizy: początek tematu',
        kind: 'exercise',
        intro:
          'Połącz początek tematu z lewą ręką. Prawa gra E–Dis–E i opadającą frazę, lewa wchodzi po takcie pauzy z arpeggiem A–E–A. Licz trzy ósemki w takcie i pamiętaj, że pierwszy dźwięk melodii to przedtakt.',
        tips: ['Lewa ręka czeka cały pierwszy takt — licz go w myślach.', 'W ostatnim takcie pojawia się Gis — posłuchaj, jak prowadzi z powrotem do A.'],
        song: ex(
          'ex-s12-5',
          'Dla Elizy — temat z akompaniamentem',
          `E5s@5 D#5s@4 | E5s@5 D#5s@4 E5s@5 B4s@1 D5s@3 C5s@2 |
           A4e@1 rs C4s@1 E4s@2 A4s@3 | B4e@1 rs E4s@1 G#4s@2 B4s@3 |`,
          `re | rq. | A2s@5 E3s@2 A3s@1 rs re | E2s@5 E3s@2 G#3s@1 rs re |`,
          { timeSig: [3, 8], bpm: 72, keyName: 'a-moll' },
        ),
        hands: 'both',
        tempo: 0.7,
        labels: true,
      },
      {
        id: 's12-final',
        plan: 'temat A (takty 1–8) → część B z przekazaniem melodii osobno → A i B razem → całość bez przyspieszania.',
        title: 'Dla Elizy',
        kind: 'piece',
        intro:
          'Utwór końcowy etapu: Dla Elizy, części A i B. Motyw chromatyczny przeplata się z arpeggiami lewej ręki, a w części B melodia przechodzi między dłońmi. Graj wolno, licz trzy ósemki w takcie i dbaj o równy, spokojny oddech frazy.',
        tips: ['Zacznij od wolnego tempa i nie przyspieszaj w powtórzeniach.', 'W części B pilnuj przekazania melodii — to najtrudniejszy moment.'],
        song: 'dla-elizy',
        hands: 'both',
        labels: false,
      },
    ],
  },
];
