# Ewaluacja: detektor i import nagrań

Jak dokładnie Pianople słyszy prawdziwy fortepian: pomiary na nagraniach z dokładnie zsynchronizowanym zapisem MIDI,
zrobione przy strojeniu detektora na żywo i importu nagrań (MP3/WAV/OGG/M4A/FLAC). Testy jednostkowe (`npm test`)
działają na syntetycznym pianinie; tutaj są pomiary na nagraniach, których nie ma w repozytorium.

## Dane

| Zbiór | Co to jest | Do czego |
| --- | --- | --- |
| MAESTRO v3, część testowa | 10 fragmentów po 40 s (Scarlatti, Bach, Haydn, Mozart ×2, Schubert, Chopin, Liszt ×2, Rachmaninow) — Yamaha Disklavier, MIDI z czujników klawiszy, zakodowane do MP3 128 kb/s | wynik końcowy |
| MAESTRO v3, część walidacyjna | 24 fragmenty po 40 s z losowych miejsc (Bach … Rachmaninow, Balakiriew, Franck) | strojenie progów i trening klasyfikatora |
| Renderowane próbkami | fragmenty MIDI z części testowej i 3 testy „w stylu Rush E” (160–200 BPM, szesnastkowe biegniki, repetycje akordów, klastry 6–9 dźwięków; własna, losowa kompozycja) — Salamander Grand Piano (CC BY 3.0) i Upright Piano KW (CC0), MP3 128 kb/s | warunki jak w aranżacjach z sieci (cyfrowy fortepian, równe tempo) |

MAESTRO jest na licencji CC BY-NC-SA 4.0 — używamy go tylko lokalnie do pomiarów. Nagrania nie są częścią aplikacji
ani repozytorium; w aplikacji są tylko progi i wagi klasyfikatora dobrane na części walidacyjnej.

Pobranie i przygotowanie (ok. 40 MB nagrań, banki brzmień ok. 1,3 GB):

```bash
scripts/eval/fetch-maestro.sh        # MAESTRO: część testowa i walidacyjna
scripts/eval/render-synth.sh         # zestaw renderowany próbkami (wymaga banków SF2, zob. komentarz w skrypcie)
npm run eval -- tests/eval/cache     # posteriorgramy sieci dla wszystkich fragmentów (~1 min na fragment na CPU)
npm run eval                         # wszystkie pomiary
```

Katalogi: `PIANOPLE_EVAL_DIR`, `PIANOPLE_VAL_DIR`, `PIANOPLE_SYNTH_DIR`, `POST_CACHE`. `CLIPS=a,b` ogranicza fragmenty,
`VARIANT=…` wariant nagrania, `TUNE='{…}'` progi detektora (`Tuning` w `PitchDetector.ts`), `DIAG=1|2|3` diagnostykę.

Miara: dopasowanie początków nut jak w `mir_eval.transcription` (ta sama wysokość, |Δt| ≤ 50 ms, bez końców nut);
P — precyzja, R — czułość, F1.

## Import nagrań (`src/audio/transcribe/`)

Sieć Basic Pitch (Spotify, Apache 2.0, 0,9 MB) daje dla każdej ramki 11,6 ms i każdego z 88 klawiszy prawdopodobieństwo
początku i brzmienia nuty. Sieć jest ogólna (nie tylko fortepian) i myli się głównie na alikwotach. Zamianę na nuty
robi `notes.ts`: piki początków → 19 cech (siła piku, brzmienie przed i po, aktywność dźwięków o oktawę, duodecymę
i dwie oktawy niżej, sąsiednie półtony, rejestr, gęstość) → mała sieć 19 → 12 → 1 wytrenowana na części walidacyjnej.

| | walidacja F1 | test F1 (P / R) |
| --- | --- | --- |
| Basic Pitch z domyślnymi progami | 64,2% | 68,6% (57,1% / 85,9%) |
| progi dobrane na walidacji + reguła alikwotów | 70,7% | 78,4% |
| klasyfikator liniowy | 74,4% | 81,2% |
| klasyfikator 19 → 12 → 1 | 77,6% | 84,6% (88,0% / 81,5%) |
| **+ scalanie podwójnych wykryć klawisza w 80 ms (w aplikacji)** | **78,2%** | **85,0% (89,6% / 80,8%)** |

Na poszczególnych fragmentach testowych F1: Bach 96%, Mozart 92–93%, Haydn 92%, Schubert 89%, Chopin 89%, Scarlatti 88%,
Liszt 79–84%, Rachmaninow 67% (gęste akordy obu rąk w pedale).

Renderowane próbkami (warunki „jak z sieci”):

| | Pianople F1 (P / R) | Basic Pitch domyślnie |
| --- | --- | --- |
| utwory z MAESTRO, fortepian koncertowy | 86,6% (89,5% / 83,8%) | 68,7% |
| utwory z MAESTRO, pianino | 87,6% (87,6% / 87,5%) | 68,7% |
| testy w stylu Rush E (160–200 BPM) | 84,8% (88,9% / 81,0%) | 72,0% |

Dla testów w stylu Rush E wykryte tempo: 158–162 / 182 / 200 BPM (prawdziwe 160 / 180 / 200), metrum 4/4, a po
kwantyzacji 73–77% nut leży w zapisie na swoim miejscu w takcie.

Zapis nut (`rhythm.ts`, `hands.ts`): śledzenie uderzeń metrum (programowanie dynamiczne), ticki rozłożone między
uderzeniami (rubato nie psuje siatki), tonacja z profili Krumhansla, metrum 3/4 albo 4/4 z akcentów basu, podział na ręce
w zasięgu dłoni z granicą C4 jako domyślną. Testy w `tests/transcribe.test.ts`: utwory z biblioteki „zagrane” z rubato
±5% i nierównymi uderzeniami ±25 ms wracają z poprawnym metrum, tonacją, tempem i ≥ 90% nut na swoim miejscu; podział na
ręce zgadza się z nutami w 88–100% (stała granica C4: 77–100%).

### Prawdziwe nagranie z kolekcji prywatnej (28.10.2026)

Nagranie fortepianowe w MP4 (AAC 44,1 kHz, 60 min, 20 rozdziałów, z czego 11 różnych utworów, 2–4 min każdy), przeliczone
`npm run pack:recording` (docs/pakiety.md) — ten sam potok co import nagrania w aplikacji. Wzorcowych nut nie ma, więc
trafności (F1) nie da się policzyć; pierwsza wersja przeszła `parseSong` bez błędów, ale zapis był nie do czytania.
Poprawki i ich skutek na tych 11 utworach (przed → po):

| # | Problem | Przyczyna i poprawka | Skutek |
| --- | --- | --- | --- |
| T1 | Okno importu nie przyjmowało MP4 (szło jako MIDI) | `isAudioFile` zna `.mp4/.m4v/.mov` i `video/*`; Chromium dekoduje ścieżkę AAC (sprawdzone w podglądzie, iPhone niesprawdzony) | MP4 25 s: wczytanie i rozpoznanie bez błędu |
| T2 | Nagranie > 15 min odrzucane w całości | `decodeAudioData` dekoduje cały plik (60 min ≈ 1,3 GB) — z MP3 i WAV okno wczytuje teraz wybraną część 14 min (`slice.ts`, tylko bajty zakresu); MP4/M4A/OGG/FLAC tego nie pozwalają (indeks na całym pliku) — komunikat odsyła do podziału albo `pack:recording` | MP3 16 min: część 2:00–16:00 wczytana |
| T3 | Tempo 2 × za szybkie w wolnych utworach | reguła „szybki utwór” w `trackBeats` liczyła każdy krótki odstęp — także dźwięki rozłożonych akordów i podwójne wykrycia; teraz liczą się tylko biegniki (≥ 3 krótkie odstępy z rzędu) między zdarzeniami, a rozłożony akord (`anchorRolls`: ≤ 60 ms między dźwiękami, co najmniej tercja, wszystkie brzmią) zaczyna się razem | 6 z 11 utworów: 214 → 107, 171 → 86, 158 → 79, 167 → 82, 188 → 95, 136 → 69 BPM; 62 utwory biblioteki i 4 biegniki 140–200 BPM „zagrane” z rubato i rozłożonymi akordami: tempo dobre 18 → 54 z 66, zgodność zapisu 74,3% → 90,0%, łuki 14,4% → 5,1%; bez rozłożonych akordów 46 → 51 i 92,5% → 93,6% |
| T4 | Ten sam dźwięk w jednej kratce scalany po cichu | `trimSamePitch` liczy scalenia i zgłasza je w ostrzeżeniach | 2–50 → 0–15 na utwór, każde widoczne |
| T5 | Podwójne wykrycia jednego uderzenia | `posteriorToNotes` scala ponowny początek tego samego klawisza w 80 ms (`repeat`, dobrane na walidacji MAESTRO) | MAESTRO F1 walidacja 77,3% → 78,2%, test 84,5% → 85,0% |
| T6 | Akordy jednej ręki nie do zagrania | zapis z nagrania (`recording` w `midiToSongDef`): akord jednej ręki ≤ 5 dźwięków i ≤ nona — skrajny dźwięk do drugiej ręki albo pominięty (najpierw zdublowane oktawy, melodia i bas zostają), trzymane dźwięki poza zasięgiem kończą się | akordy ponad nonę 5–31 → 0 na utwór; pominięte 8–50 dźwięków (1–6%), każde w ostrzeżeniu |
| T7 | Poziom zawsze 5 | poziom z tej samej złożoności co trudność 1–100 (`computeStats`), progi między medianami poziomów biblioteki — na bibliotece 36/62 trafień i 54/62 ±1 (stara reguła: 21/62) | 11 × poziom 5 → 3 utwory poziom 4, 8 poziom 5 |
| — | Łuki co szesnastkę, pauzy i drugi głos z samych pauz | długości z sieci są przypadkowe (pedał, cichnący bas, dźwięki akordu gasną osobno); zapis z nagrania ma jeden głos na rękę: dźwięk trwa do następnego uderzenia tej ręki (krótki — co najmniej do końca taktu) | łuki 28–45% → 1–7% znaków nut, pauzy 22–30% → 1–4% znaków, dźwięki ≤ 1/16 10–19% → 2–7% |

Nie sprawdzone: odsłuch zapisu względem nagrania (nie ma wzorca), dekodowanie MP4 i części MP3 w Safari na iPhonie.

## Detektor na żywo (ćwiczenie „w tempie”)

`tests/eval/practice.eval.ts`: nuty z MIDI są zapisem ćwiczenia, nagranie idzie przez detektor z podpowiedzią z nut do
silnika ćwiczeń — tak jak w aplikacji. Do zapisu dodane są „nuty-widma” (co 7. nuta dostaje towarzysza o oktawę,
kwintę, półton albo losowo wyżej), których nie ma w nagraniu — ich zaliczenie oznacza, że aplikacja pochwaliłaby
ucznia za coś, czego nie zagrał. Warianty nagrania: telefon (filtr 180 Hz–7 kHz), pogłos, różowy szum o SNR 30/20/12 dB,
wszystko naraz, pianino rozstrojone o +30 centów (z kalibracją A4).

Trafione nuty (odsetek nut z nagrania zaliczonych przez silnik), błędne (dźwięki ocenione jako pomyłka, względem
liczby nut) i zaliczone nuty-widma, 10 fragmentów części testowej (4256 nut, 438 widm):

| Warunki | przed zmianami | po zmianach | błędne przed → po | widma po |
| --- | --- | --- | --- | --- |
| czyste nagranie | 63,8% | **80,8%** | 5,6% → 1,0% | 1,4% |
| telefon | 65,1% | **81,0%** | 5,8% → 1,0% | 1,1% |
| pogłos | 56,4% | **78,1%** | 5,5% → 1,5% | 2,3% |
| rozstrojone +30 c | 67,2% | **81,3%** | 6,6% → 0,9% | 2,5% |
| szum, SNR 30 dB | 37,3% | **79,2%** | 3,5% → 0,8% | 1,6% |
| szum, SNR 20 dB | 13,3% | **75,8%** | 1,4% → 0,9% | 1,4% |
| szum, SNR 12 dB | 2,3% | **69,6%** | 0,3% → 0,4% | 1,4% |
| telefon + pogłos + szum 20 dB | 9,3% | **72,0%** | 1,3% → 1,0% | 1,6% |

Brakujące trafienia to głównie wirtuozowskie fragmenty (Rachmaninow, Liszt: gęste akordy w pedale, szybkie
repetycje); w spokojniejszych utworach (Scarlatti, Bach, Haydn, Mozart, Schubert) czyste nagranie daje 94–97%.
Na nagraniu fortepianu z próbek (Menuet G-dur z biblioteki, `tests/robustness.test.ts`) przy SNR 12 dB stara wersja
zaliczała 15 z 94 nut, nowa 92.

Co zmieniło wynik:

1. **Silnik ćwiczeń** (`ExerciseEngine.scoreExplains`): około 70% „błędnych nut” na prawdziwym fortepianie to nie
   pomyłki, tylko ten sam dźwięk wykryty drugi raz, dźwięk wykryty tuż przed oknem swojej nuty albo alikwot brzmiącej,
   trafionej nuty (także wybrzmiewającej na pedale). Takie zdarzenia są ignorowane; prawdziwa pomyłka (dźwięk,
   którego w tym miejscu nie ma w nutach, albo zła oktawa zamiast właściwej nuty) dalej jest błędem. Błędne nuty:
   5,7% → 1,8% przy tych samych trafieniach, a po wydłużeniu okna alikwotów na czas pedału — 1,0%.
2. **Logarytmy amplitudy przycięte do szumu tła**: wahania szumu z ramki na ramkę nie udają już uderzeń.
3. **Detektor transjentów w pasmach 1/3 oktawy**: przy SNR 20 dB stary detektor (prążki FFT) gubił 47% uderzeń.
   Pasmowy działa tylko dla dźwięków, których detektor oczekuje według nut, a które teraz nie brzmią; dla pozostałych
   (wolna gra, pomyłki) zostaje ostry, stary zegar — inaczej częstsze transjenty psułyby wolną grę. Ponowne uderzenie
   brzmiącego dźwięku może opierać się na detektorze pasmowym tylko z dwa razy mocniejszym dowodem: dudnienia
   wybrzmiewającego akordu też go wyzwalają, a dźwięk, który wciąż brzmi, nie może się zaliczyć sam.
4. Łagodniejsze progi przyrostu energii dla dźwięków, które mają być teraz uderzone.

### Wersja 0.2: dźwięki spoza nut w chwili uderzenia nuty z nut

Po pierwszym nagraniu z prawdziwego telefonu (niżej) detektor nie włącza dźwięku spoza nut, dopóki nie rozpozna
dźwięku, który według nut jest właśnie uderzany (najwyżej 0,35 s po transjencie). Alikwot albo składowa oktawę niżej
brzmiącego dźwięku z nut musi mieć co najmniej jego siłę, chyba że przy transjencie rośnie sam alikwot, a dźwięk z nut nie
(zła oktawa przy wybrzmiewającej nucie). Inny dźwięk spoza nut musi mieć 30% siły świeżo uderzonego dźwięku z nut. Od
dźwięku z nut do niższej oktawy spoza nut detektor schodzi tylko przy wyraźnie mocniejszym dowodzie. Silnik w trybie
„czekaj na mnie” nie karze alikwotów 2.–8. (także zgłoszonych przed samą nutą — decyzja po 0,45 s) ani pomyłki
powtórzonej w ciągu sekundy. Progi: `strikeWait`, `partialRel`, `otherRel`, `octaveDown` w `Tuning`.

Ćwiczenie w tempie, te same 10 fragmentów (trafione / błędne / zaliczone nuty-widma, wersja 0.1 → 0.2):

| Warunki | trafione | błędne | widma |
| --- | --- | --- | --- |
| czyste nagranie | 80,8% → 81,0% | 1,0% → 0,2% | 1,4% → 0,9% |
| telefon | 80,9% → 81,2% | 1,0% → 0,3% | 1,1% → 0,9% |
| pogłos | 78,2% → 78,3% | 1,4% → 0,3% | 2,3% → 1,8% |
| rozstrojone +30 c | 81,2% → 81,2% | 0,9% → 0,2% | 2,5% → 1,8% |
| szum, SNR 30 dB | 79,3% → 79,3% | 0,8% → 0,3% | 1,6% → 0,9% |
| szum, SNR 20 dB | 75,9% → 76,0% | 0,9% → 0,3% | 1,4% → 0,7% |
| szum, SNR 12 dB | 69,6% → 69,8% | 0,4% → 0,1% | 1,4% → 0,7% |
| telefon + pogłos + szum 20 dB | 71,8% → 72,0% | 1,1% → 0,3% | 1,6% → 1,1% |

Wolna gra (bez nut): F1 42,7% → 43,4% (czyste), 29,5% → 31,9% (SNR 20 dB) — dłuższa historia widma (64 ramki)
pozwala ocenić wzrost energii dźwięku, który dłużej czekał na decyzję.

Wolna gra (bez nut) na tych samych nagraniach: przed zmianami P 67,3% / R 29,9% / F1 41,4%, po zmianach
P 64,1% / R 32,4% / F1 43,0% (przy SNR 20 dB: F1 13,3% → 29,6%). To trudne zadanie (wirtuozowska literatura, pedał);
do transkrypcji nagrań służy sieć, a nie detektor na żywo.

### Po wersji 0.2: metronom w mikrofonie, czas uderzenia każdego dźwięku

Nagrania z telefonu z 22.10.2026 (niżej) pokazały błędy, których MAESTRO nie miało jak pokazać: mikrofon słyszy
kliknięcia metronomu, a niski dźwięk, widoczny dopiero w długim oknie, dostawał czas i ocenę wzrostu od transjentu,
który przyszedł po jego uderzeniu. Zmiany (`src/audio/PitchDetector.ts`):

1. **Każdy dźwięk wybiera swój transjent** (`pickOnset`): spośród transjentów z ostatnich 0,6 s najpóźniejszy, przed
   którym jego alikwoty nie przebyły jeszcze połowy wzrostu. Dźwięk, który według nut jest teraz uderzany, a który
   detektor rozpoznał później (dolna nuta oktawy), może sięgnąć do 0,45 s wstecz — ale nie przed chwilą, w której stał
   się „do uderzenia” (inaczej alikwot niższej nuty przejąłby jej uderzenie).
2. **Kliknięcia metronomu** (`addClick`, ADR-07 w `docs/architektura.md`): transjenty w oknie ich przyjścia są oznaczone,
   alikwoty (1175 i 1760 Hz, nieparzyste wielokrotności) pominięte w widmie, a opóźnienie głośnik → mikrofon zmierzone
   (mediana ostatnich 9 kliknięć).
3. **Wzrost ponad całe widmo**: nowy dźwięk spoza nut, nuta trzymana według nut i dźwięk wyzwolony kliknięciem muszą
   rosnąć bardziej niż 25. percentyl prążków 150–4000 Hz — kliknięcie, stuk czy szelest podnoszą wszystko naraz.
4. Dźwięk spoza nut musi mieć co najmniej 2 z 3 pierwszych alikwotów (szelest i głos w wysokim rejestrze dawały
   pojedyncze piki); wybrzmiała nuta trzymana albo spoza nut wraca tylko z ¼ swojej siły; czuły zegar pasmowy działa
   tylko dla nut, które mają być teraz uderzone (wahania szumu pod wybrzmiałą nutą też go wyzwalały).
5. Dolna nuta oktawy z nut z własnymi alikwotami (3. i 5. — sama składowa oktawę niżej pianina cyfrowego ich nie ma)
   potrzebuje 5% zamiast 20% siły górnej: przez mikrofon telefonu bywa o 15 dB słabsza.

Ćwiczenie w tempie, te same 10 fragmentów (trafione / błędne / zaliczone nuty-widma, 0.2 → teraz):

| Warunki | trafione | błędne | widma |
| --- | --- | --- | --- |
| czyste nagranie | 81,0% → 82,3% | 0,2% → 0,2% | 0,9% → 0,9% |
| telefon | 81,2% → 82,4% | 0,3% → 0,3% | 0,9% → 0,9% |
| pogłos | 78,3% → 79,9% | 0,3% → 0,3% | 1,8% → 2,3% |
| rozstrojone +30 c | 81,2% → 82,2% | 0,2% → 0,2% | 1,8% → 1,8% |
| szum, SNR 30 dB | 79,3% → 80,7% | 0,3% → 0,3% | 0,9% → 0,7% |
| szum, SNR 20 dB | 76,0% → 77,5% | 0,3% → 0,2% | 0,7% → 0,7% |
| szum, SNR 12 dB | 69,8% → 71,7% | 0,1% → 0,1% | 0,7% → 0,7% |
| telefon + pogłos + szum 20 dB | 72,0% → 73,3% | 0,3% → 0,3% | 1,1% → 0,9% |

Wolna gra (bez nut): czyste P 64,0% → 71,6%, R 32,8% → 41,2%, F1 43,4% → 52,3%; SNR 20 dB F1 31,9% → 32,5%.
Detektor liczy się o ok. 3% dłużej (34× szybciej niż czas rzeczywisty na laptopie).

`tests/metronome.test.ts` odtwarza sytuację z telefonu na syntetycznym FP-10: oktawy zagrane 150 ms przed kliknięciem,
kliknięcia 80 ms po zaplanowaniu — wszystkie nuty trafione z prawdziwym czasem (±30 ms), żadnego G4 pod akordem
na końcu, opóźnienie zmierzone co do 6 ms także przy złym ustawieniu.

### Przegląd D1–D32 (23–24.10.2026)

Zmiany z przeglądu (`docs/rozwoj.md`, „Stan po wdrożeniu”) przyjmowane tylko po A/B na **zbiorze walidacyjnym** MAESTRO
(osobne fragmenty niż w tabelach wyżej, 3 warunki: czyste, szum SNR 20 dB, telefon + pogłos + szum 20 dB), z jitterem
gracza (AR(1), 50 ms), nutami-widmami (co 7. nuta dopisana o oktawę, kwintę, półton albo 3–7 półtonów wyżej, niezagrana)
i niezagranymi powtórzeniami (ta sama nuta 0,35–0,55 s po zagranej), oraz na nagraniach z telefonu (iPhone 14, FP-10,
22.10). Miara zbiorcza J = trafienia na czas − zaliczone ponad 100 ms przed uderzeniem − błędy − zaliczone widma −
zaliczone powtórzenia.

| | przed przeglądem | po |
| --- | --- | --- |
| ćwiczenie: J | 15 898 | 20 170 |
| trafienia na czas | 21 418 | 24 512 |
| zaliczone za wcześnie | 3 785 | 2 618 |
| błędy | 118 | 83 |
| zaliczone widma (z 3633) | 804 | 906 |
| zaliczone niezagrane powtórzenia (z 2559) | 813 | 735 |
| wolna gra: F1 | 33,1 % | 35,0 % |
| telefon w tempie: zaliczone / za wcześnie / błędy | 846 / 505 / 237 | 883 / 393 / 224 |
| telefon „czekaj”: zaliczone / błędy | 232 / 19 | 224 / 28 |

Wkład zmian, mierzony po kolei (J ćwiczenia, chyba że napisano inaczej):

| Zmiana | Efekt |
| --- | --- |
| D12: nadwyżka ponad trend wybrzmiewania, bez ścieżki „puszczenie” | J +83; telefon: odpadły zaliczenia „puszczenie+klik” bez ataku w widmie |
| D13: rodzice z siłą szczytową | wolna gra F1 33,1 → 28,6 %; z trybem gry swobodnej (bez reguły rodzica we wsparciu) → 32,9 % |
| D14: pedał w `scoreExplains` (CC 64 z MIDI) | błędy −9; pedał w podpowiedziach: J −16 (wycofany) |
| D22: dowód z wzmocnienia wspólnych alikwotów | J +559; zaliczone oktawy-widma 368 → 295 z 786, za wcześnie −13 % |
| D17: słabe piki dla nut do uderzenia | J +1202, trafienia na czas +2034, telefon +32 zaliczeń, −17 błędów; widma +236, powtórzenia +83 |
| D8, D9, D24 (czułość transjentów, ponowny pomiar opóźnienia, maska tylko słyszanych kliknięć) | ćwiczenie bez zmian (bez kliknięć), telefon ±2; 1468 z 1469 kliknięć dalej usłyszanych |
| dwie skale progu ostrego zegara | wolna gra F1 32,9 → 35,0 %; w ćwiczeniu J −11…−31 — więc tylko w trybie gry swobodnej |
| odrzucone | D21: okno średnie poniżej C4 J −113, okno zapisane w torze J −252; D23: podłoga wchłaniająca stałe tony J −30…−149; ochrona 2.–3. alikwotu nut z nut J −88 bez dowodu, 0 z dowodem |

Oktawa czy pojedynczy dźwięk (MAESTRO, okno 170 ms 90 ms po uderzeniu): średnie wzmocnienie alikwotów 2, 4, …, 10
dolnej nuty względem średniej geometrycznej sąsiadów — pojedynczy dźwięk mediana −0,02 (log2), oktawa uderzona razem
+0,87; AUC 0,83 (1231 oktaw, 4584 pojedynczych dźwięków, podobnie w każdej oktawie od C2 do C6).

Trafienia w ćwiczeniu według oktaw (czyste nagranie, przed D17): A0–B0 0/13, C1–B1 36 %, C2–B2 78 %, C3–B3 74,5 %,
C4–B4 85 %, C5–B5 88 %, C6–B6 83 %, C7–C8 77 %. Wolna gra (czyste, recall): oktawa uderzona razem z niższą nutą 16,8 %
(1933 nut), powtórka brzmiącej nuty 23,4 % (3853), alikwot brzmiącej 35,5 %, reszta 35,3 %.

### Bas, silnik ćwiczeń i stały ton tła (28.10.2026)

Porównania stałym narzędziem A/B na zbiorze walidacyjnym (`scripts/eval/ab.sh wynik.jsonl`, raport
`node tests/eval/abReport.ts a.jsonl b.jsonl`; ok. 30 s na przebieg): 24 fragmenty, 12 198 nut, 1211 nut-widm, 815
niezagranych powtórzeń, warunki czyste / szum 20 dB / telefon + pogłos + szum 20 dB, jitter grającego 50 ms. Raport podaje
J, jego składniki, test McNemara, przedział ufności i trafienia według oktaw.

Diagnoza basu (C1–H2, `DIAG=3`): 75–90 % chybionych nut basu nie było w ogóle wybranych w widmie, a powód to brak tonu
podstawowego (`sel:f0` w `explainMissing`) — przez filtr telefonu prawie zawsze.

| Zmiana | Efekt (J; trafienia na czas) |
| --- | --- |
| szereg alikwotów basu bez tonu podstawowego (`bassSeries`: ≥ 3 z alikwotów 2.–10., w tym nieparzysty 5. albo 7.; słabe piki w oknach 12 pierwszych alikwotów; alikwot liczy się, gdy nie tłumaczy go wybrany ani brzmiący dźwięk) | J +161; telefon + pogłos: C1 65 → 97, C2 646 → 737 |
| zakres od A0 (`minMidi` 21, bez obniżania `fMin`) | J +24 (z `fMin` 24 Hz: J −68 — szum podstawy widma) |
| szereg dla dźwięków z nut do A3 (`bassBelow` 57), 12 słabych alikwotów | J +77 |
| 2. i 3. alikwot wystarczają do D♯3 (`bassRelaxed` 52) — C3 z akordu C3+E4 na FP-10 przez iPhone'a | J +37; telefon +8 zaliczeń, −7 błędów |
| razem bas | J 20 162 → 20 461; telefon + pogłos: C1 65 → 98, C2 646 → 737, C3 1885 → 1960; nagrania z telefonu bez zmian |
| odrzucone: wzrost basu z mediany alikwotów 2.–8. | J −46…−103 (więcej „za wcześnie”) |
| gra swobodna: dźwięk na alikwocie k ≤ 6 wybranego z dowodem wzmocnienia (`freeShared` 0,2 zamiast 0,42) | F1 39,7 → 40,1 % (czyste), 23,5 → 23,8 % (szum 20 dB) |
| silnik ćwiczeń: echo tej samej nuty i alikwot świeżo trafionej nie zaliczają przyszłej nuty, późna nuta poza oknem to pominięcie (nie błąd + pominięcie) | J +1476: za wcześnie −524 / −474 / −421, widma −44 / −41 / −54, powtórzenia −48 / −34 / −35, na czas +33 / −104 / −127; telefon +6 zaliczeń, −8 błędów |
| zmierzone, bez zmiany: `weakSnr` 0,5 | J +103, ale zaliczone widma +97 — decyzja produktowa (pochwała za niezagrane) |

Zbiór testowy (10 fragmentów, 4256 nut, złote liczby zapisane 28.10, `tests/eval/golden.json`): w każdym z 8 warunków
trafienia na czas +9…+70 (czyste 3205 → 3275), zaliczone przed uderzeniem −120…−215 (czyste 470 → 255), zaliczone widma
−3…−16, błędy ±2; wolna gra F1 53,7 → 54,0 % (czyste), 34,0 → 34,3 % (szum 20 dB); nagrania z telefonu +6 zaliczeń,
−8 błędów. Nowy wariant „brum i wentylator”: 3216 trafień na czas (75,6 %).

Stały ton tła (wariant „brum i wentylator”: harmoniczne 50 Hz od 100 do 400 Hz i ton 370 Hz, 20 dB pod sygnałem): J 7119 →
6742 na czystym nagraniu, strata prawie wyłącznie w basie (+247 nut „brak w widmie”) — linie brumu podnoszą próg szumu
w paśmie, w którym leżą alikwoty basu. Ton tła nie włącza się jako dźwięk (minimum mocy wchłania go od pierwszej ramki).
Podłoga z płaskiej dolnej obwiedni i pomijanie alikwotów na tonie tła w `noteRise` nie dały nic (±10 trafień) —
wycofane; następna próba: odejmowanie widma tonu tła przed szukaniem pików.

## Nagranie z telefonu

Prawdziwy telefon przy prawdziwym pianinie zachowuje się inaczej niż symulacja, więc aplikacja nagrywa materiał do
diagnozy automatycznie: domyślnie każde ćwiczenie z prawdziwym mikrofonem (lekcja, utwór, quiz, ćwiczenie słuchu)
nagrywa się samo i po zakończeniu trafia na serwer autora aplikacji. Przełącznik **„Wysyłaj nagrania ćwiczeń do
diagnostyki”** jest w onboardingu i w Ustawieniach → Mikrofon (domyślnie włączony); wyłączenie zatrzymuje też
czekającą wysyłkę. Plik dzieli się co 300 s. Wysyłane są sesje z co najmniej jednym zdarzeniem `on` albo z sygnałem
powyżej ok. −60 dBFS przez ≥ 1 s — czysta cisza jest pomijana, ale przypadek „detektor nic nie usłyszał, a mikrofon
zbierał dźwięk” już nie. Nieudana wysyłka zostawia jedno nagranie w pamięci i jest ponawiana przy następnym ćwiczeniu
albo po powrocie sieci; przy `navigator.onLine === false` automat nie wysyła.

Ręcznie nadal można nagrać do 2 minut: **Ustawienia → Mikrofon → Diagnostyka → Nagrywaj**, potem zwykła lekcja albo
utwór i kropka REC w rogu → „Zakończ” → „Wyślij” (albo „Zapisz plik”).

Plik (`src/audio/diag.ts`) to WAV PCM 16 bit mono z blokiem RIFF `pnpl` (JSON): ustawienia detektora, każda zmiana
podpowiedzi z nut z numerem próbki, zegar workera, zdarzenia detektora, poziom co 50 ms, a z wątku głównego — ćwiczenia
(nuty, tryb, tempo), ocena każdego dźwięku, kliknięcia metronomu i dźwięki syntezatora, stan mikrofonu, kontekstu audio
i strony, model urządzenia (`userAgent`) i nazwa mikrofonu (dziennik pomaga przy zanikach mikrofonu). Na czas nagrania
worker tworzy świeży detektor i podaje mu próbki zaokrąglone do 16 bitów, więc odtworzenie offline daje dokładnie te
same zdarzenia (`tests/diag.test.ts`).

„Wyślij” (automatycznie albo z okna diagnostyki) robi `POST diag/upload` na serwer aplikacji. Na Raspberry Pi odbiera go
`scripts/diag-server.py` (127.0.0.1:8787, instalacja i start z crona: `scripts/deploy-diag.sh`; ścieżkę `/diag` w Tailscale
Serve trzeba raz dodać przez `sudo tailscale serve --bg --set-path /diag http://127.0.0.1:8787`). Serwer sprawdza
nagłówek RIFF/WAVE i blok `pnpl`, ma timeout gniazda 30 s i przycina katalog do 3 GB, usuwając najstarsze nagrania.
`scripts/fetch-diag.sh` pobiera nowe nagrania do `~/data/pianople-diag`. Lokalnie `npm run dev` i `npm run preview`
przekazują `/diag` do tego samego serwera.

Odtworzenie i raport:

```bash
PHONE_REC=~/data/pianople-diag npm run eval -- tests/eval/phone
```

Raport: urządzenie i ustawienia, poziom tła i szczytów, zgodność zdarzeń na żywo i offline, dla każdego ćwiczenia
trafione i błędne na żywo i offline (silnik w pętli z detektorem, jak w aplikacji), każda błędna nuta z odstępem do
kliknięcia metronomu i od trafionych nut (+12 = oktawa, +19, +28, +31, +34 = alikwoty 3., 5., 6., 7.), dziennik mikrofonu.
`PHONE_DEBUG=1` — decyzje detektora wokół błędnych nut, `PHONE_SPAN=a,b` — wszystkie ramki z przedziału,
`TUNE='{…}'` — inne progi na tym samym nagraniu.

Pierwsze nagranie (21.10.2026, Roland FP-10 z głośników, iPhone 14 na pulpicie, lewa ręka, „czekaj na mnie”): sygnał
bardzo cichy (nuty −57…−69 dBFS, tło −81 dBFS z dudnieniem basu), w widmie E3 7. alikwot tak silny jak ton podstawowy,
5. i 6. o 5–6 dB słabsze, składowa oktawę niżej −10 dB. Niski dźwięk rozpoznaje długie okno (170 ms), więc jego alikwoty
w średnim oknie były gotowe o ramkę wcześniej i włączały się jako osobne klawisze: 44–50 „błędów” na 26 nut, wszystkie
nuty trafione. Po zmianach z wersji 0.2: 0, 1 i 1 błąd w trzech przejściach (ten jeden to głośne uderzenie F3).

Nagrania z 22.10.2026 (17 plików, ok. 22 min: etap 4 i „Mary miała baranka”, głównie w tempie z metronomem): mikrofon
usłyszał 95% kliknięć (1446 z 1523), 80 ms po zaplanowaniu (p10–p90 75–84 ms; dopasowanie przebiegu kliknięcia daje
79–81 ms), a ustawiona kompensacja wynosiła 130 ms — każde zdarzenie wypadało 50 ms za wcześnie. Raport pokazuje to
w linii „kliknięcia w mikrofonie”. W starszej wersji 37% zdarzeń poniżej C4 miało czas kliknięcia (±8 ms), teraz 12%
(zostają uderzenia zlane z kliknięciem w jeden transjent, błąd do kilkudziesięciu ms). Silnik w pętli, oba warianty
z kompensacją 80 ms: w tempie 618 → 634 trafionych z 937 nut, oktawy unisono (ex-s4-2) 119 → 122 ze 140 i 4 → 1 błędnych
(zniknęły G4 od kliknięć); błędnych łącznie 123 → 128 — sprawdzone w widmie przykłady nowych to prawdziwe pomyłki
(C3 zamiast D3, E3 zamiast G3), których stara wersja nie słyszała. Uczeń często grał przed metronomem (do 300 ms
i więcej), więc część „pominiętych” to nuty spoza okna oceny, nie błędy detektora.
