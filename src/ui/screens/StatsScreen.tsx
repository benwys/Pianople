import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type RefObject } from 'react';
import { ALL_LESSONS } from '../../data/curriculum';
import { getSongDef } from '../../data/songs';
import { ACHIEVEMENTS, type AchievementDef } from '../../store/achievements';
import {
  applyBackup,
  consumeBackupNotice,
  exportBackup,
  lastBackupLabel,
  parseBackup,
  rememberBackupNotice,
  type BackupPart,
  type ParsedBackup,
} from '../../store/backup';
import {
  dailySeries,
  localDate,
  progressStore,
  streak,
  weeklyMinutes,
  type DayPoint,
  type Progress,
  type SessionEntry,
} from '../../store/progress';
import { settingsStore } from '../../store/settings';
import { useStore } from '../../store/store';
import { formatMinutes, plural } from '../format';
import { Icon, Stars, type IconName } from '../Icons';
import { chunk, Empty, Pager, PagerNav, Sheet, Tabs, Toggle, TopBar, useFitGrid } from '../kit';
import { toast } from '../toast';
import '../stats.css';

const HAND_LABELS: Record<string, string> = { R: 'prawa ręka', L: 'lewa ręka', both: 'obie ręce' };
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const SONG_LIMIT = 8;

type Tab = 'stats' | 'trophy' | 'crown' | 'save';

const TABS: { v: Tab; label: string; icon: IconName }[] = [
  { v: 'stats', label: 'Przegląd', icon: 'stats' },
  { v: 'trophy', label: 'Wyniki', icon: 'trophy' },
  { v: 'crown', label: 'Odznaki', icon: 'crown' },
  { v: 'save', label: 'Kopia', icon: 'save' },
];

function formatDate(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}

function formatPeak(minutes: number): string {
  const rounded = minutes < 10 ? Math.round(minutes * 10) / 10 : Math.round(minutes);
  return `${rounded} min`;
}

interface BoxSize {
  width: number;
  height: number;
}

/** Rozmiar wykresu w pikselach — dzięki temu punkty dokładności zostają kwadratami. */
function useBoxSize(ref: RefObject<HTMLDivElement | null>): BoxSize {
  const [size, setSize] = useState<BoxSize>({ width: 300, height: 100 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const width = Math.max(1, Math.round(el.clientWidth));
      const height = Math.max(1, Math.round(el.clientHeight));
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

interface SongRow {
  id: string;
  title: string;
  hands: string;
  best: number;
  stars: number;
}

function bestSongs(p: Progress): SongRow[] {
  const bySong = new Map<string, SongRow>();
  for (const [key, r] of Object.entries(p.songs)) {
    const cut = key.lastIndexOf('|');
    const id = cut >= 0 ? key.slice(0, cut) : key;
    const hands = cut >= 0 ? key.slice(cut + 1) : '';
    const prev = bySong.get(id);
    if (!prev || r.best > prev.best) {
      bySong.set(id, { id, title: getSongDef(id)?.title ?? id, hands, best: r.best, stars: r.stars });
    }
  }
  return [...bySong.values()].sort((a, b) => b.best - a.best || b.stars - a.stars).slice(0, SONG_LIMIT);
}

interface TileData {
  value: string;
  label: string;
  icon?: IconName;
}

function Tile({ data, index }: { data: TileData; index: number }) {
  return (
    <div className="stat st-tile enter" style={{ ['--i' as string]: index }}>
      <span className="st-tile-top">
        {data.icon && <Icon name={data.icon} />}
        <b title={data.value}>{data.value}</b>
      </span>
      <span className="st-tile-label" title={data.label}>
        {data.label}
      </span>
    </div>
  );
}

function Overview({ p }: { p: Progress }) {
  const days = dailySeries(14, p);
  const peak = Math.max(0, ...days.map((d) => d.minutes));
  const today = localDate();
  const todaySec = (p.daySeconds ?? {})[today] ?? 0;
  const streakDays = streak(p);
  const totalStars = Object.values(p.lessons).reduce((a, r) => a + r.stars, 0);
  const maxStars = ALL_LESSONS.length * 3;
  const done = ALL_LESSONS.filter(({ lesson }) => (p.lessons[lesson.id]?.stars ?? 0) > 0).length;
  const tiles: TileData[] = [
    { value: String(streakDays), label: plural(streakDays, 'dzień z rzędu', 'dni z rzędu', 'dni z rzędu'), icon: 'flame' },
    { value: formatMinutes(todaySec), label: 'dziś' },
    { value: formatMinutes(Math.round(weeklyMinutes(p) * 60)), label: 'w tym tygodniu' },
    { value: formatMinutes(p.practiceSeconds), label: 'łącznie' },
    { value: `${totalStars}/${maxStars}`, label: 'gwiazdek', icon: 'starFill' },
    { value: `${done}/${ALL_LESSONS.length}`, label: 'lekcji' },
  ];

  return (
    <div className="st-overview" role="tabpanel" aria-label="Przegląd">
      <div className="st-tiles">
        {tiles.map((tile, i) => (
          <Tile key={tile.label} data={tile} index={i} />
        ))}
      </div>
      <div className="st-charts">
        <PracticeChart days={days} today={today} peak={peak} />
        <AccuracyChart history={p.history ?? []} />
      </div>
    </div>
  );
}

function PracticeChart({ days, today, peak }: { days: DayPoint[]; today: string; peak: number }) {
  const step = 100 / Math.max(1, days.length);
  const barW = step * 0.66;
  const base = 98;
  const top = 3;
  const inner = base - top;
  const max = Math.max(1, peak);
  return (
    <section className="st-box st-chart-box" aria-label="Minuty ćwiczeń w ostatnich 14 dniach">
      <header className="st-box-head">
        <h2 className="st-box-title">14 dni</h2>
        <span className="st-box-sub">minuty ćwiczeń</span>
        <span className="st-peak">
          <span className="st-peak-label">szczyt </span>
          {peak > 0 ? formatPeak(peak) : 'brak'}
        </span>
      </header>
      <div className="st-plot">
        <div className="st-bars">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            shapeRendering="crispEdges"
            role="img"
            aria-label={`Minuty ćwiczeń w ostatnich 14 dniach. Szczyt: ${peak > 0 ? formatPeak(peak) : 'brak ćwiczeń'}.`}
          >
            <line x1="0" y1={base} x2="100" y2={base} className="st-axis" />
            {days.map((d, i) => {
              if (d.minutes <= 0) return null;
              const h = Math.max(3, (d.minutes / max) * inner);
              return (
                <rect
                  key={d.date}
                  x={i * step + (step - barW) / 2}
                  y={base - h}
                  width={barW}
                  height={h}
                  className={d.date === today ? 'st-bar today' : 'st-bar'}
                  style={{ ['--i' as string]: i }}
                />
              );
            })}
          </svg>
          {peak <= 0 && <span className="st-chart-none">Brak ćwiczeń w tym okresie</span>}
        </div>
        <div className="st-days" aria-hidden="true">
          {days.map((d) => (
            <span key={d.date} className={d.date === today ? 'st-day today' : 'st-day'}>
              {d.label}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

function AccuracyChart({ history }: { history: SessionEntry[] }) {
  const plotRef = useRef<HTMLDivElement>(null);
  const { width, height } = useBoxSize(plotRef);
  const points = history.filter((s): s is SessionEntry & { accuracy: number } => s.accuracy !== undefined).slice(-20);
  const count = points.length;
  const last = points.at(-1);
  const best = count ? Math.max(...points.map((s) => s.accuracy)) : 0;
  const x = (i: number) => (count <= 1 ? width / 2 : 3 + (i * (width - 6)) / (count - 1));
  const y = (accuracy: number) => 4 + (1 - accuracy) * (height - 8);
  const line = points
    .map((s, i) => {
      const px = x(i).toFixed(2);
      const py = y(s.accuracy).toFixed(2);
      return i === 0 ? `M ${px} ${py}` : `H ${px} V ${py}`;
    })
    .join(' ');
  const lastPct = last ? `${Math.round(last.accuracy * 100)}%` : '—';
  const bestPct = count ? `${Math.round(best * 100)}%` : '—';

  return (
    <section className="st-box st-acc" aria-label="Dokładność ostatnich sesji">
      <header className="st-box-head">
        <h2 className="st-box-title">Dokładność</h2>
        <span className="st-box-sub">ostatnie 20 sesji</span>
      </header>
      <div className="st-acc-chart">
        <div className="st-acc-y" aria-hidden="true">
          <span>100%</span>
          <span>50%</span>
          <span>0%</span>
        </div>
        <div className="st-acc-plot" ref={plotRef}>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            shapeRendering="crispEdges"
            role="img"
            aria-label={
              count
                ? `Dokładność. ${count} ${plural(count, 'sesja', 'sesje', 'sesji')}. Ostatnia ${lastPct}, najlepsza ${bestPct}.`
                : 'Brak sesji z oceną dokładności.'
            }
          >
            <line x1="0" y1="4" x2={width} y2="4" className="st-acc-grid" />
            <line x1="0" y1={height / 2} x2={width} y2={height / 2} className="st-acc-grid" />
            <line x1="0" y1={height - 4} x2={width} y2={height - 4} className="st-acc-grid" />
            {count > 1 && <path d={line} className="st-acc-line" />}
            {points.map((s, i) => {
              const side = i === count - 1 ? 6 : 4;
              return (
                <rect
                  key={`${s.t}-${i}`}
                  x={x(i) - side / 2}
                  y={y(s.accuracy) - side / 2}
                  width={side}
                  height={side}
                  className={i === count - 1 ? 'st-acc-pt last' : 'st-acc-pt'}
                />
              );
            })}
          </svg>
          {!count && <span className="st-acc-none">Brak ocenionych sesji</span>}
        </div>
      </div>
      <div className="st-acc-stats">
        <div className="st-acc-stat">
          <b>{lastPct}</b>
          <span>ostatnia</span>
        </div>
        <div className="st-acc-stat">
          <b>{bestPct}</b>
          <span>najlepsza</span>
        </div>
        <div className="st-acc-stat">
          <b>{count}</b>
          <span>{plural(count, 'sesja', 'sesje', 'sesji')}</span>
        </div>
      </div>
    </section>
  );
}

function ResultsPanel({ p }: { p: Progress }) {
  const songs = bestSongs(p);
  const listRef = useRef<HTMLDivElement>(null);
  const fit = useFitGrid(listRef, { minW: 10, minH: 2.6, gap: 0.3, maxCols: 1, maxRows: SONG_LIMIT });
  const rows = songs.slice(0, Math.max(1, fit.rows));

  return (
    <div className="st-results" role="tabpanel" aria-label="Wyniki">
      <header className="st-sec-head">
        <h2 className="st-sec-title">Najlepsze utwory</h2>
        <span className="st-box-sub">najlepszy wynik utworu</span>
      </header>
      <div className="st-list-wrap" ref={listRef}>
        {songs.length === 0 ? (
          <div className="st-empty">
            <Empty mood="sleep" title="Zagraj pierwszy utwór…">
              <p>Tu zobaczysz swoje najlepsze wyniki.</p>
            </Empty>
          </div>
        ) : (
          <div className="st-songs" role="list">
            {rows.map((r, i) => {
              const pct = Math.round(r.best * 100);
              const on = Math.round(r.best * 10);
              return (
                <div key={r.id} className="st-song enter" role="listitem" style={{ ['--i' as string]: i }}>
                  <span className="st-rank" aria-label={`Miejsce ${i + 1}`}>
                    {i + 1}.
                  </span>
                  <span className="st-song-main">
                    <span className="st-song-title" title={r.title}>
                      {r.title}
                    </span>
                    <span className="st-song-hands">{HAND_LABELS[r.hands] ?? (r.hands || 'obie ręce')}</span>
                  </span>
                  <span className="st-meter" aria-hidden="true">
                    {Array.from({ length: 10 }, (_, k) => (
                      <i key={k} className={k < on ? 'on' : ''} />
                    ))}
                  </span>
                  <b className="st-song-pct">{pct}%</b>
                  <Stars n={r.stars} />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function AchievementTile({ a, unlockedAt, index }: { a: AchievementDef; unlockedAt?: number; index: number }) {
  const unlocked = unlockedAt !== undefined;
  return (
    <article className={`st-ach-card enter ${unlocked ? 'on' : 'locked'}`} style={{ ['--i' as string]: index }}>
      <span className="st-ach-ico" aria-hidden="true">
        <Icon name={a.icon} />
        {!unlocked && (
          <span className="st-ach-lock">
            <Icon name="lock" />
          </span>
        )}
      </span>
      <div className="st-ach-body">
        <h3 className="st-ach-title" title={a.title}>
          {a.title}
        </h3>
        <p className="st-ach-desc clamp-2">{a.description}</p>
        {unlocked ? (
          <span className="tag st-ach-date">
            Odblokowana <time dateTime={new Date(unlockedAt).toISOString()}>{formatDate(unlockedAt)}</time>
          </span>
        ) : (
          <span className="sr-only">Zablokowana</span>
        )}
      </div>
    </article>
  );
}

function AchievementsPanel({ p }: { p: Progress }) {
  const gridRef = useRef<HTMLDivElement>(null);
  const fit = useFitGrid(gridRef, { minW: 13, minH: 4.6, gap: 0.5, maxCols: 4, maxRows: 6 });
  const pages = chunk(ACHIEVEMENTS, fit.per);
  const [page, setPage] = useState(0);
  const current = Math.min(page, pages.length - 1);
  const unlocked = ACHIEVEMENTS.filter((a) => p.achievements?.[a.id] !== undefined).length;

  useEffect(() => {
    if (page !== current) setPage(current);
  }, [page, current]);

  return (
    <div className="st-ach" role="tabpanel" aria-label="Odznaki">
      <header className="st-sec-head">
        <h2 className="st-sec-title">Odznaki</h2>
        <span className="st-sec-meta">
          <Icon name="crown" /> {unlocked} z {ACHIEVEMENTS.length}
        </span>
      </header>
      <div className="st-ach-wrap" ref={gridRef}>
        <Pager count={pages.length} page={current} onPage={setPage} label="Odznaki" keys={pages.length > 1}>
          {(i) => {
            const items = pages[i];
            const rowsUsed = Math.max(1, Math.min(fit.rows, Math.ceil(items.length / Math.max(1, fit.cols))));
            return (
              <div
                className="st-ach-grid"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(1, fit.cols)}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${rowsUsed}, minmax(0, 1fr))`,
                }}
              >
                {items.map((a, k) => (
                  <AchievementTile key={a.id} a={a} unlockedAt={p.achievements?.[a.id]} index={k} />
                ))}
              </div>
            );
          }}
        </Pager>
      </div>
      {pages.length > 1 && <PagerNav className="st-pager-nav" count={pages.length} page={current} onPage={setPage} />}
    </div>
  );
}

type ReadyBackup = Extract<ParsedBackup, { ok: true }>;

function BackupPanel() {
  const settings = useStore(settingsStore);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ReadyBackup | null>(null);
  const [selected, setSelected] = useState<Set<BackupPart>>(() => new Set());

  useEffect(() => {
    const notice = consumeBackupNotice();
    if (notice) toast(notice);
  }, []);

  const onExport = () => {
    settingsStore.set({ lastBackupAt: Date.now() });
    const text = exportBackup();
    const file = JSON.parse(text) as { problems?: unknown };
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pianople-kopia-${localDate()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(Array.isArray(file.problems) && file.problems.length > 0 ? 'Kopia może być niepełna — część danych została pominięta.' : 'Kopia zapisana.');
  };

  const onImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      toast('Plik jest za duży (limit 5 MB).');
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      toast('Nie udało się odczytać pliku.');
      return;
    }
    const res = parseBackup(text);
    if (!res.ok) {
      toast(`Nie udało się wczytać kopii: ${res.error.replace(/\.$/, '')}`);
      return;
    }
    if (res.parts.length === 0) {
      toast('Ta kopia nie zawiera danych do wczytania.');
      return;
    }
    setPending(res);
    setSelected(new Set(res.parts.filter((p) => p.defaultOn).map((p) => p.part)));
  };

  const closeSheet = () => {
    setPending(null);
    setSelected(new Set());
  };

  const togglePart = (part: BackupPart, on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(part);
      else next.delete(part);
      return next;
    });
  };

  const confirmImport = () => {
    if (!pending || selected.size === 0) return;
    const chosen = pending.parts.filter((p) => selected.has(p.part));
    try {
      applyBackup(pending, selected);
    } catch {
      toast('Nie udało się zapisać kopii w pamięci przeglądarki.');
      return;
    }
    rememberBackupNotice(`Kopia wczytana: ${chosen.map((p) => p.label).join(', ')}`);
    location.reload();
  };

  return (
    <div className="st-backup" role="tabpanel" aria-label="Kopia zapasowa">
      <div className="st-backup-cards">
        <section className="card st-backup-card enter" style={{ ['--i' as string]: 0 }}>
          <span className="st-backup-ico" aria-hidden="true">
            <Icon name="download" />
          </span>
          <h2 className="st-backup-title">Eksport</h2>
          <p className="st-backup-desc clamp-2">Zapisz wszystko do pliku: postępy, odznaki, Moje utwory, wyniki gier i ustawienia.</p>
          <p className="st-backup-last faint">{lastBackupLabel(settings.lastBackupAt)}</p>
          <button className="btn primary" onClick={onExport}>
            Zapisz plik
          </button>
        </section>
        <section className="card st-backup-card enter" style={{ ['--i' as string]: 1 }}>
          <span className="st-backup-ico" aria-hidden="true">
            <Icon name="upload" />
          </span>
          <h2 className="st-backup-title">Import</h2>
          <p className="st-backup-desc clamp-2">Wczytaj kopię z innego urządzenia — wybierzesz, co zastąpić.</p>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            Wczytaj plik
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={onImport}
            aria-label="Plik kopii zapasowej"
          />
        </section>
      </div>
      <div className="well st-device-note">
        <Icon name="info" />
        <p>Postępy są zapisane tylko na tym urządzeniu. Kopia zapasowa pozwoli je przenieść.</p>
      </div>
      {pending && (
        <Sheet title="Wczytać kopię?" onClose={closeSheet} fixed className="st-backup-sheet">
          <p className="st-sheet-date">
            {pending.exportedAt !== null ? (
              <>
                Kopia z <time dateTime={new Date(pending.exportedAt).toISOString()}>{formatDate(pending.exportedAt)}</time>
              </>
            ) : (
              'Kopia bez daty'
            )}
          </p>
          <div className="st-backup-parts">
            {pending.parts.map((p) => (
              <Toggle
                key={p.part}
                className="st-backup-part"
                on={selected.has(p.part)}
                onChange={(on) => togglePart(p.part, on)}
                label={
                  <span className="st-backup-part-text">
                    <span className="st-backup-part-label">{p.label}</span>
                    <span className="st-backup-part-detail faint">
                      {p.detail}
                      {p.part === 'calibration' && ' — inna na każdym telefonie'}
                    </span>
                  </span>
                }
              />
            ))}
          </div>
          <div className="row st-backup-actions">
            <button className="btn danger" onClick={confirmImport} disabled={selected.size === 0}>
              Wczytaj
            </button>
            <button className="btn ghost" onClick={closeSheet}>
              Anuluj
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

export function StatsScreen() {
  const p = useStore(progressStore);
  const [tab, setTab] = useState<Tab>('stats');

  return (
    <div className="screen st-screen">
      <TopBar title="Postępy" sub="Czas ćwiczeń, wyniki i odznaki" />
      <Tabs tabs={TABS} value={tab} onChange={setTab} label="Sekcje postępów" />
      <div className="panel tab-panel st-panel">
        {tab === 'stats' && <Overview p={p} />}
        {tab === 'trophy' && <ResultsPanel p={p} />}
        {tab === 'crown' && <AchievementsPanel p={p} />}
        {tab === 'save' && <BackupPanel />}
      </div>
    </div>
  );
}
