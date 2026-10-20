# Pianople

Asystent nauki gry na pianinie (MVP). Telefon stoi poziomo na pulpicie pianina, słucha przez mikrofon,
pokazuje w czasie rzeczywistym wciskane klawisze i prowadzi przez ćwiczenia — od środkowego C do Menueta G-dur.
Działa też na laptopie (wersja pokazowa: klawiatura komputera, mysz, pianino USB-MIDI albo tryb „Pokaz”).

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

Testy (zapis nut wszystkich utworów, silnik ćwiczeń, detektor na syntetycznym pianinie):

```bash
npm test
```

## Jak to działa

| Warstwa | Plik | Rola |
| --- | --- | --- |
| Wejście audio | `src/audio/mic-processor.js` | AudioWorklet zbiera próbki z mikrofonu (bez AGC, redukcji szumu i echa) |
| Detektor | `src/audio/PitchDetector.ts` | w Web Workerze: FFT 4096/8192, piki widma, sumowanie harmonicznych z modelem nieharmoniczności strun, iteracyjny wybór dźwięków (polifonia), śledzenie uderzeń |
| Wejścia | `src/input/InputHub.ts` | mikrofon, Web MIDI, klawiatura komputera, klawiatura ekranowa |
| Silnik ćwiczeń | `src/engine/ExerciseEngine.ts` | tryb „czekaj na mnie” i „w tempie”, ocena czasu (±80/160/300 ms), gwiazdki |
| Nuty | `src/music/notation.ts` | zwięzły zapis: `E4q E4q F4q G4q \| [C3 E3 G3]h.@5,3,1` (walidacja długości taktów) |
| Widok | `src/ui/render/*.ts` | canvas: spadające nuty + klawiatura, albo pięciolinia (klucze, znaki, metrum) |

Detekcja jest „score-informed”: silnik podaje detektorowi dźwięki oczekiwane w danej chwili, dla nich progi są niższe,
a alikwoty i oktawy innych brzmiących dźwięków nie są brane za nowe uderzenia. Ustawienia pozwalają dopasować
czułość, kompensację opóźnienia i strój (A4) — automatycznie, z kilku zagranych dźwięków.

## Ścieżka nauki — 8 etapów, każdy kończy się utworem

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

## Biblioteka — 21 utworów, 5 poziomów

Poziomy: 1 Pierwsze kroki · 2 Początkujący · 3 Łatwy · 4 Średni · 5 Zaawansowany. W obrębie poziomu utwory są
uszeregowane wg trudności 1–100 wyliczanej z nut (gęstość, akordy w jednej ręce, zmiany pozycji, znaki chromatyczne,
zakres, najkrótsze wartości). Wszystkie utwory należą do domeny publicznej; Menuet G-dur, Preludium C-dur i Dla Elizy
zapisano wg źródeł LilyPond z Mutopia Project (Bach-Gesellschaft, Breitkopf & Härtel), utwory ludowe wg zapisów literowych.

## Ograniczenia MVP

- Detektor był strojony na syntetycznych dźwiękach pianina (szum, pogłos, filtr mikrofonu telefonu) i na wbudowanym
  syntezatorze w przeglądarce. W symulowanym wykonaniu czterech utworów na obie ręce rozpoznaje 81–100% nut
  (`tests/songplay.test.ts`); na prawdziwych instrumentach i różnych telefonach trzeba go jeszcze sprawdzić i skalibrować.
- Bez nut oczekiwanych (wolna gra) bardzo niskie dźwięki (poniżej A2) mogą być rozpoznawane o oktawę za wysoko,
  bo mikrofony telefonów tłumią ton podstawowy; w ćwiczeniach ten problem kompensuje podpowiedź z nut.
- Postępy i ustawienia są zapisywane lokalnie w przeglądarce (localStorage).
