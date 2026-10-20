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

/** Poniżej tylu ocenionych nut szczegóły tylko zaśmiecają okno. */
const MIN_GRADED = 4;
/** Zakres wskaźnika tempa: całe okno zaliczenia nuty (±300 ms). */
const GAUGE_MS = 300;
const BIAS_MS = 35;

type Tab = 'bars' | 'timing' | 'notes' | 'tips';

function barClass(accuracy: number): string {
  if (accuracy >= 0.95) return 'rd-ok';
  if (accuracy >= 0.8) return 'rd-good';
  if (accuracy >= 0.6) return 'rd-warn';
  return 'rd-bad';
}

function barTitle(row: BarAnalysis): string {
  const bits = [`Takt ${row.bar}: ${Math.round(row.accuracy * 100)}%`, `trafione ${row.hits}/${row.notes}`];
  if (row.missed) bits.push(`pominięte ${row.missed}`);
  if (row.wrong) bits.push(`pomyłki ${row.wrong}`);
  if (row.meanErrorMs !== undefined) bits.push(`średnio ${row.meanErrorMs > 0 ? '+' : ''}${Math.round(row.meanErrorMs)} ms`);
  if (row.hesitationS !== undefined) bits.push(`szukanie ${row.hesitationS.toFixed(1)} s`);
  return bits.join(' · ');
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
}: {
  analysis: RunAnalysis;
  naming: NamingSystem;
  onClose: () => void;
  onPracticeBars?: (fromBar: number, toBar: number) => void;
}) {
  const { bars, timing, troubleNotes, tips, worstRange } = analysis;
  const practice = worstRange && onPracticeBars ? worstRange : null;
  const [tab, setTab] = useState<Tab>('bars');
  const tabs: { v: Tab; label: string; icon: 'flag' | 'metronome' | 'notes' | 'bulb' }[] = [
    { v: 'bars', label: 'Takty', icon: 'flag' },
    ...(timing ? [{ v: 'timing' as Tab, label: 'Rytm', icon: 'metronome' as const }] : []),
    { v: 'notes', label: 'Dźwięki', icon: 'notes' },
    ...(tips.length ? [{ v: 'tips' as Tab, label: 'Rady', icon: 'bulb' as const }] : []),
  ];
  const dense = bars.length > 48;
  return (
    <Sheet title="Szczegóły wykonania" onClose={onClose} fixed className="rd-sheet">
      <Tabs tabs={tabs} value={tab} onChange={setTab} label="Szczegóły" />
      <div className="panel tab-panel rd-panel">
        {tab === 'bars' && (
          <div className="rd-pane" key="bars">
            <div className={`rd-bars ${dense ? 'dense' : ''}`}>
              {bars.map((row, i) => (
                <span key={row.bar} className={`rd-bar ${barClass(row.accuracy)}`} title={barTitle(row)} aria-label={barTitle(row)} role="img" style={{ ['--i' as string]: Math.min(i, 40) }}>
                  {!dense && <b>{row.bar}</b>}
                </span>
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
          </div>
        )}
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
  const analysis = useMemo(() => analyzeRun(props.engine, { naming: settings.naming }), [props.engine, settings.naming]);

  if (props.result.hits + props.result.missed < MIN_GRADED) return null;

  return (
    <div className="rd-summary">
      <span className="label">Takty</span>
      <div className="rd-strip">
        {analysis.bars.map((row, i) => (
          <span key={row.bar} className={`rd-cell ${barClass(row.accuracy)}`} title={barTitle(row)} aria-label={barTitle(row)} role="img" style={{ ['--i' as string]: Math.min(i, 30) }} />
        ))}
      </div>
      <button className="btn sm ghost rd-more" onClick={() => setOpen(true)} aria-label="Pokaż szczegóły wykonania">
        <Icon name="search" /> Szczegóły
      </button>
      {open && <DetailsSheet analysis={analysis} naming={settings.naming} onClose={() => setOpen(false)} onPracticeBars={props.onPracticeBars} />}
    </div>
  );
}
