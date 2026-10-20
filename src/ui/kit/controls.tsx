import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../Icons';

/* ───────── pasek tytułowy ───────── */
export function TopBar({
  title,
  sub,
  onBack,
  backLabel = 'Wróć',
  children,
}: {
  title: ReactNode;
  sub?: ReactNode;
  onBack?: () => void;
  backLabel?: string;
  /** przyciski po prawej */
  children?: ReactNode;
}) {
  return (
    <header className="topbar">
      {onBack && (
        <button className="icon-btn" onClick={onBack} aria-label={backLabel} title={backLabel}>
          <Icon name="back" />
        </button>
      )}
      <div className="tb-title">
        <div className="tb-text">
          <h1>{title}</h1>
          {sub && <div className="sub">{sub}</div>}
        </div>
      </div>
      {children}
    </header>
  );
}

/* ───────── przełącznik segmentowy z przesuwanym wskaźnikiem ───────── */
export interface SegOption<T> {
  v: T;
  label: ReactNode;
  icon?: IconName;
  title?: string;
  disabled?: boolean;
}

export function Seg<T extends string | number | boolean>({
  value,
  options,
  onChange,
  disabled,
  size,
  full,
  vertical,
  label,
  className = '',
}: {
  value: T;
  options: SegOption<T>[];
  onChange: (v: T) => void;
  disabled?: boolean;
  size?: 'sm';
  full?: boolean;
  vertical?: boolean;
  label?: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [ready, setReady] = useState(false);
  const index = options.findIndex((o) => o.v === value);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const btn = el.querySelectorAll<HTMLElement>(':scope > button')[index];
      if (!btn) {
        setThumb(null);
        return;
      }
      const next = { x: btn.offsetLeft, y: btn.offsetTop, w: btn.offsetWidth, h: btn.offsetHeight };
      setThumb((p) => (p && p.x === next.x && p.y === next.y && p.w === next.w && p.h === next.h ? p : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [index, options.length]);

  useEffect(() => {
    if (thumb && !ready) {
      const t = requestAnimationFrame(() => setReady(true));
      return () => cancelAnimationFrame(t);
    }
  }, [thumb, ready]);

  const cls = ['seg', 'has-thumb', size ?? '', full ? 'full' : '', vertical ? 'vertical' : '', className].filter(Boolean).join(' ');
  return (
    <div className={cls} ref={ref} role="radiogroup" aria-label={label}>
      {thumb && (
        <span
          className="seg-thumb"
          style={{
            width: thumb.w,
            height: vertical ? thumb.h : undefined,
            bottom: vertical ? 'auto' : undefined,
            transform: vertical ? `translateY(${thumb.y}px)` : `translateX(${thumb.x}px)`,
            transition: ready ? undefined : 'none',
          }}
        />
      )}
      {options.map((o) => (
        <button
          key={String(o.v)}
          role="radio"
          aria-checked={o.v === value}
          className={o.v === value ? 'on' : ''}
          disabled={disabled || o.disabled}
          title={o.title}
          onClick={() => o.v !== value && onChange(o.v)}
        >
          {o.icon && <Icon name={o.icon} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ───────── krokomierz ───────── */
export function Stepper({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format = (v) => String(v),
  disabled,
  size,
  ariaLabel,
  className = '',
}: {
  label?: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  format?: (v: number) => ReactNode;
  disabled?: boolean;
  size?: 'sm';
  ariaLabel?: string;
  className?: string;
}) {
  const [dir, setDir] = useState<'up' | 'down' | null>(null);
  const timers = useRef<{ hold?: ReturnType<typeof setTimeout>; rep?: ReturnType<typeof setInterval>; repeated: boolean }>({ repeated: false });
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v / step) * step));
  const bump = (d: number) => {
    const next = clamp(valueRef.current + d * step);
    if (next === valueRef.current) return;
    valueRef.current = next;
    setDir(d > 0 ? 'up' : 'down');
    onChangeRef.current(next);
  };
  const stop = () => {
    clearTimeout(timers.current.hold);
    clearInterval(timers.current.rep);
  };
  useEffect(() => stop, []);

  const press = (d: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      timers.current.repeated = false;
      stop();
      timers.current.hold = setTimeout(() => {
        timers.current.repeated = true;
        bump(d);
        timers.current.rep = setInterval(() => bump(d), 75);
      }, 420);
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onClick: () => {
      if (timers.current.repeated) {
        timers.current.repeated = false;
        return;
      }
      bump(d);
    },
  });

  return (
    <div
      className={`stepper ${size ?? ''} ${disabled ? 'disabled' : ''} ${className}`}
      role="group"
      aria-label={ariaLabel}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
          e.preventDefault();
          bump(1);
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
          e.preventDefault();
          bump(-1);
        }
      }}
    >
      {label && <span className="stepper-label">{label}</span>}
      <button className="stepper-btn" disabled={disabled || value <= min} aria-label="Mniej" {...press(-1)}>
        <Icon name="triDown" />
      </button>
      <span className="stepper-value" aria-live="polite">
        <b key={value} className={dir ? `tick-${dir}` : ''}>
          {format(value)}
        </b>
      </span>
      <button className="stepper-btn" disabled={disabled || value >= max} aria-label="Więcej" {...press(1)}>
        <Icon name="triUp" />
      </button>
    </div>
  );
}

/* ───────── pole wyboru [X] ───────── */
export function Toggle({
  on,
  onChange,
  label,
  disabled,
  title,
  className = '',
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  disabled?: boolean;
  title?: string;
  className?: string;
}) {
  return (
    <button
      className={`tgl ${on ? 'on' : ''} ${className}`}
      role="switch"
      aria-checked={on}
      disabled={disabled}
      title={title}
      onClick={() => onChange(!on)}
    >
      <span className="tgl-text">{label}</span>
      <span className="tgl-box" aria-hidden="true" />
    </button>
  );
}

/** Przełącznik suwakowy (do wierszy ustawień). */
export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} />
  );
}

/* ───────── zakładki ───────── */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { v: T; label: ReactNode; icon?: IconName }[];
  value: T;
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button key={t.v} role="tab" aria-selected={t.v === value} className={t.v === value ? 'on' : ''} onClick={() => onChange(t.v)}>
          {t.icon && <Icon name={t.icon} />}
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  );
}

/* ───────── pokrętło ───────── */
const KNOB_SWEEP = 270;

export function Knob({
  value,
  min,
  max,
  step = 0.01,
  onChange,
  label,
  format = (v) => String(Math.round(v * 100)),
  disabled,
  className = '',
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  label: string;
  format?: (v: number) => ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const drag = useRef<{ y: number; v: number } | null>(null);
  const [active, setActive] = useState(false);
  const t = (value - min) / (max - min || 1);
  const angle = -KNOB_SWEEP / 2 + t * KNOB_SWEEP;
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v / step) * step));
  const set = (v: number) => {
    const n = clamp(v);
    if (Math.abs(n - value) > 1e-9) onChange(Number(n.toFixed(4)));
  };

  // łuk wartości
  const R = 40;
  const arc = (from: number, to: number) => {
    const a0 = ((from - 90) * Math.PI) / 180;
    const a1 = ((to - 90) * Math.PI) / 180;
    const large = to - from > 180 ? 1 : 0;
    return `M ${50 + R * Math.cos(a0)} ${50 + R * Math.sin(a0)} A ${R} ${R} 0 ${large} 1 ${50 + R * Math.cos(a1)} ${50 + R * Math.sin(a1)}`;
  };
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => -KNOB_SWEEP / 2 + k * KNOB_SWEEP);

  return (
    <div className={`knob ${active ? 'active' : ''} ${disabled ? 'disabled' : ''} ${className}`}>
      <div
        className="knob-dial"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onPointerDown={(e) => {
          if (disabled) return;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = { y: e.clientY, v: value };
          setActive(true);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const range = max - min;
          set(d.v + ((d.y - e.clientY) / 160) * range);
        }}
        onPointerUp={() => {
          drag.current = null;
          setActive(false);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setActive(false);
        }}
        onWheel={(e) => {
          if (disabled) return;
          set(value + (e.deltaY < 0 ? 1 : -1) * Math.max(step, (max - min) / 20));
        }}
        onKeyDown={(e) => {
          if (disabled) return;
          const big = (max - min) / 10;
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') set(value + Math.max(step, big / 2));
          else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') set(value - Math.max(step, big / 2));
          else return;
          e.preventDefault();
        }}
      >
        <svg viewBox="0 0 100 100" aria-hidden="true">
          {ticks.map((a) => {
            const r = ((a - 90) * Math.PI) / 180;
            return <line key={a} x1={50 + 44 * Math.cos(r)} y1={50 + 44 * Math.sin(r)} x2={50 + 50 * Math.cos(r)} y2={50 + 50 * Math.sin(r)} className="knob-tick" />;
          })}
          <path d={arc(-KNOB_SWEEP / 2, KNOB_SWEEP / 2)} className="knob-track" />
          {t > 0.005 && <path d={arc(-KNOB_SWEEP / 2, angle)} className="knob-fill" />}
          <circle cx="54" cy="54" r="27" className="knob-shadow" />
          <circle cx="50" cy="50" r="27" className="knob-cap" />
          <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: '50px 50px' }} className="knob-ptr">
            <line x1="50" y1="46" x2="50" y2="27" />
          </g>
        </svg>
      </div>
      <span className="knob-label">{label}</span>
      <span className="knob-value num">{format(value)}</span>
    </div>
  );
}
