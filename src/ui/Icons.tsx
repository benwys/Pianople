import { ICON_PATHS, type IconName } from './pixel/iconPaths';

export type { IconName };

/** Ikona pikselowa 24×24 w kolorze tekstu. `filled` zamienia gwiazdkę na pełną. */
export function Icon({ name, filled = false, className }: { name: IconName | string; filled?: boolean; className?: string }) {
  const key = (filled && name === 'star' ? 'starFill' : name) as IconName;
  const d = ICON_PATHS[key];
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      {d ? <path d={d} /> : null}
    </svg>
  );
}

export function Stars({ n, max = 3, pop = false }: { n: number; max?: number; pop?: boolean }) {
  const shown = Math.max(0, Math.min(max, n));
  return (
    <span className={`stars ${pop ? 'stars-pop' : ''}`} role="img" aria-label={`${shown} z ${max} gwiazdek`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={i < shown ? 'on' : 'off'} style={pop ? { animationDelay: `${0.15 + i * 0.16}s` } : undefined}>
          {/* zapalona: pełna, zgaszona: kontur — kształt odróżnia stan nawet bez koloru */}
          <Icon name={i < shown ? 'starFill' : 'star'} />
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
