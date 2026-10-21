import { techniqueDef, type TechSpec } from '../music/gen/technique';
import type { SongDef } from '../music/types';
import { excerpt, type LessonDef, type StageDef } from './lessonKit';
import { getSongDef } from './songs';

function piece(id: string): SongDef {
  const def = getSongDef(id);
  if (!def) throw new Error(`Brak utworu ${id}`);
  return def;
}

/** Rozgrzewka z generatora techniki pod własnym identyfikatorem (osobne ustawienia odtwarzacza). */
function warmup(id: string, spec: TechSpec): SongDef {
  return { ...techniqueDef(spec), id };
}

const HANDS = { p: 'R', l: 'L', obie: 'both' } as const;

/** Lekcja rozgrzewki: ćwiczenie techniczne w tonacji utworu, w tempie. */
function warmupLesson(stage: string, title: string, spec: TechSpec, intro: string, tips: string[]): LessonDef {
  return {
    id: `${stage}-1`,
    title,
    kind: 'exercise',
    intro,
    tips,
    song: warmup(`ex-${stage}-1`, spec),
    hands: HANDS[spec.hands],
    mode: 'tempo',
    tempo: 0.8,
    view: 'staff',
    labels: false,
  };
}

/* ───────── Tor II: średniozaawansowany ───────── */

const KV2 = piece('menuet-f-kv2');
const GMOLL = piece('menuet-gmoll');
const CHORAL = piece('choral-poranny');
const CANDEUR = piece('burgmuller-szczerosc');
const SONATINA = piece('sonatina-clementi');
const ARABESKA = piece('burgmuller-arabeska');

export const INTERMEDIATE_STAGES: StageDef[] = [
  {
    id: 's13',
    n: 13,
    title: 'Klasyczna fraza',
    subtitle: 'Mozart: Menuet F-dur KV 2',
    goal: 'Menuet, który Mozart napisał jako dziecko w 1762 roku: F-dur, triola w siódmym takcie i frazy zamykane jak zdania.',
    color: '#b9c4e8',
    lessons: [
      warmupLesson(
        's13',
        'Rozgrzewka: gama F-dur',
        { kind: 'gama', key: 'f-dur', hands: 'obie' },
        'Gama F-dur ma jeden bemol — B. W prawej ręce palcowanie jest wyjątkowe: B gra czwarty palec, a kciuk przechodzi dopiero na C (1-2-3-4-1-2-3-4). Lewa ręka gra jak w C-dur.',
        ['Najpierw każda ręka osobno, potem razem.', 'Kciuk w prawej ręce wchodzi pod dłoń tuż po B.'],
      ),
      {
        id: 's13-2',
        title: 'Prawa ręka: takty 1–8',
        kind: 'exercise',
        intro:
          'Melodia zaczyna się rozłożonym akordem F-dur od wysokiego F5 i krok po kroku schodzi w dół. W takcie 7 pojawia się triola: trzy ósemki w czasie jednej ćwierćnuty — zagraj je równo, bez przyspieszania.',
        tips: ['Ozdobniki z oryginału pominięto — graj tylko zapisane dźwięki.', 'Lewą rękę gra aplikacja — słuchaj, czy idziesz z nią równo.'],
        song: excerpt('ex-s13-2', 'Menuet F-dur — prawa ręka', KV2, 1, 8),
        hands: 'R',
        view: 'staff',
        labels: false,
      },
      {
        id: 's13-3',
        title: 'Lewa ręka: takty 1–8',
        kind: 'exercise',
        intro:
          'Lewa ręka gra spokojny bas półnutami i ćwierćnutami. Uważaj na skoki o oktawę: C4–C3 w takcie 3, F3–C3–F2 w takcie 4 i C4–G3–C3 na końcu.',
        tips: ['Przy skokach przenoś całą dłoń, nie rozciągaj palców.', 'W taktach 5–6 trzymaj C3 przez cały takt.'],
        song: excerpt('ex-s13-3', 'Menuet F-dur — lewa ręka', KV2, 1, 8),
        hands: 'L',
        view: 'staff',
        labels: false,
      },
      {
        id: 's13-4',
        title: 'Obie ręce: takty 1–8',
        kind: 'exercise',
        intro:
          'Połącz ręce w pierwszej części. Pierwsza fraza kończy się w takcie 4 na F — tonice, a druga w takcie 8 na akordzie C-dur, czyli dominancie. Dlatego część się powtarza, zanim muzyka pójdzie dalej.',
        tips: ['Licz trzy ćwierćnuty w takcie — menuet to taniec na trzy.', 'Zacznij w 75% tempa.'],
        song: excerpt('ex-s13-4', 'Menuet F-dur — takty 1–8', KV2, 1, 8),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.75,
        view: 'staff',
        labels: false,
      },
      {
        id: 's13-5',
        title: 'Druga część: g-moll',
        kind: 'exercise',
        intro:
          'Druga część zaczyna się od Es: przez chwilę muzyka idzie do g-moll (Fis w trzecim takcie), a potem przez akord C7 wraca do F-dur. Pilnuj znaków przygodnych — Es, Fis i znowu E.',
        tips: ['Znak przygodny działa tylko do końca taktu.', 'Ostatnie osiem taktów utworu to powrót tematu, który już znasz.'],
        song: excerpt('ex-s13-5', 'Menuet F-dur — druga część', KV2, 17, 24),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.75,
        view: 'staff',
        labels: false,
      },
      {
        id: 's13-final',
        plan: 'takty 1–8 razem w 75% tempa → druga część (17–24) → całość z powtórzeniem pierwszej części → tempo 100%.',
        title: 'Menuet F-dur',
        kind: 'piece',
        intro:
          'Utwór końcowy etapu: cały Menuet F-dur KV 2. Pierwsza część gra się dwa razy, druga prowadzi przez g-moll i wraca do tematu z początku.',
        tips: ['Ćwierćnuty graj lekko, ósemki płynnie — tak brzmi menuet.', 'Ozdobniki z oryginału są pominięte.'],
        song: 'menuet-f-kv2',
        hands: 'both',
        view: 'staff',
        labels: false,
      },
    ],
  },
  {
    id: 's14',
    n: 14,
    title: 'Dwa głosy',
    subtitle: 'Menuet g-moll z Notatnika Anny Magdaleny Bach',
    goal: 'W menuecie Christiana Petzolda każda ręka prowadzi własną melodię. Poznasz g-moll i jego tonację równoległą — B-dur.',
    color: '#d7b4e0',
    lessons: [
      warmupLesson(
        's14',
        'Rozgrzewka: gama g-moll',
        { kind: 'gama', key: 'g-moll', hands: 'obie' },
        'Gama g-moll harmoniczna ma dwa bemole, B i Es, oraz podwyższony siódmy stopień — Fis. Palcowanie jak w G-dur: w prawej ręce 1-2-3, kciuk pod spód, 1-2-3-4-5.',
        ['Między Es a Fis jest półtora tonu — ten skok daje gamie harmonicznej jej charakter.', 'W menuecie Fis pojawia się w lewej ręce tuż przed G.'],
      ),
      {
        id: 's14-2',
        title: 'Prawa ręka: takty 1–8',
        kind: 'exercise',
        intro:
          'Melodia zaczyna się wysoko, od B5, i schodzi krokami. W takcie 3 skacze o oktawę z G5 na G4, a potem ósemkami wspina się z powrotem do D5.',
        tips: ['Skok o oktawę przygotuj w czasie ćwierćnuty G5.', 'Ósemki G–A–B–C graj palcami 1-2-3-4, a D5 w takcie 4 piątym.'],
        song: excerpt('ex-s14-2', 'Menuet g-moll — prawa ręka', GMOLL, 1, 8),
        hands: 'R',
        view: 'staff',
        labels: false,
      },
      {
        id: 's14-3',
        title: 'Lewa ręka: takty 1–8',
        kind: 'exercise',
        intro:
          'Bas schodzi po gamie: G–F–Es–D, każdy dźwięk przez cały takt. W takcie 4 lewa ręka odpowiada prawej szybkimi ósemkami D4–C4–B3–A3.',
        tips: ['To druga melodia, a nie tylko akompaniament — słuchaj jej.', 'Fis w takcie 7 prowadzi do G.'],
        song: excerpt('ex-s14-3', 'Menuet g-moll — lewa ręka', GMOLL, 1, 8),
        hands: 'L',
        view: 'staff',
        labels: false,
      },
      {
        id: 's14-4',
        title: 'Pierwsza część obiema rękami',
        kind: 'exercise',
        intro:
          'Pierwsza część ma 16 taktów. Pierwsza fraza kończy się na D — dominancie, druga w B-dur, tonacji równoległej. Gdy ręce grają ósemki na zmianę, słuchaj, jak głosy sobie odpowiadają.',
        tips: ['W takcie 12 lewa ręka gra H zamiast B — to krok w stronę c-moll.', 'Zacznij w 75% tempa.'],
        song: excerpt('ex-s14-4', 'Menuet g-moll — takty 1–16', GMOLL, 1, 16),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.75,
        view: 'staff',
        labels: false,
      },
      {
        id: 's14-5',
        title: 'Druga część obiema rękami',
        kind: 'exercise',
        intro:
          'Druga część zaczyna się w B-dur, w czwartym takcie dochodzi do F-dur (E bez bemola), wraca do B-dur, a od dziewiątego taktu zmierza do g-moll. W trzynastym takcie prawa ręka gra gamę g-moll melodyczną — w górę z E i Fis.',
        tips: ['W taktach 9–11 każdy takt zaczyna się od G4 — kciuk wraca na to samo miejsce.', 'Ostatni takt to G, tonika, na której kończy się cały menuet.'],
        song: excerpt('ex-s14-5', 'Menuet g-moll — druga część', GMOLL, 33, 48),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.75,
        view: 'staff',
        labels: false,
      },
      {
        id: 's14-final',
        plan: 'pierwsza część (1–16) w 75% tempa → druga część (33–48) → całość z powtórzeniami → tempo 100%.',
        title: 'Menuet g-moll',
        kind: 'piece',
        intro:
          'Utwór końcowy etapu: cały Menuet g-moll z powtórzeniami — 64 takty. Prowadź oba głosy równo: lewa ręka jest tu drugą melodią, a nie tłem.',
        tips: ['Na końcu pierwszej części prawa ręka dokłada dwudźwięk D–F do B — zagraj trzy dźwięki naraz.', 'Powtórzenie zagraj tak samo uważnie jak pierwszy raz.'],
        song: 'menuet-gmoll',
        hands: 'both',
        view: 'staff',
        labels: false,
      },
    ],
  },
  {
    id: 's15',
    n: 15,
    title: 'Chorał',
    subtitle: 'Czajkowski: Poranna modlitwa',
    goal: 'Pierwsza miniatura z Albumu dla młodzieży op. 39 to chorał: cztery głosy jak w chórze, po dwa w każdej ręce. Nauczysz się trzymać jeden dźwięk, gdy drugi idzie dalej.',
    color: '#9fd4c4',
    lessons: [
      warmupLesson(
        's15',
        'Rozgrzewka: kadencja G-dur',
        { kind: 'kadencja', key: 'g-dur', hands: 'obie' },
        'Kadencja I–IV–I–V7–I w G-dur: akordy G, C i D7. Wspólne dźwięki zostają pod tymi samymi palcami — tak samo łączy się akordy w chorale.',
        ['Nie odrywaj ręki między akordami — ruszają się tylko palce, które muszą.', 'D7 ma Fis — to on prowadzi z powrotem do G.'],
      ),
      {
        id: 's15-2',
        title: 'Prawa ręka: dwa głosy',
        kind: 'exercise',
        intro:
          'Prawa ręka gra sopran i alt. W taktach 1–4 idą razem jak dwudźwięki, a od taktu 5 każdy głos ma własny rytm — dźwięk, który trwa dłużej, trzymaj, gdy drugi głos idzie dalej.',
        tips: ['Dwudźwięk wciskaj równo, oboma palcami naraz.', 'Wolne tempo to część utworu — graj spokojnie.'],
        song: excerpt('ex-s15-2', 'Poranna modlitwa — prawa ręka', CHORAL, 1, 8),
        hands: 'R',
        view: 'staff',
        labels: false,
      },
      {
        id: 's15-3',
        title: 'Lewa ręka: dwa głosy',
        kind: 'exercise',
        intro:
          'Lewa ręka gra tenor i bas. W taktach 1–4 są to dwudźwięki, a od taktu 5 bas rusza osobno: Gis–A–G, Fis–G–A, a w takcie 7 H–C–Cis, chromatycznie w górę.',
        tips: ['Górny głos trzymaj kciukiem, bas prowadź małym palcem.', 'Każdy krzyżyk przygodny przeczytaj, zanim zagrasz takt.'],
        song: excerpt('ex-s15-3', 'Poranna modlitwa — lewa ręka', CHORAL, 1, 8),
        hands: 'L',
        view: 'staff',
        labels: false,
      },
      {
        id: 's15-4',
        title: 'Cztery głosy: takty 1–8',
        kind: 'exercise',
        intro:
          'Połącz cztery głosy. Pierwsza fraza kończy się w takcie 4 akordem H-dur z Dis — dominantą e-moll, a druga w takcie 8 akordem D-dur, dominantą G-dur.',
        tips: ['Słuchaj górnego głosu — to melodia chorału.', 'Między frazami weź oddech, ale nie zatrzymuj pulsu.'],
        song: excerpt('ex-s15-4', 'Poranna modlitwa — takty 1–8', CHORAL, 1, 8),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.8,
        view: 'staff',
        labels: false,
      },
      {
        id: 's15-5',
        title: 'Zakończenie na dźwięku pedałowym',
        kind: 'exercise',
        intro:
          'W ostatnich taktach bas powtarza G2 ósemkami, a potem trzyma je do końca. Nad tym dźwiękiem pedałowym przechodzą akordy z Es i Cis, które napinają harmonię, zanim wszystko rozwiąże się w G-dur.',
        tips: ['G2 graj lekko i równo — to tło, nie melodia.', 'Ostatni akord G–H–D przytrzymaj do końca taktu.'],
        song: excerpt('ex-s15-5', 'Poranna modlitwa — zakończenie', CHORAL, 17, 24),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.8,
        view: 'staff',
        labels: false,
      },
      {
        id: 's15-final',
        plan: 'takty 1–8 → 9–16 → zakończenie 17–24 → całość w 80% tempa → tempo 100%.',
        title: 'Poranna modlitwa',
        kind: 'piece',
        intro:
          'Utwór końcowy etapu: cała Poranna modlitwa Czajkowskiego. To 24 takty spokojnego chorału — liczy się równe łączenie akordów i trzymanie dźwięków przez pełną wartość.',
        tips: ['W takcie 12 zabrzmi akord Fis-dur z Ais i Cis — sprawdź znaki przed zagraniem.', 'Aplikacja nie ocenia puszczania klawiszy, ale słuch tak: trzymaj nuty do końca.'],
        song: 'choral-poranny',
        hands: 'both',
        view: 'staff',
        labels: false,
      },
    ],
  },
  {
    id: 's16',
    n: 16,
    title: 'Równe ósemki',
    subtitle: 'Burgmüller: Szczerość op. 100 nr 1',
    goal: 'Pierwsza z 25 łatwych etiud op. 100 Friedricha Burgmüllera: płynne, równe ósemki nad spokojnymi akordami, a w środku melodia w lewej ręce.',
    color: '#f0c6d4',
    lessons: [
      warmupLesson(
        's16',
        'Rozgrzewka: Hanon nr 1',
        { kind: 'hanon', key: 'c-dur', hands: 'obie' },
        'Pierwsze ćwiczenie z „Pianisty wirtuoza” Hanona: ten sam wzór ósemek wędruje w górę i w dół gamy C-dur. Dokładnie tego potrzebuje Szczerość — każda ósemka tak samo równa.',
        ['Graj wolno; tempo podnoś dopiero, gdy ósemki są równe.', 'Palce blisko klawiszy — ruch zaczyna się w palcu, nie w nadgarstku.'],
      ),
      {
        id: 's16-2',
        title: 'Prawa ręka: takty 1–8',
        kind: 'exercise',
        intro:
          'Prawa ręka gra ósemki bez przerwy. Każdy takt to krótki wzór, który zaczyna się od wyższego dźwięku i schodzi: G–E–D–C w pierwszym takcie, C–A–G–F w drugim. Dłoń trzymaj nad pięcioma klawiszami i przesuwaj ją dopiero, gdy zmienia się wzór.',
        tips: ['G–E–D–C graj palcami 5-3-2-1.', 'Słuchaj, czy ostatnia ósemka taktu nie jest słabsza od pierwszej.'],
        song: excerpt('ex-s16-2', 'Szczerość — prawa ręka', CANDEUR, 1, 8),
        hands: 'R',
        mode: 'tempo',
        tempo: 0.7,
        view: 'staff',
        labels: false,
      },
      {
        id: 's16-3',
        title: 'Obie ręce: takty 1–8',
        kind: 'exercise',
        intro:
          'Lewa ręka trzyma całe nuty — akordy C, F, C, G7, C, D7 i G. Wciśnij akord razem z pierwszą ósemką prawej ręki i trzymaj go przez cały takt.',
        tips: ['W takcie 3 akord jest związany łukiem z taktem 4 — nie powtarzaj go.', 'Zacznij w 70% tempa.'],
        song: excerpt('ex-s16-3', 'Szczerość — takty 1–8', CANDEUR, 1, 8),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.7,
        view: 'staff',
        labels: false,
      },
      {
        id: 's16-4',
        title: 'Melodia w lewej ręce',
        kind: 'exercise',
        intro:
          'W środkowej części ósemki przechodzą do lewej ręki, a prawa gra na przemian figury i długie dwudźwięki C–E. W piątym takcie prawa ręka gra dwa głosy: górny trzyma G i Fis, dolny gra ósemki Es–D–C.',
        tips: ['G–H–C–D w lewej ręce graj palcami 5-3-2-1.', 'Es to znak przygodny — po nim muzyka wraca do C-dur.'],
        song: excerpt('ex-s16-4', 'Szczerość — melodia w lewej ręce', CANDEUR, 17, 24),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.7,
        view: 'staff',
        labels: false,
      },
      {
        id: 's16-final',
        plan: 'takty 1–8 razem w 70% tempa → środkowa część (17–24) → całość → tempo 100%.',
        title: 'Szczerość',
        kind: 'piece',
        intro:
          'Utwór końcowy etapu: cała Szczerość — 38 taktów. Po powtórzonym temacie melodia przechodzi do lewej ręki, a na koniec wracają ósemki prawej ręki i spokojne zakończenie w C-dur.',
        tips: ['Utrzymaj jedno tempo od początku do końca — ósemki nie mogą przyspieszać.', 'W zakończeniu lewa ręka gra akord z As (f-moll) — przygotuj go wcześniej.'],
        song: 'burgmuller-szczerosc',
        hands: 'both',
        view: 'staff',
        labels: false,
      },
    ],
  },
  {
    id: 's17',
    n: 17,
    title: 'Forma sonatowa',
    subtitle: 'Clementi: Sonatina C-dur op. 36 nr 1',
    goal: 'Pierwsza część Sonatiny Clementiego to forma sonatowa w miniaturze: dwa tematy, przetworzenie w molu i repryza. Do tego gamy i łamane akordy w obu rękach.',
    color: '#c7d98a',
    lessons: [
      warmupLesson(
        's17',
        'Rozgrzewka: gama C-dur na dwie oktawy',
        { kind: 'gama2', key: 'c-dur', hands: 'obie' },
        'Sonatina ma biegniki po gamie, więc rozgrzewka to gama C-dur na dwie oktawy w ósemkach. W każdej oktawie są dwa przejścia: w prawej ręce kciuk wchodzi pod trzeci i czwarty palec, w lewej trzeci i czwarty palec przechodzą nad kciukiem.',
        ['Ósemki mają być równe także w miejscu przejścia kciuka.', 'Najpierw każda ręka osobno.'],
      ),
      {
        id: 's17-2',
        title: 'Pierwszy temat',
        kind: 'exercise',
        intro:
          'Temat zaczyna się rozłożonym akordem C-dur: C–E–C–G–G. Lewa ręka gra pojedyncze dźwięki, więc łatwo ją dołączyć. W takcie 8 prawa ręka biegnie gamą G-dur z Fis — to wejście do drugiego tematu.',
        tips: ['Metrum 2/2 (alla breve): dwa uderzenia w takcie, każde na półnutę.', 'Biegnik w takcie 8 zacznij kciukiem na G4: 1-2-3, kciuk pod spód, 1-2-3-4-5.'],
        song: excerpt('ex-s17-2', 'Sonatina — pierwszy temat', SONATINA, 1, 8),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.7,
        view: 'staff',
        labels: false,
      },
      {
        id: 's17-3',
        title: 'Drugi temat w G-dur',
        kind: 'exercise',
        intro:
          'Drugi temat jest w G-dur. Lewa ręka gra łamany akord Fis–D–A–D, a prawa skacze o oktawę A4–A5 i biegnie gamą do H5. W trzecim i czwartym takcie melodia sięga C6 i D6 — najwyższych dźwięków utworu.',
        tips: ['Łamany akord w lewej ręce: palce 5-1-3-1.', 'Oktawę A4–A5 obejmij kciukiem i piątym palcem.'],
        song: excerpt('ex-s17-3', 'Sonatina — drugi temat', SONATINA, 9, 15),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.7,
        view: 'staff',
        labels: false,
      },
      {
        id: 's17-4',
        title: 'Przetworzenie w c-moll',
        kind: 'exercise',
        intro:
          'Przetworzenie zaczyna się od tematu na akordzie G7, ale w drugim takcie pojawia się Es — muzyka idzie w stronę c-moll. W piątym i szóstym takcie prawa ręka gra łamane oktawy G5–G4, a lewa schodzi F–D, Es–C i za każdym razem wraca do G3.',
        tips: ['Łamane oktawy graj z luźnym nadgarstkiem: kciuk na G4, piąty palec na G5.', 'Fragment kończy się na G — dominancie, po której wraca temat w C-dur.'],
        song: excerpt('ex-s17-4', 'Sonatina — przetworzenie', SONATINA, 31, 38),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.7,
        view: 'staff',
        labels: false,
      },
      {
        id: 's17-final',
        plan: 'temat (1–8) → drugi temat (9–15) → ekspozycja z powtórzeniem → przetworzenie i repryza (31–53) → całość w 75% tempa → tempo 100%.',
        title: 'Sonatina C-dur, cz. I',
        kind: 'piece',
        intro:
          'Utwór końcowy etapu: cała pierwsza część Sonatiny — 76 taktów z powtórzeniami. W repryzie, od taktu 39, temat wraca oktawę niżej, a drugi temat jest już w C-dur, nie w G-dur.',
        tips: ['Powtórzenia graj w tym samym tempie — nie przyspieszaj w biegnikach.', 'Przed repryzą weź oddech na pauzie w takcie 38.'],
        song: 'sonatina-clementi',
        hands: 'both',
        view: 'staff',
        labels: false,
      },
    ],
  },
  {
    id: 's18',
    n: 18,
    title: 'Biegłość',
    subtitle: 'Burgmüller: Arabeska op. 100 nr 2',
    goal: 'Szybka etiuda w a-moll: szesnastkowe figury przechodzą z prawej ręki do lewej, a akordy grane są krótko. Uczy lekkości i równych palców w szybkim tempie.',
    color: '#e3b98f',
    lessons: [
      warmupLesson(
        's18',
        'Rozgrzewka: gama a-moll na dwie oktawy',
        { kind: 'gama2', key: 'a-moll', hands: 'obie' },
        'Gama a-moll harmoniczna na dwie oktawy w ósemkach — z Gis, które pojawia się też w Arabesce. Palcowanie jak w C-dur.',
        ['Gis gra czwarty palec prawej ręki.', 'Utrzymaj równe ósemki, zanim przyspieszysz.'],
      ),
      {
        id: 's18-2',
        title: 'Figura w prawej ręce',
        kind: 'exercise',
        intro:
          'Najpierw lewa ręka gra dwa takty akordów, potem wchodzi prawa: cztery szesnastki A–H–C–H i ósemka A. Figura wspina się z taktu na takt, aż do E6 w szóstym takcie.',
        tips: ['A–H–C–H–A graj palcami 1-2-3-2-1.', 'Po każdej figurze jest pauza — użyj jej, żeby przenieść rękę wyżej.'],
        song: excerpt('ex-s18-2', 'Arabeska — prawa ręka', ARABESKA, 1, 10),
        hands: 'R',
        mode: 'tempo',
        tempo: 0.7,
        view: 'staff',
        labels: false,
      },
      {
        id: 's18-3',
        title: 'Obie ręce: takty 1–10',
        kind: 'exercise',
        intro:
          'Lewa ręka gra akordy na ćwierćnuty: a-moll, d-moll, C-dur i G7. Graj je krótko i lekko, żeby nie zagłuszały szesnastek.',
        tips: ['Staccato nie jest oceniane, ale lekka lewa ręka pomaga prawej.', 'Zacznij w 70% tempa.'],
        song: excerpt('ex-s18-3', 'Arabeska — takty 1–10', ARABESKA, 1, 10),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.7,
        view: 'staff',
        labels: false,
      },
      {
        id: 's18-4',
        title: 'Figura w lewej ręce',
        kind: 'exercise',
        intro:
          'W środkowej części figura przechodzi do lewej ręki: Gis–A–H–A–Gis, a prawa gra nad nią spokojną melodię ćwierćnutami z kropką. W piątym takcie pojawia się Cis.',
        tips: ['Gis–A–H–A w lewej ręce graj palcami 3-2-1-2.', 'Prawą rękę gra aplikacja — skup się na równych szesnastkach w basie.'],
        song: excerpt('ex-s18-4', 'Arabeska — figura w lewej ręce', ARABESKA, 19, 26),
        hands: 'L',
        mode: 'tempo',
        tempo: 0.7,
        view: 'staff',
        labels: false,
      },
      {
        id: 's18-final',
        plan: 'takty 1–10 razem w 70% tempa → środek z figurą w lewej ręce (19–26) → całość w 80% tempa → tempo 100%.',
        title: 'Arabeska',
        kind: 'piece',
        intro:
          'Utwór końcowy toru: cała Arabeska — 55 taktów. Pod koniec figura wznosi się aż do A6, a ostatnia zbiega w dół w obu rękach naraz.',
        tips: ['Tempo podnoś stopniowo — lepiej równo w 80% niż nierówno w 100%.', 'Ostatni akord przygotuj podczas zbiegającej figury.'],
        song: 'burgmuller-arabeska',
        hands: 'both',
        view: 'staff',
        labels: false,
      },
    ],
  },
];

/* ───────── Tor III: preludia Chopina ───────── */

const PREL_A = piece('preludium-a-dur');
const PREL_E = piece('preludium-e-moll');
const PREL_C = piece('preludium-c-moll');

export const CHOPIN_STAGES: StageDef[] = [
  {
    id: 's19',
    n: 19,
    title: 'Rytm mazurka',
    subtitle: 'Chopin: Preludium A-dur op. 28 nr 7',
    goal: 'Najkrótsze z preludiów Chopina: 16 taktów w rytmie mazurka. Prawa ręka gra akordy z melodią w górnym głosie, a lewa — bas i akordy na drugą i trzecią miarę.',
    color: '#a6c8d8',
    lessons: [
      warmupLesson(
        's19',
        'Rozgrzewka: kadencja A-dur',
        { kind: 'kadencja', key: 'a-dur', hands: 'obie' },
        'Kadencja I–IV–I–V7–I w A-dur: akordy A, D i E7, z trzema krzyżykami — Fis, Cis i Gis. Preludium opiera się właśnie na A-dur i E7.',
        ['Gis to dźwięk prowadzący — po E7 wraca A.', 'Akordy łącz bez odrywania całej dłoni.'],
      ),
      {
        id: 's19-2',
        title: 'Prawa ręka: takty 1–8',
        kind: 'exercise',
        intro:
          'Preludium zaczyna się od przedtaktu E4. Każda fraza ma ten sam rytm mazurka: ósemka z kropką, szesnastka i dwie ćwierćnuty. Melodia leży w górnym głosie akordów — niech będzie najwyraźniejsza.',
        tips: ['Ósemkę z kropką i szesnastkę graj blisko siebie, z naciskiem na pierwszą.', 'Przedtakt E4 graj spokojnie — to wejście, nie akcent.'],
        song: excerpt('ex-s19-2', 'Preludium A-dur — prawa ręka', PREL_A, 1, 8),
        hands: 'R',
        view: 'staff',
        labels: false,
      },
      {
        id: 's19-3',
        title: 'Lewa ręka: takty 1–8',
        kind: 'exercise',
        intro:
          'Lewa ręka gra wzór „bas–akord–akord”: na raz niski dźwięk, na dwa i trzy dwudźwięk albo akord wyżej. W takcie 7 bas schodzi aż do A1.',
        tips: ['Skok z basu do akordu rób łukiem, z luźnym nadgarstkiem.', 'Pedał nie jest oceniany — ćwicz najpierw bez niego, żeby słyszeć każdy dźwięk.'],
        song: excerpt('ex-s19-3', 'Preludium A-dur — lewa ręka', PREL_A, 1, 8),
        hands: 'L',
        view: 'staff',
        labels: false,
      },
      {
        id: 's19-4',
        title: 'Obie ręce: takty 1–8',
        kind: 'exercise',
        intro:
          'Połącz ręce w pierwszej połowie. Takty 1–4 i 5–8 to dwie podobne frazy: każda zaczyna się na E7 i kończy na A-dur.',
        tips: ['Na trzecią miarę taktu 4 prawa ręka gra już wejście do następnej frazy.', 'Zacznij w 75% tempa.'],
        song: excerpt('ex-s19-4', 'Preludium A-dur — takty 1–8', PREL_A, 1, 8),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.75,
        view: 'staff',
        labels: false,
      },
      {
        id: 's19-5',
        title: 'Kulminacja i zakończenie',
        kind: 'exercise',
        intro:
          'Druga połowa preludium. W czwartym takcie fragmentu zabrzmi najmocniejszy akord utworu: Fis7 w lewej ręce i Ais–Cis–E w prawej. Potem harmonia schodzi przez h-moll i E7 do A-dur.',
        tips: ['Duży akord przygotuj wcześniej — palce ustaw podczas poprzedniej ćwierćnuty.', 'Ostatni akord A-dur trzymaj przez pełną półnutę.'],
        song: excerpt('ex-s19-5', 'Preludium A-dur — takty 9–16', PREL_A, 9, 16),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.75,
        view: 'staff',
        labels: false,
      },
      {
        id: 's19-final',
        plan: 'takty 1–8 razem w 75% tempa → 9–16 → całość → tempo 100%.',
        title: 'Preludium A-dur',
        kind: 'piece',
        intro:
          'Utwór końcowy etapu: całe Preludium A-dur op. 28 nr 7 — przedtakt i 16 taktów. Graj spokojnie, z wyraźną melodią w górnym głosie prawej ręki.',
        tips: ['Przednutka z oryginału jest pominięta — graj tylko zapisane dźwięki.', 'Pedał nie jest oceniany, ale w domu warto ćwiczyć z nim i bez niego.'],
        song: 'preludium-a-dur',
        hands: 'both',
        view: 'staff',
        labels: false,
      },
    ],
  },
  {
    id: 's20',
    n: 20,
    title: 'Melodia nad akordami',
    subtitle: 'Chopin: Preludium e-moll op. 28 nr 4',
    goal: 'Prawa ręka śpiewa długie dźwięki, a lewa gra ósemkowe akordy, w których co chwilę zmienia się tylko jeden dźwięk. Uczy słuchania harmonii i spokojnego, równego akompaniamentu.',
    color: '#bfb3e0',
    lessons: [
      warmupLesson(
        's20',
        'Rozgrzewka: przewroty e-moll',
        { kind: 'przewroty', key: 'e-moll', hands: 'l' },
        'Trójdźwięk e-moll w postaci zasadniczej i w przewrotach, lewą ręką. W preludium lewa ręka przez cały czas trzyma takie układy akordów i zmienia je po jednym dźwięku.',
        ['Wspólne dźwięki zostają pod palcami — przenosi się tylko jeden.', 'Akord wciskaj wszystkimi palcami naraz.'],
      ),
      {
        id: 's20-2',
        title: 'Lewa ręka: akordy ósemkami',
        kind: 'exercise',
        intro:
          'Lewa ręka gra akordy równymi ósemkami, osiem w takcie. Co chwilę jeden dźwięk schodzi o pół tonu — na przykład E na Dis albo Fis na F — a reszta zostaje. Zmieniaj tylko ten palec, który musi się ruszyć.',
        tips: ['Ósemki graj cicho i równo — to tło dla melodii.', 'Przedtakt należy do prawej ręki; lewa wchodzi na raz pierwszego taktu.'],
        song: excerpt('ex-s20-2', 'Preludium e-moll — lewa ręka', PREL_E, 1, 12),
        hands: 'L',
        view: 'staff',
        labels: false,
      },
      {
        id: 's20-3',
        title: 'Prawa ręka: melodia',
        kind: 'exercise',
        intro:
          'Melodia prawie stoi w miejscu: H–C, potem A–H i Fis–A. W taktach 9 i 12 przyspiesza — szybsze nuty prowadzą do następnej frazy.',
        tips: ['Długie nuty trzymaj przez pełną wartość — śpiewaj je w myślach.', 'W takcie 12 triola D–C–H: trzy ósemki w czasie jednej ćwierćnuty.'],
        song: excerpt('ex-s20-3', 'Preludium e-moll — prawa ręka', PREL_E, 1, 12),
        hands: 'R',
        view: 'staff',
        labels: false,
      },
      {
        id: 's20-4',
        title: 'Obie ręce: takty 1–12',
        kind: 'exercise',
        intro:
          'Połącz melodię z akordami w pierwszej połowie. Kończy się ona w takcie 12 akordem H7 z Dis — dominantą e-moll — i krótką pauzą.',
        tips: ['Lewa ręka cicho, prawa śpiewa — słuchaj, czy melodia nie ginie.', 'Zacznij w 75% tempa.'],
        song: excerpt('ex-s20-4', 'Preludium e-moll — takty 1–12', PREL_E, 1, 12),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.75,
        view: 'staff',
        labels: false,
      },
      {
        id: 's20-5',
        title: 'Kulminacja i koniec',
        kind: 'exercise',
        intro:
          'Druga połowa zaczyna się jak pierwsza, ale w taktach 4–6 fragmentu melodia nagle przyspiesza i wznosi się aż do C6 — to kulminacja preludium. Potem muzyka cichnie, a akordy H-dur i e-moll zamykają utwór.',
        tips: ['W kulminacji nie przyspieszaj lewej ręki — ósemki zostają równe.', 'W ostatnich dwóch taktach lewa ręka schodzi do oktaw H1 i E1 — najniższych dźwięków utworu.'],
        song: excerpt('ex-s20-5', 'Preludium e-moll — takty 13–25', PREL_E, 13, 25),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.75,
        view: 'staff',
        labels: false,
      },
      {
        id: 's20-final',
        plan: 'lewa ręka sama (1–12) → obie ręce 1–12 → 13–25 → całość w 75% tempa → tempo 100%.',
        title: 'Preludium e-moll',
        kind: 'piece',
        intro:
          'Utwór końcowy etapu: całe Preludium e-moll op. 28 nr 4 — przedtakt i 25 taktów. Melodia śpiewa nad akordami, które przez cały utwór powoli schodzą w dół.',
        tips: ['Przednutki z oryginału są pominięte.', 'To preludium nie potrzebuje szybkiego tempa, tylko spokoju i równych ósemek.'],
        song: 'preludium-e-moll',
        hands: 'both',
        view: 'staff',
        labels: false,
      },
    ],
  },
  {
    id: 's21',
    n: 21,
    title: 'Pełne akordy',
    subtitle: 'Chopin: Preludium c-moll op. 28 nr 20',
    goal: 'Trzynaście taktów uroczystych akordów: prawa ręka gra po cztery dźwięki naraz, lewa — oktawy w basie. Uczy pewnego chwytania akordów i równego, wolnego tempa.',
    color: '#d9a5a5',
    lessons: [
      warmupLesson(
        's21',
        'Rozgrzewka: kadencja c-moll',
        { kind: 'kadencja', key: 'c-moll', hands: 'obie' },
        'Kadencja w c-moll: akordy c-moll, f-moll i G7. Tonacja ma trzy bemole — B, Es i As — a w G7 pojawia się H, podwyższony siódmy stopień. To szkielet harmonii całego preludium.',
        ['H w G7 to kasownik — w c-moll podwyższa siódmy stopień.', 'Akordy wciskaj wszystkimi palcami naraz, z ciężaru ręki.'],
      ),
      {
        id: 's21-2',
        title: 'Prawa ręka: akordy czterodźwiękowe',
        kind: 'exercise',
        intro:
          'Prawa ręka gra akordy na ćwierćnuty, a na trzecią miarę — ósemkę z kropką i szesnastkę. W pierwszym takcie: c-moll, As-dur, G7 i znowu c-moll.',
        tips: ['Najwyższy głos to melodia — niech brzmi najmocniej.', 'Na trzecią miarę dolny głos trzyma dwudźwięk G–H, gdy górny gra ósemkę z kropką.'],
        song: excerpt('ex-s21-2', 'Preludium c-moll — prawa ręka', PREL_C, 1, 4),
        hands: 'R',
        view: 'staff',
        labels: false,
      },
      {
        id: 's21-3',
        title: 'Lewa ręka: oktawy w basie',
        kind: 'exercise',
        intro:
          'Lewa ręka gra oktawy na każdą ćwierćnutę, czasem z kwintą w środku. Skoki są duże: w takcie 3 z G1 na C1 — najniższy dźwięk utworu.',
        tips: ['Oktawę obejmij kciukiem i piątym palcem — dłoń zostaje rozpięta między skokami.', 'Patrz w nuty: odległość skoku poczujesz w ręce szybciej niż zobaczysz.'],
        song: excerpt('ex-s21-3', 'Preludium c-moll — lewa ręka', PREL_C, 1, 4),
        hands: 'L',
        view: 'staff',
        labels: false,
      },
      {
        id: 's21-4',
        title: 'Obie ręce: pierwsza fraza',
        kind: 'exercise',
        intro:
          'Pierwsza fraza to cztery takty pełnych akordów, w nutach fortissimo. Obie ręce uderzają razem na każdą ćwierćnutę — trzymaj równy, wolny puls.',
        tips: ['Dynamika nie jest oceniana — słuchaj sam, czy akordy brzmią pełnie.', 'Zacznij w 75% tempa.'],
        song: excerpt('ex-s21-4', 'Preludium c-moll — takty 1–4', PREL_C, 1, 4),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.75,
        view: 'staff',
        labels: false,
      },
      {
        id: 's21-5',
        title: 'Chromatyczny bas',
        kind: 'exercise',
        intro:
          'W drugiej frazie (w nutach piano) bas schodzi chromatycznie oktawami: C–H–B–A–As–G. Prawa ręka gra nad nim akordy z ósemką z kropką na trzecią miarę.',
        tips: ['Takty 9–12 powtarzają tę frazę jeszcze ciszej, pianissimo.', 'Każdą oktawę basu połącz z akordem prawej ręki — uderzają razem.'],
        song: excerpt('ex-s21-5', 'Preludium c-moll — takty 5–8', PREL_C, 5, 8),
        hands: 'both',
        mode: 'tempo',
        tempo: 0.75,
        view: 'staff',
        labels: false,
      },
      {
        id: 's21-final',
        plan: 'takty 1–4 razem → 5–8 → całość w 75% tempa → tempo 100%.',
        title: 'Preludium c-moll',
        kind: 'piece',
        intro:
          'Utwór końcowy toru: całe Preludium c-moll op. 28 nr 20 — 13 taktów od fortissimo do pianissimo, zakończonych długim akordem c-moll.',
        tips: ['Trzecia fraza powtarza drugą — zagraj ją ciszej, choć dynamika nie jest oceniana.', 'Ostatni akord trzymaj przez cały takt.'],
        song: 'preludium-c-moll',
        hands: 'both',
        view: 'staff',
        labels: false,
      },
    ],
  },
];
