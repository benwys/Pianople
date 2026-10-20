/**
 * Słowniczek pojęć muzycznych używanych w lekcjach. Definicje są własne (pisane dla początkujących pianistów);
 * kolejność pojęć w kategoriach odpowiada kolejności, w jakiej pojawiają się na ścieżce nauki.
 */
export type GlossaryCategory = 'zapis' | 'rytm' | 'harmonia' | 'gra';

export interface GlossaryTerm {
  term: string;
  category: GlossaryCategory;
  text: string;
  /** Etap ścieżki, w którym pojęcie pojawia się po raz pierwszy. */
  stage?: number;
}

export const GLOSSARY_CATEGORIES: { id: GlossaryCategory; label: string }[] = [
  { id: 'zapis', label: 'Zapis nut' },
  { id: 'rytm', label: 'Rytm i metrum' },
  { id: 'harmonia', label: 'Gamy i akordy' },
  { id: 'gra', label: 'Gra' },
];

export const GLOSSARY: readonly GlossaryTerm[] = [
  // ───────── zapis nut ─────────
  { term: 'Pięciolinia', category: 'zapis', stage: 3, text: 'Pięć poziomych linii i cztery pola między nimi. Im wyżej leży nuta, tym wyższy dźwięk. Linie i pola liczymy od dołu.' },
  { term: 'Klucz wiolinowy', category: 'zapis', stage: 3, text: 'Klucz G: zawija się wokół drugiej linii, na której leży dźwięk G4. Zapisuje się w nim wyższe dźwięki, zwykle dla prawej ręki.' },
  { term: 'Klucz basowy', category: 'zapis', stage: 3, text: 'Klucz F: dwie kropki obejmują czwartą linię, na której leży F3. Zapisuje się w nim niższe dźwięki, zwykle dla lewej ręki.' },
  { term: 'Linia dodana', category: 'zapis', stage: 3, text: 'Krótka linia nad albo pod pięciolinią dla dźwięków, które się na niej nie mieszczą. Środkowe C ma własną linię dodaną między kluczami.' },
  { term: 'Nazwy dźwięków', category: 'zapis', stage: 1, text: 'Po polsku: C, D, E, F, G, A, H. Dźwięk, który w innych krajach nazywa się B, u nas to H, a polskie B oznacza H obniżone o pół tonu.' },
  { term: 'Oktawa', category: 'zapis', stage: 1, text: 'Odległość ośmiu białych klawiszy, np. od C do następnego C. Numer w nazwie (C4, C5) mówi, w której oktawie leży dźwięk; C4 to środkowe C.' },
  { term: 'Krzyżyk ♯', category: 'zapis', stage: 6, text: 'Podwyższa dźwięk o pół tonu — do najbliższego klawisza w prawo. Do nazwy dodajemy „-is”: F → Fis, C → Cis.' },
  { term: 'Bemol ♭', category: 'zapis', stage: 6, text: 'Obniża dźwięk o pół tonu — do najbliższego klawisza w lewo. Do nazwy dodajemy „-es”: D → Des, G → Ges; wyjątki to Es, As i B.' },
  { term: 'Kasownik ♮', category: 'zapis', stage: 6, text: 'Odwołuje krzyżyk albo bemol: dźwięk wraca do postaci naturalnej, białego klawisza. Działa do końca taktu.' },
  { term: 'Znaki przykluczowe', category: 'zapis', stage: 8, text: 'Krzyżyki lub bemole zaraz za kluczem. Obowiązują w całym utworze dla wszystkich dźwięków o tej nazwie i mówią, w jakiej jest tonacji.' },
  { term: 'Znak przygodny', category: 'zapis', stage: 9, text: 'Krzyżyk, bemol albo kasownik postawiony przed nutą w środku utworu. Obowiązuje tylko do końca taktu.' },
  { term: 'Kreska taktowa', category: 'zapis', stage: 1, text: 'Pionowa linia, która dzieli nuty na takty. Podwójna kreska kończy utwór albo jego część.' },
  { term: 'Repetycja', category: 'zapis', stage: 8, text: 'Kreska z dwiema kropkami: fragment między znakami repetycji gramy dwa razy. W aplikacji powtórzenia są już rozpisane.' },
  { term: 'Volta', category: 'zapis', stage: 8, text: 'Nawias z numerem nad końcem powtarzanego fragmentu: za pierwszym razem gramy voltę 1, przy powtórzeniu przeskakujemy do volty 2.' },
  { term: 'Fermata', category: 'zapis', stage: 11, text: 'Półkole z kropką nad nutą: zatrzymaj dźwięk dłużej, niż wynika z jego wartości, tyle, ile podpowiada muzyka.' },
  { term: 'Palcowanie', category: 'zapis', stage: 1, text: 'Cyfry nad nutami: 1 to kciuk, 5 mały palec — w obu rękach. Dobre palcowanie pozwala grać płynnie bez szukania klawiszy.' },
  // ───────── rytm i metrum ─────────
  { term: 'Wartości rytmiczne', category: 'rytm', stage: 1, text: 'Cała nuta trwa 4 uderzenia, półnuta 2, ćwierćnuta 1, ósemka pół, szesnastka ćwierć uderzenia. Pauzy mają te same wartości.' },
  { term: 'Pauza', category: 'rytm', stage: 1, text: 'Znak ciszy o określonej długości. Pauzę liczy się tak samo dokładnie jak nutę — to część rytmu.' },
  { term: 'Kropka przy nucie', category: 'rytm', stage: 2, text: 'Wydłuża nutę o połowę jej wartości: półnuta z kropką trwa 3 uderzenia, ćwierćnuta z kropką półtora.' },
  { term: 'Łuk', category: 'rytm', stage: 6, text: 'Łuk między dwiema takimi samymi nutami łączy je w jeden dłuższy dźwięk — drugiej nie gramy. Łuk nad różnymi nutami oznacza legato.' },
  { term: 'Triola', category: 'rytm', stage: 8, text: 'Trzy równe nuty w czasie, w którym zwykle mieszczą się dwie — oznaczone cyfrą 3.' },
  { term: 'Takt', category: 'rytm', stage: 1, text: 'Odcinek między kreskami taktowymi. Każdy takt ma tyle samo uderzeń, a pierwsze z nich (raz) jest najmocniejsze.' },
  { term: 'Metrum', category: 'rytm', stage: 2, text: 'Ułamek na początku utworu: górna liczba mówi, ile jest jednostek w takcie, dolna — jakich (4 = ćwierćnuty, 8 = ósemki). 3/4 to trzy ćwierćnuty.' },
  { term: 'Metrum 6/8', category: 'rytm', stage: 6, text: 'Sześć ósemek w dwóch grupach po trzy. Czujemy dwa duże uderzenia w takcie — na „raz” i na „cztery”.' },
  { term: 'Przedtakt', category: 'rytm', stage: 9, text: 'Niepełny pierwszy takt: melodia zaczyna się przed pierwszym mocnym „raz”. Brakujące uderzenia są zwykle w ostatnim takcie.' },
  { term: 'Synkopa', category: 'rytm', text: 'Przesunięcie akcentu z mocnej części taktu na słabą — np. dłuższa nuta zaczęta „na i” i trzymana przez następne uderzenie.' },
  { term: 'Tempo', category: 'rytm', stage: 1, text: 'Szybkość utworu, podawana w uderzeniach na minutę (BPM) albo włoskim słowem: Largo (bardzo wolno), Andante (spokojnie), Allegro (szybko).' },
  // ───────── gamy i akordy ─────────
  { term: 'Półton i cały ton', category: 'harmonia', stage: 6, text: 'Półton to odległość do najbliższego klawisza (np. E–F albo C–Cis). Cały ton to dwa półtony (np. C–D).' },
  { term: 'Interwał', category: 'harmonia', stage: 3, text: 'Odległość między dwoma dźwiękami: pryma, sekunda, tercja, kwarta, kwinta, seksta, septyma, oktawa. Liczymy oba skrajne dźwięki: C–E to tercja.' },
  { term: 'Gama', category: 'harmonia', stage: 6, text: 'Osiem kolejnych dźwięków od toniki do toniki. Gama durowa ma układ: cały ton, cały, pół, cały, cały, cały, pół.' },
  { term: 'Tonacja', category: 'harmonia', stage: 8, text: 'Zestaw dźwięków zbudowany wokół toniki, np. G-dur albo a-moll. Tonacje durowe zapisujemy wielką literą, molowe — małą.' },
  { term: 'Dur i moll', category: 'harmonia', stage: 9, text: 'Dwa rodzaje tonacji. Dur brzmi jasno (tercja wielka nad toniką), moll — ciemniej (tercja mała). Tonacje równoległe, np. C-dur i a-moll, mają te same znaki.' },
  { term: 'Gama harmoniczna', category: 'harmonia', stage: 9, text: 'Odmiana gamy molowej z podwyższonym VII stopniem, np. Gis w a-moll. Ten dźwięk mocno prowadzi z powrotem do toniki.' },
  { term: 'Tonika, subdominanta, dominanta', category: 'harmonia', stage: 7, text: 'Akordy na I, IV i V stopniu tonacji (T, S, D). W C-dur to C, F i G — z nich można zagrać akompaniament do wielu piosenek.' },
  { term: 'Trójdźwięk', category: 'harmonia', stage: 7, text: 'Akord z trzech dźwięków ułożonych co tercję, np. C–E–G. Durowy ma na dole tercję wielką, molowy — małą.' },
  { term: 'Przewrót', category: 'harmonia', stage: 10, text: 'Ten sam akord z innym dźwiękiem na dole: C–E–G, potem E–G–C (I przewrót) i G–C–E (II przewrót). Skład się nie zmienia.' },
  { term: 'Dominanta septymowa', category: 'harmonia', stage: 7, text: 'Akord dominanty z dodaną septymą, np. G7 = G–H–D–F w C-dur. Brzmi niespokojnie i „chce” rozwiązać się na tonikę.' },
  { term: 'Kadencja', category: 'harmonia', stage: 7, text: 'Następstwo akordów zamykające frazę, np. S–D–T (F–G7–C). Po kadencji muzyka brzmi jak zakończone zdanie.' },
  { term: 'Pasaż', category: 'harmonia', stage: 11, text: 'Akord zagrany dźwięk po dźwięku, w górę albo w dół, często przez kilka oktaw.' },
  { term: 'Ostinato', category: 'harmonia', stage: 10, text: 'Krótki motyw powtarzany uporczywie przez dłuższy fragment, np. bas Kanonu Pachelbela.' },
  // ───────── gra ─────────
  { term: 'Pozycja pięciopalcowa', category: 'gra', stage: 1, text: 'Każdy z pięciu palców leży na swoim klawiszu, np. kciuk na C, mały palec na G. Dłoń się nie przesuwa — pracują tylko palce.' },
  { term: 'Przełożenie kciuka', category: 'gra', stage: 6, text: 'W gamie kciuk przechodzi pod dłonią na następny klawisz (w górę), a palce przechodzą nad kciukiem (w dół). Dzięki temu pięć palców wystarcza na całą gamę.' },
  { term: 'Legato', category: 'gra', stage: 4, text: 'Gra płynna, bez przerw między dźwiękami: puszczasz klawisz dopiero wtedy, gdy wciskasz następny. Aplikacja tego nie ocenia — słuchaj sam.' },
  { term: 'Staccato', category: 'gra', text: 'Kropka nad lub pod nutą: dźwięk krótki, oderwany. Klawisz odbijamy, jakby był gorący.' },
  { term: 'Dynamika', category: 'gra', text: 'Głośność: p (piano) cicho, f (forte) głośno, crescendo — coraz głośniej, diminuendo — coraz ciszej. Aplikacja ocenia tylko wysokość i rytm.' },
  { term: 'Pedał', category: 'gra', stage: 11, text: 'Prawy pedał przedłuża wszystkie dźwięki. Zmieniaj go razem ze zmianą harmonii, żeby akordy się nie zlewały.' },
  { term: 'Fraza', category: 'gra', stage: 9, text: 'Muzyczne zdanie, zwykle 2–4 takty, zakończone oddechem. Grając, prowadź frazę do jej najważniejszego dźwięku.' },
  { term: 'A vista', category: 'gra', stage: 3, text: 'Gra z nut widzianych po raz pierwszy. Przejrzyj tonację i metrum, a potem graj w równym tempie, nie zatrzymując się po pomyłce.' },
];
