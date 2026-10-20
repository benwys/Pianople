import type { JSX } from 'react';

const P: Record<string, JSX.Element> = {
  back: <path d="M15 5l-7 7 7 7" />,
  play: <path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none" />,
  pause: (
    <g fill="currentColor" stroke="none">
      <rect x="6.5" y="5" width="4" height="14" rx="1.2" />
      <rect x="13.5" y="5" width="4" height="14" rx="1.2" />
    </g>
  ),
  restart: (
    <g>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
      <path d="M4.5 4.5v4h4" />
    </g>
  ),
  mic: (
    <g>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </g>
  ),
  micOff: (
    <g>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M4 4l16 16" />
    </g>
  ),
  listen: (
    <g>
      <path d="M4 15v-3a8 8 0 0 1 16 0v3" />
      <rect x="3.5" y="14" width="4.5" height="6" rx="1.5" />
      <rect x="16" y="14" width="4.5" height="6" rx="1.5" />
    </g>
  ),
  metronome: (
    <g>
      <path d="M8.5 3.5h7l3.5 17h-14z" />
      <path d="M12 16l5-9" />
    </g>
  ),
  settings: (
    <g>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2L5.5 5.5" />
    </g>
  ),
  library: (
    <g>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
      <path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5" />
      <path d="M10 7.5v6.2a1.8 1.8 0 1 1-1.3-1.7M10 7.5l4-1v2" />
    </g>
  ),
  path: (
    <g>
      <circle cx="6" cy="18" r="2.4" />
      <circle cx="18" cy="6" r="2.4" />
      <path d="M8.4 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.6" />
    </g>
  ),
  keys: (
    <g>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M8 5v14M13 5v14M18 5v14" />
      <path d="M6.5 5v8h3V5M11.5 5v8h3V5" fill="currentColor" />
    </g>
  ),
  star: <path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" />,
  lock: (
    <g>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </g>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  notes: (
    <g>
      <path d="M3 7h18M3 11h18M3 15h18" opacity=".45" />
      <ellipse cx="9" cy="16.5" rx="2.6" ry="2" fill="currentColor" />
      <path d="M11.6 16.5V5.5l5 2" />
    </g>
  ),
  falling: (
    <g>
      <rect x="4" y="3" width="4" height="8" rx="1.2" />
      <rect x="10" y="7" width="4" height="6" rx="1.2" />
      <rect x="16" y="2" width="4" height="10" rx="1.2" />
      <path d="M3 16h18v5H3zM9 16v5M15 16v5" />
    </g>
  ),
  fullscreen: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  info: (
    <g>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.6v.2" />
    </g>
  ),
  minus: <path d="M6 12h12" />,
  plus: <path d="M6 12h12M12 6v12" />,
  hand: (
    <g>
      <path d="M7 12V6.5a1.5 1.5 0 0 1 3 0V11M10 11V4.5a1.5 1.5 0 0 1 3 0V11M13 11V5.5a1.5 1.5 0 0 1 3 0V12M16 12V8.5a1.5 1.5 0 0 1 3 0v5.5a7 7 0 0 1-7 7h-.5A6.5 6.5 0 0 1 6 17.5L4.2 13a1.5 1.5 0 0 1 2.6-1.4L8 13.5" />
    </g>
  ),
  trophy: (
    <g>
      <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5a3 3 0 0 0 3.6 4M16 6h3.5a3 3 0 0 1-3.6 4M12 13v4M8.5 21h7M9.5 17h5v4h-5z" />
    </g>
  ),
  rotate: (
    <g>
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
      <path d="M11 18.5h2" />
    </g>
  ),
  wave: <path d="M3 12h2l2-6 3 12 3-14 3 12 2-4h3" />,
  flame: <path d="M12 21a6 6 0 0 0 6-6c0-4-3-5-3-9-2 1-3 3-3 5-1-1-2-2-2-4-2 2-4 4.5-4 8a6 6 0 0 0 6 6z" />,
  clock: (
    <g>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </g>
  ),
};

export function Icon({ name, filled = false }: { name: keyof typeof P | string; filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {P[name] ?? null}
    </svg>
  );
}

export function Stars({ n, max = 3 }: { n: number; max?: number }) {
  return (
    <span className="stars" aria-label={`${n} z ${max} gwiazdek`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} style={{ color: i < n ? 'var(--star)' : 'var(--surface3)', display: 'inline-flex' }}>
          <Icon name="star" filled />
        </span>
      ))}
    </span>
  );
}

export function LevelBars({ level, color }: { level: number; color?: string }) {
  return (
    <span className="level" style={{ ['--lvl' as string]: color }} aria-label={`poziom ${level} z 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i <= level ? 'on' : ''} />
      ))}
    </span>
  );
}
