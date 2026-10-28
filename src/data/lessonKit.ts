import { parseTrack } from '../music/notation';
import { barLengthOf } from '../music/song';
import type { HandSelection, SongDef } from '../music/types';

export type PlayMode = 'wait' | 'tempo';
export type ViewMode = 'falling' | 'staff';

export interface LessonDef {
  id: string;
  title: string;
  kind: 'exercise' | 'piece';
  intro: string;
  tips?: string[];
  /** Plan pracy nad utworem końcowym: kolejne fragmenty i tempo (pokazywany jako pierwsza wskazówka). */
  plan?: string;
  /** Ćwiczenie zapisane na miejscu albo id utworu z biblioteki. */
  song: SongDef | string;
  hands?: HandSelection;
  mode?: PlayMode;
  view?: ViewMode;
  labels?: boolean;
  tempo?: number;
}

export interface StageDef {
  id: string;
  n: number;
  title: string;
  subtitle: string;
  goal: string;
  color: string;
  lessons: LessonDef[];
}

/** Tor nauki: osobny ciąg etapów z własną kolejnością odblokowywania (numeracja etapów jest wspólna dla wszystkich torów). */
export interface TrackDef {
  id: string;
  /** Numer toru na przełączniku: I–IV. */
  roman: string;
  title: string;
  /** Dla kogo jest tor — jedno zdanie na ekranie ścieżki. */
  desc: string;
  stages: StageDef[];
}

export interface ExOpts {
  timeSig?: [number, number];
  bpm?: number;
  keySig?: number;
  keyName?: string;
}

/** Ćwiczenie zapisane na miejscu (zwięzły zapis z `src/music/notation.ts`). */
export function ex(id: string, title: string, R: string | undefined, L?: string, o: ExOpts = {}): SongDef {
  return {
    id,
    title,
    composer: 'Ćwiczenie',
    level: 1,
    category: 'ćwiczenie',
    bpm: o.bpm ?? 80,
    timeSig: o.timeSig ?? [4, 4],
    keySig: o.keySig ?? 0,
    keyName: o.keyName ?? 'C-dur',
    R,
    L,
  };
}

type Track = SongDef['R'];

/**
 * Takty `from`–`to` utworu jako osobne ćwiczenie. `from`/`to` to numery z całego utworu;
 * fragment dostaje `barOffset`, dzięki czemu pięciolinia, wyniki i opisy mówią tymi samymi numerami.
 * Łuk na końcu fragmentu jest obcinany, a dźwięk związany z poprzednim taktem zaczyna się od nowa.
 */
export function excerpt(id: string, title: string, def: SongDef, from: number, to: number): SongDef {
  const barLength = barLengthOf(def.timeSig);
  const first = Array.isArray(def.R) ? def.R[0] : (def.R ?? (Array.isArray(def.L) ? def.L[0] : def.L));
  const pickup = first ? parseTrack(first, barLength).pickup > 0 : false;
  const start = pickup ? (from === 1 ? 0 : from) : from - 1;
  const end = pickup ? to : to - 1;
  const cut = (voice: string): string => {
    const bars = voice
      .split('|')
      .map((b) => b.trim())
      .filter(Boolean);
    if (end >= bars.length) throw new Error(`${def.id}: brak taktu ${to}`);
    const part = bars.slice(start, end + 1);
    part[part.length - 1] = part[part.length - 1].replace(/~$/, '');
    return `${part.join(' | ')} |`;
  };
  const track = (t: Track): Track => (t === undefined ? undefined : Array.isArray(t) ? t.map(cut) : cut(t));
  return {
    id,
    title,
    composer: def.composer,
    level: def.level,
    category: 'ćwiczenie',
    bpm: def.bpm,
    timeSig: def.timeSig,
    keySig: def.keySig,
    keyName: def.keyName,
    barOffset: Math.max(0, from - 1),
    sourceBars: [from, to],
    R: track(def.R),
    L: track(def.L),
  };
}
