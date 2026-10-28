import { describe, expect, it, vi } from 'vitest';
import type { GraphModel } from '@tensorflow/tfjs-converter';
import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-cpu';
import { MODEL_SAMPLE_RATE, loadModel, runModel } from '../src/audio/transcribe/basicPitch';
import type { Posteriorgram, TranscribedNote } from '../src/audio/transcribe/notes';
import { readSlice, sliceKind } from '../src/audio/transcribe/slice';
import { RunGuard, clipFragmentNotes, defaultFragment, isAudioFile, recognitionEstimate } from '../src/ui/ImportMidiDialog';

// Modelu nie ma w teście — liczy się tylko pamiętanie obietnicy ładowania.
vi.mock('@tensorflow/tfjs-converter', () => ({ loadGraphModel: vi.fn() }));

function note(midi: number, start: number, end: number): TranscribedNote {
  return { midi, start, end, velocity: 0.8 };
}

describe('wybór fragmentu nagrania', () => {
  it('domyślnie całość do 4 min, inaczej pierwsze 3 min', () => {
    expect(defaultFragment(90)).toEqual([0, 90]);
    expect(defaultFragment(240)).toEqual([0, 240]);
    expect(defaultFragment(240.5)).toEqual([0, 180]);
    expect(defaultFragment(15 * 60)).toEqual([0, 180]);
    expect(defaultFragment(-5)).toEqual([0, 0]);
  });

  it('szacuje czas tylko dla fragmentów dłuższych niż minuta', () => {
    expect(recognitionEstimate(60)).toBeNull();
    expect(recognitionEstimate(61)).toContain('może potrwać ok. 1 min');
    expect(recognitionEstimate(180)).toContain('może potrwać ok. 3 min');
  });
});

describe('filtr nut fragmentu', () => {
  it('nuta zaczęta tuż przed fragmentem przesuwa się na jego początek', () => {
    const source = [note(60, 9.9, 12)];
    const out = clipFragmentNotes(source, 10, 14);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ midi: 60, start: 0, end: 2 });
    // wejście zostaje bez zmian
    expect(source[0].start).toBe(9.9);
  });

  it('dłuższe wybrzmienie sprzed fragmentu jest pomijane', () => {
    expect(clipFragmentNotes([note(60, 9.7, 12), note(62, 5, 9.99)], 10, 14)).toEqual([]);
  });

  it('przycina koniec nuty i pomija nuty poza fragmentem', () => {
    const out = clipFragmentNotes([note(64, 10.5, 16), note(67, 14, 15), note(69, 8, 9)], 10, 14);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ midi: 64, start: 0.5, end: 4 });
  });
});

describe('token przebiegu', () => {
  it('tylko ostatni przebieg jest bieżący, a Przerwij unieważnia go', () => {
    const guard = new RunGuard();
    const first = guard.start();
    const second = guard.start();
    expect(guard.isCurrent(first)).toBe(false);
    expect(guard.isCurrent(second)).toBe(true);
    guard.cancel();
    expect(guard.isCurrent(second)).toBe(false);
    const third = guard.start();
    expect(guard.isCurrent(second)).toBe(false);
    expect(guard.isCurrent(third)).toBe(true);
  });
});

describe('model Basic Pitch', () => {
  it('po odrzuceniu ładowania następna próba ładuje model od nowa', async () => {
    const converter = await import('@tensorflow/tfjs-converter');
    const loader = vi.mocked(converter.loadGraphModel);
    loader.mockReset();
    loader.mockRejectedValueOnce(new Error('brak sieci'));
    loader.mockResolvedValueOnce({} as never);

    await expect(loadModel('model.json')).rejects.toThrow('brak sieci');
    await expect(loadModel('model.json')).resolves.toEqual({});
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('runModel liczy okna partiami i respektuje Przerwij', async () => {
    await tf.setBackend('cpu');
    const seen: number[] = [];
    const fake = {
      execute(input: tf.Tensor) {
        const batch = input.shape[0];
        seen.push(batch);
        return [tf.zeros([batch, 172, 88]), tf.zeros([batch, 172, 88])];
      },
    } as unknown as GraphModel;

    const audio = new Float32Array(MODEL_SAMPLE_RATE * 12);
    const post: Posteriorgram = await runModel(fake, audio);
    expect(seen.length).toBeGreaterThan(1);
    expect(Math.max(...seen)).toBeLessThanOrEqual(4);
    expect(post.T).toBeGreaterThan(0);
    expect(post.T).toBeLessThanOrEqual(Math.floor(audio.length / 256) + 1);

    const abort = new AbortController();
    abort.abort();
    await expect(runModel(fake, audio, { signal: abort.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('formaty i części długich nagrań', () => {
  it('MP4 i MOV to nagrania (dźwięk z filmu), MIDI nie', () => {
    expect(isAudioFile({ name: 'koncert.mp4', type: 'video/mp4' })).toBe(true);
    expect(isAudioFile({ name: 'film', type: 'video/quicktime' })).toBe(true);
    expect(isAudioFile({ name: 'utwor.MOV', type: '' })).toBe(true);
    expect(isAudioFile({ name: 'utwor.mid', type: 'audio/midi' })).toBe(false);
  });

  it('część da się wczytać tylko z MP3 i WAV', () => {
    expect(sliceKind({ name: 'a.mp3', type: '' })).toBe('mp3');
    expect(sliceKind({ name: 'a', type: 'audio/wav' })).toBe('wav');
    expect(sliceKind({ name: 'a.mp4', type: 'video/mp4' })).toBeNull();
    expect(sliceKind({ name: 'a.m4a', type: 'audio/mp4' })).toBeNull();
  });

  it('WAV: wycinek ma poprawny nagłówek i próbki z wybranego miejsca', async () => {
    const rate = 8000;
    const samples = rate * 10;
    const fmt = [...'fmt '].map((c) => c.charCodeAt(0));
    const buf = new ArrayBuffer(12 + 8 + 16 + 8 + samples * 2);
    const v = new DataView(buf);
    const put = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
    put(0, 'RIFF');
    v.setUint32(4, buf.byteLength - 8, true);
    put(8, 'WAVE');
    fmt.forEach((c, i) => v.setUint8(12 + i, c));
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    put(36, 'data');
    v.setUint32(40, samples * 2, true);
    // próbka = numer sekundy
    for (let i = 0; i < samples; i++) v.setInt16(44 + i * 2, Math.floor(i / rate), true);
    const out = new DataView(await readSlice(new Blob([buf]), 'wav', 3, 2, 10));
    expect(String.fromCharCode(out.getUint8(0), out.getUint8(1), out.getUint8(2), out.getUint8(3))).toBe('RIFF');
    expect(out.getUint32(40, true)).toBe(rate * 2 * 2);
    expect(out.byteLength).toBe(44 + rate * 2 * 2);
    expect(out.getInt16(44, true)).toBe(3);
    expect(out.getInt16(out.byteLength - 2, true)).toBe(4);
  });

  it('MP3: wycinek proporcjonalny do czasu', async () => {
    const blob = new Blob([new Uint8Array(1000)]);
    expect((await readSlice(blob, 'mp3', 15, 30, 60)).byteLength).toBe(500);
    expect((await readSlice(blob, 'mp3', 50, 30, 60)).byteLength).toBe(167);
  });
});
