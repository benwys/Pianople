import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  facetCounts,
  filterAndSort,
  makeEntry,
  NO_FILTERS,
  pageRange,
  songRecords,
  type LibCategory,
  type LibEntry,
  type LibFilters,
  type LibSort,
  type LibStatus,
} from '../../data/libraryQuery';
import { packsStore } from '../../data/packs';
import { difficultyOf, LEVELS, SONGS } from '../../data/songs';
import { removeUserSong, userSongsStore } from '../../data/userSongs';
import { buildSong } from '../../music/song';
import type { Level, Song } from '../../music/types';
import { go } from '../../router';
import { progressStore } from '../../store/progress';
import { libraryPrefsStore as prefsStore } from '../../store/prefs';
import { useStore } from '../../store/store';
import { formatDuration, plural } from '../format';
import { Icon, Stars } from '../Icons';
import { chunk, Empty, Pager, PagerNav, Seg, Sheet, TopBar, useFitGrid } from '../kit';
import { LEVEL_COLORS } from '../theme';
import './library.css';

// okno importu (MIDI, rozpoznawanie nagrań) ładuje się dopiero przy otwarciu
const ImportMidiDialog = lazy(() => import('../ImportMidiDialog').then((m) => ({ default: m.ImportMidiDialog })));

const CATEGORIES: LibCategory[] = ['wszystkie', 'dziecięce', 'ludowe', 'klasyka', 'świąteczne', 'okolicznościowe', 'prywatne', 'własne'];

const CATEGORY_LABELS: Record<LibCategory, string> = {
  wszystkie: 'Wszystkie kategorie',
  dziecięce: 'Dziecięce',
  ludowe: 'Ludowe',
  klasyka: 'Klasyka',
  świąteczne: 'Świąteczne',
  okolicznościowe: 'Okolicznościowe',
  prywatne: 'Prywatne',
  własne: 'Własne',
  ćwiczenie: 'Ćwiczenia',
};

const STATUSES: { v: LibStatus; label: string; short: string }[] = [
  { v: 'all', label: 'Każdy postęp', short: 'Każdy' },
  { v: 'new', label: 'Jeszcze niegrane', short: 'Nowe' },
  { v: 'learning', label: 'W trakcie nauki', short: 'W trakcie' },
  { v: 'mastered', label: 'Opanowane (3 ★)', short: 'Opanowane' },
];

const SORTS: { v: LibSort; label: string; short: string }[] = [
  { v: 'difficulty', label: 'Wg trudności', short: 'Trudność' },
  { v: 'title', label: 'Wg tytułu A–Z', short: 'Tytuł' },
  { v: 'composer', label: 'Wg kompozytora', short: 'Kompozytor' },
  { v: 'recent', label: 'Ostatnio grane', short: 'Ostatnie' },
];

type LibView = 'list' | 'grid';

/** Filtry i miejsce na liście zostają do odświeżenia strony — powrót z utworu nie gubi wyszukiwania. */
let session: LibFilters & { anchor: number } = { ...NO_FILTERS, anchor: 0 };

const FIT = {
  grid: { laptop: { minW: 15, minH: 8, gap: 0.7 }, compact: { minW: 12.5, minH: 6.4, gap: 0.7 } },
  list: { laptop: { minW: 19, minH: 3.3, gap: 0.5 }, compact: { minW: 16, minH: 2.5, gap: 0.4 } },
};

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

function handsLabel(song: Song): string {
  if (song.hands.length > 1) return 'PL';
  return song.hands[0] === 'L' ? 'L' : 'P';
}

function countLabel(n: number): string {
  return `${n} ${plural(n, 'utwór', 'utwory', 'utworów')}`;
}

function Meta({ s }: { s: Song }) {
  return (
    <>
      <span>{s.keyName}</span>
      <span className="lib-sep" aria-hidden="true">
        ·
      </span>
      <span>{s.timeSig.join('/')}</span>
      <span className="lib-sep" aria-hidden="true">
        ·
      </span>
      <span>{formatDuration(s.stats.seconds)}</span>
      <span className="lib-sep" aria-hidden="true">
        ·
      </span>
      <span className="lib-hands">
        <Icon name="hand" />
        {handsLabel(s)}
      </span>
    </>
  );
}

function SongTile({ entry, view, i, intro, onOpen, onDelete }: { entry: LibEntry; view: LibView; i: number; intro: boolean; onOpen: () => void; onDelete: () => void }) {
  const s = entry.song;
  const level = (
    <span className="lib-level" style={{ ['--lvl' as string]: LEVEL_COLORS[s.level] }} aria-hidden="true">
      <span className="lib-level-num">{s.level}</span>
    </span>
  );
  return (
    <div className={`lib-tile ${intro ? 'enter' : ''} ${view === 'list' ? 'is-row' : ''} ${entry.user ? 'is-user' : ''}`} style={{ ['--i' as string]: Math.min(i, 16) }}>
      {view === 'grid' ? (
        <button className="lib-card" onClick={onOpen} aria-label={`Otwórz utwór ${s.title}`}>
          {level}
          <span className="lib-body">
            <span className="lib-top">
              {entry.user && <span className="tag lib-midi">MIDI</span>}
              <span className="lib-stars">{entry.stars > 0 && <Stars n={entry.stars} />}</span>
            </span>
            <span className="lib-title clamp-2">{s.title}</span>
            <span className="lib-composer">{s.composer}</span>
            <span className="tag lib-meta">
              <Meta s={s} />
            </span>
          </span>
        </button>
      ) : (
        <button className="lib-card lib-row" onClick={onOpen} aria-label={`Otwórz utwór ${s.title}`}>
          {level}
          <span className="lib-body">
            <span className="lib-row-title">{s.title}</span>
            <span className="lib-row-sub">
              <span className="lib-row-composer">{s.composer}</span>
              <span className="lib-row-meta">
                <span className="lib-sep" aria-hidden="true">
                  ·
                </span>
                <Meta s={s} />
              </span>
            </span>
          </span>
          <span className="lib-row-end">
            {entry.user && <span className="tag lib-midi">MIDI</span>}
            {entry.stars > 0 && <Stars n={entry.stars} />}
          </span>
        </button>
      )}
      {entry.user && (
        <button className="icon-btn sm lib-del" onClick={onDelete} aria-label={`Usuń utwór ${s.title}`} title="Usuń z biblioteki">
          <Icon name="trash" />
        </button>
      )}
    </div>
  );
}

function withCount(label: string, n: number | undefined): string {
  return `${label} (${n ?? 0})`;
}

export function LibraryScreen() {
  const p = useStore(progressStore);
  const userLibrary = useStore(userSongsStore);
  const packLibrary = useStore(packsStore);
  const prefs = useStore(prefsStore);
  const [filters, setFiltersState] = useState<LibFilters>(() => ({
    query: session.query,
    level: session.level,
    category: session.category,
    status: session.status,
  }));
  const [anchor, setAnchorState] = useState(session.anchor);
  const [importOpen, setImportOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Song | null>(null);
  // kafelki wjeżdżają tylko przy wejściu na ekran, nie przy każdej literze wyszukiwania
  const [intro, setIntro] = useState(true);
  const laptop = useLaptopLayout();
  const gridRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const fit = useFitGrid(gridRef, FIT[prefs.view][laptop ? 'laptop' : 'compact']);

  const setAnchor = (a: number) => {
    session = { ...session, anchor: a };
    setAnchorState(a);
  };
  const setFilters = (patch: Partial<LibFilters>) => {
    const next = { ...filters, ...patch };
    session = { ...next, anchor: 0 };
    setFiltersState(next);
    setAnchorState(0);
  };
  const setPrefs = (patch: Partial<typeof prefs>) => {
    prefsStore.set(patch);
    if (patch.sort) setAnchor(0);
  };

  const builtIn = useMemo(() => SONGS.map((d) => ({ song: buildSong(d), difficulty: difficultyOf(d.id) })), []);
  const own = useMemo(() => userLibrary.songs.map((d) => ({ song: buildSong(d), difficulty: difficultyOf(d.id) })), [userLibrary.songs]);
  const packed = useMemo(() => packLibrary.songs.map((d) => ({ song: buildSong(d), difficulty: difficultyOf(d.id) })), [packLibrary.songs]);
  const entries = useMemo(() => {
    const rec = songRecords(p);
    return [
      ...own.map((x) => makeEntry(x.song, true, x.difficulty, rec.get(x.song.id))),
      ...[...packed, ...builtIn].map((x) => makeEntry(x.song, false, x.difficulty, rec.get(x.song.id))),
    ];
  }, [builtIn, packed, own, p]);
  // kategoria „Prywatne” tylko tam, gdzie serwer ma pakiety
  const categories = packed.length ? CATEGORIES : CATEGORIES.filter((c) => c !== 'prywatne');

  const list = useMemo(() => filterAndSort(entries, filters, prefs.sort), [entries, filters, prefs.sort]);
  const levelCounts = useMemo(() => facetCounts(entries, filters, 'level'), [entries, filters]);
  const catCounts = useMemo(() => facetCounts(entries, filters, 'category'), [entries, filters]);
  const statusCounts = useMemo(() => facetCounts(entries, filters, 'status'), [entries, filters]);

  const pages = chunk(list, fit.per);
  const current = Math.min(Math.floor(anchor / Math.max(1, fit.per)), Math.max(0, pages.length - 1));
  const onPage = (i: number) => setAnchor(Math.max(0, i) * fit.per);

  const extraActive = (filters.category !== 'wszystkie' ? 1 : 0) + (filters.status !== 'all' ? 1 : 0);
  const anyActive = extraActive > 0 || filters.level !== 0 || filters.query.trim() !== '';

  useEffect(() => {
    const t = setTimeout(() => setIntro(false), 1200);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.overlay')) return;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const confirmDelete = () => {
    if (!pendingDelete) return;
    removeUserSong(pendingDelete.id);
    setPendingDelete(null);
  };

  const ownCount = userLibrary.songs.length;
  const packCount = packLibrary.songs.length;
  const sub =
    `${countLabel(SONGS.length)} z domeny publicznej` +
    (packCount ? ` · ${packCount} ${plural(packCount, 'prywatny', 'prywatne', 'prywatnych')}` : '') +
    (ownCount ? ` · ${ownCount} ${plural(ownCount, 'własny', 'własne', 'własnych')}` : '');
  const summary = filters.level !== 0 ? `${LEVELS[filters.level].name}: ${list.length}` : anyActive ? `${list.length} z ${entries.length}` : countLabel(list.length);

  const categorySelect = (
    <select className="chip lib-select" value={filters.category} onChange={(e) => setFilters({ category: e.target.value as LibCategory })} aria-label="Kategoria utworów">
      {categories.map((c) => (
        <option key={c} value={c}>
          {c === 'wszystkie' ? CATEGORY_LABELS[c] : withCount(CATEGORY_LABELS[c], catCounts.get(c))}
        </option>
      ))}
    </select>
  );

  return (
    <div className="screen lib-screen">
      <TopBar title="Biblioteka" sub={sub}>
        <button className="btn sm lib-import" onClick={() => setImportOpen(true)} title="Importuj MIDI / MP3">
          <Icon name="upload" /> <span className="lib-import-label">Importuj MIDI / MP3</span>
        </button>
      </TopBar>

      <div className="lib-tools">
        <label className="lib-search">
          <Icon name="search" />
          <input
            ref={searchRef}
            type="search"
            value={filters.query}
            placeholder={laptop ? 'Szukaj tytułu, kompozytora, tonacji…  ( / )' : 'Szukaj…'}
            onChange={(e) => setFilters({ query: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && filters.query) {
                e.preventDefault();
                setFilters({ query: '' });
              } else if (e.key === 'Enter') {
                e.currentTarget.blur();
              }
            }}
            aria-label="Szukaj utworu"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
          />
          {filters.query && (
            <button className="lib-search-clear" onClick={() => setFilters({ query: '' })} aria-label="Wyczyść wyszukiwanie" title="Wyczyść">
              <Icon name="close" />
            </button>
          )}
        </label>

        <Seg
          className="lib-levels"
          size="sm"
          label="Poziom trudności"
          value={filters.level}
          onChange={(level) => setFilters({ level })}
          options={[
            { v: 0, label: laptop ? 'Wszystkie' : 'Wsz.', title: 'Wszystkie poziomy' },
            ...([1, 2, 3, 4, 5] as Level[]).map((l) => ({
              v: l,
              label: (
                <>
                  <span className="lib-swatch" style={{ ['--lvl' as string]: LEVEL_COLORS[l] }} aria-hidden="true" />
                  {l}
                </>
              ),
              title: `${LEVELS[l].name} · ${LEVELS[l].hint} · ${countLabel(levelCounts.get(String(l)) ?? 0)}`,
            })),
          ]}
        />

        {laptop ? (
          <>
            {categorySelect}
            <select className="chip lib-select" value={filters.status} onChange={(e) => setFilters({ status: e.target.value as LibStatus })} aria-label="Postęp">
              {STATUSES.map((s) => (
                <option key={s.v} value={s.v}>
                  {s.v === 'all' ? s.label : withCount(s.label, statusCounts.get(s.v))}
                </option>
              ))}
            </select>
            <select className="chip lib-select" value={prefs.sort} onChange={(e) => setPrefs({ sort: e.target.value as LibSort })} aria-label="Sortowanie">
              {SORTS.map((s) => (
                <option key={s.v} value={s.v}>
                  {s.label}
                </option>
              ))}
            </select>
          </>
        ) : (
          <button className={`chip lib-more ${extraActive ? 'on' : ''}`} onClick={() => setFiltersOpen(true)} aria-label={`Filtry i sortowanie${extraActive ? ` (aktywne: ${extraActive})` : ''}`} title="Filtry i sortowanie">
            <Icon name="filter" />
            {extraActive > 0 && <span className="lib-more-n">{extraActive}</span>}
          </button>
        )}

        <Seg
          className="lib-view"
          size="sm"
          label="Widok"
          value={prefs.view}
          onChange={(view) => setPrefs({ view })}
          options={[
            { v: 'list' as LibView, label: <span className="sr-only">Lista</span>, icon: 'list', title: 'Lista — więcej utworów na stronie' },
            { v: 'grid' as LibView, label: <span className="sr-only">Kafelki</span>, icon: 'grid', title: 'Kafelki' },
          ]}
        />
      </div>

      <div className="lib-grid-wrap">
        <div className="lib-grid" ref={gridRef}>
          {list.length === 0 ? (
            <div className="lib-empty">
              <Empty mood="sleep" title={filters.query.trim() ? `Nic nie pasuje do „${filters.query.trim()}”` : 'Brak utworów dla tych filtrów'}>
                {anyActive && (
                  <button className="btn sm lib-reset" onClick={() => setFilters(NO_FILTERS)}>
                    <Icon name="undo" /> Wyczyść filtry
                  </button>
                )}
              </Empty>
            </div>
          ) : (
            <Pager count={pages.length} page={current} onPage={onPage} label="Utwory">
              {(i) =>
                Math.abs(i - current) > 1 ? null : (
                  <div
                    className={`lib-cards ${prefs.view === 'list' ? 'is-list' : ''}`}
                    style={{
                      gridTemplateColumns: `repeat(${fit.cols}, minmax(0, 1fr))`,
                      gridTemplateRows: `repeat(${fit.rows}, minmax(0, 1fr))`,
                      gridAutoFlow: prefs.view === 'list' ? 'column' : undefined,
                    }}
                  >
                    {pages[i].map((entry, k) => (
                      <SongTile
                        key={entry.song.id}
                        entry={entry}
                        view={prefs.view}
                        i={k}
                        intro={intro}
                        onOpen={() => go(`/utwor/${entry.song.id}`)}
                        onDelete={() => setPendingDelete(entry.song)}
                      />
                    ))}
                  </div>
                )
              }
            </Pager>
          )}
        </div>
        <div className="lib-foot">
          <span className="lib-count" aria-live="polite">
            {summary}
            {anyActive && (
              <button className="lib-clear" onClick={() => setFilters(NO_FILTERS)} title="Wyczyść filtry i wyszukiwanie">
                wyczyść
              </button>
            )}
          </span>
          {list.length > 0 && <PagerNav className="lib-pager" count={pages.length} page={current} onPage={onPage} />}
          <span className="lib-range">{pages.length > 1 ? pageRange(pages[current], prefs.sort) : ''}</span>
        </div>
      </div>

      {importOpen && (
        <Suspense fallback={null}>
          <ImportMidiDialog onClose={() => setImportOpen(false)} />
        </Suspense>
      )}

      {filtersOpen && (
        <Sheet fixed title="Filtry i sortowanie" className="lib-filter-sheet" onClose={() => setFiltersOpen(false)}>
          <div className="lib-sheet-row">
            <span className="label">Kategoria</span>
            <div className="lib-chips">
              {categories.map((c) => {
                const n = c === 'wszystkie' ? null : (catCounts.get(c) ?? 0);
                return (
                  <button key={c} className={`chip ${filters.category === c ? 'on' : ''}`} onClick={() => setFilters({ category: c })} disabled={n === 0 && filters.category !== c}>
                    {c === 'wszystkie' ? 'Wszystkie' : CATEGORY_LABELS[c]}
                    {n !== null && <span className="lib-chip-n">{n}</span>}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="lib-sheet-row">
            <span className="label">Postęp</span>
            <Seg size="sm" full label="Postęp" value={filters.status} onChange={(status) => setFilters({ status })} options={STATUSES.map((s) => ({ v: s.v, label: s.short, title: s.label }))} />
          </div>
          <div className="lib-sheet-row">
            <span className="label">Sortowanie</span>
            <Seg size="sm" full label="Sortowanie" value={prefs.sort} onChange={(sort) => setPrefs({ sort })} options={SORTS.map((s) => ({ v: s.v, label: s.short, title: s.label }))} />
          </div>
          <div className="lib-sheet-actions">
            <button className="btn primary" onClick={() => setFiltersOpen(false)}>
              Pokaż: {countLabel(list.length)}
            </button>
            {extraActive > 0 && (
              <button className="btn ghost" onClick={() => setFilters({ category: 'wszystkie', status: 'all' })}>
                Wyczyść
              </button>
            )}
          </div>
        </Sheet>
      )}

      {pendingDelete && (
        <Sheet fixed title="Usuń utwór" className="lib-confirm" onClose={() => setPendingDelete(null)} closeLabel="Anuluj usuwanie">
          <p>
            Usunąć <b>„{pendingDelete.title}”</b> z biblioteki?
          </p>
          <p className="muted lib-confirm-note">Tego nie można cofnąć.</p>
          <div className="lib-confirm-actions">
            <button className="btn danger" onClick={confirmDelete}>
              <Icon name="trash" /> Usuń
            </button>
            <button className="btn ghost" onClick={() => setPendingDelete(null)}>
              Anuluj
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
