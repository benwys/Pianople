# Pianople — system wizualny „papier i tusz”

Analogowe urządzenie narysowane pikselem: kremowy papier, brązowy tusz, twarde cienie,
przerywane ramki z etykietami, ananasowy żółty jako akcent i maskotka Pino (ananas).
Cała aplikacja działa **bez przewijania** — każdy ekran mieści się w oknie.

Docelowe okna:

| urządzenie | viewport (CSS px) | uwagi |
|---|---|---|
| iPhone 14 poziomo | 844 × 390 | wcięcia `--safe-l/--safe-r` = 47 px, `--safe-b` = 21 px; w Safari z paskami ~844 × 340 |
| laptop | 1745 × ~950 (okno) / 1745 × 1091 (pełny ekran) | DPR 1,1 |

Rozmiar bazowy (`html { font-size }`) skaluje się płynnie: **14 px na telefonie, 19 px na laptopie**.
Wszystkie wymiary podawaj w `rem` (poza grubością tuszu i cieni — te są w `px` przez zmienne).

## Paleta (`src/styles.css` → `:root`, canvas: `src/ui/theme.ts` → `PAL`)

| token | wartość | do czego |
|---|---|---|
| `--paper` | #f1e8d4 | tło ekranu (z fakturą `--grain`) |
| `--paper-hi` | #faf5ea | karty, przyciski, panele |
| `--paper-lo` | #e6dabf | wgłębienia, szyna nawigacji, pola |
| `--paper-dk` | #d6c7a6 | nieaktywne wypełnienia, puste segmenty |
| `--ink` | #2b1d14 | tekst, ramki, cienie, stan „włączony” (odwrócony) |
| `--ink-2` / `--ink-3` | #5b4535 / #8c7660 | tekst drugorzędny / najsłabszy |
| `--pine` (+ `-dk`, `-lt`) | #f5c02f | **akcent**: główna akcja, zaznaczenia, gwiazdki |
| `--sea` (+ `-dk`, `-lt`) | #2f86bb | prawa ręka, informacja |
| `--leaf` (+ `-dk`, `-lt`) | #5e9a3b | sukces, trafienie, „włączone” |
| `--tomato` (+ `-lt`) | #e2482b | błąd, pomyłka, nagrywanie |
| `--peach` | #f3b48a | miękki akcent |
| `--lcd` | #d5d9ae | ekran LCD urządzenia (Start) |

Ręce w ćwiczeniach: prawa = `--sea`, lewa = `--pine`. Trafienie = `--leaf`, pomyłka = `--tomato`.
Poziomy trudności 1–5: `LEVEL_COLORS` z `theme.ts`. **Żadnych innych kolorów** (ani starych
granatów/fioletów). Przezroczystości tylko przez `rgba(43, 29, 20, a)` (tusz).

Rastry: `var(--dots)` (kropki 1 px co 2 px, „cień” jak na grafice pikselowej), `var(--checker)` (50 %).

## Typografia

| zmienna | krój | do czego |
|---|---|---|
| `--f-pixel` | Tiny5 | tytuły pasków, etykiety (WERSALIKI), znaczniki |
| `--f-text` | Sometype Mono (400 i 600) | opisy, akapity, podpowiedzi; **600** w przyciskach, przełącznikach i nagłówkach Startu |
| `--f-lcd` | Doto | duże cyfry na wyświetlaczu `.lcd` (oszczędnie) |

Skala (rem): podpis 0,72–0,8 · mały tekst 0,82–0,88 · tekst 0,9–1 · przycisk 1–1,2 ·
tytuł sekcji 1,3–1,6 · tytuł ekranu 1,45 · wyświetlacz 2+. Etykiety: klasa `.label` (piksel, wersaliki).
Tiny5 ma jedną grubość — nie używaj `font-weight` dla `--f-pixel`. Długie teksty ucinaj
(`.clamp-2/3/4`, `text-overflow: ellipsis`) zamiast pozwalać im rozpychać układ.

## Tusz, cienie, ruch

- Ramka: `var(--bw) solid var(--ink)` (2 px telefon / 3 px laptop), narożniki `var(--r)` (2–3 px).
- Karty: twardy cień `box-shadow: var(--sh) var(--sh) 0 var(--ink)`; wciśnięcie klikalnej karty `translate(var(--sh), var(--sh))` + cień 0.
- Kontrolki (`.btn`, `.icon-btn`, `.seg`, `.stepper`, `.mic-chip`) to klawisze: ramka `var(--bw-ctl)` (2 px), narożnik `var(--r-ctl)` (= `--r`, jak ramki),
  przednia krawędź `0 var(--edge) 0` (tylko w dół) i jasny refleks u góry; wciśnięcie zjeżdża `translateY(var(--edge))`.
- Najazd (tylko `@media (hover: hover)`): kontrolki rozjaśniają tło (`color-mix` z bielą), karty unoszą się o 1–2 px.
- Krzywe: `var(--ease)` (wyjścia, przesunięcia), `var(--spring)` (wskaźniki, wyskakujące elementy).
- Czasy: wciśnięcie 30–80 ms, przełączniki 160–260 ms, okna 340 ms, przejścia ekranów 300 ms (View Transitions, robi router).
- Kaskada wejścia list: klasa `.enter` + `style={{ '--i': index }}`.
- Animuj tylko `transform`, `opacity`, kolory. `prefers-reduced-motion` jest obsłużone globalnie.

## Układ bez przewijania

- Ekran: `<div className="screen nazwa-screen">` → `TopBar` → treść `flex: 1; min-height: 0`.
- Każdy kontener siatki/flex z zawartością: `min-height: 0; min-width: 0`.
- Listy dłuższe niż ekran → **`Pager` + `PagerNav`** (strony, przeciąganie palcem, strzałki ←/→, kółko myszy);
  liczbę elementów na stronę licz z `useFitGrid(ref, { minW, minH, gap })` (w rem), dziel `chunk(items, per)`.
- Wiele grup ustawień/informacji → **`Tabs`** (teczki) albo `Seg` przełączające panele.
- Na niskich ekranach (`@media (max-height: 430px)`) chowaj drugorzędne opisy, nie zmniejszaj przycisków poniżej `--ctl-sm`.
- Na laptopie (`@media (min-width: 1100px) and (min-height: 680px)`) korzystaj z miejsca: więcej kolumn,
  większe ilustracje, dodatkowe opisy — nie zostawiaj wielkich pustych kart.
- `.scroll` to tylko awaryjna siatka bezpieczeństwa, nie element projektu.

## Komponenty (`src/ui/kit`, style w `src/styles.css`)

| komponent / klasa | użycie |
|---|---|
| `TopBar({ title, sub, onBack, children })` | pasek tytułowy z paskami „≡≡≡”; po prawej przyciski (`children`) |
| `.btn` + `primary` / `dark` / `sea` / `leaf` / `danger` / `ghost` / `big` / `sm` | przyciski-klawisze; `primary` = żółty, jeden na widok; `ghost` = drugorzędny (jasna ramka, bez krawędzi); `danger` = pomidor dla akcji nieodwracalnych |
| `.icon-btn` (+ `sm`, `on`) | kwadratowy przycisk z ikoną; `on` = odwrócony (tusz + żółta ikona) |
| `Seg({ value, options, onChange, size, full, vertical })` | przełącznik segmentowy z przesuwanym wskaźnikiem (jak REG/DOT/TRIP) |
| `Stepper({ label, value, min, max, step, onChange, format })` | wartość ▼ ▲, przytrzymanie powtarza |
| `Toggle({ on, onChange, label })` | pole [X] z etykietą (wersaliki) |
| `Switch({ on, onChange, label })` | suwak do wierszy ustawień: dioda + suwak z radełkiem w szczelinie; odsłonięta połowa pokazuje stan (zielone „I” / „0”) |
| `Knob({ value, min, max, step, onChange, label, format })` | pokrętło: pierścień 15 diod (żółte do wartości), kołnierz z radełkiem obracający się z gałką, ciemna gałka z żółtą kreską; przeciąganie w pionie, kółko, strzałki |
| `Tabs({ tabs, value, onChange })` + `.tab-panel` | zakładki-teczki nad panelem `.panel` |
| `Pager` / `PagerNav` / `useFitGrid` / `chunk` | stronicowanie bez przewijania |
| `Sheet({ title, onClose, children, fixed })` | okno z paskiem „[≡ TYTUŁ ≡] [X]”, Esc zamyka |
| `Group({ label, children })` | przerywana ramka z etykietą na krawędzi |
| `Empty({ mood, title })` | pusty stan z maskotką |
| `Logo()` | logo w szynie — to samo urządzenie co ikona aplikacji (`scripts/make-icons.mjs` → `src/ui/pixel/logo.ts`) |
| `Mascot({ mood })` | Pino: `idle`, `happy`, `sad`, `wow`, `sleep`, `listen`, `wave`; rozmiar = szerokość w CSS |
| `Icon({ name })`, `Stars`, `LevelBars` | ikony pikselowe 24×24 (`src/ui/pixel/iconPaths.ts`), gwiazdki, paski poziomu |
| `.card`, `.panel`, `.well`, `.group` | karta z cieniem, panel, wgłębienie, ramka przerywana |
| `.chip` (+ `on`), `.tag` (+ `ink`/`pine`/`leaf`/`sea`/`tomato`), `.badge` | znaczniki |
| `.stat`, `.lcd` (+ `big`), `.vu` (`--v` 0…1), `.led` (+ `on`/`rec`/`bad`/`wait`) | odczyty |
| `.set-row` + `.lbl`, `.kv` | wiersz ustawienia, pary klucz–wartość |
| `MicChip({ compact })` | mikrofon z diodą i wskaźnikiem poziomu |
| `toast(text, ms?, mood?)` | komunikat na dole; `mood` dodaje Pino |
| `WhatsNew` (`src/ui/WhatsNew.tsx`, `whatsNew.css`, prefiks `wn-`) | „Co nowego”: `Sheet fixed` raz po zmianie wersji — Pino w przerywanej ramce, siatka 2×3 kart (ikona, tytuł, jedna linijka; karta z trasą prowadzi do funkcji), „Gramy!” |
| Krok po kroku (`src/ui/screens/PlanScreen.tsx`, `plan.css`, prefiks `kp-`) | mapa fraz (szerokość ∝ takty; opanowana `--leaf`, bieżąca `--pine`, powtórka raster `--checker`, reszta `--paper-dk`) i karty kroków w `Pager` |
| Start (`Home.tsx`, `home/`) | magnetofon — patrz „Start jako magnetofon” |
| Nagranie diagnostyczne (`DiagHost.tsx`, `DiagnosticsSheet.tsx`, `diagnostics.css`) | pigułka REC i dioda `.led rec` w `MicChip` w trakcie nagrania; okno ładowane przez `import()` |
| `data-fit="clip"` | celowe ucięcie zawartości (np. `.game-tags`, `Pager`) — `npm run smoke` nie liczy go jako błędu układu |

Ikony: nazwy z `ICON_PATHS` (`back next up down play pause restart mic micOff listen settings sliders library
book path flag keys keyboard star starFill lock unlock check close notes info minus plus hand trophy rotate
phone wave flame clock home stats chart target goal upload download trash eye eyeOff calendar bolt loop
speed slow sparkle crown heart volume plug usb moon smile gift party label gamepad hourglass tournament
file save undo search bulb metronome falling staff fullscreen triUp triDown triLeft triRight pineapple fork ear`).
Nowe ikony dodaje się w `scripts/build-icons.mjs` (`node scripts/build-icons.mjs`).

## Start jako magnetofon

Start to deck kasetowy (`src/ui/screens/home/`: `TapeHome.tsx`, `tape.css`, prefiks `tp-`). Nagłówek (`parts.tsx`,
`shared.css`, prefiks `hm-`) ma powitanie, datę i liczby: seria, gwiazdki, łączny czas. Dane liczy `useHomeData()` (`data.ts`).

- Kaseta z lekcją w kieszeni decku: naklejka w linie z paskiem „A · etap”, tytuł, nazwa etapu; w okienku dwie szpule —
  taśma przechodzi z lewej na prawą wraz z postępem etapu, piasty powoli się kręcą. Kaseta skaluje się jednostkami `cqi`.
- Licznik taśmy (bębenki) pokazuje dzisiejsze minuty, dioda REC świeci, gdy dziś było granie.
- Klawisze decku: Ścieżka, Kontynuuj (żółty), Utwory.
- Obok: naklejka z Pino (od 520 px wysokości), wskaźnik wychyłowy celu dnia i okładka kasety (J-card) z planem dnia jako
  listą utworów A1–A3 (zrobione — przekreślone, ✓).

Ananas występuje na Starcie tylko raz — logo i ikona aplikacji to pikselowe urządzenie z ekranem i klawiszami
(`npm run icons` generuje ikony PNG/SVG i `src/ui/pixel/logo.ts` z jednego rysunku).

## Canvas

Kolory i kroje z `src/ui/theme.ts`: `PAL`, `PLAY` (ręce/stany), `pixelFont(px)`, `textFont(px)`, `alpha(hex, a)`.
Tło canvasów zostaw przezroczyste (papier z CSS prześwituje) albo `PAL.paperHi`; linie `PAL.ink`,
półtony przez `alpha(PAL.ink, a)`. Teksty na canvasie: `pixelFont`.

Pedał i dynamika (`src/music/marks.ts`, zapis `P * ^ !p !< !!`): na pięciolinii klamra pedału pod najniższą
pięciolinią (kreska z haczykami na początku i końcu, daszek przy zmianie pedału), znaki dynamiki pochyłym
`pixelFont` i widełki między pięcioliniami (przy jednej ręce — pod pięciolinią); w spadających nutach pas pedału
przy lewej krawędzi (przerwa przy zmianie) i lampka „P” nad klawiaturą, zielona, gdy pedał jest wciśnięty.

## Ton i treść

Po polsku, krótko, przyjaźnie, w drugiej osobie („Zagraj…”, „Spróbuj wolniej”). Pino mówi w pierwszej osobie.
Wersaliki tylko w etykietach pikselowych i tytułach pasków.
