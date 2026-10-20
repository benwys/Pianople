import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { EngineResult, ExerciseEngine } from '../engine/ExerciseEngine';
import { analyzeRun, troubleName, type BarAnalysis, type RunAnalysis, type TimingAnalysis } from '../engine/analysis';
import type { NamingSystem } from '../music/theory';
import { settingsStore } from '../store/settings';
import { useStore } from '../store/store';
import { Icon } from './Icons';
import './results.css';

export interface ResultsDetailsProps {
  engine: ExerciseEngine;
  result: EngineResult;
  /** Ćwicz wybrany fragment w pętli (numery taktów jak w `src/music/bars.ts`). */
  onPracticeBars?: (fromBar: number, toBar: number) => void;
}

/** Poniżej tylu ocenionych nut szczegóły tylko zaśmiecają dialog. */
const MIN_GRADED = 4;
/** Zakres wskaźnika tempa: całe okno zaliczenia nuty (±300 ms). */
const GAUGE_MS = 300;
const BIAS_MS = 35;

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
    <section className="rd-sec">
      <h3>Wyczucie tempa</h3>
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
    </section>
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
  return createPortal(
    <div className="rd-sheet">
      <div className="rd-panel" role="dialog" aria-modal="true" aria-labelledby="rd-sheet-title">
        <div className="rd-head">
          <h2 id="rd-sheet-title">Szczegóły wykonania</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Zamknij szczegóły">
            <Icon name="close" />
          </button>
        </div>
        <div className="rd-body scroll">
          <section className="rd-sec">
            <h3>Skuteczność w taktach</h3>
            <div className="rd-bars">
              {bars.map((row) => (
                <div className="rd-bar" key={row.bar} title={barTitle(row)}>
                  <span className={`rd-bar-cell ${barClass(row.accuracy)}`} aria-label={barTitle(row)} role="img" />
                  <span className="rd-bar-num">{row.bar}</span>
                </div>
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
          </section>

          {timing && <TimingGauge timing={timing} />}

          <section className="rd-sec">
            <h3>Najtrudniejsze dźwięki</h3>
            {troubleNotes.length ? (
              <ul className="rd-troubles">
                {troubleNotes.map((t) => (
                  <li key={t.midi}>
                    <span className="rd-trouble-name">{troubleName(t, naming)}</span>
                    <span className="rd-trouble-meta">
                      {[t.misses ? `pominięcia: ${t.misses}` : '', t.wrong ? `pomyłki: ${t.wrong}` : ''].filter(Boolean).join(' · ')}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rd-empty">Brak powtarzających się problemów.</p>
            )}
          </section>

          {tips.length > 0 && (
            <section className="rd-sec">
              <h3>Co poprawić</h3>
              <ul className="rd-tips">
                {tips.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
        {practice && (
          <div className="rd-foot">
            <button
              className="btn primary big"
              onClick={() => {
                onClose();
                onPracticeBars?.(practice.fromBar, practice.toBar);
              }}
            >
              {practice.fromBar === practice.toBar ? `Ćwicz takt ${practice.fromBar}` : `Ćwicz takty ${practice.fromBar}–${practice.toBar}`}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Szczegółowa analiza wykonania pod podsumowaniem ćwiczenia. */
export function ResultsDetails(props: ResultsDetailsProps) {
  const settings = useStore(settingsStore);
  const [open, setOpen] = useState(false);
  const analysis = useMemo(() => analyzeRun(props.engine, { naming: settings.naming }), [props.engine, settings.naming]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (props.result.hits + props.result.missed < MIN_GRADED) return null;

  return (
    <div className="rd-summary">
      <span className="rd-cap">Takty</span>
      <div className="rd-strip">
        {analysis.bars.map((row) => (
          <span key={row.bar} className={`rd-cell ${barClass(row.accuracy)}`} title={barTitle(row)} aria-label={barTitle(row)} role="img" />
        ))}
      </div>
      <button className="btn ghost rd-more" onClick={() => setOpen(true)} aria-label="Pokaż szczegóły wykonania">
        <Icon name="info" /> Szczegóły
      </button>
      {open && <DetailsSheet analysis={analysis} naming={settings.naming} onClose={() => setOpen(false)} onPracticeBars={props.onPracticeBars} />}
    </div>
  );
}
