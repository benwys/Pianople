import { describe, expect, it } from 'vitest';
import { SHAPED_STORE_KEYS } from '../src/store/backup';
import { BACKUP_PARTS, STORE_REGISTRY, storeSchemaFor } from '../src/store/registry';
import { validateSchema } from '../src/store/schema';

/**
 * Lockfile wersji: zmiana kształtu sklepu bez podbicia `version` i migracji jest błędem.
 * Świadoma zmiana wersji = świadoma zmiana tego testu.
 */
const LOCKFILE: Record<string, number> = {
  'pianople.progress.v1': 1,
  'pianople.usersongs.v1': 1,
  'pianople.practice.v1': 1,
  'pianople.plans.v1': 1,
  'pianople.notequiz.v1': 1,
  'pianople.ear.v1': 1,
  'pianople.drills.v1': 1,
  'pianople.technique.v1': 1,
  'pianople.sight.v1': 1,
  'pianople.settings.v1': 1,
  'pianople.library.v1': 1,
  'pianople.daily.v1': 1,
};

describe('rejestr sklepów', () => {
  it('wersje i klucze zgadzają się z lockfile', () => {
    expect(Object.fromEntries(STORE_REGISTRY.map((entry) => [entry.schema.key, entry.schema.version]))).toEqual(LOCKFILE);
  });

  it('nie ma duplikatów kluczy', () => {
    const keys = STORE_REGISTRY.map((entry) => entry.schema.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('każdy klucz kopii jest w rejestrze, a każdy sklep z częścią — w kopii', () => {
    const backupKeys = new Set(BACKUP_PARTS.flatMap((part) => part.keys));
    for (const key of backupKeys) expect(storeSchemaFor(key), key).toBeDefined();
    for (const entry of STORE_REGISTRY) {
      for (const part of entry.parts ?? []) {
        expect(BACKUP_PARTS.find((p) => p.part === part)?.keys, entry.schema.key).toContain(entry.schema.key);
      }
    }
    // Plan dnia jest celowo poza kopią — wynika z postępów.
    expect(backupKeys).not.toContain('pianople.daily.v1');
  });

  it('każdy sklep z częścią kopii ma walidator kształtu albo własny parser', () => {
    const ownParser = new Set(['pianople.progress.v1', 'pianople.usersongs.v1', 'pianople.settings.v1']);
    for (const entry of STORE_REGISTRY) {
      for (const part of entry.parts ?? []) {
        if (!['games', 'songs', 'settings', 'progress'].includes(part)) continue;
        expect(ownParser.has(entry.schema.key) || SHAPED_STORE_KEYS.has(entry.schema.key), `${part}: ${entry.schema.key}`).toBe(true);
      }
    }
  });

  it('każdy schemat przechodzi validateSchema', () => {
    for (const entry of STORE_REGISTRY) expect(validateSchema(entry.schema), entry.schema.key).toEqual([]);
  });
});
