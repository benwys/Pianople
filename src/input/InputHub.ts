import { audio } from '../audio/AudioEngine';
import type { FrameMessage } from '../audio/protocol';
import { settingsStore } from '../store/settings';

export type InputSource = 'mic' | 'midi' | 'keyboard' | 'touch';

export interface NoteInput {
  type: 'on' | 'off';
  midi: number;
  /** Zegar AudioContext (s). */
  time: number;
  velocity: number;
  source: InputSource;
}

type Listener = (e: NoteInput) => void;

/** Klawiatura komputera: dwa rzędy jak w programach DAW. Minus/Równa się zmienia oktawę. */
const KEYMAP: Record<string, number> = {
  KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6, KeyB: 7, KeyH: 8, KeyN: 9, KeyJ: 10, KeyM: 11, Comma: 12,
  KeyQ: 12, Digit2: 13, KeyW: 14, Digit3: 15, KeyE: 16, KeyR: 17, Digit5: 18, KeyT: 19, Digit6: 20, KeyY: 21, Digit7: 22, KeyU: 23,
  KeyI: 24, Digit9: 25, KeyO: 26, Digit0: 27, KeyP: 28, BracketLeft: 29, BracketRight: 31,
};

class InputHub {
  private listeners = new Set<Listener>();
  private held = new Map<InputSource, Set<number>>();
  private micActive: number[] = [];
  private echo = new Map<number, number>();
  private keyDown = new Map<string, number>();
  keyboardBase = 48;
  midiInputs: string[] = [];
  private midiListeners = new Set<() => void>();
  private started = false;

  start(): void {
    if (this.started) return;
    this.started = true;
    audio.onFrame((f) => this.onMicFrame(f));
    // nowy kontekst audio zaczyna zegar od zera — wpisy echa z poprzedniego zegara przesuwamy razem z nim
    audio.onClock((delta) => {
      const now = audio.now();
      for (const [midi, until] of [...this.echo]) {
        const t = until + delta;
        if (t > now) this.echo.set(midi, t);
        else this.echo.delete(midi);
      }
    });
    // po wyłączeniu mikrofonu nie zostają podświetlone klawisze z ostatniej ramki
    audio.onState(() => {
      if (audio.micState !== 'on' && audio.micState !== 'starting') this.micActive = [];
    });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', () => this.releaseAll('keyboard'));
    void this.initMidi();
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  onMidiChange(l: () => void): () => void {
    this.midiListeners.add(l);
    return () => this.midiListeners.delete(l);
  }

  /** Wszystkie aktualnie brzmiące/wciśnięte dźwięki (do podświetlenia klawiatury). */
  active(): Set<number> {
    const s = new Set<number>(this.micActive);
    for (const set of this.held.values()) for (const m of set) s.add(m);
    return s;
  }

  heldBy(source: InputSource): Set<number> {
    return this.held.get(source) ?? new Set();
  }

  /** Ostatnie zdarzenia (podgląd diagnostyczny). */
  log: NoteInput[] = [];

  private emit(e: NoteInput): void {
    this.log.push(e);
    if (this.log.length > 400) this.log.shift();
    const set = this.held.get(e.source) ?? new Set<number>();
    if (e.source !== 'mic') {
      if (e.type === 'on') set.add(e.midi);
      else set.delete(e.midi);
      this.held.set(e.source, set);
    }
    for (const l of this.listeners) l(e);
  }

  /** Klawisz ekranowy albo klawiatura komputera: gra syntezator i wysyła zdarzenie. */
  press(midi: number, source: 'touch' | 'keyboard', velocity = 0.75): void {
    if (this.heldBy(source).has(midi)) return;
    this.emit({ type: 'on', midi, time: audio.now(), velocity, source });
    // `ensure` może czekać na wznowienie kontekstu: po puszczeniu klawisza nie wolno już zaczynać nuty
    void audio.ensure().then(() => {
      if (!this.heldBy(source).has(midi)) return;
      // echo mierzone zegarem gotowego kontekstu (przed jego utworzeniem `now()` to zegar ścienny)
      this.markEcho(midi);
      audio.synth?.noteOn(midi, velocity);
    });
  }

  release(midi: number, source: 'touch' | 'keyboard' | 'midi'): void {
    if (!this.heldBy(source).has(midi)) return;
    if (source !== 'midi' || settingsStore.get().synthForMidi) audio.synth?.noteOff(midi);
    this.emit({ type: 'off', midi, time: audio.now(), velocity: 0, source });
  }

  releaseAll(source: InputSource): void {
    for (const m of [...this.heldBy(source)]) {
      if (source !== 'mic') this.release(m, source);
    }
  }

  /** Mikrofon usłyszy też syntezator — przez chwilę ignorujemy te same dźwięki z mikrofonu. */
  markEcho(midi: number, seconds = 0.7): void {
    const until = audio.now() + seconds;
    for (const m of [midi, midi + 12, midi - 12, midi + 19]) this.echo.set(m, Math.max(this.echo.get(m) ?? 0, until));
  }

  private onMicFrame(f: FrameMessage): void {
    this.micActive = f.active.filter((m) => (this.echo.get(m) ?? 0) < f.time);
    for (const e of f.events) {
      if (e.type === 'on' && (this.echo.get(e.midi) ?? 0) > e.time) continue;
      this.emit({ type: e.type, midi: e.midi, time: e.time, velocity: e.velocity, source: 'mic' });
    }
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    if (e.code === 'Minus') {
      this.keyboardBase = Math.max(24, this.keyboardBase - 12);
      return;
    }
    if (e.code === 'Equal') {
      this.keyboardBase = Math.min(84, this.keyboardBase + 12);
      return;
    }
    const off = KEYMAP[e.code];
    if (off === undefined) return;
    const midi = this.keyboardBase + off;
    this.keyDown.set(e.code, midi);
    this.press(midi, 'keyboard');
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const midi = this.keyDown.get(e.code);
    if (midi === undefined) return;
    this.keyDown.delete(e.code);
    this.release(midi, 'keyboard');
  };

  private async initMidi(): Promise<void> {
    const nav = navigator as Navigator & { requestMIDIAccess?: () => Promise<MIDIAccess> };
    if (!nav.requestMIDIAccess) return;
    try {
      const access = await nav.requestMIDIAccess();
      let bound = new Set<MIDIInput>();
      const bind = () => {
        const next = new Set<MIDIInput>();
        this.midiInputs = [];
        access.inputs.forEach((input) => {
          next.add(input);
          this.midiInputs.push(input.name ?? 'MIDI');
          input.onmidimessage = (msg) => this.onMidi(msg);
        });
        // urządzenie mogło zniknąć z trzymanym klawiszem — bez tego nuta wisi do końca
        const removed = [...bound].some((input) => !next.has(input));
        bound = next;
        if (removed) this.releaseAll('midi');
        for (const l of this.midiListeners) l();
      };
      access.onstatechange = bind;
      bind();
    } catch {
      /* brak zgody lub brak urządzeń */
    }
  }

  private onMidi(msg: MIDIMessageEvent): void {
    const d = msg.data;
    if (!d || d.length < 3) return;
    const cmd = d[0] & 0xf0;
    const midi = d[1];
    const vel = d[2];
    // timeStamp spoza rozsądnego zakresu (np. inna skala czasu w przeglądarkach z Web MIDI na iOS) — liczymy „teraz”
    const lag = (performance.now() - msg.timeStamp) / 1000;
    const time = audio.now() - (lag > 0 && lag < 0.25 ? lag : 0);
    if (cmd === 0x90 && vel > 0) {
      if (settingsStore.get().synthForMidi) {
        // jak przy klawiaturze: szybkie puszczenie przed wznowieniem kontekstu nie może zostawić nuty
        void audio.ensure().then(() => {
          if (this.heldBy('midi').has(midi)) audio.synth?.noteOn(midi, vel / 127);
        });
      }
      this.markEcho(midi);
      this.emit({ type: 'on', midi, time, velocity: vel / 127, source: 'midi' });
    } else if (cmd === 0x80 || (cmd === 0x90 && vel === 0)) {
      if (settingsStore.get().synthForMidi) audio.synth?.noteOff(midi);
      this.emit({ type: 'off', midi, time, velocity: 0, source: 'midi' });
    }
  }
}

export const input = new InputHub();
