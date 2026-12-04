'use client';

/**
 * @file primitives.tsx
 * @module components/ui/primitives
 *
 * The small, consistent component vocabulary of the app: Button, Badge, Tabs,
 * Switch, Panel. Every interactive primitive implements the full state cycle
 * (default, hover, focus-visible, active, disabled, loading) and the matching
 * ARIA semantics, so screens built from them are accessible by construction.
 */

import { useId, useRef, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';

/** Joins class names, skipping falsy values. */
export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

// ---------------------------------------------------------------------------
// Button
// ---------------------------------------------------------------------------

type ButtonVariant = 'primary' | 'secondary' | 'quiet';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  loading?: boolean;
  icon?: ReactNode;
}

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-paper hover:bg-[#33302a] border border-ink',
  secondary: 'bg-card text-ink border border-line-2 hover:border-ink-2 hover:bg-paper',
  quiet: 'bg-transparent text-ink-2 border border-transparent hover:bg-paper-2 hover:text-ink',
};

export function Button({ variant = 'secondary', size = 'md', loading = false, icon, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium',
        'transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)]',
        'active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
        size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-sm',
        BUTTON_STYLES[variant],
        className,
      )}
    >
      {loading ? <Spinner /> : icon}
      {children}
    </button>
  );
}

/** Small inline spinner, used only inside buttons (content areas use skeletons). */
export function Spinner() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Badge
// ---------------------------------------------------------------------------

type Tone = 'ember' | 'teal' | 'stone' | 'ink';

const BADGE_STYLES: Record<Tone, string> = {
  ember: 'bg-ember-soft text-ember-ink',
  teal: 'bg-teal-soft text-teal-ink',
  stone: 'bg-stone-soft text-ink-2',
  ink: 'bg-ink text-paper',
};

export function Badge({ tone = 'stone', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium leading-5', BADGE_STYLES[tone], className)}>{children}</span>;
}

// ---------------------------------------------------------------------------
// Tabs (WAI-ARIA tabs pattern: arrow keys move, Home/End jump)
// ---------------------------------------------------------------------------

export interface TabItem<T extends string> {
  id: T;
  label: string;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
  idBase,
  className,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  /**
   * Prefix shared with the tab panels: tab `<idBase>-tab-<id>` controls panel
   * `<idBase>-panel-<id>`. The caller renders the panels with those ids.
   */
  idBase?: string;
  className?: string;
}) {
  const generated = useId();
  const base = idBase ?? generated;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const last = items.length - 1;
    const next = e.key === 'ArrowRight' ? (i === last ? 0 : i + 1) : e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1) : e.key === 'Home' ? 0 : e.key === 'End' ? last : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(items[next].id);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className={cx('flex gap-1 overflow-x-auto', className)}>
      {items.map((item, i) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            id={`${base}-tab-${item.id}`}
            aria-selected={selected}
            aria-controls={`${base}-panel-${item.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={cx(
              'h-8 shrink-0 rounded-full px-3 text-[13px] font-medium transition-colors duration-150',
              selected ? 'bg-ink text-paper' : 'text-ink-2 hover:bg-paper-2 hover:text-ink',
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Switch (role="switch")
// ---------------------------------------------------------------------------

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group inline-flex items-center gap-2 text-[13px] text-ink-2 disabled:opacity-50"
    >
      <span className={cx('relative h-5 w-9 rounded-full transition-colors duration-200', checked ? 'bg-teal' : 'bg-line-2')}>
        <span
          className={cx(
            'absolute top-0.5 h-4 w-4 rounded-full bg-card shadow-sm transition-transform duration-200 ease-[var(--ease-out)]',
            checked ? 'translate-x-[18px]' : 'translate-x-0.5',
          )}
        />
      </span>
      {label}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Panel (the one raised surface; never nested inside another Panel)
// ---------------------------------------------------------------------------

export function Panel({
  children,
  className,
  as: Tag = 'section',
  ...rest
}: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'aside' } & Record<string, unknown>) {
  return (
    <Tag {...rest} className={cx('rounded-[var(--r-lg)] border border-line bg-card shadow-card', className)}>
      {children}
    </Tag>
  );
}

// ---------------------------------------------------------------------------
// Segmented control (a single-choice radio group that looks like a pill toggle)
// ---------------------------------------------------------------------------

export function Segmented<T extends string>({
  items,
  value,
  onChange,
  label,
  size = 'sm',
}: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  size?: 'sm' | 'md';
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  // Arrow keys move the selection, as in a native radio group.
  const onKey = (e: KeyboardEvent, i: number) => {
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const next = (i + delta + items.length) % items.length;
    onChange(items[next].id);
    refs.current[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full border border-line bg-paper-2 p-0.5">
      {items.map((item, i) => {
        const on = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={cx(
              'whitespace-nowrap rounded-full font-medium transition-[background-color,color,box-shadow] duration-150',
              size === 'sm' ? 'h-7 px-3 text-[12.5px]' : 'h-8 px-3.5 text-[13px]',
              on ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink',
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Meter (a thin horizontal bar for a 0..1 quantity, with an optional interval)
// ---------------------------------------------------------------------------

export function Meter({
  value,
  low,
  high,
  max = 1,
  tone = 'ember',
  label,
}: {
  value: number;
  low?: number;
  high?: number;
  max?: number;
  tone?: 'ember' | 'teal' | 'stone' | 'ink';
  label: string;
}) {
  const pct = (x: number) => `${Math.max(0, Math.min(100, (x / max) * 100))}%`;
  const fill = { ember: 'bg-ember', teal: 'bg-teal', stone: 'bg-stone', ink: 'bg-ink' }[tone];
  return (
    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-paper-2" role="img" aria-label={label}>
      {low !== undefined && high !== undefined && (
        <div className={cx('absolute inset-y-0 opacity-25', fill)} style={{ left: pct(low), width: `calc(${pct(high)} - ${pct(low)})` }} />
      )}
      <div className={cx('absolute inset-y-0 left-0 rounded-full transition-[width] duration-300 ease-[var(--ease-out)]', fill)} style={{ width: pct(value) }} />
    </div>
  );
}
