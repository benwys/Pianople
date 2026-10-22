import { useId } from 'react';
import { go } from '../../../router';
import { Icon } from '../../Icons';
import { enterFullscreen } from '../../hooks';
import { formatTotal, hello, type HomeData } from './data';

/** Licznik mechaniczny: bębenki z cyframi przewijają się do wartości. */
export function Odometer({ value, digits = 3 }: { value: number; digits?: number }) {
  const text = String(Math.max(0, Math.floor(value))).padStart(digits, '0');
  return (
    <span className="odo" aria-hidden="true">
      {[...text].map((ch, i) => (
        <span key={i} className="odo-d">
          <span className="odo-strip" style={{ ['--d' as string]: Number(ch), ['--i' as string]: i }}>
            {'0123456789'.split('').map((n) => (
              <b key={n}>{n}</b>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

/** Wskaźnik wychyłowy dziennego celu — skala 0…cel, igła dochodzi do wartości z lekkim przestrzeleniem. */
export function GoalMeter({ minutes, goal, label = 'MIN' }: { minutes: number; goal: number; label?: string }) {
  const v = Math.min(1.05, minutes / goal);
  const SWEEP = 36;
  const P = { x: 80, y: 110 };
  const at = (deg: number, r: number) => {
    const a = (deg * Math.PI) / 180;
    return [P.x + r * Math.sin(a), P.y - r * Math.cos(a)].map((n) => Math.round(n * 10) / 10);
  };
  const ticks = Array.from({ length: 11 }, (_, i) => {
    const deg = -SWEEP + (2 * SWEEP * i) / 10;
    const major = i % 5 === 0;
    const [x1, y1] = at(deg, 88);
    const [x2, y2] = at(deg, major ? 98 : 94);
    return <line key={i} className={major ? 'major' : ''} x1={x1} y1={y1} x2={x2} y2={y2} />;
  });
  const arc = (from: number, to: number, r: number) => {
    const [x1, y1] = at(from, r);
    const [x2, y2] = at(to, r);
    return `M${x1} ${y1}A${r} ${r} 0 0 1 ${x2} ${y2}`;
  };
  const [lx, ly] = at(-SWEEP, 105);
  const [rx, ry] = at(SWEEP, 105);
  const done = Math.floor(minutes);
  const clip = `meter-clip${useId().replace(/[^\w-]/g, '')}`;
  return (
    <div className="meter" role="meter" aria-label="Cel dnia" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(goal, done)} aria-valuetext={`${done} z ${goal} min`}>
      <svg className="meter-face" viewBox="0 0 160 54" aria-hidden="true">
        <clipPath id={clip}>
          <rect width="160" height="42" />
        </clipPath>
        <path className="meter-zone" d={arc(SWEEP * 0.6, SWEEP, 91)} />
        <path className="meter-arc" d={arc(-SWEEP, SWEEP, 88)} />
        {ticks}
        <text x={lx} y={ly}>
          0
        </text>
        <text x={rx} y={ry}>
          {goal}
        </text>
        <g clipPath={`url(#${clip})`}>
          <g className="meter-needle" style={{ ['--a' as string]: `${-SWEEP + 2 * SWEEP * v}deg` }}>
            <line x1={P.x} y1={P.y} x2={P.x} y2={P.y - 100} />
          </g>
        </g>
        <rect className="meter-plate" x="0" y="42" width="160" height="12" />
        <text className="meter-read" x="80" y="51">
          {done}/{goal} {label}
        </text>
      </svg>
    </div>
  );
}

/** Nagłówek Startu: powitanie, data, seria, gwiazdki i łączny czas. */
export function HomeHeader({ d }: { d: HomeData }) {
  const fsSupported = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;
  return (
    <header className="hm-head">
      <div className="hm-hello">
        <h1>{hello(d.hour)}</h1>
        <p>{d.date}</p>
      </div>
      <span className="hm-stat" title="Dni z rzędu">
        <Icon name="flame" />
        <b>{d.days}</b>
        <span className="hm-stat-unit">{d.days === 1 ? 'dzień' : 'dni'}</span>
      </span>
      <button className="hm-stat" onClick={() => go('/statystyki')} title="Gwiazdki — statystyki">
        <Icon name="starFill" />
        <b>{d.totalStars}</b>
        <span className="hm-stat-unit">/ {d.maxStars}</span>
        <span className="sr-only">gwiazdek</span>
      </button>
      <span className="hm-stat" title="Łączny czas ćwiczeń">
        <Icon name="clock" />
        <b>{formatTotal(d.practiceSeconds)}</b>
      </span>
      {fsSupported && (
        <button className="icon-btn flat hide-short" onClick={() => void enterFullscreen()} aria-label="Pełny ekran" title="Pełny ekran">
          <Icon name="fullscreen" />
        </button>
      )}
    </header>
  );
}
