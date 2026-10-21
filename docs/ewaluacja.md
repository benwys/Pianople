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
| **klasyfikator 19 → 12 → 1 (w aplikacji)** | **77,6%** | **84,6% (88,0% / 81,5%)** |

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

Wolna gra (bez nut) na tych samych nagraniach: przed zmianami P 67,3% / R 29,9% / F1 41,4%, po zmianach
P 64,1% / R 32,4% / F1 43,0% (przy SNR 20 dB: F1 13,3% → 29,6%). To trudne zadanie (wirtuozowska literatura, pedał);
do transkrypcji nagrań służy sieć, a nie detektor na żywo.
