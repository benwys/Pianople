import { useEffect, useMemo, useRef, useState } from 'react';
import { ALL_LESSONS, resolveSongDef } from '../../data/curriculum';
import { packsStore } from '../../data/packs';
import { getSongDef } from '../../data/songs';
import { buildSong } from '../../music/song';
import { sliceSong } from '../../music/slice';
import { buildStepPlan, STEP_PASS_STARS, type PlanPhrase, type PlanStep, type StepPlan } from '../../music/stepPlan';
import type { Song, SongDef } from '../../music/types';
import { go, goUp } from '../../router';
import { recordPractice, recordSong } from '../../store/progress';
import { planProgress, plansStore, recordStep, type StepRecord } from '../../store/plans';
import { settingsStore } from '../../store/settings';
import { useStore } from '../../store/store';
import { Icon } from '../Icons';
import { chunk, Empty, Mascot, Pager, PagerNav, TopBar, useFitGrid } from '../kit';
import { PlayerView } from '../PlayerView';
import './plan.css';

interface Resolved {
  def: SongDef;
  /** Ekran „Cały utwór” — utwór z biblioteki albo lekcja z utworem zapisanym na miejscu. */
  songPath: string;
}

function useLaptopLayout(): boolean {
  const query = '(min-width: 1100px) and (min-height: 680px)';
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return matches;
}

/** Utwór z biblioteki, „Moich utworów” albo lekcji z zapisem nut na miejscu. */
function resolveSong(id: string): Resolved | null {
  const own = getSongDef(id);
  if (own) return { def: own, songPath: `/utwor/${id}` };
  for (const { lesson } of ALL_LESSONS) {
    try {
      const def = resolveSongDef(lesson);
      if (def.id === id) return { def, songPath: `/lekcja/${lesson.id}` };
    } catch {
      // lekcja z brakującym utworem — pomijamy
    }
  }
  return null;
}

function handMarks(step: PlanStep): ('R' | 'L')[] {
  return step.hands === 'both' ? ['R', 'L'] : [step.hands];
}

/** Próg skuteczności dla `STEP_PASS_STARS` — zgodny z `starsFor` (2 gwiazdki od 85%). */
export const STEP_PASS_ACCURACY = 0.85;

export interface StepScore {
  /** Najlepszy wynik w procentach (0, gdy kroku jeszcze nie grano). */
  bestPct: number;
  /** Ile punktów procentowych brakuje do progu kroku (0 po zaliczeniu). */
  missingPct: number;
  done: boolean;
  played: boolean;
}

function pointsWord(n: number): string {
  return n === 1 ? 'punktu procentowego' : 'punktów procentowych';
}

/** Wynik kroku i brak do progu zaliczenia — także dla próby, która jeszcze nie przeszła. */
export function stepScore(record?: StepRecord): StepScore {
  const best = record?.best ?? 0;
  const done = (record?.stars ?? 0) >= STEP_PASS_STARS;
  return {
    // przed progiem zaokrąglamy w dół, żeby „84% · brak 1 p.p.” nie wyglądało na zaliczone 85%
    bestPct: done ? Math.round(best * 100) : Math.floor(best * 100),
    missingPct: done ? 0 : Math.max(1, Math.ceil(STEP_PASS_ACCURACY * 100 - best * 100 - 1e-6)),
    done,
    played: !!record,
  };
}

export function StepCard({
  id,
  step,
  index,
  record,
  current,
  i,
}: {
  id: string;
  step: PlanStep;
  index: number;
  record?: StepRecord;
  current: boolean;
  i: number;
}) {
  const score = stepScore(record);
  const stateLabel = score.played
    ? `. Najlepszy wynik ${score.bestPct}%${score.done ? '' : `, do zaliczenia brakuje ${score.missingPct} ${pointsWord(score.missingPct)}`}`
    : current
      ? '. Teraz'
      : '';
  return (
    <button
      className={`kp-step enter ${score.done ? 'done' : ''} ${current ? 'now' : ''}`}
      style={{ ['--i' as string]: i }}
      onClick={() => go(`/plan/${id}/${index + 1}`, true)}
      aria-label={`Krok ${index + 1}: ${step.title}. ${step.sub}${stateLabel}`}
    >
      <span className="kp-num" aria-hidden="true">
        {index + 1}
      </span>
      <span className="kp-step-body">
        <span className="kp-step-title">{step.title}</span>
        <span className="kp-step-sub">{step.sub}</span>
      </span>
      <span className="kp-step-foot">
        <span className="kp-hands" aria-label={step.hands === 'both' ? 'obie ręce' : step.hands === 'R' ? 'prawa ręka' : 'lewa ręka'}>
          {handMarks(step).map((h) => (
            <span key={h} className={`kp-hand ${h === 'R' ? 'r' : 'l'}`} aria-hidden="true">
              {h === 'R' ? 'P' : 'L'}
            </span>
          ))}
        </span>
        <span className="kp-step-state">
          {score.played ? (
            <>
              <span className="kp-step-best">
                {score.done && <Icon name="check" />}
                {score.bestPct}%
              </span>
              {!score.done && <span className="kp-step-missing">brak {score.missingPct} p.p.</span>}
            </>
          ) : current ? (
            'teraz'
          ) : null}
        </span>
      </span>
    </button>
  );
}

function phraseMastered(phrase: PlanPhrase, plan: StepPlan, records: Record<string, StepRecord>): boolean {
  const src = phrase.repeatOf ?? phrase;
  const inside = plan.steps.filter((s) => s.from >= src.from && s.to <= src.to);
  return inside.length > 0 && inside.every((s) => (records[s.id]?.stars ?? 0) >= STEP_PASS_STARS);
}

function PlanMap({ id, title, subtitle, plan, back }: { id: string; title: string; subtitle?: string; plan: StepPlan; back: string }) {
  const plans = useStore(plansStore);
  const progress = planProgress(id, plan);
  const records = plans.songs[id] ?? {};
  const done = progress.current >= plan.steps.length;
  const laptop = useLaptopLayout();
  const gridRef = useRef<HTMLDivElement>(null);
  const fit = useFitGrid(gridRef, laptop ? { minW: 17, minH: 9, gap: 0.7, maxCols: 4 } : { minW: 12, minH: 5.5, gap: 0.55, maxCols: 4 });
  const pages = chunk(plan.steps, fit.per);
  const [page, setPage] = useState(0);

  // po powrocie z kroku otwieramy stronę z bieżącym krokiem (ręczne przewijanie nie jest blokowane)
  useEffect(() => {
    setPage(Math.max(0, Math.min(pages.length - 1, Math.floor(progress.current / Math.max(1, fit.per)))));
  }, [progress.current, fit.per, pages.length]);

  const current = Math.min(page, Math.max(0, pages.length - 1));
  const currentStep = done ? undefined : plan.steps[progress.current];
  const currentNo = Math.min(progress.current + 1, plan.steps.length);

  return (
    <div className="screen kp-screen">
      <TopBar title={title} sub={subtitle ?? 'Krok po kroku'} onBack={() => goUp(back)}>
        <span className="tag kp-progress-tag" aria-label={`Zaliczone kroki: ${progress.done} z ${progress.total}`}>
          {progress.done}/{progress.total}
        </span>
      </TopBar>

      <div className="kp-map">
        <div className="kp-phrases" role="img" aria-label="Mapa fraz utworu">
          {plan.phrases.map((phrase, i) => {
            const mastered = phraseMastered(phrase, plan, records);
            const isCurrent = !!currentStep && phrase.to >= currentStep.from && phrase.from <= currentStep.to;
            const src = phrase.repeatOf ?? phrase;
            const label = phrase.repeatOf ? `= ${src.from}–${src.to}` : phrase.from === phrase.to ? String(phrase.from) : `${phrase.from}–${phrase.to}`;
            const state = `${mastered ? 'opanowana' : 'do zrobienia'}${phrase.repeatOf ? ', powtórka' : ''}${isCurrent ? ', bieżąca' : ''}`;
            return (
              <span
                key={i}
                className={`kp-phrase ${mastered ? 'done' : ''} ${isCurrent ? 'now' : ''} ${phrase.repeatOf ? 'repeat' : ''}`}
                style={{ flexGrow: phrase.to - phrase.from + 1 }}
                title={`${phrase.from === phrase.to ? `Takt ${phrase.from}` : `Takty ${phrase.from}–${phrase.to}`} — ${state}`}
              >
                <span className="kp-phrase-label">{label}</span>
              </span>
            );
          })}
        </div>
      </div>

      <div className="kp-steps" ref={gridRef}>
        <Pager count={pages.length} page={current} onPage={setPage} label="Kroki planu" keys={pages.length > 1}>
          {(pi) => {
            const items = pages[pi];
            const rows = Math.max(1, Math.min(fit.rows, Math.ceil(items.length / Math.max(1, fit.cols))));
            return (
              <div
                className="kp-grid"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(1, fit.cols)}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                }}
              >
                {items.map((s, k) => {
                  const index = pi * fit.per + k;
                  return <StepCard key={s.id} id={id} step={s} index={index} record={records[s.id]} current={index === progress.current} i={k} />;
                })}
              </div>
            );
          }}
        </Pager>
      </div>

      {pages.length > 1 && <PagerNav count={pages.length} page={current} onPage={setPage} />}

      <footer className={`kp-foot ${done ? 'done' : ''}`}>
        {done ? (
          <>
            <div className="kp-done">
              <Mascot mood="happy" className="kp-done-mascot" />
              <div>
                <b>Utwór opanowany!</b>
                <span>Wszystkie kroki zaliczone.</span>
              </div>
            </div>
            <button className="btn primary big" onClick={() => go(`/plan/${id}/1`, true)}>
              Od pierwszego kroku
            </button>
            <button className="btn" onClick={() => go(back)}>
              Cały utwór
            </button>
          </>
        ) : (
          <>
            <div className="kp-now">
              <span className="label">Teraz</span>
              <b>
                Krok {currentNo} z {plan.steps.length}
              </b>
            </div>
            <button className="btn primary big" onClick={() => go(`/plan/${id}/${currentNo}`, true)}>
              Ćwicz krok {currentNo}
            </button>
            <button className="btn" onClick={() => go(back)}>
              Cały utwór
            </button>
          </>
        )}
      </footer>
    </div>
  );
}

function StepPlayer({ id, title, song, plan, n }: { id: string; title: string; song: Song; plan: StepPlan; n: number }) {
  const settings = useStore(settingsStore);
  const step = plan.steps[n - 1];
  const sliced = useMemo(() => sliceSong(song, step.from, step.to), [song, step]);
  const last = n >= plan.steps.length;
  return (
    <PlayerView
      key={step.id}
      song={sliced}
      title={title}
      subtitle={`Krok ${n} z ${plan.steps.length} · ${step.title}`}
      initial={{ hands: step.hands, mode: step.mode, tempo: step.tempo, view: settings.lastView, labels: settings.showLabels }}
      intro={{
        heading: step.title,
        badge: `Krok ${n} z ${plan.steps.length}`,
        text: step.sub,
        tips: ['Zaliczenie od 2 gwiazdek — wtedy przejdziesz do następnego kroku.'],
      }}
      lockRange
      waitCounts
      nextMinStars={STEP_PASS_STARS}
      onResult={(r) => {
        recordStep(id, step.id, r);
        recordPractice(r.seconds, `krok:${id}`);
        // cały utwór z planu liczy się też jako wynik utworu (gwiazdki, odznaki, powtórki); czas jest już w recordPractice
        if (step.kind === 'whole') recordSong(id, step.hands, { ...r, seconds: 0 });
      }}
      onExit={() => goUp(`/plan/${id}`)}
      next={{ label: last ? 'Wróć do planu' : 'Następny krok', go: () => go(last ? `/plan/${id}` : `/plan/${id}/${n + 1}`, true) }}
    />
  );
}

export function PlanScreen({ id, step }: { id: string; step?: string }) {
  // utwór z pakietu może dojść z serwera już po wejściu na ekran
  const packs = useStore(packsStore);
  const resolved = useMemo(() => resolveSong(id), [id, packs]);
  const song = useMemo(() => (resolved ? buildSong(resolved.def) : null), [resolved]);
  const plan = useMemo(() => (song ? buildStepPlan(song) : null), [song]);
  const n = step === undefined ? 0 : Number(step);

  if (!resolved || !song || !plan) {
    return (
      <div className="screen">
        <TopBar title="Plan utworu" onBack={() => goUp('/biblioteka')} />
        <div className="body" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {packs.status === 'ready' && (
            <Empty mood="sad" title="Nie znaleziono utworu">
              <button className="btn primary" style={{ marginTop: '0.6rem' }} onClick={() => go('/biblioteka')}>
                Biblioteka
              </button>
            </Empty>
          )}
        </div>
      </div>
    );
  }

  if (Number.isInteger(n) && n >= 1 && n <= plan.steps.length) {
    return <StepPlayer id={id} title={resolved.def.title} song={song} plan={plan} n={n} />;
  }

  return <PlanMap id={id} title={resolved.def.title} subtitle={resolved.def.composer} plan={plan} back={resolved.songPath} />;
}
