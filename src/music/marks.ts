import type { Hand } from './types';

/**
 * Pedał i dynamika z zapisu nut — znaczniki bez czasu trwania w głosach R/L (`P` `*` `^`, `!pp`…`!ff`, `!<` `!>` `!!`).
 * Czas w ćwierćnutach, jak `NoteEvent.start`.
 */
export type PedalKind = 'down' | 'up' | 'change';

export interface PedalMark {
  beat: number;
  kind: PedalKind;
}

export type DynamicLevel = 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff';

export interface DynamicMark {
  beat: number;
  level: DynamicLevel;
  hand: Hand;
}

/** Widełki: crescendo albo diminuendo od `start` do `end`. */
export interface Hairpin {
  start: number;
  end: number;
  kind: 'cresc' | 'dim';
  hand: Hand;
}
