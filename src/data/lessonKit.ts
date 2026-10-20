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
