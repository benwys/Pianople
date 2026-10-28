import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../Icons';
import { Mascot, type Mood } from './Mascot';

/* ───────── przerywana ramka z etykietą ───────── */
export function Group({ label, children, className = '', align }: { label?: ReactNode; children: ReactNode; className?: string; align?: 'left' }) {
  return (
    <section className={`group ${className}`}>
      {label && <span className={`group-label ${align === 'left' ? 'left' : ''}`}>{label}</span>}
      {children}
    </section>
  );
}

/* ───────── ile kafelków zmieści się w kontenerze ───────── */
function remPx(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

export interface GridFit {
  cols: number;
  rows: number;
  per: number;
  width: number;
  height: number;
}

/** Siatka bez przewijania: liczba kolumn i wierszy z rozmiaru kontenera (minW/minH/gap w rem). */
export function useFitGrid(
  ref: RefObject<HTMLElement | null>,
  opts: { minW: number; minH: number; gap: number; maxCols?: number; maxRows?: number },
): GridFit {
  const [fit, setFit] = useState<GridFit>({ cols: 1, rows: 1, per: 1, width: 0, height: 0 });
  const { minW, minH, gap, maxCols = 12, maxRows = 12 } = opts;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const r = remPx();
      const w = el.clientWidth;
      const h = el.clientHeight;
      const g = gap * r;
      const cols = Math.max(1, Math.min(maxCols, Math.floor((w + g) / (minW * r + g))));
      const rows = Math.max(1, Math.min(maxRows, Math.floor((h + g) / (minH * r + g))));
      setFit((p) => (p.cols === cols && p.rows === rows && p.width === w && p.height === h ? p : { cols, rows, per: cols * rows, width: w, height: h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, minW, minH, gap, maxCols, maxRows]);
  return fit;
}

/** Ile wierszy tekstu mieści się w kontenerze — do line-clamp pierwszego dziecka, gdy kontener rośnie z ekranem. */
export function useFitLines(ref: RefObject<HTMLElement | null>): number {
  const [lines, setLines] = useState(3);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const lh = parseFloat(getComputedStyle(el.firstElementChild ?? el).lineHeight) || remPx() * 1.35;
      const n = Math.max(1, Math.floor((el.clientHeight + 1) / lh));
      setLines((p) => (p === n ? p : n));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return lines;
}

export function chunk<T>(items: T[], per: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += Math.max(1, per)) out.push(items.slice(i, i + Math.max(1, per)));
  return out.length ? out : [[]];
}

/* ───────── stronicowanie z przeciąganiem ───────── */
function typingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

export function Pager({
  count,
  page,
  onPage,
  children,
  className = '',
  keys = true,
  label,
}: {
  count: number;
  page: number;
  onPage: (p: number) => void;
  children: (i: number) => ReactNode;
  className?: string;
  /** strzałki ←/→ na klawiaturze zmieniają stronę */
  keys?: boolean;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const st = useRef({ id: -1, x0: 0, y0: 0, t0: 0, dx: 0, horiz: false, decided: false });
  const pageRef = useRef(page);
  pageRef.current = page;
  const go = (p: number) => {
    const n = Math.max(0, Math.min(count - 1, p));
    if (n !== pageRef.current) onPage(n);
  };
  const goRef = useRef(go);
  goRef.current = go;

  useEffect(() => {
    if (page > count - 1) onPage(Math.max(0, count - 1));
  }, [count, page, onPage]);

  useEffect(() => {
    if (!keys) return;
    const onKey = (e: KeyboardEvent) => {
      if (typingTarget(e.target) || document.querySelector('.overlay')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') goRef.current(pageRef.current + 1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') goRef.current(pageRef.current - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [keys]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let acc = 0;
    let lock = 0;
    const onWheel = (e: WheelEvent) => {
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (count < 2) return;
      e.preventDefault();
      const now = performance.now();
      if (now < lock) return;
      acc += d;
      if (Math.abs(acc) > 60) {
        goRef.current(pageRef.current + (acc > 0 ? 1 : -1));
        acc = 0;
        lock = now + 480;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [count]);

  const onDown = (e: React.PointerEvent) => {
    if (count < 2 || (e.pointerType === 'mouse' && e.button !== 0)) return;
    st.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), dx: 0, horiz: false, decided: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const s = st.current;
    if (s.id !== e.pointerId) return;
    const mx = e.clientX - s.x0;
    const my = e.clientY - s.y0;
    if (!s.decided) {
      if (Math.abs(mx) < 7 && Math.abs(my) < 7) return;
      s.decided = true;
      s.horiz = Math.abs(mx) > Math.abs(my);
      if (!s.horiz) return;
      ref.current?.setPointerCapture(e.pointerId);
      setDragging(true);
    }
    if (!s.horiz) return;
    let d = mx;
    if ((pageRef.current === 0 && d > 0) || (pageRef.current === count - 1 && d < 0)) d *= 0.28;
    s.dx = d;
    setDx(d);
  };
  const onUp = (e: React.PointerEvent) => {
    const s = st.current;
    if (s.id !== e.pointerId) return;
    st.current.id = -1;
    if (!s.horiz) return;
    const w = ref.current?.clientWidth ?? 1;
    const v = s.dx / Math.max(1, performance.now() - s.t0);
    if (s.dx < -w * 0.16 || v < -0.45) goRef.current(pageRef.current + 1);
    else if (s.dx > w * 0.16 || v > 0.45) goRef.current(pageRef.current - 1);
    setDx(0);
    setDragging(false);
    // przeciągnięcie nie jest kliknięciem kafelka
    const stop = (ev: Event) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 60);
  };

  return (
    <div
      className={`pager ${className}`}
      ref={ref}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      aria-roledescription="karuzela"
      aria-label={label}
      // strony obok siebie poza polem widzenia to celowe ucinanie (test „bez przewijania”)
      data-fit="clip"
    >
      <div className={`pager-track ${dragging ? '' : 'anim'}`} style={{ transform: `translateX(calc(${-page * 100}% + ${dx}px))` }}>
        {Array.from({ length: count }, (_, i) => (
          <div className="pager-page" key={i} aria-hidden={i !== page} inert={i !== page ? true : undefined}>
            {children(i)}
          </div>
        ))}
      </div>
    </div>
  );
}

export function PagerNav({ count, page, onPage, className = '' }: { count: number; page: number; onPage: (p: number) => void; className?: string }) {
  if (count < 2) return <div className={`pager-nav ${className}`} aria-hidden="true" />;
  return (
    <div className={`pager-nav ${className}`}>
      <button className="icon-btn sm" onClick={() => onPage(page - 1)} disabled={page <= 0} aria-label="Poprzednia strona">
        <Icon name="back" />
      </button>
      {count <= 9 ? (
        <div className="pager-dots" role="tablist" aria-label="Strony">
          {Array.from({ length: count }, (_, i) => (
            <button key={i} role="tab" aria-selected={i === page} aria-label={`Strona ${i + 1}`} className={i === page ? 'on' : ''} onClick={() => onPage(i)} />
          ))}
        </div>
      ) : (
        <input
          type="range"
          className="pager-scrub"
          min={0}
          max={count - 1}
          step={1}
          value={page}
          onChange={(e) => onPage(Number(e.target.value))}
          aria-label="Strona"
          aria-valuetext={`Strona ${page + 1} z ${count}`}
        />
      )}
      <span className="pager-count">
        {page + 1}/{count}
      </span>
      <button className="icon-btn sm" onClick={() => onPage(page + 1)} disabled={page >= count - 1} aria-label="Następna strona">
        <Icon name="next" />
      </button>
    </div>
  );
}

/* ───────── okno dialogowe ───────── */
/** Otwarte okna — Esc zamyka tylko najwyższe. */
const sheetStack: symbol[] = [];

export function Sheet({
  title,
  onClose,
  children,
  className = '',
  fixed = false,
  dismissible = true,
  closeLabel = 'Zamknij',
}: {
  title?: ReactNode;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
  /** nad całą aplikacją (portal do body) zamiast nad rodzicem */
  fixed?: boolean;
  /** kliknięcie w tło zamyka */
  dismissible?: boolean;
  closeLabel?: string;
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const me = Symbol('sheet');
    sheetStack.push(me);
    const onKey = (e: KeyboardEvent) => {
      if (sheetStack[sheetStack.length - 1] !== me) return;
      if (e.key === 'Escape' && onCloseRef.current) {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    const prev = document.activeElement as HTMLElement | null;
    dialog.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('keydown', onKey, true);
      sheetStack.splice(sheetStack.indexOf(me), 1);
      prev?.focus?.({ preventScroll: true });
    };
  }, []);
  const node = (
    <div
      className={`overlay ${fixed ? 'fixed' : ''}`}
      onPointerDown={(e) => {
        if (dismissible && onClose && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`dialog ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title !== undefined ? titleId : undefined}
        tabIndex={-1}
        ref={dialog}
      >
        {title !== undefined && (
          <div className="win-bar">
            <span className="win-title" id={titleId}>
              {title}
            </span>
            {onClose && (
              <button className="icon-btn sm" onClick={onClose} aria-label={closeLabel} title={closeLabel}>
                <Icon name="close" />
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>
  );
  return fixed ? createPortal(node, document.body) : node;
}

/* ───────── pusty stan z maskotką ───────── */
export function Empty({ mood = 'sleep', title, children }: { mood?: Mood; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="empty">
      <Mascot mood={mood} className="empty-mascot" />
      <div>
        <h3>{title}</h3>
        {children && <div className="muted">{children}</div>}
      </div>
    </div>
  );
}
