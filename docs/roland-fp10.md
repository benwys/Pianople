# Roland FP-10 z Pianople

Co FP-10 potrafi i jak go ustawić do ćwiczeń z Pianople. Źródła: instrukcja obsługi i Reference Manual (2019),
oficjalny MIDI Implementation (wersja 1.03, 20.09.2019, wspólny dla LX/HP/KF-10/GP/DP/RP102/FP-10) i strona
specyfikacji Roland — linki na końcu. Pianino nie było podłączone przy opracowaniu, więc nic tu nie jest zmierzone
na żywo.

## Najważniejsze dla Pianople

- **iPhone (Safari) słucha mikrofonem.** Safari na iOS nie ma Web MIDI, więc Bluetooth MIDI z FP-10 nie dociera
  do strony. MIDI na iPhonie działa tylko w przeglądarce z Web MIDI (niżej) — nie testowane z Pianople.
- **Laptop (Chrome/Edge) przez kabel USB** dostaje dokładne nuty i siłę uderzenia bez błędów detekcji.
- **Słuchawki wyciszają głośniki FP-10**, więc mikrofon słyszy tylko stuk klawiszy — przy słuchawkach zostaje MIDI.
- **Ustawienia pod mikrofon:** Transpose 0, Twin Piano Off, bez Dual, Master Tuning 440,0 Hz (w Pianople A4 = 440),
  Ambience 0 (mniej pogłosu, wyraźniejsze uderzenia — zalecenie, niezmierzone), głośność nie na maksimum
  (instrukcja ostrzega przed rezonansami otoczenia przy dużej głośności). Ustawienia giną po wyłączeniu,
  jeśli nie zapiszesz ich przez Memory Backup.
- Brzmienia fortepianowe mają **zawsze włączony strój rozciągnięty** (stretched tuning) i rezonanse strun, tłumików
  i puszczenia klawisza — detektor ma model nieharmoniczności strun, a kreator kalibracji powinien pokazać A4 ≈ 440 Hz.

## Sprzęt

| | |
| --- | --- |
| Klawiatura | 88 klawiszy PHA-4 Standard (escapement, Ivory Feel); czułość: 5 krzywych + Fix |
| Brzmienie | SuperNATURAL Piano, polifonia 96; 15 brzmień z panelu, 36 przez Roland Piano App; Ambience 0–10, Brilliance −10…+10 |
| Głośniki | 2 × 12 cm, wzmacniacz 2 × 6 W |
| PHONES | stereo mini-jack (słuchawki albo głośniki aktywne); domyślnie wycisza głośniki wbudowane |
| PEDAL | dołączony przełącznik (wł./wył.) albo DP-10 z półpedałem |
| USB COMPUTER | typ B, USB-MIDI (bez audio przez USB) |
| USB FOR UPDATE | typ A, tylko aktualizacje |
| Bluetooth | 4.0, tylko MIDI (BLE), bez audio; w części krajów brak — jeśli jest, przycisk [FUNCTION] mruga 3× przy włączaniu i świeci przy połączeniu |
| Inne | metronom 10–500 BPM, 14 metrum; transpozycja −6…+5; strój 415,3–466,2 Hz co 0,1 Hz; 17 utworów do słuchania (m.in. 8 Chopina i „Dla Elizy”) |

## MIDI

Wysyła (kanał 1):

| Komunikat | Szczegóły |
| --- | --- |
| Note On | prędkość 1–127 (zależna od Key Touch; Fix = stała) |
| Note Off | osobny komunikat `8nH` z prędkością puszczenia, nie Note On z zerem |
| Numery nut | 21–108 (A0–C8); z transpozycją 15–113 — **Transpose przesuwa też nuty wysyłane przez MIDI** |
| CC64 (pedał) | 0–127; dołączony przełącznik daje tylko 0/127, DP-10 wartości pośrednie (na forach pojawiają się zgłoszenia, że FP-10 wysyła tylko kilka poziomów — niezweryfikowane) |
| zmiana brzmienia | Bank Select (CC0/32) + Program Change; do tego CC7, CC11, CC91 |
| SysEx | odpowiedź na Identity Request `F0 7E 7F 06 01 F7` → `F0 7E 10 06 02 41 19 03 00 00 10 01 00 00 F7` (Roland 41H, rodzina 19 03) — tak można rozpoznać FP-10 (Web MIDI wymaga wtedy zgody na SysEx) |

Nie wysyła Active Sensing, zegara, aftertouch ani pitch bend. **Nie reaguje na Local On/Off** — FP-10 nie da się
wyciszyć z komputera; gdy ma grać syntezator Pianople („Syntezator dla MIDI”), ścisz pianino przyciskami [VOLUME].

Odbiera na 16 kanałach jako moduł GM2 (z zestawami perkusyjnymi). Według pomocy Roland brzmienie wybrane na panelu
gra na kanale 4, a pozostałe kanały — brzmieniami GM2.

Pianople (`src/input/InputHub.ts`) bierze Note On/Off z każdego kanału, a resztę pomija; pedał nie jest potrzebny
do oceny ćwiczeń.

## Funkcje: przytrzymaj [FUNCTION] i naciśnij klawisz

| Funkcja | Klawisze | Zakres (domyślnie) |
| --- | --- | --- |
| Brzmienia | C1 Grand Piano 1, C♯1 GP 2, D1 GP 3, D♯1 GP 4, E1 E. Piano 1, F1 E. Piano 2, F♯1 Harpsichord 1, G1 Harpsichord 2, G♯1 Vibraphone, A1 Jazz Organ 1, A♯1 Church Organ 1, B1 Strings 1, C2 Strings 2, C♯2 Synth Pad, D2 Jazz Scat | dwa klawisze naraz = Dual; [FUNCTION] sam = Grand Piano 1 |
| Kategoria utworów | E2 Tone demo, F2 Listening | (Listening) |
| Utwory | C3 jeden, C♯3 wszystkie, D3 poprzedni, D♯3 pierwszy, E3 następny | |
| Metronom | F3 wł./wył. | |
| Tempo | F♯3 −10, G3 −1, G♯3 120, A3 +1, A♯3 +10 | 10–500 (120) |
| Metrum | B3 −, C4 domyślne, C♯4 + | 0/4 … 12/8 (0/4) |
| Głośność metronomu | D4 −, D♯4 domyślna, E4 + | 1–10 (5) |
| Ambience | F4 −1, F♯4 domyślne, G4 +1 | 0–10 (2) |
| Brilliance | A4 −1, A♯4 domyślne, B4 +1 | −10…+10 (0) |
| Twin Piano | C♯5 Off, D5 Pair, D♯5 Individual | (Off) |
| Key Touch | E5 Fix, F5 Super light, F♯5 Light, G5 Medium, G♯5 Heavy, A5 Super heavy | (Medium) |
| Master Tuning | C6 −0,1 Hz, C♯6 440,0 Hz, D6 +0,1 Hz, D♯6 442,0 Hz | 415,3–466,2 Hz (440,0) |
| Transpose | G6 −1, G♯6 0, A6 +1 | −6…+5 (0) |
| Bluetooth | C♯7 On, D7 Off | |
| Auto Off | A7 10 min, A♯7 30 min, B7 240 min, C8 wyłączone | (30 min) |

Bez klawiatury:

- **Memory Backup** (zapamiętanie po wyłączeniu): [FUNCTION] + [VOLUME ▸], potem [VOLUME ▸]. Zapisuje głośność
  metronomu, Ambience, Brilliance, Key Touch, Master Tuning i ustawienie głośników.
- **Głośniki przy podłączonych słuchawkach/głośnikach:** trzymając oba [VOLUME] naciśnij [FUNCTION], [FUNCTION]
  przełącza, [VOLUME] kończy.
- **Ustawienia fabryczne:** przy wyłączonym pianinie trzymaj [VOLUME ▸] + [FUNCTION] i włącz zasilanie, puść po
  zmianie wskaźników, [VOLUME ▸] wykonuje; potem wyłącz i włącz.

## Połączenie z telefonem

- Bluetooth MIDI łączy się **z aplikacji**, nie z Ustawień iOS → Bluetooth (ekran „Bluetooth MIDI Devices”
  w aplikacji; tak opisuje to instrukcja dla Piano Partner 2). Przy problemach: „Zapomnij to urządzenie”
  w iOS, wyłącz Bluetooth, połącz od nowa.
- Przeglądarki z Web MIDI na iOS: [MIDIWeb Browser](https://apps.apple.com/app/midiweb-browser/id6757226617)
  (5of12, rozwijana, iOS 17.6+) i [Web MIDI Browser](https://apps.apple.com/app/id953846217) (ostatnia wersja
  z 2016 r.). Pianople w takiej przeglądarce nie było sprawdzane; `InputHub` jest przygotowany na nietypowe
  `timeStamp` komunikatów.
- Aplikacje Rolanda (Roland Piano App, Piano Partner 2) sterują brzmieniami i metronomem przez Bluetooth.

## Źródła

- [Owner's Manual](https://www.adorama.com/col/productManuals/ROFP10BK.pdf) (kopia u sprzedawcy)
- [Reference Manual](https://static.roland.com/assets/media/pdf/FP-10_Reference_eng01_W.pdf)
- [MIDI Implementation 1.03](https://static.roland.com/assets/media/pdf/LX_HP_KF-10_GP_DP_RP102_FP-10_MIDI_Imple_eng04_W.pdf)
- [Specyfikacja FP-10](https://www.roland.com/global/products/fp-10/specs/)
- [Pomoc Roland: brzmienie panelu przez MIDI](https://support.roland.com/hc/en-us/articles/14535337675035-FP-10-How-to-play-the-selected-sound-via-MIDI)
- [Can I use: Web MIDI](https://caniuse.com/midi)
- [VI-Control: P-45 vs FP-10 MIDI](https://vi-control.net/community/threads/p-45-vs-fp-10-midi-implementation.94842/page-2)
