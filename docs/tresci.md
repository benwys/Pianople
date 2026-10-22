# Treści: źródła i licencje

Przegląd materiału muzycznego i tekstów w Pianople — skąd pochodzą, na jakiej licencji i co zostało zmienione.
Dane w tabelach odpowiadają polu `source` utworów (`src/data/songs.ts`, `src/data/library/*.ts`); po dodaniu utworu
trzeba dopisać go także tutaj. Test `tests/songs.test.ts` pilnuje, żeby każdy utwór miał wypełnione źródło.

## Zasady

- **Tylko domena publiczna lub wolne licencje.** Kompozycje i melodie muszą być w domenie publicznej. Zapis nutowy
  przepisujemy z wydań, które same są w domenie publicznej (XIX i początek XX w.), z plików Mutopia Project oznaczonych jako
  Public Domain lub CC BY-SA 2.5/3.0, albo z zapisów w Wikipedii (CC BY-SA 4.0, z podaniem źródła).
- **Opracowanie własne** oznacza, że melodia tradycyjna (albo temat z domeny publicznej) została zapisana od nowa,
  a bas, akordy i palcowanie są nasze. Nie przepisujemy współczesnych opracowań ani podręczników.
- **Każda zmiana jest opisana** w polu `changes`: transpozycje, pominięte ozdobniki i przednutki, rozpisane powtórzenia,
  dopisany bas.
- **Źródła wykluczone:** Essen / KernScores (CCARH) — licencja tylko do badań, zakazuje osadzania w materiałach
  dydaktycznych; PDMX (MuseScore) — część plików ma sprzeczne licencje; Open Music Theory (CC BY-SA 4.0) — tylko
  inspiracja układem tematów, bez kopiowania tekstu.

## Utwory w bibliotece i na ścieżce nauki (62)

| Licencja | Utworów |
| --- | --- |
| Domena publiczna (wydania z XIX i początku XX w.) | 19 |
| CC BY-SA 4.0 (zapisy z Wikipedii) | 12 |
| CC BY-SA 2.5/3.0 (Mutopia Project) | 10 |
| Opracowanie własne | 21 |

Zapisy z Wikipedii zostały przepisane z kodu LilyPond w artykułach (`<score>`), sprawdzone z opisem źródła w artykule
(przeważnie „Najstarsze polskie kolędy z nutami”, 1940, i śpiewniki z XIX w.) i uzupełnione o własny bas.
Pole `source` takiego utworu zawiera źródło, link do artykułu i licencję; źródło, zmiany i licencja są pokazane
we wprowadzeniu na ekranie utworu.

### Domena publiczna — wg wydań z XIX i początku XX w. (Mutopia Project, Bach-Gesellschaft, Breitkopf & Härtel, Schirmer) (19)

| Utwór | Poz. | Źródło | Zmiany |
| --- | --- | --- | --- |
| Menuet F-dur (KV 2) — Wolfgang Amadeus Mozart | 3 | [Mutopia Project: menuet_k2.ly (wg Breitkopf & Härtel, 1877–1910)](https://www.mutopiaproject.org/ftp/MozartWA/KV2/menuet_k2/menuet_k2.ly) | ozdobniki pominięte |
| Musette D-dur (BWV Anh. 126, z Notatnika Anny Magdaleny Bach) — Autor nieznany (przypisywany J.S. Bachowi) | 3 | [Mutopia Project: anna-magdalena-22.ly (wg Bach-Gesellschaft)](https://www.mutopiaproject.org/ftp/BachJS/BWVAnh126/anna-magdalena-22/anna-magdalena-22.ly) | powtórzenia rozpisane |
| Pastorałka (La pastorale, op. 100 nr 3) — Friedrich Burgmüller | 3 | [Mutopia Project: 25EF-03.ly (wg Collection Litolff, XIX w.)](https://www.mutopiaproject.org/ftp/BurgmullerJFF/O100/25EF-03/25EF-03.ly) | powtórzenia rozpisane (także w lewej ręce, która w źródle nie ma własnych znaków powtórzenia), przednutki pominięte |
| Niewinność (L’innocence, op. 100 nr 5) — Friedrich Burgmüller | 3 | [Mutopia Project: 25EF-05.ly (wg Collection Litolff, XIX w.)](https://www.mutopiaproject.org/ftp/BurgmullerJFF/O100/25EF-05/25EF-05.ly) | powtórzenia i obie wersje zakończenia rozpisane (także w lewej ręce, która w źródle nie ma własnych znaków powtórzenia) |
| Ćwiczenie nr 1 (op. 821 nr 1, z 160 ośmiotaktowych ćwiczeń) — Carl Czerny | 3 | [Mutopia Project: Czerny_Op_821_No_001.ly (wg Edition Peters, 1888)](https://www.mutopiaproject.org/ftp/CzernyC/Op_821/Czerny_Op_821_No_001/Czerny_Op_821_No_001.ly) | palcowanie i dynamika pominięte, oktawa z t. 6 zapisana dźwiękami |
| Menuet G-dur (BWV Anh. 116, z Notatnika Anny Magdaleny Bach) — Autor nieznany (przypisywany J.S. Bachowi) | 4 | [Mutopia Project: anna-magdalena-07.ly (wg Bach-Gesellschaft)](https://www.mutopiaproject.org/ftp/BachJS/BWVAnh116/anna-magdalena-07/anna-magdalena-07.ly) | powtórzenia rozpisane |
| Menuet g-moll (BWV Anh. 115, z Notatnika Anny Magdaleny Bach) — Christian Petzold (przypisywany J.S. Bachowi) | 4 | [Mutopia Project: anna-magdalena-05.ly (wg Bach-Gesellschaft)](https://www.mutopiaproject.org/ftp/BachJS/BWVAnh115/anna-magdalena-05/anna-magdalena-05.ly) | powtórzenia rozpisane, głos akordowy wydzielony |
| Poranna modlitwa (op. 39 nr 1, z Albumu dla młodzieży) — Piotr Czajkowski | 4 | [Mutopia Project: 01MorningPrayer.ly (wg Schirmer, 1904)](https://www.mutopiaproject.org/ftp/TchaikovskyPI/O39/01MorningPrayer/01MorningPrayer.ly) | — |
| Preludium A-dur (op. 28 nr 7) — Fryderyk Chopin | 4 | [Mutopia Project: Chop-28-7 (wg Edition Peters)](https://www.mutopiaproject.org/ftp/ChopinFF/O28/Chop-28-7/Chop-28-7-lys.zip) | przednutka pominięta, pedał nie jest oceniany |
| Szczerość (La candeur, op. 100 nr 1) — Friedrich Burgmüller | 4 | [Mutopia Project: 25EF-01.ly (wg Collection Litolff, XIX w.)](https://www.mutopiaproject.org/ftp/BurgmullerJFF/O100/25EF-01/25EF-01.ly) | powtórzenia rozpisane |
| Preludium h-moll (op. 28 nr 6) — Fryderyk Chopin | 4 | [Mutopia Project: Chop-28-6 (wg Edition Peters)](https://www.mutopiaproject.org/ftp/ChopinFF/O28/Chop-28-6/Chop-28-6-lys.zip) | melodia w lewej ręce, górny głos repetycyjny prawej pominięty, przednutki pominięte, pedał nie jest oceniany |
| Pocieszenie (Consolation, op. 100 nr 13) — Friedrich Burgmüller | 4 | [Mutopia Project: 25EF-13.ly (wg Collection Litolff, XIX w.)](https://www.mutopiaproject.org/ftp/BurgmullerJFF/O100/25EF-13/25EF-13.ly) | powtórzenia i obie wersje zakończenia rozpisane (także w głosach bez własnych znaków powtórzenia), unisona połączone |
| Arabeska (L’arabesque, op. 100 nr 2) — Friedrich Burgmüller | 5 | [Mutopia Project: 25EF-02.ly (wg Collection Litolff, XIX w.)](https://www.mutopiaproject.org/ftp/BurgmullerJFF/O100/25EF-02/25EF-02.ly) | powtórzenia rozpisane |
| Dla Elizy (Für Elise, WoO 59, części A i B) — Ludwig van Beethoven | 5 | L. van Beethoven, Für Elise WoO 59 — wydanie Breitkopf & Härtel (1888) | części A i B, powtórzenia rozpisane |
| Menuet G-dur (BWV Anh. 114, z Notatnika Anny Magdaleny Bach) — Christian Petzold (przypisywany J.S. Bachowi) | 5 | Notatnik Anny Magdaleny Bach (1725), BWV Anh. 114 — wydanie Bach-Gesellschaft | bez powtórzeń |
| Preludium C-dur (Das Wohltemperierte Klavier I, BWV 846) — Johann Sebastian Bach | 5 | J.S. Bach, Das Wohltemperierte Klavier I (1722), BWV 846 — wydanie Bach-Gesellschaft | — |
| Preludium c-moll (op. 28 nr 20) — Fryderyk Chopin | 5 | [Mutopia Project: Chop-28-20.ly (wg Edition Peters)](https://www.mutopiaproject.org/ftp/ChopinFF/O28/Chop-28-20/Chop-28-20.ly) | — |
| Preludium e-moll (op. 28 nr 4) — Fryderyk Chopin | 5 | [Mutopia Project: Chop-28-4.ly (wg Peters, 1879)](https://www.mutopiaproject.org/ftp/ChopinFF/O28/Chop-28-4/Chop-28-4.ly) | przednutki pominięte |
| Sonatina C-dur — cz. I (op. 36 nr 1, cz. I) — Muzio Clementi | 5 | [Mutopia Project: sonatina-1.ly (wg Sonatina Album, Schirmer, 1893)](https://www.mutopiaproject.org/ftp/ClementiM/O36/sonatina-1/sonatina-1.ly) | powtórzenia rozpisane |

### CC BY-SA 4.0 — melodie wg zapisów nutowych w polskiej Wikipedii (12)

| Utwór | Poz. | Źródło | Zmiany |
| --- | --- | --- | --- |
| Wlazł kotek na płotek — Melodia ludowa | 1 | [Melodia ludowa wg zapisu w Wikipedii (pl)](https://pl.wikipedia.org/wiki/Wlaz%C5%82_kotek_na_p%C5%82otek) | bas własny |
| Anioł pasterzom mówił — Kolęda polska | 2 | [Najstarsze polskie kolędy z nutami (1940), s. 7 — wg zapisu w Wikipedii (pl)](https://pl.wikipedia.org/wiki/Anio%C5%82_pasterzom_m%C3%B3wi%C5%82) | transpozycja z F-dur do C-dur, druga część bez powtórzenia, bas własny |
| Gdy się Chrystus rodzi — Kolęda polska | 2 | [Najstarsze polskie kolędy z nutami (1940), s. 14 — wg zapisu w Wikipedii (pl)](https://pl.wikipedia.org/wiki/Gdy_si%C4%99_Chrystus_rodzi) | transpozycja z D-dur do C-dur, bas własny |
| Bóg się rodzi (Pieśń o Narodzeniu Pańskim) — Kolęda polska | 3 | [Najstarsze polskie kolędy z nutami (1940), s. 8 — wg zapisu w Wikipedii (pl)](https://pl.wikipedia.org/wiki/Pie%C5%9B%C5%84_o_Narodzeniu_Pa%C5%84skim) | transpozycja z Es-dur do F-dur, bas własny |
| Dzisiaj w Betlejem — Kolęda polska | 3 | [Najstarsze polskie kolędy z nutami (1940), s. 20 (tekst w śpiewniku ks. J. Siedleckiego, 1878) — wg zapisu w Wikipedii (pl)](https://pl.wikipedia.org/wiki/Dzisiaj_w_Betlejem) | refren bez powtórzenia, bas własny |
| Gdy śliczna Panna — Kolęda polska | 3 | [Najstarsze polskie kolędy z nutami (1940), s. 16 — wg zapisu w Wikipedii (pl)](https://pl.wikipedia.org/wiki/Gdy_%C5%9Bliczna_Panna) | bas własny |
| Jezus malusieńki — Kolęda polska | 3 | [Pastorałka z XVIII-wiecznych rękopisów — wg zapisu w Wikipedii (pl)](https://pl.wikipedia.org/wiki/Jezus_malusie%C5%84ki) | transpozycja z c-moll do a-moll, bas własny |
| Lulajże, Jezuniu — Kolęda polska | 3 | [Najstarsze polskie kolędy z nutami (1940), s. 12 — wg zapisu w Wikipedii (pl)](https://pl.wikipedia.org/wiki/Lulaj%C5%BCe,_Jezuniu) | refren bez powtórzenia, bas własny |
| Przybieżeli do Betlejem — Kolęda polska | 3 | [Najstarsze polskie kolędy z nutami (1940), s. 10 — wg zapisu w Wikipedii (pl)](https://pl.wikipedia.org/wiki/Przybie%C5%BCeli_do_Betlejem) | transpozycja z Es-dur do C-dur, oktawę wyżej, dwa takty 2/4 w jednym takcie 4/4, bez powtórzeń, bas własny |
| Uciekła mi przepióreczka — Melodia ludowa | 3 | [K.J. Lipiński, Pieśni polskie i ruskie ludu galicyjskiego (Lwów 1833) — wg zapisu w Wikipedii (pl)](https://pl.wikipedia.org/wiki/Uciek%C5%82a_mi_przepi%C3%B3reczka_(piosenka)) | wartości podwojone (3/8 → 3/4), oktawę niżej, bas własny |
| W żłobie leży — Kolęda polska | 3 | [Najstarsze polskie kolędy z nutami (1940), s. 11 — wg zapisu w Wikipedii (pl)](https://pl.wikipedia.org/wiki/W_%C5%BC%C5%82obie_le%C5%BCy) | refren bez powtórzenia, bas własny |
| Wśród nocnej ciszy — Kolęda polska | 3 | [Najstarsze polskie kolędy z nutami (1940), s. 9 (pierwodruk 1853, Śpiewnik kościelny ks. M.M. Mioduszewskiego) — wg zapisu w Wikipedii (pl)](https://pl.wikipedia.org/wiki/W%C5%9Br%C3%B3d_nocnej_ciszy) | transpozycja z B-dur do C-dur, bas własny |

### CC BY-SA 3.0 — opracowania z Mutopia Project (1)

| Utwór | Poz. | Źródło | Zmiany |
| --- | --- | --- | --- |
| 28 melodii ćwiczeniowych (nr 3) — Anton Diabelli | 3 | [Mutopia Project: op149-3.ly (28 melodische Übungsstücke, op. 149 nr 3)](https://www.mutopiaproject.org/ftp/DiabelliA/O149/op149-3/op149-3.ly) | duet w wersji dla jednej osoby: w prawej ręce melodia primo (bez dublowania oktawę wyżej), w lewej górna partia secondo (bez basu); powtórzenia rozpisane, palcowanie pominięte |

Miniatury Schumanna przepisano z plików LilyPond Mutopia Project (wydanie Peters, 1848). Osiem utworów jest
na licencji CC BY-SA 2.5, a „Piosenka do nucenia” — CC BY-SA 3.0.

### CC BY-SA 2.5/3.0 — miniatury z „Albumu dla młodzieży” op. 68 (Mutopia Project) (9)

| Utwór | Poz. | Źródło | Zmiany |
| --- | --- | --- | --- |
| Melodia (op. 68 nr 1, z Albumu dla młodzieży) — Robert Schumann | 3 | [Mutopia Project: schumann-op68-01-melodie.ly (wg Peters, 1848)](https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-01-melodie/schumann-op68-01-melodie.ly) | powtórzenia rozpisane, głos wewnętrzny wydzielony, unisona połączone |
| Marsz żołnierski (op. 68 nr 2, z Albumu dla młodzieży) — Robert Schumann | 3 | [Mutopia Project: schumann-op68-02-marche-militaire.ly (wg Peters, 1848)](https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-02-marche-militaire/schumann-op68-02-marche-militaire.ly) | powtórzenia rozpisane |
| Piosenka do nucenia (op. 68 nr 3, z Albumu dla młodzieży) — Robert Schumann | 3 | [Mutopia Project: schumann-op68-03-chanson-fredonnee.ly (wg Peters, 1848)](https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-03-chanson-fredonnee/schumann-op68-03-chanson-fredonnee.ly) | głos środkowy wydzielony, unisona połączone |
| Kawałek (op. 68 nr 5, z Albumu dla młodzieży) — Robert Schumann | 4 | [Mutopia Project: schumann-op68-05-petite-piece.ly (wg Peters, 1848)](https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-05-petite-piece/schumann-op68-05-petite-piece.ly) | głos basowy wydzielony |
| Biedna sierotka (op. 68 nr 6, z Albumu dla młodzieży) — Robert Schumann | 4 | [Mutopia Project: schumann-op68-06-pauvre-orpheline.ly (wg Peters, 1848)](https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-06-pauvre-orpheline/schumann-op68-06-pauvre-orpheline.ly) | powtórzenia rozpisane, dwugłos wydzielony, dwie 32-ki zapisane jako szesnastki, unisona połączone |
| Piosenka ludowa (op. 68 nr 9, z Albumu dla młodzieży) — Robert Schumann | 4 | [Mutopia Project: schumann-op68-09-chanson-populaire.ly (wg Peters, 1848)](https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-09-chanson-populaire/schumann-op68-09-chanson-populaire.ly) | ozdobniki pominięte, 32-ki zapisane jako szesnastki, unisona połączone |
| Wesoły rolnik (op. 68 nr 10, z Albumu dla młodzieży) — Robert Schumann | 4 | [Mutopia Project: schumann-op68-10-gai-laboureur.ly (wg Peters, 1848)](https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-10-gai-laboureur/schumann-op68-10-gai-laboureur.ly) | dwugłos wydzielony, unisona połączone; pierwszy dźwięk basu w przedtaktu jako ósemka |
| Mała etiuda (op. 68 nr 14, z Albumu dla młodzieży) — Robert Schumann | 5 | [Mutopia Project: schumann-op68-14-petite-etude.ly (wg Peters, 1848)](https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-14-petite-etude/schumann-op68-14-petite-etude.ly) | powtórzenia rozpisane, ręce rozdzielone według pięciolinii, głosy na pięciolinii połączone w akordy |
| Pierwsza strata (op. 68 nr 16, z Albumu dla młodzieży) — Robert Schumann | 4 | [Mutopia Project: schumann-op68-16-premier-chagrin.ly (wg Peters, 1848)](https://www.mutopiaproject.org/ftp/SchumannR/O68/schumann-op68-16-premier-chagrin/schumann-op68-16-premier-chagrin.ly) | powtórzenia rozpisane, dwugłos wydzielony, unisona połączone |

### Opracowanie własne — melodie tradycyjne i powszechnie znane, zapisane od nowa (21)

| Utwór | Poz. | Źródło | Zmiany |
| --- | --- | --- | --- |
| Gorące bułeczki (Hot Cross Buns) — Melodia tradycyjna (Anglia) | 1 | Melodia tradycyjna (Anglia) | — |
| Mary miała baranka (Mary Had a Little Lamb) — Melodia tradycyjna (USA) | 1 | Melodia tradycyjna (USA, XIX w.) | — |
| Pije Kuba do Jakuba — Melodia ludowa | 1 | Melodia biesiadna (nagrania od 1915 r.) | tylko pierwsza część, bez refrenu |
| Stary niedźwiedź mocno śpi (pierwsza fraza) — Melodia ludowa | 1 | Melodia ludowa (zabawa dziecięca) | tylko pierwsza fraza |
| Mam chusteczkę haftowaną (A-Tisket, A-Tasket) — Melodia tradycyjna (USA) | 2 | Melodia tradycyjna (USA, XIX w.), polska zabawa w kole | — |
| Most londyński (London Bridge Is Falling Down) — Melodia tradycyjna (Anglia) | 2 | Melodia tradycyjna (Anglia) | — |
| Mrugaj, gwiazdko (Twinkle, Twinkle, Little Star) — Melodia francuska (XVIII w.) | 2 | Melodia francuska „Ah! vous dirai-je, maman” (XVIII w.) | — |
| Oda do radości (IX Symfonia, finał) — Ludwig van Beethoven | 2 | L. van Beethoven, IX Symfonia op. 125 (1824), temat finału | melodia w pozycji C, prosty bas |
| Panie Janie (Frère Jacques) — Melodia tradycyjna (Francja) | 2 | Melodia tradycyjna (Francja, XVIII w.) | — |
| Płyń, łódko (Row, Row, Row Your Boat) — Melodia tradycyjna | 2 | Melodia tradycyjna (E.O. Lyte, 1881) | — |
| W świetle księżyca (Au clair de la lune) — Melodia tradycyjna (Francja) | 2 | Melodia tradycyjna (Francja, XVIII w.) | środkowa fraza w lewej ręce |
| Dzwonki sań (refren) (Jingle Bells) — James Lord Pierpont (1857) | 3 | J.L. Pierpont, „Jingle Bells” (1857), refren | transpozycja do G-dur, bas G–D |
| Happy Birthday (Good Morning to All) — Mildred J. Hill, Patty Hill | 3 | M.J. Hill, P. Hill, „Good Morning to All” (1893) | — |
| Oda do radości — z akordami (IX Symfonia, finał) — Ludwig van Beethoven | 3 | L. van Beethoven, IX Symfonia op. 125 (1824), temat finału | akordy C i G7 w lewej ręce |
| Pójdźmy wszyscy do stajenki — Kolęda polska | 3 | Kolęda polska (XIX w.) | — |
| Sto lat — Melodia ludowa | 3 | Melodia ludowa | akordy C, F, G7 w lewej ręce |
| Wesołych Świąt (We Wish You a Merry Christmas) — Melodia tradycyjna (Anglia) | 3 | Melodia tradycyjna (Anglia) | — |
| Cicha noc (Stille Nacht) — Franz Xaver Gruber (1818) | 4 | F.X. Gruber, „Stille Nacht” (1818) | transpozycja do C-dur, bas własny |
| Greensleeves — Melodia tradycyjna (Anglia, XVI w.) | 4 | Melodia tradycyjna (Anglia, XVI w.) | bas w całych taktach |
| Kanon (wersja uproszczona) (Kanon D-dur, przeniesiony do C-dur) — Johann Pachelbel | 4 | J. Pachelbel, Kanon D-dur (ok. 1700) | transpozycja do C-dur, temat i jedna wariacja |
| Panie Janie — kanon (Frère Jacques (kanon)) — Melodia tradycyjna (Francja) | 4 | Melodia tradycyjna (Francja, XVIII w.) | kanon na dwie ręce |

## Ćwiczenia generowane (Trening)

Ćwiczenia z sekcji Trening nie są przepisane z żadnego źródła — generują je algorytmy w `src/music/gen/`,
deterministycznie z identyfikatora ćwiczenia (np. `t-gama-g-dur-obie`, `v-2-17`, `r-3-5`).

| Ćwiczenie | Plik | Zakres | Uwagi |
| --- | --- | --- | --- |
| Technika | `technique.ts`, `keys.ts` | 11 rodzajów (pozycje pięciopalcowe, gamy na 1 i 2 oktawy, ruch przeciwny, trójdźwięki z przewrotami, pasaże, kadencja I–IV–I–V7–I, Hanon nr 1) — łącznie 14 tonacji: ruch przeciwny w 8, pasaże w 6, Hanon w C-dur | palcowania gam wg standardowych tabel; Hanon nr 1 — „Le pianiste virtuose” (1873), domena publiczna |
| A vista | `sightReading.ts` | 5 poziomów powiązanych z etapami ścieżki | nowa melodia z ziarna: kontur, skoki, kadencja na końcu frazy |
| Rytm | `rhythm.ts` | 4 poziomy (ćwierćnuty → ósemki → kropki i 6/8) | rytm z komórek dobranych do poziomu |

## Teksty

- **Słowniczek** (`src/data/glossary.ts`) — 48 haseł w 4 kategoriach (zapis nut, rytm i metrum, gamy i akordy, gra);
  definicje własne, pisane dla początkujących.
- **Lekcje** (`src/data/curriculum.ts`, `curriculumAdvanced.ts`, `curriculumTracks.ts`) — wprowadzenia i wskazówki własne.
  W torze I ćwiczenia to krótkie motywy napisane na potrzeby ścieżki; w torach II i III to rozgrzewki z generatora techniki
  i fragmenty utworów z biblioteki (te same źródła i licencje co utwory, tabela wyżej).

## Model i dane do pomiarów

- **Basic Pitch** (`public/models/basic-pitch/`, kod w `src/audio/transcribe/basicPitch.ts`) — sieć do transkrypcji
  nagrań, © 2022 Spotify AB, Apache License 2.0 (`public/models/basic-pitch/LICENSE.txt`). Uruchamiana przez
  TensorFlow.js (Apache 2.0).
- **Progi i wagi klasyfikatora** w `src/audio/transcribe/params.ts` dobrano na 24 fragmentach części walidacyjnej
  MAESTRO v3 (Google Magenta, CC BY-NC-SA 4.0). Same nagrania i pliki MIDI nie są częścią aplikacji ani repozytorium —
  służą tylko do pomiarów (`docs/ewaluacja.md`, `scripts/eval/`).
- Do pomiarów w warunkach „jak z sieci” nagrania renderuje się bankami brzmień Salamander Grand Piano (Alexander Holm,
  CC BY 3.0) i Upright Piano KW (CC0) — również tylko lokalnie, poza repozytorium.

## Narzędzia

- `scripts/ly2pianople.mjs` — konwerter podzbioru LilyPond na zapis Pianople (przepisywanie z Mutopii i Wikipedii).
- Kroje i ikony: zob. README (SIL OFL, MIT).
