import type { IconName } from '../ui/pixel/iconPaths';

/** Jedna zmiana w wydaniu — kafel w oknie „Co nowego”. */
export interface ReleaseItem {
  icon: IconName;
  title: string;
  text: string;
  /** Ekran, do którego prowadzi kafel; brak — kafel nie jest przyciskiem. */
  route?: string;
}

export interface Release {
  version: string;
  /** Data wydania YYYY-MM-DD. */
  date: string;
  items: ReleaseItem[];
}

/** Wydania od najnowszego. Nowe wpisy dopisuj na początku, razem z podbiciem wersji w package.json. */
export const RELEASES: Release[] = [
  {
    version: '0.3.0',
    date: '2026-10-28',
    items: [
      {
        icon: 'keys',
        title: 'Bas słychać wyraźniej',
        text: 'Niskie dźwięki od A0, także przez mikrofon telefonu.',
        route: '/sciezka',
      },
      {
        icon: 'next',
        title: 'Czekaj na mnie bez zacięć',
        text: 'Niesłyszana nuta akordu nie zatrzymuje ćwiczenia, a „Pomiń” jest pod ręką.',
      },
      {
        icon: 'target',
        title: 'Wynik mówi dlaczego',
        text: 'Spóźnione, pominięte, ostatni błąd i najsłabsze takty — od razu widać.',
      },
      {
        icon: 'calendar',
        title: 'Plan na Twój czas',
        text: 'Plan dnia mieści się w celu minut, a powtórki wracają w porę.',
        route: '/',
      },
      {
        icon: 'ear',
        title: 'Gry, które uczą',
        text: 'Odsłuch poprawnej odpowiedzi i trening błędów.',
        route: '/trening',
      },
      {
        icon: 'download',
        title: 'Szybki start',
        text: 'Aplikacja rusza od razu, a nowa wersja czeka na dotknięcie.',
      },
    ],
  },
  {
    version: '0.2.0',
    date: '2026-10-22',
    items: [
      {
        icon: 'wave',
        title: 'Czysty dźwięk z pianina cyfrowego',
        text: 'Alikwoty basu nie zapalają już klawiszy i nie liczą się jako błędy.',
        route: '/ustawienia',
      },
      {
        icon: 'path',
        title: 'Krok po kroku',
        text: 'Ucz się utworu frazami: ręce osobno, razem, coraz szybciej.',
        route: '/biblioteka',
      },
      {
        icon: 'calendar',
        title: 'Plan na dziś',
        text: 'Rozgrzewka, powtórka i gra — codziennie gotowe na Starcie.',
        route: '/',
      },
      {
        icon: 'book',
        title: 'Tor IV i 15 utworów',
        text: 'Schumann, Burgmüller, Chopin — z pedałem i dynamiką w nutach.',
        route: '/sciezka',
      },
      {
        icon: 'save',
        title: 'Pełna kopia zapasowa',
        text: 'Utwory, wyniki gier i ustawienia w jednym pliku.',
        route: '/statystyki',
      },
      {
        icon: 'mic',
        title: 'Mikrofon wraca sam',
        text: 'Po przerwie wystarczy dotknąć ekranu.',
      },
    ],
  },
];

/** Porównuje wersje „x.y.z” po liczbach (0.10.0 > 0.2.0); wynik jak `sort`: -1, 0, 1. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** Wydania nowsze niż `seen`; bez `seen` (sprzed pierwszej wersji) — tylko najnowsze, żeby nie zasypać nowicjusza historią. */
export function releasesSince(seen?: string): Release[] {
  if (!seen) return RELEASES.slice(0, 1);
  return RELEASES.filter((r) => compareVersions(r.version, seen) > 0);
}
