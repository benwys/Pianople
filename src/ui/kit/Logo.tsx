import { LOGO_H, LOGO_LAYERS, LOGO_W } from '../pixel/logo';

/** Logo Pianople — to samo urządzenie co ikona aplikacji. Rozmiar ustawia CSS (szerokość). */
export function Logo({ className = '' }: { className?: string }) {
  return (
    <svg className={`logo ${className}`} viewBox={`0 0 ${LOGO_W} ${LOGO_H}`} shapeRendering="crispEdges" aria-hidden="true">
      {LOGO_LAYERS.map((l, i) => (
        <path key={i} className={l.part ? `logo-${l.part}` : undefined} fill={l.fill} d={l.d} />
      ))}
    </svg>
  );
}
