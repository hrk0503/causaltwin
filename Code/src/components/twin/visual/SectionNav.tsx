'use client';

/**
 * @file SectionNav.tsx
 * @module components/twin/visual/SectionNav
 *
 * The workspace's section navigation, in two shapes that share one list:
 *   - `SectionNav`: the sticky left panel on wide screens (≥ 1280 px). The top
 *     bar's menu button folds it into an icon-only rail and back (the column width
 *     animates in TwinApp; labels slide and fade here, and become tooltips);
 *   - `SectionDrawer`: the same list in a slide-in panel from the left, opened
 *     by the menu button on narrower screens where there is no room for a panel.
 *
 * SCROLL-SPY (which entry is highlighted)
 * ---------------------------------------
 * The first version asked an IntersectionObserver for "the first section inside
 * the top half of the screen". That misread the end of the page: with the short
 * "Limits" card on screen, the taller "Ask the twin" card above it still touched
 * the band, so "Ask the twin" stayed highlighted even after a click on "Limits".
 * The rules now, read on every scroll frame:
 *   1. The current section is the LAST one whose top has passed a reading line
 *      (30 % down the screen, never above the sticky bar): the one being read.
 *   2. Near the end of the page the short last sections can never scroll up to
 *      that line, so over the last stretch of scrolling the line slides down to
 *      the bottom of the screen. Each late section then gets its turn, in
 *      proportion to its height. (The first version simply let the last section
 *      on screen win at the very bottom: "Ask the twin" was then never lit, the
 *      highlight jumped from Timeline straight to Limits; found 5 Dec by the QA pass.)
 *   3. A click on an entry pins it until the reader scrolls by themselves (wheel,
 *      touch or keys), so the entry they chose is the one that lights up, even
 *      when two sections share a row (the graph and the details sit side by side)
 *      or the page cannot scroll far enough to bring the section to the line.
 *      A `#section` in the address bar on load counts as such a click, and so
 *      does the guided tour moving to a section (the `SECTION_FOCUS_EVENT`).
 *
 * It only toggles a class and `aria-current`, nothing moves, so reduced motion
 * needs nothing extra.
 */

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { X } from '@phosphor-icons/react';
import { cx } from '@/components/ui/primitives';

/** One navigation entry: the id of the section it points at, its label and icon. */
export interface SectionLink {
  id: string;
  label: string;
  icon: ReactNode;
}

/** Height of the sticky top bar in CSS px: the reading line never sits above it. */
const TOP_BAR = 72;

/** How long after a click scroll-like events are treated as momentum, not the reader (ms). */
const PIN_GRACE_MS = 1200;

/**
 * Briefly rings the card a link jumped to. The graph and the details sit side by
 * side, so "Causal graph" and "Details" scroll to the same place; the ring shows
 * which of the two the reader asked for. Pure CSS (`[data-flash]` in globals.css),
 * off under reduced motion apart from a static ring.
 */
function flashTarget(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.removeAttribute('data-flash');
  // Force a style flush so re-clicking the same entry restarts the animation.
  void el.offsetWidth;
  el.setAttribute('data-flash', '');
  window.setTimeout(() => el.removeAttribute('data-flash'), 1600);
}

/**
 * Window event that pins a section as if its entry had been clicked, without the
 * flash ring. The guided tour sends it (detail: the section id) when it moves to
 * a step, so the panel names the part of the page the tour is showing.
 */
export const SECTION_FOCUS_EVENT = 'ct:section-focus';

/** Events that mean "the reader is scrolling by themselves" (they release a pin). */
const USER_SCROLL_EVENTS = ['wheel', 'touchstart', 'keydown'] as const;

/**
 * Tracks which section is being read (rules in the file header).
 *
 * @param ids - Section element ids, in page order.
 * @returns The current section's id, and `pin(id)` for clicks on an entry.
 */
function useActiveSection(ids: string[]) {
  const [active, setActive] = useState(ids[0] ?? '');
  // A pinned id (from a click or the URL hash) wins until the reader scrolls themselves.
  const pinned = useRef<string | null>(null);
  // When the pin was set. Trackpads keep sending wheel events ("momentum") for a
  // moment after a click; those are not the reader taking over, so they are ignored
  // for PIN_GRACE_MS (found 5 Dec: a trackpad click on "Details" fell back to
  // "Causal graph", the card sharing its row, because momentum released the pin).
  const pinnedAt = useRef(0);
  // Stable key so the listeners re-subscribe only when the set of sections changes.
  const key = ids.join('|');

  useEffect(() => {
    const list = key.split('|');
    let frame = 0;

    const compute = () => {
      frame = 0;
      if (pinned.current) {
        setActive(pinned.current);
        return;
      }
      const base = Math.max(TOP_BAR + 24, window.innerHeight * 0.3);
      // Rule 2: over the last `slide` px of scrolling the line moves from `base`
      // down to the bottom edge of the screen, reaching it exactly at the end.
      const slide = window.innerHeight - base;
      const left = Math.max(0, document.documentElement.scrollHeight - window.innerHeight - window.scrollY);
      const line = left >= slide ? base : base + (slide - left);
      let current = list[0] ?? '';
      let currentTop = Number.NEGATIVE_INFINITY;
      for (const id of list) {
        const el = document.getElementById(id);
        if (!el) continue;
        const top = el.getBoundingClientRect().top;
        // Sections side by side in one row (graph + details) share a top: the first
        // of the row (the one on the left) stays current until a lower row arrives.
        if (Math.abs(top - currentTop) < 8) continue;
        if (top <= line) {
          current = id;
          currentTop = top;
        }
      }
      setActive(current);
    };
    // One read per frame, however many scroll events arrive.
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(compute);
    };
    // The reader took over the scrolling: forget the pin and follow the page again.
    const release = (e: Event) => {
      if (e.type === 'keydown' && !['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes((e as KeyboardEvent).key)) return;
      if (performance.now() - pinnedAt.current < PIN_GRACE_MS) return;
      if (pinned.current) {
        pinned.current = null;
        schedule();
      }
    };

    // Deep links (`/twin#limits`): the sections only exist once the analysis has
    // rendered, which is after the browser's own jump-to-hash has given up. So go
    // there now, and pin the entry (rule 3) so it is the one lit.
    // The cards above it still grow for a moment as they animate in, so the jump is
    // repeated until the page settles, and stops as soon as the reader scrolls.
    const fromHash = decodeURIComponent(window.location.hash.slice(1));
    const jumps: number[] = [];
    if (list.includes(fromHash)) {
      pinned.current = fromHash;
      pinnedAt.current = performance.now();
      const jump = () => {
        if (pinned.current === fromHash) document.getElementById(fromHash)?.scrollIntoView({ block: 'start' });
      };
      for (const ms of [0, 250, 700, 1400]) jumps.push(window.setTimeout(jump, ms));
    }

    // Rule 3 for the guided tour: it says which section it is showing.
    const onFocus = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (!list.includes(id)) return;
      pinned.current = id;
      pinnedAt.current = performance.now();
      setActive(id);
    };

    window.addEventListener(SECTION_FOCUS_EVENT, onFocus);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    for (const type of USER_SCROLL_EVENTS) window.addEventListener(type, release, { passive: true });
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      for (const t of jumps) window.clearTimeout(t);
      window.removeEventListener(SECTION_FOCUS_EVENT, onFocus);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      for (const type of USER_SCROLL_EVENTS) window.removeEventListener(type, release);
    };
  }, [key]);

  /** Lights an entry straight away (on click) and holds it until the reader scrolls. */
  const pin = (id: string) => {
    pinned.current = id;
    pinnedAt.current = performance.now();
    setActive(id);
    flashTarget(id);
  };

  return { active, pin };
}

/** The list itself, shared by the panel and the drawer. */
function SectionList({
  links,
  active,
  onPick,
  collapsed = false,
}: {
  links: SectionLink[];
  active: string;
  onPick: (id: string, e: MouseEvent<HTMLAnchorElement>) => void;
  /** Icon-only rail: labels slide away but stay readable to screen readers, and show as tooltips. */
  collapsed?: boolean;
}) {
  return (
    <ul className="space-y-0.5">
      {links.map((l) => {
        const on = l.id === active;
        return (
          <li key={l.id}>
            <a
              href={`#${l.id}`}
              onClick={(e) => onPick(l.id, e)}
              // The current section is announced as such by screen readers.
              aria-current={on ? 'location' : undefined}
              // In the icon-only rail the label is hidden visually, so it becomes the tooltip.
              title={collapsed ? l.label : undefined}
              className={cx(
                'flex h-9 items-center overflow-hidden rounded-[8px] px-3 text-[14px] font-medium whitespace-nowrap no-underline transition-colors duration-150',
                on ? 'bg-card text-ink shadow-[0_1px_2px_rgb(16_24_56/0.06)] ring-1 ring-line' : 'text-ink-2 hover:bg-paper-2 hover:text-ink',
              )}
            >
              {/* Icon takes the evidence blue when its section is current. */}
              <span aria-hidden className={cx('flex shrink-0', on ? 'text-signal' : 'text-muted')}>
                {l.icon}
              </span>
              {/* The label slides and fades with the rail (the width animation lives on the column). */}
              <span className={cx('ct-rail-label ml-2.5', collapsed && 'ct-rail-label--hidden')}>{l.label}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** The sticky left panel (wide screens). Plain anchors, so the browser's own scrolling, focus and history apply. */
export function SectionNav({ links, label, id, collapsed = false }: { links: SectionLink[]; label: string; id?: string; collapsed?: boolean }) {
  const { active, pin } = useActiveSection(links.map((l) => l.id));
  return (
    <nav id={id} aria-label={label}>
      {/* The heading folds away with the labels; a hairline keeps the rail's rhythm. */}
      <p className={cx('ct-rail-label h-6 px-3 text-[12px] font-medium whitespace-nowrap text-muted', collapsed && 'ct-rail-label--hidden')}>On this page</p>
      <SectionList links={links} active={active} onPick={(picked) => pin(picked)} collapsed={collapsed} />
    </nav>
  );
}

/**
 * The same list as a slide-in panel from the left (narrow screens).
 *
 * Built on the native `<dialog>` in modal mode, which gives us for free: focus
 * moved inside and kept there, Escape to close, the rest of the page made inert,
 * and focus returned to the menu button on close. A click on the dimmed backdrop
 * closes it too; picking a section closes it and lets the link scroll the page.
 */
export function SectionDrawer({ open, onClose, links, label, id }: { open: boolean; onClose: () => void; links: SectionLink[]; label: string; id?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { active, pin } = useActiveSection(links.map((l) => l.id));

  // Mirror the `open` prop onto the native dialog.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      id={id}
      aria-label={label}
      // Escape, a pick or a backdrop click all end here, keeping React's state in step.
      onClose={onClose}
      // The backdrop is the dialog element itself outside the panel: a click that lands on it closes.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-0 h-dvh max-h-none w-[min(300px,86vw)] max-w-none border-r border-line bg-paper p-0 shadow-[0_24px_48px_rgb(16_24_56/0.18)] backdrop:bg-[rgb(16_24_56/0.28)] backdrop:backdrop-blur-[3px] open:animate-[ct-drawer-in_220ms_cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:open:animate-none"
    >
      <div className="flex h-14 items-center justify-between border-b border-line px-4">
        <p className="font-display text-[15px] text-ink">On this page</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sections"
          className="flex size-9 items-center justify-center rounded-[8px] text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink"
        >
          <X size={18} weight="bold" aria-hidden />
        </button>
      </div>
      <nav aria-label={label} className="p-3">
        <SectionList
          links={links}
          active={active}
          onPick={(picked, e) => {
            // Closing the drawer hands focus back to the menu button, which cuts a
            // smooth scroll short (it stopped a section early on phones). So the
            // link's own jump is replaced: close first, then scroll on the next frame
            // and record the section in the address bar, as the link would have.
            e.preventDefault();
            pin(picked);
            ref.current?.close();
            requestAnimationFrame(() => {
              document.getElementById(picked)?.scrollIntoView({ block: 'start' });
              window.history.pushState(null, '', `#${picked}`);
            });
          }}
        />
      </nav>
    </dialog>
  );
}
