import { useEffect, useRef, useState } from 'react';
import { audio } from '../../audio/AudioEngine';
import {
  EXERCISE_TITLES,
  SESSION_LENGTH,
  acceptOnset,
  bestKey,
  checkNoteAnswer,
  generateQuestion,
  scoreChoice,
  scoreEcho,
  scoreMelody,
  scoreNoteAttempt,
  summarizeSession,
  type EarQuestion,
  type EarSource,
  type Exercise,
  type Level,
  type QuestionOutcome,
} from '../../games/earTraining';
import { earTrainingStore, saveLastSelection, saveSessionResult } from '../../games/earTrainingStore';
import { parseLevelParam } from '../../games/levelParam';
import { input } from '../../input/InputHub';
import { noteName, type NamingSystem } from '../../music/theory';
import { goUp, useRoute } from '../../router';
import { recordPractice } from '../../store/progress';
import { settingsStore } from '../../store/settings';
import { useStore } from '../../store/store';
import { useAutoDiag } from '../autoDiag';
import { useWakeLock } from '../hooks';
import { Icon, type IconName } from '../Icons';
import { Mascot, Seg, TopBar, type Mood } from '../kit';
import { MicChip } from '../MicChip';
import { drawPiano, hitTest, layoutKeys, type KeyLayout, type Target } from '../render/piano';
import { PLAY } from '../theme';
import '../earTraining.css';

type Phase = 'setup' | 'playing' | 'answer' | 'feedback' | 'summary';

interface Session {
  exercise: Exercise;
  level: Level;
  questions: EarQuestion[];
  index: number;
  answers: QuestionOutcome[];
  /** Odpowiedzi do podsumowania: pytanie, co użytkownik zagrał/wybrał i wynik. */
  details: QuestionDetail[];
  startedWall: number;
}

interface QuestionDetail {
  question: EarQuestion;
  chosen: string[];
  correct: boolean;
  score: number;
}

interface Feedback {
  correct: boolean;
  title: string;
  detail: string;
}

interface SummaryState {
  result: ReturnType<typeof summarizeSession>;
  best: number;
  record: boolean;
}

const EXERCISES: { id: Exercise; desc: string; meta: string; icon: IconName }[] = [
  { id: 'note', desc: 'Najpierw C4, potem dźwięk do powtórzenia. Błąd oktawy niskiego dźwięku z mikrofonu wybaczamy.', meta: '10 pytań · zagraj na klawiaturze', icon: 'listen' },
  { id: 'interval', desc: 'Dwa dźwięki — melodycznie albo harmonicznie. Wskaż nazwę interwału.', meta: '10 pytań · wybierz interwał', icon: 'wave' },
  { id: 'melody', desc: 'Krótka melodia z gamy C-dur. Zagraj ją w tej samej kolejności.', meta: '10 pytań · echo na klawiaturze', icon: 'notes' },
  { id: 'triad', desc: 'Trójdźwięk: dur, moll, a na poziomie 3 także zmniejszony i zwiększony. Poziom 2 gra przewroty.', meta: '10 pytań · wybierz jakość', icon: 'keys' },
];

const LEVEL_HINT: Record<Level, string> = { 1: 'łatwy', 2: 'średni', 3: 'trudny' };

const FOOT =
  'Graj na pianinie przez mikrofon, MIDI, klawiaturę ekranową albo komputerową. Odtworzenie pytania obniża punktację o 20%. W „Powtórz dźwięk” błąd oktawy niskiego dźwięku z mikrofonu wybaczamy.';

function notesWord(n: number): string {
  if (n === 1) return 'dźwięk';
  if (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) return 'dźwięki';
  return 'dźwięków';
}

function pointsText(points: number): string {
  return Number.isInteger(points) ? String(points) : points.toFixed(1).replace('.', ',');
}

function statusText(phase: Phase, q: EarQuestion, attempts: number, played: number): string {
  if (phase === 'playing') return q.exercise === 'melody' ? 'Słuchaj melodii…' : 'Słuchaj…';
  if (q.exercise === 'note') return attempts === 0 ? 'Zagraj dźwięk na klawiaturze.' : `Próba ${Math.min(attempts + 1, q.maxAttempts ?? 3)} z ${q.maxAttempts ?? 3}.`;
  if (q.exercise === 'melody') {
    if (played === 0) return `Zagraj ${q.expected.length} ${notesWord(q.expected.length)} na klawiaturze.`;
    if (played >= q.expected.length) return 'Zagrane. Sprawdź, cofnij ostatnią nutę albo poczekaj chwilę.';
    return `Zagrane: ${played} z ${q.expected.length}.`;
  }
  return 'Wybierz jedną z odpowiedzi.';
}

function questionTitle(q: EarQuestion): string {
  if (q.exercise === 'note') return 'Powtórz dźwięk';
  if (q.exercise === 'melody') return 'Echo melodii';
  if (q.exercise === 'interval') return 'Jaki to interwał?';
  return q.level === 3 ? 'Jaki to trójdźwięk?' : 'Dur czy moll?';
}

/** Czas ciszy po ostatniej nucie echa, po którym uznajemy sekwencję za skończoną. */
const ECHO_SETTLE_MS = 900;

function answerText(q: EarQuestion, name: (midi: number) => string): string {
  if (q.exercise === 'note' || q.exercise === 'melody') return q.expected.map(name).join(' ');
  return q.answer;
}

function pinoMood(phase: Phase, feedback: Feedback | null): Mood {
  if (phase === 'playing') return 'listen';
  if (phase === 'feedback' && feedback) return feedback.correct ? 'happy' : 'sad';
  return 'idle';
}

function summaryMood(result: SummaryState): Mood {
  if (result.record || result.result.accuracy >= 0.8) return 'happy';
  if (result.result.accuracy < 0.4) return 'sad';
  return 'idle';
}

/** Kwadraty postępu sesji w pasku tytułowym. */
function QuestionBar({ session, phase }: { session: Session; phase: Phase }) {
  const shown = phase === 'summary' ? SESSION_LENGTH : session.index + 1;
  return (
    <div className="et-progress-wrap">
      <div
        className="et-progress"
        role="progressbar"
        aria-label="Postęp sesji"
        aria-valuemin={0}
        aria-valuemax={SESSION_LENGTH}
        aria-valuenow={session.answers.length}
        aria-valuetext={`${session.answers.length} z ${SESSION_LENGTH} pytań`}
      >
        {Array.from({ length: SESSION_LENGTH }, (_, i) => {
          const answer = session.answers[i];
          const current = phase !== 'summary' && i === session.index && !answer;
          return <i key={i} className={answer ? (answer.correct ? 'ok' : 'bad') : current ? 'cur' : ''} />;
        })}
      </div>
      <span className="et-progress-count" aria-hidden="true">
        {shown}/{SESSION_LENGTH}
      </span>
    </div>
  );
}

/** Klawiatura ekranowa — canvas z obsługą wielu palców, jak w PlayerView. */
function EarKeyboard({
  lo,
  hi,
  hint,
  reveal,
  enabled,
  naming,
  labels,
}: {
  lo: number;
  hi: number;
  hint?: number;
  reveal: number[];
  enabled: boolean;
  naming: NamingSystem;
  labels: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layoutRef = useRef<{ layout: KeyLayout; kbTop: number; kbH: number } | null>(null);
  const pointersRef = useRef(new Map<number, number>());
  const liveRef = useRef({ hint, reveal, enabled });
  liveRef.current = { hint, reveal, enabled };

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const pos = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const down = (e: PointerEvent) => {
      const L = layoutRef.current;
      if (!L || !liveRef.current.enabled) return;
      const p = pos(e);
      const m = hitTest(L.layout, p.x, p.y, L.kbTop, L.kbH);
      if (m === null) return;
      cv.setPointerCapture(e.pointerId);
      pointersRef.current.set(e.pointerId, m);
      input.press(m, 'touch', 0.5 + 0.4 * Math.min(1, (p.y - L.kbTop) / L.kbH));
      e.preventDefault();
    };
    const move = (e: PointerEvent) => {
      const cur = pointersRef.current.get(e.pointerId);
      const L = layoutRef.current;
      if (cur === undefined || !L) return;
      const p = pos(e);
      const m = hitTest(L.layout, p.x, p.y, L.kbTop, L.kbH);
      if (m !== null && m !== cur) {
        input.release(cur, 'touch');
        input.press(m, 'touch');
        pointersRef.current.set(e.pointerId, m);
      }
    };
    const up = (e: PointerEvent) => {
      const cur = pointersRef.current.get(e.pointerId);
      if (cur === undefined) return;
      pointersRef.current.delete(e.pointerId);
      input.release(cur, 'touch');
    };
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    return () => {
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', up);
      for (const m of pointersRef.current.values()) input.release(m, 'touch');
      pointersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (enabled) return;
    for (const m of pointersRef.current.values()) input.release(m, 'touch');
    pointersRef.current.clear();
  }, [enabled]);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const cv = canvasRef.current;
      const wrap = wrapRef.current;
      if (!cv || !wrap) return;
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (w === 0 || h === 0) return;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const layout = layoutKeys(lo, hi, w);
      layoutRef.current = { layout, kbTop: 0, kbH: h };
      const live = liveRef.current;
      const targets = new Map<number, Target>();
      const active = new Set(input.active());
      if (live.reveal.length) {
        for (const m of live.reveal) {
          active.add(m);
          targets.set(m, { hand: 'R' });
        }
      } else if (live.hint !== undefined) {
        targets.set(live.hint, { hand: 'R' });
      }
      drawPiano(ctx, {
        w,
        h,
        layout,
        kbTop: 0,
        kbH: h,
        now: audio.now(),
        targets,
        active,
        flashes: new Map(),
        naming,
        labels,
        fingers: false,
        preferFlats: false,
        onlyKeyboard: true,
        freeColor: PLAY.free,
      });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [lo, hi, naming, labels]);

  return (
    <div className={`et-kb ${enabled ? '' : 'et-kb-off'}`} ref={wrapRef} role="group" aria-label="Klawiatura ekranowa — zagraj dźwięk">
      <canvas ref={canvasRef} />
    </div>
  );
}

export function EarTrainingScreen() {
  const settings = useStore(settingsStore);
  const progress = useStore(earTrainingStore);
  const route = useRoute();
  const routeLevel = parseLevelParam(route[2], 1, 3);
  const [exercise, setExercise] = useState<Exercise>(() => progress.last?.exercise ?? 'note');
  const [level, setLevel] = useState<Level>(() => (routeLevel ?? progress.last?.level ?? 1) as Level);
  const [session, setSession] = useState<Session | null>(null);
  const [phase, setPhase] = useState<Phase>('setup');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  useAutoDiag('ear-training');
  const [summary, setSummary] = useState<SummaryState | null>(null);
  const [hints, setHints] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [played, setPlayed] = useState<number[]>([]);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [reveal, setReveal] = useState<number[]>([]);

  // ekran nie może zgasnąć między odsłuchem a odpowiedzią
  useWakeLock(phase === 'playing' || phase === 'answer' || phase === 'feedback');

  // Zapamiętaj ćwiczenie i poziom — kolejne wejście wraca do ostatniego wyboru.
  useEffect(() => {
    saveLastSelection(exercise, level);
  }, [exercise, level]);

  const sessionRef = useRef<Session | null>(null);
  const phaseRef = useRef<Phase>('setup');
  const hintsRef = useRef(0);
  const attemptsRef = useRef(0);
  const playedRef = useRef<number[]>([]);
  const timersRef = useRef<number[]>([]);
  const aliveRef = useRef(true);
  const recordedRef = useRef(false);
  const playTokenRef = useRef(0);
  const lastOnsetRef = useRef<number | null>(null);
  const echoTimerRef = useRef(0);
  const answerRef = useRef<(midi: number, source: EarSource) => void>(() => undefined);

  const naming = settings.naming;
  const name = (midi: number) => noteName(midi, { system: naming, octave: true });

  const setPhaseNow = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const commitSession = (s: Session | null) => {
    sessionRef.current = s;
    setSession(s);
  };

  const clearTimers = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
    window.clearTimeout(echoTimerRef.current);
    echoTimerRef.current = 0;
  };

  const resetQuestionState = () => {
    hintsRef.current = 0;
    setHints(0);
    attemptsRef.current = 0;
    setAttempts(0);
    playedRef.current = [];
    setPlayed([]);
    setSelectedChoice(null);
    setFeedback(null);
    setInlineError(null);
    setReveal([]);
  };

  const startPlayback = async (q: EarQuestion, after: 'answer' | 'feedback' = 'answer') => {
    const token = ++playTokenRef.current;
    clearTimers();
    audio.synth?.stopAll();
    audio.setExpected([]);
    setInlineError(null);
    lastOnsetRef.current = null;
    setPhaseNow('playing');
    await audio.ensure().catch(() => undefined);
    const s = sessionRef.current;
    if (!aliveRef.current || token !== playTokenRef.current || !s || s.questions[s.index] !== q) return;

    let end = audio.now();
    if (audio.synth) {
      const base = audio.now() + 0.18;
      for (const n of q.play) {
        const when = base + n.at;
        audio.synth.play(n.midi, when, n.dur, n.velocity);
        input.markEcho(n.midi, when - audio.now() + n.dur + 0.6);
        end = Math.max(end, when + n.dur);
      }
    }

    const wait = Math.max(0.25, end + 0.65 - audio.now());
    const id = window.setTimeout(() => {
      if (!aliveRef.current || token !== playTokenRef.current) return;
      const cur = sessionRef.current;
      if (!cur || cur.questions[cur.index] !== q) return;
      setPhaseNow(after);
      if (after === 'answer' && q.expected.length) audio.setExpected(q.expected, q.expected);
    }, wait * 1000);
    timersRef.current.push(id);
  };

  const scheduleReplay = (q: EarQuestion) => {
    const id = window.setTimeout(() => {
      if (!aliveRef.current || phaseRef.current !== 'answer') return;
      const cur = sessionRef.current;
      if (!cur || cur.questions[cur.index] !== q) return;
      void startPlayback(q);
    }, 800);
    timersRef.current.push(id);
  };

  const finishQuestion = (outcome: QuestionOutcome, fb: Feedback, chosen: string[] = []) => {
    const s = sessionRef.current;
    if (!s || phaseRef.current !== 'answer') return;
    clearTimers();
    audio.setExpected([]);
    const question = s.questions[s.index];
    const next = {
      ...s,
      answers: [...s.answers, outcome],
      details: [...s.details, { question, chosen, correct: outcome.correct, score: outcome.score }],
    };
    commitSession(next);
    setPhaseNow('feedback');
    setFeedback(fb);
    setReveal(question.reveal);
    setInlineError(null);
  };

  const persistSession = (s: Session) => {
    const result = summarizeSession(s.answers);
    const saved = saveSessionResult(s.exercise, s.level, result.accuracy);
    return { result, saved };
  };

  const finishSession = (s: Session) => {
    if (recordedRef.current) return;
    recordedRef.current = true;
    clearTimers();
    audio.synth?.stopAll();
    audio.setExpected([]);
    const { result: summaryResult, saved } = persistSession(s);
    const seconds = Math.round((Date.now() - s.startedWall) / 1000);
    if (seconds >= 10) recordPractice(seconds, 'gra:sluch');
    setSummary({ result: summaryResult, best: saved.record ? saved.percent : saved.previous, record: saved.record });
    setPhaseNow('summary');
  };

  const startSession = (ex: Exercise, lvl: Level) => {
    clearTimers();
    playTokenRef.current++;
    audio.synth?.stopAll();
    audio.setExpected([]);
    void audio.ensure().catch(() => undefined);
    const cfg = settingsStore.get();
    if (cfg.micWanted && (audio.loopback || ['off', 'error', 'paused'].includes(audio.micState))) {
      void audio.startMic({ a4: cfg.a4, sensitivity: cfg.sensitivity, latencyMs: cfg.latencyMs });
    }
    const questions = Array.from({ length: SESSION_LENGTH }, () => generateQuestion(ex, lvl));
    const s: Session = { exercise: ex, level: lvl, questions, index: 0, answers: [], details: [], startedWall: Date.now() };
    setExercise(ex);
    setLevel(lvl);
    setSummary(null);
    recordedRef.current = false;
    commitSession(s);
    resetQuestionState();
    void startPlayback(questions[0]);
  };

  const replay = () => {
    const s = sessionRef.current;
    if (!s || phaseRef.current !== 'answer') return;
    hintsRef.current += 1;
    setHints(hintsRef.current);
    void startPlayback(s.questions[s.index]);
  };

  /** Odsłuch po odpowiedzi: bez podpowiedzi i bez zmiany fazy na „answer”. */
  const replayFeedback = () => {
    const s = sessionRef.current;
    if (!s || phaseRef.current !== 'feedback') return;
    void startPlayback(s.questions[s.index], 'feedback');
  };

  const evaluateEcho = (q: EarQuestion) => {
    if (phaseRef.current !== 'answer') return;
    const result = scoreEcho(q.expected, playedRef.current);
    finishQuestion(
      {
        score: scoreMelody(result.matched, result.total, hintsRef.current),
        correct: result.perfect,
        hints: hintsRef.current,
        firstTry: result.perfect && hintsRef.current === 0,
      },
      {
        correct: result.perfect,
        title: result.perfect ? 'Świetnie!' : result.matched === result.total ? 'Dobrze, ale bez dodatkowych nut' : 'Prawie!',
        detail: result.perfect
          ? `Bez błędu: ${q.expected.map(name).join(' ')}.`
          : `Trafiłeś ${result.matched} z ${result.total}. Poprawna melodia: ${q.expected.map(name).join(' ')}.`,
      },
      playedRef.current.map(name),
    );
  };

  const undoEcho = () => {
    const s = sessionRef.current;
    if (!s || phaseRef.current !== 'answer') return;
    const q = s.questions[s.index];
    if (q.exercise !== 'melody' || playedRef.current.length === 0) return;
    window.clearTimeout(echoTimerRef.current);
    echoTimerRef.current = 0;
    const seq = playedRef.current.slice(0, -1);
    playedRef.current = seq;
    setPlayed(seq);
    setInlineError(null);
  };

  const giveUpMelody = () => {
    const s = sessionRef.current;
    if (!s || phaseRef.current !== 'answer') return;
    const q = s.questions[s.index];
    if (q.exercise !== 'melody') return;
    const result = scoreEcho(q.expected, playedRef.current);
    finishQuestion(
      { score: scoreMelody(result.matched, result.total, hintsRef.current), correct: false, hints: hintsRef.current, firstTry: false },
      {
        correct: false,
        title: 'Poprawna melodia',
        detail: `${q.expected.map(name).join(' ')}. Trafiłeś ${result.matched} z ${result.total}.`,
      },
      playedRef.current.map(name),
    );
  };

  const choose = (label: string) => {
    const s = sessionRef.current;
    if (!s || phaseRef.current !== 'answer') return;
    const q = s.questions[s.index];
    if (!q.choices.includes(label)) return;
    setSelectedChoice(label);
    const correct = label === q.answer;
    const notes = q.reveal.map(name).join(' ');
    finishQuestion(
      { score: scoreChoice(correct, hintsRef.current), correct, hints: hintsRef.current, firstTry: correct && hintsRef.current === 0 },
      {
        correct,
        title: correct ? 'Dobrze!' : 'Niestety',
        detail: q.exercise === 'interval' ? `To ${q.answer} (${notes}).` : `To trójdźwięk ${q.answer} (${notes}).`,
      },
      [label],
    );
  };

  const advance = () => {
    const s = sessionRef.current;
    if (!s || phaseRef.current !== 'feedback') return;
    clearTimers();
    audio.synth?.stopAll();
    audio.setExpected([]);
    if (s.answers.length >= SESSION_LENGTH || s.index + 1 >= s.questions.length) {
      finishSession(s);
      return;
    }
    const next = { ...s, index: s.index + 1 };
    commitSession(next);
    resetQuestionState();
    void startPlayback(next.questions[next.index]);
  };

  const backToSetup = () => {
    clearTimers();
    playTokenRef.current++;
    audio.synth?.stopAll();
    audio.setExpected([]);
    commitSession(null);
    setSummary(null);
    resetQuestionState();
    setPhaseNow('setup');
  };

  const onPlayedNote = (midi: number, source: EarSource) => {
    const s = sessionRef.current;
    if (!s || phaseRef.current !== 'answer') return;
    const q = s.questions[s.index];

    if (q.exercise === 'note') {
      const nextAttempt = attemptsRef.current + 1;
      attemptsRef.current = nextAttempt;
      setAttempts(nextAttempt);
      const check = checkNoteAnswer(q.expected[0], midi, { source, exercise: 'note' });
      if (check.correct) {
        finishQuestion(
          {
            score: scoreNoteAttempt(nextAttempt, hintsRef.current),
            correct: true,
            hints: hintsRef.current,
            firstTry: nextAttempt === 1 && hintsRef.current === 0,
          },
          {
            correct: true,
            title: check.octaveForgiven ? 'Dobrze — oktawa wybaczona' : 'Dobrze!',
            detail: `To ${name(q.expected[0])}.`,
          },
          [name(midi)],
        );
      } else if (nextAttempt < (q.maxAttempts ?? 3)) {
        setInlineError(`Nie ten dźwięk. Próba ${nextAttempt} z ${q.maxAttempts ?? 3} — posłuchaj jeszcze raz.`);
        scheduleReplay(q);
      } else {
        finishQuestion(
          { score: 0, correct: false, hints: hintsRef.current, firstTry: false },
          { correct: false, title: 'Niestety', detail: `Szukany dźwięk to ${name(q.expected[0])}.` },
          [name(midi)],
        );
      }
      return;
    }

    if (q.exercise === 'melody') {
      // Dodatkowe nuty nie kończą od razu sekwencji: ocena czeka na chwilę ciszy (albo „Sprawdź”).
      if (playedRef.current.length >= q.expected.length + 4) return;
      const seq = [...playedRef.current, midi];
      playedRef.current = seq;
      setPlayed(seq);
      window.clearTimeout(echoTimerRef.current);
      echoTimerRef.current = 0;
      if (seq.length < q.expected.length) return;
      echoTimerRef.current = window.setTimeout(() => {
        echoTimerRef.current = 0;
        if (!aliveRef.current || phaseRef.current !== 'answer') return;
        const cur = sessionRef.current;
        if (!cur || cur.questions[cur.index] !== q) return;
        evaluateEcho(q);
      }, ECHO_SETTLE_MS);
    }
  };
  answerRef.current = onPlayedNote;

  useEffect(() => {
    input.start();
    return input.subscribe((ev) => {
      if (ev.type !== 'on') return;
      if (phaseRef.current !== 'answer') return;
      // akord albo powtórna detekcja mikrofonu nie mogą zjeść kilku prób ani dopisać nut do echa
      const ms = ev.time * 1000;
      if (!acceptOnset(lastOnsetRef.current, ms)) return;
      lastOnsetRef.current = ms;
      answerRef.current(ev.midi, ev.source);
    });
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      playTokenRef.current++;
      for (const id of timersRef.current) window.clearTimeout(id);
      timersRef.current = [];
      window.clearTimeout(echoTimerRef.current);
      echoTimerRef.current = 0;
      audio.setExpected([]);
      audio.synth?.stopAll();
      const s = sessionRef.current;
      if (s && !recordedRef.current) {
        const seconds = Math.round((Date.now() - s.startedWall) / 1000);
        if (seconds >= 10) recordPractice(seconds, 'gra:sluch');
        // Wyjście po ostatnim feedbacku (zanim padnie „Zobacz wynik”) nie może zgubić wyniku sesji.
        if (s.answers.length >= SESSION_LENGTH) {
          const result = summarizeSession(s.answers);
          saveSessionResult(s.exercise, s.level, result.accuracy);
        }
        recordedRef.current = true;
      }
    };
  }, []);

  const q = session?.questions[session.index] ?? null;
  const setupBest = progress.best?.[bestKey(exercise, level)] ?? 0;
  const canPlay = q?.exercise === 'note' || q?.exercise === 'melody';
  const kbRange: [number, number] = q?.exercise === 'note' && q.level === 3 ? [55, 79] : [60, 72];
  const showPlay = phase !== 'setup' && phase !== 'summary' && !!q && !!session;
  const fewChoices = (q?.choices.length ?? 0) <= 4;
  const misses = session?.details.filter((d) => !d.correct).slice(0, 4) ?? [];

  return (
    <div className="screen et-screen">
      <TopBar
        title="Trening słuchu"
        sub={
          session && phase !== 'summary'
            ? `${EXERCISE_TITLES[session.exercise]} · poziom ${session.level}`
            : phase === 'summary'
              ? 'Podsumowanie sesji'
              : 'Usłysz, rozpoznaj, zagraj'
        }
        onBack={() => goUp('/trening')}
      >
        {session && phase !== 'setup' && <QuestionBar session={session} phase={phase} />}
        <MicChip compact />
      </TopBar>

      {phase === 'setup' && (
        <div className="et-setup">
          <div className="et-ex-grid" role="group" aria-label="Wybierz ćwiczenie">
            {EXERCISES.map((item, i) => (
              <button
                key={item.id}
                className={`et-ex enter ${exercise === item.id ? 'on' : ''}`}
                style={{ ['--i' as string]: i }}
                onClick={() => setExercise(item.id)}
                aria-pressed={exercise === item.id}
              >
                <span className="et-ex-ico">
                  <Icon name={item.icon} />
                </span>
                <span className="et-ex-body">
                  <span className="et-ex-title">{EXERCISE_TITLES[item.id]}</span>
                  <span className="et-ex-desc clamp-2">{item.desc}</span>
                  <span className="et-ex-meta">{item.meta}</span>
                </span>
              </button>
            ))}
          </div>

          <div className="et-setup-bar">
            <div className="et-level">
              <span className="label">Poziom</span>
              <Seg
                value={level}
                onChange={setLevel}
                label="Poziom ćwiczenia"
                options={([1, 2, 3] as Level[]).map((l) => ({ v: l, label: `${l} ${LEVEL_HINT[l]}`, title: LEVEL_HINT[l] }))}
              />
            </div>
            <div className="et-best">
              <span className="label">Rekord</span>
              <span className="lcd" aria-label={setupBest > 0 ? `Rekord ${setupBest} procent` : 'Brak rekordu'}>
                {setupBest > 0 ? `${setupBest}%` : '—'}
              </span>
            </div>
            <p className="et-foot clamp-2">{FOOT}</p>
            <button className="btn primary big et-start" onClick={() => startSession(exercise, level)}>
              <Icon name="play" /> Start
            </button>
          </div>
        </div>
      )}

      {showPlay && q && session && (
        <div className="et-play">
          <section className="panel et-question" aria-labelledby="et-question-title">
            <header className="et-head">
              <h2 id="et-question-title">{questionTitle(q)}</h2>
              <div className="et-tags">
                {q.exercise === 'note' && (
                  <span className="tag">
                    odniesienie: {q.reference !== undefined ? name(q.reference) : '—'}
                  </span>
                )}
                {q.exercise === 'melody' && (
                  <span className="tag">
                    początek: {q.start !== undefined ? name(q.start) : '—'}
                  </span>
                )}
                {q.exercise === 'triad' && !!q.inversion && <span className="tag">przewrót {q.inversion}</span>}
                {hints > 0 && <span className="tag pine">podpowiedź ×{hints}</span>}
              </div>
            </header>

            <div className="et-middle">
              <div className={`et-speaker-wrap ${phase === 'playing' ? 'playing' : ''}`}>
                <button
                  className="btn primary big et-speaker"
                  onClick={phase === 'feedback' ? replayFeedback : replay}
                  disabled={phase !== 'answer' && phase !== 'feedback'}
                  aria-label={
                    phase === 'playing'
                      ? 'Trwa odtwarzanie'
                      : phase === 'feedback'
                        ? 'Odsłuchaj poprawną odpowiedź'
                        : 'Odtwórz pytanie — podpowiedź obniża punkty'
                  }
                >
                  <span className="et-waves" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <Icon name={phase === 'playing' ? 'volume' : 'play'} />
                </button>
                <span className="et-speaker-label label" aria-hidden="true">
                  {phase === 'playing' ? 'Słuchaj' : phase === 'feedback' ? 'Odsłuchaj' : 'Odtwórz'}
                </span>
              </div>

              <Mascot mood={pinoMood(phase, feedback)} className="et-pino" label="Pino" />

              <div className="et-talk">
                <div className={`et-say ${feedback ? (feedback.correct ? 'ok' : 'bad') : inlineError ? 'bad' : ''}`} role="status" aria-live="polite">
                  {feedback ? (
                    <>
                      <b>{feedback.title}</b>
                      <span>{feedback.detail}</span>
                    </>
                  ) : inlineError ? (
                    <span>{inlineError}</span>
                  ) : (
                    <span>{statusText(phase, q, attempts, played.length)}</span>
                  )}
                </div>
                <div className="et-actions">
                  {phase === 'feedback' ? (
                    <button className="btn primary" onClick={advance}>
                      <Icon name="check" /> {session.answers.length >= SESSION_LENGTH ? 'Zobacz wynik' : 'Dalej'}
                    </button>
                  ) : q.exercise === 'melody' && phase === 'answer' ? (
                    <>
                      {played.length > 0 && (
                        <button className="btn" onClick={undoEcho}>
                          <Icon name="undo" /> Cofnij ostatnią
                        </button>
                      )}
                      {played.length >= q.expected.length && (
                        <button className="btn primary" onClick={() => evaluateEcho(q)}>
                          <Icon name="check" /> Sprawdź
                        </button>
                      )}
                      <button className="btn ghost" onClick={giveUpMelody}>
                        Pokaż odpowiedź
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            </div>

            {q.exercise === 'melody' && (
              <div className="et-dots" aria-hidden="true">
                {q.expected.map((_, i) => (
                  <i key={i} className={i < played.length ? 'on' : ''} />
                ))}
              </div>
            )}

            {q.choices.length > 0 && (
              <div
                key={session.index}
                className={`et-choices ${fewChoices ? 'et-choices-few' : 'et-choices-many'}`}
                role="group"
                aria-label="Odpowiedzi"
              >
                {q.choices.map((choice, i) => (
                  <button
                    key={choice}
                    className={`et-choice enter ${feedback && choice === q.answer ? 'ok' : ''} ${
                      feedback && selectedChoice === choice && choice !== q.answer ? 'bad' : ''
                    }`}
                    style={{ ['--i' as string]: i }}
                    onClick={() => choose(choice)}
                    disabled={phase !== 'answer'}
                  >
                    {choice}
                  </button>
                ))}
              </div>
            )}
          </section>

          {canPlay && (
            <EarKeyboard
              lo={kbRange[0]}
              hi={kbRange[1]}
              hint={phase === 'answer' && q.exercise === 'melody' ? q.start : undefined}
              reveal={phase === 'feedback' ? reveal : []}
              enabled={phase === 'answer'}
              naming={naming}
              labels={settings.showLabels}
            />
          )}
        </div>
      )}

      {phase === 'summary' && summary && session && (
        <section className="panel et-summary" aria-label="Podsumowanie sesji">
          <div className="et-summary-top">
            <Mascot mood={summaryMood(summary)} className="et-summary-pino" label="Pino" />
            <div className="et-summary-main">
              <span className="et-summary-kicker">
                {EXERCISE_TITLES[session.exercise]} · poziom {session.level} · {summary.result.total} pytań
              </span>
              <span className="lcd big et-score" aria-label={`Wynik ${Math.round(summary.result.accuracy * 100)} procent`}>
                {Math.round(summary.result.accuracy * 100)}%
              </span>
              <span className={`badge et-record ${summary.record ? 'et-new-record' : ''}`}>
                {summary.record && <Icon name="trophy" />}
                {summary.record ? 'Nowy rekord!' : `Rekord: ${summary.best}%`}
              </span>
            </div>
          </div>

          <div className="et-summary-stats">
            <div className="stat enter" style={{ ['--i' as string]: 0 }}>
              <b>{pointsText(summary.result.points)}/10</b>
              <span>punkty</span>
            </div>
            <div className="stat enter" style={{ ['--i' as string]: 1 }}>
              <b>
                {summary.result.firstTry}/{summary.result.total}
              </b>
              <span>za pierwszym razem</span>
            </div>
            <div className="stat enter" style={{ ['--i' as string]: 2 }}>
              <b>{summary.result.hinted}</b>
              <span>z podpowiedzią</span>
            </div>
          </div>

          {misses.length > 0 && (
            <div className="et-summary-misses" aria-label="Pytania do powtórki">
              <span className="label">Do powtórki</span>
              {misses.map((d, i) => (
                <div key={i} className="et-summary-miss">
                  <b>{questionTitle(d.question)}</b>
                  <span>poprawnie: {answerText(d.question, name)}</span>
                  {d.chosen.length > 0 && <span>twoja: {d.chosen.join(' ')}</span>}
                </div>
              ))}
            </div>
          )}

          <div className="et-summary-actions">
            <button className="btn primary big" onClick={() => startSession(session.exercise, session.level)}>
              <Icon name="restart" /> Jeszcze raz
            </button>
            <button className="btn" onClick={backToSetup}>
              Zmień ćwiczenie
            </button>
            <button className="btn ghost" onClick={() => goUp('/trening')}>
              Wyjdź
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
