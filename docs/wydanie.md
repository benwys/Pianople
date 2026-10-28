# Wydanie Pianople

Checklista wdrożenia na Raspberry Pi (`bw@rp4` przez Tailscale Serve) i wycofania. Szczegóły techniczne:
`docs/architektura.md` (hosting, SW), `docs/plan-0.2.md` (co wchodzi w 0.2), `docs/ewaluacja.md` (diagnostyka).

Zasady nadrzędne (`docs/plan-0.2.md`): `npm run deploy` buduje **bieżące drzewo robocze** — wdrażamy tylko gotową,
sprawdzoną wersję i po decyzji właściciela. Łącze do Pi ma ok. 90 KB/s, ale build idzie jako jeden `tar`, więc samo
wdrożenie jest szybkie; nową wersję aplikacja pobiera w tle i uruchamia przy następnym starcie — albo od razu po
dotknięciu „Nowa wersja — dotknij, by odświeżyć” (nigdy w trakcie ćwiczenia).

## 1. Przed wdrożeniem

| # | Krok | Komenda / miejsce | Uwagi |
| --- | --- | --- | --- |
| 1 | Typy | `npx tsc --noEmit` | ten sam check wchodzi w `npm run build` |
| 2 | Testy | `npm test` | pełne `vitest run`; ewaluacje (`npm run eval`) tylko przy zmianie detektora/transkrypcji |
| 3 | Smoke | `npm run build`, potem `npm run smoke` | `scripts/smoke.mjs`: wszystkie trasy w 667×375, 844×390 i 1745×950; wymaga Chrome/Chromium; nie zastępuje punktu 5 |
| 4 | Review zmian | `git diff` względem ostatniego wydania | szczególna uwaga na `public/sw.js`, `vite.config.ts`, `src/audio/*`, `src/store/*` — tu błąd = brak dźwięku albo utrata danych |
| 5 | Ręcznie na iPhonie (844×390, z ekranu głównego) | lista poniżej | telefon poziomo na pianinie; **nie pomijać** — testy nie pokrywają UI (patrz `docs/rozwoj.md`) |

Lista ręczna na iPhonie:

- [ ] mikrofon w lekcji: start, wykrywanie dźwięków, ocena, powrót po zablokowaniu ekranu (aplikacja wraca sama
      albo po dotknięciu — stan `paused` w `src/audio/AudioEngine.ts`)
- [ ] plan dnia na Starcie: trzy pozycje, „zrobione” po rozgrzewce, powtórce i grze
- [ ] krok po kroku: ręce, tryb i tempo zablokowane w kroku, „Następny krok” po zaliczeniu
- [ ] „Co nowego” pokazuje się raz po aktualizacji — patrz punkt 3
- [ ] nowa wersja w otwartej aplikacji: wdrożyć poprawkę, przełączyć się na inną aplikację i wrócić (po ok. 3 min)
      → toast „Nowa wersja — dotknij, by odświeżyć”; dotknięcie w menu odświeża, w ćwiczeniu toast czeka na wyjście
- [ ] pedał i dynamika na pięciolinii i w spadających nutach (np. Preludium e-moll)
- [ ] start offline: włączyć tryb samolotowy, zamknąć i otworzyć aplikację — musi wystartować z cache
- [ ] kopia zapasowa między Safari a aplikacją z ekranu głównego: eksport w Safari → import w aplikacji
      (iOS trzyma osobne dane dla PWA z ekranu głównego — to dwa różne „urządzenia” dla localStorage)
- [ ] schematy sklepów: przed wdrożeniem zanotować liczbę lekcji/gier i zrobić kopię; po wdrożeniu te same liczby
      i `$v` w `localStorage` (`pianople.progress.v1`); ustawić `$v: 99` → toast, brak zapisów, dane nietknięte;
      urwać nawias w JSON postępów → toast, `.rescue` istnieje, aplikacja działa; import kopii z 0.2.0 → wszystko widoczne
- [ ] układ bez przewijania: nic nie wychodzi poza okno na 844×390 i 667×375

## 2. Wdrożenie

| # | Krok | Szczegóły |
| --- | --- | --- |
| 1 | Wpis „Co nowego” | `src/data/changelog.ts` (test pilnuje, by pierwsza pozycja = wersja z `package.json`, 6 kart) — tytuł i jedno zdanie na kartę |
| 2 | Wersja | `version` w `package.json` (i zgodnie w `package-lock.json`); wersja zasila „Co nowego” (`__APP_VERSION__` z `vite.config.ts`); build sam dopisuje `version.json` (wersja + assety shella) do wykrywania nowych wersji w otwartej PWA |
| 3 | Commit na gałęzi | gałąź wydania, review, potem scalenie; wdrażamy z czystego drzewa — nazwa wydania z `git describe --always --dirty`, więc `dirty` w nazwie = wdrożenie niezapisanych zmian |
| 4 | Wdrożenie | `npm run deploy` (→ `scripts/deploy.sh`: build, `tar` przez ssh do `~/pianople/releases/<czas>-<git describe>`, atomowe przełączenie `current` przez `current.tmp` + `mv -T`, zostają 3 ostatnie wydania) — **dopiero po decyzji właściciela** |
| 5 | Kontrola po stronie Pi | wypis z deploya zawiera `tailscale serve status`; przy „No serve config” ustawić raz: `ssh -t bw@rp4 'sudo tailscale serve --bg ~/pianople/current'` |
| 6 | Nagrania diagnostyczne | sprawdzić, że `/diag` żyje: `scripts/diag-server.py` na 127.0.0.1:8787 (start z crona: `scripts/deploy-diag.sh`) |

## 3. Po wdrożeniu

| # | Sprawdzenie | Oczekiwanie |
| --- | --- | --- |
| 1 | Telefon **z siecią**: otworzyć aplikację z ekranu głównego | startuje natychmiast z cache (nawigacja cache-first), w tle sprawdza i pobiera nową wersję; „Co nowego” raz, po nim `seenVersion` zapisane |
| 2 | Telefon **bez sieci** (tryb samolotowy), po jednym uruchomieniu z siecią | aplikacja startuje i działa z cache (`precache.json` zapisany przez SW) |
| 3 | Laptop/przeglądarka: `npm run preview` + konsola | brak błędów JS na starcie |
| 4 | Postępy | lekcje sprzed wdrożenia dalej widoczne (Postępy → Kopia daje plik `pianople-postepy-<data>.json`) |
| 5 | Otwarta PWA: wdrożyć nową wersję, wrócić do aplikacji po kilku minutach | w menu pojawia się „Nowa wersja — dotknij, by odświeżyć”; dotknięcie ładuje nową wersję z cache; w ćwiczeniu monit czeka na wyjście |

## 4. Progi wycofania

Wycofujemy (a nie naprawiamy na produkcji), gdy wystąpi cokolwiek z poniższej tabeli — użytkownik ma telefon
na pianinie i nie ma jak diagnozować na miejscu.

| Objaw | Dlaczego to próg |
| --- | --- |
| Mikrofon nie startuje w lekcji (stan `denied`/`error` przy braku zmian w systemie) | aplikacja bez słuchania jest bezużyteczna |
| Błędy JS na starcie / biały ekran | nowy użytkownik nic nie zobaczy; dotyka wszystkich |
| Utrata postępów (zniknięte lekcje, historia, rekordy gier) | dane są tylko na urządzeniu — bez kopii nie do odzyskania |
| Regresja detektora (wyraźnie więcej pomyłek niż przed wdrożeniem) | sprawdzić nagraniem diagnostycznym (punkt 5); przy potwierdzeniu — wycofać |
| „Co nowego”/okna blokujące grę w kółko | użytkownik nie dojdzie do ćwiczenia |

## 5. Procedura wycofania

```bash
# 1. lista wydań (deploy.sh zostawia 3 ostatnie)
ssh bw@rp4 'ls -1d pianople/releases/*'

# 2. przełączenie na poprzednie (jak w scripts/deploy.sh — przez current.tmp, atomowo)
ssh bw@rp4 'ln -sfn releases/<poprzednie> pianople/current.tmp && mv -T pianople/current.tmp pianople/current'

# 3. potwierdzenie
ssh bw@rp4 'ls -l pianople/current && tailscale serve status'
```

Uwagi:

- Krótszy wariant z jednego wiersza też działa: `ssh bw@rp4 'ln -sfn releases/<poprzednie> pianople/current'`
  (mniej atomowa — okno kilku milisekund z pustym `current`).
- Zasięg wycofania = 3 ostatnie wydania (`keep=3` w `scripts/deploy.sh`) — starsze są już usunięte.
- Po wycofaniu użytkownicy z siecią: przy następnym uruchomieniu SW oddaje jeszcze nową wersję z cache, a wycofaną
  pobiera w tle; kolejne uruchomienie albo dotknięcie toastu o aktualizacji pokazuje wycofaną. Bez sieci do czasu
  uruchomienia z siecią mają jeszcze nową wersję w cache.
- Po wycofaniu: ustalić przyczynę na kopii wydania (`~/pianople/releases/<wydanie>`), poprawić, wdrożyć nowe wydanie
  — nie nadpisywać istniejącego katalogu wydania.

## 6. Monitorowanie

Telemetrii nie ma (świadomie — patrz ADR-04 w `docs/architektura.md`); jedyne źródło danych to nagrania diagnostyczne
i rozmowa z użytkownikiem.

| Źródło | Co daje | Jak |
| --- | --- | --- |
| Nagranie diagnostyczne | surowy dźwięk + wszystko, co widział detektor i ćwiczenie (WAV + blok „pnpl”) | użytkownik: Ustawienia → Mikrofon → Diagnostyka → Nagrywaj, potem normalna lekcja; „Wyślij” robi `POST /diag/upload` |
| Odbiór | pliki w `~/pianople-diag/inbox` na Pi | `scripts/fetch-diag.sh` pobiera do `~/data/pianople-diag` |
| Analiza | odtworzenie tych samych zdarzeń offline, pomiary F1 | `docs/ewaluacja.md` (`PHONE_REC=~/data/pianople-diag npm run eval -- tests/eval/phone`) |
| Dziennik zdrowia | wpisy `mic/ctx/track/vis/stall/recover/error` (ostatnie 200) w bloku „pnpl” | `src/audio/AudioEngine.ts` (`health`) — widać samo-wznawiania i przerwy systemu |
| Pytania kontrolne | czy problem powtarza się na drugim urządzeniu / w Safari vs z ekranu głównego | iOS traktuje te dwa konteksty osobno (dane, zgody mikrofonu) |

Po każdej wycofanej aktualizacji: fragment nagrania z reprodukcją + wniosek w `docs/rozwoj.md` (dług/regresja),
żeby problem nie wrócił przy następnym wydaniu.
