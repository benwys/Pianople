import { describe, expect, it } from 'vitest';
import { centsFrom, checkChord, estimateA4, estimateLatency, latencyFromClicks, median, percentile, recommendSensitivity } from '../src/audio/calibration';

describe('percentile / median', () => {
  it('interpoluje wartości i obsługuje krańce zakresu', () => {
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(percentile([1, 2, 3, 4], 0)).toBe(1);
    expect(percentile([1, 2, 3, 4], 1)).toBe(4);
    expect(percentile([1, 2, 3, 4], 0.9)).toBeCloseTo(3.7, 10);
    expect(percentile([1, 2, 3, 4], -1)).toBe(1);
    expect(percentile([1, 2, 3, 4], 2)).toBe(4);
    expect(percentile([5], 0.9)).toBe(5);
  });

  it('pomija NaN i zwraca NaN dla pustych danych', () => {
    expect(percentile([], 0.5)).toBeNaN();
    expect(percentile([NaN, NaN], 0.5)).toBeNaN();
    expect(percentile([1, NaN, 3], 0.5)).toBe(2);
    expect(median([])).toBeNaN();
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });
});

describe('recommendSensitivity', () => {
  const base = { noiseMedianDb: -60, noiseP90Db: -50, noteLevelsDb: [], falseEvents: 0, misses: 0, current: 0.5 };

  it('zostawia bieżącą wartość bez danych', () => {
    expect(recommendSensitivity(base)).toBe(0.5);
    expect(recommendSensitivity({ ...base, current: 0.53 })).toBe(0.55);
    expect(recommendSensitivity({ ...base, noiseMedianDb: NaN, noiseP90Db: NaN, noteLevelsDb: [-40] })).toBe(0.5);
  });

  it('obniża czułość przy fałszywych dźwiękach w ciszy', () => {
    expect(recommendSensitivity({ ...base, current: 0.6, falseEvents: 6 })).toBeCloseTo(0.4, 10);
    expect(recommendSensitivity({ ...base, current: 0.6, falseEvents: 2 })).toBeCloseTo(0.5, 10);
    expect(recommendSensitivity({ ...base, current: 0.2, falseEvents: 20 })).toBe(0.2);
  });

  it('podnosi czułość przy małym zapasie nad szumem', () => {
    expect(recommendSensitivity({ ...base, noteLevelsDb: [-40] })).toBeCloseTo(0.7, 10); // zapas 10 dB
    expect(recommendSensitivity({ ...base, noteLevelsDb: [-34] })).toBeCloseTo(0.6, 10); // zapas 16 dB
    expect(recommendSensitivity({ ...base, noteLevelsDb: [-30] })).toBeCloseTo(0.5, 10); // zapas 20 dB
  });

  it('podnosi czułość przy pominiętych dźwiękach, ale nie ponad 0,9', () => {
    expect(recommendSensitivity({ ...base, misses: 3 })).toBeCloseTo(0.7, 10);
    expect(recommendSensitivity({ ...base, current: 0.8, misses: 2 })).toBe(0.9);
    expect(recommendSensitivity({ ...base, current: 0.85, noteLevelsDb: [-45], misses: 2 })).toBe(0.9);
  });

  it('delikatnie obniża przy bardzo głośnym stałym tle', () => {
    expect(recommendSensitivity({ ...base, noiseMedianDb: -30, noiseP90Db: -20, noteLevelsDb: [-10] })).toBeCloseTo(0.65, 10);
  });
});

describe('estimateA4', () => {
  it('wymaga co najmniej 15 skończonych próbek', () => {
    expect(estimateA4(Array(14).fill(0), 440)).toBeNull();
    expect(estimateA4([...Array(14).fill(0), NaN], 440)).toBeNull();
    expect(estimateA4([...Array(14).fill(0), 0], 440)).toBe(440);
  });

  it('liczy medianę centów i zaokrągla do 0,1 Hz', () => {
    expect(estimateA4(Array(15).fill(0), 440)).toBe(440);
    expect(estimateA4(Array(15).fill(20), 440)).toBe(445.1);
    expect(estimateA4(Array(15).fill(-20), 440)).toBe(434.9);
  });

  it('ogranicza A4 do 415–466 Hz', () => {
    expect(estimateA4(Array(15).fill(200), 440)).toBe(466);
    expect(estimateA4(Array(15).fill(-200), 440)).toBe(415);
  });
});

describe('estimateLatency', () => {
  const clicks = [10, 10.75, 11.5, 12.25, 13];

  it('zwraca null przy zbyt małej liczbie par', () => {
    expect(estimateLatency({ clickTimes: clicks.slice(0, 4), eventTimes: clicks.slice(0, 4).map((t) => t + 0.03), outputLatency: 0, currentLatencyMs: 40 })).toBeNull();
    expect(estimateLatency({ clickTimes: clicks, eventTimes: clicks.map((t) => t + 0.3), outputLatency: 0, currentLatencyMs: 40 })).toBeNull();
  });

  it('mierzy stałą odchyłkę i zaokrągla do 10 ms', () => {
    const result = estimateLatency({
      clickTimes: clicks,
      eventTimes: clicks.map((t) => t + 0.03),
      outputLatency: 0.02,
      currentLatencyMs: 40,
    });
    expect(result).not.toBeNull();
    expect(result!.latencyMs).toBe(70);
    expect(result!.pairs).toBe(5);
    expect(result!.spreadMs).toBe(0);
  });

  it('kompensuje opóźnienie wyjścia kliknięcia', () => {
    const result = estimateLatency({
      clickTimes: clicks,
      eventTimes: clicks.map((t) => t + 0.13),
      outputLatency: 0.1,
      currentLatencyMs: 40,
    });
    expect(result!.latencyMs).toBe(170);
  });

  it('odrzuca odstające pary, ale wymaga 5 poprawnych', () => {
    const inliers = clicks.map((t) => t + 0.03);
    const result = estimateLatency({
      clickTimes: clicks,
      eventTimes: [...inliers, clicks[0] + 0.2],
      outputLatency: 0.02,
      currentLatencyMs: 40,
    });
    expect(result!.pairs).toBe(5);
    expect(result!.latencyMs).toBe(70);

    const tooFew = estimateLatency({
      clickTimes: clicks,
      eventTimes: [...inliers.slice(0, 4), clicks[0] + 0.2],
      outputLatency: 0.02,
      currentLatencyMs: 40,
    });
    expect(tooFew).toBeNull();
  });

  it('ogranicza wynik do 0–200 ms', () => {
    const high = estimateLatency({
      clickTimes: clicks,
      eventTimes: clicks.map((t) => t + 0.2),
      outputLatency: 0,
      currentLatencyMs: 190,
    });
    expect(high!.latencyMs).toBe(200);

    const low = estimateLatency({
      clickTimes: clicks,
      eventTimes: clicks.map((t) => t - 0.2),
      outputLatency: 0,
      currentLatencyMs: 20,
    });
    expect(low!.latencyMs).toBe(0);
  });

  it('liczy odporny rozrzut', () => {
    const jitter = [0.03, 0.032, 0.034, 0.036, 0.038];
    const result = estimateLatency({
      clickTimes: clicks,
      eventTimes: clicks.map((t, i) => t + jitter[i]),
      outputLatency: 0.02,
      currentLatencyMs: 40,
    });
    expect(result!.latencyMs).toBe(70);
    expect(result!.spreadMs).toBe(3);
  });
});

describe('latencyFromClicks', () => {
  it('bierze medianę usłyszanych kliknięć z dokładnością do milisekundy', () => {
    const r = latencyFromClicks([0.0801, 0.0793, 0.0812, 0.0798, 0.0805, 0.0789, null, 0.0803]);
    expect(r).not.toBeNull();
    expect(r!.latencyMs).toBe(80);
    expect(r!.pairs).toBe(7);
    expect(r!.source).toBe('clicks');
    expect(r!.spreadMs).toBeLessThan(2);
  });

  it('odrzuca pojedyncze odstające pomiary (uderzenie klawisza w oknie kliknięcia)', () => {
    const r = latencyFromClicks([0.08, 0.081, 0.079, 0.08, 0.25, 0.082, 0.078]);
    expect(r!.latencyMs).toBe(80);
    expect(r!.pairs).toBe(6);
  });

  it('zwraca null, gdy mikrofon nie słyszy kliknięć albo pomiar jest niespójny', () => {
    expect(latencyFromClicks([null, null, null, null, null, null, null, null])).toBeNull();
    expect(latencyFromClicks([0.08, 0.08, 0.08, 0.08, null, null, null, null])).toBeNull();
    expect(latencyFromClicks([0.05, 0.07, 0.09, 0.11, 0.13, 0.15, 0.06, 0.12])).toBeNull();
  });

  it('ogranicza wynik do 0–200 ms', () => {
    expect(latencyFromClicks([0.25, 0.25, 0.25, 0.25, 0.25])!.latencyMs).toBe(200);
  });
});

describe('centsFrom', () => {
  it('liczy odchyłkę od dźwięku w danym stroju', () => {
    expect(centsFrom(440, 69, 440)).toBeCloseTo(0, 10);
    expect(centsFrom(261.6256, 60, 440)).toBeCloseTo(0, 3);
    expect(centsFrom(440 * Math.pow(2, 30 / 1200), 69, 440)).toBeCloseTo(30, 6);
    // pianino strojone do 432 Hz: C4 ok. −32 centy względem 440, 0 względem 432
    expect(centsFrom(256.87, 60, 440)).toBeCloseTo(-31.8, 1);
    expect(centsFrom(256.87, 60, 432)).toBeCloseTo(0, 1);
  });
});

describe('checkChord', () => {
  it('zalicza akord tylko przy jednoczesnym brzmieniu wszystkich dźwięków', () => {
    expect(checkChord([60, 64, 67], [[60], [60, 64], [60, 64, 67]])).toEqual({ ok: true, heard: [60, 64, 67], missing: [] });
    expect(checkChord([60, 64, 67], [[60], [64], [67]])).toEqual({ ok: false, heard: [60, 64, 67], missing: [] });
    expect(checkChord([60, 64, 67], [[60, 64]])).toEqual({ ok: false, heard: [60, 64], missing: [67] });
    expect(checkChord([60, 64, 67], [])).toEqual({ ok: false, heard: [], missing: [60, 64, 67] });
  });

  it('deduplikuje oczekiwane dźwięki i zachowuje ich kolejność', () => {
    expect(checkChord([67, 60, 64, 60], [[60, 64, 67]])).toEqual({ ok: true, heard: [67, 60, 64], missing: [] });
    expect(checkChord([], [[60]])).toEqual({ ok: false, heard: [], missing: [] });
  });
});
