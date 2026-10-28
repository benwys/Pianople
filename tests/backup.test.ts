import { beforeEach, describe, expect, it } from 'vitest';
import { SONGS } from '../src/data/songs';
import { userSongsStore } from '../src/data/userSongs';
import {
  applyBackup,
  exportBackup,
  lastBackupLabel,
  parseBackup,
  type BackupPart,
  type BackupStorage,
} from '../src/store/backup';
import { loadStore, RESCUE_SUFFIX } from '../src/store/schema';
import { progressSchema, exportProgress, progressStore, type Progress } from '../src/store/progress';
import { DEFAULT_SETTINGS, settingsStore, type Settings } from '../src/store/settings';
import { memoryStorage } from './helpers/storage';

const PROGRESS_KEY = 'pianople.progress.v1';
const SETTINGS_KEY = 'pianople.settings.v1';
const USERSONGS_KEY = 'pianople.usersongs.v1';

interface Memory {
  storage: BackupStorage;
  read(key: string): unknown;
  has(key: string): boolean;
  keys(): string[];
}

/** Pamięć przeglądarki w Node — bez DOM i bez prawdziwego localStorage. `full` — klucz, którego zapis się nie mieści. */
function memory(initial: Record<string, unknown> = {}, full?: string): Memory {
  const storage = memoryStorage(initial, full);
  return { storage, read: storage.read, has: storage.has, keys: storage.keys };
}

const record = { stars: 3, best: 1, plays: 2, last: 1_760_000_000_000 };

function sampleProgress(): Progress {
  return {
    lessons: { 's1-1': record, 's1-2': { ...record, stars: 2 } },
    songs: { 'gorace-buleczki|R': record },
    practiceSeconds: 600,
    days: ['2026-10-20'],
    history: [{ t: 1_760_000_000_000, kind: 'lesson', id: 's1-1', mode: 'wait', accuracy: 1, stars: 3, seconds: 120, bestStreak: 10 }],
    daySeconds: { '2026-10-20': 600 },
    achievements: { 'pierwsza-gwiazdka': 1_760_000_000_000, 'dni-3': 1_760_000_100_000, godzina: 1_760_000_200_000 },
  };
}

const sampleSettings: Settings = {
  ...DEFAULT_SETTINGS,
  naming: 'intl',
  showLabels: false,
  showFingers: false,
  sensitivity: 0.62,
  a4: 442,
  latencyMs: 55,
  metronome: false,
  dailyGoalMin: 20,
  onboarded: true,
  seenVersion: '0.2.0',
};

const gameStores = {
  'pianople.notequiz.v1': { weights: { 'treble|1': { 'treble:4:0': 1.5 } }, best: { 'treble|1|touch': { score: 12, plays: 3, last: 1_760_000_000_000 } }, lastSource: 'mic' },
  'pianople.ear.v1': { best: { 'interwaly:2': 80 }, plays: { 'interwaly:2': 5 } },
  'pianople.drills.v1': { tech: { 't-gama-c-dur-p': record }, levels: { 'a-vista|2': { plays: 2, sum: 1.7, best: 0.9, seed: 42 } } },
  'pianople.technique.v1': { kind: 'gama', key: 'c-dur', hands: 'p' },
  'pianople.sight.v1': { mode: 'rytm', level: 2 },
};

const validSong = { ...SONGS[0], id: 'user-test' };

beforeEach(() => {
  progressStore.set({ lessons: {}, songs: {}, practiceSeconds: 0, days: [], history: [], daySeconds: {}, achievements: {} });
  userSongsStore.set({ songs: [] });
  settingsStore.set({ ...DEFAULT_SETTINGS, seenVersion: undefined, lastBackupAt: undefined });
});

describe('eksport i import kopii', () => {
  it('przechodzi pełny obieg dla wszystkich części', () => {
    progressStore.set(sampleProgress());
    settingsStore.set(sampleSettings);
    userSongsStore.set({ songs: [validSong] });
    const daily = { '2026-10-20': { date: '2026-10-20' } };
    const practice = { songs: { 'gorace-buleczki|R': { from: 1, to: 4, loop: true, accel: false } } };
    const plans = { songs: { 'menuet-g': { 'faza:1-4:R:wait:1': record } } };
    const source = memory({ 'pianople.daily.v1': daily, 'pianople.practice.v1': practice, 'pianople.plans.v1': plans, ...gameStores });
    const now = new Date('2026-10-21T10:00:00.000Z');

    const parsed = parseBackup(exportBackup({ storage: source.storage, now }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.version).toBe(2);
    expect(parsed.exportedAt).toBe(now.getTime());
    expect(parsed.parts.map((p) => p.part)).toEqual(['progress', 'songs', 'games', 'settings', 'calibration']);
    expect(parsed.skippedSongs).toBe(0);

    const target = memory();
    const all: BackupPart[] = ['progress', 'songs', 'games', 'settings', 'calibration'];
    applyBackup(parsed, new Set(all), target.storage);

    expect(target.read(PROGRESS_KEY)).toEqual({ ...sampleProgress(), $v: 1 });
    // plan dnia nie jest w kopii — po wczytaniu postępów układa się od nowa
    expect(parsed.stores).not.toHaveProperty('pianople.daily.v1');
    expect(target.read('pianople.daily.v1')).toEqual({ $v: 1 });
    expect(target.read(USERSONGS_KEY)).toEqual({ songs: [validSong], $v: 1 });
    expect(target.read('pianople.practice.v1')).toEqual({ ...practice, $v: 1 });
    expect(target.read('pianople.plans.v1')).toEqual({ ...plans, $v: 1 });
    for (const [key, value] of Object.entries(gameStores)) expect(target.read(key)).toEqual({ ...value, $v: 1 });
    expect(target.read(SETTINGS_KEY)).toEqual({ ...JSON.parse(JSON.stringify(sampleSettings)), $v: 1 });
  });

  it('zapisuje tylko wybrane części i pomija nieznane klucze', () => {
    progressStore.set(sampleProgress());
    settingsStore.set(sampleSettings);
    const raw = JSON.parse(exportBackup({ storage: memory(gameStores).storage })) as Record<string, unknown>;
    const stores = raw.stores as Record<string, unknown>;
    stores['pianople.unknown.v1'] = { secret: true };
    stores['pianople.progress.v1'] = { ...(stores['pianople.progress.v1'] as object), extra: 'ignored' };
    const parsed = parseBackup(JSON.stringify(raw));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.stores).not.toHaveProperty('pianople.unknown.v1');
    expect(parsed.stores[PROGRESS_KEY]).not.toHaveProperty('extra');

    const target = memory();
    applyBackup(parsed, new Set<BackupPart>(['games']), target.storage);
    expect(target.keys().sort()).toEqual(Object.keys(gameStores).sort());
    expect(target.has('pianople.unknown.v1')).toBe(false);
  });

  it('liczy lekcje, utwory i odznaki w opisie części', () => {
    progressStore.set(sampleProgress());
    settingsStore.set(sampleSettings);
    const parsed = parseBackup(exportBackup({ storage: memory().storage }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const progress = parsed.parts.find((p) => p.part === 'progress');
    expect(progress).toMatchObject({ label: 'Postępy i odznaki', detail: '2 lekcje, 1 utwór, 3 odznaki', defaultOn: true });
    const calibration = parsed.parts.find((p) => p.part === 'calibration');
    expect(calibration).toMatchObject({ detail: 'czułość 62, opóźnienie 55 ms, A4 442 Hz', defaultOn: false });
    expect(parsed.parts.find((p) => p.part === 'settings')).toMatchObject({ detail: 'widok, nazwy dźwięków, cel dnia' });
  });

  it('wczytuje starą kopię w wersji 1', () => {
    progressStore.set(sampleProgress());
    const text = exportProgress(sampleProgress(), new Date('2026-10-21T10:00:00.000Z'));
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.version).toBe(1);
    expect(parsed.exportedAt).toBe(Date.parse('2026-10-21T10:00:00.000Z'));
    expect(parsed.stores[PROGRESS_KEY]).toEqual(sampleProgress());
    expect(parsed.parts.map((p) => p.part)).toEqual(['progress']);
    expect(parsed.skippedSongs).toBe(0);

    const target = memory();
    applyBackup(parsed, new Set<BackupPart>(['progress']), target.storage);
    expect(target.read(PROGRESS_KEY)).toEqual({ ...sampleProgress(), $v: 1 });
  });

  it('odrzuca niepoprawny JSON, obcą aplikację i złą wersję', () => {
    expect(parseBackup('to nie json')).toMatchObject({ ok: false, error: 'Plik nie jest poprawnym JSON-em.' });
    expect(parseBackup('[]')).toMatchObject({ ok: false, error: 'Kopia zapasowa musi być obiektem.' });
    expect(parseBackup(JSON.stringify({ app: 'inna', version: 2 }))).toMatchObject({
      ok: false,
      error: 'To nie jest kopia zapasowa Pianople.',
    });
    expect(parseBackup(JSON.stringify({ app: 'pianople', version: 9, exportedAt: '2026-10-21T10:00:00.000Z', stores: {} }))).toMatchObject({
      ok: false,
      error: 'Nieobsługiwana wersja kopii zapasowej.',
    });
    expect(parseBackup(JSON.stringify({ app: 'pianople', version: 2, exportedAt: 'wczoraj', stores: {} }))).toMatchObject({
      ok: false,
      error: 'Brak prawidłowej daty eksportu.',
    });
    expect(parseBackup(JSON.stringify({ app: 'pianople', version: 2, exportedAt: '2026-10-21T10:00:00.000Z' }))).toMatchObject({
      ok: false,
      error: 'Kopia zapasowa nie zawiera danych.',
    });
  });

  it('pomija błędny utwór użytkownika i liczy go', () => {
    const raw = JSON.parse(exportBackup({ storage: memory().storage })) as { stores: Record<string, { songs: unknown[] }> };
    raw.stores[USERSONGS_KEY].songs = [validSong, { ...validSong, id: 'user-bad', R: 'C4w | C4q | C4w' }];
    const parsed = parseBackup(JSON.stringify(raw));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.skippedSongs).toBe(1);
    expect((parsed.stores[USERSONGS_KEY] as { songs: unknown[] }).songs).toHaveLength(1);
    expect(parsed.parts.find((p) => p.part === 'songs')).toMatchObject({
      detail: '1 utwór (1 pominięty — błędny zapis)',
      defaultOn: true,
    });
  });

  it('czyści uszkodzone sklepy zamiast przenosić je do pamięci', () => {
    const raw = JSON.parse(exportBackup({ storage: memory().storage })) as { stores: Record<string, unknown> };
    raw.stores['pianople.daily.v1'] = { '2026-10-22': 5 };
    raw.stores['pianople.plans.v1'] = { songs: null };
    raw.stores['pianople.practice.v1'] = { songs: { ok: { from: 1, to: 2, loop: false, accel: false }, zly: { from: 'x' } } };
    raw.stores['pianople.drills.v1'] = { tech: { a: record, b: { best: 'dużo' } }, levels: [] };
    raw.stores['pianople.technique.v1'] = { kind: 'nie-ma-takiego', key: 'c-dur', hands: 'p' };
    raw.stores['pianople.sight.v1'] = 'rytm';
    const parsed = parseBackup(JSON.stringify(raw));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.stores).not.toHaveProperty('pianople.daily.v1');
    expect(parsed.stores['pianople.plans.v1']).toEqual({});
    expect(parsed.stores['pianople.practice.v1']).toEqual({ songs: { ok: { from: 1, to: 2, loop: false, accel: false } } });
    expect(parsed.stores['pianople.drills.v1']).toEqual({ tech: { a: record } });
    expect(parsed.stores['pianople.technique.v1']).toEqual({ key: 'c-dur', hands: 'p' });
    expect(parsed.stores).not.toHaveProperty('pianople.sight.v1');
  });

  it('nie zostawia połowy importu, gdy zabraknie miejsca', () => {
    progressStore.set(sampleProgress());
    userSongsStore.set({ songs: [validSong] });
    const parsed = parseBackup(exportBackup({ storage: memory(gameStores).storage }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const oldProgress = { lessons: {}, songs: {}, practiceSeconds: 1, days: [], history: [], daySeconds: {}, achievements: {} };
    const target = memory({ [PROGRESS_KEY]: oldProgress, 'pianople.daily.v1': { '2026-10-21': { date: '2026-10-21' } } }, USERSONGS_KEY);
    expect(() => applyBackup(parsed, new Set<BackupPart>(['progress', 'songs', 'games']), target.storage)).toThrow('QuotaExceededError');
    expect(target.read(PROGRESS_KEY)).toEqual(oldProgress);
    expect(target.read('pianople.daily.v1')).toEqual({ '2026-10-21': { date: '2026-10-21' } });
    expect(target.has(USERSONGS_KEY)).toBe(false);
    for (const key of Object.keys(gameStores)) expect(target.has(key)).toBe(false);
  });

  it('nie przenosi daty ostatniej kopii z innego urządzenia', () => {
    settingsStore.set({ ...sampleSettings, lastBackupAt: 1_760_000_000_000 });
    const parsed = parseBackup(exportBackup({ storage: memory().storage }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    settingsStore.set({ ...DEFAULT_SETTINGS, lastBackupAt: 1_770_000_000_000 });
    const target = memory();
    applyBackup(parsed, new Set<BackupPart>(['settings']), target.storage);
    expect((target.read(SETTINGS_KEY) as Settings).lastBackupAt).toBe(1_770_000_000_000);
  });

  it('nie nadpisuje kalibracji, gdy wybrano same ustawienia', () => {
    settingsStore.set(sampleSettings);
    const parsed = parseBackup(exportBackup({ storage: memory().storage }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    settingsStore.set({ ...DEFAULT_SETTINGS, a4: 430, sensitivity: 0.3, latencyMs: 20, onboarded: true, seenVersion: '0.1.0' });
    const target = memory();
    applyBackup(parsed, new Set<BackupPart>(['settings']), target.storage);

    const saved = target.read(SETTINGS_KEY) as Settings;
    expect(saved.naming).toBe('intl');
    expect(saved.dailyGoalMin).toBe(20);
    expect(saved.a4).toBe(430);
    expect(saved.sensitivity).toBe(0.3);
    expect(saved.latencyMs).toBe(20);
    expect(saved.onboarded).toBe(true);
    expect(saved.seenVersion).toBe('0.1.0');
  });

  it('kalibracja podmienia tylko trzy pola, a scalanie ustawień zachowuje onboarded i seenVersion', () => {
    settingsStore.set(sampleSettings);
    const parsed = parseBackup(exportBackup({ storage: memory().storage }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    settingsStore.set({ ...DEFAULT_SETTINGS, a4: 430, sensitivity: 0.3, latencyMs: 20, onboarded: true, seenVersion: '0.1.0' });
    const target = memory();
    applyBackup(parsed, new Set<BackupPart>(['calibration']), target.storage);

    const saved = target.read(SETTINGS_KEY) as Settings;
    expect(saved.a4).toBe(442);
    expect(saved.sensitivity).toBe(0.62);
    expect(saved.latencyMs).toBe(55);
    expect(saved.naming).toBe(DEFAULT_SETTINGS.naming);
    expect(saved.dailyGoalMin).toBe(DEFAULT_SETTINGS.dailyGoalMin);
    expect(saved.onboarded).toBe(true);
    expect(saved.seenVersion).toBe('0.1.0');
  });

  it('stempluje $v w każdym payloadzie i nie eksportuje kopii ratunkowych', () => {
    progressStore.set(sampleProgress());
    settingsStore.set(sampleSettings);
    userSongsStore.set({ songs: [validSong] });
    const source = memory({
      'pianople.practice.v1': { songs: {} },
      'pianople.plans.v1': { songs: {} },
      ...gameStores,
      [`${PROGRESS_KEY}${RESCUE_SUFFIX}`]: '{"stary":true}',
    });

    const raw = JSON.parse(exportBackup({ storage: source.storage })) as { stores: Record<string, Record<string, unknown>> };
    expect(Object.keys(raw.stores).length).toBeGreaterThan(0);
    for (const [key, value] of Object.entries(raw.stores)) expect(value.$v, key).toBe(1);
    expect(Object.keys(raw.stores).some((key) => key.endsWith(RESCUE_SUFFIX))).toBe(false);
  });

  it('wczytuje kopię 0.2.0 bez $v w payloadach', () => {
    progressStore.set(sampleProgress());
    userSongsStore.set({ songs: [validSong] });
    const raw = JSON.parse(exportBackup({ storage: memory(gameStores).storage })) as { stores: Record<string, unknown> };
    for (const value of Object.values(raw.stores)) {
      if (value && typeof value === 'object') delete (value as Record<string, unknown>).$v;
    }

    const parsed = parseBackup(JSON.stringify(raw));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const target = memory();
    applyBackup(parsed, new Set<BackupPart>(['progress', 'songs', 'games']), target.storage);
    expect(target.read(PROGRESS_KEY)).toEqual({ ...sampleProgress(), $v: 1 });
    expect((target.read(USERSONGS_KEY) as Record<string, unknown>).$v).toBe(1);
  });

  it('odrzuca payload z nowszą wersją schematu', () => {
    progressStore.set(sampleProgress());
    const raw = JSON.parse(exportBackup({ storage: memory(gameStores).storage })) as { stores: Record<string, unknown> };
    (raw.stores[PROGRESS_KEY] as Record<string, unknown>).$v = 2;
    expect(parseBackup(JSON.stringify(raw))).toMatchObject({ ok: false, error: 'Kopia z nowszej wersji aplikacji.' });
  });

  it('po imporcie odczyt przez loadStore daje status ok', () => {
    progressStore.set(sampleProgress());
    userSongsStore.set({ songs: [validSong] });
    const parsed = parseBackup(exportBackup({ storage: memory(gameStores).storage }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const target = memory();
    applyBackup(parsed, new Set<BackupPart>(['progress', 'songs', 'games', 'settings']), target.storage);
    const loaded = loadStore(progressSchema, target.storage);
    expect(loaded.status).toBe('ok');
    expect(loaded.writeBlocked).toBe(false);
    expect(loaded.data).toEqual(sampleProgress());
  });

  it('nie rusza kopii ratunkowej przy imporcie', () => {
    progressStore.set(sampleProgress());
    const parsed = parseBackup(exportBackup({ storage: memory(gameStores).storage }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const rescueKey = `${PROGRESS_KEY}${RESCUE_SUFFIX}`;
    const target = memory({ [rescueKey]: '{"stary":true}' });
    applyBackup(parsed, new Set<BackupPart>(['progress']), target.storage);
    expect(target.storage.getItem(rescueKey)).toBe('{"stary":true}');
  });

  it('pomija sklep z nowszym $v i oznacza problem w pliku', () => {
    const source = memory({ 'pianople.ear.v1': { $v: 2, best: {} } });
    const raw = JSON.parse(exportBackup({ storage: source.storage })) as {
      stores: Record<string, unknown>;
      problems?: unknown;
    };
    expect(raw.stores).not.toHaveProperty('pianople.ear.v1');
    expect(raw.problems).toEqual([{ key: 'pianople.ear.v1', status: 'blocked' }]);
  });

  it('przenosi widok biblioteki w części ustawień', () => {
    settingsStore.set(sampleSettings);
    const source = memory({
      'pianople.library.v1': { view: 'grid', sort: 'title' },
      'pianople.settings.v1': sampleSettings,
    });
    const parsed = parseBackup(exportBackup({ storage: source.storage }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const target = memory();
    applyBackup(parsed, new Set<BackupPart>(['settings']), target.storage);
    expect(target.read('pianople.library.v1')).toEqual({ view: 'grid', sort: 'title', $v: 1 });
  });
});

describe('etykieta ostatniej kopii', () => {
  const now = new Date(2026, 9, 21, 12, 0);

  it('odmienia dni i pokazuje datę przy starszej kopii', () => {
    expect(lastBackupLabel(undefined, now)).toBe('Nie masz jeszcze kopii');
    expect(lastBackupLabel(new Date(2026, 9, 21, 8, 0).getTime(), now)).toBe('Ostatnia kopia: dziś');
    expect(lastBackupLabel(new Date(2026, 9, 20, 23, 0).getTime(), now)).toBe('Ostatnia kopia: wczoraj');
    expect(lastBackupLabel(new Date(2026, 9, 18, 12, 0).getTime(), now)).toBe('Ostatnia kopia: 3 dni temu');
    expect(lastBackupLabel(new Date(2026, 8, 21, 12, 0).getTime(), now)).toBe('Ostatnia kopia: 21.09.2026');
  });
});
