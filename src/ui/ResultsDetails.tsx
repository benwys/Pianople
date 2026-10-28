import { useMemo, useState } from 'react';
import type { EngineResult, ExerciseEngine } from '../engine/ExerciseEngine';
import { analyzeRun, troubleName, type BarAnalysis, type RunAnalysis, type TimingAnalysis } from '../engine/analysis';
import type { NamingSystem } from '../music/theory';
import { settingsStore } from '../store/settings';
import { useStore } from '../store/store';
import { Icon } from './Icons';
import { Empty, Sheet, Tabs } from './kit';
import './results.css';

export interface ResultsDetailsProps {
  engine: ExerciseEngine;
  result: EngineResult;
  /** Ćwicz wybrany fragment w pętli (numery taktów jak w `src/music/bars.ts`). */
  onPracticeBars?: (fromBar: number, toBar: number) => void;
}

/** Poniżej tylu ocenionych nut pokazujemy tylko podstawowe informacje o taktach. */
const MIN_GRADED = 4;
/** Zakres wskaźnika tempa: całe okno zaliczenia nuty (±300 ms). */
const GAUGE_MS = 300;
const BIAS_MS = 35;
/** Ile najsłabszych taktów pokazujemy w szczegółach. */
const WEAK_BARS = 3;
/** Przy gęstej siatce numery pokazujemy co tyle komórek (maks. około dwunastu podpisów). */
const DENSE_LABELS = 12;

type Tab = 'bars' | 'timing' | 'notes' | 'tips';

function barClass(accuracy: number): string {
  if (accuracy >= 0.95) return 'rd-ok';
  if (accuracy >= 0.8) return 'rd-good';
  if (accuracy >= 0.6) return 'rd-warn';
  return 'rd-bad';
}

/** Podpis taktu do `aria-label` i panelu z dużym opisem — bez polegania na `title`. */
function barTitle(row: BarAnalysis): string {
  const bits = [`Takt ${row.bar}: ${Math.round(row.accuracy * 100)}%`, `trafione ${row.hits}/${row.notes}`];
  if (row.missed) bits.push(`pominięte ${row.missed}`);
  if (row.wrong) bits.push(`pomyłki ${row.wrong}`);
  if (row.meanErrorMs !== undefined) bits.push(`średnio ${row.meanErrorMs > 0 ? '+' : ''}${Math.round(row.meanErrorMs)} ms`);
  if (row.hesitationS !== undefined) bits.push(`szukanie ${row.hesitationS.toFixed(1)} s`);
  return bits.join(' · ');
}

/** Co ile komórek podpisać numery taktów w gęstej siatce (>48 taktów). */
export function barNumberStep(count: number): number {
  return count <= 48 ? 1 : Math.max(2, Math.ceil(count / DENSE_LABELS));
}

/** Czy w tym miejscu siatki pokazać numer taktu (pierwszy, co `step` i ostatni). */
export function showBarNumber(index: number, count: number): boolean {
  if (count <= 48) return true;
  return index % barNumberStep(count) === 0 || index === count - 1;
}

/** Najsłabsze takty rosnąco po skuteczności (przy remisie — po numerze); idealne pomijamy. */
export function weakestBars(bars: BarAnalysis[], limit = WEAK_BARS): BarAnalysis[] {
  return bars
    .filter((row) => row.accuracy < 1 - 1e-9)
    .sort((a, b) => a.accuracy - b.accuracy || a.bar - b.bar)
    .slice(0, limit);
}

/** Duży opis jednego taktu pod siatką — czytelny także po dotknięciu na telefonie. */
function BarDetail({ row }: { row: BarAnalysis }) {
  return (
    <div className="rd-bar-detail" role="status" aria-live="polite" aria-atomic="true">
      <div className="rd-bar-detail-head">
        <span className="label">Takt {row.bar}</span>
        <b className="rd-bar-detail-pct">{Math.round(row.accuracy * 100)}%</b>
      </div>
      <dl className="rd-bar-facts">
        <div>
          <dt>trafione</dt>
          <dd>
            {row.hits}/{row.notes}
          </dd>
        </div>
        <div>
          <dt>pominięte</dt>
          <dd>{row.missed}</dd>
        </div>
        <div>
          <dt>pomyłki</dt>
          <dd>{row.wrong}</dd>
        </div>
        {row.meanErrorMs !== undefined ? (
          <div>
            <dt>średnio</dt>
            <dd>{signed(row.meanErrorMs)} ms</dd>
          </div>
        ) : row.hesitationS !== undefined ? (
          <div>
            <dt>szukanie</dt>
            <dd>{row.hesitationS.toFixed(1)} s</dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}

/** Siatka taktów z dużym opisem wybranego taktu i listą najsłabszych — działa dotykiem i klawiaturą. */
export function BarGrid({ bars, selected, onSelect }: { bars: BarAnalysis[]; selected: number | null; onSelect: (bar: number) => void }) {
  const selectedRow = selected === null ? null : bars.find((row) => row.bar === selected) ?? null;
  const weak = weakestBars(bars);
  const dense = bars.length > 48;
  return (
    <div className="rd-pane">
      {selectedRow && <BarDetail row={selectedRow} />}
      <div className={`rd-bars ${dense ? 'dense' : ''}`}>
        {bars.map((row, i) => (
          <button
            key={row.bar}
            type="button"
            className={`rd-bar ${barClass(row.accuracy)} ${row.bar === selected ? 'sel' : ''}`}
            aria-label={barTitle(row)}
            aria-pressed={row.bar === selected}
            onClick={() => onSelect(row.bar)}
            style={{ ['--i' as string]: Math.min(i, 40) }}
          >
            {showBarNumber(i, bars.length) && <b>{row.bar}</b>}
          </button>
        ))}
      </div>
      <p className="rd-legend">
        <span>
          <i className="rd-dot rd-ok" />≥95%
        </span>
        <span>
          <i className="rd-dot rd-good" />≥80%
        </span>
        <span>
          <i className="rd-dot rd-warn" />≥60%
        </span>
        <span>
          <i className="rd-dot rd-bad" />&lt;60%
        </span>
      </p>
      {weak.length ? (
        <div className="rd-weak">
          <span className="label">Najsłabsze takty</span>
          <div className="rd-weak-list">
            {weak.map((row) => (
              <button
                key={row.bar}
                type="button"
                className={`rd-weak-btn ${row.bar === selected ? 'sel' : ''}`}
                aria-label={`Pokaż ${barTitle(row)}`}
                aria-pressed={row.bar === selected}
                onClick={() => onSelect(row.bar)}
              >
                <span>Takt {row.bar}</span>
                <b>{Math.round(row.accuracy * 100)}%</b>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="rd-allgood">Wszystkie takty na 100%.</p>
      )}
    </div>
  );
}

function signed(v: number): string {
  const r = Math.round(v);
  return r > 0 ? `+${r}` : `${r}`;
}

function TimingGauge({ timing }: { timing: TimingAnalysis }) {
  const mean = Math.max(-GAUGE_MS, Math.min(GAUGE_MS, timing.meanMs));
  const sd = Math.max(0, Math.min(GAUGE_MS, timing.sdMs));
  const marker = ((mean + GAUGE_MS) / (2 * GAUGE_MS)) * 100;
  const bandFrom = ((Math.max(-GAUGE_MS, mean - sd) + GAUGE_MS) / (2 * GAUGE_MS)) * 100;
  const bandTo = ((Math.min(GAUGE_MS, mean + sd) + GAUGE_MS) / (2 * GAUGE_MS)) * 100;
  const abs = Math.round(Math.abs(timing.meanMs));
  const verdict = abs < BIAS_MS ? 'praktycznie równo' : timing.meanMs > 0 ? 'za późno' : 'za wcześnie';
  return (
    <div className="rd-timing">
      <div className="rd-gauge" aria-hidden="true">
        <span className="rd-gauge-band" style={{ left: `${bandFrom}%`, width: `${Math.max(1.5, bandTo - bandFrom)}%` }} />
        <span className="rd-gauge-zero" />
        <span className="rd-gauge-mark" style={{ left: `${marker}%` }} title={`Średnio ${signed(timing.meanMs)} ms`} />
      </div>
      <div className="rd-gauge-labels">
        <span>← za wcześnie</span>
        <span>równo</span>
        <span>za późno →</span>
      </div>
      <p className="rd-timing-main">
        Średnio <b>{abs} ms</b> {verdict}
      </p>
      <p className="rd-timing-sub">
        Rozrzut ±{Math.round(timing.sdMs)} ms · {Math.round(timing.earlyShare * 100)}% za wcześnie · {Math.round(timing.lateShare * 100)}% za późno ·{' '}
        {timing.n} {timing.n === 1 ? 'uderzenie' : timing.n < 5 ? 'uderzenia' : 'uderzeń'}
      </p>
    </div>
  );
}

function DetailsSheet({
  analysis,
  naming,
  onClose,
  onPracticeBars,
  initialBar,
  short,
}: {
  analysis: RunAnalysis;
  naming: NamingSystem;
  onClose: () => void;
  onPracticeBars?: (fromBar: number, toBar: number) => void;
  /** Takt otwarty od razu po dotknięciu paska albo przycisk „Szczegóły”. */
  initialBar?: number;
  /** Krótkie ćwiczenie — tylko podstawowe informacje o taktach. */
  short?: boolean;
}) {
  const { bars, timing, troubleNotes, tips, worstRange } = analysis;
  const practice = !short && worstRange && onPracticeBars ? worstRange : null;
  const [tab, setTab] = useState<Tab>('bars');
  const [selected, setSelected] = useState<number | null>(() => {
    const preferred = initialBar ?? weakestBars(bars)[0]?.bar;
    return preferred ?? bars[0]?.bar ?? null;
  });
  const selectedRow = selected === null ? null : bars.find((row) => row.bar === selected) ?? null;
  const tabs: { v: Tab; label: string; icon: 'flag' | 'metronome' | 'notes' | 'bulb' }[] = [
    { v: 'bars', label: 'Takty', icon: 'flag' },
    ...(!short && timing ? [{ v: 'timing' as Tab, label: 'Rytm', icon: 'metronome' as const }] : []),
    ...(!short ? [{ v: 'notes' as Tab, label: 'Dźwięki', icon: 'notes' as const }] : []),
    ...(!short && tips.length ? [{ v: 'tips' as Tab, label: 'Rady', icon: 'bulb' as const }] : []),
  ];
  return (
    <Sheet title="Szczegóły wykonania" onClose={onClose} fixed className="rd-sheet">
      <Tabs tabs={tabs} value={tab} onChange={setTab} label="Szczegóły" />
      <div className="panel tab-panel rd-panel">
        {tab === 'bars' && <BarGrid key="bars" bars={bars} selected={selectedRow?.bar ?? null} onSelect={setSelected} />}
        {tab === 'timing' && timing && (
          <div className="rd-pane" key="timing">
            <TimingGauge timing={timing} />
          </div>
        )}
        {tab === 'notes' && (
          <div className="rd-pane" key="notes">
            {troubleNotes.length ? (
              <ul className="rd-troubles">
                {troubleNotes.slice(0, 6).map((t, i) => (
                  <li key={t.midi} className="enter" style={{ ['--i' as string]: i }}>
                    <span className="rd-trouble-name">{troubleName(t, naming)}</span>
                    <span className="rd-trouble-meta">
                      {[t.misses ? `pominięcia: ${t.misses}` : '', t.wrong ? `pomyłki: ${t.wrong}` : ''].filter(Boolean).join(' · ')}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty mood="happy" title="Bez powtarzających się błędów">
                Żaden dźwięk nie sprawiał kłopotu.
              </Empty>
            )}
          </div>
        )}
        {tab === 'tips' && (
          <div className="rd-pane" key="tips">
            <ul className="rd-tips">
              {tips.slice(0, 4).map((tip, i) => (
                <li key={tip} className="enter" style={{ ['--i' as string]: i }}>
                  {tip}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {practice && (
        <div className="rd-foot">
          <span className="rd-foot-text">Najsłabszy fragment:</span>
          <button
            className="btn primary"
            onClick={() => {
              onClose();
              onPracticeBars?.(practice.fromBar, practice.toBar);
            }}
          >
            <Icon name="loop" />
            {practice.fromBar === practice.toBar ? `Ćwicz takt ${practice.fromBar}` : `Ćwicz takty ${practice.fromBar}–${practice.toBar}`}
          </button>
        </div>
      )}
    </Sheet>
  );
}

/** Pasek taktów pod podsumowaniem ćwiczenia + okno ze szczegółową analizą. */
export function ResultsDetails(props: ResultsDetailsProps) {
  const settings = useStore(settingsStore);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const analysis = useMemo(() => analyzeRun(props.engine, { naming: settings.naming }), [props.engine, settings.naming]);
  const short = props.result.hits + props.result.missed < MIN_GRADED;
  const openAt = (bar?: number) => {
    setSelected(bar ?? null);
    setOpen(true);
  };

  if (!analysis.bars.length) return null;

  return (
    <div className="rd-wrap">
      <div className="rd-summary">
        <span className="label">Takty</span>
        <div className="rd-strip">
          {analysis.bars.map((row, i) => (
            <button
              key={row.bar}
              type="button"
              className={`rd-cell ${barClass(row.accuracy)}`}
              aria-label={barTitle(row)}
              aria-haspopup="dialog"
              onClick={() => openAt(row.bar)}
              style={{ ['--i' as string]: Math.min(i, 30) }}
            />
          ))}
        </div>
        <button className="btn sm ghost rd-more" onClick={() => openAt(analysis.worstRange?.fromBar)} aria-label="Pokaż szczegóły wykonania">
          <Icon name="search" /> Szczegóły
        </button>
      </div>
      {short && (
        <p className="rd-basic">
          Krótkie ćwiczenie · <b>{Math.round(props.result.accuracy * 100)}%</b> · trafione {props.result.hits}/{props.result.total} · pominięte{' '}
          {props.result.missed} · pomyłki {props.result.wrong}
        </p>
      )}
      {open && (
        <DetailsSheet
          analysis={analysis}
          naming={settings.naming}
          onClose={() => setOpen(false)}
          onPracticeBars={props.onPracticeBars}
          initialBar={selected ?? undefined}
          short={short}
        />
      )}
    </div>
  );
}
