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
  levelRange,
  noteLabel,
  notesForLevel,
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
import { parseLevelParam } from '../../games/levelParam';
import { input, type InputSource } from '../../input/InputHub';
import type { Level } from '../../music/types';
import { noteName, type NamingSystem } from '../../music/theory';
import { goUp, useRoute } from '../../router';
import { recordPractice } from '../../store/progress';
import { settingsStore } from '../../store/settings';
import { useStore } from '../../store/store';
import { useAutoDiag } from '../autoDiag';
import { useWakeLock } from '../hooks';
import { Icon } from '../Icons';
import { Mascot, Seg, Sheet, Toggle, TopBar } from '../kit';
import { MicChip, useMicState } from '../MicChip';
import { drawPiano, hitTest, layoutKeys, type KeyLayout } from '../render/piano';
import { drawQuizStaff } from '../render/quizStaff';
import { alpha, PLAY } from '../theme';
import '../noteQuiz.css';

type Phase = 'setup' | 'playing' | 'done';

interface Feedback {
  correct: boolean;
  label: string;
  note: QuizNote;
  flash: { midi: number; color: string; t: number } | null;
  highlight: QuizNote | null;
}

interface SessionSummary extends QuizSummary {
  best: number;
  isRecord: boolean;
  timeUp: boolean;
  /** Sesja skupiona na błędach nie bije normalnego rekordu. */
  focus: boolean;
}

interface NamePick {
  letter: number;
  acc: number;
}

const CLEFS: { v: ClefSetting; label: string; title: string }[] = [
  { v: 'treble', label: 'Wiolinowy', title: 'Klucz wiolinowy' },
  { v: 'bass', label: 'Basowy', title: 'Klucz basowy' },
  { v: 'both', label: 'Oba', title: 'Oba klucze na zmianę' },
];
const CLEF_LABEL: Record<ClefSetting, string> = { treble: 'Wiolinowy', bass: 'Basowy', both: 'Oba klucze' };
const LEVELS: Level[] = [1, 2, 3, 4, 5];
const MODES: { v: QuizMode; label: string; title: string }[] = [
  { v: 'training', label: 'Trening', title: 'Bez limitu czasu' },
  { v: 'timed', label: 'Na czas 60 s', title: '60 sekund' },
];
const LETTERS = [0, 1, 2, 3, 4, 5, 6];
const ACCIDENTALS: { v: number; label: string; name: string }[] = [
  { v: -1, label: '♭', name: 'Bemol' },
  { v: 0, label: '♮', name: 'Kasownik' },
  { v: 1, label: '♯', name: 'Krzyżyk' },
];

function fmt1(n: number): string {
  return n.toFixed(1).replace('.', ',');
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function rangeText(level: Level, clef: QuizClef, naming: NamingSystem): string {
  const [lo, hi] = levelRange(level, clef);
  const name = (midi: number) => noteName(midi, { system: naming, octave: true });
  return `${name(lo)}–${name(hi)}`;
}

function levelTitle(level: Level, clef: ClefSetting, naming: NamingSystem): string {
  if (clef === 'both') {
    return `Poziom ${level}: wiolinowy ${rangeText(level, 'treble', naming)}, basowy ${rangeText(level, 'bass', naming)}`;
  }
  return `Poziom ${level}: ${rangeText(level, clef, naming)}`;
}

function HudStat({ value, label, title }: { value: string | number; label: string; title: string }) {
  return (
    <div className="stat" title={title}>
      <b>{value}</b>
      <span>{label}</span>
    </div>
  );
}

function Source({ icon, label, on, title }: { icon: string; label: string; on: boolean; title: string }) {
  return (
    <span className={`nq-source ${on ? 'on' : ''}`} title={title}>
      <Icon name={icon} />
      <span>{label}</span>
    </span>
  );
}

export function NoteQuizScreen() {
  const settings = useStore(settingsStore);
  const quizState = useStore(noteQuizStore);
  const micState = useMicState();
  const route = useRoute();
  const routeLevel = parseLevelParam(route[2], 1, 5);
  const [phase, setPhase] = useState<Phase>('setup');
  useAutoDiag('note-quiz');
  const [cfg, setCfg] = useState<QuizConfig>(() => {
    const saved = noteQuizStore.get().lastConfig;
    return {
      clef: saved?.clef ?? 'treble',
      level: (routeLevel ?? saved?.level ?? 1) as Level,
      mode: saved?.mode ?? 'training',
      answer: saved?.answer ?? 'instrument',
    };
  });
  const [question, setQuestion] = useState<QuizNote | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [picked, setPicked] = useState<NamePick | null>(null);
  const [stats, setStats] = useState<QuizStats>(emptyStats);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [selectedAcc, setSelectedAcc] = useState(0);
  const [anyOctave, setAnyOctave] = useState(() => noteQuizStore.get().lastSource === 'mic');
  const [midiCount, setMidiCount] = useState(input.midiInputs.length);
  const [focus, setFocus] = useState<QuizNote[] | null>(null);

  const phaseRef = useRef<Phase>('setup');
  const cfgRef = useRef(cfg);
  const questionRef = useRef<QuizNote | null>(null);
  const focusRef = useRef<QuizNote[] | null>(null);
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

  // Zapamiętaj ustawienia rundy — kolejne wejście nie zaczyna od poziomu 1.
  useEffect(() => {
    noteQuizStore.set({ lastConfig: cfg });
  }, [cfg]);

  const askNext = useCallback(() => {
    const c = cfgRef.current;
    let clef: QuizClef;
    if (c.clef === 'both') {
      clef = nextClefRef.current;
      nextClefRef.current = clef === 'treble' ? 'bass' : 'treble';
    } else clef = c.clef;
    const focusNotes = focusRef.current;
    let note: QuizNote;
    if (focusNotes && focusNotes.length > 0) {
      const prev = questionRef.current;
      const pool = prev ? focusNotes.filter((n) => n.midi !== prev.midi) : focusNotes;
      const candidates = pool.length > 0 ? pool : focusNotes;
      note = candidates[Math.floor(Math.random() * candidates.length)];
    } else {
      note = pickNote(levelDef(c.level, clef), weightsFor(clef, c.level), questionRef.current, Math.random);
    }
    questionRef.current = note;
    questionAtRef.current = performance.now();
    feedbackRef.current = false;
    setFeedback(null);
    setPicked(null);
    setSelectedAcc(0);
    setQuestion(note);
  }, []);

  const playCorrect = useCallback((note: QuizNote) => {
    void audio.ensure().then(() => {
      if (phaseRef.current !== 'playing' || questionRef.current !== note) return;
      const now = audio.now();
      audio.synth?.play(note.midi, now + 0.05, 0.9, 0.75);
      // syntezator gra przez głośnik — nie pozwól mikrofonowi potraktować tego jako odpowiedzi
      input.markEcho(note.midi, 1.2);
    }).catch(() => undefined);
  }, []);

  const handleAnswer = useCallback(
    (correct: boolean, answerMidi?: number, pick?: NamePick) => {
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
      setPicked(pick ?? null);
      setFeedback({
        correct,
        label,
        note: q,
        flash: correct
          ? { midi: q.midi, color: PLAY.ok, t: audio.now() }
          : answerMidi !== undefined
            ? { midi: answerMidi, color: PLAY.bad, t: audio.now() }
            : null,
        highlight: !correct || cfgRef.current.answer === 'name' ? q : null,
      });
      if (!correct) playCorrect(q);
      window.clearTimeout(feedbackTimerRef.current);
      // W treningu błędna odpowiedź zostaje na ekranie: można odsłuchać poprawną nutę i przejść dalej.
      const stay = !correct && cfgRef.current.mode === 'training';
      if (!stay) {
        feedbackTimerRef.current = window.setTimeout(() => {
          if (phaseRef.current !== 'playing') return;
          setFeedback(null);
          askNext();
        }, correct ? 600 : 1500);
      }
    },
    [askNext, playCorrect],
  );

  const finishSession = useCallback((timeUp = false) => {
    if (phaseRef.current !== 'playing') return;
    window.clearTimeout(feedbackTimerRef.current);
    phaseRef.current = 'done';
    feedbackRef.current = true;
    const seconds = startedAtRef.current > 0 ? (performance.now() - startedAtRef.current) / 1000 : 0;
    if (!recordedRef.current && seconds >= 10) {
      recordPractice(Math.round(seconds), 'gra:nuty');
      recordedRef.current = true;
    }
    const c = cfgRef.current;
    const base = summarize(statsRef.current);
    const focusMode = !!focusRef.current;
    let best = focusMode ? 0 : bestFor(c.clef, c.level, c.mode, c.answer, anyOctaveRef.current);
    let isRecord = false;
    if (!focusMode && base.answered > 0) {
      const rec = recordBest(c.clef, c.level, c.mode, c.answer, anyOctaveRef.current, base.score);
      best = rec.best;
      isRecord = rec.isRecord;
    }
    setSummary({ ...base, best, isRecord, timeUp, focus: focusMode });
    setFeedback(null);
    setPicked(null);
    setPhase('done');
    audio.setExpected([]);
  }, []);

  const beginSession = useCallback(
    (focusNotes: QuizNote[] | null) => {
      window.clearTimeout(feedbackTimerRef.current);
      audio.setExpected([]);
      void audio.ensure().catch(() => undefined);
      const s = settingsStore.get();
      if (s.micWanted && (audio.loopback || ['off', 'error', 'paused'].includes(audio.micState))) {
        void audio.startMic({ a4: s.a4, sensitivity: s.sensitivity, latencyMs: s.latencyMs });
      }
      const c = cfgRef.current;
      focusRef.current = focusNotes && focusNotes.length > 0 ? focusNotes : null;
      setFocus(focusRef.current);
      questionRef.current = null;
      nextClefRef.current = c.clef === 'bass' ? 'bass' : 'treble';
      const st = emptyStats();
      statsRef.current = st;
      setStats(st);
      setSummary(null);
      setFeedback(null);
      setPicked(null);
      setSelectedAcc(0);
      setElapsed(0);
      recordedRef.current = false;
      startedAtRef.current = performance.now();
      feedbackRef.current = false;
      phaseRef.current = 'playing';
      setPhase('playing');
      askNext();
    },
    [askNext],
  );

  const startSession = useCallback(() => beginSession(null), [beginSession]);

  const trainMistakes = useCallback(() => {
    const notes = summary?.mistakes.map((m) => m.note) ?? [];
    if (notes.length > 0) beginSession(notes);
  }, [beginSession, summary]);

  const nextQuestion = useCallback(() => {
    if (phaseRef.current !== 'playing') return;
    window.clearTimeout(feedbackTimerRef.current);
    audio.synth?.stopAll();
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
    focusRef.current = null;
    setFocus(null);
    setQuestion(null);
    setFeedback(null);
    setPicked(null);
    setSelectedAcc(0);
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

  // lista urządzeń MIDI (wskaźnik źródła w trybie „na instrumencie”)
  useEffect(() => {
    const sync = () => setMidiCount(input.midiInputs.length);
    sync();
    return input.onMidiChange(sync);
  }, []);

  // zegar rundy „Na czas”
  useEffect(() => {
    if (phase !== 'playing' || cfg.mode !== 'timed') return;
    const id = window.setInterval(() => {
      const seconds = (performance.now() - startedAtRef.current) / 1000;
      setElapsed(seconds);
      if (seconds >= TIMED_SECONDS) finishSession(true);
    }, 200);
    return () => window.clearInterval(id);
  }, [phase, cfg.mode, finishSession]);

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
        if (seconds >= 10) recordPractice(Math.round(seconds), 'gra:nuty');
        recordedRef.current = true;
      }
    },
    [],
  );

  const keyboardClef: QuizClef = question?.clef ?? (cfg.clef === 'bass' ? 'bass' : 'treble');
  const kbRange = useMemo(() => keyboardRange(levelDef(cfg.level, keyboardClef)), [cfg.level, keyboardClef]);
  const total = stats.correct + stats.wrong;
  const best = quizState.best[bestKey(cfg.clef, cfg.level, cfg.mode, cfg.answer, anyOctave)]?.score ?? 0;
  const timeLeft = Math.max(0, TIMED_SECONDS - elapsed);
  const lowTime = cfg.mode === 'timed' && timeLeft <= 10;

  const handleName = (letter: number) => {
    if (feedbackRef.current || phaseRef.current !== 'playing') return;
    const q = questionRef.current;
    if (!q) return;
    const acc = cfgRef.current.level >= 5 ? selectedAcc : 0;
    handleAnswer(checkNameAnswer(q, letter, acc), undefined, { letter, acc });
  };

  const cfgSub = `${CLEF_LABEL[cfg.clef]} · poziom ${cfg.level} · ${cfg.mode === 'timed' ? 'Na czas' : 'Trening'}${focus ? ' · błędy' : ''}`;
  const noteColor = feedback ? (feedback.correct ? PLAY.ok : PLAY.bad) : undefined;
  const answerAcc = cfg.level >= 5 ? selectedAcc : 0;
  // Po błędzie na poziomie 5 pokazujemy etykiety z faktycznym znakiem nuty, nie z wybranym przez użytkownika.
  const labelAcc = feedback && cfg.answer === 'name' && cfg.level >= 5 ? feedback.note.spelling.acc : answerAcc;
  const micOn = micState === 'on';
  const micTitle =
    micState === 'on'
      ? 'Mikrofon nasłuchuje'
      : micState === 'starting'
        ? 'Włączam mikrofon…'
        : micState === 'off'
          ? 'Mikrofon wyłączony'
          : 'Mikrofon niedostępny';

  return (
    <div className="screen nq-screen">
      <TopBar title="Czytanie nut" sub={phase === 'setup' ? 'Zobacz nutę, zagraj ją' : cfgSub} onBack={() => goUp('/trening')}>
        {phase === 'playing' && (
          <button className="icon-btn" onClick={() => finishSession(false)} aria-label="Zakończ rundę" title="Zakończ rundę">
            <Icon name="close" />
          </button>
        )}
        <MicChip compact />
      </TopBar>

      {phase === 'setup' && (
        <SetupPanel
          cfg={cfg}
          setCfg={(patch) => setCfg((c) => ({ ...c, ...patch }))}
          anyOctave={anyOctave}
          setAnyOctave={setOctave}
          best={best}
          naming={settings.naming}
          onStart={startSession}
        />
      )}

      {phase !== 'setup' && (
        <div className="nq-play">
          <div className="nq-board">
            <section className={`panel nq-staff-pane ${feedback ? (feedback.correct ? 'ok' : 'bad') : ''}`} aria-label="Pięciolinia">
              <StaffCanvas
                clef={keyboardClef}
                note={question}
                color={noteColor}
                label={feedback ? `Nuta ${feedback.label}` : 'Pięciolinia z nutą do odczytania'}
              />
              {feedback && (
                <span key={`${feedback.note.step}:${feedback.note.spelling.acc}:${feedback.correct ? 'ok' : 'bad'}`} className={`tag nq-reveal ${feedback.correct ? 'leaf' : 'tomato'}`}>
                  {feedback.label}
                </span>
              )}
            </section>

            <div className="nq-answer">
              <div className="nq-hud">
                <HudStat value={stats.score} label="pkt" title="Punkty" />
                <HudStat value={stats.streak} label="seria" title="Seria poprawnych odpowiedzi" />
                <HudStat value={total > 0 ? `${Math.round(accuracy(stats) * 100)}%` : '—'} label="celność" title="Skuteczność" />
                <HudStat value={total > 0 ? `${fmt1(averageResponse(stats))} s` : '—'} label="śr. czas" title="Średni czas odpowiedzi" />
              </div>

              {cfg.mode === 'timed' && (
                <div className={`nq-clock ${lowTime ? 'low' : ''}`} role="timer" aria-label={`Pozostało ${formatTime(timeLeft)}`}>
                  <span className="label">pozostały czas</span>
                  <span className="lcd">{formatTime(timeLeft)}</span>
                </div>
              )}

              <div className={`nq-status ${feedback ? (feedback.correct ? 'ok' : 'bad') : ''}`} role="status" aria-live="polite">
                {feedback ? (feedback.correct ? 'Dobrze!' : `Poprawna: ${feedback.label}`) : cfg.answer === 'instrument' ? 'Zagraj nutę' : 'Jaka to nuta?'}
              </div>

              {cfg.answer === 'instrument' ? (
                <>
                  <p className="nq-status-sub clamp-2 nq-instrument-sub">
                    {feedback && !feedback.correct ? 'Dobra odpowiedź jest podświetlona na klawiaturze.' : 'Mikrofon, MIDI albo klawiatura ekranowa.'}
                  </p>
                  <div className="nq-sources" role="group" aria-label="Źródła odpowiedzi">
                    <Source icon={micOn ? 'mic' : 'micOff'} label="Mikrofon" on={micOn} title={micTitle} />
                    <Source icon="usb" label={midiCount > 1 ? `MIDI ${midiCount}` : 'MIDI'} on={midiCount > 0} title={midiCount > 0 ? `MIDI: ${input.midiInputs.join(', ')}` : 'MIDI — brak urządzenia'} />
                    <Source
                      icon="keys"
                      label="Ekran"
                      on={quizState.lastSource === 'touch' || quizState.lastSource === 'keyboard'}
                      title="Klawiatura ekranowa i klawiatura komputera"
                    />
                  </div>
                  <Coach mode="instrument" />
                  <div className="nq-instrument-foot">
                    <Toggle on={anyOctave} onChange={setOctave} label="Dowolna oktawa" title="Liczy się nazwa dźwięku, nie oktawa" />
                    <span className="nq-foot-hint">przy mikrofonie</span>
                  </div>
                </>
              ) : (
                <div className="nq-name">
                  <Coach mode="name" />
                  {cfg.level >= 5 && (
                    <div className="nq-acc-row">
                      <span className="label">Znak</span>
                      <Seg
                        size="sm"
                        full
                        value={selectedAcc}
                        onChange={setSelectedAcc}
                        disabled={!!feedback}
                        label="Znak chromatyczny"
                        options={ACCIDENTALS.map((a) => ({ v: a.v, label: a.label, title: a.name }))}
                      />
                    </div>
                  )}
                  <div className="nq-letters" role="group" aria-label="Nazwy nut">
                    {LETTERS.map((letter) => {
                      const right = !!feedback && feedback.note.spelling.letter === letter;
                      const wrong = !!feedback && !feedback.correct && picked?.letter === letter && picked.letter !== feedback.note.spelling.letter;
                      return (
                        <button
                          key={letter}
                          className={`nq-letter ${right ? 'right' : ''} ${wrong ? 'wrong' : ''}`}
                          onClick={() => handleName(letter)}
                          disabled={!!feedback}
                          aria-label={`Odpowiedz ${answerLetterLabel(letter, labelAcc, settings.naming)}`}
                        >
                          {answerLetterLabel(letter, labelAcc, settings.naming)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {feedback && !feedback.correct && cfg.mode === 'training' && (
                <div className="nq-feedback-actions">
                  <button className="btn" onClick={() => playCorrect(feedback.note)}>
                    <Icon name="volume" /> Zagraj poprawną
                  </button>
                  <button className="btn primary" onClick={nextQuestion}>
                    Dalej <Icon name="next" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <QuizKeyboard lo={kbRange[0]} hi={kbRange[1]} highlight={feedback?.highlight ?? null} flash={feedback?.flash ?? null} naming={settings.naming} />
        </div>
      )}

      {phase === 'done' && summary && (
        <SummarySheet
          summary={summary}
          naming={settings.naming}
          onAgain={startSession}
          onSettings={backToSetup}
          onTrainMistakes={trainMistakes}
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
  naming,
  onStart,
}: {
  cfg: QuizConfig;
  setCfg: (patch: Partial<QuizConfig>) => void;
  anyOctave: boolean;
  setAnyOctave: (v: boolean) => void;
  best: number;
  naming: NamingSystem;
  onStart: () => void;
}) {
  const previewNote = useMemo(() => {
    const clef: QuizClef = cfg.clef === 'bass' ? 'bass' : 'treble';
    const naturals = notesForLevel(levelDef(cfg.level, clef)).filter((note) => note.spelling.acc === 0);
    return naturals[Math.floor((naturals.length - 1) / 2)] ?? null;
  }, [cfg.clef, cfg.level]);

  const visibleRange = cfg.clef === 'both' ? `W ${rangeText(cfg.level, 'treble', naming)} · B ${rangeText(cfg.level, 'bass', naming)}` : rangeText(cfg.level, cfg.clef, naming);

  const fields = [
    {
      key: 'clef',
      label: 'Klucz',
      control: (
        <Seg
          size="sm"
          full
          value={cfg.clef}
          onChange={(v) => setCfg({ clef: v })}
          label="Klucz"
          options={CLEFS.map((c) => ({ v: c.v, label: c.label, title: c.title }))}
        />
      ),
      desc: 'Wiolinowy dla prawej ręki, basowy dla lewej.',
    },
    {
      key: 'level',
      label: 'Poziom',
      control: (
        <Seg
          size="sm"
          full
          value={cfg.level}
          onChange={(v) => setCfg({ level: v })}
          label="Poziom"
          options={LEVELS.map((level) => ({ v: level, label: String(level), title: levelTitle(level, cfg.clef, naming) }))}
        />
      ),
      desc: `Zakres: ${visibleRange}${cfg.level >= 5 ? ' · znaki chromatyczne' : ''}`,
    },
    {
      key: 'mode',
      label: 'Tryb',
      control: (
        <Seg
          size="sm"
          full
          value={cfg.mode}
          onChange={(v) => setCfg({ mode: v })}
          label="Tryb"
          options={MODES.map((m) => ({ v: m.v, label: m.label, title: m.title }))}
        />
      ),
      desc: 'Na czas: 60 sekund na jak najwięcej nut.',
    },
    {
      key: 'answer',
      label: 'Odpowiadaj',
      control: (
        <Seg
          size="sm"
          full
          value={cfg.answer}
          onChange={(v) => setCfg({ answer: v })}
          label="Sposób odpowiedzi"
          options={[
            { v: 'instrument' as const, label: 'Instrument', title: 'Zagraj nutę na pianinie lub klawiaturze' },
            { v: 'name' as const, label: 'Nazwa', title: 'Wybierz nazwę nuty' },
          ]}
        />
      ),
      desc: 'Zagraj na instrumencie albo wskaż nazwę.',
    },
  ];

  return (
    <div className="nq-setup">
      <section className="panel nq-settings-panel" aria-label="Ustawienia rundy">
        <div className="nq-setup-head">
          <span className="label">Nowa runda</span>
          <small>Wybierz zakres i sposób odpowiedzi</small>
        </div>

        <div className="nq-fields">
          {fields.map((field, i) => (
            <div key={field.key} className="nq-field enter" style={{ ['--i' as string]: i }}>
              <span className="label">{field.label}</span>
              {field.control}
              <span className="nq-field-desc clamp-2">{field.desc}</span>
            </div>
          ))}
        </div>

        <div className="nq-octave-row">
          <Toggle
            on={anyOctave}
            onChange={setAnyOctave}
            label="Dowolna oktawa"
            disabled={cfg.answer !== 'instrument'}
            title={cfg.answer === 'instrument' ? 'Liczy się nazwa dźwięku, nie oktawa' : 'Dostępne przy odpowiedzi na instrumencie'}
          />
          <span className="nq-octave-hint">Przy mikrofonie telefon może pomylić oktawę.</span>
        </div>

        <div className="nq-preview" aria-hidden="true">
          <StaffCanvas clef={cfg.clef === 'bass' ? 'bass' : 'treble'} note={previewNote} label="Podgląd pięciolinii" />
          <div className="nq-preview-cap">
            <span className="label">Podgląd</span>
            <span>Tak wygląda nuta na pięciolinii.</span>
          </div>
        </div>

        <div className="nq-setup-info">
          <div className="nq-info-row">
            <Icon name="star" />
            <span>
              <span className="label">Punkty</span> 10 punktów plus bonus za serię i szybką odpowiedź.
            </span>
          </div>
          <div className="nq-info-row">
            <Icon name="heart" />
            <span>
              <span className="label">Bez kar</span> Błędna odpowiedź nie odejmuje punktów — próbuj dalej.
            </span>
          </div>
          <div className="nq-info-row">
            <Icon name="trophy" />
            <span>
              <span className="label">Rekord</span> Liczy się osobno dla klucza, poziomu, trybu, sposobu odpowiedzi i oktawy.
            </span>
          </div>
        </div>
      </section>

      <aside className="panel nq-start enter" style={{ ['--i' as string]: 4 }} aria-label="Start rundy">
        <div className="nq-start-hero">
          <div className="nq-start-bubble">Pokaż, co umiesz!</div>
          <Mascot mood="wave" className="nq-start-mascot" />
        </div>

        <div className="nq-start-record">
          <div className="nq-start-record-text">
            <span className="label">Rekord</span>
            <small title={shortConfig(cfg, anyOctave)}>{shortConfig(cfg, anyOctave)}</small>
          </div>
          <span className="lcd nq-record-lcd" aria-label={`Rekord: ${best > 0 ? `${best} punktów` : 'brak'}`}>
            {best > 0 ? best : '—'}
          </span>
        </div>

        <button className="btn primary big nq-start-btn" onClick={onStart}>
          <Icon name="play" /> Start
        </button>
        <p className="nq-start-tip clamp-2">Zagraj na pianinie, MIDI albo ekranie. Możesz też wybrać nazwę nuty.</p>
      </aside>
    </div>
  );
}

function shortConfig(cfg: QuizConfig, anyOctave: boolean): string {
  const answer = cfg.answer === 'name' ? 'nazwa' : anyOctave ? 'instrument, dowolna oktawa' : 'instrument, dokładna oktawa';
  return `${CLEF_LABEL[cfg.clef]} · poziom ${cfg.level} · ${cfg.mode === 'timed' ? 'Na czas' : 'Trening'} · ${answer}`;
}

/** Dodatkowa podpowiedź na szerokim ekranie — na telefonie się nie mieści. */
function Coach({ mode }: { mode: 'instrument' | 'name' }) {
  const steps =
    mode === 'instrument'
      ? ['Odczytaj nutę z pięciolinii.', 'Zagraj ją na pianinie, MIDI albo ekranie.', 'Aplikacja sprawdzi wysokość dźwięku.']
      : ['Spójrz na klucz i położenie nuty.', 'Wybierz pasującą literę.', 'Na poziomie 5 ustaw też znak chromatyczny.'];
  return (
    <section className="nq-coach" aria-label="Jak odpowiedzieć">
      <span className="label">Jak odpowiedzieć</span>
      <ol>
        {steps.map((step, i) => (
          <li key={step}>
            <span className="nq-step-n">{i + 1}</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function SummarySheet({
  summary,
  naming,
  onAgain,
  onSettings,
  onTrainMistakes,
  onExit,
}: {
  summary: SessionSummary;
  naming: NamingSystem;
  onAgain: () => void;
  onSettings: () => void;
  onTrainMistakes: () => void;
  onExit: () => void;
}) {
  const mood = summary.isRecord ? 'happy' : summary.answered > 0 && summary.accuracy < 0.5 ? 'sad' : 'idle';
  return (
    <Sheet title="Wynik" onClose={onExit} className="nq-summary" closeLabel="Wyjdź">
      <div className="nq-summary-body">
        <div className="nq-summary-left">
          <Mascot mood={mood} className="nq-summary-mascot" label={summary.isRecord ? 'Pino cieszy się z rekordu' : mood === 'sad' ? 'Pino martwi się błędami' : 'Pino podsumowuje rundę'} />
          <div className="nq-summary-score">
            <span className="label">{summary.timeUp ? 'Czas minął' : 'Punkty'}</span>
            <div className="nq-summary-score-line">
              <span className="lcd big">{summary.score}</span>
              <span className="nq-summary-unit">pkt</span>
            </div>
          </div>
          {summary.focus ? (
            <span className="badge nq-summary-record">
              <Icon name="target" /> Trening błędów
            </span>
          ) : (
            summary.isRecord && (
              <span className="badge nq-summary-record">
                <Icon name="trophy" /> Nowy rekord!
              </span>
            )
          )}
          {!summary.focus && (
            <div className="nq-summary-best">
              <span className="label">Rekord</span>
              <span className="num">{summary.best > 0 ? `${summary.best} pkt` : '—'}</span>
            </div>
          )}
        </div>

        <div className="nq-summary-right">
          <div className="nq-summary-stats">
            <HudStat value={`${summary.correct}/${summary.answered}`} label="trafione" title="Trafione odpowiedzi" />
            <HudStat value={summary.answered > 0 ? `${Math.round(summary.accuracy * 100)}%` : '—'} label="celność" title="Skuteczność" />
            <HudStat value={summary.answered > 0 ? `${fmt1(summary.averageTime)} s` : '—'} label="śr. czas" title="Średni czas odpowiedzi" />
            <HudStat value={summary.bestStreak} label="seria" title="Najdłuższa seria" />
          </div>

          <div className="nq-summary-mistakes">
            <span className="label">Najczęstsze błędy</span>
            <div className="nq-mistake-tags">
              {summary.answered === 0 ? (
                <span className="tag">Brak odpowiedzi w tej rundzie</span>
              ) : summary.mistakes.length === 0 ? (
                <span className="tag leaf">Bez błędów — tak trzymaj!</span>
              ) : (
                summary.mistakes.slice(0, 4).map((m, i) => (
                  <span key={m.key} className="tag tomato enter" style={{ ['--i' as string]: i }}>
                    {noteLabel(m.note, naming)} · {m.count}×
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="nq-summary-actions">
            <button className="btn primary big" onClick={onAgain}>
              <Icon name="restart" /> Jeszcze raz
            </button>
            {summary.mistakes.length > 0 && (
              <button className="btn big" onClick={onTrainMistakes}>
                <Icon name="target" /> Trenuj błędy
              </button>
            )}
            <button className="btn big" onClick={onSettings}>
              Ustawienia
            </button>
            <button className="btn ghost big" onClick={onExit}>
              Wyjdź
            </button>
          </div>
        </div>
      </div>
    </Sheet>
  );
}

function StaffCanvas({ clef, note, color, label }: { clef: QuizClef; note: QuizNote | null; color?: string; label: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef({ clef, note, color });
  propsRef.current = { clef, note, color };

  useEffect(() => {
    const cv = canvasRef.current;
    const wrap = wrapRef.current;
    if (!cv || !wrap) return;
    let alive = true;
    const draw = () => {
      if (!alive) return;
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
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(wrap);
    void document.fonts?.ready.then(() => draw());
    return () => {
      alive = false;
      ro.disconnect();
    };
  }, [clef, note, color]);

  return (
    <div className="nq-staff-canvas" ref={wrapRef}>
      <canvas ref={canvasRef} role="img" aria-label={label} />
    </div>
  );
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
        freeColor: PLAY.free,
      });
      if (p.highlight) {
        const k = layout.byMidi.get(p.highlight.midi);
        if (k) {
          const bh = k.black ? h * 0.62 : h;
          ctx.fillStyle = alpha(PLAY.ok, 0.32);
          ctx.fillRect(k.x, 0, k.w, bh);
          ctx.strokeStyle = PLAY.ok;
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
    <div className="nq-keyboard" ref={wrapRef} role="group" aria-label="Klawiatura ekranowa">
      <canvas ref={canvasRef} />
    </div>
  );
}
