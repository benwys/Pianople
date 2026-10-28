import type { LibSort } from '../data/libraryQuery';
import { KEYS, type KeyId } from '../music/gen/keys';
import { TECH_KINDS, type TechHands, type TechKind } from '../music/gen/technique';
import { isPlainObject, type StoreSchema } from './schema';
import { persistentStore } from './store';

/**
 * Sklepy preferencji ekranów treningu. Trzymamy je poza UI, żeby rejestr sklepów i testy nie importowały Reacta.
 */

export interface LibraryPrefs {
  view: 'list' | 'grid';
  sort: LibSort;
}

const LIB_SORTS: readonly LibSort[] = ['difficulty', 'title', 'composer', 'recent'];

export const libraryPrefsSchema: StoreSchema<LibraryPrefs> = {
  key: 'pianople.library.v1',
  version: 1,
  initial: { view: 'list', sort: 'difficulty' },
  check: (v): v is LibraryPrefs =>
    isPlainObject(v) && (v.view === 'list' || v.view === 'grid') && LIB_SORTS.includes(v.sort as LibSort),
};

export const libraryPrefsStore = persistentStore(libraryPrefsSchema);

export interface TechniqueChoice {
  kind: TechKind;
  key: KeyId;
  hands: TechHands;
}

export const techniqueChoiceSchema: StoreSchema<TechniqueChoice> = {
  key: 'pianople.technique.v1',
  version: 1,
  initial: { kind: 'kroki', key: 'c-dur', hands: 'p' },
  check: (v): v is TechniqueChoice =>
    isPlainObject(v) &&
    TECH_KINDS.some((k) => k.id === v.kind) &&
    KEYS.some((k) => k.id === v.key) &&
    (v.hands === 'p' || v.hands === 'l' || v.hands === 'obie'),
};

export const techniqueChoiceStore = persistentStore(techniqueChoiceSchema);

export interface SightChoice {
  mode: 'a-vista' | 'rytm';
  level: number;
}

export const sightChoiceSchema: StoreSchema<SightChoice> = {
  key: 'pianople.sight.v1',
  version: 1,
  initial: { mode: 'a-vista', level: 1 },
  check: (v): v is SightChoice =>
    isPlainObject(v) && (v.mode === 'a-vista' || v.mode === 'rytm') && typeof v.level === 'number' && Number.isFinite(v.level),
};

export const sightChoiceStore = persistentStore(sightChoiceSchema);
