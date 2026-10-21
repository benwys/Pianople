import { useEffect, useMemo, useRef, useState } from 'react';
import { difficultyOf, LEVELS, SONGS } from '../../data/songs';
import { removeUserSong, userSongsStore } from '../../data/userSongs';
import { buildSong } from '../../music/song';
import type { Level, Song, SongCategory } from '../../music/types';
import { go } from '../../router';
import { progressStore, songStars } from '../../store/progress';
import { useStore } from '../../store/store';
import { formatDuration, plural } from '../format';
import { Icon, Stars } from '../Icons';
import { ImportMidiDialog } from '../ImportMidiDialog';
import { chunk, Empty, Pager, PagerNav, Seg, Sheet, TopBar, useFitGrid } from '../kit';
import { LEVEL_COLORS } from '../theme';
import './library.css';

const CATEGORIES: (SongCategory | 'wszystkie')[] = ['wszystkie', 'dziecięce', 'ludowe', 'klasyka', 'świąteczne', 'okolicznościowe', 'własne'];

const CATEGORY_LABELS: Record<SongCategory | 'wszystkie', string> = {
  wszystkie: 'Wszystkie kategorie',
  dziecięce: 'Dziecięce',
  ludowe: 'Ludowe',
  klasyka: 'Klasyka',
  świąteczne: 'Świąteczne',
  okolicznościowe: 'Okolicznościowe',
  własne: 'Własne',
  ćwiczenie: 'Ćwiczenia',
};

interface LibEntry {
  song: Song;
  user: boolean;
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

function handsLabel(song: Song): string {
  if (song.hands.length > 1) return 'PL';
  return song.hands[0] === 'L' ? 'L' : 'P';
}

function SongCard({ entry, stars, i, onOpen, onDelete }: { entry: LibEntry; stars: number; i: number; onOpen: () => void; onDelete: () => void }) {
  const s = entry.song;
  return (
    <div className={`lib-tile enter ${entry.user ? 'is-user' : ''}`} style={{ ['--i' as string]: i }}>
      <button className="lib-card" onClick={onOpen} aria-label={`Otwórz utwór ${s.title}`}>
        <span className="lib-level" style={{ ['--lvl' as string]: LEVEL_COLORS[s.level] }} aria-hidden="true">
          <span className="lib-level-num">{s.level}</span>
        </span>
        <span className="lib-body">
          <span className="lib-top">
            {entry.user && <span className="tag lib-midi">MIDI</span>}
            <span className="lib-stars">{stars > 0 && <Stars n={stars} />}</span>
          </span>
          <span className="lib-title clamp-2">{s.title}</span>
          <span className="lib-composer">{s.composer}</span>
          <span className="tag lib-meta">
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
          </span>
        </span>
      </button>
      {entry.user && (
        <button className="icon-btn sm lib-del" onClick={onDelete} aria-label={`Usuń utwór ${s.title}`} title="Usuń z biblioteki">
          <Icon name="trash" />
        </button>
      )}
    </div>
  );
}

export function LibraryScreen() {
  const p = useStore(progressStore);
  const userLibrary = useStore(userSongsStore);
  const [level, setLevel] = useState<Level | 0>(0);
  const [cat, setCat] = useState<SongCategory | 'wszystkie'>('wszystkie');
  const [page, setPage] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Song | null>(null);
  const laptop = useLaptopLayout();
  const gridRef = useRef<HTMLDivElement>(null);
  const fit = useFitGrid(gridRef, laptop ? { minW: 15, minH: 8, gap: 0.7 } : { minW: 12.5, minH: 6.4, gap: 0.7 });

  const songs = useMemo(() => SONGS.map((d) => buildSong(d)), []);
  const userSongs = useMemo(() => userLibrary.songs.map((d) => buildSong(d)), [userLibrary.songs]);

  const list = useMemo<LibEntry[]>(() => {
    const match = (s: Song) => (level === 0 || s.level === level) && (cat === 'wszystkie' || s.category === cat);
    const builtIn = songs.filter(match).sort((a, b) => difficultyOf(a.id) - difficultyOf(b.id));
    const own = userSongs.filter(match).sort((a, b) => difficultyOf(a.id) - difficultyOf(b.id));
    return [...own.map((song) => ({ song, user: true })), ...builtIn.map((song) => ({ song, user: false }))];
  }, [songs, userSongs, level, cat]);

  const pages = chunk(list, fit.per);
  useEffect(() => {
    if (page > pages.length - 1) setPage(Math.max(0, pages.length - 1));
  }, [page, pages.length]);
  const current = Math.min(page, Math.max(0, pages.length - 1));

  const chooseLevel = (value: Level | 0) => {
    setLevel(value);
    setPage(0);
  };
  const chooseCategory = (value: SongCategory | 'wszystkie') => {
    setCat(value);
    setPage(0);
  };
  const confirmDelete = () => {
    if (!pendingDelete) return;
    removeUserSong(pendingDelete.id);
    setPendingDelete(null);
  };

  const selectedLevel = level === 0 ? null : LEVELS[level];

  return (
    <div className="screen lib-screen">
      <TopBar title="Biblioteka" sub={`${SONGS.length} ${plural(SONGS.length, 'utwór', 'utwory', 'utworów')} z domeny publicznej`}>
        <button className="btn sm lib-import" onClick={() => setImportOpen(true)}>
          <Icon name="upload" /> Importuj MIDI / MP3
        </button>
      </TopBar>

      <div className="lib-filters">
        <Seg
          className="lib-levels"
          size="sm"
          label="Poziom trudności"
          value={level}
          onChange={chooseLevel}
          options={[
            { v: 0, label: 'Wszystkie' },
            ...([1, 2, 3, 4, 5] as Level[]).map((l) => ({
              v: l,
              label: (
                <>
                  <span className="lib-swatch" style={{ ['--lvl' as string]: LEVEL_COLORS[l] }} aria-hidden="true" />
                  {l}
                </>
              ),
              title: `${LEVELS[l].name} · ${LEVELS[l].hint}`,
            })),
          ]}
        />
        {selectedLevel && (
          <div className="lib-level-info">
            <span className="lib-level-name">{selectedLevel.name}</span>
            <span className="lib-level-hint">{selectedLevel.hint}</span>
          </div>
        )}
        <select className="chip lib-cat" value={cat} onChange={(e) => chooseCategory(e.target.value as SongCategory | 'wszystkie')} aria-label="Kategoria utworów">
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </div>

      <div className="lib-grid-wrap">
        <div className="lib-grid" ref={gridRef}>
          {list.length === 0 ? (
            <div className="lib-empty">
              <Empty mood="sleep" title="Brak utworów dla tych filtrów" />
            </div>
          ) : (
            <Pager count={pages.length} page={current} onPage={setPage} label="Utwory">
              {(i) => (
                <div
                  className="lib-cards"
                  style={{
                    gridTemplateColumns: `repeat(${fit.cols}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${fit.rows}, minmax(0, 1fr))`,
                  }}
                >
                  {pages[i].map((entry, k) => (
                    <SongCard
                      key={entry.song.id}
                      entry={entry}
                      stars={songStars(p, entry.song.id)}
                      i={k}
                      onOpen={() => go(`/utwor/${entry.song.id}`)}
                      onDelete={() => setPendingDelete(entry.song)}
                    />
                  ))}
                </div>
              )}
            </Pager>
          )}
        </div>
        {list.length > 0 && <PagerNav className="lib-pager" count={pages.length} page={current} onPage={setPage} />}
      </div>

      {importOpen && <ImportMidiDialog onClose={() => setImportOpen(false)} />}

      {pendingDelete && (
        <Sheet
          fixed
          title="Usuń utwór"
          className="lib-confirm"
          onClose={() => setPendingDelete(null)}
          closeLabel="Anuluj usuwanie"
        >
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
