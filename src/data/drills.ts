import { KEYS } from '../music/gen/keys';
import { parseRhythmId, rhythmDef, rhythmId, rhythmLevel, RHYTHM_LEVELS } from '../music/gen/rhythm';
import { parseSightId, sightId, sightLevel, sightReadingDef, SIGHT_LEVELS } from '../music/gen/sightReading';
import { parseTechId, techId, techKind, techniqueDef, type TechHands } from '../music/gen/technique';
import type { HandSelection, SongDef } from '../music/types';
import type { PlayMode, ViewMode } from './lessonKit';

/**
 * Ćwiczenia generowane: technika (t-…), czytanie a vista (v-…) i rytm (r-…).
 * Identyfikator w pełni opisuje ćwiczenie, więc można je odtworzyć, zapisać wynik i wrócić do niego później.
 */
export type DrillFamily = 'technika' | 'a-vista' | 'rytm';

export interface DrillInfo {
  family: DrillFamily;
  def: SongDef;
  badge: string;
  text: string;
  tips: string[];
  /** Ekran, na który wraca „Wstecz”. */
  parent: string;
  initial: { hands: HandSelection; mode: PlayMode; tempo: number; view: ViewMode; labels: boolean };
  /** Kolejne ćwiczenie tej samej rodziny (następna tonacja albo nowa melodia). */
  next?: { id: string; label: string };
}

const HANDS: Record<TechHands, HandSelection> = { p: 'R', l: 'L', obie: 'both' };

const cache = new Map<string, DrillInfo | null>();

export function drillFamily(id: string): DrillFamily | null {
  if (parseTechId(id)) return 'technika';
  if (parseSightId(id)) return 'a-vista';
  if (parseRhythmId(id)) return 'rytm';
  return null;
}

function build(id: string): DrillInfo | null {
  const tech = parseTechId(id);
  if (tech) {
    const info = techKind(tech.kind)!;
    const def = techniqueDef(tech);
    const keys = info.keys;
    const nextKey = keys[(keys.indexOf(tech.key) + 1) % keys.length];
    const nextName = KEYS.find((k) => k.id === nextKey)!.name;
    return {
      family: 'technika',
      def,
      badge: `Technika · ${info.short}`,
      text: `${def.description} Graj w tempie, które pozwala zagrać wszystko równo — potem przyspieszaj suwakiem tempa.`,
      tips: info.tips,
      parent: '/trening/technika',
      initial: { hands: HANDS[tech.hands], mode: 'tempo', tempo: 0.8, view: 'falling', labels: true },
      next: keys.length > 1 ? { id: techId({ ...tech, key: nextKey }), label: nextName } : undefined,
    };
  }
  const sight = parseSightId(id);
  if (sight) {
    const cfg = sightLevel(sight.level)!;
    const def = sightReadingDef(sight.level, sight.seed);
    return {
      family: 'a-vista',
      def,
      badge: `A vista · poziom ${sight.level} · od etapu ${cfg.fromStage}`,
      text: `${cfg.title}: ${def.keyName}, metrum ${def.timeSig.join('/')}. Zanim zaczniesz, przez pół minuty przejrzyj nuty: tonację, metrum, najwyższy i najniższy dźwięk. Potem graj bez zatrzymywania — rytm jest ważniejszy niż pojedyncza pomyłka.`,
      tips: ['Patrz o takt do przodu, nie na klawiaturę.', 'Szukaj powtórzeń: druga fraza często zaczyna się jak pierwsza.'],
      parent: '/trening/a-vista',
      initial: { hands: def.L && def.R ? 'both' : def.L ? 'L' : 'R', mode: 'tempo', tempo: 1, view: 'staff', labels: false },
      next: { id: sightId(sight.level, sight.seed + 1), label: 'Nowa melodia' },
    };
  }
  const rh = parseRhythmId(id);
  if (rh) {
    const cfg = rhythmLevel(rh.level)!;
    const def = rhythmDef(rh.level, rh.seed);
    return {
      family: 'rytm',
      def,
      badge: `Rytm · poziom ${rh.level}`,
      text: `${cfg.title}: metrum ${def.timeSig.join('/')}. Zagraj rytm jednym palcem na dźwięku G (palec 3), licząc na głos. Pauzy trzymaj tak samo dokładnie jak nuty.`,
      tips: ['Metronom liczy z tobą — przycisk z metronomem jest w górnym pasku.', 'Przed startem jeden takt odliczania: wejdź na „raz”.'],
      parent: '/trening/a-vista',
      initial: { hands: 'R', mode: 'tempo', tempo: 1, view: 'staff', labels: false },
      next: { id: rhythmId(rh.level, rh.seed + 1), label: 'Nowy rytm' },
    };
  }
  return null;
}

export function getDrill(id: string): DrillInfo | null {
  if (!cache.has(id)) cache.set(id, build(id));
  return cache.get(id) ?? null;
}

export function getDrillDef(id: string): SongDef | undefined {
  return getDrill(id)?.def;
}

export { RHYTHM_LEVELS, SIGHT_LEVELS };
