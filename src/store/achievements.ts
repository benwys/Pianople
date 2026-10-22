import { STAGES, TRACKS } from '../data/curriculum';
import type { StageDef, TrackDef } from '../data/lessonKit';
import { SONGS } from '../data/songs';
import type { Progress } from './progress';

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  /** Nazwa ikony z `src/ui/Icons.tsx`. */
  icon: string;
  predicate: (p: Progress) => boolean;
}

function songStars(p: Progress, id: string): number {
  let best = 0;
  for (const [k, r] of Object.entries(p.songs)) if (k.startsWith(id + '|')) best = Math.max(best, r.stars);
  return best;
}

function stageDone(p: Progress, stage: StageDef): boolean {
  return stage.lessons.every((l) => (p.lessons[l.id]?.stars ?? 0) >= 1);
}

function anyStageDone(p: Progress): boolean {
  return STAGES.some((s) => stageDone(p, s));
}

function firstStagesDone(p: Progress): boolean {
  return STAGES.length >= 4 && STAGES.slice(0, 4).every((s) => stageDone(p, s));
}

function trackDone(p: Progress, track: TrackDef | undefined): boolean {
  return !!track && track.stages.length > 0 && track.stages.every((s) => stageDone(p, s));
}

function librarySongsWithStar(p: Progress): number {
  return SONGS.filter((s) => songStars(p, s.id) >= 1).length;
}

function hasLevelWithStar(p: Progress, level: number): boolean {
  return SONGS.some((s) => s.level === level && songStars(p, s.id) >= 1);
}

function hasFinalPieceOnThree(p: Progress): boolean {
  return STAGES.some((s) => {
    const last = s.lessons.at(-1);
    return !!last && last.kind === 'piece' && (p.lessons[last.id]?.stars ?? 0) >= 3;
  });
}

/** Numer dnia z klucza YYYY-MM-DD; UTC, żeby zmiana czasu nie psuła różnicy dni. */
function dayOrdinal(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

/** Najdłuższa seria kolejnych dni w historii — czysta funkcja, bez zależności od „dziś”. */
function longestDayStreak(days: string[]): number {
  const ords = [...new Set(days)].map(dayOrdinal).sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev = -Infinity;
  for (const o of ords) {
    run = o === prev + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = o;
  }
  return best;
}

function longestSessionStreak(p: Progress): number {
  let best = 0;
  for (const s of p.history ?? []) best = Math.max(best, s.bestStreak ?? 0);
  return best;
}

function hasPerfectTempoSession(p: Progress): boolean {
  return (p.history ?? []).some((s) => s.mode === 'tempo' && (s.accuracy ?? 0) >= 1);
}

function hasBothHandsThreeStars(p: Progress): boolean {
  return Object.entries(p.songs).some(([key, r]) => key.endsWith('|both') && r.stars >= 3);
}

/** Lista odznak w kolejności prezentacji. */
export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'pierwsza-gwiazdka',
    title: 'Pierwsza gwiazdka',
    description: 'Zdobądź pierwszą gwiazdkę za lekcję albo utwór.',
    icon: 'star',
    predicate: (p) => Object.values(p.lessons).some((r) => r.stars >= 1) || Object.values(p.songs).some((r) => r.stars >= 1),
  },
  {
    id: 'pierwszy-etap',
    title: 'Pierwszy etap',
    description: 'Ukończ wszystkie lekcje w dowolnym etapie.',
    icon: 'check',
    predicate: anyStageDone,
  },
  {
    id: 'etapy-1-4',
    title: 'Cztery etapy',
    description: 'Ukończ etapy od 1 do 4.',
    icon: 'path',
    predicate: firstStagesDone,
  },
  {
    id: 'wszystkie-etapy',
    title: 'Tor Podstawy',
    description: 'Ukończ wszystkie 12 etapów toru Podstawy.',
    icon: 'trophy',
    predicate: (p) => trackDone(p, TRACKS[0]),
  },
  {
    id: 'tor-sredni',
    title: 'Średniozaawansowany',
    description: 'Ukończ tor II — od Mozarta do Arabeski.',
    icon: 'medal',
    predicate: (p) => trackDone(p, TRACKS[1]),
  },
  {
    id: 'tor-chopin',
    title: 'Preludia Chopina',
    description: 'Ukończ tor III — cztery preludia op. 28.',
    icon: 'crown',
    predicate: (p) => trackDone(p, TRACKS[2]),
  },
  {
    id: 'tor-schumann',
    title: 'Album dla młodzieży',
    description: 'Ukończ tor IV — pięć miniatur Schumanna op. 68.',
    icon: 'book',
    predicate: (p) => trackDone(p, TRACKS[3]),
  },
  {
    id: 'final-na-trzy',
    title: 'Finał na trzy gwiazdki',
    description: 'Zagraj utwór końcowy etapu na trzy gwiazdki.',
    icon: 'star',
    predicate: hasFinalPieceOnThree,
  },
  {
    id: 'utwory-5',
    title: 'Pięć utworów',
    description: 'Zagraj pięć utworów z biblioteki na co najmniej jedną gwiazdkę.',
    icon: 'library',
    predicate: (p) => librarySongsWithStar(p) >= 5,
  },
  {
    id: 'utwory-15',
    title: 'Piętnaście utworów',
    description: 'Zagraj piętnaście utworów z biblioteki na co najmniej jedną gwiazdkę.',
    icon: 'library',
    predicate: (p) => librarySongsWithStar(p) >= 15,
  },
  {
    id: 'poziom-4',
    title: 'Poziom średni',
    description: 'Zagraj utwór z poziomu 4 na co najmniej jedną gwiazdkę.',
    icon: 'notes',
    predicate: (p) => hasLevelWithStar(p, 4),
  },
  {
    id: 'poziom-5',
    title: 'Poziom zaawansowany',
    description: 'Zagraj utwór z poziomu 5 na co najmniej jedną gwiazdkę.',
    icon: 'notes',
    predicate: (p) => hasLevelWithStar(p, 5),
  },
  {
    id: 'dni-3',
    title: 'Trzy dni z rzędu',
    description: 'Ćwicz przez trzy dni z rzędu.',
    icon: 'flame',
    predicate: (p) => longestDayStreak(p.days) >= 3,
  },
  {
    id: 'dni-7',
    title: 'Tydzień z rzędu',
    description: 'Ćwicz przez siedem dni z rzędu.',
    icon: 'flame',
    predicate: (p) => longestDayStreak(p.days) >= 7,
  },
  {
    id: 'dni-30',
    title: 'Miesiąc z rzędu',
    description: 'Ćwicz przez trzydzieści dni z rzędu.',
    icon: 'flame',
    predicate: (p) => longestDayStreak(p.days) >= 30,
  },
  {
    id: 'dzien-15-minut',
    title: 'Kwadrans dziennie',
    description: 'Ćwicz przez 15 minut w ciągu jednego dnia.',
    icon: 'clock',
    predicate: (p) => Math.max(0, ...Object.values(p.daySeconds ?? {})) >= 15 * 60,
  },
  {
    id: 'godzina',
    title: 'Godzina gry',
    description: 'Ćwicz łącznie przez godzinę.',
    icon: 'clock',
    predicate: (p) => p.practiceSeconds >= 60 * 60,
  },
  {
    id: 'dziesiec-godzin',
    title: 'Dziesięć godzin',
    description: 'Ćwicz łącznie przez dziesięć godzin.',
    icon: 'clock',
    predicate: (p) => p.practiceSeconds >= 10 * 60 * 60,
  },
  {
    id: 'seria-50',
    title: 'Seria 50 trafień',
    description: 'Zagraj 50 trafień z rzędu bez błędu.',
    icon: 'wave',
    predicate: (p) => longestSessionStreak(p) >= 50,
  },
  {
    id: 'sto-procent-tempo',
    title: 'Sto procent w tempie',
    description: 'Zagraj utwór w trybie „W tempie” z pełną dokładnością.',
    icon: 'metronome',
    predicate: hasPerfectTempoSession,
  },
  {
    id: 'obie-rece-trzy-gwiazdki',
    title: 'Obie ręce na trzy gwiazdki',
    description: 'Zagraj utwór obiema rękami na trzy gwiazdki.',
    icon: 'hand',
    predicate: hasBothHandsThreeStars,
  },
  {
    id: 'plan-dnia',
    title: 'Plan dnia',
    description: 'Zrób cały plan dnia: rozgrzewkę, lekcję, powtórkę i grę.',
    icon: 'check',
    predicate: (p) => (p.dailyPlans?.length ?? 0) >= 1,
  },
  {
    id: 'tydzien-planow',
    title: 'Tydzień planów',
    description: 'Zrób plan dnia przez siedem różnych dni.',
    icon: 'calendar',
    predicate: (p) => new Set(p.dailyPlans ?? []).size >= 7,
  },
];

/** Odznaki spełnione, ale jeszcze nie zapisane w `p.achievements` — do zapisania i pokazania w toaście. */
export function pendingAchievements(p: Progress): AchievementDef[] {
  return ACHIEVEMENTS.filter((a) => p.achievements?.[a.id] === undefined && a.predicate(p));
}

export function achievementById(id: string): AchievementDef | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}
