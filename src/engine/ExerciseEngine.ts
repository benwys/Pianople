import type { InputSource } from '../input/InputHub';
import { playbackNotes } from '../music/playback';
import { computeSteps, filterHands } from '../music/song';
import type { HandSelection, NoteEvent, Song, Step } from '../music/types';

export type PlayMode = 'wait' | 'tempo';
export type Grade = 'perfect' | 'good' | 'ok';

export interface NoteMark {
  state: 'pending' | 'hit' | 'missed';
  grade?: Grade;
  /** Błąd czasu w sekundach (dodatni = za późno). */
  error?: number;
  /** Czas uderzenia w zegarze AudioContext (sekundy); tylko dla trafionych nut. */
  time?: number;
  /**
   * Tryb „czekaj na mnie”: ile sekund minęło od początku kroku do trafienia albo pominięcia nuty
   * (bez czasu pauzy). Dla nut oczekujących — dotychczasowe oczekiwanie (aktualizowane w `update`).
   */
  wait?: number;
}

export interface WrongNote {
  midi: number;
  time: number;
  /** Pozycja w ćwierćnutach: w tempie czas zdarzenia, w trybie czekania początek bieżącego kroku. */
  beat: number;
  /** Indeks bieżącego kroku (w tempie kroki nie są zaliczane, więc zostaje 0). */
  step: number;
}

export interface Feedback {
  kind: 'hit' | 'wrong' | 'ignored';
  midi: number;
  noteId?: number;
  grade?: Grade;
  /** Przy błędnej nucie: dźwięki, na które silnik w tej chwili czekał — interfejs obecnie z tego nie korzysta. */
  expected?: number[];
}

export interface EngineStats {
  total: number;
  hits: number;
  missed: number;
  wrong: number;
  perfect: number;
  good: number;
  ok: number;
  streak: number;
  bestStreak: number;
}

export interface EngineResult extends EngineStats {
  accuracy: number;
  stars: 0 | 1 | 2 | 3;
  seconds: number;
  mode: PlayMode;
}

export interface EngineOptions {
  hands: HandSelection;
  mode: PlayMode;
  /** Mnożnik tempa (0.5–1.2). */
  tempo: number;
  countIn: boolean;
}

const WINDOW = { perfect: 0.08, good: 0.16, ok: 0.3 };
/**
 * Z jakim wyprzedzeniem przed czasem z nut dźwięk trafia do podpowiedzi dla detektora (s). Dźwięk „do uderzenia” ma
 * obniżone progi, więc długi horyzont pozwala alikwotom innych dźwięków albo wybrzmiewaniu poprzedniego uderzenia tej
 * samej nuty zaliczyć ją, zanim padła (ewaluacja: przy 0,35 s co szóste zaliczenie wypadało ponad 100 ms przed
 * uderzeniem). Wcześniejsze uderzenie dalej jest rozpoznawane, tylko bez obniżonych progów; za nutą okno zostaje długie,
 * bo detektor rozpoznaje dźwięk z opóźnieniem.
 */
const HINT_LEAD = { strike: 0.06, expected: 0.1 };
/** Alikwoty 2.–8. w półtonach nad tonem podstawowym (7. ≈ 33,7). */
const PARTIALS = [12, 19, 24, 28, 31, 34, 36];
/** W trybie czekania: jak długo po trafieniu dźwięk może jeszcze wybrzmiewać alikwotami (s). */
const RING = 2;
/**
 * Jak długo czeka zdarzenie podobne do alikwotu nuty, która ma być zaraz zagrana (s). Detektor sam czeka do 0,35 s
 * na rozpoznanie nuty z nut, więc tu zostaje zapas na jej spóźnione zgłoszenie.
 */
const DEFER = 0.6;
/**
 * Minimalny odstęp nowego uderzenia tej samej wysokości z mikrofonu (s). Krótszy odstęp to prawie zawsze
 * wybrzmiewanie poprzedniej nuty zgłoszone drugi raz, a nie nowy atak.
 */
const MIC_REPEAT = 0.15;
/** O ile zdarzenie mikrofonu musi wypaść przed czasem nuty, żeby uznać je za echo poprzedniego trafienia (s). */
const MIC_ECHO_LEAD = 0.06;
/** Ile kroków w przód szukamy nuty, gdy brakującą nutę bieżącego kroku zastąpiła gra kolejnego kroku. */
const SKIP_LOOKAHEAD = 2;

/** Czy `midi` to ten sam dźwięk, alikwot albo składowa oktawę niżej dźwięku `parent` (pomyłki detektora). */
function related(midi: number, parent: number): boolean {
  const d = midi - parent;
  return d === 0 || d === -12 || PARTIALS.includes(d);
}
const POINTS: Record<Grade, number> = { perfect: 1, good: 0.8, ok: 0.5 };

export function starsFor(accuracy: number): 0 | 1 | 2 | 3 {
  if (accuracy >= 0.95) return 3;
  if (accuracy >= 0.85) return 2;
  if (accuracy >= 0.7) return 1;
  return 0;
}

export class ExerciseEngine {
  readonly song: Song;
  readonly opts: EngineOptions;
  readonly notes: NoteEvent[];
  readonly steps: Step[];
  readonly marks = new Map<number, NoteMark>();
  readonly bpm: number;
  readonly countInBeats: number;
  stats: EngineStats;
  /** Pozycja „głowicy” w ćwierćnutach (do rysowania). */
  displayBeat: number;
  stepIndex = 0;
  started = false;
  done = false;
  paused = false;
  private startTime = 0;
  private pauseBeat = 0;
  private lastUpdate = 0;
  private pending = new Set<number>();
  private recentHits: { midi: number; time: number }[] = [];
  /** Ostatnie trafienie każdej wysokości — do odrzucania powtórzonych zdarzeń mikrofonu. */
  private lastHitByMidi = new Map<number, number>();
  private lastWrong = new Map<number, number>();
  /** Tryb czekania: dźwięki podobne do alikwotów nuty, która ma być zagrana — błąd dopiero, gdy ta nuta nie zabrzmi. */
  private deferred: { midi: number; time: number; step: number; parents: number[] }[] = [];
  /** Błędne dźwięki (do podglądu po ćwiczeniu). */
  readonly wrongLog: WrongNote[] = [];
  /**
   * Czas zakończenia każdego kroku w trybie „czekaj na mnie” (indeks = krok).
   * `NaN` oznacza krok jeszcze nieukończony.
   */
  readonly stepDoneAt: number[];
  /** Czas, w którym krok stał się bieżący (tryb „czekaj na mnie”); `NaN` = jeszcze nie zaczął się. */
  readonly stepStartedAt: number[];
  /**
   * Tryb „czekaj na mnie”: czas, od którego silnik czeka na brakujące nuty bieżącego kroku (zegar AudioContext).
   * `NaN` poza tym trybem i po zakończeniu. Do licznika „Pomiń” w interfejsie służy `stuckFor(now)`.
   */
  waitingSince = Number.NaN;
  private beganAt = 0;
  private finishedAt = 0;
  private pausedAt = Number.NaN;
  /** Łączny czas pauz (s) — nie wchodzi do `result().seconds`. */
  private pausedTotal = 0;
  private readonly otherHand: NoteEvent[];
  /** Jak długo nuta brzmi (ćwierćnuty): zapisana długość przedłużona pedałem, jak gra ją syntezator. */
  private readonly sounding = new Map<number, number>();

  constructor(song: Song, opts: EngineOptions) {
    this.song = song;
    this.opts = opts;
    this.notes = filterHands(song.notes, opts.hands);
    this.otherHand = opts.hands === 'both' ? [] : song.notes.filter((n) => n.hand !== opts.hands);
    this.steps = computeSteps(this.notes);
    this.bpm = song.bpm * opts.tempo;
    this.countInBeats = opts.mode === 'tempo' && opts.countIn ? song.barLength : 0;
    for (const n of this.notes) this.marks.set(n.id, { state: 'pending' });
    const played = playbackNotes(song, this.notes);
    this.notes.forEach((n, i) => this.sounding.set(n.id, played[i].dur));
    this.stepDoneAt = new Array(this.steps.length).fill(Number.NaN);
    this.stepStartedAt = new Array(this.steps.length).fill(Number.NaN);
    this.stats = { total: this.notes.length, hits: 0, missed: 0, wrong: 0, perfect: 0, good: 0, ok: 0, streak: 0, bestStreak: 0 };
    this.displayBeat = (this.steps[0]?.start ?? 0) - (opts.mode === 'tempo' ? this.countInBeats : 0);
    this.loadStep(0);
  }

  get secondsPerBeat(): number {
    return 60 / this.bpm;
  }

  beatToTime(beat: number): number {
    return this.startTime + beat * this.secondsPerBeat;
  }

  timeToBeat(t: number): number {
    return (t - this.startTime) / this.secondsPerBeat;
  }

  start(now: number): void {
    this.started = true;
    this.beganAt = now;
    this.lastUpdate = now;
    if (this.opts.mode === 'tempo') {
      const first = this.steps[0]?.start ?? 0;
      this.startTime = now + (this.countInBeats - first) * this.secondsPerBeat + 0.25;
    } else if (this.steps.length) {
      this.stepStartedAt[0] = now;
      this.waitingSince = now;
    }
  }

  pause(now: number): void {
    if (!this.started || this.paused || this.done) return;
    this.paused = true;
    this.pausedAt = now;
    this.pauseBeat = this.timeToBeat(now);
  }

  resume(now: number): void {
    if (!this.paused) return;
    this.paused = false;
    const paused = Number.isFinite(this.pausedAt) ? Math.max(0, now - this.pausedAt) : 0;
    // po zakończeniu (np. „Pomiń” w pauzie) czas po końcu nie jest już czasem ćwiczenia
    if (!this.done) this.pausedTotal += paused;
    // w tempie wracamy o jedną ćwierćnutę — chwila na położenie rąk przed miejscem pauzy
    if (this.opts.mode === 'tempo') this.startTime = now - (this.pauseBeat - 1) * this.secondsPerBeat;
    else {
      // w trybie czekania pauza nie jest szukaniem dźwięku — przesuwamy początek bieżącego kroku i odroczone zdarzenia
      if (Number.isFinite(this.pausedAt) && Number.isFinite(this.stepStartedAt[this.stepIndex])) {
        this.stepStartedAt[this.stepIndex] += paused;
      }
      if (Number.isFinite(this.waitingSince)) this.waitingSince += paused;
      // alikwot zgłoszony przed pauzą nie może stać się błędem tylko dlatego, że zegar poszedł dalej
      for (const d of this.deferred) d.time += paused;
    }
    this.lastUpdate = now;
  }

  /**
   * Ile sekund silnik czeka na brakujące nuty bieżącego kroku (tryb „czekaj na mnie”). Czas pauzy nie jest
   * liczony; poza tym trybem i po zakończeniu zwraca 0. Interfejs może po kilku sekundach pokazać „Pomiń”.
   */
  stuckFor(now: number): number {
    if (this.opts.mode !== 'wait' || this.done || !Number.isFinite(this.waitingSince)) return 0;
    const end = this.paused && Number.isFinite(this.pausedAt) ? this.pausedAt : now;
    return Math.max(0, end - this.waitingSince);
  }

  /** Ręczne pominięcie bieżącego kroku w trybie „czekaj na mnie”: nuty zostają pominięte, nie są błędem. */
  skip(now: number): void {
    if (this.opts.mode !== 'wait' || !this.started || this.done) return;
    this.missCurrentStep(this.paused && Number.isFinite(this.pausedAt) ? this.pausedAt : now);
  }

  /**
   * Zegar audio zaczął od nowa (mikrofon wznowiony z nowym kontekstem audio): przesuwa wszystkie zapamiętane czasy
   * o `delta`, żeby ćwiczenie liczyło dalej w nowym zegarze.
   */
  shiftClock(delta: number): void {
    if (!delta) return;
    this.startTime += delta;
    this.lastUpdate += delta;
    this.beganAt += delta;
    if (this.finishedAt) this.finishedAt += delta;
    if (Number.isFinite(this.pausedAt)) this.pausedAt += delta;
    if (Number.isFinite(this.waitingSince)) this.waitingSince += delta;
    for (let i = 0; i < this.steps.length; i++) {
      if (Number.isFinite(this.stepDoneAt[i])) this.stepDoneAt[i] += delta;
      if (Number.isFinite(this.stepStartedAt[i])) this.stepStartedAt[i] += delta;
    }
    for (const m of this.marks.values()) if (m.time !== undefined) m.time += delta;
    for (const h of this.recentHits) h.time += delta;
    for (const [midi, t] of this.lastHitByMidi) this.lastHitByMidi.set(midi, t + delta);
    for (const [midi, t] of this.lastWrong) this.lastWrong.set(midi, t + delta);
    for (const d of this.deferred) d.time += delta;
    for (const w of this.wrongLog) w.time += delta;
  }

  /** Dźwięki, na które detektor ma być wyczulony w tej chwili. */
  expectedAt(now: number): number[] {
    if (this.opts.mode === 'wait') {
      const cur = [...this.pending];
      const prev = this.steps[this.stepIndex - 1];
      if (prev) for (const n of prev.notes) cur.push(n.midi);
      return cur;
    }
    const beat = this.timeToBeat(now);
    const span = 0.4 / this.secondsPerBeat;
    const lead = HINT_LEAD.expected / this.secondsPerBeat;
    const out = new Set<number>();
    for (const n of this.notes) {
      if (n.start > beat + lead) break;
      // zapisana długość, nie przedłużona pedałem: dłuższe podpowiedzi „brzmi” obniżają progi dźwiękom, które już
      // wybrzmiewają, i więcej tracimy na trafieniach niż zyskujemy (ewaluacja z pedałem z MIDI) — pedał tylko w `scoreExplains`
      if (n.start + n.dur > beat - span) out.add(n.midi);
    }
    return [...out];
  }

  private soundingBeats(n: NoteEvent): number {
    return this.sounding.get(n.id) ?? n.dur;
  }

  /** Dźwięki, które według nut mają być uderzone właśnie teraz (a nie tylko brzmieć). */
  strikesAt(now: number): number[] {
    if (this.opts.mode === 'wait') return [...this.pending];
    const beat = this.timeToBeat(now);
    const span = 0.35 / this.secondsPerBeat;
    const lead = HINT_LEAD.strike / this.secondsPerBeat;
    const out = new Set<number>();
    for (const n of this.notes) {
      if (n.start > beat + lead) break;
      if (n.start >= beat - span && this.marks.get(n.id)?.state === 'pending') out.add(n.midi);
    }
    return [...out];
  }

  /** Dźwięki do podświetlenia na klawiaturze jako „zagraj teraz”. */
  targets(now: number): NoteEvent[] {
    if (this.opts.mode === 'wait') {
      const step = this.steps[this.stepIndex];
      return step ? step.notes.filter((n) => this.pending.has(n.midi)) : [];
    }
    const beat = this.timeToBeat(now);
    const lead = 0.18 / this.secondsPerBeat;
    return this.notes.filter((n) => n.start <= beat + lead && n.start + Math.min(n.dur, 1) > beat && this.marks.get(n.id)?.state === 'pending');
  }

  update(now: number): void {
    const dt = Math.max(0, Math.min(0.1, now - this.lastUpdate));
    this.lastUpdate = now;
    if (!this.started || this.paused) return;
    if (this.opts.mode === 'wait') {
      const target = this.steps[this.stepIndex]?.start ?? this.song.totalBeats;
      this.displayBeat += (target - this.displayBeat) * (1 - Math.exp(-dt * 10));
      if (Math.abs(target - this.displayBeat) < 0.001) this.displayBeat = target;
      this.trackWait(now);
      this.flushDeferred(now);
      return;
    }
    const beat = this.timeToBeat(now);
    this.displayBeat = beat;
    const tNow = now;
    for (const n of this.notes) {
      const mark = this.marks.get(n.id)!;
      if (mark.state !== 'pending') continue;
      if (this.beatToTime(n.start) + WINDOW.ok < tNow) {
        mark.state = 'missed';
        this.stats.missed++;
        this.stats.streak = 0;
      }
    }
    const end = this.notes.length ? Math.max(...this.notes.map((n) => n.start + n.dur)) : 0;
    if (!this.done && beat > end + 0.5) this.finish(now);
  }

  /**
   * Ocena jednego wciśnięcia klawisza. `source` rozróżnia mikrofon (wybrzmiewanie i alikwoty mogą wracać jako
   * „nowe” zdarzenia) od MIDI/klawiatury/dotyku; domyślnie mikrofon dla wywołań bez źródła.
   */
  noteOn(midi: number, time: number, source: InputSource = 'mic'): Feedback {
    if (!this.started || this.done || this.paused) return { kind: 'ignored', midi };
    const fb = this.opts.mode === 'wait' ? this.noteOnWait(midi, time, source) : this.noteOnTempo(midi, time, source);
    if (fb.kind === 'hit') {
      this.recentHits.push({ midi, time });
      if (this.recentHits.length > 12) this.recentHits.shift();
      this.lastHitByMidi.set(midi, time);
    }
    return fb;
  }

  private loadStep(i: number, at?: number): void {
    this.stepIndex = i;
    this.pending = new Set(this.steps[i]?.notes.map((n) => n.midi) ?? []);
    if (at !== undefined) {
      if (i < this.stepStartedAt.length) this.stepStartedAt[i] = at;
      this.waitingSince = i < this.steps.length ? at : Number.NaN;
    }
  }

  private registerHit(n: NoteEvent, grade: Grade, time: number, error = 0): void {
    const mark = this.marks.get(n.id)!;
    mark.state = 'hit';
    mark.grade = grade;
    mark.error = error;
    mark.time = time;
    const started = this.stepStartedAt[this.stepIndex];
    if (this.opts.mode === 'wait' && Number.isFinite(started)) mark.wait = Math.max(0, time - started);
    this.stats.hits++;
    this.stats[grade]++;
    this.stats.streak++;
    this.stats.bestStreak = Math.max(this.stats.bestStreak, this.stats.streak);
  }

  /** Zapisuje dotychczasowe oczekiwanie na nuty bieżącego kroku (tryb „czekaj na mnie”, także dla nieukończonych). */
  private trackWait(now: number): void {
    const step = this.steps[this.stepIndex];
    const started = this.stepStartedAt[this.stepIndex];
    if (!step || !Number.isFinite(started)) return;
    const wait = Math.max(0, now - started);
    for (const n of step.notes) {
      const mark = this.marks.get(n.id)!;
      if (mark.state === 'pending') mark.wait = wait;
    }
  }

  /**
   * Czy zdarzenie mikrofonu to tylko wybrzmiewanie/echo poprzedniego trafienia tej samej wysokości. W trybie
   * czekania nowe uderzenie musi być po `MIC_REPEAT`; w tempie odrzucamy tylko zdarzenie wyraźnie przed czasem
   * nuty, bo tylko ono mogłoby „ukraść” trafienie następnej nucie o tej samej wysokości.
   */
  private isEchoOfHit(midi: number, time: number, source: InputSource, candidateStart?: number): boolean {
    if (source !== 'mic') return false;
    const prev = this.lastHitByMidi.get(midi);
    if (prev === undefined) return false;
    const gap = time - prev;
    if (gap >= MIC_REPEAT) return false;
    if (this.opts.mode === 'wait') return true;
    return candidateStart !== undefined && time < candidateStart - MIC_ECHO_LEAD;
  }

  /**
   * Czy zdarzenie tłumaczy jeszcze brzmiąca, wcześniej trafiona nuta o innej wysokości (alikwot, rezonans).
   * W trybie w tempie używane tylko dla zdarzeń wyraźnie przed czasem nuty: tylko wtedy alikwot mógłby
   * „ukraść” trafienie nucie, która dopiero ma zabrzmieć. Nuty o tym samym starcie to akord (np. oktawy obu rąk),
   * a nie alikwot.
   */
  private ringingHitExplains(midi: number, time: number, candidateStart: number): boolean {
    for (const n of this.notes) {
      // tylko alikwoty powyżej trafionej nuty; nuta oktawę niżej bywa zwykłą nutą akordu/figury
      if (midi <= n.midi || !related(midi, n.midi)) continue;
      if (Math.abs(n.start - candidateStart) < 1e-6) continue;
      const m = this.marks.get(n.id)!;
      if (m.state !== 'hit' || m.time === undefined || time <= m.time) continue;
      // tylko świeżo trafiona nuta: po sekundzie alikwoty wygasły, a wcześniejsza nuta to zwykle inna nuta utworu
      if (time - m.time > 1) continue;
      const start = this.beatToTime(n.start);
      const len = this.soundingBeats(n) * this.secondsPerBeat;
      if (time < start + Math.max(1.5, len + 0.5)) return true;
    }
    return false;
  }

  /**
   * Nuty bieżącego kroku, które nie zostały zagrane, oznaczamy jako pominięte (nie błąd), zamykamy krok i ładujemy
   * następny. `at` to czas zdarzenia (albo `pausedAt`, gdy pomijamy w pauzie).
   */
  private missCurrentStep(at: number): void {
    const step = this.steps[this.stepIndex];
    if (!step) return;
    const started = this.stepStartedAt[step.index];
    const wait = Number.isFinite(started) ? Math.max(0, at - started) : undefined;
    for (const n of step.notes) {
      const mark = this.marks.get(n.id)!;
      if (mark.state !== 'pending') continue;
      mark.state = 'missed';
      if (wait !== undefined) mark.wait = wait;
      this.stats.missed++;
    }
    this.stats.streak = 0;
    this.stepDoneAt[step.index] = at;
    // dźwięki odroczone jako możliwe alikwoty pominiętej nuty nie mogą po czasie stać się błędami
    this.deferred = this.deferred.filter((d) => d.step !== step.index);
    this.loadStep(step.index + 1, at);
    if (this.stepIndex >= this.steps.length) this.finish(at);
  }

  /**
   * Brakująca nuta akordu, a użytkownik gra już nutę z jednego z dwóch następnych kroków: pomijamy bieżący krok
   * (i ewentualnie kroki pomiędzy) i pozwalamy zaliczyć zagraną nutę normalnie. Wymagamy, żeby w bieżącym kroku
   * cokolwiek już trafiło — inaczej zwykła pomyłka wyglądałaby jak przejście dalej.
   */
  private autoSkipForAhead(now: number, midi: number): boolean {
    const step = this.steps[this.stepIndex];
    if (!step || !step.notes.some((n) => this.marks.get(n.id)?.state === 'hit')) return false;
    for (const p of this.pending) if (related(midi, p)) return false;
    let target = -1;
    for (let k = 1; k <= SKIP_LOOKAHEAD; k++) {
      if (this.steps[this.stepIndex + k]?.notes.some((n) => n.midi === midi)) {
        target = this.stepIndex + k;
        break;
      }
    }
    if (target < 0) return false;
    while (this.stepIndex < target && !this.done) this.missCurrentStep(now);
    return !this.done;
  }

  /**
   * Późne uderzenie właściwej wysokości poza oknem to pominięcie, nie dodatkowy błąd: nuta i tak zostanie
   * oznaczona jako `missed` w `update`, a kara `wrong` za to samo naciśnięcie byłaby podwójna.
   */
  private lateMiss(midi: number, time: number): boolean {
    for (const n of this.notes) {
      if (n.midi !== midi) continue;
      if (this.marks.get(n.id)!.state !== 'pending') continue;
      if (this.beatToTime(n.start) + WINDOW.ok < time) return true;
    }
    return false;
  }

  /** Detektor bywa niepewny: oktawy, alikwoty i powtórzone zdarzenia tuż po trafieniu nie są karane. */
  private isArtifact(midi: number, time: number): boolean {
    for (const h of this.recentHits) {
      if (Math.abs(time - h.time) > 0.35) continue;
      const d = Math.abs(midi - h.midi);
      if (d === 0 || d === 12 || d === 19 || d === 24 || related(midi, h.midi)) return true;
    }
    // tryb czekania: trafiona nuta wybrzmiewa (nie wiemy, jak długo jest trzymana), a jej silne alikwoty potrafią
    // wrócić przy następnym uderzeniu (pomiary: FP-10 przez iPhone — 7. alikwot tak silny jak ton podstawowy)
    if (this.opts.mode === 'wait') {
      for (const n of this.notes) {
        const m = this.marks.get(n.id)!;
        if (m.state !== 'hit' || m.time === undefined) continue;
        if (time - m.time > -0.35 && time - m.time < RING && related(midi, n.midi)) return true;
      }
    }
    for (const n of this.otherHand) {
      const t = this.opts.mode === 'tempo' ? this.beatToTime(n.start) : null;
      if (n.midi !== midi) continue;
      if (t === null || Math.abs(t - time) < 0.4) return true;
    }
    // ten sam zły klawisz raz po raz to jedna pomyłka; w trybie czekania także „ponowne uderzenie” wybrzmiewającej
    // pomyłki przy ataku sąsiedniej, właściwej nuty (w basie półtony zlewają się w krótkim oknie widma)
    const lw = this.lastWrong.get(midi);
    if (lw !== undefined && time - lw < (this.opts.mode === 'wait' ? 1 : 0.25)) return true;
    if (this.opts.mode === 'tempo' && this.scoreExplains(midi, time)) return true;
    return false;
  }

  /**
   * Zdarzenie, które tłumaczą same nuty (pomiary na nagraniach fortepianu): ten sam dźwięk wykryty
   * drugi raz, póki trafiona nuta jeszcze brzmi; dźwięk wyprzedzający o kilka setnych granicę okna
   * nutę, która dopiero ma zabrzmieć (zostaje do zagrania); alikwot trafionej nuty, która jeszcze brzmi.
   */
  private scoreExplains(midi: number, time: number): boolean {
    for (const n of this.notes) {
      const start = this.beatToTime(n.start);
      if (start > time + 0.5) break;
      const d = midi - n.midi;
      if (!related(midi, n.midi)) continue;
      const mark = this.marks.get(n.id)!;
      // alikwoty wybrzmiewają dłużej niż zapisana nuta (pedał, rezonans strun)
      const len = this.soundingBeats(n) * this.secondsPerBeat;
      const end = start + (d === 0 ? Math.max(0.6, len) : Math.max(1.5, len + 0.5));
      if (d === 0 && mark.state === 'pending' && start > time) return true;
      if (mark.state === 'hit' && mark.time !== undefined && time > mark.time && time < end) return true;
    }
    return false;
  }

  /**
   * Dźwięki do komunikatu „czekano …” przy pomyłce: bieżący krok (tryb czekania) albo nuty w oknie ±300 ms
   * (tryb w tempie). Inaczej niż `expectedAt` nie dokłada nut poprzedniego kroku ani wybrzmiewających.
   */
  private expectedForDisplay(time: number, step: number): number[] {
    if (this.opts.mode === 'wait') {
      return (this.steps[step]?.notes ?? []).filter((n) => this.marks.get(n.id)!.state === 'pending').map((n) => n.midi);
    }
    const near = this.notes
      .filter((n) => this.marks.get(n.id)!.state === 'pending' && Math.abs(this.beatToTime(n.start) - time) <= WINDOW.ok)
      .map((n) => n.midi);
    return near.length ? near : this.expectedAt(time);
  }

  private registerWrong(midi: number, time: number, step = this.stepIndex): Feedback {
    if (this.isArtifact(midi, time)) return { kind: 'ignored', midi };
    this.lastWrong.set(midi, time);
    const stepStart = this.steps[step]?.start ?? this.song.totalBeats;
    this.wrongLog.push({
      midi,
      time,
      beat: this.opts.mode === 'tempo' ? this.timeToBeat(time) : stepStart,
      step,
    });
    this.stats.wrong++;
    this.stats.streak = 0;
    const expected = this.expectedForDisplay(time, step).filter((m) => m !== midi);
    return { kind: 'wrong', midi, ...(expected.length ? { expected } : {}) };
  }

  /**
   * Odroczone zdarzenia, których nuta-„rodzic” nie zabrzmiała w czasie DEFER, stają się błędami (np. zła oktawa
   * zamiast właściwej nuty). `force` — koniec ćwiczenia.
   */
  private flushDeferred(now: number, force = false): void {
    if (!this.deferred.length) return;
    const keep: typeof this.deferred = [];
    for (const d of this.deferred) {
      if (!force && now - d.time < DEFER) keep.push(d);
      else this.registerWrong(d.midi, d.time, d.step);
    }
    this.deferred = keep;
  }

  private noteOnWait(midi: number, time: number, source: InputSource): Feedback {
    const step = this.steps[this.stepIndex];
    if (!step) return { kind: 'ignored', midi };
    if (this.pending.has(midi)) {
      // to samo wybrzmienie/echo zgłoszone drugi raz nie zalicza kolejnej nuty o tej wysokości
      if (this.isEchoOfHit(midi, time, source)) return { kind: 'ignored', midi };
      const notes = step.notes.filter((x) => x.midi === midi);
      for (const n of notes) this.registerHit(n, 'perfect', time);
      this.pending.delete(midi);
      // alikwoty tej nuty, które detektor zgłosił przed nią samą, nie są błędami
      this.deferred = this.deferred.filter((d) => !(d.parents.includes(midi) && Math.abs(time - d.time) < DEFER));
      if (this.pending.size === 0) {
        const done = this.stepIndex;
        this.stepDoneAt[done] = time;
        this.loadStep(done + 1, time);
        if (this.stepIndex >= this.steps.length) this.finish(time);
      }
      return { kind: 'hit', midi, noteId: notes[0]?.id, grade: 'perfect' };
    }
    // dźwięk z akordu, który już zaliczyliśmy (np. drugie wykrycie)
    if (step.notes.some((x) => x.midi === midi)) return { kind: 'ignored', midi };
    const artifact = this.isArtifact(midi, time);
    // brakująca nuta bieżącego kroku, a to już nuta następnego (maks. dwa kroki w przód)
    if (!artifact && this.autoSkipForAhead(time, midi)) return this.noteOnWait(midi, time, source);
    // alikwot nuty, która ma być zagrana — detektor potrafi go zgłosić przed nią samą (niski dźwięk w długim oknie)
    const parents = [...this.pending].filter((p) => related(midi, p));
    if (parents.length && !artifact) {
      this.deferred.push({ midi, time, step: this.stepIndex, parents });
      return { kind: 'ignored', midi };
    }
    return this.registerWrong(midi, time);
  }

  private noteOnTempo(midi: number, time: number, source: InputSource): Feedback {
    let best: NoteEvent | null = null;
    let bestErr = Infinity;
    for (const n of this.notes) {
      if (n.midi !== midi) continue;
      if (this.marks.get(n.id)!.state !== 'pending') continue;
      const err = time - this.beatToTime(n.start);
      if (Math.abs(err) <= WINDOW.ok && Math.abs(err) < Math.abs(bestErr)) {
        best = n;
        bestErr = err;
      }
    }
    if (best) {
      const start = this.beatToTime(best.start);
      // duplikat mikrofonu tuż po poprzednim trafieniu tej wysokości nie może zaliczyć nuty, która jeszcze nie padła
      if (this.isEchoOfHit(midi, time, source, start)) return { kind: 'ignored', midi };
      // alikwot innej trafionej nuty nie może „ukraść” trafienia nucie, która dopiero ma zabrzmieć
      if (source === 'mic' && time < start - MIC_ECHO_LEAD && this.ringingHitExplains(midi, time, best.start)) return { kind: 'ignored', midi };
      const a = Math.abs(bestErr);
      const grade: Grade = a <= WINDOW.perfect ? 'perfect' : a <= WINDOW.good ? 'good' : 'ok';
      // unizon (ta sama wysokość o tym samym starcie, np. w obu rękach) to jedno uderzenie — zaliczamy wszystkie nuty
      for (const n of this.notes) {
        if (n.midi !== midi || Math.abs(n.start - best.start) > 1e-6) continue;
        if (this.marks.get(n.id)!.state !== 'pending') continue;
        this.registerHit(n, grade, time, bestErr);
      }
      return { kind: 'hit', midi, noteId: best.id, grade };
    }
    if (this.lateMiss(midi, time)) return { kind: 'ignored', midi };
    return this.registerWrong(midi, time);
  }

  private finish(now: number): void {
    this.flushDeferred(now, true);
    this.done = true;
    this.finishedAt = now;
  }

  result(): EngineResult {
    const s = this.stats;
    let accuracy: number;
    if (this.opts.mode === 'wait') {
      // niezagrane nuty też są w mianowniku — inaczej przerwanie ćwiczenia dawało 100 % i trzy gwiazdki
      accuracy = s.hits / Math.max(1, s.total + s.wrong);
    } else {
      const pts = s.perfect * POINTS.perfect + s.good * POINTS.good + s.ok * POINTS.ok;
      accuracy = pts / Math.max(1, s.total + s.wrong * 0.5);
    }
    accuracy = Math.max(0, Math.min(1, accuracy));
    const end = this.paused && Number.isFinite(this.pausedAt) ? this.pausedAt : this.finishedAt || this.lastUpdate;
    return { ...s, accuracy, stars: starsFor(accuracy), seconds: Math.max(0, end - this.beganAt - this.pausedTotal), mode: this.opts.mode };
  }
}
