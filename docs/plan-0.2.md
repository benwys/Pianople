# Plan wersji 0.2.0

Stan na 22.10.2026: sekcje 1–5 zrobione (w drzewie roboczym), zostało wydanie (sekcja 6). Wersja 0.2.0 ma zabezpieczyć dane i aktualizacje, dodać naukę utworu krok po kroku, plan dnia
i pedał w zapisie, poprawić import MP3 i zebrać dane z prawdziwego telefonu. Kolejność sekcji = kolejność pracy.

## Stan wyjściowy

Już zrobione (w drzewie roboczym, niezacommitowane):

| Plik | Zmiana |
| --- | --- |
| `src/store/store.ts` | `onPersistError(cb)` — zgłasza nieudany zapis do localStorage (wcześniej błąd był połykany) |
| `src/store/storage.ts` (nowy) | `storageInfo()`, `requestPersistence()`, `appStorageBytes()`, `formatBytes()` — jeszcze nigdzie nieużywane |
| `src/store/settings.ts` | pola `seenVersion?` i `lastBackupAt?` |
| `src/store/progress.ts` | `recordPractice(seconds, id?)` — `id` mówi, co ćwiczono (dla planu dnia) |
| `vite.config.ts`, `src/env.d.ts` | `__APP_VERSION__` z `package.json` (`define`) |
| `package.json` | wersja 0.2.0 |

Z sesji „Roland FP-10 keyboard hosting” (też niezacommitowane): `precache.json` z pluginu `pianople-precache`,
service worker network-first z limitem 3,5 s, `scripts/deploy.sh` (`npm run deploy` na Raspberry Pi), sekcja
hostingu w README, poprawka czasu zdarzeń Web MIDI w `src/input/InputHub.ts`, `docs/roland-fp10.md`.

Narzędzia:
- Codex nie działa (konto bez subskrypcji), Antigravity odpada. Implementacja i review przez dsh (`agents-coop`).
- Briefy dla dsh: `~/.local/state/agents-coop/inputs/pianople-briefs/` — `00-wspolne.md` (wspólne zasady),
  `C-kopia.md`, `H-diagnostyka.md`; gotowe do uruchomienia jako `full-*.md`
  (`coop run -p dsh -k implement --bg -b - < full-C-kopia.md`). Najwyżej dwa przebiegi naraz — komputer ma mało wolnej pamięci.
- Źródła LilyPond (Mutopia) dla repertuaru i pedału: `~/.local/state/agents-coop/inputs/pianople-ly/`.
- `/design` uruchamia tylko użytkownik — przed wydaniem przejrzeć nim nowe ekrany (Krok po kroku, plan dnia, „Co nowego”).

## Zasady hostingu, których nie łamiemy

- Plugin `pianople-precache` w `vite.config.ts`: `eager` = wszystkie `assets/*` poza `.woff` (SW zapisuje je od razu),
  `lazy` = chunki z dynamicznego `import()` (zapisywane przy pierwszym użyciu). Nie zmieniać tej semantyki.
- SW obsługuje nawigację kluczem `./` (Tailscale Serve przekierowuje `/index.html` → `/`).
- Nowa wersja działa od pierwszego uruchomienia z siecią po wdrożeniu (skipWaiting + nawigacja network-first),
  więc wystarczy okno „Co nowego” raz po zmianie wersji — bez monitu „odśwież”.
- Łącze do Pi ma ok. 90 KB/s: nowe ciężkie i rzadko używane funkcje (nagranie diagnostyczne) ładować przez `import()`.
  Ekranów podstawowych nie dzielić na leniwe chunki — trafiłyby do `lazy` i nieodwiedzone nie działałyby offline.
- `npm run deploy` buduje bieżące drzewo robocze. Wdrażać tylko gotową, sprawdzoną wersję i po decyzji użytkownika.

## 1. Fundament

- [x] **„Co nowego” i wersja** — `src/data/changelog.ts` (`RELEASES`, najnowsze pierwsze; `compareVersions`,
  `releasesSince(seen)`; test: pierwsza pozycja = `__APP_VERSION__`), `src/ui/WhatsNew.tsx` + `whatsNew.css` (prefiks `wn-`).
  Okno (`Sheet fixed`) otwiera się raz, gdy `onboarded` i `seenVersion` < wersji, tylko na ekranach z szyną
  (nie w trakcie ćwiczenia). Po lewej Pino w przerywanej ramce i „Wersja 0.2.0”, po prawej siatka 2×3 kart
  (ikona, tytuł, jedna linijka; karta z trasą przenosi do funkcji), przycisk „Gramy!”. Onboarding ustawia
  `seenVersion` od razu (nowy użytkownik nie widzi okna). W Ustawieniach → Postępy: „Wersja 0.2.0” + „Co nowego”.
- [x] **Ochrona danych** — w `App.tsx`: `onPersistError` → jeden toast na sesję („Nie mogę zapisać postępów —
  pamięć przeglądarki jest pełna albo zablokowana. Zrób kopię: Postępy → Kopia.”); `requestPersistence()` po
  pierwszej zapisanej sesji. W Ustawieniach → Postępy → „Prywatność i instalacja”: dioda „Pamięć trwała” /
  „Przeglądarka może usunąć dane (Safari po 7 dniach bez otwierania, chyba że aplikacja jest na ekranie głównym)”,
  „Dane Pianople: 84 kB”.
- [x] **Pełna kopia zapasowa v2** — brief `C-kopia.md`: `stores` pod kluczami localStorage, części do wyboru
  (postępy, Moje utwory, gry, ustawienia, kalibracja — ta domyślnie wyłączona), import pliku v1 nadal działa,
  po wczytaniu przeładowanie strony i toast.
- [x] **CI** — `.github/workflows/ci.yml`: Node 22, `npm ci`, typecheck, `npm test`, build, smoke (Chrome z runnera),
  zrzuty jako artefakt przy błędzie.
- [x] **`npm run smoke`** — `scripts/smoke.mjs` bez zależności (CDP przez wbudowany WebSocket Node 22, `vite preview`
  z `dist/`): wszystkie trasy × 667×375, 844×390 z wcięciami 47/47/21, 1745×950; zasiane postępy; błędy konsoli,
  wyjątki, elementy poza oknem i ucięte; celowe ucinanie oznaczone `data-fit="clip"` (np. `.game-tags` na ekranie
  Trening). Dziś 16 tras przechodzi ręczny odpowiednik tego testu w obu rozmiarach telefonu.

## 2. Nauka

### Krok po kroku (nauka dowolnego utworu)

- [x] `src/music/stepPlan.ts` — `buildStepPlan(song)`:
  - frazy po L taktów (start: 4; takt ≤ 1,5 ćwierćnuty → 8; za gęste frazy → połowa, ponad 12 fraz → dwa razy dłuższe),
    przedtakt dołącza do pierwszej frazy, krótka końcówka do poprzedniej;
  - fraza identyczna z wcześniejszą (te same wysokości, ręce, czasy względne i długości) = powtórka — bez własnych
    kroków, na mapie „= takty a–b”;
  - kroki nowej frazy: prawa ręka (czekaj na mnie), lewa ręka (czekaj), obie (czekaj), obie w tempie 70%;
    ręka z ≤ 2 nutami we frazie nie dostaje osobnego kroku; utwór jednoręczny — ręka (czekaj) i w tempie 70%;
  - co dwie nowe frazy „Połącz takty a–b” w tempie 80%; na końcu cały utwór 90% i 100%; najwyżej 30 kroków;
  - zaliczenie od 2 gwiazdek (≥ 85%); id kroku stabilne: `rodzaj:od-do:ręce:tryb:tempo`.
- [x] `src/store/plans.ts` — `pianople.plans.v1`: utwór → krok → `{ best, stars, plays, last }`.
- [x] `src/ui/screens/PlanScreen.tsx` + `plan.css` (prefiks `kp-`), trasy `/plan/<utwór>` i `/plan/<utwór>/<n>`
  (w `App.tsx` trzeci segment trasy):
  - mapa utworu: pasek fraz (szerokość ∝ takty; opanowana `--leaf`, bieżąca `--pine`, powtórka raster `--checker`,
    reszta `--paper-dk`);
  - kroki w `Pager` + `useFitGrid` (karta: numer w kwadracie, tytuł, „Takty 5–8 · w tempie 70%”, znaczniki rąk
    `--sea`/`--pine`, stan: ✓ i najlepszy wynik / „teraz”), strona startowa z bieżącym krokiem;
  - akcja główna „Ćwicz krok N”, obok „Cały utwór”; po wszystkich krokach Pino i „Utwór opanowany!”.
- [x] Krok gra się w `PlayerView` na `sliceSong(utwór, od, do)` (numeracja taktów jak w nutach). Nowe propsy
  `PlayerView`: `lockRange` (bez wyboru fragmentu, pasek postępu od pierwszej nuty), `nextMinStars` (tu 2),
  `introExtra` (link pod wskazówkami). Wynik: `recordStep` + `recordPractice(s, 'krok:<utwór>')`; „Następny krok”.
- [x] Wejścia: ekran utworu (link „Krok po kroku · 5/18” w oknie startowym, utwory od 4 taktów), lekcje końcowe
  etapów (obok tekstowego „Planu pracy”).
- [x] Testy: podział na frazy (przedtakt, 3/8, końcówka), wykrywanie powtórek (Menuet G-dur, Oda), kroki
  dla utworu jedno- i dwuręcznego, limit 30, stabilność id.

### Plan dnia

- [x] `src/data/dailyPlan.ts` (czysta logika) + `src/store/daily.ts` (`pianople.daily.v1`: data → wybrane pozycje,
  żeby plan nie zmieniał się w ciągu dnia):
  - rozgrzewka: ćwiczenie techniczne w tonacji utworu z bieżącej lekcji (`t-<rodzaj>-<tonacja>-<ręce>`; etapy 1–5
    pozycja pięciopalcowa, dalej gama, w torach II–III gama na 2 oktawy / kadencja / pasaż; tonacja spoza listy → C-dur);
  - lekcja: `nextLessonId` (zrobione = dziś lekcja z ≥ 1 gwiazdką);
  - powtórka: zaliczona lekcja albo utwór najbardziej „po terminie” (odstęp 1 / 3 / 7 dni dla 1 / 2 / 3 gwiazdek,
    podwajany po każdej powtórce), bez bieżącej lekcji; nowy użytkownik — Biblioteka;
  - gra na zmianę: czytanie nut / słuch / a vista na polecanym poziomie.
  - zrobione = wpis w `history` z dzisiejszą datą i pasującym `id` (gry i ćwiczenia wołają `recordPractice(s, id)`:
    `gra:nuty`, `gra:sluch`, id ćwiczenia).
- [x] Start (`Home.tsx`): płyta „Kontynuuj” zostaje (pozycja „lekcja” z pieczątką „zrobione”), zamiast trzech skrótów —
  rząd „Plan na dziś 2/4”: Rozgrzewka, Powtórka, Gra (stan: minuty / „zrobione ✓”). Karta „Ostatnio grane”
  znika — jej rolę przejmuje powtórka.
- [x] Ukończony plan: komunikat Pino („Plan dnia zrobiony!”), data w `Progress.dailyPlans` (pole opcjonalne,
  walidacja w kopii), odznaki „Plan dnia” i „Tydzień planów” (7 dni).
- [x] Testy: wybór pozycji, stabilność w ciągu dnia, interwały powtórek, wykrywanie zrobionych.

### Pedał i dynamika

- [x] Zapis: znaczniki bez czasu trwania w głosach R/L — `P` (pedał w dół), `*` (w górę), `^` (zmiana pedału),
  `!pp !p !mp !mf !f !ff`, `!<` / `!>` (crescendo / diminuendo), `!!` (koniec widełek).
- [x] `Song.pedal`, `Song.dynamics`, `Song.hairpins` (opcjonalne); `sliceSong` przenosi znaki do fragmentu
  (dynamika obowiązująca na początku fragmentu); test: znaczniki nie zmieniają nut.
- [x] Pięciolinia: klamra pedału pod najniższą pięciolinią (kreska, haczyki na początku i końcu, „^” przy zmianie),
  dynamika między pięcioliniami; spadające nuty: pas pedału przy lewej krawędzi i lampka „P” nad klawiaturą.
- [x] „Posłuchaj” i „Pokaz”: dźwięk trwa do puszczenia pedału (najwyżej 6 s), głośność z dynamiki
  (pp 0,35 … ff 1,0). Opcjonalnie silnik: dłuższe okno „brzmiącej nuty” przy pedale — tylko z testem (nie robione).
- [x] Dane: preludia Chopina op. 28 nr 4, 7, 20 i Poranna modlitwa (Czajkowski) ze źródeł Mutopia
  (`\sustainOn` → `P` itd.); `scripts/ly2pianople.mjs` przenosi te znaki.

## 3. Wykrywanie i import

- [x] **Nagranie diagnostyczne** — brief `H-diagnostyka.md`: do 2 min z mikrofonu w workerze (Int16), ramki
  i zdarzenia detektora, zmiany `expected`; jeden plik WAV z blokiem `pnpl` (JSON); okno w Ustawieniach → Mikrofon
  (ładowane przez `import()`), dioda `rec` w MicChip; odtworzenie: `PHONE_REC=plik.wav npm run eval -- tests/eval/phone`.
- [x] **Import MP3: najpierw fragment** — dekodowanie → wybór fragmentu (domyślnie całość do 4 min, dłuższe:
  pierwsze 3 min) → rozpoznawanie tylko fragmentu; po rozpoznaniu dalsze zawężanie jak dziś.
- [x] Poprawki z review dsh (run `20261021-034233-dsh-review-5e66`, `coop show` pokazuje szczegóły):

| # | Waga | Problem | Plik | Status |
| --- | --- | --- | --- | --- |
| 1 | P2 | Odrzucona obietnica modelu zostaje w pamięci — po błędzie sieci import nie działa do przeładowania | `transcribe/basicPitch.ts` | poprawione: `modelPromise = null` po błędzie |
| 2 | P2 | Limit 15 min sprawdzany po pełnym dekodowaniu; szczytowo kilkaset MB — ryzyko zamknięcia karty na iPhonie | `transcribe/index.ts` | poprawione: limit rozmiaru pliku przed dekodowaniem (`MAX_IMPORT_BYTES`); na telefonie niesprawdzone |
| 3 | P2 | „Przerwij” i drugi plik nie zatrzymują dekodowania ani ładowania modelu (sygnał sprawdzany dopiero w pętli) | `transcribe/index.ts` | poprawione: przerwanie sprawdzane przy dekodowaniu, backendzie i modelu |
| 4 | P2 | Fragment gubi nuty zaczęte przed jego początkiem (`n.start >= from`) | `ImportMidiDialog.tsx` | poprawione: nuta zaczęta przed fragmentem zaczyna się na jego początku |
| 5 | P2 | Długie nagranie po cichu ucięte do 800 nut na rękę (`MAX_NOTES_PER_HAND`), ostrzeżenie łatwo przeoczyć | `ImportMidiDialog.tsx`, `midiToSong.ts` | poprawione: `truncations` w wyniku i komunikat w oknie |
| 6 | P3 | Tensory wyjściowe nie są zwalniane, gdy `data()` rzuci błąd (np. utrata kontekstu WebGL) | `transcribe/basicPitch.ts` | poprawione: `dispose()` w `finally` |
| 7 | P3 | Porzucona transkrypcja nadpisuje pasek postępu i dane nowego pliku | `ImportMidiDialog.tsx` | poprawione: numer przebiegu (`run.isCurrent`) |

## 4. Repertuar

- [x] Biblioteka (źródła już pobrane, Mutopia, CC BY-SA albo domena publiczna — sprawdzić nagłówki):
  Schumann op. 68 nr 1, 2, 3, 5, 6, 9, 10, 14, 16; Chopin op. 28 nr 6 (h-moll); Burgmüller op. 100 nr 1, 2, 3, 5, 13
  (sprawdzić, których jeszcze nie ma); Czerny op. 821 nr 1; Diabelli op. 149 nr 3. Konwersja `scripts/ly2pianople.mjs`,
  pola `source`, wpisy w `docs/tresci.md`, testy biblioteki.
- [x] Tor III: etap 22 — Preludium h-moll op. 28 nr 6 (melodia w lewej ręce).
- [x] Nowy tor IV „Album dla młodzieży” (Schumann op. 68), etapy 23–27, budowa jak etapy 13–21 (rozgrzewka z generatora,
  fragmenty przez `excerpt()`, utwór końcowy), odznaka za tor.
  Uwaga: nowe etapy tylko na końcu numeracji — wstawienie etapu do toru II przesunęłoby numery (`s19` → `s20`)
  i zgubiło postępy zapisane pod starymi id lekcji.

## 5. Dokumentacja

- [x] `docs/architektura.md` — warstwy i przepływ danych (mikrofon → worker → silnik → UI; sklepy; SW i aktualizacje),
  punkty rozszerzeń (nowy utwór, etap, tor, generator, gra, sklep) i decyzje w formacie ADR: aktualizacje przez SW
  bez monitu, kopia v2, generator kroków, składnia pedału, brak leniwego ładowania ekranów.
- [x] `docs/rozwoj.md` — dług techniczny i pomysły wg priorytetu (wpływ + ryzyko) × (6 − nakład), co zrewidować, gdy
  aplikacja urośnie (np. IndexedDB dla utworów, wersjonowanie sklepów z migracjami).
- [x] `docs/wydanie.md` — checklista wydania (punkt 6), README (nowe funkcje, `npm run smoke`),
  `docs/design-system.md` (nowe komponenty i oznaczenia pedału).

## 6. Wydanie 0.2.0

- [x] CI zielone; `npm run smoke` bez błędów; review dsh zmian (`-k review` per moduł) i poprawki — lokalnie
  (22.10): `tsc`, 684 testy, build, smoke 51/51; review: audio, silnik i diagnostyka (mimo), kopia (kimi), plany (glm),
  pedał i import (mimo + glm-free), poprawki w drzewie; workflow na GitHubie ruszy po pierwszym pushu.
- [ ] `/design` na nowych ekranach (uruchamia użytkownik) i poprawki.
- [ ] Ręcznie na iPhonie: mikrofon w lekcji, plan dnia, krok po kroku, „Co nowego” po aktualizacji, start offline,
  kopia v2 przeniesiona między Safari a aplikacją z ekranu głównego.
- [ ] Wpis w `changelog.ts` zgodny z tym, co weszło; commit na nowej gałęzi; `npm run deploy` po akceptacji.
- [x] Wycofanie: na Pi `ln -sfn releases/<poprzednie> pianople/current` (deploy trzyma 3 ostatnie wydania) — opisane w `docs/wydanie.md`.

## Otwarte pytania

- ~~Czy powtórka w planie dnia ma zastąpić kartę „Ostatnio grane” na Starcie?~~ Tak — karty nie ma już na Starcie.
- ~~Kalibracja w kopii domyślnie wyłączona przy imporcie — zostaje?~~ Zostaje (`defaultOn: false` w `src/store/backup.ts`).
- ~~Tor IV dla Schumanna czy etapy dopisane na końcu toru III?~~ Osobny tor IV (etapy 23–27); etap 22 (Preludium h-moll) domyka tor III.
- Musette D-dur: w źródle brak D.C. — zostaje poza torami (otwarte z wersji 0.1).
