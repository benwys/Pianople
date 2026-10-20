import { persistentStore } from './store';

/** Ostatnio wybrany fragment dla danego utworu (numery taktów jak w `src/music/bars.ts`). */
export interface SavedPractice {
  from: number;
  to: number;
  loop: boolean;
  accel: boolean;
}

export interface PracticeData {
  songs: Record<string, SavedPractice>;
}

export const practiceStore = persistentStore<PracticeData>('pianople.practice.v1', { songs: {} });
