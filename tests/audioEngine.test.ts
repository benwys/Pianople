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
  vi.useRealTimers();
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

function watchdogTick(): void {
  env.intervals[0]();
}

function frame(time = audio.now(), active: number[] = [], events: unknown[] = []): void {
  FakeWorker.all.at(-1)!.emit({ type: 'frame', time, active, levelDb: -60, events, pitch: null });
}

async function recoverGum(): Promise<FakeStream> {
  await flush();
  const stream = new FakeStream();
  env.gum.at(-1)!.resolve(stream);
  await flush(30);
  return stream;
}

describe('AudioEngine — watchdog i cisza workera', () => {
  it('2,5 s bez ramek restartuje worker i strumień, potem stan wraca na on', async () => {
    const s1 = await micOn();
    const w0 = FakeWorker.all[0];
    frame(1);
    env.now += 2400;
    watchdogTick();
    await flush();
    expect(env.gum).toHaveLength(1);
    expect(w0.terminated).toBe(false);

    env.now += 200;
    watchdogTick();
    await flush();
    expect(w0.terminated).toBe(true);
    expect(env.gum).toHaveLength(2);

    const s2 = await recoverGum();
    expect(audio.micState).toBe('on');
    expect(s1.track.stopped).toBe(true);
    expect(s2.track.stopped).toBe(false);
    expect(FakeWorker.all[1].ofType('init')).toHaveLength(1);
  });

  it('krótka cisza nie restartuje mikrofonu', async () => {
    await micOn();
    frame(1);
    env.now += 2400;
    frame(2);
    env.now += 2400;
    watchdogTick();
    await flush();
    expect(env.gum).toHaveLength(1);
    expect(FakeWorker.all[0].terminated).toBe(false);
    expect(audio.micState).toBe('on');
  });

  it('czwarte odzyskanie w minucie czeka na dotknięcie zamiast otwierać mikrofon', async () => {
    let stream = await micOn();
    for (let i = 0; i < 4; i++) {
      stream.track.readyState = 'ended';
      const p = audio.recover(`limit-${i}`);
      await flush();
      expect(env.gum).toHaveLength(i + 2);
      stream = await recoverGum();
      await p;
    }
    expect(audio.micState).toBe('on');

    stream.track.readyState = 'ended';
    watchdogTick();
    await flush();
    expect(env.gum).toHaveLength(5);
    expect(audio.micState).toBe('paused');
    expect(env.listeners.get('pointerdown')).toHaveLength(1);
  });
});

describe('AudioEngine — kontekst i gest', () => {
  it('onstatechange: suspended → paused i gest, running → on bez nowego strumienia', async () => {
    await micOn();
    const ctx = env.ctxs[0];
    ctx.state = 'suspended';
    ctx.onstatechange!();
    expect(audio.micState).toBe('paused');
    expect(env.listeners.get('pointerdown')).toHaveLength(1);
    expect(env.listeners.get('keydown')).toHaveLength(1);

    ctx.state = 'running';
    ctx.onstatechange!();
    expect(audio.micState).toBe('on');
    expect(env.gum).toHaveLength(1);
  });

  it('wiszące resume 1,5 s nie zostawia stanu starting', async () => {
    await audio.ensure();
    const ctx = env.ctxs[0];
    ctx.state = 'suspended';
    ctx.resume = () => new Promise<void>(() => undefined);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const p = audio.startMic();
    await flush();
    expect(audio.micState).toBe('starting');
    expect(env.gum).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1499);
    expect(audio.micState).toBe('starting');
    expect(env.gum).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(env.gum).toHaveLength(1);
    const stream = new FakeStream();
    env.gum[0].resolve(stream);
    await p;
    expect(audio.micState).toBe('paused');
    expect(env.listeners.get('pointerdown')).toHaveLength(1);
  });

  it('gest wznawia mikrofon dokładnie raz i zdejmuje nasłuchy', async () => {
    await micOn();
    const ctx = env.ctxs[0];
    ctx.state = 'suspended';
    ctx.onstatechange!();
    const recover = vi.spyOn(audio, 'recover').mockResolvedValue(undefined);

    env.fire('pointerdown', { type: 'pointerdown' });
    expect(recover).toHaveBeenCalledTimes(1);
    expect(env.listeners.get('pointerdown')).toHaveLength(0);
    expect(env.listeners.get('keydown')).toHaveLength(0);

    env.fire('pointerdown', { type: 'pointerdown' });
    expect(recover).toHaveBeenCalledTimes(1);
  });
});

describe('AudioEngine — recover i zegar', () => {
  it('zdrowy mikrofon nie otwiera nowego strumienia', async () => {
    const s1 = await micOn();
    frame(1);
    await audio.recover('healthy');
    expect(audio.micState).toBe('on');
    expect(audio.ctx).toBe(env.ctxs[0]);
    expect(s1.track.stopped).toBe(false);
    expect(env.gum).toHaveLength(1);
    expect(FakeWorker.all[0].terminated).toBe(false);
  });

  it('zamknięty kontekst: nowy kontekst i przesunięcie zegara', async () => {
    await micOn();
    const old = env.ctxs[0];
    old.currentTime = 120;
    old.state = 'closed';
    audio.diagStartedAt = 50;
    const deltas: number[] = [];
    audio.onClock((d) => deltas.push(d));

    const p = audio.recover('closed');
    await flush();
    expect(env.gum).toHaveLength(2);
    env.gum.at(-1)!.resolve(new FakeStream());
    await p;
    await flush(30);

    expect(env.ctxs).toHaveLength(2);
    expect(deltas).toEqual([-120]);
    expect(audio.now()).toBeCloseTo(0, 6);
    expect(audio.diagStartedAt).toBeCloseTo(-70, 6);
    expect(audio.micState).toBe('on');
  });

  it('trzecie odzyskanie w minucie porzuca stary kontekst', async () => {
    let stream = await micOn();
    for (let i = 0; i < 3; i++) {
      stream.track.readyState = 'ended';
      const p = audio.recover(`drop-${i}`);
      await flush();
      stream = await recoverGum();
      await p;
    }
    expect(env.ctxs).toHaveLength(2);
    expect(env.ctxs[0].state).toBe('closed');
    expect(env.ctxs[1].currentTime).toBe(0);
    expect(audio.ctx).toBe(env.ctxs[1]);
    expect(audio.micState).toBe('on');
  });

  it('tryb pokazowy wraca do loopback bez getUserMedia', async () => {
    await audio.startLoopback();
    expect(FakeWorker.all[0].ofType('init')[0]).toMatchObject({ latency: 0 });
    expect(env.gum).toHaveLength(0);
    const node = FakeWorkletNode.all[0];
    env.now += 5000;
    node.onprocessorerror!();
    await flush(50);
    expect(FakeWorker.all[0].terminated).toBe(true);
    expect(FakeWorker.all).toHaveLength(2);
    expect(FakeWorker.all[1].ofType('init')[0]).toMatchObject({ latency: 0 });
    expect(audio.micState).toBe('on');
    expect(env.gum).toHaveLength(0);
  });
});

describe('AudioEngine — tło i zdarzenia ścieżki', () => {
  it('w tle watchdog nie otwiera mikrofonu, po powrocie odzyskuje po okresie karencji', async () => {
    await micOn();
    frame(1);
    env.setVisibility('hidden');
    env.now += 3000;
    watchdogTick();
    await flush();
    expect(env.gum).toHaveLength(1);

    env.setVisibility('visible');
    env.fire('visibilitychange', { type: 'visibilitychange' });
    await flush();
    // powrót daje chwilę na własne ramki, dopiero potem watchdog reaguje
    expect(env.gum).toHaveLength(1);
    env.now += 2600;
    watchdogTick();
    await flush();
    expect(env.gum).toHaveLength(2);
    await recoverGum();
    expect(audio.micState).toBe('on');
  });

  it('track.onended: widoczny odzyskuje, ukryty tylko pauzuje', async () => {
    const s1 = await micOn();
    env.setVisibility('hidden');
    s1.track.readyState = 'ended';
    s1.track.onended!();
    expect(audio.micState).toBe('paused');
    expect(env.gum).toHaveLength(1);

    env.setVisibility('visible');
    s1.track.onended!();
    await flush();
    expect(env.gum).toHaveLength(2);
    await recoverGum();
    expect(audio.micState).toBe('on');
  });

  it('onmute/onunmute zmieniają stan tylko dla bieżącego strumienia', async () => {
    const s1 = await micOn();
    s1.track.onmute!();
    expect(audio.micState).toBe('paused');
    s1.track.onunmute!();
    expect(audio.micState).toBe('on');

    const oldMute = s1.track.onmute;
    s1.track.readyState = 'ended';
    const p = audio.recover('old-track');
    await flush();
    const s2 = await recoverGum();
    await p;
    expect(audio.micState).toBe('on');

    oldMute!();
    expect(audio.micState).toBe('on');
    s2.track.onmute!();
    expect(audio.micState).toBe('paused');
  });

  it('pageshow persisted uruchamia check', async () => {
    await micOn();
    frame(1);
    env.now += 3000;
    env.fire('pageshow', { type: 'pageshow', persisted: true });
    await flush();
    expect(env.gum).toHaveLength(2);
    expect(audio.health.some((m) => m.kind === 'page' && m.data?.event === 'show')).toBe(true);
    await recoverGum();
    expect(audio.micState).toBe('on');
  });
});

describe('AudioEngine — stopMic i detach', () => {
  it('ramka workera w drodze po stopMic nie trafia do słuchaczy, worker zostaje (nagranie diagnostyczne)', async () => {
    await micOn();
    const w = FakeWorker.all[0];
    frame(1);
    const seen: unknown[] = [];
    audio.onFrame((f) => seen.push(f));

    audio.stopMic();
    w.emit({ type: 'frame', time: 2, active: [60], levelDb: -20, events: [], pitch: null });
    expect(w.terminated).toBe(false);
    expect(audio.lastFrame).toBeNull();
    expect(seen).toHaveLength(0);
    expect(audio.micState).toBe('off');
  });

  it('detach wysyła stop do workletu i rozłącza węzły', async () => {
    const stream = await micOn();
    const node = FakeWorkletNode.all[0];
    frame(1);
    audio.stopMic();
    expect(node.messages).toContainEqual({ stop: true });
    expect(node.connected).toHaveLength(0);
    expect(stream.track.stopped).toBe(true);
    expect(audio.lastFrame).toBeNull();
  });
});
