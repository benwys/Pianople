# Architektura Pianople

Mapa warstw, kontrakty między nimi i punkty rozszerzeń — dla przyszłych zmian i osoby, która przejmie projekt.
Tabela wersji i plan prac: `docs/plan-0.2.md`; długi i pomysły: `docs/rozwoj.md`; procedura wydania: `docs/wydanie.md`.

## Stack i zasady

| Element | Jest w | Uwagi |
| --- | --- | --- |
| PWA bez backendu | `index.html`, `public/manifest.webmanifest` | dane tylko w przeglądarce (localStorage) |
| Vite 8 + React 19 + TS 7 (strict), Vitest 5 | `package.json`, `tsconfig.json` | build: `tsc --noEmit && vite build` |
| Stan | `src/store/store.ts` | `persistentStore(key, initial)`, klucze `pianople.*.v1` |
| Router | `src/router.ts` | hash (`#/sciezka`), `go()`, `goUp()`, View Transitions |
| Ekrany | `src/ui/screens/*` | wzorce: `Home.tsx` + `home.css`, `TrainingScreen.tsx` + `training.css`, `StatsScreen.tsx` + `stats.css` |
| Kit UI | `src/ui/kit/*` | TopBar, Seg, Stepper, Toggle, Switch, Knob, Tabs, Pager, PagerNav, useFitGrid, useFitLines, chunk, Sheet, Group, Empty, Mascot |
| Wygląd | `docs/design-system.md`, `src/styles.css` | „papier i tusz”, wymiary w rem, bez przewiwania |
| Dźwięk | `src/audio/*`, `src/input/InputHub.ts` | mikrofon → worker detektora → silnik → UI |
| Treści | `src/data/*`, `src/music/*` | biblioteka, tory nauki, generatory, zapis nut |
| Hosting | Raspberry Pi + Tailscale Serve | `npm run deploy` → `scripts/deploy.sh` |

## Warstwy i przepływ danych

```
mikrofon (getUserMedia — AudioEngine.startMic, src/audio/AudioEngine.ts)
   │ MediaStreamAudioSourceNode
   ▼
AudioWorklet  src/audio/mic-processor.js — paczki 512 próbek {samples, time}, stereo → mono
   │ MessageChannel (port1 → worklet, port2 → worker; AudioEngine.attach, src/audio/AudioEngine.ts:415)
   ▼
Web Worker  src/audio/detector.worker.ts
   ├── PitchDetector (src/audio/PitchDetector.ts): dwa okna widma (≈85/170 ms), sumowanie harmonicznych
   │     z modelem nieharmoniczności, śledzenie onset/offset; progi niższe dla dźwięków z `expected`/`strikes`
   └── DiagRecorder (src/audio/diag.ts) — na żądanie albo samo przy ćwiczeniu (src/ui/autoDiag.ts): WAV z blokiem „pnpl”
   │ FromWorker: `frame` (co ~30 ms i przy każdym zdarzeniu), `ready`, `error`, `diag`
   ▼
AudioEngine  src/audio/AudioEngine.ts — stan mikrofonu, strażnik napływu ramek (STALL_MS 2500),
   │        samo-wznawianie po przerwie (recover), syntezator (PianoSynth), nagranie diagnostyczne
   │ onFrame(FrameMessage)                                  │ synth.noteOn/noteOff
   ▼                                                       ▼
InputHub  src/input/InputHub.ts — mikrofon + USB-MIDI + klawiatura + klawiatura ekranowa
   │ subscribe(NoteInput), active(), markEcho()
   ▼
ExerciseEngine  src/engine/ExerciseEngine.ts — tryby „czekaj na mnie” (wait) i „w tempie” (tempo),
   │            ocena (perfect/good/ok), artefakty: marks, wrongLog, stepDoneAt/stepStartedAt
   │ audio.setExpected(e.expectedAt(now), e.strikesAt(now))  ← podpowiedzi wracają do workera
   ▼
UI  src/ui/PlayerView.tsx (canvas: src/ui/render/*) + src/ui/screens/* + src/store/* (postępy, ustawienia)
```

Ścieżki poboczne:

| Ścieżka | Pliki | Przepływ |
| --- | --- | --- |
| Import nagrań (MP3/WAV/…) | `src/ui/ImportMidiDialog.tsx` → `src/audio/transcribe/*` | `import()` (TensorFlow.js + Basic Pitch) ładowane dopiero przy imporcie; klasyfikator nut, rytm, ręce → `Song` |
| Sklepy | `src/store/*`, `src/data/userSongs.ts`, `src/games/*Store.ts` | `persistentStore` → localStorage; `onPersistError` zgłasza nieudany zapis |
| Aktualizacje | `public/sw.js`, `vite.config.ts` (plugin `pianople-precache`) | nawigacja network-first z limitem 3,5 s, `skipWaiting` — bez monitu, patrz ADR-01 |
| Hosting i diagnostyka | `scripts/deploy.sh`, `scripts/diag-server.py` | build → tar po ssh → `~/pianople/releases/<wydanie>`, atomowy `current`; nagrania na `/diag` |

## Kontrakty między warstwami

### Wiadomości workera (`src/audio/protocol.ts`)

| Wiadomość | Kto wysyła | Zawartość |
| --- | --- | --- |
| `ToWorker.init` | AudioEngine (`attach`) | `sampleRate`, `a4`, `sensitivity`, `latency`, `tuning?` (progi różne od domyślnych), `freePlay?`, `port?` (MessagePort workletu) |
| `ToWorker.audio` | AudioEngine (tylko zapasowy ScriptProcessor) | `samples: Float32Array`, `time` |
| `ToWorker.expected` | AudioEngine (`setExpected`) | `midis[]`, `strikes[]` — podpowiedzi score-informed; `at` (zegar AudioContext), `timed` — dla chwili z nut: worker stosuje ją, gdy dociera dźwięk zagrany w tej chwili |
| `ToWorker.config` | AudioEngine (`configure`, `setFreePlay`) | zmiana `a4`/`sensitivity`/`latency`/`freePlay` bez restartu; inne `tuning` — nowy detektor |
| `ToWorker.reset` | AudioEngine (`resetDetector`, kroki kalibracji) | nowy strumień: detektor zapomina, co usłyszał; ustawienia i podpowiedź zostają |
| `ToWorker.diag-start` / `diag-stop` | AudioEngine | nagranie diagnostyczne (`maxSeconds`); start tworzy świeży detektor |
| `ToWorker.click` | AudioEngine (słuchacz `PianoSynth.click`) | `when` (zegar AudioContext), `freq` — kliknięcie metronomu, zanim zabrzmi |
| `FromWorker.frame` | worker | `time` (zegar AudioContext, po kompensacji `latency`), `active[]`, `levelDb`, `events[]`, `pitch` |
| `FromWorker.ready` / `error` | worker | po `init` / przy błędzie |
| `FromWorker.diag` | worker | `capture` (meta) + `samples: Int16Array` — resztę meta dopisuje wątek główny |
| `FromWorker.click` | worker | `when`, `delay` — po ilu sekundach mikrofon usłyszał kliknięcie (`null` — nie usłyszał) |
| `FromWorker.latency` | worker | pewny pomiar opóźnienia z kliknięć (albo `null`) i kompensacja, którą worker właśnie stosuje |
| `FromWorker.stats` | worker | co ~1 s: spóźnienie analizy (ms), obciążenie (%), tryb oszczędny |

### Kliknięcia metronomu i opóźnienie

Mikrofon telefonu słyszy jego głośnik. `AudioEngine` przekazuje każde zaplanowane kliknięcie do workera
(`ToWorker.click`), a `PitchDetector.addClick()` pilnuje, żeby kliknięcie nie było uderzeniem ani dźwiękiem: transjenty
w oknie jego przyjścia są oznaczone, a alikwoty (fala prostokątna 1175/1760 Hz — nieparzyste wielokrotności) pomijane
w widmie. Przy okazji detektor mierzy przyjście (ostry transjent ze skokiem w prążku kliknięcia, bez podobnego skoku
w prążku podwojonej częstotliwości — fala prostokątna nie ma parzystych harmonicznych, struna ma; mediana ostatnich
9 pomiarów z 15 s) i zwraca je jako `FromWorker.click`. Po 2 niesłyszanych kliknięciach z rzędu (słuchawki, wyciszony
głośnik) maska i flaga transjentu przestają działać, a zmierzone opóźnienie jest szukane od nowa szerokim oknem
(Bluetooth, inne wyjście) — 3 zgodne pomiary zastępują stare. `AudioEngine.measuredLatency` (`latencyFromClicks`
w `src/audio/calibration.ts`) liczy z ostatnich 12 kliknięć opóźnienie głośnik → mikrofon — dokładnie tę kompensację,
której potrzebuje `latency`. `App.tsx` przestawia ustawienie, gdy pomiar jest pewny (≥ 8 zgodnych kliknięć) i różni się
o ≥ 20 ms; kreator kalibracji mierzy to samo w kroku „Rytm”.

### Podpowiedzi `setExpected` (score-informed)

`audio.setExpected(midis, strikes)` (`src/audio/AudioEngine.ts:162`) → `ToWorker.expected` → `PitchDetector.setExpected()`
(`src/audio/PitchDetector.ts:428`): oczekiwane dźwięki mają niższe progi, obce — wyższe. Dostawcy podpowiedzi:

| Ekran | Wzór |
| --- | --- |
| Ćwiczenie/utwór | `src/ui/PlayerView.tsx:570` — `audio.setExpected(e.expectedAt(now), e.strikesAt(now))`; czyszczenie `audio.setExpected([])` przy wyjściu (`:380`, `:703`) |
| Gry | `src/ui/screens/NoteQuizScreen.tsx:324`, `src/ui/screens/EarTrainingScreen.tsx:359` |
| Kalibracja | `src/ui/screens/CalibrationScreen.tsx:575` (akord) |

Kontrakt silnika (`src/engine/ExerciseEngine.ts`): `expectedAt(now)` = dźwięki, które mają brzmieć;
`strikesAt(now)` = dźwięki, które mają być uderzone właśnie teraz (w trybie czekania = `pending` bieżącego kroku).
Dla dźwięków „do uderzenia” detektor przyjmuje też słabe piki w oknach ich 3 pierwszych alikwotów (`weakSnr`).

Ekran wolnej gry ustawia `audio.setFreePlay(true)` (przy wyjściu `false`): bez nut detektor liczy wsparcie kandydata
także z pików na alikwotach brzmiących dźwięków (oktawa do brzmiącej nuty jest równie prawdopodobna jak jej alikwot)
i bierze próg ostrego zegara transjentów z dwóch skal czasu. Tryb przechodzi do nowego workera i do nagrania
diagnostycznego (`DiagInit.freePlay`, `DiagConfig.freePlay`), więc odtworzenie offline go powtarza.

### Zdarzenia wejścia (`src/input/InputHub.ts`)

```ts
interface NoteInput { type: 'on' | 'off'; midi: number; time: number; velocity: number; source: InputSource }
type InputSource = 'mic' | 'midi' | 'keyboard' | 'touch';
```

- `input.subscribe(cb)` — jedno zdarzenie dla wszystkich źródeł; `time` to zegar AudioContext (`audio.now()`).
- `input.press/release(midi, 'touch' | 'keyboard')` gra syntezatorem; mikrofon słyszy syntezator, więc
  `markEcho()` (~0,7 s) wycisza te same dźwięki z mikrofonu (`src/input/InputHub.ts:93`).
- `input.active()` — wszystko, co brzmi (podświetlenie klawiatury); `input.log` — ostatnie 400 zdarzeń (diagnostyka).

### Sklepy (`src/store/store.ts`)

`persistentStore<T>(key, initial)`: wczytuje `localStorage`, przy każdej zmianie zapisuje całość; `useStore(store)`
= `useSyncExternalStore`. Błąd zapisu → `onPersistError(cb)` (stan żyje wtedy do odświeżenia).

| Klucz | Plik | Zawartość |
| --- | --- | --- |
| `pianople.progress.v1` | `src/store/progress.ts` | postępy lekcji/utworów, `history` (1000 sesji), `daySeconds`, odznaki |
| `pianople.settings.v1` | `src/store/settings.ts` | ustawienia, `seenVersion`, `lastBackupAt` |
| `pianople.practice.v1` | `src/store/practice.ts` | sesje ćwiczeń wg utworu |
| `pianople.drills.v1` | `src/store/drills.ts` | wyniki ćwiczeń generowanych |
| `pianople.usersongs.v1` | `src/data/userSongs.ts` | utwory użytkownika (import MIDI) |
| `pianople.ear.v1` / `pianople.notequiz.v1` | `src/games/earTrainingStore.ts`, `src/games/noteQuizStore.ts` | rekordy gier |
| `pianople.technique.v1` / `pianople.sight.v1` | `src/ui/screens/TechniqueScreen.tsx:25`, `SightReadingScreen.tsx:16` | ostatnie wybory ekranów treningu |

Kopia zapasowa (ekran Postępy → Kopia, `src/ui/screens/StatsScreen.tsx`): dziś tylko `Progress`
(`exportProgress`/`parseProgressBackup`, `PROGRESS_BACKUP_VERSION = 1` w `src/store/progress.ts:272`).
Pozostałe sklepy w kopii nie są — pełna kopia v2 jest w planie (`docs/plan-0.2.md`).

### Service worker i aktualizacje

| Element | Wartość | Plik |
| --- | --- | --- |
| Cache | `pianople-v5` (inne skasowane przy aktywacji) | `public/sw.js` |
| Lista plików | `precache.json` z pluginu `pianople-precache` (`eager` = wszystkie `assets/*` poza `.woff`, `lazy` = chunki z `import()`) | `vite.config.ts` |
| Nawigacja | network-first z limitem `NAV_TIMEOUT_MS = 3500`, zapas z cache kluczem `./` | `public/sw.js` |
| Aktualizacja | `skipWaiting` + `clients.claim` — nowa wersja od pierwszego uruchomienia z siecią, bez monitu | `public/sw.js` |

Rejestracja: `src/main.tsx` (tylko w produkcji). Skutki dla kodu — patrz ADR-01 i ADR-02.

### Hosting i wydania

| Element | Szczegóły |
| --- | --- |
| Serwer | Raspberry Pi (`bw@rp4`), `~/pianople/current`, HTTPS w tailnecie (Tailscale Serve) |
| Wdrożenie | `npm run deploy` → `scripts/deploy.sh`: build, `tar` przez ssh do `~/pianople/releases/<czas>-<git describe>`, atomowe przełączenie dowiązania `current` (`current.tmp` + `mv -T`), zostają 3 ostatnie wydania |
| Łącze | ok. 90 KB/s — dlatego `eager`/`lazy` w precache i zakaz leniwych ekranów podstawowych (ADR-02) |
| Diagnostyka | `scripts/diag-server.py` (127.0.0.1:8787, ścieżka `/diag` w Tailscale Serve) → `~/pianople-diag/inbox`; opis w `docs/ewaluacja.md` |

## Punkty rozszerzeń

### Nowy utwór w bibliotece

1. Nowy plik `src/data/library/<nazwa>.ts` eksportujący tablicę `SongDef[]` (wzór: `src/data/library/folk.ts`).
   Nie edytuj `src/data/songs.ts` — tablicę rejestruje właściciel projektu w `SONGS` (`src/data/songs.ts:496`).
2. Pola obowiązkowe: `id`, `title`, `composer`, `level` (1–5), `category`, `bpm`, `timeSig`, `keySig`, `keyName`,
   `R`/`L` w składni `src/music/notation.ts` (`E4q@3 D4e. | [C3 E3 G3]h.@5,3,1 | rq C4h~ C4q`); nazwy dźwięków
   polskie (H = B, B = B♭). Numeracja taktów z przedtaktem: takt 0 (`src/music/bars.ts`).
3. `source: { ref, license, changes? }` (`SongSource` w `src/music/types.ts`) — pochodzenie zapisu jest wymagane.
4. Test jak `tests/library-folk.test.ts`: tablica się parsuje bez błędów (`parseSong`), `buildSong()` daje nuty
   w sensownym zakresie, id unikalne.

### Nowy etap / tor nauki

1. Lekcje i etapy: `LessonDef`, `StageDef`, `TrackDef`, `ex()` (ćwiczenie na miejscu) i `excerpt()` (fragment utworu
   z biblioteki) w `src/data/lessonKit.ts`; wzory: `src/data/curriculum.ts` (tor I), `curriculumTracks.ts` (II–IV).
2. Etapy dopisz do tablicy w swoim pliku i podłącz w `TRACKS` (`src/data/curriculum.ts:663`) — `STAGES`, `findLesson`,
   `nextLesson` i odblokowywanie wynikają z kolejności. Nowe etapy tylko na końcu numeracji: postępy są zapisane pod id
   lekcji (`s19-2`), więc wstawienie etapu w środek przesunęłoby numery i zgubiło wyniki.
3. Lekcja odwołuje się do utworu po id (`getSongDef(id)`) albo ma własne `ex()`; pola `hands`, `mode`
   ('wait' | 'tempo'), `view` ('falling' | 'staff'), `tempo`, `labels` ustawiają startowe opcje odtwarzacza.
4. Test jak `tests/curriculum-tracks.test.ts`: każda lekcja rozwiązuje się do `SongDef`, etapy mają unikalne id,
   numery etapów są spójne, a dawne id lekcji są początkiem nowej listy.
5. Opisy lekcji (`intro`, `tips`) sprawdź z nutami fragmentu takt po takcie — testy tego nie widzą (`docs/rozwoj.md`, punkt 1).

### Nowy generator ćwiczeń

1. Czysta funkcja w `src/music/gen/<nazwa>.ts` zwracająca `SongDef` (wzór: `technique.ts`, `sightReading.ts`,
   `rhythm.ts`); zapis przez `src/music/gen/write.ts` (`Ev`, `writeVoice`, `durToken`), losowanie deterministyczne:
   `mulberry32(hashSeed(id))` z `src/music/gen/rng.ts` — to samo id ⇒ to samo ćwiczenie.
2. Identyfikator w pełni opisuje ćwiczenie i ma parser (`parseXId`) — jak `t-…`, `v-…`, `r-…` w `src/data/drills.ts`.
3. Rejestracja rodziny w `src/data/drills.ts`: `DrillFamily`, `drillFamily()`, `build()` (badge, tekst, wskazówki,
   `parent` dla „Wstecz”, `next`); ekran startowy rodziny w `src/ui/screens/TrainingScreen.tsx`, wejście trasą
   `/cwiczenie/<id>` (`src/ui/screens/DrillScreen.tsx`).
4. Test jak `tests/generators.test.ts`: determinizm, poprawny zapis, grywalność przez `ExerciseEngine`.

### Nowa gra

1. Logika (czyste funkcje) w `src/games/<gra>.ts` + test `tests/<gra>.test.ts`.
2. Stan/rekordy: `src/games/<gra>Store.ts` przez `persistentStore` — patrz „Nowy sklep”.
3. Ekran `src/ui/screens/<Gra>Screen.tsx` + własny arkusz CSS; trasa w `src/App.tsx` (`Screen`, case `trening`),
   karta na ekranie Trening (`Game` w `src/ui/screens/TrainingScreen.tsx`).
4. Jeśli gra korzysta z mikrofonu: `input.subscribe()` + `audio.setExpected()` (wzór `NoteQuizScreen.tsx:324`),
   sprzątanie `audio.setExpected([])` w cleanup.

### Nowy sklep (klucz, wersja, kopia zapasowa)

1. Klucz `pianople.<nazwa>.v1` (małe litery, bez kropek w `<nazwa>`), typ stanu w osobnym module,
   `persistentStore<T>('pianople.<nazwa>.v1', initial)`; odczyt w komponentach przez `useStore(store)`.
2. Wersjonowanie: sufiks `.v1` jest częścią klucza; dziś `persistentStore` tylko dokłada pola do `initial`
   (brak migracji — patrz `docs/rozwoj.md`, „wersjonowanie sklepów z migracjami”).
3. Kopia zapasowa: obecny eksport obejmuje tylko `Progress` (`src/store/progress.ts`) — nowy sklep trzeba dopisać
   do pełnej kopii v2 (`docs/plan-0.2.md`) i do testów `tests/progress.test.ts` (wzór walidacji `parseProgressBackup`).
4. Nie zapomnij o limicie localStorage i błędzie zapisu: `onPersistError` (`src/store/store.ts:22`).

### Nowy ekran

1. Trasa: case w `Screen` (`src/App.tsx`), kolejność w `ORDER` (`src/router.ts`) — decyduje o kierunku animacji
   i „wstecz”; ekran z szyną = wpis w `RAIL` + `hasRail()` (`src/App.tsx`); „Wstecz” przez `goUp(parent)`.
2. Komponent w `src/ui/screens/<Ekran>Screen.tsx` + `<ekran>.css` importowany w komponencie (po globalnym
   `src/styles.css`, żeby go nadpisywać).
3. Zasada „bez przewijania”: `Pager` + `PagerNav` + `useFitGrid` + `chunk`, `Tabs`, ucinanie (`.clamp-2`/`.clamp-3`,
   ellipsis), chowanie opisów w `@media (max-height: 430px)`; kontenery mają `min-height: 0; min-width: 0`.
4. Interakcje tylko z kitu (`.btn` + modyfikatory, `Seg`, `Stepper`, `Toggle`, `Switch`, `Sheet` zamiast
   `confirm()`/`alert()`); jedna akcja `.btn.primary` na widok; `aria-label` przy przyciskach z samą ikoną;
   kaskada list: klasa `.enter` + `style={{ ['--i' as string]: index }}`.
5. Wygląd: tylko tokeny CSS (`docs/design-system.md`), wymiary w rem, style domyślne = telefon, laptop w
   `@media (min-width: 1100px) and (min-height: 680px)`; teksty po polsku, krótko, w drugiej osobie.

## Decyzje architektoniczne (ADR)

### ADR-01: Aktualizacje przez service workera, bez monitu „odśwież”

- **Status:** przyjęta i zaimplementowana (`public/sw.js`, `vite.config.ts`).
- **Kontekst:** PWA bez backendu, telefon stoi na pulpicie pianina; użytkownik nie zagląda do przeglądarki po
  aktualizacje, a poprawki (np. detektora) muszą docierać szybko. Łącze do Raspberry Pi ok. 90 KB/s.
- **Decyzja:** `self.skipWaiting()` + `clients.claim()`; nawigacja network-first z limitem 3,5 s i zapasem z cache;
  pliki builda zapisywane wg `precache.json` (eager od razu, lazy przy użyciu). Nowa wersja obowiązuje od pierwszego
  uruchomienia z siecią; użytkownik informowany jest oknem „Co nowego” (plan 0.2), nie monitem aktualizacji.
- **Konsekwencje:** brak kontroli nad momentem aktualizacji; otwarte okno w trakcie wdrożenia może do przeładowania
  mieszać pliki dwóch wersji; semantyki `eager`/`lazy` w pluginie `pianople-precache` nie wolno zmieniać
  (wymóg `docs/plan-0.2.md`).
- **Rozważane alternatywy:** monit „zaktualizowano — odśwież” (wymaga interakcji przy pianinie); pełne cache-first
  (wolne poprawki); wersjonowane wydania z wyborem (złożoność bez właściciela produktu).

### ADR-02: Brak leniwego ładowania ekranów podstawowych

- **Status:** przyjęta i zaimplementowana (jedyne dynamiczne `import()` w aplikacji: `src/ui/DiagHost.tsx:6`,
  `src/ui/ImportMidiDialog.tsx:160`).
- **Kontekst:** chunki z `import()` trafiają w `precache.json` do `lazy` i są zapisywane dopiero przy użyciu —
  nieodwiedzone nie działałyby offline. Aplikacja ma startować offline od pierwszego uruchomienia (eager).
- **Decyzja:** ekrany podstawowe statycznie w `src/App.tsx`; leniwe tylko ciężkie i rzadkie: okno diagnostyczne
  i transkrypcja nagrań (TensorFlow.js).
- **Konsekwencje:** większy główny bundle (limit ostrzeżeń 900 kB w `vite.config.ts`); każdy nowy ekran = import
  statyczny; koszt ładowania TF.js przeniesiony na moment importu nagrania.
- **Rozważane alternatywy:** `React.lazy` dla wszystkich ekranów (łamie offline); osobne aplikacje per funkcja;
  ładowanie TF.js w osobnym workerze (patrz `docs/rozwoj.md`).

### ADR-03: Detektor score-informed zamiast ogólnej transkrypcji na żywo

- **Status:** przyjęta i zaimplementowana (`src/audio/PitchDetector.ts`, `src/engine/ExerciseEngine.ts:177`).
- **Kontekst:** transkrypcja polifoniczna na żywo (np. Basic Pitch) jest ciężka i myli alikwoty
  (`docs/ewaluacja.md`), a aplikacja zna nuty ćwiczenia — w czym dokładnie ma pomagać.
- **Decyzja:** własny detektor widmowy (dwa okna, sumowanie harmonicznych z modelem nieharmoniczności,
  śledzenie onset/offset) z podpowiedziami `expected`/`strikes` z silnika ćwiczeń — niższe progi dla oczekiwanych
  dźwięków, wyższe dla obcych (`Tuning` w `src/audio/PitchDetector.ts`).
- **Konsekwencje:** dokładność dobrana na MAESTRO (`tests/eval`, `docs/ewaluacja.md`) — zmiana progów wymaga
  ponownej ewaluacji; bez podpowiedzi (wolna gra, gry) detektor jest mniej czuły; podpowiedzi trzeba odświeżać
  i czyścić (wzór `src/ui/PlayerView.tsx:570`).
- **Rozważane alternatywy:** Basic Pitch na żywo (opóźnienie, TF.js w torze dźwięku); same wejścia MIDI
  (bez mikrofonu — sprzeczne z celem produktu); detektor bez podpowiedzi (gorszy w gęstych fragmentach).

### ADR-04: Nagranie diagnostyczne jako WAV z blokiem RIFF „pnpl”

- **Status:** przyjęta i zaimplementowana (`src/audio/diag.ts`, `tests/diag.test.ts`).
- **Kontekst:** „aplikacja mnie nie słyszy” trudno odtworzyć zdalnie; brak backendu i telemetrii.
- **Decyzja:** WAV PCM 16-bit mono + blok `pnpl` (JSON: ustawienia detektora, zmiany `expected`, zdarzenia,
  wpisy `health` i ćwiczenia). Próbki zaokrąglone do 16 bitów, więc odtworzenie offline daje te same zdarzenia.
  Wysyłka `POST /diag/upload` do `scripts/diag-server.py` (Tailscale Serve, ścieżka `/diag`); analiza wg
  `docs/ewaluacja.md`.
- **Konsekwencje:** plik ok. 5,5–5,8 MB/min dźwięku (44,1–48 kHz) — domyślny limit nagrania 120 s
  (`diagMaxSeconds` w `src/audio/AudioEngine.ts`), serwer przyjmuje do 64 MB (`scripts/diag-server.py`);
  nagranie zbiera też prywatny dźwięk — wysyłka tylko za zgodą użytkownika (przycisk „Wyślij”).
- **Rozważane alternatywy:** same zdarzenia bez dźwięku (brak kontekstu i odtwarzalności); kompresja
  (trudniejsze odtwarzanie 1:1 w skryptach); telemetria na serwerze (backend, którego projekt świadomie nie ma).

### ADR-05: Generator kroków „krok po kroku” zamiast ręcznych planów nauki

- **Status:** przyjęta, w realizacji (plan 0.2: `src/music/stepPlan.ts` — plik nie jest jeszcze w drzewie;
  `docs/plan-0.2.md`, sekcja „Krok po kroku”).
- **Kontekst:** nauka dowolnego utworu wymaga podziału na frazy i kolejności: ręce osobno, razem, w tempie.
  Ręczne plany przy każdym utworze się nie skalują (biblioteka rośnie, import MIDI generuje utwory własne).
- **Decyzja:** `buildStepPlan(song)` generuje kroki z fraz (L taktów, powtórki jako odwołania „= takty a–b”),
  kroki: ręka (czekaj), obie (czekaj), obie w tempie; zaliczenie od 2 gwiazdek (≥ 85%); id kroku stabilne
  `rodzaj:od-do:ręce:tryb:tempo`; postępy w `pianople.plans.v1`.
- **Konsekwencje:** kroki liczone z nut przy wejściu (nic nie zapisujemy w bibliotece); zmiana algorytmu zmienia
  id kroków i unieważnia zapisane postępy — id musi zostać stabilne albo potrzebna migracja; liczba kroków
  ograniczona (≤ 30), więc długie utwory dostają grubszy podział.
- **Rozważane alternatywy:** plany ręczne przy utworze (nie skaluje się); podział na takty (za dużo kroków);
  plany z plików źródłowych (LilyPond/MIDI) — niedostępne dla utworów użytkownika.

### ADR-06: Pedał i dynamika jako znaczniki bez czasu trwania

- **Status:** przyjęta, częściowo w realizacji (typy w `src/music/marks.ts`; pola `Song.pedal/dynamics/hairpins`
  w `src/music/types.ts:65`; parser składni w zapisie planowany w 0.2).
- **Kontekst:** pedał i dynamika mają trafić do zapisu w głosach R/L; zapis ma być zwięzły jak nuty.
- **Decyzja:** znaczniki zdarzeniowe w stylu LilyPond — pedał `P` (wciśnięcie) `*` (zdjęcie) `^` (zmiana),
  dynamika `!pp`…`!ff`, hairpin `!<`/`!>` domykany `!!`; czas w ćwierćnutach jak `NoteEvent.start`. Typy:
  `PedalMark{beat, kind}`, `DynamicMark{beat, level, hand}`, `Hairpin{start, end, kind}` — hairpin to para
  znaczników, więc długość wylicza się z ich odstępu.
- **Konsekwencje:** prosta składnia i parsowanie; brak jawnego czasu trwania pedału = „do najbliższego znaku”,
  co trzeba rozstrzygać przy renderowaniu i odtwarzaniu; zmiana znaczenia znaków uderzy w zapisy użytkowników
  (`pianople.usersongs.v1`) — potrzebna wersja składni.
- **Rozważane alternatywy:** interwały z początkiem i końcem (jak nuty) — trudniejsza składnia, problemy z
  nakładaniem się pedałów; zdarzenia MIDI CC w zapisie (nieczytelne dla ucznia).

### ADR-07: Detektor wie o dźwiękach aplikacji (kliknięcia metronomu)

- **Status:** przyjęta i zaimplementowana (`PitchDetector.addClick`, `ToWorker.click`, `tests/metronome.test.ts`).
- **Kontekst:** nagrania z iPhone'a 14 (22.10.2026): kliknięcie z głośnika dociera do mikrofonu 80 ms po zaplanowaniu,
  w swoim paśmie ok. 36 dB ponad tło. Jego transjent stawał się „czasem uderzenia” niskich dźwięków (widocznych dopiero
  w długim oknie) — 37% zdarzeń basu w ćwiczeniach w tempie miało czas kliknięcia ±8 ms, a wzrost alikwotów liczony od
  kliknięcia odrzucał bas — a 1175 Hz (3. alikwot G4) włączało G4 nad wybrzmiewającym akordem C.
- **Decyzja:** aplikacja mówi detektorowi, kiedy i czym kliknie; detektor oznacza transjenty kliknięć, pomija ich
  alikwoty w widmie, odejmuje szerokopasmowy wzrost widma przy ocenie dźwięku wyzwolonego kliknięciem i mierzy
  opóźnienie głośnik → mikrofon. Niezależnie od kliknięć każdy dźwięk wybiera spośród ostatnich transjentów
  najpóźniejszy, przed którym jego alikwoty jeszcze nie wzrosły (`pickOnset`).
- **Konsekwencje:** kompensacja opóźnienia nie zależy już od tego, jak równo gra uczeń (dawny pomiar „graj z
  kliknięciami” zostaje tylko na słuchawki); prawdziwy D6/A6 dokładnie w chwili kliknięcia traci na 50–200 ms jeden
  alikwot; nowe dźwięki aplikacji (np. inne kliknięcie) trzeba opisać w `ToWorker.click` (częstotliwość).
- **Rozważane alternatywy:** kliknięcie poza pasmem analizy (6–8 kHz — przenikliwe, a trzask głośnika i tak jest
  szerokopasmowy); odejmowanie znanego przebiegu kliknięcia od sygnału (wymaga modelu głośnika i pokoju); rozpoznawanie
  kliknięć bez wiedzy o planie (pomyliłoby D6 i A6 z kliknięciem).
