# Rozwój: długi techniczne i pomysły

Stan na podstawie kodu w drzewie roboczym (październik 2026). Obok każdego wpisu — dowód w kodzie.
Priorytet = (wpływ + ryzyko) × (6 − nakład), skale 1–5 (5 = największy); sortowanie malejąco.

## Metoda

| Pomiar | Wynik |
| --- | --- |
| `grep -rn "TODO\|FIXME\|XXX\|HACK" src scripts tests` | 0 trafień — długi wynikają z analizy struktury, nie ze znaczników |
| Rozmiary plików (`wc -l`) | największe: `src/styles.css` 2190, `src/ui/noteQuiz.css` 1368, `src/ui/calibration.css` 1343, `src/ui/screens/CalibrationScreen.tsx` 1273, `src/audio/PitchDetector.ts` 1213, `src/ui/PlayerView.tsx` 1178, `src/ui/screens/NoteQuizScreen.tsx` 954 |
| Testy (`tests/*.test.ts`) | 33 pliki; pokryta logika: nuty/utwory, silnik, detektor, diag, gry, generator, postępy, kopia v2, plan krok po kroku, plan dnia, import MIDI/transkrypcja, konwerter LilyPond; **niepokryte**: `src/store/store.ts`, `src/store/storage.ts`, `src/router.ts`, `src/input/InputHub.ts`, `src/audio/AudioEngine.ts`, komponenty UI (te ostatnie częściowo przez smoke) |
| CI / smoke | `.github/workflows/ci.yml` (typy, testy, build, smoke) i `npm run smoke` (`scripts/smoke.mjs`) |

## Tabela długu i pomysłów

| # | Kategoria | Problem (dowód w kodzie) | Wpływ | Ryzyko | Nakład | Priorytet | Proponowane działanie |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | treści | Opisy lekcji (`intro`, `tips` w `src/data/curriculum*.ts`) podają konkretne dźwięki, takty i rytmy, ale nic ich nie sprawdza z nutami — w torze IV z wersji 0.2 trzeba było poprawić ok. 50 zdań (np. „B4” zamiast H4, nieistniejące „trio”, szesnastki zamiast ósemek, ręce zamienione w „Wesołym rolniku”) | 4 | 4 | 3 | **24** | Skrypt, który wypisuje każdą lekcję z jej nutami takt po takcie (polskie nazwy, długości) do przeglądu; test na nazwy dźwięków z opisu, których nie ma we fragmencie |
| 2 | architektura | Klucze `*.v1`, ale `persistentStore` nie ma migracji — tylko dokłada pola do `initial` (`src/store/store.ts:32`); zmiana typu istniejącego stanu cicho gubi dane | 4 | 4 | 3 | **24** | Wersjonowanie sklepów: `migrate(old, from)` per klucz, testy migracji dla każdej zmiany schematu; rozważyć `pianople.<nazwa>.v2` + jednorazowe przeniesienie |
| 3 | testy | Zero testów `src/audio/AudioEngine.ts` (recover, watchdog 2500 ms, `attach`/`detach`), `src/input/InputHub.ts` (echo, MIDI, klawiatura) i `src/router.ts` (`direction`, `goUp`) — to logika, która psuła się na telefonie (patrz komentarze o Safari w kodzie) | 3 | 4 | 3 | **21** | Testy jednostkowe czystych części (kierunki routera, `markEcho`, `KEYMAP`) z atrapami `AudioContext`; reszta — w smoke/teście UI |
| 4 | kod | Duplikacja: identyczna mapa `HANDS = { p: 'R', l: 'L', obie: 'both' }` w `src/data/curriculumTracks.ts:17` i `src/data/drills.ts:27`; ad-hoc `choiceStore` w `src/ui/screens/TechniqueScreen.tsx:25` i `SightReadingScreen.tsx:16` (osobne klucze i typy dla tego samego wzorca) | 2 | 2 | 2 | **16** | Jeden `HANDS` w `src/data/lessonKit.ts` (obok `LessonDef`); wspólny helper `choiceStore(key, initial)` (patrz też punkt 2 — przy okazji migracji) |
| 5 | zależności | Cztery pakiety TF.js w `dependencies` (ok. 0,9 MB modelu + runtime) ładowane przy imporcie nagrania (`src/ui/ImportMidiDialog.tsx`); trzy paczki fontów `@fontsource` w głównym bundle | 2 | 2 | 2 | **16** | Bez pilnych działań; pilnować, by nowe ciężkie funkcje też szły przez `import()` (ADR-02 w `docs/architektura.md`); przy problemach z rozmiarem — fonty subsetować |
| 6 | kod | `src/ui/screens/CalibrationScreen.tsx` 1273 linii + `src/ui/calibration.css` 1343 — kalibracja jest tak duża jak cały silnik ćwiczeń; trudna do zmiany bez pełnego zrozumienia | 3 | 2 | 3 | **15** | Podział na kroki kalibracji (osobne komponenty) i wspólny arkusz; zrobić przy najbliższej zmianie tego ekranu |
| 7 | treści | Łuk `~` w zapisie (`src/music/notation.ts`) wiąże cały akord — nie da się w jednym głosie trzymać części akordu i powtarzać innego dźwięku; „Pastorałka” potrzebuje do tego drugiego głosu lewej ręki | 2 | 2 | 3 | **12** | Łuk przy pojedynczej nucie akordu (`[F#3~ C4~ D4]e`) z testami parsera; do tego czasu drugi głos (`L: [..., ...]`) |
| 8 | kod | `src/ui/PlayerView.tsx` 1178 linii: stan ćwiczenia, canvas, sterowanie, pauza, podpowiedzi `setExpected`, przesunięcie zegara po odtworzeniu kontekstu audio, podsumowanie — kilka odpowiedzialności w jednym komponencie | 3 | 3 | 4 | **12** | Rozważać przy każdej większej zmianie odtwarzacza; osobne: hook stanu ćwiczenia, warstwa canvas (`src/ui/render/*`), panel sterowania |
| 9 | kod | Arkusze CSS: `src/styles.css` 2190 linii + arkusze ekranów, z tego 4 ponad 1200 linii (`noteQuiz.css`, `calibration.css`, `stats.css`, `earTraining.css`) — reguły per ekran rosną bez podziału na części | 2 | 2 | 3 | **12** | Przy nowych ekranach trzymać się wzorca „osobny arkusz + prefiks klasy” (`wn-`, `kp-`); rozważyć wydzielenie powtórzonych wzorców kart do kitu |
| 10 | architektura | Import nagrań liczy TF.js w wątku głównym (brak workera w `src/audio/transcribe/`) — długie nagranie blokuje interfejs | 3 | 2 | 4 | **10** | Przenieść inferencję do workera, gdy import stanie się częsty albo nagrania dłuższe niż kilka minut; Web Audio (dekodowanie) może zostać na miejscu |
| 11 | treści | `sliceSong` przycina widełki do fragmentu i gubi ich cel (`src/music/slice.ts`, `sliceMarks`): „Posłuchaj” i „Pokaz” we fragmencie, który przecina crescendo, grają je o ok. 0,1 siły ciszej/głośniej niż w całym utworze (review glm-free, run `20261022-102340-glm-free-review-7699`); ocena gry tego nie dotyczy | 1 | 1 | 3 | **6** | Przy wycinaniu zapisać w przyciętych widełkach pierwotny przebieg (początek, koniec, siła startowa i docelowa) i liczyć z niego w `playbackNotes` |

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
