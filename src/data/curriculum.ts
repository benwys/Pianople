import type { SongDef } from '../music/types';
import { ADVANCED_STAGES } from './curriculumAdvanced';
import { CHOPIN_STAGES, INTERMEDIATE_STAGES, SCHUMANN_STAGES } from './curriculumTracks';
import { ex, type LessonDef, type StageDef, type TrackDef } from './lessonKit';
import { getSongDef } from './songs';

export type { LessonDef, PlayMode, StageDef, TrackDef, ViewMode } from './lessonKit';

const ODA_ETAP1 = ex(
  'oda-etap1',
  'Oda do radości',
  `E4q@3 E4q F4q@4 G4q@5 | G4q F4q E4q D4q@2 | C4q@1 C4q D4q E4q | E4q.@3 D4e@2 D4h |
   E4q@3 E4q F4q G4q | G4q F4q E4q D4q | C4q C4q D4q E4q | D4q.@2 C4e@1 C4h |
   D4q@2 D4q E4q@3 C4q@1 | D4q@2 E4e@3 F4e@4 E4q@3 C4q@1 | D4q@2 E4e F4e E4q D4q | C4q@1 D4q@2 rh |
   E4q@3 E4q F4q G4q | G4q F4q E4q D4q | C4q C4q D4q E4q | D4q. C4e C4h |`,
  `rw | rw | rw | rw | rw | rw | rw | rw | rw | rw | rw | rh G3h@1 | rw | rw | rw | rw |`,
  { bpm: 96 },
);
ODA_ETAP1.composer = 'Ludwig van Beethoven';
ODA_ETAP1.category = 'klasyka';

const KOTEK_NA_ZMIANE = ex(
  'kotek-na-zmiane',
  'Wlazł kotek na płotek',
  `G4q@5 E4q@3 E4q | F4q@4 D4q@2 D4q | C4q@1 E4q@3 G4q@5 | rh. | rh. | rh. |
   C4q@1 E4q@3 E4q | D4q@2 F4q@4 F4q | C4q@1 E4q@3 G4q@5 | rh. | rh. | rh. |`,
  `rh. | rh. | rh. | G3q@1 E3q@3 E3q | F3q@2 D3q@4 D3q | C3q@5 E3q@3 C3q@5 |
   rh. | rh. | rh. | G3q@1 E3q@3 E3q | F3q@2 D3q@4 D3q | C3q@5 E3q@3 C3q@5 |`,
  { timeSig: [3, 4], bpm: 100 },
);
KOTEK_NA_ZMIANE.composer = 'Melodia ludowa';
KOTEK_NA_ZMIANE.category = 'dziecięce';

const CORE_STAGES: StageDef[] = [
  {
    id: 's1',
    n: 1,
    title: 'Pierwsze kroki',
    subtitle: 'Prawa ręka, pozycja C',
    goal: 'Znajdziesz środkowe C, poznasz numery palców i zagrasz pierwszą melodię prawą ręką.',
    color: '#f5c02f',
    lessons: [
      {
        id: 's1-1',
        title: 'Środkowe C',
        kind: 'exercise',
        intro:
          'Czarne klawisze tworzą grupy po dwa i po trzy. Dźwięk C leży tuż na lewo od każdej pary czarnych klawiszy. Środkowe C (C4) znajdziesz mniej więcej pośrodku pianina. Zagraj je kciukiem prawej ręki za każdym razem, gdy nuta dotknie klawiatury.',
        tips: ['Kciuk to palec 1, mały palec to 5.', 'W tym trybie aplikacja czeka, aż zagrasz właściwy dźwięk.'],
        song: ex('ex-s1-1', 'Środkowe C', 'C4q@1 rq C4q@1 rq | C4h@1 C4h@1 | C4q@1 C4q@1 C4q@1 rq | C4w@1 |'),
        labels: true,
      },
      {
        id: 's1-2',
        title: 'C, D, E — trzy palce',
        kind: 'exercise',
        intro: 'Połóż kciuk (1) na C, palec wskazujący (2) na D, a środkowy (3) na E. Każdy palec pilnuje swojego klawisza.',
        song: ex(
          'ex-s1-2',
          'C, D, E',
          'C4q@1 D4q@2 E4h@3 | E4q@3 D4q@2 C4h@1 | C4q@1 E4q@3 D4q@2 C4q@1 | E4q@3 D4q@2 C4h@1 |',
        ),
        labels: true,
      },
      {
        id: 's1-3',
        title: 'Gorące bułeczki',
        kind: 'exercise',
        intro: 'Pierwsza prawdziwa melodia — tylko trzy dźwięki. Ósemki to szybsze nuty: dwie mieszczą się w jednym uderzeniu.',
        song: 'gorace-buleczki',
        hands: 'R',
        labels: true,
      },
      {
        id: 's1-4',
        title: 'Pięć palców: C–G',
        kind: 'exercise',
        intro: 'Dodaj palec 4 na F i mały palec 5 na G. To pozycja C: dłoń leży nieruchomo, a każdy palec ma swój klawisz.',
        song: ex(
          'ex-s1-4',
          'Pozycja C',
          `C4q@1 D4q@2 E4q@3 F4q@4 | G4w@5 | G4q@5 F4q@4 E4q@3 D4q@2 | C4w@1 |
           E4q@3 F4q@4 G4h@5 | G4q@5 F4q@4 E4h@3 | D4q@2 E4q@3 F4q@4 D4q@2 | C4w@1 |`,
        ),
        labels: true,
      },
      {
        id: 's1-5',
        title: 'Skoki co dwa klawisze',
        kind: 'exercise',
        intro: 'Tercja to skok przez jeden klawisz: C–E, D–F, E–G. Nie przesuwaj ręki — wystarczy, że palce przeskoczą.',
        song: ex(
          'ex-s1-5',
          'Tercje',
          'C4q@1 E4q@3 G4h@5 | G4q@5 E4q@3 C4h@1 | D4q@2 F4q@4 E4h@3 | C4q@1 E4q@3 D4h@2 | E4q@3 G4q@5 F4q@4 D4q@2 | C4w@1 |',
        ),
        labels: true,
      },
      {
        id: 's1-6',
        title: 'Rytm i tempo',
        kind: 'exercise',
        intro:
          'Teraz nuty spadają w równym tempie i nie czekają. Graj w chwili, gdy nuta dotknie klawiatury. Ćwierćnuta trwa 1 uderzenie, półnuta 2, cała nuta 4.',
        tips: ['Przed startem usłyszysz takt odliczania.', 'Liczenie na głos bardzo pomaga!'],
        song: ex(
          'ex-s1-6',
          'Rytm',
          `C4q@1 C4q D4h@2 | E4q@3 E4q F4h@4 | G4q@5 F4q@4 E4q@3 D4q@2 | C4w@1 |
           E4q@3 D4q@2 E4h@3 | G4q@5 F4q@4 E4h@3 | D4q@2 E4q@3 D4q@2 C4q@1 | C4w@1 |`,
          undefined,
          { bpm: 76 },
        ),
        mode: 'tempo',
        labels: true,
      },
      {
        id: 's1-final',
        plan: 'takty 1–4 → 5–8 → 9–12 (tu pierwszy dźwięk lewej ręki) → 13–16 → całość.',
        title: 'Oda do radości',
        kind: 'piece',
        intro:
          'Utwór końcowy etapu! Melodia Beethovena mieści się w pozycji C. W 12. takcie zagrasz jedną nutę lewą ręką: niskie G kciukiem lewej ręki.',
        song: ODA_ETAP1,
        hands: 'both',
        labels: true,
      },
    ],
  },
  {
    id: 's2',
    n: 2,
    title: 'Lewa ręka',
    subtitle: 'Pozycja C w basie, ręce na zmianę',
    goal: 'Lewa ręka w pozycji C oraz granie obiema rękami na zmianę.',
    color: '#a9d3ea',
    lessons: [
      {
        id: 's2-1',
        title: 'Lewa ręka: pozycja C',
        kind: 'exercise',
        intro:
          'Połóż lewą rękę oktawę niżej: mały palec (5) na C3, kciuk (1) na G3. W lewej ręce numeracja biegnie od kciuka, więc C gra piąty palec.',
        song: ex(
          'ex-s2-1',
          'Lewa ręka C–G',
          undefined,
          'C3q@5 D3q@4 E3q@3 F3q@2 | G3w@1 | G3q@1 F3q@2 E3q@3 D3q@4 | C3w@5 | C3q@5 E3q@3 G3h@1 | G3q@1 E3q@3 C3h@5 |',
        ),
        labels: true,
      },
      {
        id: 's2-2',
        title: 'Melodia w lewej ręce',
        kind: 'exercise',
        intro: 'Znana melodia, tym razem zagrana lewą ręką. Kciuk leży na G, mały palec na C.',
        song: ex(
          'ex-s2-2',
          'Mary miała baranka (lewa ręka)',
          undefined,
          `E3q@3 D3q@4 C3q@5 D3q@4 | E3q@3 E3q E3h | D3q@4 D3q D3h | E3q@3 G3q@1 G3h |
           E3q@3 D3q@4 C3q@5 D3q@4 | E3q E3q E3q E3q | D3q D3q E3q D3q | C3w@5 |`,
          { bpm: 90 },
        ),
        labels: true,
      },
      {
        id: 's2-3',
        title: 'Pytanie i odpowiedź',
        kind: 'exercise',
        intro: 'Prawa ręka zadaje pytanie, lewa odpowiada tym samym motywem oktawę niżej. Trzymaj obie dłonie w pozycji C.',
        song: ex(
          'ex-s2-3',
          'Pytanie i odpowiedź',
          'C4q@1 D4q@2 E4h@3 | rw | E4q@3 F4q@4 G4h@5 | rw | G4q@5 F4q@4 E4q@3 D4q@2 | rw | C4w@1 | rw |',
          'rw | C3q@5 D3q@4 E3h@3 | rw | E3q@3 F3q@2 G3h@1 | rw | G3q@1 F3q@2 E3q@3 D3q@4 | rw | C3w@5 |',
        ),
        hands: 'both',
        labels: true,
      },
      {
        id: 's2-4',
        title: 'Na zmianę, szybciej',
        kind: 'exercise',
        intro: 'Teraz ręce zmieniają się co dwa uderzenia. Kolory podpowiadają: niebieskie nuty to prawa ręka, żółte — lewa.',
        song: ex(
          'ex-s2-4',
          'Na zmianę',
          'C4q@1 E4q@3 rh | D4q@2 F4q@4 rh | E4q@3 G4q@5 rh | G4q@5 E4q@3 rh | F4q@4 D4q@2 rh | E4q@3 C4q@1 rh | D4q@2 E4q@3 rh | C4w@1 |',
          'rh G3q@1 E3q@3 | rh F3q@2 D3q@4 | rh E3q@3 C3q@5 | rh C3q@5 E3q@3 | rh D3q@4 F3q@2 | rh E3q@3 G3q@1 | rh F3q@2 D3q@4 | rw |',
        ),
        hands: 'both',
        labels: true,
      },
      {
        id: 's2-final',
        plan: 'frazy prawej ręki (takty 1–3 i 7–9) → frazy lewej (4–6 i 10–12) → całość, ręce na zmianę.',
        title: 'Wlazł kotek na płotek',
        kind: 'piece',
        intro:
          'Utwór końcowy: polska piosenka na dwie ręce grające na zmianę. Pierwszą i trzecią frazę gra prawa ręka, drugą i czwartą — lewa.',
        song: KOTEK_NA_ZMIANE,
        hands: 'both',
        labels: true,
      },
    ],
  },
  {
    id: 's3',
    n: 3,
    title: 'Czytanie nut',
    subtitle: 'Klucz wiolinowy i basowy',
    goal: 'Nauczysz się czytać nuty z pięciolinii: klucz wiolinowy dla prawej ręki, basowy dla lewej.',
    color: '#bcdc9a',
    lessons: [
      {
        id: 's3-1',
        title: 'Klucz wiolinowy: C, D, E',
        kind: 'exercise',
        intro:
          'Środkowe C ma własną, krótką linię dodaną pod pięciolinią. D siedzi tuż pod pięciolinią, a E na jej pierwszej (najniższej) linii. Nazwy dźwięków są ukryte — czytaj z nut!',
        song: ex(
          'ex-s3-1',
          'C, D, E na pięciolinii',
          'C4h@1 D4h@2 | E4h@3 D4h@2 | C4q@1 D4q@2 E4q@3 C4q@1 | E4q@3 D4q@2 C4h@1 | D4q@2 E4q@3 D4q@2 C4q@1 | E4w@3 |',
        ),
        view: 'staff',
        labels: false,
      },
      {
        id: 's3-2',
        title: 'Klucz wiolinowy: F i G',
        kind: 'exercise',
        intro: 'F leży w pierwszym polu (między 1. a 2. linią), G na drugiej linii — to wokół niej zawija się klucz wiolinowy.',
        song: ex(
          'ex-s3-2',
          'F i G na pięciolinii',
          'E4q@3 F4q@4 G4h@5 | G4q@5 F4q@4 E4h@3 | C4q@1 E4q@3 G4q@5 E4q@3 | F4q@4 D4q@2 C4h@1 | G4q@5 E4q@3 F4q@4 D4q@2 | C4w@1 |',
        ),
        view: 'staff',
        labels: false,
      },
      {
        id: 's3-3',
        title: 'Klucz basowy',
        kind: 'exercise',
        intro:
          'Klucz basowy zaznacza dwiema kropkami linię F. C3 leży w drugim polu od dołu, E3 w trzecim, a G3 w najwyższym polu pięciolinii.',
        song: ex(
          'ex-s3-3',
          'Klucz basowy',
          undefined,
          'C3h@5 E3h@3 | G3h@1 E3h@3 | D3q@4 E3q@3 F3q@2 G3q@1 | G3q@1 F3q@2 E3q@3 D3q@4 | C3q@5 E3q@3 D3q@4 F3q@2 | C3w@5 |',
        ),
        view: 'staff',
        labels: false,
      },
      {
        id: 's3-4',
        title: 'Interwały',
        kind: 'exercise',
        intro:
          'Odległość między dźwiękami to interwał. Sekunda to sąsiednie miejsca (linia–pole), tercja to linia–linia albo pole–pole, kwarta i kwinta to coraz większe skoki.',
        song: ex(
          'ex-s3-4',
          'Interwały od C',
          'C4q@1 D4q@2 C4q@1 E4q@3 | C4q@1 F4q@4 C4q@1 G4q@5 | G4q@5 F4q@4 G4q@5 E4q@3 | G4q@5 D4q@2 G4q@5 C4q@1 |',
        ),
        view: 'staff',
        labels: false,
      },
      {
        id: 's3-final',
        plan: 'zwrotka prawą ręką (takty 1–8) → środkowa fraza lewą (9–12) → całość z nut, bez podpisów.',
        title: 'W świetle księżyca',
        kind: 'piece',
        intro:
          'Utwór końcowy, czytany z nut: zwrotki gra prawa ręka w kluczu wiolinowym, środkową frazę lewa ręka w kluczu basowym (piąty palec na G2, kciuk na D3).',
        song: 'au-clair',
        hands: 'both',
        view: 'staff',
        labels: false,
      },
    ],
  },
  {
    id: 's4',
    n: 4,
    title: 'Obie ręce razem',
    subtitle: 'Melodia i bas jednocześnie',
    goal: 'Pierwsze granie obiema rękami jednocześnie: melodia w prawej, bas w lewej.',
    color: '#f3b48a',
    lessons: [
      {
        id: 's4-1',
        title: 'Długie nuty w basie',
        kind: 'exercise',
        intro: 'Lewa ręka gra długi dźwięk, a prawa w tym czasie melodię. Trzymaj klawisz lewej ręki, dopóki żółty pasek nie minie klawiatury.',
        song: ex(
          'ex-s4-1',
          'Bas i melodia',
          'E4q@3 D4q@2 C4h@1 | E4q@3 F4q@4 G4h@5 | G4q@5 F4q@4 E4q@3 D4q@2 | C4w@1 |',
          'C3w@5 | C3w@5 | G3w@1 | C3w@5 |',
        ),
        hands: 'both',
        labels: true,
      },
      {
        id: 's4-2',
        title: 'Unisono w oktawach',
        kind: 'exercise',
        intro:
          'Obie ręce grają ten sam dźwięk w dwóch oktawach i idą w tę samą stronę. Uwaga: numery palców są różne — prawa zaczyna kciukiem, lewa małym palcem.',
        song: ex(
          'ex-s4-2',
          'Oktawy',
          'C4q@1 D4q@2 E4q@3 F4q@4 | G4w@5 | G4q@5 F4q@4 E4q@3 D4q@2 | C4w@1 |',
          'C3q@5 D3q@4 E3q@3 F3q@2 | G3w@1 | G3q@1 F3q@2 E3q@3 D3q@4 | C3w@5 |',
        ),
        hands: 'both',
        labels: true,
      },
      {
        id: 's4-3',
        title: 'Ruch przeciwny',
        kind: 'exercise',
        intro: 'Ręce rozchodzą się jak w lustrze. Oba kciuki zaczynają razem, więc w obu rękach grają te same numery palców.',
        song: ex(
          'ex-s4-3',
          'Ruch przeciwny',
          'C4q@1 D4q@2 E4q@3 F4q@4 | G4h@5 F4q@4 E4q@3 | D4q@2 C4q@1 D4q@2 E4q@3 | C4w@1 |',
          'G3q@1 F3q@2 E3q@3 D3q@4 | C3h@5 D3q@4 E3q@3 | F3q@2 G3q@1 F3q@2 E3q@3 | G3w@1 |',
        ),
        hands: 'both',
        labels: true,
      },
      {
        id: 's4-4',
        title: 'Melodia z basem',
        kind: 'exercise',
        intro: 'Znana melodia w prawej ręce, a lewa dodaje bas na początku taktu: C albo G.',
        song: 'mary-baranek',
        hands: 'both',
        labels: true,
      },
      {
        id: 's4-final',
        plan: 'prawa ręka sama → lewa sama (C, F, G) → takty 1–4 razem → całość.',
        title: 'Mrugaj, gwiazdko',
        kind: 'piece',
        intro: 'Utwór końcowy: melodia w prawej ręce z sięgnięciem piątym palcem do A i bas C–F–G w lewej.',
        song: 'gwiazdka',
        hands: 'both',
        labels: true,
      },
    ],
  },
  {
    id: 's5',
    n: 5,
    title: 'Pozycja G i ósemki',
    subtitle: 'Nowa pozycja, szybsze nuty',
    goal: 'Przeniesiesz ręce do pozycji G, opanujesz ósemki i zagrasz świąteczny przebój.',
    color: '#f6b4a3',
    lessons: [
      {
        id: 's5-1',
        title: 'Pozycja G',
        kind: 'exercise',
        intro: 'Przesuń prawą rękę: kciuk na G4, mały palec na D5. Uwaga: po polsku dźwięk między A a C to H (w innych krajach B).',
        song: ex(
          'ex-s5-1',
          'Pozycja G',
          `G4q@1 A4q@2 B4q@3 C5q@4 | D5w@5 | D5q@5 C5q@4 B4q@3 A4q@2 | G4w@1 |
           G4q@1 B4q@3 D5h@5 | C5q@4 A4q@2 B4h@3 | A4q@2 B4q@3 A4q@2 G4q@1 | G4w@1 |`,
          undefined,
          { keyName: 'G-dur (pozycja)' },
        ),
        labels: true,
      },
      {
        id: 's5-2',
        title: 'Ósemki',
        kind: 'exercise',
        intro: 'Ósemka trwa pół uderzenia. Licz na głos „raz-i, dwa-i, trzy-i, cztery-i” — ósemki wypadają na liczbę i na „i”.',
        song: ex(
          'ex-s5-2',
          'Ósemki',
          'G4e@1 A4e@2 B4e@3 C5e@4 D5q@5 D5q | D5e@5 C5e@4 B4e@3 A4e@2 G4q@1 G4q | G4e@1 B4e@3 D5e@5 B4e@3 G4h@1 | A4e@2 B4e@3 C5e@4 A4e@2 G4h@1 |',
          undefined,
          { bpm: 76 },
        ),
        mode: 'tempo',
        labels: true,
      },
      {
        id: 's5-3',
        title: 'Lewa ręka w pozycji G',
        kind: 'exercise',
        intro: 'Lewa ręka: mały palec na G2, kciuk na D3. Bas G–D brzmi jak „bum–cyk” akompaniamentu.',
        song: ex(
          'ex-s5-3',
          'Bas w G',
          undefined,
          'G2q@5 A2q@4 B2q@3 C3q@2 | D3w@1 | D3q@1 C3q@2 B2q@3 A2q@4 | G2w@5 | G2h@5 D3h@1 | G2h@5 D3h@1 | C3h@2 G2h@5 | D3h@1 G2h@5 |',
        ),
        labels: true,
      },
      {
        id: 's5-4',
        title: 'Razem w G',
        kind: 'exercise',
        intro: 'Obie ręce w pozycji G: melodia w prawej, bas G–D w lewej.',
        song: ex(
          'ex-s5-4',
          'Razem w G',
          `B4q@3 A4q@2 G4h@1 | B4q@3 C5q@4 D5h@5 | D5q@5 C5q@4 B4q@3 A4q@2 | G4w@1 |
           B4e@3 C5e@4 D5q@5 B4q@3 G4q@1 | A4e@2 B4e@3 C5q@4 A4q@2 D5q@5 | B4q@3 A4q@2 B4q@3 A4q@2 | G4w@1 |`,
          'G2w@5 | G2h@5 D3h@1 | D3w@1 | G2w@5 | G2h@5 D3h@1 | D3h@1 A2h@4 | G2h@5 D3h@1 | G2w@5 |',
        ),
        hands: 'both',
        labels: true,
      },
      {
        id: 's5-final',
        plan: 'refren prawą ręką w pozycji G → bas G–D lewą → takty 1–8 razem → całość.',
        title: 'Dzwonki sań',
        kind: 'piece',
        intro: 'Utwór końcowy: refren „Jingle Bells”. Prawa ręka zostaje w pozycji G, lewa gra bas G–D z wycieczką do C w obu powtórzeniach refrenu.',
        song: 'jingle-bells',
        hands: 'both',
        labels: true,
      },
    ],
  },
  {
    id: 's6',
    n: 6,
    title: 'Krzyżyki, bemole i podróże ręki',
    subtitle: 'Czarne klawisze, przejście kciukiem',
    goal: 'Poznasz czarne klawisze w roli krzyżyków i bemoli oraz nauczysz się przenosić rękę w trakcie gry.',
    color: '#fbe29b',
    lessons: [
      {
        id: 's6-1',
        title: 'Krzyżyk: Fis',
        kind: 'exercise',
        intro:
          'Krzyżyk (♯) podwyższa dźwięk o pół tonu — do najbliższego klawisza w prawo. Fis to czarny klawisz tuż na prawo od F. Pozycja D: kciuk na D4.',
        song: ex(
          'ex-s6-1',
          'Pozycja D z Fis',
          'D4q@1 E4q@2 F#4q@3 G4q@4 | A4w@5 | A4q@5 G4q@4 F#4q@3 E4q@2 | D4w@1 | D4q@1 F#4q@3 A4h@5 | A4q@5 F#4q@3 D4h@1 |',
          undefined,
          { keyName: 'D-dur (pozycja)' },
        ),
        labels: true,
      },
      {
        id: 's6-2',
        title: 'Bemol: B',
        kind: 'exercise',
        intro:
          'Bemol (♭) obniża dźwięk o pół tonu — w lewo. Po polsku B to czarny klawisz między A i H. Pozycja F: kciuk na F4, palec 4 na B.',
        song: ex(
          'ex-s6-2',
          'Pozycja F z B',
          'F4q@1 G4q@2 A4q@3 Bb4q@4 | C5w@5 | C5q@5 Bb4q@4 A4q@3 G4q@2 | F4w@1 | F4q@1 A4q@3 C5h@5 | Bb4q@4 G4q@2 F4h@1 |',
          undefined,
          { keyName: 'F-dur (pozycja)' },
        ),
        labels: true,
      },
      {
        id: 's6-3',
        title: 'Przejście kciukiem',
        kind: 'exercise',
        intro: 'Gama ma 8 dźwięków, a ręka tylko 5 palców. Po E (palec 3) podłóż kciuk pod dłonią na F i graj dalej: 1-2-3-1-2-3-4-5.',
        song: ex(
          'ex-s6-3',
          'Gama C-dur',
          `C4q@1 D4q@2 E4q@3 F4q@1 | G4q@2 A4q@3 B4q@4 C5q@5 | C5q@5 B4q@4 A4q@3 G4q@2 | F4q@1 E4q@3 D4q@2 C4q@1 |
           C4e@1 D4e@2 E4e@3 F4e@1 G4e@2 A4e@3 B4e@4 C5e@5 | C5e@5 B4e@4 A4e@3 G4e@2 F4e@1 E4e@3 D4e@2 C4e@1 | C4w@1 |`,
        ),
        labels: true,
      },
      {
        id: 's6-4',
        title: 'Zmiana pozycji',
        kind: 'exercise',
        intro: 'Pauza to czas na przeniesienie dłoni. Zagraj frazę w pozycji C, przenieś rękę do pozycji G i wróć.',
        song: ex(
          'ex-s6-4',
          'Podróż ręki',
          'C4q@1 D4q@2 E4q@3 F4q@4 | G4h@5 rh | G4q@1 A4q@2 B4q@3 C5q@4 | D5h@5 rh | D5q@5 C5q@4 B4q@3 A4q@2 | G4h@1 rh | G4q@5 F4q@4 E4q@3 D4q@2 | C4w@1 |',
        ),
        labels: true,
      },
      {
        id: 's6-final',
        plan: 'takty 1–8 → 9–16 → 17–24, każdy fragment najpierw prawą ręką, potem razem → całość.',
        title: 'Cicha noc',
        kind: 'piece',
        intro: 'Utwór końcowy: kolęda w metrum 6/8 — liczymy sześć ósemek „raz-dwa-trzy, cztery-pięć-sześć”, a metronom stuka dwa razy w takcie: na „raz” i na „cztery”. Prawa ręka kilka razy zmienia pozycję.',
        song: 'cicha-noc',
        hands: 'both',
        labels: true,
      },
    ],
  },
  {
    id: 's7',
    n: 7,
    title: 'Akordy',
    subtitle: 'Trójdźwięki C, F, G7',
    goal: 'Akord to kilka dźwięków zagranych razem. Poznasz trójdźwięki C, F i G7 i zagrasz z nimi melodię.',
    color: '#8fc3e0',
    lessons: [
      {
        id: 's7-1',
        title: 'Trójdźwięk C-dur',
        kind: 'exercise',
        intro: 'Trójdźwięk C-dur to C–E–G: co drugi biały klawisz. W prawej ręce gramy go palcami 1-3-5. Wciśnij wszystkie trzy klawisze naraz.',
        song: ex(
          'ex-s7-1',
          'Akord C',
          '[C4 E4 G4]h@1,3,5 [C4 E4 G4]h | [C4 E4 G4]w | C4q@1 E4q@3 G4q@5 E4q@3 | [C4 E4 G4]w |',
        ),
        labels: true,
      },
      {
        id: 's7-2',
        title: 'C, F i G7 w lewej ręce',
        kind: 'exercise',
        intro:
          'Trzy akordy, które wystarczą do setek piosenek. Z C–E–G przesuń palec 2 na F i kciuk na A — to F. Do G7 mały palec schodzi na H, a palce 2 i 1 grają F i G.',
        song: ex(
          'ex-s7-2',
          'C–F–G7',
          undefined,
          '[C3 E3 G3]w@5,3,1 | [C3 F3 A3]w@5,2,1 | [C3 E3 G3]w@5,3,1 | [B2 F3 G3]w@5,2,1 | [C3 E3 G3]h@5,3,1 [C3 F3 A3]h@5,2,1 | [C3 E3 G3]h@5,3,1 [B2 F3 G3]h@5,2,1 | [C3 E3 G3]w@5,3,1 |',
          { bpm: 72 },
        ),
        labels: true,
      },
      {
        id: 's7-3',
        title: 'Akordy łamane',
        kind: 'exercise',
        intro: 'Akord można też rozłożyć — zagrać jego dźwięki po kolei. Tak brzmi wiele akompaniamentów.',
        song: ex(
          'ex-s7-3',
          'Akordy łamane',
          undefined,
          'C3e@5 E3e@3 G3e@1 E3e@3 C3e@5 E3e@3 G3e@1 E3e@3 | C3e@5 F3e@2 A3e@1 F3e@2 C3e@5 F3e@2 A3e@1 F3e@2 | B2e@5 F3e@2 G3e@1 F3e@2 B2e@5 F3e@2 G3e@1 F3e@2 | C3e@5 E3e@3 G3e@1 E3e@3 C3h@5 |',
          { bpm: 72 },
        ),
        labels: true,
      },
      {
        id: 's7-4',
        title: 'Melodia z akordami',
        kind: 'exercise',
        intro: 'Oda do radości, ale lewa ręka gra pełne akordy C i G7 na początku taktu.',
        song: 'oda-akordy',
        hands: 'both',
        labels: true,
      },
      {
        id: 's7-final',
        plan: 'same akordy lewej ręki (C, G7, F) → sama melodia → takty 1–8 razem → całość.',
        title: 'Sto lat',
        kind: 'piece',
        intro: 'Utwór końcowy: „Sto lat” z akordami C, F i G7 w lewej ręce — przyda się na każdych urodzinach!',
        song: 'sto-lat',
        hands: 'both',
        labels: true,
      },
    ],
  },
  {
    id: 's8',
    n: 8,
    title: 'Pierwsza klasyka',
    subtitle: 'Menuet z Notatnika Anny Magdaleny Bach',
    goal: 'Gama G-dur, ósemki w obu rękach i pełny Menuet G-dur — pierwszy utwór z prawdziwej literatury.',
    color: '#9cc77a',
    lessons: [
      {
        id: 's8-1',
        title: 'Gama G-dur',
        kind: 'exercise',
        intro: 'Gama G-dur ma jeden krzyżyk: Fis. Palcowanie jak w C-dur: 1-2-3, kciuk pod spód, 1-2-3-4-5.',
        song: ex(
          'ex-s8-1',
          'Gama G-dur',
          'G4q@1 A4q@2 B4q@3 C5q@1 | D5q@2 E5q@3 F#5q@4 G5q@5 | G5q@5 F#5q@4 E5q@3 D5q@2 | C5q@1 B4q@3 A4q@2 G4q@1 |',
          undefined,
          { keySig: 1, keyName: 'G-dur' },
        ),
        labels: true,
      },
      {
        id: 's8-2',
        title: 'Menuet: prawa ręka',
        kind: 'exercise',
        intro: 'Pierwsze osiem taktów menueta prawą ręką. Ósemki grane równo, jak kroki w tańcu: raz-i, dwa-i, trzy-i.',
        song: ex(
          'ex-s8-2',
          'Menuet — prawa ręka',
          `D5q@5 G4e@1 A4e@2 B4e@3 C5e@4 | D5q@5 G4q@1 G4q | E5q@5 C5e@1 D5e@2 E5e@3 F#5e@4 | G5q@5 G4q@1 G4q |
           C5q@4 D5e@5 C5e@4 B4e@3 A4e@2 | B4q@3 C5e@4 B4e@3 A4e@2 G4e@1 | F#4q@2 G4e@1 A4e@2 B4e@3 G4e@1 | A4h.@2 |`,
          undefined,
          { timeSig: [3, 4], bpm: 96, keySig: 1, keyName: 'G-dur' },
        ),
        labels: true,
      },
      {
        id: 's8-3',
        title: 'Menuet: lewa ręka',
        kind: 'exercise',
        intro: 'Te same takty w lewej ręce: na początku trójdźwięk G-dur, potem spokojna linia basu.',
        song: ex(
          'ex-s8-3',
          'Menuet — lewa ręka',
          undefined,
          '[G3 B3 D4]h@5,3,1 A3q@4 | B3h.@3 | C4h.@2 | B3h.@3 | A3h.@4 | G3h.@5 | D4q@1 B3q@3 G3q@5 | D4q@1 D3e@5 C4e@1 B3e@2 A3e@3 |',
          { timeSig: [3, 4], bpm: 96, keySig: 1, keyName: 'G-dur' },
        ),
        labels: true,
      },
      {
        id: 's8-4',
        title: 'Menuet: obie ręce',
        kind: 'exercise',
        intro: 'Połącz obie ręce w pierwszych ośmiu taktach. Zacznij powoli — tempo podkręcisz później.',
        song: ex(
          'ex-s8-4',
          'Menuet — obie ręce',
          `D5q@5 G4e@1 A4e@2 B4e@3 C5e@4 | D5q@5 G4q@1 G4q | E5q@5 C5e@1 D5e@2 E5e@3 F#5e@4 | G5q@5 G4q@1 G4q |
           C5q@4 D5e@5 C5e@4 B4e@3 A4e@2 | B4q@3 C5e@4 B4e@3 A4e@2 G4e@1 | F#4q@2 G4e@1 A4e@2 B4e@3 G4e@1 | A4h.@2 |`,
          '[G3 B3 D4]h@5,3,1 A3q@4 | B3h.@3 | C4h.@2 | B3h.@3 | A3h.@4 | G3h.@5 | D4q@1 B3q@3 G3q@5 | D4q@1 D3e@5 C4e@1 B3e@2 A3e@3 |',
          { timeSig: [3, 4], bpm: 90, keySig: 1, keyName: 'G-dur' },
        ),
        hands: 'both',
        labels: true,
      },
      {
        id: 's8-final',
        plan: 'takty 1–8 każdą ręką osobno → 1–16 razem w 70% tempa → 17–32 tak samo → całość, potem tempo +5%.',
        title: 'Menuet G-dur',
        kind: 'piece',
        intro: 'Utwór końcowy etapu: cały Menuet G-dur, obie części po 16 taktów. Gratulacje — to już prawdziwa literatura fortepianowa!',
        song: 'menuet-g',
        hands: 'both',
        labels: false,
      },
    ],
  },
];

/** Tory nauki. Każdy odblokowuje się od własnej pierwszej lekcji; numeracja etapów biegnie przez wszystkie tory. */
export const TRACKS: TrackDef[] = [
  {
    id: 'podstawy',
    roman: 'I',
    title: 'Podstawy',
    desc: 'Od środkowego C do Dla Elizy: czytanie nut, obie ręce, akordy, gamy i pierwsze utwory klasyczne.',
    stages: [...CORE_STAGES, ...ADVANCED_STAGES],
  },
  {
    id: 'sredni',
    roman: 'II',
    title: 'Średniozaawansowany',
    desc: 'Dla czytających nuty w obu kluczach: Mozart, Bach, Czajkowski, Clementi i etiudy Burgmüllera.',
    stages: INTERMEDIATE_STAGES,
  },
  {
    id: 'chopin',
    roman: 'III',
    title: 'Zaawansowany: Chopin',
    desc: 'Cztery preludia op. 28: rytm mazurka, śpiewna melodia nad akordami, pełne brzmienie i melodia w lewej ręce.',
    stages: CHOPIN_STAGES,
  },
  {
    id: 'schumann',
    roman: 'IV',
    title: 'Album dla młodzieży',
    desc: 'Pięć miniatur Schumanna op. 68: od śpiewnej Melodii do Małej etiudy — akompaniament, akordy i melodia w lewej ręce.',
    stages: SCHUMANN_STAGES,
  },
];

/** Wszystkie etapy po kolei (tory I–IV). */
export const STAGES: StageDef[] = TRACKS.flatMap((t) => t.stages);

export function trackOfStage(stage: StageDef): TrackDef {
  return TRACKS.find((t) => t.stages.includes(stage)) ?? TRACKS[0];
}

export function resolveSongDef(lesson: LessonDef): SongDef {
  if (typeof lesson.song !== 'string') return lesson.song;
  const def = getSongDef(lesson.song);
  if (!def) throw new Error(`Brak utworu ${lesson.song}`);
  return def;
}

export const ALL_LESSONS = STAGES.flatMap((s) => s.lessons.map((l) => ({ stage: s, lesson: l })));

export function findLesson(id: string) {
  return ALL_LESSONS.find((x) => x.lesson.id === id);
}

export function nextLesson(id: string) {
  const i = ALL_LESSONS.findIndex((x) => x.lesson.id === id);
  return i >= 0 ? ALL_LESSONS[i + 1] : undefined;
}
