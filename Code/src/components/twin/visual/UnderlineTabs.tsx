'use client';

/**
 * @file UnderlineTabs.tsx
 * @module components/twin/visual/UnderlineTabs
 *
 * The dashboard's tab strip: text tabs with a 2 px underline on the selected
 * one, the pattern enterprise products use for "details" panes.
 *
 * WHY NOT THE SHARED `Tabs`
 * -------------------------
 * The shared `Tabs` (components/ui/primitives.tsx) draws a sliding ink pill,
 * which belongs to the landing page's louder style. This component keeps its
 * exact ARIA contract so nothing else changes:
 *   - `role="tablist"` with `role="tab"` buttons and a roving tabindex,
 *   - tab `<idBase>-tab-<id>` controls panel `<idBase>-panel-<id>`,
 *   - ArrowLeft/ArrowRight move (wrapping), Home/End jump; the selection follows focus.
 */

import { useRef, type KeyboardEvent } from 'react';
import { cx } from '@/components/ui/primitives';

/** One tab: its id (also used in the element ids) and its visible label. */
export interface UnderlineTab<T extends string> {
  id: T;
  label: string;
}

/**
 * Accessible underline tabs. The caller renders the panels with ids
 * `<idBase>-panel-<id>` and `aria-labelledby="<idBase>-tab-<id>"`.
 */
export function UnderlineTabs<T extends string>({
  items,
  value,
  onChange,
  label,
  idBase,
}: {
  items: UnderlineTab<T>[];
  value: T;
  onChange: (id: T) => void;
  /** Accessible name of the tab list. */
  label: string;
  idBase: string;
}) {
  // One ref per tab button, so keyboard navigation can move focus.
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  /** WAI-ARIA tabs keyboard model: arrows wrap, Home/End jump to the ends. */
  const onKey = (e: KeyboardEvent, i: number) => {
    const last = items.length - 1;
    const next = e.key === 'ArrowRight' ? (i === last ? 0 : i + 1) : e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1) : e.key === 'Home' ? 0 : e.key === 'End' ? last : -1;
    if (next < 0) return; // any other key keeps its default behaviour
    e.preventDefault();
    onChange(items[next].id);
    refs.current[next]?.focus();
  };

  return (
    // Horizontal scroll (not wrap) on narrow screens keeps the underline aligned to the card edge.
    <div role="tablist" aria-label={label} className="-mb-px flex gap-6 overflow-x-auto">
      {items.map((item, i) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${idBase}-tab-${item.id}`}
            aria-selected={selected}
            aria-controls={`${idBase}-panel-${item.id}`}
            // Roving tabindex: only the selected tab is in the Tab order.
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={cx(
              // 48 px tall hit area; the 2 px bottom border is the underline.
              'h-12 shrink-0 whitespace-nowrap border-b-2 text-[14px] font-medium transition-colors duration-200 focus-visible:outline-offset-[-4px]',
              selected ? 'border-ink text-ink' : 'border-transparent text-muted hover:border-line-2 hover:text-ink',
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
