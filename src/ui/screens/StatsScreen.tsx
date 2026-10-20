import { useRef, type ChangeEvent } from 'react';
import { ALL_LESSONS } from '../../data/curriculum';
import { getSongDef } from '../../data/songs';
import { goUp } from '../../router';
import { ACHIEVEMENTS } from '../../store/achievements';
import { dailySeries, exportProgress, localDate, parseProgressBackup, progressStore, streak, weeklyMinutes, type Progress, type SessionEntry } from '../../store/progress';
import { useStore } from '../../store/store';
import { Icon, Stars } from '../Icons';
import { toast } from '../toast';
import '../stats.css';

const HAND_LABELS: Record<string, string> = { R: 'prawa ręka', L: 'lewa ręka', both: 'obie ręce' };

function formatDuration(seconds: number): string {
  const total = Math.round(seconds / 60);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <div className="st-tile">
      <b title={value}>{value}</b>
      <span>{label}</span>
    </div>
  );
}

function PracticeChart({ p }: { p: Progress }) {
  const days = dailySeries(14, p);
  const peak = Math.max(...days.map((d) => d.minutes));
  const max = Math.max(1, peak);
  const W = 560;
  const H = 150;
  const left = 8;
  const right = 8;
  const top = 14;
  const bottom = 26;
  const innerW = W - left - right;
  const innerH = H - top - bottom;
  const step = innerW / days.length;
  const barW = Math.min(28, step * 0.62);
  const today = localDate();
  return (
    <>
      <div className="st-chart-head">
        <h3>Ostatnie 14 dni</h3>
        <span className="faint">minuty ćwiczeń</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="st-chart" role="img" aria-label="Minuty ćwiczeń w ostatnich 14 dniach">
        <line x1={left} y1={top + innerH} x2={W - right} y2={top + innerH} className="st-axis" />
        {days.map((d, i) => {
          const h = d.minutes > 0 ? Math.max(2, (d.minutes / max) * innerH) : 0;
          const x = left + i * step + (step - barW) / 2;
          const y = top + innerH - h;
          const isToday = d.date === today;
          return (
            <g key={d.date}>
              {h > 0 && <rect x={x} y={y} width={barW} height={h} rx={3} className={isToday ? 'st-bar today' : 'st-bar'} />}
              <text x={left + i * step + step / 2} y={H - 8} textAnchor="middle" className={isToday ? 'st-day today' : 'st-day'}>
                {d.label}
              </text>
            </g>
          );
        })}
        <text x={W - right} y={top - 3} textAnchor="end" className="st-max">
          {peak > 0 ? `${peak.toFixed(peak < 10 ? 1 : 0)} min` : 'brak ćwiczeń'}
        </text>
      </svg>
    </>
  );
}

function AccuracySpark({ history }: { history: SessionEntry[] }) {
  const pts = history.filter((s) => s.accuracy !== undefined).slice(-20);
  if (!pts.length) return <p className="faint">Brak sesji z oceną dokładności.</p>;
  const W = 300;
  const H = 66;
  const pad = 8;
  const x = (i: number) => pad + (pts.length === 1 ? (W - pad * 2) / 2 : (i * (W - pad * 2)) / (pts.length - 1));
  const y = (a: number) => H - pad - a * (H - pad * 2);
  const best = Math.max(...pts.map((s) => s.accuracy!));
  const last = pts[pts.length - 1];
  const rest = pts.length % 100;
  const sessionWord = pts.length === 1 ? 'sesja' : rest >= 2 && rest <= 4 ? 'sesje' : 'sesji';
  const points = pts.map((s, i) => `${x(i).toFixed(1)},${y(s.accuracy!).toFixed(1)}`).join(' ');
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="st-spark" role="img" aria-label="Dokładność ostatnich sesji">
        <line x1={pad} y1={H - pad} x2={W - pad} y2={H - pad} className="st-axis" />
        <line x1={pad} y1={pad} x2={W - pad} y2={pad} className="st-axis" />
        {pts.length > 1 && <polyline points={points} className="st-line" />}
        {pts.map((s, i) => (
          <circle key={i} cx={x(i)} cy={y(s.accuracy!)} r={i === pts.length - 1 ? 3.5 : 2.2} className={i === pts.length - 1 ? 'st-dot last' : 'st-dot'} />
        ))}
        <text x={pad} y={pad + 9} className="st-max">
          100%
        </text>
      </svg>
      <div className="st-spark-meta">
        <span>
          Ostatnia: <b>{Math.round(last.accuracy! * 100)}%</b>
        </span>
        <span>
          Najlepsza: <b>{Math.round(best * 100)}%</b>
        </span>
        <span className="faint">
          {pts.length} {sessionWord}
        </span>
      </div>
    </>
  );
}

function BestSongs({ p }: { p: Progress }) {
  const bySong = new Map<string, { key: string; title: string; hands: string; best: number; stars: number }>();
  for (const [key, r] of Object.entries(p.songs)) {
    const cut = key.lastIndexOf('|');
    const id = cut >= 0 ? key.slice(0, cut) : key;
    const hands = cut >= 0 ? key.slice(cut + 1) : '';
    const prev = bySong.get(id);
    if (!prev || r.best > prev.best) bySong.set(id, { key, title: getSongDef(id)?.title ?? id, hands, best: r.best, stars: r.stars });
  }
  const rows = [...bySong.values()].sort((a, b) => b.best - a.best).slice(0, 5);
  if (!rows.length) return <p className="faint">Zagraj pierwszy utwór, aby zobaczyć najlepsze wyniki.</p>;
  return (
    <div className="st-best">
      {rows.map((r) => (
        <div key={r.key} className="st-best-row">
          <span className="st-best-title">
            {r.title}
            <small>{HAND_LABELS[r.hands] ?? r.hands}</small>
          </span>
          <b className="st-best-acc">{Math.round(r.best * 100)}%</b>
          <Stars n={r.stars} />
        </div>
      ))}
    </div>
  );
}

function AchievementsGrid({ p }: { p: Progress }) {
  return (
    <div className="st-achievements">
      {ACHIEVEMENTS.map((a) => {
        const at = p.achievements?.[a.id];
        const unlocked = at !== undefined;
        return (
          <div key={a.id} className={`st-ach ${unlocked ? 'on' : 'locked'}`}>
            <span className="st-ico">
              <Icon name={a.icon} />
            </span>
            <div className="st-ach-txt">
              <h4>{a.title}</h4>
              <p>{a.description}</p>
              {unlocked && (
                <time dateTime={new Date(at).toISOString()}>Odblokowana {formatDate(at)}</time>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function BackupCard() {
  const fileRef = useRef<HTMLInputElement>(null);

  const onExport = () => {
    const blob = new Blob([exportProgress()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pianople-postepy-${localDate()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Postępy wyeksportowane.');
  };

  const onImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast('Plik kopii zapasowej jest za duży.');
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      toast('Nie udało się odczytać pliku.');
      return;
    }
    const res = parseProgressBackup(text);
    if (!res.ok) {
      toast(`Nie udało się zaimportować: ${res.error}`);
      return;
    }
    if (!confirm('Import zastąpi wszystkie obecne postępy i odznaki. Kontynuować?')) return;
    progressStore.set(res.progress);
    toast('Postępy zostały zaimportowane.');
  };

  return (
    <section className="card st-card st-backup">
      <div>
        <h3>Kopia zapasowa</h3>
        <p className="muted">Zapisz cały postęp do pliku JSON albo przenieś go z innego urządzenia.</p>
      </div>
      <div className="st-actions">
        <button className="btn" onClick={onExport}>
          <Icon name="library" /> Eksportuj postępy
        </button>
        <button className="btn ghost" onClick={() => fileRef.current?.click()}>
          <Icon name="restart" /> Importuj postępy
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onImport} aria-label="Plik kopii zapasowej" />
      </div>
    </section>
  );
}

export function StatsScreen() {
  const p = useStore(progressStore);
  const done = ALL_LESSONS.filter(({ lesson }) => (p.lessons[lesson.id]?.stars ?? 0) > 0).length;
  const totalStars = Object.values(p.lessons).reduce((a, r) => a + r.stars, 0);
  const maxStars = ALL_LESSONS.length * 3;
  const todaySec = (p.daySeconds ?? {})[localDate()] ?? 0;
  const unlocked = ACHIEVEMENTS.filter((a) => p.achievements?.[a.id] !== undefined).length;

  return (
    <div className="screen">
      <div className="topbar">
        <button className="icon-btn" onClick={() => goUp('/')} aria-label="Wróć">
          <Icon name="back" />
        </button>
        <div className="titles">
          <h1>Statystyki</h1>
          <div className="sub">Czas ćwiczeń, wyniki i odznaki</div>
        </div>
      </div>
      <div className="scroll st-scroll">
        <div className="st-wrap">
          <div className="st-tiles">
            <Tile value={String(streak(p))} label={streak(p) === 1 ? 'dzień z rzędu' : 'dni z rzędu'} />
            <Tile value={`${Math.round(todaySec / 60)} min`} label="dziś" />
            <Tile value={`${Math.round(weeklyMinutes(p))} min`} label="w tym tygodniu" />
            <Tile value={formatDuration(p.practiceSeconds)} label="łącznie" />
            <Tile value={`${totalStars}/${maxStars}`} label="gwiazdek" />
            <Tile value={`${done}/${ALL_LESSONS.length}`} label="lekcji" />
          </div>

          <div className="st-grid">
            <section className="card st-card">
              <PracticeChart p={p} />
            </section>
            <section className="card st-card">
              <div className="st-chart-head">
                <h3>Dokładność</h3>
                <span className="faint">ostatnie 20 sesji</span>
              </div>
              <AccuracySpark history={p.history ?? []} />
            </section>
          </div>

          <section className="card st-card">
            <div className="st-chart-head">
              <h3>Najlepsze wyniki</h3>
              <span className="faint">top 5 utworów</span>
            </div>
            <BestSongs p={p} />
          </section>

          <section className="card st-card">
            <div className="st-chart-head">
              <h3>Odznaki</h3>
              <span className="faint">
                {unlocked} z {ACHIEVEMENTS.length}
              </span>
            </div>
            <AchievementsGrid p={p} />
          </section>

          <BackupCard />
        </div>
      </div>
    </div>
  );
}
