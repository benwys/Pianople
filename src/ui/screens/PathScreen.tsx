import { useState } from 'react';
import { STAGES, TRACKS, type TrackDef } from '../../data/curriculum';
import { go } from '../../router';
import { isLessonUnlocked, nextLessonId, nextLessonInTrack, progressStore, stageProgress, trackOfLesson, type Progress } from '../../store/progress';
import { settingsStore } from '../../store/settings';
import { useStore } from '../../store/store';
import { plural } from '../format';
import { Icon, Stars } from '../Icons';
import { Pager, Seg, TopBar } from '../kit';
import './path.css';

/** Pierwsze zdanie opisu lekcji — pełny akapit zostaje na ekranie lekcji. */
function firstSentence(text: string): string {
  // Kropka po liczbie („1. linia”) nie kończy zdania — liczy się tylko kropka przed wersalikiem.
  const end = text.search(/[.!?](?=\s+[A-ZĄĆĘŁŃÓŚŹŻ]|\s*$)/);
  return end >= 0 ? text.slice(0, end + 1) : text;
}

/** Etap, od którego zaczyna się przeglądanie toru: ten z następną lekcją, a w ukończonym torze — ostatni. */
function startPage(p: Progress, track: TrackDef, nextId: string): number {
  const id = track.stages.some((st) => st.lessons.some((l) => l.id === nextId)) ? nextId : nextLessonInTrack(p, track);
  const i = track.stages.findIndex((st) => st.lessons.some((l) => l.id === id));
  return i >= 0 ? i : track.stages.length - 1;
}

export function PathScreen() {
  const p = useStore(progressStore);
  useStore(settingsStore);
  const nextId = nextLessonId(p);
  const [trackId, setTrackId] = useState(() => trackOfLesson(nextId).id);
  const track = TRACKS.find((t) => t.id === trackId) ?? TRACKS[0];
  const stages = track.stages;
  const [page, setPage] = useState(() => startPage(p, track, nextId));

  const chooseTrack = (id: string) => {
    const t = TRACKS.find((x) => x.id === id) ?? TRACKS[0];
    setTrackId(t.id);
    setPage(startPage(p, t, nextId));
  };

  const totalStars = stages.reduce(
    (sum, st) => sum + st.lessons.reduce((stars, l) => stars + (p.lessons[l.id]?.stars ?? 0), 0),
    0,
  );
  const maxStars = stages.reduce((sum, st) => sum + st.lessons.length * 3, 0);

  return (
    <div className="screen pa-screen">
      <TopBar
        title="Ścieżka nauki"
        sub={`${track.title} · ${stages.length} ${plural(stages.length, 'etap', 'etapy', 'etapów')} · ${track.desc}`}
      >
        <Seg
          value={track.id}
          onChange={chooseTrack}
          label="Tor nauki"
          className="pa-tracks"
          options={TRACKS.map((t) => ({ v: t.id, label: t.roman, title: `Tor ${t.roman}: ${t.title}` }))}
        />
        <span className="chip pa-total" title={`Gwiazdki w torze ${track.roman}`} aria-label={`${totalStars} z ${maxStars} gwiazdek`}>
          <Icon name="starFill" />
          <span className="pa-total-num">{totalStars}</span>
          <span className="pa-total-max">/{maxStars}</span>
        </span>
      </TopBar>

      <div className="pa-keys">
        <button
          className="icon-btn sm"
          onClick={() => setPage((v) => Math.max(0, v - 1))}
          disabled={page <= 0}
          aria-label="Poprzedni etap"
          title="Poprzedni etap"
        >
          <Icon name="back" />
        </button>

        <div className="pa-kb" role="group" aria-label="Wybierz etap">
          {stages.map((st, si) => {
            const prog = stageProgress(p, STAGES.indexOf(st));
            const complete = prog.done === st.lessons.length;
            const locked = !isLessonUnlocked(p, st.lessons[0].id);
            const current = st.lessons.some((l) => l.id === nextId);
            const selected = page === si;
            const status = locked
              ? 'zablokowany'
              : complete
                ? 'ukończony'
                : prog.done > 0
                  ? `w toku, ${prog.done} z ${st.lessons.length} lekcji`
                  : 'do rozpoczęcia';
            const cls = ['pa-key', complete ? 'done' : '', locked ? 'locked' : ''].filter(Boolean).join(' ');
            return (
              <div className={`pa-key-slot ${selected ? 'on' : ''}`} key={st.id}>
                <button
                  type="button"
                  className={cls}
                  aria-pressed={selected}
                  aria-label={`Etap ${st.n}: ${st.title}. ${status}${current && !complete ? '. Następna lekcja' : ''}`}
                  onClick={() => setPage(si)}
                  style={{ ['--stage' as string]: st.color, ['--fill' as string]: prog.done / st.lessons.length }}
                >
                  <span className="pa-key-fill" aria-hidden="true" />
                  <span className="pa-key-num">{st.n}</span>
                  <span className="pa-key-mark" aria-hidden="true">
                    {complete ? <Icon name="check" /> : locked ? <Icon name="lock" /> : current ? <span className="led on" /> : null}
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        <button
          className="icon-btn sm"
          onClick={() => setPage((v) => Math.min(stages.length - 1, v + 1))}
          disabled={page >= stages.length - 1}
          aria-label="Następny etap"
          title="Następny etap"
        >
          <Icon name="next" />
        </button>
      </div>

      <Pager key={track.id} count={stages.length} page={page} onPage={setPage} className="pa-pager" label={`Etapy toru ${track.roman}`}>
        {(si) => {
          const st = stages[si];
          const prog = stageProgress(p, STAGES.indexOf(st));
          const many = st.lessons.length >= 7;
          const icon = si === stages.length - 1 ? 'trophy' : 'flag';
          return (
            <section className="pa-stage-page" aria-label={`Etap ${st.n}: ${st.title}`}>
              <article className="card pa-card" style={{ ['--stage' as string]: st.color }} aria-labelledby={`pa-stage-title-${st.id}`}>
                <span className="pa-card-wm" aria-hidden="true">
                  {String(st.n).padStart(2, '0')}
                </span>
                <header className="pa-card-head">
                  <span className="pa-card-eyebrow">ETAP {st.n}</span>
                  <Icon name={icon} />
                </header>
                <div className="pa-card-body">
                  <h2 className="pa-card-title clamp-2" id={`pa-stage-title-${st.id}`}>
                    {st.title}
                  </h2>
                  <div className="pa-card-sub">{st.subtitle}</div>
                  <p className="pa-card-goal clamp-3">{st.goal}</p>
                </div>
                <footer className="pa-card-foot">
                  <span className="pa-segbar" role="img" aria-label={`Zaliczone ${prog.done} z ${st.lessons.length} lekcji`}>
                    {st.lessons.map((l, li) => (
                      <i
                        key={l.id}
                        className={`${(p.lessons[l.id]?.stars ?? 0) > 0 ? 'on' : ''} ${l.id === nextId ? 'cur' : ''} ${l.kind === 'piece' ? 'piece' : ''}`}
                        style={{ ['--i' as string]: li }}
                      />
                    ))}
                  </span>
                  <span className="pa-seg-count num">
                    {prog.done}/{st.lessons.length}
                  </span>
                  <span className="pa-card-stars" aria-label={`${prog.stars} z ${prog.max} gwiazdek`}>
                    <Icon name="starFill" />
                    <span className="pa-card-star-num">{prog.stars}</span>
                    <span className="pa-card-star-max">/{prog.max}</span>
                  </span>
                </footer>
              </article>

              <div className={`pa-list ${many ? 'pa-list-dense' : ''}`} key={`${st.id}-${page === si ? 'on' : 'off'}`}>
                {st.lessons.map((l, li) => {
                  const stars = p.lessons[l.id]?.stars ?? 0;
                  const unlocked = isLessonUnlocked(p, l.id);
                  const isNext = l.id === nextId;
                  const piece = l.kind === 'piece';
                  return (
                    <button
                      key={l.id}
                      className={`pa-row enter ${isNext ? 'next' : ''}`}
                      style={{ ['--i' as string]: li }}
                      disabled={!unlocked}
                      onClick={() => go(`/lekcja/${l.id}`)}
                    >
                      <span className={`pa-node ${stars > 0 ? 'done' : ''} ${unlocked ? '' : 'locked'} ${piece ? 'piece' : ''}`} aria-hidden="true">
                        {!unlocked ? <Icon name="lock" /> : stars > 0 ? <Icon name="check" /> : piece ? <Icon name="trophy" /> : <span className="pa-node-num">{li + 1}</span>}
                      </span>
                      <span className="pa-row-main">
                        <span className="pa-row-line">
                          <span className="pa-row-title">{l.title}</span>
                          {piece && <span className="tag pa-row-tag">utwór</span>}
                          {isNext && <span className="tag ink pa-row-tag">TERAZ</span>}
                        </span>
                        <span className="pa-row-intro">{firstSentence(l.intro)}</span>
                      </span>
                      {stars > 0 && <Stars n={stars} />}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        }}
      </Pager>
    </div>
  );
}
