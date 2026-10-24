import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeStream, FakeWorker, FakeWorkletNode, flush, installFakeBrowser, type FakeEnv } from './helpers/fakeBrowser';

type Engine = (typeof import('../src/audio/AudioEngine'))['audio'];

let env: FakeEnv;
let audio: Engine;
const saved = ['window', 'document', 'navigator', 'Worker', 'AudioWorkletNode', 'performance'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const);

beforeEach(async () => {
  env = installFakeBrowser();
  vi.resetModules();
  audio = (await import('../src/audio/AudioEngine')).audio;
});

afterEach(() => {
  for (const [k, d] of saved) {
    if (d) Object.defineProperty(globalThis, k, d);
    else delete (globalThis as Record<string, unknown>)[k];
  }
});

/** Uruchamia mikrofon do końca (zgoda od razu). */
async function micOn(): Promise<FakeStream> {
  const p = audio.startMic({ a4: 440, sensitivity: 0.5, latencyMs: 40 });
  await flush();
  const stream = new FakeStream();
  env.gum.at(-1)!.resolve(stream);
  await p;
  return stream;
}

describe('AudioEngine (atrapy przeglądarki)', () => {
  it('stopMic w trakcie pytania o zgodę: strumień zatrzymany, mikrofon zostaje wyłączony', async () => {
    const p = audio.startMic();
    await flush();
    expect(audio.micState).toBe('starting');
    audio.stopMic();
    const stream = new FakeStream();
    env.gum[0].resolve(stream);
    await p;
    expect(stream.track.stopped).toBe(true);
    expect(audio.micState).toBe('off');
    expect(FakeWorker.all.flatMap((w) => w.ofType('init'))).toHaveLength(0);
  });

  it('błąd przy podłączaniu: strumień zatrzymany (dioda mikrofonu gaśnie), stan błędu', async () => {
    env.addModule = () => Promise.reject(new Error('worklet nie wczytany'));
    const stream = await micOn();
    expect(audio.micState).toBe('error');
    expect(stream.track.stopped).toBe(true);
  });

  it('martwy worker: nowy na tym samym strumieniu z ustawieniami i podpowiedzią; po 3 restartach błąd', async () => {
    audio.configure({ tuning: { fluxK: 2.4 } });
    const stream = await micOn();
    expect(audio.micState).toBe('on');
    const w0 = FakeWorker.all[0];
    expect(w0.ofType('init')[0]).toMatchObject({ sampleRate: 48000, latency: 0.04, tuning: { fluxK: 2.4 } });
    audio.setExpected([60, 64], [64]);
    const node = FakeWorkletNode.all[0];
    const portsBefore = node.messages.length;
    w0.onerror!({ message: 'boom' });
    expect(w0.terminated).toBe(true);
    const w1 = FakeWorker.all[1];
    expect(w1.ofType('init')[0]).toHaveProperty('port');
    expect(w1.ofType('expected')[0]).toEqual({ type: 'expected', midis: [60, 64], strikes: [64] });
    expect(node.messages.length).toBe(portsBefore + 1);
    expect(stream.track.stopped).toBe(false);
    // wiadomości martwego workera nic już nie zmieniają
    w0.emit({ type: 'frame', time: 1, active: [60], levelDb: -20, events: [], pitch: null });
    expect(audio.lastFrame).toBeNull();
    w1.emit({ type: 'error', message: 'seria', fatal: true });
    FakeWorker.all[2].onerror!({ message: 'boom' });
    expect(audio.micState).toBe('on');
    FakeWorker.all[3].onerror!({ message: 'boom' });
    expect(audio.micState).toBe('error');
    expect(stream.track.stopped).toBe(true);
  });

  it('ścieżka wyciszona bez „unmute”: po 5 s jedna próba z nowym strumieniem, potem czekanie na dotknięcie', async () => {
    const s1 = await micOn();
    const watchdog = env.intervals[0];
    const frame = () => FakeWorker.all.at(-1)!.emit({ type: 'frame', time: 1, active: [], levelDb: -60, events: [], pitch: null });
    s1.track.muted = true;
    env.now += 1000;
    frame();
    watchdog();
    expect(env.gum).toHaveLength(1);
    env.now += 5000;
    frame();
    watchdog();
    await flush();
    expect(env.gum).toHaveLength(2);
    const s2 = new FakeStream();
    s2.track.muted = true;
    env.gum[1].resolve(s2);
    await flush(30);
    expect(s1.track.stopped).toBe(true);
    env.now += 1000;
    frame();
    watchdog();
    env.now += 5000;
    frame();
    watchdog();
    await flush();
    expect(env.gum).toHaveLength(2);
    expect(audio.micState).toBe('paused');
    expect(env.listeners.get('pointerdown')?.length).toBe(1);
  });

  it('ScriptProcessor: paczka ma czas przechwycenia, nie odtwarzania', async () => {
    env.worklet = false;
    await micOn();
    const ctx = env.ctxs[0];
    ctx.currentTime = 10;
    const sp = ctx.scriptProcessors[0] as { onaudioprocess: (e: unknown) => void };
    sp.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(1024) }, playbackTime: 10.1 });
    const msg = FakeWorker.all[0].ofType('audio')[0];
    expect(msg.time).toBeCloseTo(10 - 1024 / 48000, 9);
  });

  it('opóźnienie z workera, reset detektora i progi w konfiguracji', async () => {
    await micOn();
    const w = FakeWorker.all[0];
    const estimate = { latencyMs: 118, pairs: 6, spreadMs: 1.5, source: 'clicks' as const };
    let seen: unknown = null;
    audio.onClickHeard(() => (seen = audio.measuredLatency));
    w.emit({ type: 'latency', estimate, applied: 0.09 });
    w.emit({ type: 'click', when: 3, delay: 0.118 });
    expect(seen).toEqual(estimate);
    expect(audio.appliedLatency).toBe(0.09);
    audio.resetDetector();
    expect(w.ofType('reset')).toHaveLength(1);
    audio.configure({ tuning: { riseNew: 0.45 } });
    expect(w.ofType('config').at(-1)).toMatchObject({ tuning: { riseNew: 0.45 } });
  });

  it('gra swobodna: konfiguracja tylko przy zmianie, nowy worker dostaje ją w init', async () => {
    audio.setFreePlay(true);
    await micOn();
    const w0 = FakeWorker.all[0];
    expect(w0.ofType('init')[0]).toMatchObject({ freePlay: true });
    audio.setFreePlay(true);
    audio.setFreePlay(false);
    expect(w0.ofType('config').filter((c) => 'freePlay' in c)).toEqual([{ type: 'config', freePlay: false }]);
    audio.setFreePlay(true);
    w0.onerror!({ message: 'boom' });
    expect(FakeWorker.all[1].ofType('init')[0]).toMatchObject({ freePlay: true });
    audio.setFreePlay(false);
    FakeWorker.all[1].onerror!({ message: 'boom' });
    expect(FakeWorker.all[2].ofType('init')[0]).not.toHaveProperty('freePlay');
  });

  it('syntezator gra w stroju z kalibracji (A4 z konfiguracji), poza zakresem 440', async () => {
    await micOn();
    expect(audio.synth?.tuning).toBe(440);
    audio.configure({ a4: 443.5 });
    expect(audio.synth?.tuning).toBe(443.5);
    audio.configure({ a4: Number.NaN });
    expect(audio.synth?.tuning).toBe(440);
  });
});
