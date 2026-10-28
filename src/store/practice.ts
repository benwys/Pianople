import type { StoreSchema } from './schema';
import { persistentStore } from './store';

/** Ostatnio wybrany fragment dla danego utworu (numery taktów jak w `src/music/bars.ts`). */
export interface SavedPractice {
  from: number;
  to: number;
  loop: boolean;
  accel: boolean;
  /** Tryb „czekaj na mnie” zaliczony — przy następnym wejściu intro proponuje grę w tempie. */
  learned?: boolean;
  /** Widok i nazwy dźwięków wybrane ostatnio w tym ćwiczeniu. */
  view?: 'falling' | 'staff';
  labels?: boolean;
}

export interface PracticeData {
  songs: Record<string, SavedPractice>;
}

export const practiceSchema: StoreSchema<PracticeData> = {
  key: 'pianople.practice.v1',
  version: 1,
  initial: { songs: {} },
};

export const practiceStore = persistentStore(practiceSchema);
