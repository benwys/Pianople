import { describe, expect, it } from 'vitest';
import { decodeDiagWav, type DiagCapture } from '../src/audio/diag';
import { DEFAULT_SETTINGS } from '../src/store/settings';
import { decide, SIGNAL_DB, shouldKeepCapture, signalSeconds, type AutoDiagState } from '../src/ui/autoDiag';
import { diagFile } from '../src/ui/diagSend';

const base: AutoDiagState = {
  exercise: 'menuet-g',
  recordingFor: 'menuet-g',
  suppressed: null,
  diag: 'off',
  diagAuto: false,
  stopping: false,
  attempted: false,
  mic: true,
  loopback: false,
  enabled: true,
};

const online = { keep: true, online: true };

/** Nagranie bez prób (nie interesują nas w tych testach) i z podanymi zdarzeniami/poziomami. */
function capture(levels: [number, number][], on = false): DiagCapture {
  return {
    meta: {
      version: 1,
      sampleRate: 48000,
      init: { a4: 440, sensitivity: 0.5, latency: 0.04 },
      resets: [],
      bases: [],
      expected: [],
      configs: [],
      events: on ? [{ type: 'on', midi: 60, time: 0.1, velocity: 0.5, frame: 0.1 }] : [],
      levels,
      marks: [],
      context: { startedAt: '2026-10-28T10:00:00.000Z' },
      truncated: false,
    },
    samples: new Int16Array([0, 100, -100]),
  };
}

/** Poziomy co 50 ms: `n` wpisów o podanym poziomie. */
function levels(n: number, db: number): [number, number][] {
  return Array.from({ length: n }, (_, i) => [i * 0.05, db] as [number, number]);
}

describe('decyzja automatu nagrań', () => {
  it('jest domyślnie włączony', () => {
    expect(DEFAULT_SETTINGS.autoDiag).toBe(true);
  });

  it('wysyła po ćwiczeniu (gotowe nagranie automatyczne)', () => {
    expect(decide({ ...base, diag: 'ready', diagAuto: true }, online)).toBe('send');
  });

  it('pomija nagranie z samą ciszą', () => {
    expect(decide({ ...base, diag: 'ready', diagAuto: true }, { keep: false, online: true })).toBe('discard');
  });

  it('wysyła sygnał bez zdarzeń „on” (detektor nic nie usłyszał)', () => {
    const c = capture(levels(25, -50), false);
    expect(c.meta.events).toHaveLength(0);
    expect(shouldKeepCapture(c)).toBe(true);
    expect(decide({ ...base, diag: 'ready', diagAuto: true }, { keep: shouldKeepCapture(c), online: true })).toBe('send');
  });

  it('nie wysyła krótkiego ani cichego sygnału', () => {
    expect(shouldKeepCapture(capture(levels(19, -50), false))).toBe(false);
    expect(shouldKeepCapture(capture(levels(40, SIGNAL_DB - 5), false))).toBe(false);
    expect(shouldKeepCapture(capture([], true))).toBe(true);
    expect(signalSeconds(levels(20, -50))).toBeCloseTo(1);
  });

  it('po błędzie zostawia nagranie w kolejce i nie ponawia w pętli', () => {
    const ready = { ...base, diag: 'ready' as const, diagAuto: true, attempted: true };
    expect(decide(ready, online)).toBe('idle');
    // kolejne ćwiczenie (nowa okazja) resetuje `attempted` i ponawia wysyłkę
    expect(decide({ ...ready, attempted: false }, online)).toBe('send');
  });

  it('offline nie wysyła, a po powrocie sieci ponawia', () => {
    const ready = { ...base, diag: 'ready' as const, diagAuto: true };
    expect(decide(ready, { keep: true, online: false })).toBe('idle');
    expect(decide(ready, { keep: true, online: true })).toBe('send');
  });

  it('wyłączenie w Ustawieniach nie zaczyna nagrania i porzuca gotowe', () => {
    expect(decide({ ...base, enabled: false }, online)).toBe('idle');
    expect(decide({ ...base, enabled: false, diag: 'recording', diagAuto: true }, online)).toBe('stop');
    expect(decide({ ...base, enabled: false, diag: 'ready', diagAuto: true }, online)).toBe('discard');
  });

  it('zatrzymuje nagranie przy wyjściu z ćwiczenia, wyciszeniu i wyłączeniu mikrofonu', () => {
    const rec = { ...base, diag: 'recording' as const, diagAuto: true };
    expect(decide({ ...rec, exercise: 'inny' }, online)).toBe('stop');
    expect(decide({ ...rec, recordingFor: 'inny' }, online)).toBe('stop');
    expect(decide({ ...rec, suppressed: 'menuet-g' }, online)).toBe('stop');
    expect(decide({ ...rec, mic: false }, online)).toBe('stop');
    expect(decide({ ...rec, loopback: true }, online)).toBe('stop');
    expect(decide(rec, online)).toBe('idle');
  });

  it('zaczyna nagranie tylko przy włączonym mikrofonie i wolnym stanie', () => {
    expect(decide(base, online)).toBe('start');
    expect(decide({ ...base, mic: false }, online)).toBe('idle');
    expect(decide({ ...base, exercise: null }, online)).toBe('idle');
    expect(decide({ ...base, diag: 'recording', diagAuto: false }, online)).toBe('idle');
    expect(decide({ ...base, stopping: true }, online)).toBe('idle');
  });
});

describe('plik z części bez kopiowania próbek', () => {
  it('File składa się z nagłówka i próbek i daje się odczytać', async () => {
    const c = capture(levels(3, -40));
    const f = diagFile(c);
    expect(f.type).toBe('audio/wav');
    const bytes = new Uint8Array(await f.arrayBuffer());
    const d = decodeDiagWav(bytes);
    expect(d.sampleRate).toBe(48000);
    expect(Array.from(d.samples)).toEqual([0, 100 / 32768, -100 / 32768]);
    expect(d.meta.context).toEqual(c.meta.context);
  });
});
