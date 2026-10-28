# Rozwój: długi techniczne i pomysły

Stan na podstawie kodu w drzewie roboczym (październik 2026). Obok każdego wpisu — dowód w kodzie.
Priorytet = (wpływ + ryzyko) × (6 − nakład), skale 1–5 (5 = największy); sortowanie malejąco.

## Metoda

| Pomiar | Wynik |
| --- | --- |
| `grep -rn "TODO\|FIXME\|XXX\|HACK" src scripts tests` | 0 trafień — długi wynikają z analizy struktury, nie ze znaczników |
| Rozmiary plików (`wc -l`) | największe: `src/styles.css` 2190, `src/ui/noteQuiz.css` 1368, `src/ui/calibration.css` 1343, `src/ui/screens/CalibrationScreen.tsx` 1273, `src/audio/PitchDetector.ts` 1213, `src/ui/PlayerView.tsx` 1178, `src/ui/screens/NoteQuizScreen.tsx` 954 |
| Testy (`tests/*.test.ts`) | 41 plików; pokryta logika: nuty/utwory, silnik, detektor, diag, gry, generator, postępy, kopia v2, plan krok po kroku, plan dnia, import MIDI/transkrypcja, konwerter LilyPond, wersjonowanie i migracje sklepów; **niepokryte**: `src/router.ts`, `src/input/InputHub.ts`, `src/audio/AudioEngine.ts`, komponenty UI (te ostatnie częściowo przez smoke) |
| CI / smoke | `.github/workflows/ci.yml` (typy, testy, build, smoke) i `npm run smoke` (`scripts/smoke.mjs`) |

## Tabela długu i pomysłów

| # | Kategoria | Problem (dowód w kodzie) | Wpływ | Ryzyko | Nakład | Priorytet | Proponowane działanie |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | treści | Opisy lekcji (`intro`, `tips` w `src/data/curriculum*.ts`) podają konkretne dźwięki, takty i rytmy, ale nic ich nie sprawdza z nutami — w torze IV z wersji 0.2 trzeba było poprawić ok. 50 zdań (np. „B4” zamiast H4, nieistniejące „trio”, szesnastki zamiast ósemek, ręce zamienione w „Wesołym rolniku”) | 4 | 4 | 3 | **24** | Skrypt, który wypisuje każdą lekcję z jej nutami takt po takcie (polskie nazwy, długości) do przeglądu; test na nazwy dźwięków z opisu, których nie ma we fragmencie |
| 2 | architektura | **Zrobione (do wydania 0.3.0)** — `$v` w danych, migracje per sklep i rejestr kluczy (`src/store/schema.ts`, `src/store/registry.ts`); wcześniej `persistentStore` tylko dokładał pola do `initial` i cicho gubił dane przy zmianie typu | 4 | 4 | 3 | — | — (ADR-08 w `docs/architektura.md`) |
| 3 | testy | Zero testów `src/audio/AudioEngine.ts` (recover, watchdog 2500 ms, `attach`/`detach`), `src/input/InputHub.ts` (echo, MIDI, klawiatura) i `src/router.ts` (`direction`, `goUp`) — to logika, która psuła się na telefonie (patrz komentarze o Safari w kodzie) | 3 | 4 | 3 | **21** | Testy jednostkowe czystych części (kierunki routera, `markEcho`, `KEYMAP`) z atrapami `AudioContext`; reszta — w smoke/teście UI |
| 12 | silnik | **Zrobione (28.10.2026)** — import prawdziwego nagrania (MP4, 11 utworów): MP4, długie pliki, tempo, podwójne wykrycia, ciche scalanie, akordy jednej ręki, poziom i długości dźwięków; wyniki w `docs/ewaluacja.md` (T1–T7) | 4 | 3 | 3 | — | Zostaje: MP4 dłuższe niż 15 min tylko przez `npm run pack:recording` (w przeglądarce potrzebny byłby demultiplekser i WebCodecs) |
| 4 | kod | Duplikacja: identyczna mapa `HANDS = { p: 'R', l: 'L', obie: 'both' }` w `src/data/curriculumTracks.ts:17` i `src/data/drills.ts:27`; ad-hoc `choiceStore` w `src/ui/screens/TechniqueScreen.tsx:25` i `SightReadingScreen.tsx:16` (osobne klucze i typy dla tego samego wzorca) | 2 | 2 | 2 | **16** | Jeden `HANDS` w `src/data/lessonKit.ts` (obok `LessonDef`); wspólny helper `choiceStore(key, initial)` (patrz też punkt 2 — przy okazji migracji) |
| 5 | zależności | Cztery pakiety TF.js w `dependencies` (ok. 0,9 MB modelu + runtime) ładowane przy imporcie nagrania (`src/ui/ImportMidiDialog.tsx`); trzy paczki fontów `@fontsource` w głównym bundle | 2 | 2 | 2 | **16** | Bez pilnych działań; pilnować, by nowe ciężkie funkcje też szły przez `import()` (ADR-02 w `docs/architektura.md`); przy problemach z rozmiarem — fonty subsetować |
| 6 | kod | `src/ui/screens/CalibrationScreen.tsx` 1273 linii + `src/ui/calibration.css` 1343 — kalibracja jest tak duża jak cały silnik ćwiczeń; trudna do zmiany bez pełnego zrozumienia | 3 | 2 | 3 | **15** | Podział na kroki kalibracji (osobne komponenty) i wspólny arkusz; zrobić przy najbliższej zmianie tego ekranu |
| 7 | treści | Łuk `~` w zapisie (`src/music/notation.ts`) wiąże cały akord — nie da się w jednym głosie trzymać części akordu i powtarzać innego dźwięku; „Pastorałka” potrzebuje do tego drugiego głosu lewej ręki | 2 | 2 | 3 | **12** | Łuk przy pojedynczej nucie akordu (`[F#3~ C4~ D4]e`) z testami parsera; do tego czasu drugi głos (`L: [..., ...]`) |
| 8 | kod | `src/ui/PlayerView.tsx` 1178 linii: stan ćwiczenia, canvas, sterowanie, pauza, podpowiedzi `setExpected`, przesunięcie zegara po odtworzeniu kontekstu audio, podsumowanie — kilka odpowiedzialności w jednym komponencie | 3 | 3 | 4 | **12** | Rozważać przy każdej większej zmianie odtwarzacza; osobne: hook stanu ćwiczenia, warstwa canvas (`src/ui/render/*`), panel sterowania |
| 9 | kod | Arkusze CSS: `src/styles.css` 2190 linii + arkusze ekranów, z tego 4 ponad 1200 linii (`noteQuiz.css`, `calibration.css`, `stats.css`, `earTraining.css`) — reguły per ekran rosną bez podziału na części | 2 | 2 | 3 | **12** | Przy nowych ekranach trzymać się wzorca „osobny arkusz + prefiks klasy” (`wn-`, `kp-`); rozważyć wydzielenie powtórzonych wzorców kart do kitu |
| 10 | architektura | Import nagrań liczy TF.js w wątku głównym (brak workera w `src/audio/transcribe/`) — długie nagranie blokuje interfejs | 3 | 2 | 4 | **10** | Przenieść inferencję do workera, gdy import stanie się częsty albo nagrania dłuższe niż kilka minut; Web Audio (dekodowanie) może zostać na miejscu |
| 11 | treści | `sliceSong` przycina widełki do fragmentu i gubi ich cel (`src/music/slice.ts`, `sliceMarks`): „Posłuchaj” i „Pokaz” we fragmencie, który przecina crescendo, grają je o ok. 0,1 siły ciszej/głośniej niż w całym utworze (review glm-free, run `20261022-102340-glm-free-review-7699`); ocena gry tego nie dotyczy | 1 | 1 | 3 | **6** | Przy wycinaniu zapisać w przyciętych widełkach pierwotny przebieg (początek, koniec, siła startowa i docelowa) i liczyć z niego w `playbackNotes` |

## Detektor dźwięku: przegląd 23.10.2026

12 niezależnych przeglądów (DeepSeek V4.1 Flash, każdy jeden obszar: transjenty, wysokość, alikwoty, szum, polifonia,
repetycje, metronom, wydajność, kalibracja, kod, ewaluacja, przeglądarka), runy `20261023-1859*-deepseek-proposal-*`
i wznowienia `20261023-192015-*`. Tu tylko uwagi sprawdzone w kodzie; „sonda” = pomiar peera na syntetyku albo nagraniu,
niepowtórzony. Ta sama skala priorytetu co wyżej.

| # | Obszar | Problem (dowód w kodzie) | Wpływ | Ryzyko | Nakład | Priorytet | Proponowane działanie |
| --- | --- | --- | --- | --- | --- | --- | --- |
| D1 | worker | `onAudio` z portu workletu jest poza `try/catch` (`src/audio/detector.worker.ts:75`), a `AudioEngine` przy `worker.onerror` tylko zapisuje znacznik (`src/audio/AudioEngine.ts:450`) i dalej używa martwego workera — „Słucham”, ale żadnych nut do przeładowania strony | 4 | 4 | 2 | **32** | `try/catch` wokół `onAudio` (`error` + `fresh()`); supervisor: `terminate`, nowy worker i nowy `AudioWorkletNode` na tym samym strumieniu, limit restartów |
| D2 | worker | `fresh()` nie zeruje `lastPost` (`detector.worker.ts:10`, `:20-26`); po `dropContext` zegar nowego kontekstu startuje od zera, więc ramki bez zdarzeń są pomijane (`:50-51`), watchdog po 2,5 s widzi „stall” i restartuje w pętli | 3 | 3 | 1 | **30** | Zerować `lastPost` w `fresh()` i przy zmianie `latency` |
| D3 | przeglądarka | `check()` kończy się przy `track.muted` (`AudioEngine.ts:422`): gdy iOS po przerwaniu (połączenie, Siri, zmiana trasy) nie wyśle `unmute`, mikrofon wisi do końca ćwiczenia | 3 | 3 | 2 | **24** | `mutedAt`; po ~5 s wyciszenia przy widocznej stronie jedno `recover('muted')`, potem `waitForGesture` |
| D4 | ewaluacja | `tests/eval/*.eval.ts` nie mają ani jednego `expect` — eval jest raportem i bez MAESTRO przechodzi na zielono; `baseline.eval.ts:22` liczy z polifonią 10, aplikacja 6; zmiany 0,1–0,5 p.p. w tabelach `docs/ewaluacja.md` mieszczą się w szumie (ok. ±1,2 p.p. przy 4256 nutach i 10 utworach) | 3 | 3 | 2 | **24** | Złote liczby z tolerancją per fragment, brak danych = błąd (z flagą obejścia), w raporcie SHA i `TUNE`; zmiana `DEFAULT_TUNING` tylko z przedziałem ufności |
| D5 | detektor | `reset()` czyści tylko `tracks` (`src/audio/PitchDetector.ts:494`), zostają `onsetMarks`, historie fluxu, `lingering`, `strikeSince`; komunikatu `reset` z `protocol.ts:9` `AudioEngine` nigdy nie wysyła, kalibracja nie resetuje detektora między krokami | 2 | 2 | 1 | **20** | Pełny reset stanu strumienia (bez modeli i konfiguracji); `AudioEngine.resetDetector()` na początku każdego kroku kalibracji |
| D6 | zakres | `maxMidi = 96` (`PitchDetector.ts:430`): C#7–C8 niewykrywalne — 50 z 4256 nut testu MAESTRO (1,2%, sonda); „nuty-widma” w `practice.eval.ts` sięgają 105, więc ich odsetek jest zaniżony | 3 | 2 | 2 | **20** | `maxMidi` 108 z testami C7–C8 (support `min(2, n)`, bo C8 ma w paśmie jeden alikwot); poprawić metrykę widm |
| D7 | polifonia | `maxPolyphony = 6` (`PitchDetector.ts:431`), a 22% uderzeń w teście MAESTRO pada, gdy brzmi już ≥ 6 nut (MIDI + pedał, sonda); świeży atak może nie dostać miejsca obok wybrzmiewających głosów | 3 | 2 | 2 | **20** | Najpierw A/B `POLY=10` w `practice.eval.ts` (już obsługiwane) i czas na telefonie; potem budżet `max(6, brzmiące + do uderzenia)` z limitem |
| D8 | transjenty | Czułość zmienia tylko `snrMin`/`snrNeeded` (`PitchDetector.ts:813`, `:849`); progi transjentów (`:1413`, `:1463`) są stałe — kalibracja, która obniża czułość z powodu fałszywych zdarzeń w ciszy, nie rusza ich źródła | 2 | 2 | 1 | **20** | Skalować progi fluxu i pasm czułością (0,5 = bez zmian); test monotoniczności |
| D9 | metronom | Po 3 pomiarach okno kliknięcia to ±30 ms (`PitchDetector.ts:532-534`), `clickDelays` nigdy się nie czyści, a `setClickDelay` działa tylko bez pomiarów (`:508`) — zmiana trasy o > 30 ms (słuchawki, Bluetooth) na stałe zatrzymuje pomiar | 2 | 3 | 2 | **20** | Reakwizycja: po 2 nieusłyszanych kliknięciach szerokie okno, po 3 zgodnych znów wąskie; pomiary starsze niż ~15 s odrzucać |
| D10 | metronom | Worker przesuwa zdarzenia o ustawienie (`detector.worker.ts:45`), nie o zmierzone opóźnienie; `App.tsx:208-212` poprawia je dopiero po ≥ 8 parach i różnicy ≥ 20 ms, a każde `attach` zaczyna pomiar od nowa — dwa estymatory (detektor 9, `AudioEngine` 12 kliknięć) | 3 | 2 | 2 | **20** | Worker stosuje medianę z detektora po ≥ 5 pomiarach i rozrzucie ≤ 6 ms (ograniczona szybkość zmian); ustawienie zostaje fallbackiem |
| D11 | przeglądarka | `startMic` ma trzy `await` bez tokenu anulowania: `stopMic` w trakcie `getUserMedia` nie zapobiega włączeniu; błąd w `attach` nie zatrzymuje już przypisanego strumienia (dioda mikrofonu zostaje) | 3 | 3 | 3 | **18** | Licznik sesji sprawdzany po każdym `await`; `detach()` w `catch`; każdy krok `detach` we własnym `try` |
| D12 | repetycje | Ponowne uderzenie wymaga `age > 0,22 s` liczonego od `onFrame`, nie `onTime` (`PitchDetector.ts:1057`, `:1069`), transjentu > `onTime + 0,08` i `sal ≥ 1,35 × minimum z 10 ramek` (`:1142-1143`), które obejmuje już atak — `ownRise` nie jest nawet liczone. Sonda: 8/8 przy 0,25 s, 5/8 przy 0,2 s, 2–4/8 przy ≤ 0,125 s; w teście MAESTRO 14,6% repetycji < 220 ms; test `detector.test.ts:122` sprawdza tylko 0,4 s | 4 | 2 | 3 | **18** | Wiek od `onTime`, krótszy próg dla `strikes`, dowód ataku względem minimum sprzed transjentu zamiast progu `sal`; bramka ostrości ataku (skok w 2 z 3 alikwotów w widmie 21 ms) przeciw dudnieniom; testy 75–250 ms staccato i legato |
| D13 | alikwoty | Rodzic znika z reguł zaraz po `off`: `harmonicGuard` widzi tylko `detected` i `lingering` (0,35 s, bieżąca, nie szczytowa siła, `:841`, `:762`), `scoreVeto` pomija rodzica, który nie jest `on` (`:1105`), a „2 z 3 alikwotów” liczy też alikwoty rodzica (G4 = 3., 6., 9. alikwot C3). Sonda na nagraniu 22.10: G4 włączone 54 ms po `off` C3, w widmie tylko szereg C3. W wolnej grze `scoreVeto` w ogóle nie działa (`:1098`) | 3 | 3 | 3 | **18** | Zbiór „rodziców” z torów `on` i niedawno wyłączonych, z siłą szczytową wygasającą w czasie; support z alikwotów niewyjaśnionych przez rodzica; to samo w wolnej grze |
| D14 | pedał | `ExerciseEngine.expectedAt` (`src/engine/ExerciseEngine.ts:202-217`) liczy z `n.dur` i ignoruje pedał, choć `playbackNotes` już przedłuża nim nuty — po `dur` + 0,4 s nuta na pedale znika z `expected` i `protect` (w teście MAESTRO 27% nut pedał przedłuża o > 0,2 s, sonda) | 2 | 2 | 2 | **16** | `expectedAt` z czasów brzmienia z `playbackNotes`; nuta trzymana według nut nie wyłącza się „przez zanik” |
| D15 | kalibracja | `estimateA4` bierze medianę wszystkich ramek (`src/audio/calibration.ts:104-110`): 15 „próbek” to ok. 0,16 s jednej nuty, a jedna długo trzymana nuta ustawia A4 całego pianina; krok „Dźwięki” nie podaje detektorowi celu (`setExpected` tylko w kroku akordu) | 2 | 2 | 2 | **16** | Mediana per nuta, wymagane ≥ 3 różne nuty; w kroku „Dźwięki” `setExpected([cel], [cel])` z jednym potwierdzeniem bez podpowiedzi |
| D16 | transjenty | Detektor pasmowy (najodporniejszy na szum) działa tylko dla nut „do uderzenia” (`sensitiveOnset`, `PitchDetector.ts:936`); w wolnej grze (F1 52%, przy SNR 20 dB 32%) jest bezczynny | 3 | 2 | 3 | **15** | Jawny tryb `freePlay` (nie wnioskować z pustego `expected`); marka pasmowa tylko z maską pasm zgodną z alikwotami nuty i trwałym przyrostem |
| D17 | szum | Luz dla nut z nut nie działa na piki: `findPeaks` odcina przy `snrMin` 3,75, a próg `resSnr` dla oczekiwanych to 2,8 (`:813`, `:862`) — w pierwszej iteracji nigdy nie wiąże, bo słabszy pik już nie istnieje | 3 | 2 | 3 | **15** | Dla `strikes` szukać słabych pików (np. SNR 2–2,5) w oknach pierwszych 8 alikwotów, ważonych SNR; mierzyć widma |
| D18 | czas | Ponowne uderzenie emituje `off` o czasie ramki, a `on` o wcześniejszym czasie transjentu (`track`, `tryMasked`) — strumień zdarzeń nie jest monotoniczny | 1 | 2 | 1 | **15** | `off` tuż przed czasem nowego `on`; asercja w testach |
| D19 | przeglądarka | Fallback ScriptProcessor stempluje paczkę `e.playbackTime` (`AudioEngine.ts:486`) — czas wyjścia, nie przechwycenia (worklet używa `currentTime`) | 1 | 2 | 1 | **15** | `ctx.currentTime − długość bufora / sampleRate` |
| D20 | kalibracja | Syntezator ma A4 = 440 na sztywno (`src/audio/Synth.ts:59`) — po kalibracji (np. FP-10 +30 c) „Posłuchaj” i pokaz grają w innym stroju niż pianino | 2 | 1 | 1 | **15** | `PianoSynth.setA4` z `AudioEngine.configure` (decyzja produktowa); częstotliwości kliknięć bez zmian |
| D21 | okna | `evaluate` zwraca, z którego widma pochodzi ocena, ale nikt tego nie używa (`:859`, `:885`); `noteRise`/`pickOnset` biorą długie okno poniżej C5 (72), `windowAge`/`finePitch` poniżej C4 (60) — dla C4–B4 ocena i czas mogą pochodzić z różnych okien | 2 | 2 | 3 | **12** | Okno zwycięskie zapisane w torze i używane w całej ścieżce decyzji |
| D22 | alikwoty | `protect` chroni tylko ton podstawowy oczekiwanych (`:726-731`): odejmowanie basu zjada 2.–3. alikwot górnej nuty z nut, a przy C4 + C5 w nutach chroniony f0 C5 (= 2. alikwot C4) zostaje i C5 się zalicza, choć zagrano tylko C4 (sonda) | 2 | 2 | 3 | **12** | Chronić 1.–3. alikwot nut z nut, ale nie f0 będący alikwotem innej, już wykrytej nuty z nut; mierzyć widma i trafienia |
| D23 | szum | Minimum mocy rośnie najwyżej 2 dB/s (`:177-183`): po wzroście szumu (wentylator) podłoga jest zaniżona przez sekundy; progi fluxu z mediany ostatnich 0,5 s rosną w gęstych fragmentach | 2 | 2 | 3 | **12** | Percentyl z okna 1,5–2 s z pominięciem ramek z transjentem; progi z dwóch skal czasu |
| D24 | metronom | Maska kliknięcia ±2% wokół 1175/1760 Hz (`:552-561`) zabiera D6 ton podstawowy i 3. alikwot, A6 ton podstawowy — nuta na beat znika; maska działa też dla niesłyszanych kliknięć (słuchawki) przez ~1,7 s | 1 | 2 | 2 | **12** | Maskować tylko kliknięcia usłyszane; dla nut w masce oceniać z alikwotów poza nią |
| D25 | ewaluacja | Eval podaje podpowiedź synchronicznie, aplikacja przez `postMessage` (`strikeSince` = czas ostatniej ramki, `:486-492`); testy jednostkowe tylko 48 kHz | 2 | 2 | 3 | **12** | Opcjonalny znacznik czasu w `expected`; test niezmienniczości 44,1/48 kHz i rozmiaru paczek |
| D26 | wydajność | Worker przetwarza każdą paczkę, a resynchronizacja `base` przy > 50 ms ukrywa narastanie kolejki; watchdog widzi tylko brak ramek przez 2,5 s; diag nie ma czasu przetwarzania ani opóźnienia kolejki | 2 | 2 | 3 | **12** | Stały punkt odniesienia i `lagMs` w diag; przy dużym opóźnieniu tryb tańszy (bez długiego okna) |
| D27 | bas | Długie okno daje 149 c/prążek dla C2; `minMidi = 28` i `fMin` 38 Hz wycinają C1–E♭1, które są w Preludium c-moll op. 28 nr 20 (`src/data/library/classical.ts:286-288`); `present`/support liczone z pierwszych 6/3 alikwotów, prawie w całości pod filtrem telefonu (~180 Hz) | 3 | 2 | 4 | **10** | Trzecie okno ~340 ms tylko poniżej G#2; support z alikwotów powyżej ~180 Hz; transjent 30–120 Hz |
| D28 | transjenty | Pasma „1/3 oktawy” (`:444-455`): przy 48 kHz pierwsze ~9 pasm ma po 2 prążki (stałe 94 Hz), ostatnia granica ~4,03 kHz zamiast 5 kHz | 1 | 1 | 1 | **10** | Jawny plan pasm w Hz z testem pokrycia; po zmianie przestroić `bandK`/`bandMin` |
| D29 | model | `noteRise` (`:1355`) i `lowerStrike` liczą alikwoty jako k·f0 bez nieharmoniczności, `match`/`finePitch` z nią; B to jedna krzywa, a pomocnicze syntezatory testów mają inne B | 1 | 1 | 2 | **8** | Jedna funkcja częstotliwości alikwotu dla wszystkich ścieżek |
| D30 | wydajność | W każdej iteracji wyboru dźwięków `evaluate` liczy wszystkie 69 modeli, zanim odrzuci je progiem `firstSal`; odejmowanie tylko zmniejsza piki, więc ocena modelu w ramce nie rośnie — prototyp peera: 18–21% szybciej w gęstym sygnale, te same zdarzenia | 1 | 1 | 2 | **8** | Pomijać modele, które w poprzedniej iteracji były poniżej progu; test „pełny = przycięty” |
| D31 | wydajność | Worklet alokuje nowy `Float32Array(512)` przy każdej paczce (`src/audio/mic-processor.js:29`, ~94/s w wątku audio); detektor kopiuje i sortuje historie fluxu co ramkę (`[...hist].sort`, `slice` pasm) | 1 | 1 | 2 | **8** | Pula buforów oddawanych przez worker; bufory historii bez alokacji |
| D32 | kod | Większość progów jest poza `Tuning` (`scoreOf`, `snrMin`, restrike, `tryMasked`, `detectOnset`); worker nie przekazuje `tuning`, `DiagInit` nie zapisuje konfiguracji — nagrania nie da się odtworzyć z progami z żywej sesji; reguły czytają ukryty stan `noteOnset`/`sensitiveOnset` ustawiany przez wcześniejsze wywołania | 2 | 2 | 4 | **8** | Jedna konfiguracja z walidacją i hashem w diag; jawny kontekst transjentu w argumentach; potem podział `PitchDetector.ts` (1507 linii) na widmo, transjenty, kliknięcia, dopasowanie i śledzenie |

Odrzucone przy weryfikacji: fałszywy transjent w pierwszej ramce po starcie (zerowy `prevOnsetMag` daje duży flux, ale
próg z mediany historii i warunek `flux > last` go blokują); zamiana `Math.min` na `Math.max` w `pickOnset` (`min`
celowo poszerza okno nut „do uderzenia”, `max` zawęziłby domyślne); „mikrofon włączony w trakcie dźwięku ucina
pierwsze nuty” (minimum mocy spada od razu, gdy dźwięk wybrzmi).

### Stan po wdrożeniu (24.10.2026)

Każda zmiana detektora z A/B na zbiorze walidacyjnym MAESTRO (3 warunki, jitter gracza 50 ms, nuty-widma i niezagrane
powtórzenia) i na nagraniach z telefonu; liczby w `docs/ewaluacja.md` („Przegląd D1–D32”). J = trafienia na czas − zaliczone za wcześnie − błędy − zaliczone
nuty-widma − zaliczone niezagrane powtórzenia. Razem, względem stanu sprzed przeglądu: ćwiczenie J 15 898 → 20 170
(trafienia na czas 21 418 → 24 512, zaliczone za wcześnie 3785 → 2618), telefon w tempie 846 → 883 zaliczeń, za wcześnie
505 → 393, błędy 237 → 224, wolna gra F1 33,1 → 35,0 %. Gorzej: telefon „czekaj” 232 → 224 zaliczeń (jedno nagranie,
punkt 3 planu) i zaliczone nuty-widma 804 → 906 (D17).

| # | Stan |
| --- | --- |
| D1 | zrobione: `try/catch` w workerze, nowy worker na tym samym strumieniu, po 3 restartach błąd (test) |
| D2 | zrobione: `lastPost` zerowane w `fresh()` |
| D3 | zrobione: po 5 s wyciszenia jedna próba z nowym strumieniem, potem czekanie na dotknięcie (test) |
| D4 | zrobione: złote liczby z tolerancją (`tests/eval/golden.json`, `EVAL_UPDATE=1`), ta sama polifonia w eval i aplikacji |
| D5 | zrobione: `reset()` działa jak świeży detektor (test), kreator resetuje go przed każdym krokiem |
| D6 | zrobione: `maxMidi` 108 |
| D7 | zrobione: budżet wyboru do 10 głosów, gdy tyle brzmi i ma być uderzonych |
| D8 | zrobione: czułość mnoży progi obu zegarów transjentów (`onsetSens`, 0,5 bez zmian), test monotoniczności |
| D9 | zrobione: po 2 niesłyszanych kliknięciach szerokie okno, 3 zgodne pomiary zastępują stare, pomiary starsze niż 15 s odpadają (test zmiany trasy) |
| D10 | zrobione: worker stosuje zmierzone opóźnienie, płynnie i po nowym detektorze (test) |
| D11 | zrobione: licznik sesji w `startMic`, strumień zatrzymywany przy błędzie podłączenia (testy) |
| D12 | zrobione: odstęp od `onTime`, nadwyżka ponad trend wybrzmiewania (`restrikeExcess`), przy kliknięciu metronomu na każdej ścieżce; testy powtórzeń 100–250 ms (staccato, legato, synteza i FP-10) i niezagranego powtórzenia przy kliknięciu |
| D13 | zrobione: rodzice z siłą szczytową wygasającą w czasie (wolna gra spadła do F1 28,6 %); w grze swobodnej wsparcie bez reguły rodzica (→ 32,9 %) |
| D14 | częściowo: pedał (CC 64 z MIDI w ewaluacji) tylko w `scoreExplains` (−9 błędów); w podpowiedziach dla detektora był stratny (J −16) — wycofany |
| D15 | zrobione: mediana każdego dźwięku, co najmniej 3 dźwięki, rozrzut stroju; krok „Dźwięki” podaje cel detektorowi |
| D16 | częściowo: jawny tryb `freePlay` (ekran wolnej gry, nagranie diag, odtwarzanie) i dwie skale progu ostrego zegara tylko w nim (F1 → 35,0 %); marki pasmowe w grze swobodnej — do zrobienia |
| D17 | zrobione: słabe piki (0,6 × próg SNR, 3 pierwsze alikwoty) dla nut do uderzenia, bez nut puszczonych < 1,5 s temu — trafienia na czas +2034, telefon +32 zaliczeń i −17 błędów; koszt: zaliczone nuty-widma 18 → 25 % (próg `weakSnr`) |
| D18 | zrobione: `off` przed `on` ponownego uderzenia, strumień zdarzeń sprawdzany w testach |
| D19 | zrobione: ScriptProcessor stempluje czas przechwycenia (test) |
| D20 | zrobione: syntezator gra w stroju z kalibracji (test) |
| D21 | zmierzone, bez zmiany: okno średnie także poniżej C4 — J −113 (za wcześnie +134), okno zapisane w torze — J −252 |
| D22 | zrobione inaczej: dowód z wzmocnienia wspólnych alikwotów (`sharedEvidence`, AUC 0,83 dla oktawy przeciw pojedynczemu dźwiękowi) w ochronie i w `harmonicGuard` — J +559, zaliczone oktawy-widma 45 → 38 %; ochrona 2.–3. alikwotu nic nie dała |
| D23 | zmierzone: skok szumu szerokopasmowego nie daje fałszywych dźwięków; szybka podłoga dla stałych tonów kosztowała trafienia (J −30…−149) — bez zmiany; dwie skale progu — tylko w grze swobodnej (D16) |
| D24 | zrobione: maska i flaga transjentu tylko dla kliknięć, które mikrofon słyszy; ton podstawowy w masce nie zeruje oceny; pomiar kliknięcia odrzuca atak z 2. alikwotem (fala prostokątna go nie ma) — test słuchawek |
| D25 | zrobione: podpowiedź z chwilą z nut (`timed`, kolejka w workerze, pozycja w paczce — test), test 44,1/48 kHz |
| D26 | zrobione: spóźnienie i obciążenie workera w diagnostyce, tryb oszczędny, porzucanie zaległości (test) |
| D27 | zrobione inaczej (28.10): zakres od A0; dźwięk z nut poniżej A3 bez tonu podstawowego wystarcza z szeregiem alikwotów 2.–10. (z nieparzystym 5. albo 7., niewyjaśnionych przez inne dźwięki), słabe piki w 12 pierwszych alikwotach — J +262, telefon + pogłos: C1 65 → 98, C2 646 → 737 (`docs/ewaluacja.md`, „Bas, silnik ćwiczeń…”); trzecie okno nie było potrzebne do tego kroku |
| D28 | zrobione: plan pasm w Hz (`BAND_EDGES_HZ`), test pokrycia przy 44,1 i 48 kHz |
| D29 | zrobione: jedna `partialFreq`; test nieharmoniczności ×0,5, ×1, ×2 |
| D30 | zrobione: przycinanie modeli w ramce, wynik bit w bit (test) |
| D31 | zrobione: pula buforów workletu, historie bez alokacji |
| D32 | zrobione: progi w `Tuning` z odciskiem, worker i nagranie diagnostyczne przenoszą progi |

Stan punktów z 24.10 (28.10.2026): bas — zrobione (D27); gra swobodna — oktawa uderzona razem z niższą nutą z dowodem
wzmocnienia ma niższy próg (F1 +0,4 p.p.), marki pasmowe nadal do zrobienia; tryb „czekaj” — silnik pomija brakującą nutę
akordu, gdy gra się dalej, i ma `skip`; stały ton tła — zmierzony (wariant „brum i wentylator”, J −377, strata w basie),
dwie próby bez zysku; legato na syntezatorze — bez zmian.

Dalej, w kolejności:

1. **Powtórzenia brzmiącej nuty.** Z 1151 nut, które detektor włączył, a silnik nie zaliczył (czyste, walidacja), większość
   ma najbliższe włączenie 0,1–0,5 s przed nutą — to poprzednie uderzenie tej samej nuty, a nowe nie zostało uznane
   (`restruckAt`). W gęstych fragmentach chybia 29 % powtórzeń wobec 22 % reszty.
2. **Stały ton tła:** odjąć widmo tonu tła (prążki o płaskiej dolnej obwiedni) od amplitud przed szukaniem pików, zamiast
   podnosić próg szumu — dziś brum zasłania alikwoty basu w paśmie 100–400 Hz.
3. **Bas C1–H1** (41 % na czystym, 19 % przez telefon) i gra swobodna basu (szereg bez nut nic nie dał — potrzebny dowód
   nieparzystych alikwotów silniejszy niż próg).
4. **Ciche nuty** (siła < 40: 48 % chybionych) i gęste akordy (≥ 5 dźwięków: 30 %).
5. **`weakSnr`** — decyzja produktowa: 0,5 daje J +103, ale +97 zaliczonych nut-widm.

## Przegląd aplikacji 28.10.2026

12 niezależnych przeglądów (DeepSeek V4.1 Flash przez `agents-coop`, runy `20261028-0040*-deepseek-*`): pierwsze
uruchomienie, ekran ćwiczenia, ścieżka nauki, gry, dostępność, treści lekcji, migracje sklepów, testy, diagnostyka, PWA
i wydajność, kierunek rozwoju, silnik oceny. Każde twierdzenie wdrażane było sprawdzone w kodzie (część przez agentów
w worktree, każdy diff przejrzany i przetestowany przed scaleniem). Statusy:

| Obszar | Zrobione | Zostaje |
| --- | --- | --- |
| silnik oceny | echo i alikwot nie zaliczają przyszłej nuty, późna nuta poza oknem to tylko pominięcie, unisono obu rąk, „czekaj”: pominięcie niesłyszanej nuty akordu i `skip`/`stuckFor`, skuteczność z niezagranymi nutami, czas bez pauz (J +1476) | — |
| diagnostyka | uczciwe teksty i przełącznik w onboardingu, wysyłka także bez zdarzeń przy sygnale, kolejka po błędzie i offline, plik bez kopii w pamięci, serwer: walidacja `pnpl`, timeout, retencja 3 GB, testy automatu | nagrywanie od fazy gry (dziś od wejścia w ćwiczenie), identyfikator sesji w protokole, wolna gra |
| PWA | atomowa podmiana shella, start z pamięci bez czekania na sieć, `version.json` i toast „Nowa wersja” poza ćwiczeniem | kompresja na Pi (Tailscale Serve nie kompresuje: 1,1 MB ≈ 11 s przy 90 KB/s), leniwe ekrany z prefetch |
| sklepy | wersja `$v`, migracje per sklep, kopia `.rescue`, blokada zapisu nowszych danych, kopia zapasowa przez migracje, odporni słuchacze | pierwsza prawdziwa migracja przy zmianie schematu |
| plan dnia | powtórki po dniach (nieudana skraca, limit 60 dni), pozycje skalowane celem minut, tor tylko po zaliczeniu, poziom gry w ścieżce | kolejka powtórek, bieżący krok „Krok po kroku” w planie, zapis najsłabszych taktów na jutro, tempo w postępach |
| gry | poziom z planu, odsłuch poprawnej odpowiedzi, trening błędów, wynik słuchu po wyjściu, bramka ataków i cofanie w echu, poziomy trójdźwięków, czas wolnej gry | adaptacja trudności, gra rytmiczna na dotyk |
| dostępność | skip link, nazwy okien, fokus onboardingu, kontrast `--ink-3`, gwiazdki z konturem, cele 44 px na dotyku, tytuł karty, reduced motion | alternatywa tekstowa canvasu, 200 % tekstu; świadomie bez zmian: blokada orientacji, `user-scalable=no` (klawiatura na ekranie), barwa `--tomato` |
| treści | numery taktów fragmentów jak w całym utworze (`barOffset`), 4 poprawione opisy, test opisów (takty, dźwięki wysokiego ryzyka) | — |
| wejście i audio | echo przesuwane przy nowym zegarze, ramki po wyłączeniu mikrofonu odrzucane, odłączone MIDI zwalnia nuty, wyścig klawisz–kontekst, testy routera i odzyskiwania | test nawigacji w smoke |
| ekran ćwiczenia | werdykt wyniku z powodem i rozkładem ocen, pierwsza rada na ekranie, „Spróbuj wolniej” po porażce, próg kroku planu z wymaganych gwiazdek, pomoc mikrofonu w intro, „Nie słyszę” i „Pomiń” w trybie „czekaj”, „Zastosuj i zagraj od początku” po zmianach w pauzie, zapamiętana nauka nut → „Zagraj w tempie”, źródło wejścia do silnika | tryb „Z daleka” (duży HUD), pasek transportu z pętlą taktu, filtrowanie rad „wolniej” w kroku planu w Szczegółach, wykrywanie ciszy w trybie „w tempie” |
| wyniki i plan | takty w Szczegółach to przyciski z dużym opisem taktu i listą 3 najsłabszych, numery w gęstej siatce, podstawowe informacje dla krótkich ćwiczeń, karta kroku planu z najlepszym wynikiem i brakiem do progu | — |

Kierunek rozwoju (propozycja z przeglądu, do decyzji): domknąć pętlę ćwiczenia bez konta i backendu — odsłuch własnej próby
(MediaRecorder, test na iPhonie), pamięć trudnych taktów zasilająca plan następnego dnia, harmonogram repertuaru zamiast
pojedynczej powtórki, pakiet utworów rozrywkowych dla dorosłych. Nie robić: kont i synchronizacji (łamią offline-first),
akompaniamentu przez głośnik (mikrofon go słyszy), nowych etapów w środku ścieżki (id lekcji to klucze postępów).
Wydajność ćwiczenia: canvas rysowany 60 razy na sekundę także poza grą i pełne przerysowanie klawiatury, mikrofon zostaje
włączony po wyjściu z ćwiczenia.

## Gdy aplikacja urośnie — co zrewidować

| Sygnał | Co sprawdzić | Dlaczego |
| --- | --- | --- |
| > 100 utworów użytkownika / nagrań, albo sklepy powyżej ~200 kB | IndexedDB dla utworów (`pianople.usersongs.v1`) i nagrań zamiast localStorage | `persistentStore` zapisuje całość przy każdej zmianie; localStorage ma limit ~5 MB i nie przechowuje binariów; `appStorageBytes()` (`src/store/storage.ts`) pokazuje zużycie |
| Pierwsza zmiana istniejącego typu stanu | Wersjonowanie sklepów z migracjami (punkt 2) | Dziś zmiana schematu = cicha utrata danych przy wczytaniu |
| Nowy tor albo kilka nowych etapów | Przegląd opisów lekcji z nutami (punkt 1) | Opisy pisane z pamięci rozjeżdżają się z zapisem, a testy tego nie widzą |
| `PlayerView.tsx` > 1500 linii albo nowy tryb widoku | Podział na hook stanu + canvas + sterowanie (punkt 8) | Już dziś 1178 linii i kilka odpowiedzialności |
| Częste importy nagrań / narzekania na zamrożony interfejs | Worker dla importu MP3 (punkt 10) | TF.js blokuje wątek główny w trakcie inferencji |
| > 20 tras albo druga osoba w projekcie | Testy komponentów obok smoke | Smoke łapie błędy układu i konsoli, ale nie zachowanie ekranów |

## Zrobione (nie wracać)

| Temat | Gdzie |
| --- | --- |
| Ewaluacja detektora i importu na MAESTRO + renderach | `docs/ewaluacja.md`, `tests/eval/`, `npm run eval` |
| Odtwarzalne nagrania diagnostyczne (WAV + „pnpl”, replay offline) | `src/audio/diag.ts`, `tests/diag.test.ts` |
| Deterministyczne generatory ćwiczeń z id-opisem | `src/music/gen/*`, `src/data/drills.ts`, `tests/generators.test.ts` |
| Hosting z atomowymi wydaniami i 3 wersjami zapasowymi | `scripts/deploy.sh`, `docs/wydanie.md` |
| Opis architektury i punktów rozszerzeń | `docs/architektura.md` |
| CI: typy, testy, build i smoke przy każdym pushu | `.github/workflows/ci.yml` |
| Smoke test wszystkich tras w trzech rozmiarach okna (`data-fit="clip"` dla celowych ucięć) | `scripts/smoke.mjs`, `npm run smoke` |
| Ochrona danych: toast przy nieudanym zapisie, prośba o pamięć trwałą, stan pamięci w Ustawieniach | `src/App.tsx`, `src/store/storage.ts`, `src/ui/screens/SettingsScreen.tsx` |
| Pełna kopia zapasowa v2 (wszystkie sklepy, wybór części, import v1) | `src/store/backup.ts`, `tests/backup.test.ts` |
| Historia wydań i okno „Co nowego” | `src/data/changelog.ts`, `src/ui/WhatsNew.tsx`, `tests/changelog.test.ts` |
| Transkrypcje z Mutopia sprawdzone takt po takcie ze źródłem (po rozwinięciu powtórzeń); testy rozpiętości akordów i zgodności powtórzeń | `tests/library-classics2.test.ts` |
