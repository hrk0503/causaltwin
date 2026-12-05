'use client';

/**
 * @file primitives.tsx
 * @module components/ui/primitives
 *
 * The small, consistent component vocabulary of the app: Button, Badge, Tabs,
 * Switch, Panel, Segmented, Meter (and the Modal in ./Modal.tsx). Every interactive primitive implements the full state cycle
 * (default, hover, focus-visible, active, disabled, loading) and the matching
 * ARIA semantics, so screens built from them are accessible by construction.
 */

import { useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';

/** Joins class names, skipping falsy values. */
export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

// ---------------------------------------------------------------------------
// Button
// ---------------------------------------------------------------------------

/**
 * primary   = solid ink pill, the one main action on a surface
 * brand     = violet→blue gradient, reserved for the AI copilot
 * secondary = white pill with an outline
 * quiet     = text-only until hovered
 */
type ButtonVariant = 'primary' | 'brand' | 'secondary' | 'quiet';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  loading?: boolean;
  icon?: ReactNode;
}

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-white border border-ink hover:bg-[#1d2440] hover:-translate-y-px hover:shadow-[0_8px_20px_-8px_rgb(11_16_32/0.6)]',
  brand: 'bg-brand text-white border border-transparent hover:-translate-y-px hover:shadow-glow',
  secondary: 'bg-card text-ink border border-line-2 hover:border-ink-2 hover:-translate-y-px hover:shadow-card',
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
        // focus-visible:rounded-full! keeps the pill shape when focused: the global :focus-visible
        // rule (unlayered, so it beats utilities) would otherwise square the corners to 6px.
        'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium focus-visible:rounded-full!',
        'transition-[background-color,border-color,color,transform,box-shadow] duration-200 ease-[var(--ease-out)]',
        'active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
        size === 'sm' ? 'h-9 px-3.5 text-[13.5px]' : 'h-11 px-5 text-[15px]',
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

/** Badge tones follow the colour meanings in globals.css (cause, fix, decoy, evidence, AI, neutral). */
type Tone = 'ember' | 'teal' | 'caution' | 'signal' | 'violet' | 'stone' | 'ink';

const BADGE_STYLES: Record<Tone, string> = {
  ember: 'bg-ember-soft text-ember-ink',
  teal: 'bg-teal-soft text-teal-ink',
  caution: 'bg-caution-soft text-caution',
  signal: 'bg-signal-soft text-signal',
  violet: 'bg-violet-soft text-violet-ink',
  stone: 'bg-stone-soft text-ink-2',
  ink: 'bg-ink text-white',
};

export function Badge({ tone = 'stone', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold leading-5', BADGE_STYLES[tone], className)}>{children}</span>;
}

// ---------------------------------------------------------------------------
// Sliding indicator (shared by Tabs and Segmented)
// ---------------------------------------------------------------------------

/**
 * Measures the selected item and returns the style for a pill that slides under
 * it. Re-measures when the container resizes (fonts loading, window changes),
 * so the pill never drifts from its label. Before the first measurement the
 * pill is hidden, and the selected item paints its own background instead.
 */
function useSlidingPill(selectedIndex: number, refs: React.RefObject<(HTMLButtonElement | null)[]>, container: React.RefObject<HTMLDivElement | null>) {
  const [box, setBox] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = refs.current?.[selectedIndex];
      if (el) setBox({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (container.current) ro.observe(container.current);
    return () => ro.disconnect();
  }, [selectedIndex, refs, container]);
  return box;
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
  const list = useRef<HTMLDivElement>(null);
  const selectedIndex = Math.max(
    0,
    items.findIndex((i) => i.id === value),
  );
  const pill = useSlidingPill(selectedIndex, refs, list);
  const onKey = (e: KeyboardEvent, i: number) => {
    const last = items.length - 1;
    const next = e.key === 'ArrowRight' ? (i === last ? 0 : i + 1) : e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1) : e.key === 'Home' ? 0 : e.key === 'End' ? last : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(items[next].id);
    refs.current[next]?.focus();
  };
  return (
    <div ref={list} role="tablist" aria-label={label} className={cx('relative flex gap-1 overflow-x-auto', className)}>
      {/* The ink pill glides to the selected tab (decorative). */}
      {pill && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-ink shadow-[0_6px_16px_-8px_rgb(11_16_32/0.7)] transition-[transform,width] duration-300 ease-[var(--ease-out)]"
          style={{ width: pill.width, transform: `translateX(${pill.left}px)` }}
        />
      )}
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
              // Focus ring drawn INSIDE the pill (negative offset): the tab list scrolls horizontally,
              // and an outside ring would be clipped by its overflow. Rounded to match the pill.
              'relative z-10 h-9 shrink-0 rounded-full px-3.5 text-[13.5px] font-semibold transition-colors duration-200 focus-visible:rounded-full! focus-visible:outline-offset-[-2px]!',
              selected ? cx('text-white', !pill && 'bg-ink') : 'text-ink-2 hover:bg-paper-2 hover:text-ink',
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

/*
 * Switch geometry, in px. The knob sits inside the track with the same inset on
 * every side in BOTH states, and travels exactly track − knob − 2 × inset, so it
 * can never poke out of the track (the old version could).
 */
const SWITCH_TRACK_W = 40;
const SWITCH_TRACK_H = 24;
const SWITCH_INSET = 3;
/** Knob diameter: the track height minus the inset above and below. */
const SWITCH_KNOB = SWITCH_TRACK_H - 2 * SWITCH_INSET;
/** Distance from the OFF position (left) to the ON position (right). */
const SWITCH_TRAVEL = SWITCH_TRACK_W - SWITCH_KNOB - 2 * SWITCH_INSET;

/**
 * An on/off switch. The whole control (track + label) is one native <button>
 * with role="switch", so a click on the label toggles it, Space and Enter work
 * from the keyboard, and screen readers announce "switch, on/off".
 *
 *   off: grey track, white knob on the left
 *   on:  green (teal-fill) track, white knob on the right with a small check
 *        (so the state is not shown by colour alone, WCAG 1.4.1)
 */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      // The focus ring is drawn on the track (below), not around the label text. `!` because the
      // global :focus-visible outline in globals.css is unlayered and would otherwise win.
      className="group inline-flex min-h-[28px] items-center gap-2.5 rounded-full text-[13px] font-medium text-ink-2 transition-colors focus-visible:outline-none! hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
    >
      {/* Track: grey when off, teal when on. Fixed size, never shrinks in a tight toolbar. */}
      <span
        aria-hidden
        className={cx(
          'relative shrink-0 rounded-full transition-colors duration-200 ease-[var(--ease-out)] motion-reduce:transition-none',
          'group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-violet group-focus-visible:outline-solid',
          checked ? 'bg-teal-fill' : 'bg-stone group-hover:bg-muted',
        )}
        style={{ width: SWITCH_TRACK_W, height: SWITCH_TRACK_H }}
      >
        {/* Knob: pinned at the inset from the top-left, slid right by exactly SWITCH_TRAVEL when on. */}
        <span
          className="absolute flex items-center justify-center rounded-full bg-white text-teal shadow-[0_1px_3px_rgb(16_24_56/0.3)] transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none"
          style={{
            top: SWITCH_INSET,
            left: SWITCH_INSET,
            width: SWITCH_KNOB,
            height: SWITCH_KNOB,
            transform: `translateX(${checked ? SWITCH_TRAVEL : 0}px)`,
          }}
        >
          {/* The check fades in with the ON state (drawn inline: no icon dependency in primitives). */}
          <svg viewBox="0 0 12 12" width="10" height="10" className={cx('transition-opacity duration-200 motion-reduce:transition-none', checked ? 'opacity-100' : 'opacity-0')}>
            <path d="M2.5 6.2 5 8.6 9.5 3.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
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
    <Tag {...rest} className={cx('rounded-[var(--r-lg)] border border-line/80 bg-card shadow-card', className)}>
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
  const group = useRef<HTMLDivElement>(null);
  const pill = useSlidingPill(
    Math.max(
      0,
      items.findIndex((i) => i.id === value),
    ),
    refs,
    group,
  );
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
    <div ref={group} role="radiogroup" aria-label={label} className="relative inline-flex rounded-full border border-line bg-paper-2 p-1">
      {/* The white thumb slides to the chosen option (decorative). */}
      {pill && (
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-1 left-0 top-1 rounded-full bg-card shadow-[0_2px_8px_-2px_rgb(16_24_56/0.25)] transition-[transform,width] duration-300 ease-[var(--ease-out)]"
          style={{ width: pill.width, transform: `translateX(${pill.left}px)` }}
        />
      )}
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
              // Pill-shaped focus ring, drawn inside so it does not collide with the neighbouring option.
              'relative z-10 whitespace-nowrap rounded-full font-semibold transition-colors duration-200 focus-visible:rounded-full! focus-visible:outline-offset-[-2px]!',
              size === 'sm' ? 'h-7 px-3 text-[12.5px]' : 'h-8 px-3.5 text-[13.5px]',
              on ? cx('text-ink', !pill && 'bg-card shadow-sm') : 'text-muted hover:text-ink',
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
  tone?: 'ember' | 'teal' | 'stone' | 'ink' | 'signal' | 'violet';
  label: string;
}) {
  const pct = (x: number) => `${Math.max(0, Math.min(100, (x / max) * 100))}%`;
  // Vivid fills: a bar is a shape, not text, so it uses the -fill strength of each hue.
  const fill = { ember: 'bg-ember-fill', teal: 'bg-teal-fill', stone: 'bg-stone', ink: 'bg-ink', signal: 'bg-signal-fill', violet: 'bg-violet-fill' }[tone];
  return (
    <div className="relative h-2 w-full overflow-hidden rounded-full bg-paper-2" role="img" aria-label={label}>
      {low !== undefined && high !== undefined && (
        <div className={cx('absolute inset-y-0 opacity-25', fill)} style={{ left: pct(low), width: `calc(${pct(high)} - ${pct(low)})` }} />
      )}
      <div className={cx('absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 ease-[var(--ease-out)]', fill)} style={{ width: pct(value) }} />
    </div>
  );
}
