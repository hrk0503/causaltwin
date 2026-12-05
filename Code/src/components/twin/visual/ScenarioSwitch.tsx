'use client';

/**
 * @file ScenarioSwitch.tsx
 * @module components/twin/visual/ScenarioSwitch
 *
 * The toolbar's "system to diagnose" switcher: a segmented control whose
 * options carry a small duotone icon (a factory for the CNC line, a cloud for the
 * checkout API, a CSV file for your own data).
 *
 * WHY NOT THE SHARED `Segmented`
 * ------------------------------
 * `Segmented` in components/ui/primitives.tsx only takes text labels, and that
 * file is shared design-system code. This component reproduces its exact
 * behaviour and ARIA contract — a `role="radiogroup"` of `role="radio"` buttons,
 * roving tabindex, arrow keys move the selection, a white thumb that slides
 * under the chosen option — and adds the icon and a two-part label.
 *
 * SHORT VISIBLE LABELS
 * --------------------
 * Scenario names read "CNC Line 4 · spindle overheat". Only the first part is
 * painted (the page header shows the full description); the full name is the
 * button's accessible name, so a screen reader always hears it and the visible
 * text is always a prefix of it (WCAG 2.5.3, label in name).
 */

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from '@/components/ui/primitives';

export interface ScenarioOption<T extends string> {
  id: T;
  /** Full name; the part after " · " is hidden visually on narrower screens. */
  label: string;
  /** Small decorative icon shown before the label. */
  icon: ReactNode;
}

/**
 * Single-choice radio group styled as a pill toggle with a sliding thumb.
 *
 * @param label     Accessible name of the group.
 * @param onChange  Called with the chosen option's id (also on arrow keys).
 */
export function ScenarioSwitch<T extends string>({ items, value, onChange, label }: { items: ScenarioOption<T>[]; value: T; onChange: (id: T) => void; label: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const group = useRef<HTMLDivElement>(null);
  const selectedIndex = Math.max(
    0,
    items.findIndex((i) => i.id === value),
  );
  // A stable key for the option labels: re-measure when a label changes (e.g. an
  // uploaded file's name replaces "Your data"), not on every render.
  const labelsKey = items.map((i) => i.label).join('|');

  // Position of the sliding thumb, measured from the selected button. Null until
  // the first measurement; meanwhile the selected button paints its own background.
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = refs.current[selectedIndex];
      if (el) setPill({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    // Re-measure when the group resizes (fonts loading, breakpoint label changes).
    const ro = new ResizeObserver(measure);
    if (group.current) ro.observe(group.current);
    return () => ro.disconnect();
  }, [selectedIndex, labelsKey]);

  /** Arrow keys move the selection and focus, as in a native radio group. */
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
      {/* The white thumb glides to the chosen option (decorative). */}
      {pill && (
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-1 left-0 top-1 rounded-full bg-card shadow-[0_3px_10px_-3px_rgb(16_24_56/0.3)] transition-[transform,width] duration-300 ease-[var(--ease-out)]"
          style={{ width: pill.width, transform: `translateX(${pill.left}px)` }}
        />
      )}
      {items.map((item, i) => {
        const on = item.id === value;
        // "CNC Line 4 · spindle overheat" → the short visible name "CNC Line 4".
        const [short] = item.label.split(' · ');
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            // Explicit full name; the visible text is always a prefix of it (label in name).
            aria-label={item.label}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={cx(
              // Tighter on phones so all three options fit a 375 px screen without scrolling.
              'relative z-10 inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[13px] font-medium transition-colors duration-200 sm:px-3 sm:text-[14px]',
              on ? cx('text-ink', !pill && 'bg-card shadow-sm') : 'text-muted hover:text-ink',
            )}
          >
            {/* The icon takes the evidence colour when its system is the one shown. */}
            <span aria-hidden className={cx('flex transition-colors duration-200 [&>svg]:h-3.5 [&>svg]:w-3.5 sm:[&>svg]:h-4 sm:[&>svg]:w-4', on ? 'text-signal' : 'text-stone')}>
              {item.icon}
            </span>
            <span className="max-w-[22ch] truncate">{short}</span>
          </button>
        );
      })}
    </div>
  );
}
