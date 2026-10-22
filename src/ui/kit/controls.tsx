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

/** Przełącznik suwakowy (do wierszy ustawień): dioda i suwak z radełkiem w szczelinie z nadrukiem 0 / I. */
export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}>
      <span className="sw-led" aria-hidden="true" />
      <span className="sw-slot" aria-hidden="true">
        <span className="sw-cap" />
      </span>
    </button>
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
const KNOB_LEDS = 15;
const KNOB_RIDGES = 32;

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

  const polar = (deg: number, r: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return [Math.round((50 + r * Math.cos(a)) * 100) / 100, Math.round((50 + r * Math.sin(a)) * 100) / 100];
  };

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
          {Array.from({ length: KNOB_LEDS }, (_, i) => {
            const k = i / (KNOB_LEDS - 1);
            const [cx, cy] = polar(-KNOB_SWEEP / 2 + k * KNOB_SWEEP, 46);
            return <circle key={i} cx={cx} cy={cy} r="3.3" className={`knob-led ${t > 0.001 && k <= t + 1e-6 ? 'on' : ''}`} />;
          })}
          <circle cx="50" cy="54" r="34" className="knob-shadow" />
          <circle cx="50" cy="50" r="34" className="knob-skirt" />
          <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: '50px 50px' }} className="knob-rot">
            {Array.from({ length: KNOB_RIDGES }, (_, i) => {
              const deg = (360 / KNOB_RIDGES) * i;
              const [x1, y1] = polar(deg, 29);
              const [x2, y2] = polar(deg, 33);
              return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className="knob-ridge" />;
            })}
            <circle cx="50" cy="50" r="26" className="knob-cap" />
            <circle cx="50" cy="50" r="19" className="knob-face" />
            <line x1="50" y1="40" x2="50" y2="26" className="knob-ptr" />
          </g>
        </svg>
      </div>
      <span className="knob-label">{label}</span>
      <span className="knob-value num">{format(value)}</span>
    </div>
  );
}
