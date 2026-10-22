import { useEffect, useId, useState } from 'react';
import { buildDailyPicks, dailyStatus } from '../../data/dailyPlan';
import { findLesson, STAGES, TRACKS, trackOfStage } from '../../data/curriculum';
import { go } from '../../router';
import { dailyStore, ensureDailyPlan } from '../../store/daily';
import {
  dailySeries,
  isLessonUnlocked,
  localDate,
  nextLessonId,
  progressStore,
  recordDailyPlan,
  stageProgress,
  streak,
  type Progress,
} from '../../store/progress';
import { settingsStore } from '../../store/settings';
import { useStore } from '../../store/store';
import { Icon, type IconName } from '../Icons';
import { Mascot, TopBar, type Mood } from '../kit';
import { enterFullscreen } from '../hooks';
import './home.css';

const WEEK_SEGMENTS = 6;

function greeting(hour: number, todayMin: number, goal: number, days: number, started: boolean): { text: string; mood: Mood } {
  if (!started) return { text: 'Cześć! Jestem Pino. Zaczniemy od pierwszej lekcji?', mood: 'wave' };
  if (todayMin >= goal) return { text: 'Dzisiejszy cel zaliczony! Możesz grać dla przyjemności.', mood: 'happy' };
  if (hour >= 23 || hour < 5) return { text: 'Późno już… Może krótka gama na dobranoc?', mood: 'sleep' };
  const hello = hour < 11 ? 'Dzień dobry!' : hour >= 18 ? 'Dobry wieczór!' : 'Cześć!';
  if (todayMin > 0) return { text: `${hello} Jeszcze ${Math.max(1, Math.ceil(goal - todayMin))} min do celu.`, mood: 'idle' };
  if (days >= 2) return { text: `${hello} Seria ${days} dni — nie przerywajmy jej.`, mood: 'wave' };
  return { text: `${hello} ${goal} minut dziennie wystarczy, żeby robić postępy.`, mood: 'wave' };
}

/** Licznik mechaniczny: bębenki z cyframi przewijają się do wartości. */
function Odometer({ value, digits = 3 }: { value: number; digits?: number }) {
  const text = String(Math.max(0, Math.floor(value))).padStart(digits, '0');
  return (
    <span className="odo" aria-hidden="true">
      {[...text].map((ch, i) => (
        <span key={i} className="odo-d">
          <span className="odo-strip" style={{ ['--d' as string]: Number(ch), ['--i' as string]: i }}>
            {'0123456789'.split('').map((n) => (
              <b key={n}>{n}</b>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

/** Tekst na wyświetlaczu: litery pojawiają się po kolei, na końcu miga kursor. */
function LcdText({ text }: { text: string }) {
  const chars = [...text];
  return (
    <p className="lcd-text">
      <span aria-hidden="true">
        {chars.map((c, i) => (
          <i key={i} style={{ ['--i' as string]: i }}>
            {c}
          </i>
        ))}
        <i className="lcd-caret" style={{ ['--i' as string]: chars.length }} />
      </span>
      <span className="sr-only">{text}</span>
    </p>
  );
}

/** Wskaźnik wychyłowy dziennego celu — skala 0…cel, igła dochodzi do wartości z lekkim przestrzeleniem. */
function GoalMeter({ minutes, goal }: { minutes: number; goal: number }) {
  const v = Math.min(1.05, minutes / goal);
  const SWEEP = 36;
  const P = { x: 80, y: 110 };
  const at = (deg: number, r: number) => {
    const a = (deg * Math.PI) / 180;
    return [P.x + r * Math.sin(a), P.y - r * Math.cos(a)].map((n) => Math.round(n * 10) / 10);
  };
  const ticks = Array.from({ length: 11 }, (_, i) => {
    const deg = -SWEEP + (2 * SWEEP * i) / 10;
    const major = i % 5 === 0;
    const [x1, y1] = at(deg, 88);
    const [x2, y2] = at(deg, major ? 98 : 94);
    return <line key={i} className={major ? 'major' : ''} x1={x1} y1={y1} x2={x2} y2={y2} />;
  });
  const arc = (from: number, to: number, r: number) => {
    const [x1, y1] = at(from, r);
    const [x2, y2] = at(to, r);
    return `M${x1} ${y1}A${r} ${r} 0 0 1 ${x2} ${y2}`;
  };
  const [lx, ly] = at(-SWEEP, 105);
  const [rx, ry] = at(SWEEP, 105);
  const done = Math.floor(minutes);
  const clip = `meter-clip${useId().replace(/[^\w-]/g, '')}`;
  return (
    <div className="meter" role="meter" aria-label="Cel dnia" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(goal, done)} aria-valuetext={`${done} z ${goal} min`}>
      <svg className="meter-face" viewBox="0 0 160 54" aria-hidden="true">
        <clipPath id={clip}>
          <rect width="160" height="42" />
        </clipPath>
        <path className="meter-zone" d={arc(SWEEP * 0.6, SWEEP, 91)} />
        <path className="meter-arc" d={arc(-SWEEP, SWEEP, 88)} />
        {ticks}
        <text x={lx} y={ly}>
          0
        </text>
        <text x={rx} y={ry}>
          {goal}
        </text>
        <g clipPath={`url(#${clip})`}>
          <g className="meter-needle" style={{ ['--a' as string]: `${-SWEEP + 2 * SWEEP * v}deg` }}>
            <line x1={P.x} y1={P.y} x2={P.x} y2={P.y - 100} />
          </g>
        </g>
        <rect className="meter-plate" x="0" y="42" width="160" height="12" />
        <text className="meter-read" x="80" y="51">
          {done}/{goal} MIN
        </text>
      </svg>
    </div>
  );
}

/** Karta jednej pozycji planu: ikona, nazwa i stan (czas albo „zrobione”). */
function PlanCard({
  icon,
  label,
  title,
  minutes,
  done,
  index,
  onClick,
}: {
  icon: IconName;
  label: string;
  title: string;
  minutes: number;
  done: boolean;
  index: number;
  onClick: () => void;
}) {
  const state = done ? 'zrobione ✓' : `ok. ${minutes} min`;
  return (
    <button
      className={`plan-card enter ${done ? 'done' : ''}`}
      style={{ ['--i' as string]: index }}
      onClick={onClick}
      title={title}
      aria-label={`${label}: ${title} — ${state}`}
    >
      <span className="plan-card-top">
        <span className="plan-ico">
          <Icon name={icon} />
        </span>
        <span className="label plan-label">{label}</span>
        {done && (
          <span className="plan-tick" aria-hidden="true">
            <Icon name="check" />
          </span>
        )}
      </span>
      <b className="plan-title clamp-2">{title}</b>
      <span className={`plan-state ${done ? 'ok' : ''}`}>{state}</span>
    </button>
  );
}

/** Tydzień jako słupki z diod. */
function Week({ p }: { p: Progress }) {
  const days = dailySeries(7, p);
  const peak = Math.max(10, ...days.map((d) => d.minutes));
  const today = localDate();
  return (
    <div className="week" aria-label="Minuty ćwiczeń w ostatnim tygodniu">
      {days.map((d, k) => {
        const lit = d.minutes > 0 ? Math.max(1, Math.round(Math.min(1, d.minutes / peak) * WEEK_SEGMENTS)) : 0;
        return (
          <span key={d.date} className={`week-day ${d.date === today ? 'today' : ''}`} title={`${d.label}: ${Math.round(d.minutes)} min`}>
            <span className="week-bar">
              {Array.from({ length: WEEK_SEGMENTS }, (_, j) => (
                <i key={j} className={j < lit ? 'on' : ''} style={{ ['--j' as string]: k * 0.5 + j }} />
              ))}
            </span>
            <small>{d.label}</small>
          </span>
        );
      })}
    </div>
  );
}

export function Home() {
  const p = useStore(progressStore);
  const s = useStore(settingsStore);
  const daily = useStore(dailyStore);
  const [waved, setWaved] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaved(true), 2600);
    return () => clearTimeout(t);
  }, []);

  const now = new Date();
  const today = localDate(now);
  const plan = daily[today] ?? buildDailyPicks(p, now);
  const status = dailyStatus(p, plan, now);
  const plannedToday = p.dailyPlans?.includes(plan.date) ?? false;

  // Pierwsze wejście w dniu zapisuje plan; kolejne wejścia go nie zmieniają.
  useEffect(() => {
    ensureDailyPlan(p, new Date());
  }, [p]);

  // Cały plan zaliczony — data do postępów (i odznaki) oraz jeden komunikat Pino na dzień.
  useEffect(() => {
    if (!status.complete || plannedToday) return;
    recordDailyPlan(plan.date);
  }, [status.complete, plannedToday, plan.date]);

  const nextId = plan.lesson.id;
  const next = findLesson(nextId) ?? findLesson(nextLessonId(p));
  const stageIndex = next ? Math.max(0, STAGES.indexOf(next.stage)) : 0;
  const stage = STAGES[stageIndex];
  const track = trackOfStage(stage);
  const sp = stageProgress(p, stageIndex);
  const started = Object.keys(p.lessons).length > 0 || p.practiceSeconds > 0;
  const totalStars = Object.values(p.lessons).reduce((a, r) => a + r.stars, 0);
  const maxStars = STAGES.reduce((a, st) => a + st.lessons.length * 3, 0);
  const todayMin = ((p.daySeconds ?? {})[localDate()] ?? 0) / 60;
  const goal = Math.max(1, s.dailyGoalMin);
  const days = streak(p);
  const hi = greeting(new Date().getHours(), todayMin, goal, days, started);
  const mood: Mood = hi.mood === 'wave' && waved ? 'idle' : hi.mood;
  const fsSupported = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;

  return (
    <div className="screen home-screen">
      <TopBar title="Pianople">
        <span className="chip home-chip" title="Dni z rzędu">
          <Icon name="flame" />
          <Odometer value={days} />
          <span className="sr-only">{days} dni z rzędu</span>
        </span>
        <button className="chip home-chip" onClick={() => go('/statystyki')} title="Gwiazdki — statystyki">
          <Icon name="starFill" />
          <Odometer value={totalStars} />
          <span className="faint" aria-hidden="true">
            /{maxStars}
          </span>
          <span className="sr-only">
            {totalStars} z {maxStars} gwiazdek
          </span>
        </button>
        {fsSupported && (
          <button className="icon-btn hide-short" onClick={() => void enterFullscreen()} aria-label="Pełny ekran" title="Pełny ekran">
            <Icon name="fullscreen" />
          </button>
        )}
      </TopBar>

      <div className="home">
        <section className="unit" aria-label="Pino">
          <div className="unit-bezel">
            <span className="unit-brand" aria-hidden="true">
              <span className="led on" />
              Pino
            </span>
            <div className="unit-lcd">
              <LcdText key={hi.text} text={hi.text} />
              <Mascot mood={mood} className="unit-mascot" />
            </div>
          </div>
          <div className="unit-dials">
            <span className="label unit-print">Cel dnia</span>
            <GoalMeter minutes={todayMin} goal={goal} />
          </div>
          <Week p={p} />
        </section>

        <div className="home-main">
          <button className={`continue ${status.lesson ? 'done' : ''}`} onClick={() => go(`/lekcja/${nextId}`)}>
            <span className="continue-mark" aria-hidden="true">
              {String(stage.n).padStart(2, '0')}
            </span>
            <span className="continue-head">
              <span className="label">{started ? 'Kontynuuj' : 'Zacznij tutaj'}</span>
              <span className="tag ink">
                {track === TRACKS[0] ? '' : `Tor ${track.roman} · `}Etap {stage.n}/{track.stages.at(-1)!.n}
              </span>
            </span>
            {status.lesson && <span className="continue-stamp">zrobione</span>}
            <span className="continue-title">{plan.lesson.title}</span>
            <span className="continue-sub">
              {stage.title} · {stage.subtitle}
            </span>
            {next?.lesson.intro && <span className="continue-intro">{next.lesson.intro}</span>}
            <span className="continue-foot">
              <span className="nodes" aria-label={`Ukończone ${sp.done} z ${stage.lessons.length}`}>
                {stage.lessons.map((l) => {
                  const stars = p.lessons[l.id]?.stars ?? 0;
                  const cur = l.id === nextId;
                  const locked = !isLessonUnlocked(p, l.id);
                  return (
                    <i key={l.id} className={`node ${stars ? 'done' : ''} ${cur ? 'cur' : ''} ${locked ? 'locked' : ''} ${l.kind === 'piece' ? 'piece' : ''}`}>
                      {l.kind === 'piece' ? <Icon name="trophy" /> : stars ? <Icon name="check" /> : null}
                    </i>
                  );
                })}
              </span>
              <span className="continue-go" aria-hidden="true">
                <span className="continue-cap">
                  <Icon name="play" />
                </span>
              </span>
            </span>
          </button>

          <section className="plan" aria-label={`Plan na dziś: ${status.done} z 4`}>
            <div className="plan-head">
              <span className="label">Plan na dziś</span>
              <span className={`plan-count ${status.complete ? 'ok' : ''}`} aria-label={`${status.done} z 4 zrobione`}>
                <b>{status.done}</b>/4
              </span>
            </div>
            <div className="plan-row">
              <PlanCard
                icon="hand"
                label="Rozgrzewka"
                title={plan.warmup.title}
                minutes={plan.warmup.minutes}
                done={status.warmup}
                index={0}
                onClick={() => go(plan.warmup.path)}
              />
              <PlanCard
                icon="loop"
                label="Powtórka"
                title={plan.review.title}
                minutes={plan.review.minutes}
                done={status.review}
                index={1}
                onClick={() => go(plan.review.path)}
              />
              <PlanCard
                icon="gamepad"
                label="Gra"
                title={`${plan.game.title} · poz. ${plan.game.level}`}
                minutes={plan.game.minutes}
                done={status.game}
                index={2}
                onClick={() => go(plan.game.path)}
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
