'use client';

/**
 * @file Modal.tsx
 * @module components/ui/Modal
 *
 * The app's one modal dialog primitive: a card centred over a dimmed, blurred
 * page (a bottom sheet on phones). Used for the "own Anthropic key" form and the
 * report export picker.
 *
 * WHAT IT GUARANTEES
 * ------------------
 *   - Rendered into <body> through a portal, so no parent's overflow, transform
 *     or z-index can clip it.
 *   - role="dialog" + aria-modal="true", labelled by its title and described by
 *     its description (ids generated with useId, unique per instance).
 *   - Focus: moves into the dialog on open (the first text field, else the first
 *     focusable control, else the card), is trapped inside while it is open
 *     (Tab and Shift+Tab wrap), and returns to the element that opened it.
 *   - The rest of the page is `inert` while it is open: not clickable, not
 *     focusable, hidden from assistive technology.
 *   - Escape, the close button and a click on the backdrop all close it.
 *   - The page behind does not scroll (body scroll lock, with the scrollbar's
 *     width compensated so the layout does not jump).
 *   - Motion: fade + scale (slide up on phones), defined in Modal.module.css;
 *     instant under prefers-reduced-motion.
 *   - Typography: when it is opened from inside the dashboard (`.dash`), the
 *     portal carries the same scope, so headings and numbers match the page.
 */

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from '@phosphor-icons/react';
import { cx } from './primitives';
import styles from './Modal.module.css';

/** How long the exit transition runs before the dialog unmounts (matches Modal.module.css). */
const EXIT_MS = 220;

/** Everything Tab can land on, in DOM order. */
const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Text fields: the preferred first focus target (the user came here to type). */
const TEXT_FIELD = 'input:not([disabled]):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea:not([disabled])';

export interface ModalProps {
  /** Whether the dialog is shown. */
  open: boolean;
  /** Called on Escape, backdrop click or the close button. The parent sets `open` to false. */
  onClose: () => void;
  /** Dialog title (also its accessible name). */
  title: ReactNode;
  /** One or two sentences under the title (also its accessible description). */
  description?: ReactNode;
  /** Optional icon tile shown left of the title. */
  icon?: ReactNode;
  /** Width preset: sm 420px, md 520px (default), lg 680px. Phones always use the full width. */
  size?: 'sm' | 'md' | 'lg';
  /** Element to focus on open. Defaults to the first text field, then the first control. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Footer content (usually the action buttons), pinned below the scrolling body. */
  footer?: ReactNode;
  /** Body content. */
  children: ReactNode;
}

/** True when the visitor asked the OS for less motion. */
const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** An accessible modal dialog. See the file header for the full contract. */
export function Modal({ open, onClose, title, description, icon, size = 'md', initialFocusRef, footer, children }: ModalProps) {
  const ids = useId();
  const titleId = `${ids}-title`;
  const descId = `${ids}-desc`;
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  // `onClose` changes identity on most parent renders; read it through a ref so
  // the open/close effect below runs only when `open` itself changes.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Stay mounted while the exit transition plays: `mounted` turns true the
  // moment `open` does (adjusted during render, React's documented pattern for
  // state that follows a prop) and false only after the exit has finished.
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  // Unmount after the exit transition (immediately under reduced motion).
  useEffect(() => {
    if (open || !mounted) return;
    const timer = setTimeout(() => setMounted(false), prefersReducedMotion() ? 0 : EXIT_MS);
    return () => clearTimeout(timer);
  }, [open, mounted]);

  // Everything that must happen while the dialog is open, undone on close.
  useEffect(() => {
    if (!open) return;
    const root = rootRef.current;
    const panel = panelRef.current;
    if (!root || !panel) return;

    // 1. Remember who opened it, to give focus back on close.
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    // 2. Carry the dashboard's typography scope into the portal (see header).
    root.classList.toggle('dash', !!(opener?.closest('.dash') ?? document.querySelector('.dash')));

    // 3. Make everything else on the page inert (unfocusable, unclickable, hidden from AT).
    //    Only elements we changed are restored, so anything inert for its own reason stays so.
    const madeInert: HTMLElement[] = [];
    for (const el of Array.from(document.body.children)) {
      if (el === root || !(el instanceof HTMLElement) || el.inert) continue;
      el.inert = true;
      madeInert.push(el);
    }

    // 4. Lock the page scroll; pad by the scrollbar's width so the layout does not shift.
    const body = document.body;
    const previous = { overflow: body.style.overflow, paddingRight: body.style.paddingRight };
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    body.style.overflow = 'hidden';
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;

    // 5. Move focus inside: the requested element, else the first text field, else the
    //    first control of the BODY (e.g. the first option of a picker, not the close
    //    button), else any control, else the card itself. One frame later, so the portal is painted.
    const raf = requestAnimationFrame(() => {
      const target =
        initialFocusRef?.current ??
        panel.querySelector<HTMLElement>(TEXT_FIELD) ??
        bodyRef.current?.querySelector<HTMLElement>(FOCUSABLE) ??
        panel.querySelector<HTMLElement>(FOCUSABLE) ??
        panel;
      target.focus({ preventScroll: true });
    });

    return () => {
      cancelAnimationFrame(raf);
      for (const el of madeInert) el.inert = false;
      body.style.overflow = previous.overflow;
      body.style.paddingRight = previous.paddingRight;
      // Back to the opener, if it is still on the page (it may have been replaced).
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
    // initialFocusRef is a ref object: stable for the component's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /** Escape closes; Tab and Shift+Tab wrap around inside the card. */
  const onKeyDown = useCallback((e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation(); // never also close something underneath (e.g. the chat sheet)
      onCloseRef.current();
      return;
    }
    if (e.key !== 'Tab' || !panelRef.current) return;
    // Visible, enabled controls only (offsetParent is null for display:none subtrees).
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!items.length) {
      e.preventDefault(); // nothing to move to: keep focus on the card
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    // Shift+Tab on the first control (or on the card itself) wraps to the last.
    if (e.shiftKey && (active === first || active === panelRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      // Tab on the last control wraps to the first.
      e.preventDefault();
      first.focus();
    }
  }, []);

  // A press that STARTS on the backdrop and ends there closes the dialog; a text
  // selection dragged out of the card and released over the backdrop does not.
  const pressStartedOnBackdrop = useRef(false);
  const onBackdropDown = (e: MouseEvent<HTMLDivElement>) => {
    pressStartedOnBackdrop.current = e.target === e.currentTarget;
  };
  const onBackdropClick = (e: MouseEvent<HTMLDivElement>) => {
    if (pressStartedOnBackdrop.current && e.target === e.currentTarget) onCloseRef.current();
    pressStartedOnBackdrop.current = false;
  };

  // Nothing to render while closed, or on the server (no <body> to portal into).
  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div ref={rootRef} className={styles.root} data-state={open ? 'open' : 'closed'}>
      {/* The dimmed, blurred page. Decorative: the close button is the accessible way out. */}
      <div className={cx(styles.backdrop, 'bg-ink/40 backdrop-blur-sm')} aria-hidden onMouseDown={onBackdropDown} onClick={onBackdropClick} />

      {/* The card. tabIndex -1 lets it hold focus when it has no controls. */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={cx(
          styles.panel,
          styles[size],
          'overflow-hidden rounded-[var(--r-xl)] border border-line bg-card text-ink shadow-[0_40px_100px_-30px_rgb(16_24_56/0.55)] outline-none',
        )}
      >
        {/* Header: icon tile, title, description and the close button. */}
        <div className="flex shrink-0 items-start gap-3.5 px-5 pb-1 pt-5 sm:px-6 sm:pt-6">
          {icon && (
            <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-violet-soft text-violet" aria-hidden>
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-display text-[19px] leading-snug text-ink">
              {title}
            </h2>
            {description && (
              <p id={descId} className="mt-1 text-[13.5px] leading-relaxed text-muted">
                {description}
              </p>
            )}
          </div>
          {/* Close: 36px target (WCAG 2.5.8 asks for at least 24px). */}
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            // `!`: keep the round shape when focused (the global :focus-visible rule would square it).
            className="-mr-1.5 -mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-200 hover:bg-paper-2 hover:text-ink focus-visible:rounded-full!"
            aria-label="Close dialog"
          >
            <X size={18} weight="bold" aria-hidden />
          </button>
        </div>

        {/* Body: scrolls inside the card when it is taller than the screen. */}
        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pt-4 sm:px-6">
          {children}
        </div>

        {/* Footer: actions, separated by a hairline. */}
        {footer && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line bg-paper/60 px-5 py-3.5 sm:px-6">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
