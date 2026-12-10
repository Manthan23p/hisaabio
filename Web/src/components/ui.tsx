import { forwardRef, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { formatINR } from '../lib/money';
import { initials } from '../lib/names';
import type { User } from '../lib/types';

/* ----------------------------------------------------------------- Button */

type Variant = 'primary' | 'ghost' | 'soft' | 'danger' | 'danger-soft' | 'success' | 'default';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  loading?: boolean;
  icon?: ReactNode;
}

/** Button with a press ripple, spring scale on press and an inline loading spinner. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'default', size = 'md', block, loading, icon, className = '', children, disabled, onPointerDown, ...rest },
  ref,
) {
  const cls = ['btn', variant !== 'default' && `btn-${variant}`, size !== 'md' && `btn-${size}`, block && 'btn-block', className].filter(Boolean).join(' ');
  return (
    <button
      ref={ref}
      className={cls}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      onPointerDown={(e) => {
        spawnRipple(e);
        onPointerDown?.(e);
      }}
      {...rest}
    >
      {loading ? <span className="spinner" aria-hidden /> : icon}
      {children}
    </button>
  );
});

function spawnRipple(e: React.PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const r = el.getBoundingClientRect();
  const size = Math.max(r.width, r.height) * 2;
  const span = document.createElement('span');
  span.className = 'ripple';
  span.style.width = span.style.height = `${size}px`;
  span.style.left = `${e.clientX - r.left - size / 2}px`;
  span.style.top = `${e.clientY - r.top - size / 2}px`;
  el.appendChild(span);
  window.setTimeout(() => span.remove(), 600);
}

/* ----------------------------------------------------------------- Avatar */

const GRADIENTS = [
  ['#f472b6', '#db2777'],
  ['#38bdf8', '#0284c7'],
  ['#34d399', '#059669'],
  ['#fbbf24', '#d97706'],
  ['#a78bfa', '#7c3aed'],
  ['#fb923c', '#ea580c'],
  ['#2dd4bf', '#0d9488'],
  ['#f87171', '#dc2626'],
  ['#818cf8', '#4f46e5'],
  ['#a3e635', '#65a30d'],
];

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function avatarColors(user: Pick<User, 'id' | 'isDefault'>): [string, string] {
  if (user.isDefault) return ['#6366f1', '#7c3aed'];
  const g = GRADIENTS[hash(user.id) % GRADIENTS.length];
  return [g[0], g[1]];
}

export function Avatar({ user, size, title }: { user?: User; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'; title?: string }) {
  if (!user) return <span className={`avatar ${size ?? ''}`} style={{ background: '#9ca3af' }} aria-hidden>?</span>;
  const [a, b] = avatarColors(user);
  return (
    <span className={`avatar ${size && size !== 'md' ? size : ''}`} style={{ background: `linear-gradient(135deg, ${a}, ${b})` }} title={title ?? user.name} aria-hidden>
      {initials(user.name)}
    </span>
  );
}

export function AvatarStack({ users, max = 4 }: { users: (User | undefined)[]; max?: number }) {
  const shown = users.slice(0, max);
  const extra = users.length - shown.length;
  return (
    <span className="avatar-stack">
      {shown.map((u, i) => (
        <Avatar key={u?.id ?? i} user={u} size="xs" />
      ))}
      {extra > 0 && <span className="avatar xs more">+{extra}</span>}
    </span>
  );
}

/* ----------------------------------------------------------------- Amount */

/** Signed amount coloured green (receive) / red (owe) / neutral (zero). */
export function Money({ paise, signed, tone, className = '' }: { paise: number; signed?: boolean; tone?: 'auto' | 'none'; className?: string }) {
  const t = tone === 'none' ? '' : paise > 0 ? 'amt-pos' : paise < 0 ? 'amt-neg' : 'amt-zero';
  const text = signed && paise > 0 ? `+${formatINR(paise)}` : paise < 0 ? `−${formatINR(-paise)}` : formatINR(paise);
  return <span className={`num ${tone === 'auto' || signed ? t : ''} ${className}`}>{text}</span>;
}

/* ------------------------------------------------------------- Segmented */

export interface SegOption<T extends string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
}

/** Segmented control with an animated sliding thumb. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  block,
  label,
}: {
  options: SegOption<T>[];
  value: T;
  onChange: (v: T) => void;
  block?: boolean;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const measure = () => {
      const active = root.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
      if (active) setThumb({ x: active.offsetLeft, w: active.offsetWidth });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, [value, options.length]);
  return (
    <div ref={ref} className={`segmented ${block ? 'block' : ''}`} role="group" aria-label={label}>
      {thumb && <span className="thumb" style={{ width: thumb.w, transform: `translateX(${thumb.x}px)` }} />}
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------- Feedback bits */

export function EmptyState({ icon, title, children, actions }: { icon: ReactNode; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="empty">
      <div className="art">{icon}</div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

export function Skeleton({ w = '100%', h = 14, r, style }: { w?: number | string; h?: number | string; r?: number; style?: React.CSSProperties }) {
  return <div className="skel" style={{ width: w, height: h, borderRadius: r, ...style }} aria-hidden />;
}

/** Generic page skeleton shown while IndexedDB loads. */
export function PageSkeleton({ variant = 'dashboard' }: { variant?: 'dashboard' | 'list' | 'form' }) {
  return (
    <div className="page" aria-busy="true" aria-label="Loading">
      <div className="page-head">
        <div className="stack-sm" style={{ width: '100%', maxWidth: 320 }}>
          <Skeleton w="60%" h={28} />
          <Skeleton w="85%" h={14} />
        </div>
      </div>
      {variant === 'dashboard' && (
        <>
          <Skeleton h={190} r={22} />
          <div className="grid grid-stats mt-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="card stat">
                <Skeleton w={30} h={30} r={10} />
                <Skeleton w="70%" h={24} style={{ marginTop: 12 }} />
              </div>
            ))}
          </div>
          <Skeleton h={260} r={16} style={{ marginTop: 18 }} />
        </>
      )}
      {variant !== 'dashboard' && (
        <div className="card flush">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="list-item">
              <Skeleton w={40} h={40} r={12} />
              <div className="grow stack-sm">
                <Skeleton w={`${50 + ((i * 13) % 35)}%`} h={14} />
                <Skeleton w="35%" h={11} />
              </div>
              <Skeleton w={70} h={16} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Field({ label, htmlFor, error, help, children }: { label: ReactNode; htmlFor?: string; error?: string | null; help?: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? (
        <span className="error" role="alert">
          {error}
        </span>
      ) : help ? (
        <span className="help">{help}</span>
      ) : null}
    </div>
  );
}
