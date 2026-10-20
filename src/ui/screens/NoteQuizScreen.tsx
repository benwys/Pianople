import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audio } from '../../audio/AudioEngine';
import {
  TIMED_SECONDS,
  accuracy,
  answerLetterLabel,
  applyAnswer,
  averageResponse,
  bestKey,
  checkAnswer,
  checkNameAnswer,
  emptyStats,
  keyboardRange,
  levelDef,
  noteLabel,
  pickNote,
  summarize,
  updateWeights,
  type ClefSetting,
  type QuizClef,
  type QuizConfig,
  type QuizMode,
  type QuizNote,
  type QuizStats,
  type QuizSummary,
} from '../../games/noteQuiz';
import { bestFor, noteQuizStore, recordBest, saveWeights, weightsFor } from '../../games/noteQuizStore';
import { input, type InputSource } from '../../input/InputHub';
import type { Level } from '../../music/types';
import type { NamingSystem } from '../../music/theory';
import { goUp } from '../../router';
import { recordPractice } from '../../store/progress';
import { settingsStore } from '../../store/settings';
import { useStore } from '../../store/store';
import { useWakeLock } from '../hooks';
import { Icon } from '../Icons';
import { MicChip } from '../MicChip';
import { COLORS, drawPiano, hitTest, layoutKeys, type KeyLayout } from '../render/piano';
import { drawQuizStaff } from '../render/quizStaff';
import '../noteQuiz.css';

type Phase = 'setup' | 'playing' | 'done';

interface Feedback {
  correct: boolean;
  label: string;
  flash: { midi: number; color: string; t: number } | null;
  highlight: QuizNote | null;
}

interface SessionSummary extends QuizSummary {
  best: number;
  isRecord: boolean;
  timeUp: boolean;
}

const CLEFS: { v: ClefSetting; label: string }[] = [
  { v: 'treble', label: 'Wiolinowy' },
  { v: 'bass', label: 'Basowy' },
  { v: 'both', label: 'Oba' },
];
const CLEF_LABEL: Record<ClefSetting, string> = { treble: 'Wiolinowy', bass: 'Basowy', both: 'Oba klucze' };
const LEVELS: Level[] = [1, 2, 3, 4, 5];
const MODES: { v: QuizMode; label: string; title: string }[] = [
  { v: 'training', label: 'Trening', title: 'Bez limitu czasu' },
  { v: 'timed', label: 'Na czas 60 s', title: '60 sekund' },
];
const LETTERS = [0, 1, 2, 3, 4, 5, 6];
const ACCIDENTALS: { v: number; label: string; name: string }[] = [
  { v: 0, label: '♮', name: 'Kasownik' },
  { v: 1, label: '♯', name: 'Krzyżyk' },
  { v: -1, label: '♭', name: 'Bemol' },
];

function fmt1(n: number): string {
  return n.toFixed(1).replace('.', ',');
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function NoteQuizScreen() {
  const settings = useStore(settingsStore);
  const quizState = useStore(noteQuizStore);
  const [phase, setPhase] = useState<Phase>('setup');
  const [cfg, setCfg] = useState<QuizConfig>({ clef: 'treble', level: 1, mode: 'training', answer: 'instrument' });
  const [question, setQuestion] = useState<QuizNote | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [stats, setStats] = useState<QuizStats>(emptyStats);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [selectedAcc, setSelectedAcc] = useState(0);
  const [anyOctave, setAnyOctave] = useState(() => noteQuizStore.get().lastSource === 'mic');

  const phaseRef = useRef<Phase>('setup');
  const cfgRef = useRef(cfg);
  const questionRef = useRef<QuizNote | null>(null);
  const feedbackRef = useRef(false);
  const statsRef = useRef<QuizStats>(stats);
  const startedAtRef = useRef(0);
  const questionAtRef = useRef(0);
  const recordedRef = useRef(false);
  const feedbackTimerRef = useRef(0);
  const nextClefRef = useRef<QuizClef>('treble');
  const anyOctaveRef = useRef(anyOctave);
  const lastSourceRef = useRef<InputSource>(noteQuizStore.get().lastSource);

  phaseRef.current = phase;
  cfgRef.current = cfg;
  anyOctaveRef.current = anyOctave;

  useWakeLock(phase === 'playing');

  const askNext = useCallback(() => {
    const c = cfgRef.current;
    let clef: QuizClef;
    if (c.clef === 'both') {
      clef = nextClefRef.current;
      nextClefRef.current = clef === 'treble' ? 'bass' : 'treble';
    } else clef = c.clef;
    const note = pickNote(levelDef(c.level, clef), weightsFor(clef, c.level), questionRef.current, Math.random);
    questionRef.current = note;
    questionAtRef.current = performance.now();
    feedbackRef.current = false;
    setQuestion(note);
  }, []);

  const handleAnswer = useCallback(
    (correct: boolean, answerMidi?: number) => {
      if (feedbackRef.current || phaseRef.current !== 'playing') return;
      const q = questionRef.current;
      if (!q) return;
      feedbackRef.current = true;
      const response = Math.max(0.05, (performance.now() - questionAtRef.current) / 1000);
      const label = noteLabel(q, settingsStore.get().naming);
      const nextStats = applyAnswer(statsRef.current, q, correct, response);
      statsRef.current = nextStats;
      setStats(nextStats);
      const level = cfgRef.current.level;
      saveWeights(q.clef, level, updateWeights(weightsFor(q.clef, level), q, correct, response));
      setSelectedAcc(0);
      setFeedback({
        correct,
        label,
        flash: correct
          ? { midi: q.midi, color: COLORS.ok, t: audio.now() }
          : answerMidi !== undefined
            ? { midi: answerMidi, color: COLORS.bad, t: audio.now() }
            : null,
        highlight: correct ? null : q,
      });
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = window.setTimeout(() => {
        if (phaseRef.current !== 'playing') return;
        setFeedback(null);
        askNext();
      }, correct ? 600 : 1500);
    },
    [askNext],
  );

  const finishSession = useCallback((timeUp = false) => {
    if (phaseRef.current !== 'playing') return;
    window.clearTimeout(feedbackTimerRef.current);
    phaseRef.current = 'done';
    feedbackRef.current = true;
    const seconds = startedAtRef.current > 0 ? (performance.now() - startedAtRef.current) / 1000 : 0;
    if (!recordedRef.current && seconds >= 10) {
      recordPractice(Math.round(seconds));
      recordedRef.current = true;
    }
    const c = cfgRef.current;
    const base = summarize(statsRef.current);
    let best = bestFor(c.clef, c.level, c.mode);
    let isRecord = false;
    if (base.answered > 0) {
      const rec = recordBest(c.clef, c.level, c.mode, base.score);
      best = rec.best;
      isRecord = rec.isRecord;
    }
    setSummary({ ...base, best, isRecord, timeUp });
    setFeedback(null);
    setPhase('done');
    audio.setExpected([]);
  }, []);

  const startSession = useCallback(() => {
    window.clearTimeout(feedbackTimerRef.current);
    audio.setExpected([]);
    void audio.ensure().catch(() => undefined);
    const s = settingsStore.get();
    if (s.micWanted && audio.micState === 'off') {
      void audio.startMic({ a4: s.a4, sensitivity: s.sensitivity, latencyMs: s.latencyMs });
    }
    const c = cfgRef.current;
    questionRef.current = null;
    nextClefRef.current = c.clef === 'bass' ? 'bass' : 'treble';
    const st = emptyStats();
    statsRef.current = st;
    setStats(st);
    setSummary(null);
    setFeedback(null);
    setSelectedAcc(0);
    setElapsed(0);
    recordedRef.current = false;
    startedAtRef.current = performance.now();
    feedbackRef.current = false;
    phaseRef.current = 'playing';
    setPhase('playing');
    askNext();
  }, [askNext]);

  const setOctave = useCallback((v: boolean) => {
    anyOctaveRef.current = v;
    setAnyOctave(v);
  }, []);

  const backToSetup = useCallback(() => {
    window.clearTimeout(feedbackTimerRef.current);
    audio.setExpected([]);
    phaseRef.current = 'setup';
    feedbackRef.current = true;
    questionRef.current = null;
    setQuestion(null);
    setFeedback(null);
    setSummary(null);
    setPhase('setup');
  }, []);

  // wejście: mikrofon / MIDI / klawiatura / klawiatura ekranowa
  useEffect(() => {
    input.start();
    return input.subscribe((ev) => {
      if (ev.type !== 'on') return;
      if (ev.source !== lastSourceRef.current) {
        lastSourceRef.current = ev.source;
        noteQuizStore.set({ lastSource: ev.source });
        const next = ev.source === 'mic';
        anyOctaveRef.current = next;
        setAnyOctave(next);
      }
      if (phaseRef.current !== 'playing' || feedbackRef.current) return;
      if (cfgRef.current.answer !== 'instrument') return;
      const q = questionRef.current;
      if (!q) return;
      handleAnswer(checkAnswer(q, ev.midi, anyOctaveRef.current), ev.midi);
    });
  }, [handleAnswer]);

  // zegar rundy „Na czas”
  useEffect(() => {
    if (phase !== 'playing') return;
    const id = window.setInterval(() => {
      const seconds = (performance.now() - startedAtRef.current) / 1000;
      setElapsed(seconds);
      if (cfgRef.current.mode === 'timed' && seconds >= TIMED_SECONDS) finishSession(true);
    }, 200);
    return () => window.clearInterval(id);
  }, [phase, finishSession]);

  // mikrofon dostaje cel, dopóki nuta (bez odpowiedzi) jest na pięciolinii
  useEffect(() => {
    if (phase === 'playing' && question && !feedback) audio.setExpected([question.midi], [question.midi]);
    else audio.setExpected([]);
    return () => audio.setExpected([]);
  }, [phase, question, feedback]);

  // sprzątanie: timery, detektor i ewentualny czas ćwiczenia
  useEffect(
    () => () => {
      window.clearTimeout(feedbackTimerRef.current);
      audio.setExpected([]);
      if (phaseRef.current === 'playing' && !recordedRef.current && startedAtRef.current > 0) {
        const seconds = (performance.now() - startedAtRef.current) / 1000;
        if (seconds >= 10) recordPractice(Math.round(seconds));
        recordedRef.current = true;
      }
    },
    [],
  );

  const keyboardClef: QuizClef = question?.clef ?? (cfg.clef === 'bass' ? 'bass' : 'treble');
  const kbRange = useMemo(() => keyboardRange(levelDef(cfg.level, keyboardClef)), [cfg.level, keyboardClef]);
  const total = stats.correct + stats.wrong;
  const best = quizState.best[bestKey(cfg.clef, cfg.level, cfg.mode)]?.score ?? 0;
  const timeLeft = Math.max(0, TIMED_SECONDS - elapsed);

  const handleName = (letter: number) => {
    if (feedbackRef.current || phaseRef.current !== 'playing') return;
    const q = questionRef.current;
    if (!q) return;
    handleAnswer(checkNameAnswer(q, letter, cfgRef.current.level >= 5 ? selectedAcc : 0));
  };

  const cfgSub = `${CLEF_LABEL[cfg.clef]} · poziom ${cfg.level} · ${cfg.mode === 'timed' ? 'Na czas' : 'Trening'}`;
  const noteColor = feedback ? (feedback.correct ? COLORS.ok : COLORS.bad) : undefined;

  return (
    <div className="screen nq-screen">
      <div className="topbar">
        <button className="icon-btn" onClick={() => goUp('/trening')} aria-label="Wróć">
          <Icon name="back" />
        </button>
        <div className="titles">
          <h1>Czytanie nut</h1>
          <div className="sub">{phase === 'setup' ? 'Zobacz nutę, zagraj ją' : cfgSub}</div>
        </div>
        {phase === 'playing' && (
          <button className="icon-btn" onClick={() => finishSession(false)} aria-label="Zakończ rundę" title="Zakończ rundę">
            <Icon name="close" />
          </button>
        )}
        <MicChip compact />
      </div>

      {phase === 'setup' && (
        <SetupPanel
          cfg={cfg}
          setCfg={(patch) => setCfg((c) => ({ ...c, ...patch }))}
          anyOctave={anyOctave}
          setAnyOctave={setOctave}
          best={best}
          onStart={startSession}
        />
      )}

      {phase !== 'setup' && (
        <div className="nq-play">
          <div className="nq-main">
            <div className={`nq-staff-pane ${feedback ? (feedback.correct ? 'ok' : 'bad') : ''}`}>
              <StaffCanvas clef={keyboardClef} note={question} color={noteColor} />
              {feedback && (
                <p className={`nq-note-name ${feedback.correct ? 'ok' : 'bad'}`}>
                  {feedback.correct ? 'Dobrze! ' : 'Poprawna: '}
                  {feedback.label}
                </p>
              )}
            </div>

            <div className="nq-answer">
              <div className="nq-hud">
                <span className="nq-pill" title="Punkty">
                  Pkt <b>{stats.score}</b>
                </span>
                <span className="nq-pill" title="Seria poprawnych odpowiedzi">
                  Seria <b>{stats.streak}</b>
                </span>
                <span className="nq-pill" title="Skuteczność">
                  Celność <b>{total > 0 ? `${Math.round(accuracy(stats) * 100)}%` : '—'}</b>
                </span>
                <span className="nq-pill" title="Średni czas odpowiedzi">
                  Śr. <b>{total > 0 ? `${fmt1(averageResponse(stats))} s` : '—'}</b>
                </span>
                {cfg.mode === 'timed' && (
                  <span className="nq-pill" title="Pozostały czas">
                    Czas <b>{formatTime(timeLeft)}</b>
                  </span>
                )}
              </div>

              {cfg.answer === 'instrument' ? (
                <>
                  <div className={`nq-hint ${feedback ? (feedback.correct ? 'ok' : 'bad') : ''}`} role="status" aria-live="polite">
                    {feedback ? (feedback.correct ? 'Dobrze!' : `Poprawna: ${feedback.label}`) : 'Zagraj nutę na pianinie'}
                  </div>
                  <div className="nq-sub">Mikrofon · MIDI · klawiatura ekranowa</div>
                  <button className={`nq-any ${anyOctave ? 'on' : ''}`} onClick={() => setOctave(!anyOctave)} aria-pressed={anyOctave}>
                    <Icon name={anyOctave ? 'check' : 'minus'} /> Dowolna oktawa
                  </button>
                  <div className="nq-spacer" />
                  {feedback && !feedback.correct && (
                    <div className="nq-sub">
                      Dobra odpowiedź jest podświetlona na klawiaturze. Następna nuta za chwilę…
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className={`nq-hint ${feedback ? (feedback.correct ? 'ok' : 'bad') : ''}`} role="status" aria-live="polite">
                    {feedback ? (feedback.correct ? 'Dobrze!' : `Poprawna: ${feedback.label}`) : 'Wybierz nazwę nuty'}
                  </div>
                  {cfg.level >= 5 && (
                    <div className="nq-acc-row" role="group" aria-label="Znak chromatyczny">
                      {ACCIDENTALS.map((a) => (
                        <button
                          key={a.v}
                          className={selectedAcc === a.v ? 'on' : ''}
                          onClick={() => setSelectedAcc(a.v)}
                          aria-pressed={selectedAcc === a.v}
                          aria-label={a.name}
                          title={a.name}
                          disabled={!!feedback}
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="nq-letters">
                    {LETTERS.map((letter) => (
                      <button
                        key={letter}
                        className="nq-letter"
                        onClick={() => handleName(letter)}
                        disabled={!!feedback}
                        aria-label={`Odpowiedz ${answerLetterLabel(letter, selectedAcc, settings.naming)}`}
                      >
                        {answerLetterLabel(letter, selectedAcc, settings.naming)}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <QuizKeyboard
            lo={kbRange[0]}
            hi={kbRange[1]}
            highlight={feedback?.highlight ?? null}
            flash={feedback?.flash ?? null}
            naming={settings.naming}
          />
        </div>
      )}

      {phase === 'done' && summary && (
        <SummaryDialog
          summary={summary}
          naming={settings.naming}
          context={cfgSub}
          onAgain={startSession}
          onSettings={backToSetup}
          onExit={() => goUp('/trening')}
        />
      )}
    </div>
  );
}

function SetupPanel({
  cfg,
  setCfg,
  anyOctave,
  setAnyOctave,
  best,
  onStart,
}: {
  cfg: QuizConfig;
  setCfg: (patch: Partial<QuizConfig>) => void;
  anyOctave: boolean;
  setAnyOctave: (v: boolean) => void;
  best: number;
  onStart: () => void;
}) {
  return (
    <div className="nq-setup card scroll">
      <div className="nq-setup-grid">
        <div className="nq-field">
          <span className="nq-label">Klucz</span>
          <div className="seg" role="group" aria-label="Klucz">
            {CLEFS.map((c) => (
              <button key={c.v} className={cfg.clef === c.v ? 'on' : ''} onClick={() => setCfg({ clef: c.v })} aria-pressed={cfg.clef === c.v}>
                {c.label}
              </button>
            ))}
          </div>
        </div>
        <div className="nq-field">
          <span className="nq-label">Poziom</span>
          <div className="seg" role="group" aria-label="Poziom">
            {LEVELS.map((l) => (
              <button key={l} className={cfg.level === l ? 'on' : ''} onClick={() => setCfg({ level: l })} aria-pressed={cfg.level === l} aria-label={`Poziom ${l}`}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="nq-field">
          <span className="nq-label">Tryb</span>
          <div className="seg" role="group" aria-label="Tryb">
            {MODES.map((m) => (
              <button key={m.v} className={cfg.mode === m.v ? 'on' : ''} onClick={() => setCfg({ mode: m.v })} aria-pressed={cfg.mode === m.v} title={m.title}>
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <div className="nq-field">
          <span className="nq-label">Odpowiadaj</span>
          <div className="nq-choice" role="group" aria-label="Sposób odpowiedzi">
            <button className={cfg.answer === 'instrument' ? 'on' : ''} onClick={() => setCfg({ answer: 'instrument' })} aria-pressed={cfg.answer === 'instrument'} title="Graj na instrumencie">
              <Icon name="hand" /> Graj
            </button>
            <button className={cfg.answer === 'name' ? 'on' : ''} onClick={() => setCfg({ answer: 'name' })} aria-pressed={cfg.answer === 'name'} title="Wybierz nazwę">
              <Icon name="keys" /> Nazwa
            </button>
          </div>
        </div>
      </div>

      {cfg.answer === 'instrument' && (
        <div className="nq-octave-row">
          <div className="lbl">
            <span>Dowolna oktawa</span>
            <small>Przydatne przy mikrofonie — telefon może pomylić oktawę.</small>
          </div>
          <div className="seg" role="group" aria-label="Zakres oktaw">
            <button className={!anyOctave ? 'on' : ''} onClick={() => setAnyOctave(false)} aria-pressed={!anyOctave}>
              Dokładna
            </button>
            <button className={anyOctave ? 'on' : ''} onClick={() => setAnyOctave(true)} aria-pressed={anyOctave}>
              Dowolna
            </button>
          </div>
        </div>
      )}

      <div className="nq-setup-bottom">
        <span className="nq-best">
          {best > 0 ? (
            <>
              Rekord: <b>{best}</b> pkt
            </>
          ) : (
            'Brak rekordu — pierwsza runda!'
          )}
        </span>
        <button className="btn primary big" onClick={onStart}>
          <Icon name="play" /> Start
        </button>
      </div>
      <p className="nq-tip faint">
        Graj na pianinie (mikrofon), pianinie cyfrowym (MIDI) albo klawiaturze ekranowej. Możesz też odpowiadać nazwą nuty.
      </p>
    </div>
  );
}

function SummaryDialog({
  summary,
  naming,
  context,
  onAgain,
  onSettings,
  onExit,
}: {
  summary: SessionSummary;
  naming: NamingSystem;
  context: string;
  onAgain: () => void;
  onSettings: () => void;
  onExit: () => void;
}) {
  return (
    <div className="overlay">
      <div className="dialog nq-summary" role="dialog" aria-modal="true" aria-labelledby="nq-summary-title">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 id="nq-summary-title">{summary.timeUp ? 'Czas minął!' : 'Koniec rundy'}</h2>
          {summary.isRecord && (
            <span className="badge nq-record">
              <Icon name="trophy" /> Nowy rekord!
            </span>
          )}
        </div>
        <p className="muted">{context}</p>
        <div className="nq-summary-score">
          <b>{summary.score}</b>
          <span>punktów</span>
        </div>
        <div className="nq-summary-grid">
          <div className="stat">
            <b>
              {summary.correct}/{summary.answered}
            </b>
            <span>trafione</span>
          </div>
          <div className="stat">
            <b>{summary.answered > 0 ? `${Math.round(summary.accuracy * 100)}%` : '—'}</b>
            <span>skuteczność</span>
          </div>
          <div className="stat">
            <b>{summary.answered > 0 ? `${fmt1(summary.averageTime)} s` : '—'}</b>
            <span>średni czas</span>
          </div>
          <div className="stat">
            <b>{summary.bestStreak}</b>
            <span>najdłuższa seria</span>
          </div>
        </div>
        <div className="nq-summary-record">
          Rekord: <b>{summary.best > 0 ? `${summary.best} pkt` : '—'}</b>
        </div>
        <div>
          <div className="nq-label">Najczęstsze błędy</div>
          {summary.mistakes.length === 0 ? (
            <p className="muted">Brak błędów — świetnie!</p>
          ) : (
            <ul className="nq-mistakes">
              {summary.mistakes.slice(0, 3).map((m) => (
                <li key={m.key}>
                  <span>{noteLabel(m.note, naming)}</span>
                  <b>{m.count}×</b>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="row">
          <button className="btn primary big" onClick={onAgain}>
            <Icon name="restart" /> Jeszcze raz
          </button>
          <button className="btn big" onClick={onSettings}>
            Ustawienia
          </button>
          <button className="btn ghost big" onClick={onExit}>
            Wróć
          </button>
        </div>
      </div>
    </div>
  );
}

function StaffCanvas({ clef, note, color }: { clef: QuizClef; note: QuizNote | null; color?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({ clef, note, color });
  propsRef.current = { clef, note, color };

  useEffect(() => {
    const cv = canvasRef.current;
    const wrap = cv?.parentElement;
    if (!cv || !wrap) return;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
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
      drawQuizStaff(ctx, { w, h, ...propsRef.current });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={canvasRef} />;
}

function QuizKeyboard({
  lo,
  hi,
  highlight,
  flash,
  naming,
}: {
  lo: number;
  hi: number;
  highlight: QuizNote | null;
  flash: { midi: number; color: string; t: number } | null;
  naming: NamingSystem;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layoutRef = useRef<{ layout: KeyLayout; kbTop: number; kbH: number } | null>(null);
  const propsRef = useRef({ lo, hi, highlight, flash, naming });
  propsRef.current = { lo, hi, highlight, flash, naming };

  useEffect(() => {
    const cv = canvasRef.current;
    const wrap = wrapRef.current;
    if (!cv || !wrap) return;
    const pointers = new Map<number, number>();
    const pos = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const down = (e: PointerEvent) => {
      const L = layoutRef.current;
      if (!L) return;
      const p = pos(e);
      const m = hitTest(L.layout, p.x, p.y, L.kbTop, L.kbH);
      if (m === null) return;
      cv.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, m);
      input.press(m, 'touch', 0.5 + 0.4 * Math.min(1, (p.y - L.kbTop) / L.kbH));
      e.preventDefault();
    };
    const move = (e: PointerEvent) => {
      const cur = pointers.get(e.pointerId);
      const L = layoutRef.current;
      if (cur === undefined || !L) return;
      const p = pos(e);
      const m = hitTest(L.layout, p.x, p.y, L.kbTop, L.kbH);
      if (m !== null && m !== cur) {
        input.release(cur, 'touch');
        input.press(m, 'touch');
        pointers.set(e.pointerId, m);
      }
    };
    const up = (e: PointerEvent) => {
      const cur = pointers.get(e.pointerId);
      if (cur === undefined) return;
      pointers.delete(e.pointerId);
      input.release(cur, 'touch');
    };
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);

    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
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
      const p = propsRef.current;
      const layout = layoutKeys(p.lo, p.hi, w);
      layoutRef.current = { layout, kbTop: 0, kbH: h };
      const flashes = new Map<number, { color: string; t: number }>();
      if (p.flash) flashes.set(p.flash.midi, { color: p.flash.color, t: p.flash.t });
      drawPiano(ctx, {
        w,
        h,
        layout,
        kbTop: 0,
        kbH: h,
        now: audio.now(),
        targets: new Map(),
        active: input.active(),
        flashes,
        naming: p.naming,
        labels: false,
        fingers: false,
        preferFlats: false,
        onlyKeyboard: true,
      });
      if (p.highlight) {
        const k = layout.byMidi.get(p.highlight.midi);
        if (k) {
          const bh = k.black ? h * 0.62 : h;
          ctx.fillStyle = 'rgba(102,187,106,0.34)';
          ctx.fillRect(k.x, 0, k.w, bh);
          ctx.strokeStyle = COLORS.ok;
          ctx.lineWidth = 2;
          ctx.strokeRect(k.x + 1, 1, Math.max(0, k.w - 2), Math.max(0, bh - 2));
        }
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', up);
      for (const m of pointers.values()) input.release(m, 'touch');
    };
  }, []);

  return (
    <div className="nq-keyboard" ref={wrapRef}>
      <canvas ref={canvasRef} />
    </div>
  );
}
