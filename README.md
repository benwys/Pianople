# Pianople

Asystent nauki gry na pianinie. Telefon stoi poziomo na pulpicie pianina, słucha przez mikrofon,
pokazuje w czasie rzeczywistym wciskane klawisze i prowadzi przez ćwiczenia — od środkowego C do „Dla Elizy”.
Działa też na laptopie (wersja pokazowa: klawiatura komputera, mysz, pianino USB-MIDI albo tryb „Pokaz”).
Prowadzi Pino — pikselowy ananas (Pianople to prawie *pineapple*).

## Uruchomienie

```bash
npm install
```

```bash
npm run dev
```

Na telefonie mikrofon wymaga HTTPS — serwer z certyfikatem self-signed w sieci lokalnej:

```bash
npm run dev:phone
```

Otwórz na telefonie adres `https://<IP-komputera>:5173` i zaakceptuj ostrzeżenie o certyfikacie.

Wersja produkcyjna (statyczne pliki w `dist/`, działa offline jako PWA):

```bash
npm run build
```

Testy (zapis nut wszystkich utworów i lekcji, silnik ćwiczeń i analiza wyników, detektor na syntetycznym pianinie,
gry, import MIDI i nagrań, układ pięciolinii, statystyki):

```bash
npm test
```

## Wygląd: „papier i tusz”

Interfejs wygląda jak analogowe urządzenie narysowane pikselem: kremowy papier z fakturą, brązowy tusz, twarde
cienie i wciskane przyciski, przerywane ramki z etykietami, wyświetlacze z kropek, pokrętła i przełączniki
segmentowe; ananasowy żółty to kolor głównej akcji. Każdy ekran mieści się w oknie **bez przewijania**
(listy są stronicowane — przeciąganie palcem, strzałki, kółko myszy), a ekrany przechodzą płynnie (View Transitions).
Układ jest dopasowany do iPhone'a 14 w poziomie (844 × 390 z wcięciami) i laptopa (~1745 × 950); rozmiar bazowy
skaluje się płynnie od 14 do 19 px.

Ikona aplikacji i logo w szynie to pikselowe urządzenie z ekranem i klawiszami; Start wygląda jak jego przedni
panel (Pino w wyświetlaczu LCD, wskaźnik wychyłowy dziennego celu, liczniki mechaniczne). Ikony generuje
`npm run icons` (`scripts/make-icons.mjs`, wymaga `rsvg-convert`).

Zasady, paleta, kroje i komponenty: [docs/design-system.md](docs/design-system.md). Komponenty są w `src/ui/kit/`,
kolory canvasów w `src/ui/theme.ts`, galeria komponentów w trybie deweloperskim pod `#/dev/kit`.
Kroje: Tiny5 (etykiety), Sometype Mono (tekst), Doto (wyświetlacze) — wszystkie na licencji SIL OFL, dołączone
przez `@fontsource`. Ikony: [pixelarticons](https://github.com/halfmage/pixelarticons) (MIT) plus kilka własnych;
po zmianach w `scripts/build-icons.mjs`:

```bash
node scripts/build-icons.mjs
```

## Jak to działa

| Warstwa | Plik | Rola |
| --- | --- | --- |
| Wejście audio | `src/audio/mic-processor.js` | AudioWorklet zbiera próbki z mikrofonu (bez AGC, redukcji szumu i echa) |
| Detektor | `src/audio/PitchDetector.ts` | w Web Workerze: FFT 4096/8192, piki widma, sumowanie harmonicznych z modelem nieharmoniczności strun, iteracyjny wybór dźwięków (polifonia), śledzenie uderzeń |
| Wejścia | `src/input/InputHub.ts` | mikrofon, Web MIDI, klawiatura komputera, klawiatura ekranowa |
| Silnik ćwiczeń | `src/engine/ExerciseEngine.ts` | tryb „czekaj na mnie” i „w tempie”, ocena czasu (±80/160/300 ms), gwiazdki |
| Nuty | `src/music/notation.ts` | zwięzły zapis: `E4q E4q F4q G4q \| [C3 E3 G3]h.@5,3,1` (walidacja długości taktów) |
| Analiza | `src/engine/analysis.ts` | skuteczność w taktach, tendencja rytmu, najtrudniejsze dźwięki, wskazówki |
| Widok | `src/ui/render/*.ts` | canvas: spadające nuty jak wycinanki z papieru, pikselowe efekty trafień i pozycja dłoni, pięciolinia z belkami, pauzami, łukami i dwoma głosami |
| Gry | `src/games/*.ts` | czytanie nut i trening słuchu (czysta logika, testowana w Node) |
| Import | `src/music/midifile.ts`, `midiToSong.ts` | parser plików MIDI, kwantyzacja i zamiana na zapis nut |
| Nagrania | `src/audio/transcribe/*.ts` | MP3/WAV/OGG/M4A/FLAC → sieć Basic Pitch (TensorFlow.js, ładowana tylko przy imporcie) → nuty z klasyfikatorem alikwotów → uderzenia metrum, tempo, metrum, tonacja, podział na ręce |

Detekcja jest „score-informed”: silnik podaje detektorowi dźwięki oczekiwane w danej chwili, dla nich progi są niższe
i działa dla nich dodatkowy, odporny na szum detektor uderzeń (pasma 1/3 oktawy), a alikwoty i oktawy innych brzmiących
dźwięków nie są brane za nowe uderzenia. Silnik ćwiczeń nie liczy jako błąd zdarzeń, które tłumaczą same nuty (drugie
wykrycie brzmiącej nuty, alikwot trafionego basu). Kreator kalibracji (Ustawienia →
Mikrofon) mierzy szum tła, strój pianina, rozpoznawanie akordu i opóźnienie (granie razem z kliknięciami metronomu)
i proponuje czułość, A4 i kompensację opóźnienia.

## Ćwiczenie i motywacja

- **Fragmenty i pętla** — w każdym ćwiczeniu można wybrać takty, powtarzać je w pętli i stopniowo przyspieszać
  (+5 punktów procentowych tempa po przejściu z wynikiem ≥ 90%). Fragmenty nie dają gwiazdek, ale liczą się do czasu ćwiczeń.
- **Analiza wykonania** — po ćwiczeniu pasek skuteczności taktów, „Szczegóły” z tendencją rytmu (za wcześnie / za późno),
  najtrudniejszymi dźwiękami, wskazówkami i przyciskiem „Ćwicz takty X–Y”.
- **Trening** — gra „Czytanie nut” (klucz wiolinowy i basowy, 5 poziomów, nauka adaptacyjna, odpowiedź graniem albo nazwą)
  i „Trening słuchu” (powtórz dźwięk, interwały, echo melodii, dur czy moll), a do tego ćwiczenia generowane
  (`src/music/gen/`, deterministycznie z identyfikatora, więc wyniki zapisują się jak przy utworach):
  - **Technika** — pozycje pięciopalcowe, gamy na jedną i dwie oktawy, ruch przeciwny, trójdźwięki z przewrotami,
    pasaże, kadencja I–IV–I–V7–I i Hanon nr 1, ze standardowym palcowaniem — łącznie 14 tonacji (8 durowych,
    6 molowych; ruch przeciwny w 8, pasaże w 6, Hanon w C-dur);
  - **A vista** — za każdym razem nowa melodia do przeczytania z nut (5 poziomów powiązanych z etapami ścieżki)
    i ćwiczenia rytmiczne (4 poziomy, od ćwierćnut do 6/8);
  - **Słowniczek** — 48 pojęć (zapis nut, rytm i metrum, gamy i akordy, gra) z etapem, w którym pojawiają się na ścieżce.
- **Statystyki** — czas ćwiczeń z 14 dni, dokładność z ostatnich sesji, najlepsze wyniki, 20 odznak,
  kopia zapasowa postępów (eksport/import JSON).
- **Moje utwory** — import plików MIDI (wybór ścieżek i rąk, kwantyzacja, łuki przez kreski taktowe, do dwóch głosów na rękę)
  i nagrań fortepianu (zob. niżej).

## Import nagrań (MP3)

W Bibliotece „Importuj MIDI / MP3” przyjmuje też nagranie pianina — MP3, WAV, OGG, M4A albo FLAC do 15 minut, np.
aranżację, którą masz na dysku. Nagranie nie opuszcza urządzenia: dekoduje je przeglądarka, a nuty rozpoznaje sieć
neuronowa Basic Pitch (Spotify, Apache 2.0) uruchamiana lokalnie przez TensorFlow.js (WebGL, zapasowo CPU). Potem
fortepianowy klasyfikator odrzuca alikwoty, a z nut powstaje zapis: tempo z uderzeń metrum (rubato nie psuje taktów),
metrum 3/4 albo 4/4, tonacja, podział na ręce w zasięgu dłoni. W oknie importu można wybrać fragment nagrania,
zmienić metrum i siatkę kwantyzacji.

Na prawdziwym fortepianie (MAESTRO, fragmenty, których model nie widział) początki nut rozpoznaje z F1 85%
(precyzja 88%, czułość 82%); na nagraniach cyfrowego fortepianu, jak w aranżacjach z sieci, 87–88%, także
w gęstych utworach w tempie 160–200 BPM w stylu Rush E (85%). Pomiary i sposób ich powtórzenia:
[docs/ewaluacja.md](docs/ewaluacja.md) (`npm run eval`). Aplikacja nie pobiera nagrań z serwisów takich jak YouTube —
importujesz plik, do którego masz prawo.

## Ścieżka nauki — 3 tory, 21 etapów, każdy kończy się utworem

Tory odblokowują się niezależnie: lekcje idą po kolei w obrębie toru, a pierwsza lekcja każdego toru jest otwarta,
więc grający już uczeń może zacząć od toru II. „Kontynuuj” prowadzi do toru, w którym ostatnio grano
(`src/data/curriculum.ts`, `src/data/curriculumTracks.ts`, `src/store/progress.ts`).

### Tor I — Podstawy (etapy 1–12)

| Etap | Temat | Utwór końcowy |
| --- | --- | --- |
| 1 | Pierwsze kroki: środkowe C, palce 1–5, pozycja C, rytm | Oda do radości (Beethoven) |
| 2 | Lewa ręka, ręce na zmianę | Wlazł kotek na płotek |
| 3 | Czytanie nut: klucz wiolinowy i basowy, interwały | W świetle księżyca (Au clair de la lune) |
| 4 | Obie ręce razem: bas, oktawy, ruch przeciwny | Mrugaj, gwiazdko |
| 5 | Pozycja G, ósemki | Dzwonki sań (Jingle Bells, refren) |
| 6 | Krzyżyki, bemole, przejście kciukiem, zmiany pozycji | Cicha noc (Gruber) |
| 7 | Akordy C, F, G7, akordy łamane | Sto lat |
| 8 | Gama G-dur, pierwsza klasyka | Menuet G-dur (Petzold, BWV Anh. 114) |
| 9 | Tonacje molowe: gama a-moll, Gis, trójdźwięki, przedtakt | Greensleeves |
| 10 | Harmonia: progresja I–V–vi–iii–IV–I–IV–V, przewroty, bas ostinato | Kanon (Pachelbel) |
| 11 | Akordy łamane, szesnastki, dwa głosy w lewej ręce | Preludium C-dur (Bach, BWV 846) |
| 12 | Metrum 3/8, chromatyka E–Dis, przekazywanie melodii między rękami | Dla Elizy (Beethoven) |

### Tor II — Średniozaawansowany (etapy 13–18) i tor III — Chopin (etapy 19–21)

Każdy etap zaczyna się rozgrzewką z generatora techniki w tonacji utworu, potem są fragmenty utworu wycięte z zapisu
z biblioteki (`excerpt` w `src/data/lessonKit.ts`: ręce osobno, razem, najtrudniejsze miejsce), a na końcu cały utwór.
Lekcje grane są z pięciolinii, bez podpisów nut.

| Etap | Temat | Rozgrzewka | Utwór końcowy |
| --- | --- | --- | --- |
| 13 | Klasyczna fraza, F-dur, triola | gama F-dur | Menuet F-dur KV 2 (Mozart) |
| 14 | Dwa głosy, g-moll i B-dur | gama g-moll | Menuet g-moll BWV Anh. 115 (Petzold) |
| 15 | Chorał: dwa głosy w każdej ręce, dźwięk pedałowy | kadencja G-dur | Poranna modlitwa op. 39 nr 1 (Czajkowski) |
| 16 | Równe ósemki, melodia w lewej ręce | Hanon nr 1 | Szczerość op. 100 nr 1 (Burgmüller) |
| 17 | Forma sonatowa, biegniki, łamane oktawy | gama C-dur na 2 oktawy | Sonatina op. 36 nr 1, cz. I (Clementi) |
| 18 | Szesnastki w obu rękach, lekkie akordy | gama a-moll na 2 oktawy | Arabeska op. 100 nr 2 (Burgmüller) |
| 19 | Rytm mazurka, akordy z melodią w górnym głosie | kadencja A-dur | Preludium A-dur op. 28 nr 7 (Chopin) |
| 20 | Melodia nad ósemkowymi akordami | przewroty e-moll | Preludium e-moll op. 28 nr 4 (Chopin) |
| 21 | Akordy czterodźwiękowe, oktawy w basie | kadencja c-moll | Preludium c-moll op. 28 nr 20 (Chopin) |

## Biblioteka — 47 utworów, 5 poziomów

Poziomy: 1 Pierwsze kroki · 2 Początkujący · 3 Łatwy · 4 Średni · 5 Zaawansowany. W obrębie poziomu utwory są
uszeregowane wg trudności 1–100 wyliczanej z nut (gęstość, akordy w jednej ręce, zmiany pozycji, znaki chromatyczne,
zakres, najkrótsze wartości). Wszystkie kompozycje należą do domeny publicznej, a każdy utwór ma opisane źródło,
licencję zapisu i wprowadzone zmiany (pole `source`, widoczne na ekranie utworu):

- klasyka (`src/data/songs.ts`, `src/data/library/classical.ts`) — m.in. Menuety BWV Anh. 114, 115 i 116, Musette D-dur,
  Menuet KV 2 Mozarta, Poranna modlitwa Czajkowskiego, Sonatina op. 36 nr 1 Clementiego, „Szczerość” i „Arabeska”
  Burgmüllera (op. 100), Preludium C-dur Bacha, Preludia Chopina (e-moll, A-dur, c-moll), Dla Elizy — zapisane wg źródeł
  LilyPond z Mutopia Project (repetycje rozpisane);
- piosenki ludowe, dziecięce i kolędy (`src/data/library/folk.ts`) — m.in. Bóg się rodzi, Wśród nocnej ciszy, Gdy się
  Chrystus rodzi, Dzisiaj w Betlejem, Jezus malusieńki i mazurek „Uciekła mi przepióreczka”, przepisane z zapisów
  w polskiej Wikipedii (CC BY-SA 4.0) z własnym basem.

Pełna lista źródeł i licencji: [docs/tresci.md](docs/tresci.md).

Nowe utwory z LilyPond można przygotować konwerterem (podzbiór składni, bez zależności):

```bash
node scripts/ly2pianople.mjs utwor.ly --var upper
```

## Ograniczenia MVP

- Detektor jest mierzony na nagraniach prawdziwego fortepianu z zapisem MIDI (MAESTRO) z symulacją telefonu, pogłosu,
  szumu i rozstrojenia ([docs/ewaluacja.md](docs/ewaluacja.md)); na prawdziwych telefonach i pianinach trzeba go jeszcze
  sprawdzić — zwłaszcza mikrofony z agresywnym przetwarzaniem dźwięku.
- Bez nut oczekiwanych (wolna gra) bardzo niskie dźwięki (poniżej A2) mogą być rozpoznawane o oktawę za wysoko,
  bo mikrofony telefonów tłumią ton podstawowy; w ćwiczeniach ten problem kompensuje podpowiedź z nut.
- Postępy, ustawienia i zaimportowane utwory są zapisywane lokalnie w przeglądarce (localStorage); przeniesienie
  na inne urządzenie — przez eksport/import postępów na ekranie Statystyki.
- Kalibracja opóźnienia mierzy granie razem z kliknięciami metronomu z głośnika telefonu; na części telefonów kliknięcia
  mogą być słyszane przez mikrofon — wtedy lepiej grać na słuchawkach albo zostawić wartość domyślną.
