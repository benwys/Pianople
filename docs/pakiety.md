# Prywatne pakiety utworów

Utwory, których nie można umieścić w repozytorium (np. licencjonowane aranżacje), leżą na serwerze obok aplikacji
w katalogu `packs/` — poza repozytorium i poza buildem. Aplikacja przy starcie pobiera `packs/index.json`; gdy go nie ma
(404), działa na samej bibliotece wbudowanej. Utwory z pakietów trafiają do biblioteki w kategorii „Prywatne”.

## Pliki

```
packs/
  index.json
  moje.json
  midi/walc.mid
```

`index.json` wymienia pakiety (ścieżki względem `packs/`):

```json
{ "packs": ["moje.json"] }
```

Pakiet:

```json
{
  "id": "moje",
  "name": "Moje nuty",
  "songs": [
    {
      "id": "walc-a-moll",
      "title": "Walc a-moll",
      "composer": "Kompozytor",
      "level": 4,
      "bpm": 96,
      "timeSig": [3, 4],
      "keySig": 0,
      "keyName": "a-moll",
      "description": "Opis na ekranie utworu.",
      "skills": ["walc", "skoki w lewej ręce"],
      "R": "E5q@5 | A4h. | ...",
      "L": "A2q [C3 E3]q [C3 E3]q | ..."
    },
    {
      "id": "walc-z-midi",
      "midi": "midi/walc.mid",
      "title": "Walc (z MIDI)",
      "level": 3,
      "tracks": [0, 1],
      "split": 60
    }
  ]
}
```

- `id` — małe litery, cyfry i `-`. Postęp jest zapisany pod tym identyfikatorem, więc nie zmieniaj go po pierwszym
  graniu. Identyfikatory zajęte przez bibliotekę wbudowaną albo wcześniejszy pakiet są pomijane.
- Wpis z notacją: wymagane `title`, `level` (1–5), `bpm`, `timeSig`, `keyName` i `R` lub `L` w notacji Pianople
  (jak w `src/data/library/`). Opcjonalne: `composer`, `original`, `keySig` (domyślnie 0), `barOffset`,
  `description`, `skills`.
- Wpis z MIDI: `midi` (ścieżka względem pliku pakietu) — konwersja jak przy imporcie w aplikacji. Opcjonalnie
  `tracks` (numery ścieżek), `split` (granica rąk, numer MIDI, domyślnie 60) oraz pola opisowe z wpisu z notacją, które
  nadpisują wartości wyliczone z pliku (`title`, `level`, `bpm`, `composer`…).
- Złe wpisy są pomijane; aplikacja pokazuje pierwszy błąd w komunikacie, a wszystkie w konsoli.

## Pakiet z nagrania

Długie nagranie (np. MP4 z kilkunastoma utworami) z listą rozdziałów („0:00 - Tytuł” w kolejnych wierszach albo opis
z linkami w Markdownie) zamienia na pakiet `npm run pack:recording` — ten sam silnik co import nagrania w aplikacji,
z wymuszonym zapisem do zagrania (akord jednej ręki najwyżej 5 dźwięków i nona). Potrzebny `ffmpeg`.

```bash
PACK_REC=~/Music/kolekcja/nagranie.mp4 PACK_CHAPTERS=~/Music/kolekcja/rozdzialy.md PACK_OUT=~/Music/kolekcja/pakiety PACK_ID=moje PACK_NAME="Moje nagrania" npm run pack:recording
```

Powtórzone tytuły (nagrania „pętla 1 h”) są pomijane, chyba że `PACK_ALL=1`; `PACK_COMPOSER` ustawia podpis utworów.
Sieć liczy ok. 1,2 s na sekundę nagrania na CPU, ale jej wyniki zostają w `~/data/post-cache/packs`, więc po zmianie
silnika pakiet przelicza się w kilka sekund. Plik pakietu i `index.json` trafiają do `PACK_OUT`; tabela na końcu podaje
tempo, metrum, tonację, poziom i ostrzeżenia każdego utworu.

## Lokalnie i na Raspberry Pi

Lokalnie wystarczy położyć pakiety w `public/packs/` (katalog jest w `.gitignore`) i uruchomić `npm run dev`.

Na Pi pakiety leżą w `~/pianople/packs`, a każde wydanie z `npm run deploy` dostaje do nich dowiązanie `packs`.
Wysyłka (podmienia cały katalog):

```bash
npm run deploy:packs -- ~/nuty/pakiety
```

Service worker pobiera pakiety najpierw z sieci (zmiana na serwerze jest widoczna po ponownym uruchomieniu aplikacji),
a z cache tylko bez połączenia. Pakiet usunięty z serwera znika też z cache przy następnym uruchomieniu z siecią.

Pakiety są dostępne dla każdego, kto ma dostęp do adresu aplikacji — w tailnecie tylko dla Twoich urządzeń.
