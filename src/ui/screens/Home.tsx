import { findLesson, STAGES } from '../../data/curriculum';
import { SONGS } from '../../data/songs';
import { go } from '../../router';
import { nextLessonId, progressStore, streak } from '../../store/progress';
import { useStore } from '../../store/store';
import { Icon } from '../Icons';
import { MicChip } from '../MicChip';
import { enterFullscreen } from '../hooks';

export function Home() {
  const p = useStore(progressStore);
  const nextId = nextLessonId(p);
  const next = findLesson(nextId);
  const totalStars = Object.values(p.lessons).reduce((a, r) => a + r.stars, 0);
  const maxStars = STAGES.reduce((a, s) => a + s.lessons.length * 3, 0);
  const started = Object.keys(p.lessons).length > 0;
  const fsSupported = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;

  return (
    <div className="screen">
      <div className="topbar">
        <div className="spacer" />
        {fsSupported && (
          <button className="icon-btn hide-short" onClick={() => void enterFullscreen()} aria-label="Pełny ekran" title="Pełny ekran">
            <Icon name="fullscreen" />
          </button>
        )}
        <MicChip />
        <button className="icon-btn" onClick={() => go('/ustawienia')} aria-label="Ustawienia">
          <Icon name="settings" />
        </button>
      </div>
      <div className="home">
        <div className="hero">
          <div className="logo">
            <img src="./icons/icon.svg" alt="" />
            <h1>Pianople</h1>
          </div>
          <p className="lead">Postaw telefon na pulpicie pianina i graj. Aplikacja słucha, pokazuje wciskane klawisze i prowadzi przez ćwiczenia.</p>
          <button className="stats" onClick={() => go('/statystyki')} title="Statystyki i odznaki">
            <div className="stat">
              <b>{streak(p)}</b>
              <span>dni z rzędu</span>
            </div>
            <div className="stat">
              <b>{Math.round(p.practiceSeconds / 60)}</b>
              <span>minut ćwiczeń</span>
            </div>
            <div className="stat">
              <b>
                {totalStars}
                <span className="faint" style={{ fontSize: '0.8rem' }}>
                  /{maxStars}
                </span>
              </b>
              <span>gwiazdek</span>
            </div>
            <span className="stats-more">
              Statystyki <Icon name="trophy" />
            </span>
          </button>
        </div>
        <div className="actions">
          <button className="action featured" onClick={() => go(`/lekcja/${nextId}`)}>
            <span className="ico" style={{ background: 'linear-gradient(135deg, var(--accent), var(--teal))' }}>
              <Icon name="play" />
            </span>
            <span className="txt">
              <p>{started ? 'Kontynuuj naukę' : 'Zacznij od pierwszej lekcji'}</p>
              <h3>{next ? `Etap ${next.stage.n} · ${next.lesson.title}` : 'Pierwsze kroki'}</h3>
            </span>
          </button>
          <button className="action" onClick={() => go('/sciezka')}>
            <span className="ico" style={{ background: 'var(--rh)' }}>
              <Icon name="path" />
            </span>
            <span className="txt">
              <h3>Ścieżka nauki</h3>
              <p>{STAGES.length} etapów, każdy kończy się utworem</p>
            </span>
          </button>
          <button className="action" onClick={() => go('/biblioteka')}>
            <span className="ico" style={{ background: 'var(--lh)' }}>
              <Icon name="library" />
            </span>
            <span className="txt">
              <h3>Biblioteka</h3>
              <p>{SONGS.length} utworów w 5 poziomach</p>
            </span>
          </button>
          <button className="action" onClick={() => go('/wolna-gra')}>
            <span className="ico" style={{ background: 'var(--teal)' }}>
              <Icon name="keys" />
            </span>
            <span className="txt">
              <h3>Wolna gra</h3>
              <p>Podgląd klawiszy, stroik, akordy</p>
            </span>
          </button>
          <button className="action" onClick={() => go('/trening')}>
            <span className="ico" style={{ background: 'var(--star)' }}>
              <Icon name="notes" />
            </span>
            <span className="txt">
              <h3>Trening</h3>
              <p>Czytanie nut i słuch</p>
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
