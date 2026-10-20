import { useEffect, useRef, useState } from 'react';
import { audio } from '../../audio/AudioEngine';
import {
  EXERCISE_TITLES,
  SESSION_LENGTH,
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
import { earTrainingStore, saveSessionResult } from '../../games/earTrainingStore';
import { input } from '../../input/InputHub';
import { noteName, type NamingSystem } from '../../music/theory';
import { goUp } from '../../router';
import { recordPractice } from '../../store/progress';
import { settingsStore } from '../../store/settings';
import { useStore } from '../../store/store';
import { Icon } from '../Icons';
import { MicChip } from '../MicChip';
import { drawPiano, hitTest, layoutKeys, type KeyLayout, type Target } from '../render/piano';
import '../earTraining.css';

type Phase = 'setup' | 'playing' | 'answer' | 'feedback' | 'summary';

interface Session {
  exercise: Exercise;
  level: Level;
  questions: EarQuestion[];
  index: number;
  answers: QuestionOutcome[];
  startedWall: number;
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

const EXERCISES: { id: Exercise; desc: string; icon: string }[] = [
  { id: 'note', desc: 'Najpierw C4, potem dźwięk do powtórzenia. Błąd oktawy niskiego dźwięku z mikrofonu wybaczamy.', icon: 'listen' },
  { id: 'interval', desc: 'Dwa dźwięki — melodycznie albo harmonicznie. Wskaż nazwę interwału.', icon: 'wave' },
  { id: 'melody', desc: 'Krótka melodia z gamy C-dur. Zagraj ją w tej samej kolejności.', icon: 'notes' },
  { id: 'triad', desc: 'Trójdźwięk w postaci zasadniczej: dur, moll, a na poziomie 3 także zmniejszony i zwiększony.', icon: 'keys' },
];

const LEVEL_HINT: Record<Level, string> = { 1: 'łatwy', 2: 'średni', 3: 'trudny' };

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
  if (q.exercise === 'melody') return played === 0 ? `Zagraj ${q.expected.length} ${notesWord(q.expected.length)} na klawiaturze.` : `Zagrane: ${played} z ${q.expected.length}.`;
  return 'Wybierz jedną z odpowiedzi.';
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
      });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [lo, hi, naming, labels]);

  return (
    <div className={`et-kb ${enabled ? '' : 'et-kb-off'}`} ref={wrapRef}>
      <canvas ref={canvasRef} />
    </div>
  );
}

export function EarTrainingScreen() {
  const settings = useStore(settingsStore);
  const progress = useStore(earTrainingStore);
  const [exercise, setExercise] = useState<Exercise>('note');
  const [level, setLevel] = useState<Level>(1);
  const [session, setSession] = useState<Session | null>(null);
  const [phase, setPhase] = useState<Phase>('setup');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [summary, setSummary] = useState<SummaryState | null>(null);
  const [hints, setHints] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [played, setPlayed] = useState<number[]>([]);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [reveal, setReveal] = useState<number[]>([]);

  const sessionRef = useRef<Session | null>(null);
  const phaseRef = useRef<Phase>('setup');
  const hintsRef = useRef(0);
  const attemptsRef = useRef(0);
  const playedRef = useRef<number[]>([]);
  const timersRef = useRef<number[]>([]);
  const aliveRef = useRef(true);
  const recordedRef = useRef(false);
  const playTokenRef = useRef(0);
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

  const startPlayback = async (q: EarQuestion) => {
    const token = ++playTokenRef.current;
    clearTimers();
    audio.synth?.stopAll();
    audio.setExpected([]);
    setInlineError(null);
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
      setPhaseNow('answer');
      if (q.expected.length) audio.setExpected(q.expected, q.expected);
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

  const finishQuestion = (outcome: QuestionOutcome, fb: Feedback) => {
    const s = sessionRef.current;
    if (!s || phaseRef.current !== 'answer') return;
    clearTimers();
    audio.setExpected([]);
    const next = { ...s, answers: [...s.answers, outcome] };
    commitSession(next);
    setPhaseNow('feedback');
    setFeedback(fb);
    setReveal(s.questions[s.index].reveal);
    setInlineError(null);
  };

  const finishSession = (s: Session) => {
    if (recordedRef.current) return;
    recordedRef.current = true;
    clearTimers();
    audio.synth?.stopAll();
    audio.setExpected([]);
    const summaryResult = summarizeSession(s.answers);
    const saved = saveSessionResult(s.exercise, s.level, summaryResult.accuracy);
    const seconds = Math.round((Date.now() - s.startedWall) / 1000);
    if (seconds >= 10) recordPractice(seconds);
    setSummary({ result: summaryResult, best: saved.record ? saved.percent : saved.previous, record: saved.record });
    setPhaseNow('summary');
  };

  const startSession = (ex: Exercise, lvl: Level) => {
    clearTimers();
    playTokenRef.current++;
    audio.synth?.stopAll();
    audio.setExpected([]);
    const questions = Array.from({ length: SESSION_LENGTH }, () => generateQuestion(ex, lvl));
    const s: Session = { exercise: ex, level: lvl, questions, index: 0, answers: [], startedWall: Date.now() };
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

  const giveUpMelody = () => {
    const s = sessionRef.current;
    if (!s || phaseRef.current !== 'answer') return;
    const q = s.questions[s.index];
    if (q.exercise !== 'melody') return;
    const result = scoreEcho(q.expected, playedRef.current);
    finishQuestion(
      { score: scoreMelody(result.matched, result.total, hintsRef.current), correct: false, hints: hintsRef.current },
      {
        correct: false,
        title: 'Poprawna melodia',
        detail: `${q.expected.map(name).join(' ')}. Trafiłeś ${result.matched} z ${result.total}.`,
      },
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
      { score: scoreChoice(correct, hintsRef.current), correct, hints: hintsRef.current },
      {
        correct,
        title: correct ? 'Dobrze!' : 'Niestety',
        detail: q.exercise === 'interval' ? `To ${q.answer} (${notes}).` : `To trójdźwięk ${q.answer} (${notes}).`,
      },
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
          { score: scoreNoteAttempt(nextAttempt, hintsRef.current), correct: true, hints: hintsRef.current },
          {
            correct: true,
            title: check.octaveForgiven ? 'Dobrze — oktawa wybaczona' : 'Dobrze!',
            detail: `To ${name(q.expected[0])}.`,
          },
        );
      } else if (nextAttempt < (q.maxAttempts ?? 3)) {
        setInlineError(`Nie ten dźwięk. Próba ${nextAttempt} z ${q.maxAttempts ?? 3} — posłuchaj jeszcze raz.`);
        scheduleReplay(q);
      } else {
        finishQuestion(
          { score: 0, correct: false, hints: hintsRef.current },
          { correct: false, title: 'Niestety', detail: `Szukany dźwięk to ${name(q.expected[0])}.` },
        );
      }
      return;
    }

    if (q.exercise === 'melody') {
      if (playedRef.current.length >= q.expected.length) return;
      const seq = [...playedRef.current, midi];
      playedRef.current = seq;
      setPlayed(seq);
      if (seq.length < q.expected.length) return;
      const result = scoreEcho(q.expected, seq);
      finishQuestion(
        { score: scoreMelody(result.matched, result.total, hintsRef.current), correct: result.perfect, hints: hintsRef.current },
        {
          correct: result.perfect,
          title: result.perfect ? 'Świetnie!' : 'Prawie!',
          detail: result.perfect
            ? `Bez błędu: ${q.expected.map(name).join(' ')}.`
            : `Trafiłeś ${result.matched} z ${result.total}. Poprawna melodia: ${q.expected.map(name).join(' ')}.`,
        },
      );
    }
  };
  answerRef.current = onPlayedNote;

  useEffect(() => {
    input.start();
    return input.subscribe((ev) => {
      if (ev.type !== 'on') return;
      if (phaseRef.current !== 'answer') return;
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
      audio.setExpected([]);
      audio.synth?.stopAll();
      const s = sessionRef.current;
      if (s && !recordedRef.current) {
        const seconds = Math.round((Date.now() - s.startedWall) / 1000);
        if (seconds >= 10) recordPractice(seconds);
        recordedRef.current = true;
      }
    };
  }, []);

  const q = session?.questions[session.index] ?? null;
  const setupBest = progress.best?.[bestKey(exercise, level)] ?? 0;
  const canPlay = q?.exercise === 'note' || q?.exercise === 'melody';
  const kbRange: [number, number] = q?.exercise === 'note' && q.level === 3 ? [55, 79] : [60, 72];

  return (
    <div className="et-screen">
      <div className="topbar et-top">
        <button className="icon-btn" onClick={() => goUp('/trening')} aria-label="Wróć">
          <Icon name="back" />
        </button>
        <div className="titles">
          <h1>Trening słuchu</h1>
          <div className="sub">
            {session && phase !== 'summary' ? `${EXERCISE_TITLES[session.exercise]} · poziom ${session.level}` : phase === 'summary' ? 'Podsumowanie sesji' : 'Usłysz, rozpoznaj, zagraj'}
          </div>
        </div>
        {session && phase !== 'summary' && (
          <span className="et-count">
            {session.index + 1}/{SESSION_LENGTH}
          </span>
        )}
        <MicChip compact />
      </div>

      {phase === 'setup' && (
        <div className="et-setup">
          <div className="et-ex-grid">
            {EXERCISES.map((item) => (
              <button key={item.id} className={`et-ex ${exercise === item.id ? 'on' : ''}`} onClick={() => setExercise(item.id)} aria-pressed={exercise === item.id}>
                <span className="et-ex-ico">
                  <Icon name={item.icon} />
                </span>
                <b>{EXERCISE_TITLES[item.id]}</b>
                <small>{item.desc}</small>
              </button>
            ))}
          </div>
          <div className="et-setup-row">
            <span className="et-setup-label">Poziom</span>
            <div className="seg et-levels" role="group" aria-label="Poziom ćwiczenia">
              {([1, 2, 3] as Level[]).map((l) => (
                <button key={l} className={level === l ? 'on' : ''} onClick={() => setLevel(l)} aria-pressed={level === l} title={LEVEL_HINT[l]}>
                  {l}
                </button>
              ))}
            </div>
            <span className="et-best">{setupBest > 0 ? `Rekord: ${setupBest}%` : 'Brak rekordu'}</span>
            <button className="btn primary big et-start" onClick={() => startSession(exercise, level)}>
              <Icon name="play" /> Start
            </button>
          </div>
          <p className="et-foot">Graj na pianinie przez mikrofon, MIDI, klawiaturę ekranową albo komputerową. Odtworzenie pytania obniża punktację o 20%. W „Powtórz dźwięk” błąd oktawy niskiego dźwięku z mikrofonu wybaczamy.</p>
        </div>
      )}

      {phase !== 'setup' && phase !== 'summary' && q && session && (
        <div className="et-play">
          <div className="et-question">
            <div className="et-head">
              <h2>
                {q.exercise === 'note'
                  ? 'Powtórz dźwięk'
                  : q.exercise === 'melody'
                    ? 'Echo melodii'
                    : q.exercise === 'interval'
                      ? 'Jaki to interwał?'
                      : q.level === 3
                        ? 'Jaki to trójdźwięk?'
                        : 'Dur czy moll?'}
              </h2>
              {q.exercise === 'note' && <span className="et-tag">odniesienie: {q.reference !== undefined ? name(q.reference) : '—'}</span>}
              {q.exercise === 'melody' && <span className="et-tag">początek: {q.start !== undefined ? name(q.start) : '—'}</span>}
              {hints > 0 && <span className="et-tag et-hint">podpowiedź ×{hints}</span>}
            </div>

            <div className="et-status">
              {feedback ? (
                <div className={`et-feedback ${feedback.correct ? 'ok' : 'bad'}`} role="status">
                  <b>{feedback.title}</b> <span>{feedback.detail}</span>
                </div>
              ) : inlineError ? (
                <div className="et-feedback bad" role="status">
                  {inlineError}
                </div>
              ) : (
                <span className="muted">{statusText(phase, q, attempts, played.length)}</span>
              )}
              {q.exercise === 'melody' && !feedback && (
                <span className="et-dots" aria-hidden="true">
                  {q.expected.map((_, i) => (
                    <i key={i} className={i < played.length ? 'on' : ''} />
                  ))}
                </span>
              )}
            </div>

            <div className="et-controls">
              {phase !== 'feedback' && (
                <button className="btn primary big" onClick={replay} disabled={phase !== 'answer'}>
                  <Icon name="play" /> Odtwórz
                </button>
              )}
              {q.exercise === 'melody' && phase === 'answer' && (
                <button className="btn ghost" onClick={giveUpMelody}>
                  Pokaż odpowiedź
                </button>
              )}
              {phase === 'feedback' && (
                <button className="btn primary big" onClick={advance}>
                  <Icon name="check" /> Dalej
                </button>
              )}
            </div>

            {q.choices.length > 0 && (
              <div className={`et-choices ${q.choices.length > 8 ? 'et-choices-many' : ''}`}>
                {q.choices.map((choice) => (
                  <button
                    key={choice}
                    className={`et-choice ${feedback && choice === q.answer ? 'ok' : ''} ${feedback && selectedChoice === choice && choice !== q.answer ? 'bad' : ''}`}
                    onClick={() => choose(choice)}
                    disabled={phase !== 'answer'}
                  >
                    {choice}
                  </button>
                ))}
              </div>
            )}
          </div>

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
        <div className="et-summary">
          <div className="et-summary-main">
            <span className="et-summary-kicker">
              {EXERCISE_TITLES[session.exercise]} · poziom {session.level}
            </span>
            <div className="et-points">
              {pointsText(summary.result.points)}
              <span>/10</span>
            </div>
            {summary.record ? (
              <div className="et-record">
                <Icon name="trophy" /> Nowy rekord! {summary.best}%
              </div>
            ) : (
              <div className="et-best-line">
                Rekord: <b>{summary.best}%</b>
              </div>
            )}
          </div>
          <div className="et-summary-grid">
            <div className="stat">
              <b>{Math.round(summary.result.accuracy * 100)}%</b>
              <span>skuteczność</span>
            </div>
            <div className="stat">
              <b>
                {summary.result.correct}/{summary.result.total}
              </b>
              <span>w pełni poprawne</span>
            </div>
            <div className="stat">
              <b>{summary.result.hinted}</b>
              <span>z podpowiedzią</span>
            </div>
          </div>
          <div className="et-summary-actions">
            <button className="btn primary big" onClick={() => startSession(session.exercise, session.level)}>
              <Icon name="restart" /> Jeszcze raz
            </button>
            <button className="btn big" onClick={backToSetup}>
              Inne ćwiczenie
            </button>
            <button className="btn ghost big" onClick={() => goUp('/trening')}>
              Wróć
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
