import { useMemo, useState } from 'react';
import { difficultyOf, LEVELS, SONGS } from '../../data/songs';
import { buildSong } from '../../music/song';
import type { Level, SongCategory } from '../../music/types';
import { go, goUp } from '../../router';
import { progressStore, songStars } from '../../store/progress';
import { useStore } from '../../store/store';
import { Icon, LevelBars, Stars } from '../Icons';

export const LEVEL_COLORS: Record<Level, string> = { 1: '#66bb6a', 2: '#4fc3f7', 3: '#8c9bff', 4: '#ffb74d', 5: '#f06292' };

const CATEGORIES: (SongCategory | 'wszystkie')[] = ['wszystkie', 'dziecięce', 'ludowe', 'klasyka', 'świąteczne', 'okolicznościowe'];

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function LibraryScreen() {
  const p = useStore(progressStore);
  const [level, setLevel] = useState<Level | 0>(0);
  const [cat, setCat] = useState<SongCategory | 'wszystkie'>('wszystkie');
  const songs = useMemo(() => SONGS.map((d) => buildSong(d)), []);

  const filtered = songs
    .filter((s) => (level === 0 || s.level === level) && (cat === 'wszystkie' || s.category === cat))
    .sort((a, b) => difficultyOf(a.id) - difficultyOf(b.id));
  const byLevel = new Map<Level, typeof filtered>();
  for (const s of filtered) byLevel.set(s.level, [...(byLevel.get(s.level) ?? []), s]);

  return (
    <div className="screen">
      <div className="topbar">
        <button className="icon-btn" onClick={() => goUp('/')} aria-label="Wróć">
          <Icon name="back" />
        </button>
        <div className="titles">
          <h1>Biblioteka utworów</h1>
          <div className="sub">Utwory z domeny publicznej, uporządkowane od najłatwiejszych</div>
        </div>
      </div>
      <div className="filters one-row">
        <button className={`chip ${level === 0 ? 'on' : ''}`} onClick={() => setLevel(0)}>
          Wszystkie
        </button>
        {([1, 2, 3, 4, 5] as Level[]).map((l) => (
          <button key={l} className={`chip ${level === l ? 'on' : ''}`} onClick={() => setLevel(l)} title={LEVELS[l].hint}>
            <LevelBars level={l} color={level === l ? '#0b0e22' : LEVEL_COLORS[l]} /> {LEVELS[l].name}
          </button>
        ))}
        <select className="chip select" value={cat} onChange={(e) => setCat(e.target.value as SongCategory | 'wszystkie')} aria-label="Kategoria">
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c === 'wszystkie' ? 'wszystkie kategorie' : c}
            </option>
          ))}
        </select>
      </div>
      <div className="scroll" style={{ flex: 1 }}>
        <div className="song-grid">
          {[...byLevel.entries()].map(([lvl, list]) => (
            <Group key={lvl} lvl={lvl} count={list.length}>
              {list.map((s) => (
                <button key={s.id} className="song-card" onClick={() => go(`/utwor/${s.id}`)}>
                  <div className="meta">
                    <LevelBars level={s.level} color={LEVEL_COLORS[s.level]} />
                    <span title="trudność 1–100">{difficultyOf(s.id)}</span>·<span>{s.category}</span>
                    <span className="spacer" />
                    {songStars(p, s.id) > 0 && <Stars n={songStars(p, s.id)} />}
                  </div>
                  <h3>{s.title}</h3>
                  <div className="muted" style={{ fontSize: '0.82rem' }}>
                    {s.composer}
                  </div>
                  <div className="meta">
                    <span>{s.keyName}</span>·<span>{s.timeSig.join('/')}</span>·<span>{formatDuration(s.stats.seconds)}</span>·
                    <span>{s.hands.length > 1 ? 'obie ręce' : s.hands[0] === 'R' ? 'prawa ręka' : 'lewa ręka'}</span>
                  </div>
                </button>
              ))}
            </Group>
          ))}
          {filtered.length === 0 && <p className="muted">Brak utworów dla wybranych filtrów.</p>}
        </div>
      </div>
    </div>
  );
}

function Group({ lvl, count, children }: { lvl: Level; count: number; children: React.ReactNode }) {
  return (
    <>
      <div className="group-title">
        <b style={{ color: LEVEL_COLORS[lvl] }}>
          Poziom {lvl}: {LEVELS[lvl].name}
        </b>
        <span>
          {LEVELS[lvl].hint} · {count}
        </span>
      </div>
      {children}
    </>
  );
}
