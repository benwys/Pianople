import { useEffect, useRef } from 'react';
import { STAGES } from '../../data/curriculum';
import { go, goUp } from '../../router';
import { isLessonUnlocked, nextLessonId, progressStore, stageProgress } from '../../store/progress';
import { settingsStore } from '../../store/settings';
import { useStore } from '../../store/store';
import { Icon, Stars } from '../Icons';

export function PathScreen() {
  const p = useStore(progressStore);
  useStore(settingsStore);
  const nextId = nextLessonId(p);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-current="1"]`);
    el?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, []);

  return (
    <div className="screen">
      <div className="topbar">
        <button className="icon-btn" onClick={() => goUp('/')} aria-label="Wróć">
          <Icon name="back" />
        </button>
        <div className="titles">
          <h1>Ścieżka nauki</h1>
          <div className="sub">Każdy etap to kilka ćwiczeń i pełny utwór na zakończenie</div>
        </div>
      </div>
      <div className="stages" ref={scroller}>
        {STAGES.map((st, si) => {
          const prog = stageProgress(p, si);
          const current = st.lessons.some((l) => l.id === nextId);
          return (
            <section key={st.id} className="card stage" style={{ ['--stage' as string]: st.color }} data-current={current ? '1' : '0'}>
              <header>
                <span className="num">{st.n}</span>
                <div style={{ minWidth: 0 }}>
                  <h2>{st.title}</h2>
                  <div className="faint" style={{ fontSize: '0.8rem' }}>
                    {st.subtitle}
                  </div>
                </div>
              </header>
              <p className="goal">{st.goal}</p>
              <div className="row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="badge">
                  {prog.done}/{st.lessons.length} zaliczone
                </span>
                <span className="badge">
                  ★ {prog.stars}/{prog.max}
                </span>
              </div>
              <div className="lessons">
                {st.lessons.map((l, li) => {
                  const rec = p.lessons[l.id];
                  const unlocked = isLessonUnlocked(p, l.id);
                  return (
                    <button
                      key={l.id}
                      className={`lesson-row ${l.kind === 'piece' ? 'piece' : ''}`}
                      disabled={!unlocked}
                      onClick={() => go(`/lekcja/${l.id}`)}
                    >
                      <span className="dot">
                        {!unlocked ? <Icon name="lock" /> : l.kind === 'piece' ? <Icon name="trophy" /> : rec?.stars ? <Icon name="check" /> : li + 1}
                      </span>
                      <span className="lt">{l.title}</span>
                      {rec ? <Stars n={rec.stars} /> : l.kind === 'piece' ? <span className="faint" style={{ fontSize: '0.75rem' }}>utwór</span> : null}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
