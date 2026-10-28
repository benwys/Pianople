import { describe, expect, it, vi } from 'vitest';
import {
  isPlainObject,
  loadStore,
  migrateValue,
  onStoreProblem,
  readVersion,
  RESCUE_SUFFIX,
  SCHEMA_FIELD,
  stamp,
  validateSchema,
  type KeyValueStorage,
  type Migration,
  type StoreProblem,
  type StoreSchema,
} from '../src/store/schema';
import { onPersistError, persistentStore } from '../src/store/store';
import { memoryStorage } from './helpers/storage';

const KEY = 'pianople.demo.v1';

interface Demo {
  lessons: Record<string, unknown>;
  days: string[];
  practiceSeconds: number;
  dailyPlans?: string[];
  extra?: number;
}

const freshInitial = (): Demo => ({ lessons: {}, days: [], practiceSeconds: 0 });

function demoSchema(overrides: Partial<StoreSchema<Demo>> = {}): StoreSchema<Demo> {
  return {
    key: KEY,
    version: 1,
    initial: freshInitial(),
    check: (v): v is Demo => isPlainObject(v) && (v.dailyPlans === undefined || Array.isArray(v.dailyPlans)),
    ...overrides,
  };
}

/** Zjada zdarzenia pozostawione przez wcześniejsze testy (kolejka jest wspólna dla modułu). */
function drainProblems(): void {
  const off = onStoreProblem(() => undefined);
  off();
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

describe('readVersion i stamp', () => {
  it('brak lub niepoprawne $v znaczy wersję 1', () => {
    expect(readVersion({})).toBe(1);
    expect(readVersion({ [SCHEMA_FIELD]: 0 })).toBe(1);
    expect(readVersion({ [SCHEMA_FIELD]: 1.5 })).toBe(1);
    expect(readVersion({ [SCHEMA_FIELD]: '2' })).toBe(1);
    expect(readVersion({ [SCHEMA_FIELD]: null })).toBe(1);
    expect(readVersion({ [SCHEMA_FIELD]: 3 })).toBe(3);
  });

  it('stamp nie zmienia wejścia i nadpisuje starą wersję', () => {
    const value = { lessons: {}, [SCHEMA_FIELD]: 1 };
    expect(stamp(value, 2)).toEqual({ lessons: {}, [SCHEMA_FIELD]: 2 });
    expect(value[SCHEMA_FIELD]).toBe(1);
  });
});

describe('loadStore', () => {
  it('brak klucza → new, initial, zero zapisów', () => {
    const mem = memoryStorage();
    const loaded = loadStore(demoSchema(), mem);
    expect(loaded).toMatchObject({ status: 'new', writeBlocked: false, needsWrite: false });
    expect(loaded.data).toEqual(freshInitial());
    expect(mem.attempts).toEqual([]);
  });

  it('{} bez $v → ok w wersji 1, bez zapisu', () => {
    const mem = memoryStorage({ [KEY]: {} });
    const loaded = loadStore(demoSchema(), mem);
    expect(loaded.status).toBe('ok');
    expect(loaded.storedVersion).toBe(1);
    expect(loaded.needsWrite).toBe(false);
    expect(loaded.data).toEqual(freshInitial());
    expect(mem.attempts).toEqual([]);
  });

  it('niepoprawne $v traktuje jak wersję 1', () => {
    for (const version of [0, 1.5, '1', null]) {
      const mem = memoryStorage({ [KEY]: { [SCHEMA_FIELD]: version } });
      const loaded = loadStore(demoSchema(), mem);
      expect(loaded.status, String(version)).toBe('ok');
      expect(loaded.storedVersion).toBe(1);
      expect(loaded.data).toEqual(freshInitial());
    }
  });

  it('$v z nowszej wersji blokuje zapis i nie rusza oryginału', () => {
    const raw = { lessons: { stara: true }, [SCHEMA_FIELD]: 3 };
    const mem = memoryStorage({ [KEY]: raw });
    const loaded = loadStore(demoSchema(), mem);
    expect(loaded).toMatchObject({ status: 'blocked', storedVersion: 3, writeBlocked: true, needsWrite: false });
    expect(loaded.data).toEqual(freshInitial());
    expect(mem.getItem(KEY)).toBe(JSON.stringify(raw));

    const store = persistentStore(demoSchema(), mem);
    store.set({ practiceSeconds: 5 });
    expect(store.get().practiceSeconds).toBe(5);
    expect(mem.getItem(KEY)).toBe(JSON.stringify(raw));
  });

  it('przepuszcza łańcuch migracji 1 → 2 → 3 i zapisuje $v: 3', () => {
    const migrations: Migration[] = [
      { from: 1, note: 'dodaj a', run: (old) => ('a' in old ? old : { ...old, a: 1 }) },
      { from: 2, note: 'dodaj b', run: (old) => ('b' in old ? old : { ...old, b: 2 }) },
    ];
    const schema = demoSchema({ version: 3, migrations });
    const mem = memoryStorage({ [KEY]: { lessons: {}, days: [], practiceSeconds: 0 } });

    const loaded = loadStore(schema, mem);
    expect(loaded.status).toBe('migrated');
    expect(loaded.needsWrite).toBe(true);
    expect(loaded.data).toMatchObject({ a: 1, b: 2 });
    expect(mem.getItem(`${KEY}${RESCUE_SUFFIX}`)).toBe(JSON.stringify({ lessons: {}, days: [], practiceSeconds: 0 }));

    const store = persistentStore(schema, mem);
    expect(mem.read(KEY)).toMatchObject({ [SCHEMA_FIELD]: 3, a: 1, b: 2 });
    expect(store.get()).toMatchObject({ a: 1, b: 2 });
  });

  it('migracja na już-zmigrowanych danych jest idempotentna', () => {
    const migrations: Migration[] = [
      { from: 1, note: 'dodaj a', run: (old) => ('a' in old ? old : { ...old, a: 1 }) },
      { from: 2, note: 'dodaj b', run: (old) => ('b' in old ? old : { ...old, b: 2 }) },
    ];
    const schema = demoSchema({ version: 3, migrations });
    const already = { lessons: {}, days: [], practiceSeconds: 0, a: 1, b: 2 };
    const result = migrateValue(schema, already);
    expect(result).toMatchObject({ ok: true, from: 1, value: already });
  });

  it('brak ogniwa migracji → repaired + rescue, bez rzucania', () => {
    drainProblems();
    const schema = demoSchema({ version: 3, migrations: [{ from: 2, note: 'tylko 2→3', run: (old) => old }] });
    const raw = JSON.stringify({ lessons: {}, days: [], practiceSeconds: 0 });
    const mem = memoryStorage({ [KEY]: raw });

    const problems: StoreProblem[] = [];
    const off = onStoreProblem((p) => problems.push(p));
    const loaded = loadStore(schema, mem);
    off();

    expect(loaded.status).toBe('repaired');
    expect(loaded.needsWrite).toBe(true);
    expect(mem.getItem(`${KEY}${RESCUE_SUFFIX}`)).toBe(raw);
    expect(problems).toContainEqual(expect.objectContaining({ kind: 'migration-failed', from: 1, to: 3, rescued: true }));
  });

  it('wyjątek migracji → repaired + rescue, bez rzucania', () => {
    const schema = demoSchema({
      version: 2,
      migrations: [
        {
          from: 1,
          note: 'wywraca się',
          run: () => {
            throw new Error('bum');
          },
        },
      ],
    });
    const raw = JSON.stringify({ lessons: {}, days: [], practiceSeconds: 0 });
    const mem = memoryStorage({ [KEY]: raw });
    const loaded = loadStore(schema, mem);
    expect(loaded.status).toBe('repaired');
    expect(mem.getItem(`${KEY}${RESCUE_SUFFIX}`)).toBe(raw);
  });

  it('migracja zwracająca nie-obiekt → repaired', () => {
    const schema = demoSchema({
      version: 2,
      migrations: [{ from: 1, note: 'zwraca tablicę', run: () => [] as unknown as Record<string, unknown> }],
    });
    const loaded = loadStore(schema, memoryStorage({ [KEY]: { lessons: {}, days: [], practiceSeconds: 0 } }));
    expect(loaded.status).toBe('repaired');
  });

  it('check = false usuwa złe pole opcjonalne i zgłasza naprawę', () => {
    drainProblems();
    const schema = demoSchema({
      check: (v): v is Demo => isPlainObject(v) && (v.dailyPlans === undefined || Array.isArray(v.dailyPlans)),
    });
    const raw = JSON.stringify({ lessons: { a: 1 }, days: [], practiceSeconds: 0, dailyPlans: {} });
    const mem = memoryStorage({ [KEY]: raw });
    const problems: StoreProblem[] = [];
    const off = onStoreProblem((p) => problems.push(p));
    const loaded = loadStore(schema, mem);
    off();

    expect(loaded.status).toBe('repaired');
    expect(loaded.data).toMatchObject({ lessons: { a: 1 } });
    expect('dailyPlans' in loaded.data).toBe(false);
    expect(problems).toContainEqual({ kind: 'repaired', key: KEY, fields: ['dailyPlans'] });
    expect(mem.getItem(`${KEY}${RESCUE_SUFFIX}`)).toBe(raw);
  });

  it('check = false bez znanych pól wraca do initial', () => {
    const schema = demoSchema({
      check: (value): value is Demo => {
        void value;
        return false;
      },
    });
    const loaded = loadStore(schema, memoryStorage({ [KEY]: { lessons: { a: 1 }, days: ['2026-01-01'], practiceSeconds: 4 } }));
    expect(loaded.status).toBe('repaired');
    expect(loaded.data).toEqual(freshInitial());
  });

  it('naprawia typy pól i zachowuje resztę', () => {
    const raw = JSON.stringify({ lessons: null, days: {}, practiceSeconds: 'x', kept: 'ok' });
    const mem = memoryStorage({ [KEY]: raw });
    const problems: StoreProblem[] = [];
    const off = onStoreProblem((p) => problems.push(p));
    const loaded = loadStore(demoSchema(), mem);
    off();

    expect(loaded.status).toBe('repaired');
    expect(loaded.data).toEqual({ lessons: {}, days: [], practiceSeconds: 0, kept: 'ok' });
    expect(problems).toContainEqual({ kind: 'repaired', key: KEY, fields: ['lessons', 'days', 'practiceSeconds'] });
    expect(mem.getItem(`${KEY}${RESCUE_SUFFIX}`)).toBe(raw);
  });

  it('rescue zawiera dokładnie surowy zapis i nie powstaje przy ok/new', () => {
    const raw = '{"lessons": null}';
    const broken = memoryStorage({ [KEY]: raw });
    loadStore(demoSchema(), broken);
    expect(broken.getItem(`${KEY}${RESCUE_SUFFIX}`)).toBe(raw);

    const okMem = memoryStorage({ [KEY]: { lessons: {}, days: [], practiceSeconds: 0 } });
    loadStore(demoSchema(), okMem);
    expect(okMem.getItem(`${KEY}${RESCUE_SUFFIX}`)).toBeNull();

    const newMem = memoryStorage();
    loadStore(demoSchema(), newMem);
    expect(newMem.getItem(`${KEY}${RESCUE_SUFFIX}`)).toBeNull();
  });

  it('nieudany rescue blokuje zapis i zostawia oryginał', () => {
    drainProblems();
    const raw = '{"lessons": null}';
    const mem = memoryStorage({ [KEY]: raw }, `${KEY}${RESCUE_SUFFIX}`);
    const problems: StoreProblem[] = [];
    const off = onStoreProblem((p) => problems.push(p));
    const loaded = loadStore(demoSchema(), mem);
    off();

    expect(loaded).toMatchObject({ status: 'blocked', writeBlocked: true, needsWrite: false });
    expect(problems).toContainEqual(expect.objectContaining({ kind: 'rescue-failed' }));

    const store = persistentStore(demoSchema(), mem);
    store.set({ practiceSeconds: 3 });
    expect(store.health.blocked).toBe(true);
    expect(store.get().practiceSeconds).toBe(3);
    expect(mem.getItem(KEY)).toBe(raw);
  });

  it('getItem rzucający wyjątek daje new', () => {
    const storage: KeyValueStorage = {
      getItem: () => {
        throw new Error('brak dostępu');
      },
      setItem: () => undefined,
    };
    expect(loadStore(demoSchema(), storage).status).toBe('new');
  });

  it('nie mutuje initial (deep freeze)', () => {
    const initial = deepFreeze(freshInitial());
    const mem = memoryStorage({ [KEY]: { lessons: { a: 1 }, days: ['2026-01-01'], practiceSeconds: 3 } });
    const loaded = loadStore(demoSchema({ initial }), mem);
    expect(loaded.status).toBe('ok');
    expect(initial).toEqual(freshInitial());
  });
});

describe('persistentStore', () => {
  it('replace stempluje $v', () => {
    const mem = memoryStorage();
    const store = persistentStore(demoSchema(), mem);
    store.replace({ lessons: { a: 1 }, days: ['2026-01-01'], practiceSeconds: 4 });
    expect(mem.read(KEY)).toEqual({ lessons: { a: 1 }, days: ['2026-01-01'], practiceSeconds: 4, [SCHEMA_FIELD]: 1 });
    expect(store.get()).toEqual({ lessons: { a: 1 }, days: ['2026-01-01'], practiceSeconds: 4 });
  });

  it('błąd setItem przy commit zgłasza onPersistError, stan zostaje w pamięci', () => {
    const mem = memoryStorage({}, KEY);
    const store = persistentStore(demoSchema(), mem);
    const errors: string[] = [];
    const off = onPersistError((key) => errors.push(key));
    store.set({ practiceSeconds: 7 });
    off();
    expect(store.get().practiceSeconds).toBe(7);
    expect(errors).toEqual([KEY]);
  });

  it('wyjątek jednego subskrybenta nie zatrzymuje pozostałych', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const store = persistentStore(demoSchema(), memoryStorage());
    let calls = 0;
    store.subscribe(() => {
      throw new Error('zły subskrybent');
    });
    store.subscribe(() => calls++);
    store.set({ practiceSeconds: 1 });
    spy.mockRestore();
    expect(calls).toBe(1);
  });
});

describe('onStoreProblem', () => {
  it('odtwarza zdarzenia zarejestrowane przed subskrypcją', () => {
    drainProblems();
    loadStore(demoSchema(), memoryStorage({ [KEY]: '{"lessons":' }));
    const got: StoreProblem[] = [];
    const off = onStoreProblem((p) => got.push(p));
    off();
    expect(got).toContainEqual(expect.objectContaining({ kind: 'unreadable', key: KEY, rescued: true }));
  });
});

describe('validateSchema', () => {
  it('przyjmuje poprawny schemat', () => {
    expect(validateSchema(demoSchema())).toEqual([]);
  });

  it('wymaga ciągłości migracji i poprawnej wersji', () => {
    expect(validateSchema(demoSchema({ version: 2 }))).toContainEqual(expect.stringContaining('Brak migracji 1 → 2'));
    expect(validateSchema(demoSchema({ version: 0 }))).toContainEqual(expect.stringContaining('liczbą całkowitą'));
    expect(
      validateSchema(
        demoSchema({
          version: 3,
          migrations: [
            { from: 1, note: 'a', run: (old) => old },
            { from: 1, note: 'b', run: (old) => old },
          ],
        }),
      ),
    ).toContainEqual(expect.stringContaining('Więcej niż jedna migracja 1 → 2'));
  });

  it('nie pozwala wkładać $v do initial', () => {
    const schema = demoSchema({ initial: { ...freshInitial(), [SCHEMA_FIELD]: 1 } as Demo });
    expect(validateSchema(schema)).toContainEqual(expect.stringContaining(`Pole „${SCHEMA_FIELD}”`));
  });
});
