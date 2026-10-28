import { go } from '../../../router';
import { Icon } from '../../Icons';
import { Mascot } from '../../kit';
import type { HomeData } from './data';
import { GoalMeter, Odometer } from './parts';
import './tape.css';

const HUB_TEETH = 6;

/** Szpula: nawinięta taśma (promień zależy od postępu) i obracająca się piasta z ząbkami. */
function Reel({ cx, r }: { cx: number; r: number }) {
  return (
    <g>
      <circle className="tp-pack" cx={cx} cy="30" r={r} />
      <g className="tp-hub" style={{ transformOrigin: `${cx}px 30px` }}>
        <circle cx={cx} cy="30" r="10.5" className="tp-hub-ring" />
        {Array.from({ length: HUB_TEETH }, (_, i) => (
          <rect key={i} x={cx - 1.4} y="21" width="2.8" height="4" className="tp-tooth" transform={`rotate(${(360 / HUB_TEETH) * i} ${cx} 30)`} />
        ))}
        <circle cx={cx} cy="30" r="4.2" className="tp-hub-hole" />
      </g>
    </g>
  );
}

/** Start jako magnetofon: kaseta z lekcją (taśma przewija się z postępem etapu), klawisze jak w decku,
 *  licznik taśmy, wskaźnik wychyłowy celu i okładka kasety z planem dnia. */
export function TapeHome({ d }: { d: HomeData }) {
  const progress = d.lessons.length ? d.stageDone / d.lessons.length : 0;
  const pack = (k: number) => Math.round((12.5 + 15.5 * k) * 10) / 10;
  return (
    <div className="home-body tp">
      <section className="tp-deck" aria-label="Następna lekcja">
        <div className="tp-deck-top">
          <span className="tp-print">
            <span className={`led ${d.todayMin > 0 ? 'rec' : ''}`} />
            Pianople · stereo cassette deck
          </span>
          <span className="tp-counter" title="Minuty dziś">
            <span className="tp-print">licznik</span>
            <Odometer value={d.todayMin} />
          </span>
        </div>

        <div className="tp-bay">
          <button className="tp-cassette" onClick={d.openLesson} aria-label={`${d.started ? 'Kontynuuj' : 'Zacznij'}: ${d.lesson.title}`}>
            <span className="tp-label">
              <span className="tp-label-head">
                <b>A</b>
                <span>{d.stageWhere}</span>
                {d.lesson.done && <em>zrobione</em>}
              </span>
              <span className="tp-label-title">{d.lesson.title}</span>
              <span className="tp-label-sub">{d.stage.title}</span>
              <svg className="tp-window" viewBox="0 0 200 60" aria-hidden="true">
                <rect x="1" y="1" width="198" height="58" rx="9" className="tp-glass" />
                <Reel cx={52} r={pack(1 - progress)} />
                <Reel cx={148} r={pack(progress)} />
                <rect x="78" y="14" width="44" height="32" rx="2" className="tp-gap" />
              </svg>
              <span className="tp-label-foot">
                <span>
                  lekcja {Math.max(1, d.lessons.findIndex((l) => l.cur) + 1)}/{d.lessons.length}
                </span>
                <span>
                  {d.stageDone}/{d.lessons.length} nagrane
                </span>
              </span>
            </span>
            <span className="tp-shell-foot" aria-hidden="true">
              <i />
              <i />
            </span>
          </button>
        </div>

        <div className="tp-keys">
          <button className="tp-key" onClick={() => go('/sciezka')}>
            <Icon name="path" />
            <span>Ścieżka</span>
          </button>
          <button className="tp-key play" onClick={d.openLesson}>
            <Icon name="play" />
            <span>{d.started ? 'Kontynuuj' : 'Zacznij'}</span>
          </button>
          <button className="tp-key" onClick={() => go('/biblioteka')}>
            <Icon name="library" />
            <span>Utwory</span>
          </button>
        </div>
      </section>

      <aside className="tp-side">
        <section className="tp-pino" aria-label="Pino">
          <Mascot mood={d.mood} className="tp-pino-img" />
          <p>{d.pino.text}</p>
        </section>

        <section className="tp-vu" aria-label="Cel dnia">
          <span className="tp-print">Cel dnia · poziom</span>
          <GoalMeter minutes={d.todayMin} goal={d.goal} />
        </section>

        <section className="tp-jcard" aria-label={`Plan na dziś: ${d.planDone} z ${d.planTotal}`}>
          <div className="tp-jcard-head">
            <b>Plan na dziś</b>
            <span>
              {d.planDone}/{d.planTotal}
            </span>
          </div>
          <ol className="tp-tracks">
            {d.items.map((it, i) => (
              <li key={it.key}>
                <button
                  className={`tp-track ${it.done ? 'done' : ''}`}
                  onClick={it.open}
                  title={it.title}
                  aria-label={`${it.label}: ${it.title} — ${it.done ? 'zrobione' : `${it.minutes} min`}`}
                >
                  <span className="tp-track-no">A{i + 1}</span>
                  <span className="tp-track-text">
                    <b>{it.title}</b>
                    <small>{it.label}</small>
                  </span>
                  <span className="tp-track-time">{it.done ? <Icon name="check" /> : `${it.minutes}:00`}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      </aside>
    </div>
  );
}
