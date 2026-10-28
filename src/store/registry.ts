import { userSongsSchema, userSongsStore } from '../data/userSongs';
import { earTrainingSchema, earTrainingStore } from '../games/earTrainingStore';
import { noteQuizSchema, noteQuizStore } from '../games/noteQuizStore';
import { dailySchema, dailyStore } from './daily';
import { drillsSchema, drillsStore } from './drills';
import { plansSchema, plansStore } from './plans';
import { practiceSchema, practiceStore } from './practice';
import {
  libraryPrefsSchema,
  libraryPrefsStore,
  sightChoiceSchema,
  sightChoiceStore,
  techniqueChoiceSchema,
  techniqueChoiceStore,
} from './prefs';
import { progressSchema, progressStore } from './progress';
import type { StoreMeta } from './schema';
import { settingsSchema, settingsStore } from './settings';
import type { StoreHealth } from './store';

/**
 * Jedna lista sklepów: wersja schematu, migracje i (opcjonalnie) część kopii zapasowej.
 * Dzięki temu klucze w `BACKUP_PARTS` i test-lockfile nie są osobnymi, ręcznie synchronizowanymi listami.
 */

export type BackupPart = 'progress' | 'songs' | 'games' | 'settings' | 'calibration';

export interface StoreEntry {
  readonly schema: StoreMeta & { readonly initial: object };
  /** Żywy sklep — `health` pokazuje, czy dane wczytano bez migracji/naprawy. */
  readonly store: { readonly health: StoreHealth };
  /** Części kopii, do których należy sklep; brak = sklep celowo nie jedzie w kopii. */
  readonly parts?: readonly BackupPart[];
}

export const STORE_REGISTRY: readonly StoreEntry[] = [
  { schema: progressSchema, store: progressStore, parts: ['progress'] },
  { schema: userSongsSchema, store: userSongsStore, parts: ['songs'] },
  { schema: practiceSchema, store: practiceStore, parts: ['songs'] },
  { schema: plansSchema, store: plansStore, parts: ['songs'] },
  { schema: noteQuizSchema, store: noteQuizStore, parts: ['games'] },
  { schema: earTrainingSchema, store: earTrainingStore, parts: ['games'] },
  { schema: drillsSchema, store: drillsStore, parts: ['games'] },
  { schema: techniqueChoiceSchema, store: techniqueChoiceStore, parts: ['games'] },
  { schema: sightChoiceSchema, store: sightChoiceStore, parts: ['games'] },
  { schema: settingsSchema, store: settingsStore, parts: ['settings', 'calibration'] },
  { schema: libraryPrefsSchema, store: libraryPrefsStore, parts: ['settings'] },
  // Plan dnia wynika z postępów i po imporcie układa się od nowa — nie jedzie w kopii.
  { schema: dailySchema, store: dailyStore },
];

export function storeSchemaFor(key: string): (StoreMeta & { readonly initial: object }) | undefined {
  return STORE_REGISTRY.find((entry) => entry.schema.key === key)?.schema;
}

function keysFor(part: BackupPart): string[] {
  const keys: string[] = [];
  for (const entry of STORE_REGISTRY) {
    if (entry.parts?.includes(part) && !keys.includes(entry.schema.key)) keys.push(entry.schema.key);
  }
  return keys;
}

/**
 * Części kopii: etykiety, klucze w pamięci i domyślny wybór przy imporcie.
 * Klucze pochodzą z `STORE_REGISTRY` — dopisanie sklepu to jedno miejsce.
 */
export const BACKUP_PARTS: readonly { part: BackupPart; label: string; keys: readonly string[]; defaultOn: boolean }[] = [
  { part: 'progress', label: 'Postępy i odznaki', keys: keysFor('progress'), defaultOn: true },
  { part: 'songs', label: 'Moje utwory', keys: keysFor('songs'), defaultOn: true },
  { part: 'games', label: 'Gry i ćwiczenia', keys: keysFor('games'), defaultOn: true },
  { part: 'settings', label: 'Ustawienia', keys: keysFor('settings'), defaultOn: true },
  { part: 'calibration', label: 'Kalibracja mikrofonu', keys: keysFor('calibration'), defaultOn: false },
];
