import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMidiInput, FakeStream, FakeWorker, flush, installFakeBrowser, type FakeEnv } from './helpers/fakeBrowser';

type Engine = (typeof import('../src/audio/AudioEngine'))['audio'];
type Hub = (typeof import('../src/input/InputHub'))['input'];
type Synth = NonNullable<Engine['synth']>;

interface NoteEvent {
  type: 'on' | 'off';
  midi: number;
  time: number;
  velocity: number;
  source: string;
}

let env: FakeEnv;
let audio: Engine;
let input: Hub;
let synth: { noteOn: ReturnType<typeof vi.fn>; noteOff: ReturnType<typeof vi.fn> };
let settings: (typeof import('../src/store/settings'))['settingsStore'];
let midiInput: FakeMidiInput;

const saved = ['window', 'document', 'navigator', 'Worker', 'AudioWorkletNode', 'performance', 'localStorage'].map(
  (k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const,
);

const key = (code: string, extra: Record<string, unknown> = {}) => ({
  code,
  repeat: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  target: { tagName: 'BODY' },
  ...extra,
});

/** Uruchamia mikrofon do końca (strumień z atrapy). */
async function micOn(): Promise<FakeStream> {
  const p = audio.startMic();
  await flush();
  const stream = new FakeStream();
  env.gum.at(-1)!.resolve(stream);
  await p;
  await flush(30);
  return stream;
}

function frame(active: number[], events: NoteEvent[] = [], time = audio.now()): void {
  FakeWorker.all.at(-1)!.emit({
    type: 'frame',
    time,
    active,
    levelDb: -20,
    events: events.map((e) => ({ ...e, source: 'mic' })),
    pitch: null,
  });
}

beforeEach(async () => {
  env = installFakeBrowser({ midi: true });
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
      clear: () => storage.clear(),
    },
    configurable: true,
    writable: true,
  });
  midiInput = new FakeMidiInput('in-1', 'Pianino USB');
  env.midi!.inputs.set(midiInput.id, midiInput);

  vi.resetModules();
  audio = (await import('../src/audio/AudioEngine')).audio;
  input = (await import('../src/input/InputHub')).input;
  settings = (await import('../src/store/settings')).settingsStore;
  await micOn();
  synth = { noteOn: vi.fn(), noteOff: vi.fn() };
  audio.synth = synth as unknown as Synth;
  input.start();
  await flush();
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const [k, d] of saved) {
    if (d) Object.defineProperty(globalThis, k, d);
    else delete (globalThis as Record<string, unknown>)[k];
  }
});

describe('InputHub — echo mikrofonu', () => {
  it('echo nie przeżywa restartu kontekstu audio', async () => {
    const events: NoteEvent[] = [];
    input.subscribe((e) => events.push(e));
    const ctx = env.ctxs[0];
    ctx.currentTime = 300;
    input.press(60, 'keyboard');
    await flush();
    input.release(60, 'keyboard');
    expect(synth.noteOn).toHaveBeenCalledWith(60, 0.75);

    ctx.state = 'closed';
    await audio.ensure();
    expect(env.ctxs).toHaveLength(2);

    frame([60], [{ type: 'on', midi: 60, time: 1, velocity: 0.5, source: 'mic' }], 1);
    expect(events.filter((e) => e.type === 'on' && e.midi === 60 && e.source === 'mic')).toHaveLength(1);
    expect(input.active().has(60)).toBe(true);
  });

  it('echo wygasa po 0,7 s i tłumi ±12 oraz +19', async () => {
    const events: NoteEvent[] = [];
    input.subscribe((e) => events.push(e));
    env.ctxs[0].currentTime = 0;
    input.markEcho(48);
    const heard = [48, 60, 36, 67].map((midi) => ({ type: 'on' as const, midi, time: 0.1, velocity: 0.5, source: 'mic' }));
    frame([48, 60, 36, 67], heard, 0.1);
    expect(input.active().size).toBe(0);
    expect(events).toHaveLength(0);

    env.ctxs[0].currentTime = 0.8;
    frame([48, 60, 36, 67], heard.map((e) => ({ ...e, time: 0.8 })), 0.8);
    expect(input.active()).toEqual(new Set([48, 60, 36, 67]));
    expect(events).toHaveLength(4);
  });

  it('nowe naciśnięcie po restarcie nie ożywia wpisu ze starego zegara', async () => {
    const events: NoteEvent[] = [];
    input.subscribe((e) => events.push(e));
    const ctx = env.ctxs[0];
    ctx.currentTime = 300;
    input.press(60, 'keyboard');
    await flush();
    input.release(60, 'keyboard');

    ctx.state = 'closed';
    await audio.ensure();
    audio.synth = synth as unknown as Synth;
    const ctx2 = env.ctxs[1];
    ctx2.currentTime = 1;
    input.press(60, 'keyboard');
    await flush();
    input.release(60, 'keyboard');

    frame([60], [{ type: 'on', midi: 60, time: 2, velocity: 0.5, source: 'mic' }], 2);
    expect(events.some((e) => e.type === 'on' && e.midi === 60 && e.source === 'mic')).toBe(true);
  });
});

describe('InputHub — mikrofon i klawiatura', () => {
  it('active() czyści nuty mikrofonu po wyłączeniu', async () => {
    frame([60], [{ type: 'on', midi: 60, time: 1, velocity: 0.5, source: 'mic' }], 1);
    expect(input.active().has(60)).toBe(true);
    audio.stopMic();
    expect(input.active().has(60)).toBe(false);
  });

  it('klawiatura: mapa, oktawy, repeat i pola formularzy', async () => {
    const events: NoteEvent[] = [];
    input.subscribe((e) => events.push(e));

    env.fire('keydown', key('KeyZ'));
    await flush();
    expect(events.at(-1)).toMatchObject({ type: 'on', midi: 48, source: 'keyboard' });
    env.fire('keyup', key('KeyZ'));
    expect(events.at(-1)).toMatchObject({ type: 'off', midi: 48 });

    env.fire('keydown', key('Equal'));
    env.fire('keydown', key('KeyZ'));
    await flush();
    expect(events.at(-1)).toMatchObject({ type: 'on', midi: 60 });
    env.fire('keyup', key('KeyZ'));

    env.fire('keydown', key('Minus'));
    env.fire('keydown', key('KeyZ'));
    await flush();
    expect(events.at(-1)).toMatchObject({ type: 'on', midi: 48 });
    env.fire('keyup', key('KeyZ'));

    const n = events.length;
    env.fire('keydown', key('KeyZ', { repeat: true }));
    env.fire('keydown', key('KeyX', { ctrlKey: true }));
    env.fire('keydown', key('KeyX', { target: { tagName: 'INPUT' } }));
    expect(events).toHaveLength(n);
  });

  it('blur zwalnia trzymane klawisze', async () => {
    const events: NoteEvent[] = [];
    input.subscribe((e) => events.push(e));
    env.fire('keydown', key('KeyZ'));
    await flush();
    expect(input.heldBy('keyboard').has(48)).toBe(true);

    env.fire('blur', { type: 'blur' });
    expect(input.heldBy('keyboard').size).toBe(0);
    expect(events.some((e) => e.type === 'off' && e.midi === 48)).toBe(true);
  });

  it('press/release przed wznowieniem kontekstu nie zostawia nuty', async () => {
    const ctx = env.ctxs[0];
    ctx.state = 'suspended';
    let resume!: () => void;
    ctx.resume = () => new Promise<void>((r) => (resume = r));

    input.press(60, 'keyboard');
    input.release(60, 'keyboard');
    expect(synth.noteOff).toHaveBeenCalledWith(60);

    ctx.state = 'running';
    resume();
    await flush(30);
    expect(synth.noteOn).not.toHaveBeenCalled();
  });

  it('MIDI z synthForMidi nie zostawia nuty przy szybkim off', async () => {
    settings.set({ synthForMidi: true });
    const ctx = env.ctxs[0];
    ctx.state = 'suspended';
    let resume!: () => void;
    ctx.resume = () => new Promise<void>((r) => (resume = r));

    midiInput.emit([0x90, 64, 100]);
    midiInput.emit([0x80, 64, 0]);
    expect(synth.noteOff).toHaveBeenCalledWith(64);

    ctx.state = 'running';
    resume();
    await flush(30);
    expect(synth.noteOn).not.toHaveBeenCalled();
  });
});

describe('InputHub — MIDI', () => {
  it('odłączenie urządzenia zwalnia trzymane nuty', async () => {
    const events: NoteEvent[] = [];
    input.subscribe((e) => events.push(e));
    midiInput.emit([0x90, 60, 100]);
    expect(input.active().has(60)).toBe(true);

    env.midi!.disconnect(midiInput.id);
    expect(input.active().has(60)).toBe(false);
    expect(events.some((e) => e.type === 'off' && e.midi === 60 && e.source === 'midi')).toBe(true);
  });

  it('note-on/off, velocity 0 i czas z timeStamp', async () => {
    const events: NoteEvent[] = [];
    input.subscribe((e) => events.push(e));
    env.ctxs[0].currentTime = 5;

    midiInput.emit([0x90, 60, 100], env.now - 50);
    expect(events.at(-1)).toMatchObject({ type: 'on', midi: 60, source: 'midi' });
    expect(events.at(-1)!.velocity).toBeCloseTo(100 / 127, 6);
    expect(events.at(-1)!.time).toBeCloseTo(4.95, 6);

    midiInput.emit([0x90, 60, 0]);
    expect(events.at(-1)).toMatchObject({ type: 'off', midi: 60 });
    expect(input.heldBy('midi').has(60)).toBe(false);

    midiInput.emit([0x90, 62, 100]);
    midiInput.emit([0x80, 62, 0]);
    expect(events.at(-1)).toMatchObject({ type: 'off', midi: 62 });
  });

  it('uszkodzona wiadomość i lista urządzeń', async () => {
    const events: NoteEvent[] = [];
    input.subscribe((e) => events.push(e));
    expect(input.midiInputs).toEqual(['Pianino USB']);

    let changed = 0;
    input.onMidiChange(() => changed++);
    const second = new FakeMidiInput('in-2', 'Kontroler');
    env.midi!.connect(second);
    expect(changed).toBe(1);
    expect(input.midiInputs).toEqual(['Pianino USB', 'Kontroler']);

    const n = events.length;
    midiInput.emit([0x90, 60]);
    expect(events).toHaveLength(n);
  });
});
