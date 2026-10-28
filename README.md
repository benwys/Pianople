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

### Hosting na Raspberry Pi (telefon przez Tailscale)

Wersja produkcyjna stoi na Raspberry Pi w tailnecie: Tailscale Serve podaje `~/pianople/current` po HTTPS
z prawdziwym certyfikatem (`https://rp4.tail809a67.ts.net`), więc mikrofon i service worker działają w Safari bez
ostrzeżeń. Wdrożenie (build, wysyłka do `~/pianople/releases/<wersja>`, atomowe przełączenie `current`,
trzy ostatnie wydania zostają):

```bash
npm run deploy
```

Inny host: `PIANOPLE_HOST=user@host npm run deploy`. Jednorazowo na Pi (hasło sudo; przy pierwszym razie Tailscale
poda link do włączenia certyfikatów HTTPS w tailnecie):

```bash
ssh -t bw@rp4 'sudo tailscale serve --bg ~/pianople/current'
```

Utwory spoza repozytorium (prywatne pakiety w `~/pianople/packs`, wysyłane przez `npm run deploy:packs -- <katalog>`)
opisuje [docs/pakiety.md](docs/pakiety.md).

Na iPhonie: aplikacja Tailscale połączona z tym samym tailnetem → adres w Safari → Udostępnij → „Do ekranu
początkowego”. Service worker zapisuje cały build przy pierwszym uruchomieniu, a potem aplikacja startuje od razu
z pamięci, także bez Tailscale. Nową wersję pobiera w tle (stara zostaje, dopóki nowa nie jest kompletna) i podmienia przy
następnym uruchomieniu; otwarta aplikacja poza ćwiczeniem pokazuje „Nowa wersja — dotknij, by odświeżyć”.
Aplikacja z ekranu początkowego ma osobne dane od Safari — dane przenosi pełna kopia zapasowa na ekranie Statystyki.

Nagrania diagnostyczne trafiają na Pi pod `/diag`: każde ćwiczenie z mikrofonem nagrywa się i wysyła samo (przełącznik
„Wysyłaj nagrania ćwiczeń do diagnostyki” w onboardingu i w Ustawieniach → Mikrofon; nieudaną wysyłkę aplikacja ponawia),
a ręcznie — Ustawienia → Mikrofon → Diagnostyka. Serwer odbioru (sprawdza blok „pnpl”, trzyma najwyżej 3 GB) instaluje
i uruchamia z crona `scripts/deploy-diag.sh`, a ścieżkę trzeba raz dodać do Tailscale Serve:

```bash
ssh -t bw@rp4 'sudo tailscale serve --bg --set-path /diag http://127.0.0.1:8787'
```

Nowe nagrania pobiera `scripts/fetch-diag.sh` (do `~/data/pianople-diag`), a odtwarza je offline raport
`PHONE_REC=~/data/pianople-diag npm run eval -- tests/eval/phone` ([docs/ewaluacja.md](docs/ewaluacja.md)).

Pianino Roland FP-10 (MIDI, funkcje, ustawienia pod mikrofon): [docs/roland-fp10.md](docs/roland-fp10.md).

Testy (zapis nut wszystkich utworów i lekcji, silnik ćwiczeń i analiza wyników, detektor na syntetycznym pianinie
i na widmie pianina cyfrowego, nagrania diagnostyczne, gry, import MIDI i nagrań, układ pięciolinii, plan krok po kroku,
plan dnia, kopia zapasowa, statystyki):

```bash
npm test
```

Smoke test interfejsu — wszystkie trasy w oknach 667×375, 844×390 (z wcięciami) i 1745×950: błędy konsoli, wyjątki,
elementy poza oknem i ucięte (celowe ucięcie oznacza `data-fit="clip"`). Wymaga Chrome/Chromium (`CHROME` albo PATH)
i zbudowanej aplikacji:

```bash
npm run build
```

```bash
npm run smoke
```

CI (`.github/workflows/ci.yml`) robi to samo przy każdym pushu: typy, testy, build i smoke.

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
(także słabe piki w oknach pierwszych alikwotów) i działa dla nich dodatkowy, odporny na szum detektor uderzeń (pasma
1/3 oktawy), a alikwoty i oktawy innych brzmiących dźwięków nie są brane za nowe uderzenia — oktawa z nut zalicza się
tylko wtedy, gdy wspólne alikwoty wystają ponad obwiednię niższego dźwięku. W wolnej grze (bez nut) detektor działa
w osobnym trybie: oktawa do brzmiącej nuty jest równie prawdopodobna jak jej alikwot. Silnik ćwiczeń nie liczy jako błąd zdarzeń, które tłumaczą same nuty (drugie
wykrycie brzmiącej nuty, alikwot trafionego basu), a w trybie „czekaj na mnie” dźwięk spokrewniony z oczekiwaną nutą
(oktawa, alikwot) chwilę czeka na potwierdzenie — dzięki temu silne alikwoty basu pianina cyfrowego nie zapalają
klawiszy i nie są błędami. Każdy dźwięk dostaje czas własnego uderzenia (transjent, po którym wzrosły jego alikwoty),
a nie ostatniego transjentu w ogóle. Detektor wie też, kiedy aplikacja klika metronomem: mikrofon telefonu słyszy
głośnik, więc kliknięcie nie jest uderzeniem, jego alikwoty (1175 Hz to 3. alikwot G4) nie są dźwiękami, a przy okazji
mierzy opóźnienie głośnik → mikrofon — pewny pomiar sam poprawia kompensację opóźnienia, a po zmianie trasy dźwięku
(słuchawki Bluetooth) mierzy je od nowa. Kliknięć, których mikrofon nie słyszy (słuchawki), detektor nie maskuje. Kreator kalibracji
(Ustawienia → Mikrofon) mierzy szum tła, strój pianina, rozpoznawanie akordu i opóźnienie (mikrofon słucha kliknięć;
gdy ich nie słychać, np. na słuchawkach — granie razem z nimi) i proponuje czułość, A4 i kompensację opóźnienia.

Mikrofonu pilnuje `src/audio/AudioEngine.ts`: gdy system wstrzyma dźwięk (blokada ekranu, połączenie, inna aplikacja)
albo strumień przestanie płynąć, aplikacja sama odtwarza mikrofon i kontekst audio, a gdy iOS wymaga gestu — prosi
o dotknięcie ekranu. Ćwiczenie trwa dalej, bez przeładowania strony.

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
- **Krok po kroku** — każdy utwór od 4 taktów ma plan nauki (`src/music/stepPlan.ts`, `#/plan/<utwór>`): frazy
  po kolei, ręce osobno, razem i w tempie 70%, łączenie fraz, na końcu cały utwór w 90% i 100%; powtórzone frazy
  nie mają własnych kroków, a krok zalicza się od 2 gwiazdek.
- **Plan na dziś** — na Starcie: rozgrzewka w tonacji bieżącej lekcji, powtórka utworu „po terminie” (odstęp
  1 / 3 / 7 dni wg gwiazdek, wydłużany po każdej powtórce) i gra; plan nie zmienia się w ciągu dnia
  (`src/data/dailyPlan.ts`).
- **Pedał i dynamika** — nuty pokazują klamry pedału, dynamikę i widełki; „Posłuchaj” i „Pokaz” grają z pedałem
  i z głośnością z dynamiki.
- **Statystyki** — czas ćwiczeń z 14 dni, dokładność z ostatnich sesji, najlepsze wyniki, 23 odznaki i pełna kopia
  zapasowa w jednym pliku JSON (postępy, Moje utwory, wyniki gier, ustawienia, opcjonalnie kalibracja; starsze kopie
  też się wczytują).
- **Co nowego** — po aktualizacji raz pokazuje nowości wersji; Ustawienia → Postępy: wersja, pamięć trwała
  i rozmiar danych.
- **Moje utwory** — import plików MIDI (wybór ścieżek i rąk, kwantyzacja, łuki przez kreski taktowe, do dwóch głosów na rękę)
  i nagrań fortepianu (zob. niżej).

## Import nagrań (MP3)

W Bibliotece „Importuj MIDI / MP3” przyjmuje też nagranie pianina — MP3, WAV, OGG, M4A albo FLAC do 15 minut, np.
aranżację, którą masz na dysku. Nagranie nie opuszcza urządzenia: dekoduje je przeglądarka, a nuty rozpoznaje sieć
neuronowa Basic Pitch (Spotify, Apache 2.0) uruchamiana lokalnie przez TensorFlow.js (WebGL, zapasowo CPU). Potem
fortepianowy klasyfikator odrzuca alikwoty, a z nut powstaje zapis: tempo z uderzeń metrum (rubato nie psuje taktów),
metrum 3/4 albo 4/4, tonacja, podział na ręce w zasięgu dłoni. Najpierw wybierasz fragment nagrania (domyślnie
całość do 4 min, z dłuższych pierwsze 3 min) — rozpoznawany jest tylko on; potem można go zawęzić, zmienić metrum
i siatkę kwantyzacji.

Na prawdziwym fortepianie (MAESTRO, fragmenty, których model nie widział) początki nut rozpoznaje z F1 85%
(precyzja 88%, czułość 82%); na nagraniach cyfrowego fortepianu, jak w aranżacjach z sieci, 87–88%, także
w gęstych utworach w tempie 160–200 BPM w stylu Rush E (85%). Pomiary i sposób ich powtórzenia:
[docs/ewaluacja.md](docs/ewaluacja.md) (`npm run eval`). Aplikacja nie pobiera nagrań z serwisów takich jak YouTube —
importujesz plik, do którego masz prawo.

## Ścieżka nauki — 4 tory, 27 etapów, każdy kończy się utworem

Tory odblokowują się niezależnie: lekcje idą po kolei w obrębie toru, a pierwsza lekcja każdego toru jest otwarta,
więc grający już uczeń może zacząć od toru II, III albo IV. „Kontynuuj” prowadzi do toru, w którym ostatnio grano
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

### Tor II — Średniozaawansowany (etapy 13–18), tor III — Chopin (19–22), tor IV — Album dla młodzieży (23–27)

Każdy etap zaczyna się rozgrzewką z generatora techniki w tonacji utworu, potem są fragmenty utworu wycięte z zapisu
z biblioteki (`excerpt` w `src/data/lessonKit.ts`: ręce osobno, razem, najtrudniejsze miejsce), a na końcu cały utwór.
Lekcje grane są z pięciolinii, bez podpisów nut. W torze IV część fragmentów pochodzi z innych miniatur Albumu:
Piosenki do nucenia, Kawałka, Piosenki ludowej i Pierwszej straty.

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
| 22 | Melodia w lewej ręce, akordy w prawej | gama h-moll | Preludium h-moll op. 28 nr 6 (Chopin) |
| 23 | Śpiewna melodia nad ósemkami | przewroty C-dur | Melodia op. 68 nr 1 (Schumann) |
| 24 | Rytm punktowany, krótkie dwudźwięki, unisono | kadencja G-dur | Marsz żołnierski op. 68 nr 2 (Schumann) |
| 25 | Melodia w tercjach, a-moll | gama a-moll | Biedna sierotka op. 68 nr 6 (Schumann) |
| 26 | Melodia w lewej ręce, przekazywanie jej prawej | pasaż F-dur | Wesoły rolnik op. 68 nr 10 (Schumann) |
| 27 | Ręce na zmianę w 6/8, e-moll | gama G-dur na 2 oktawy | Mała etiuda op. 68 nr 14 (Schumann) |

## Biblioteka — 62 utwory, 5 poziomów

Poziomy: 1 Pierwsze kroki · 2 Początkujący · 3 Łatwy · 4 Średni · 5 Zaawansowany. W obrębie poziomu utwory są
uszeregowane wg trudności 1–100 wyliczanej z nut (gęstość, akordy w jednej ręce, zmiany pozycji, znaki chromatyczne,
zakres, najkrótsze wartości). Wszystkie kompozycje należą do domeny publicznej, a każdy utwór ma opisane źródło,
licencję zapisu i wprowadzone zmiany (pole `source`, widoczne na ekranie utworu):

- klasyka (`src/data/songs.ts`, `src/data/library/classical.ts`) — m.in. Menuety BWV Anh. 114, 115 i 116, Musette D-dur,
  Menuet KV 2 Mozarta, Poranna modlitwa Czajkowskiego, Sonatina op. 36 nr 1 Clementiego, „Szczerość” i „Arabeska”
  Burgmüllera (op. 100), Preludium C-dur Bacha, Preludia Chopina (e-moll, A-dur, c-moll), Dla Elizy — zapisane wg źródeł
  LilyPond z Mutopia Project (repetycje rozpisane, w preludiach i Porannej modlitwie także pedał);
- klasyka 0.2 (`src/data/library/classics2.ts`, `src/data/library/schumann.ts`) — Preludium h-moll Chopina,
  „Pastorałka”, „Niewinność” i „Pocieszenie” Burgmüllera, op. 821 nr 1 Czernego, op. 149 nr 3 Diabellego (duet
  w wersji dla jednej osoby) i dziewięć miniatur z „Albumu dla młodzieży” Schumanna op. 68 — też z Mutopia Project;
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
  szumu i rozstrojenia oraz na nagraniu z iPhone'a 14 przy pianinie cyfrowym Roland FP-10
  ([docs/ewaluacja.md](docs/ewaluacja.md)); inne telefony i pianina akustyczne trzeba jeszcze sprawdzić — zwłaszcza
  mikrofony z agresywnym przetwarzaniem dźwięku (pomaga nagranie diagnostyczne).
- Bez nut oczekiwanych (wolna gra) bardzo niskie dźwięki (poniżej A2) mogą być rozpoznawane o oktawę za wysoko,
  bo mikrofony telefonów tłumią ton podstawowy; w ćwiczeniach nuty z zapisu rozpoznaje się po szeregu alikwotów.
  Najniższa oktawa jest słaba także w ćwiczeniach (C1–B1 ok. 41 % trafień na nagraniach MAESTRO, przez symulowany
  telefon z pogłosem i szumem ok. 19 %) — dalsze kroki w [docs/rozwoj.md](docs/rozwoj.md).
- Postępy, ustawienia i zaimportowane utwory są zapisywane lokalnie w przeglądarce (localStorage); przeniesienie
  na inne urządzenie — przez pełną kopię zapasową na ekranie Statystyki. Safari może usunąć dane strony po 7 dniach
  bez otwierania, chyba że aplikacja jest na ekranie początkowym — stan pamięci trwałej pokazują Ustawienia → Postępy.
- Opóźnienie mierzy się samo tylko wtedy, gdy mikrofon słyszy metronom z głośnika; przy metronomie w słuchawkach
  zostaje wartość z kalibracji (granie razem z kliknięciami) albo domyślna.

## Dokumentacja

| Plik | Treść |
| --- | --- |
| [docs/architektura.md](docs/architektura.md) | warstwy i przepływ danych, sklepy, service worker, punkty rozszerzeń, decyzje (ADR) |
| [docs/rozwoj.md](docs/rozwoj.md) | dług techniczny i pomysły według priorytetu, co zrewidować, gdy aplikacja urośnie |
| [docs/wydanie.md](docs/wydanie.md) | checklista wydania, sprawdzenie po wdrożeniu, progi wycofania |
| [docs/plan-0.2.md](docs/plan-0.2.md) | plan i stan wersji 0.2 |
| [docs/ewaluacja.md](docs/ewaluacja.md) | pomiary detektora i importu nagrań, nagrania z telefonu |
| [docs/tresci.md](docs/tresci.md) | źródła, licencje i zmiany w każdym utworze |
| [docs/design-system.md](docs/design-system.md) | wygląd „papier i tusz”: paleta, kroje, komponenty |
| [docs/roland-fp10.md](docs/roland-fp10.md) | pianino Roland FP-10: MIDI, funkcje, ustawienia pod mikrofon |
