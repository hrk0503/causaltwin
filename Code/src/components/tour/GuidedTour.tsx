'use client';

/**
 * @file GuidedTour.tsx
 * @module components/tour/GuidedTour
 *
 * A one-minute guided tour of the workspace, for first-time visitors and for
 * judges watching a demo. A spotlight glides from one part of the screen to the
 * next while a small card explains what it shows and why it matters.
 *
 * HOW IT FINDS THINGS
 * -------------------
 * Each step names a `target`: the value of a `data-tour="…"` attribute on the
 * element to highlight. Steps may run `before()` first (for example to switch
 * a tab), so the spotlight always lands on something visible.
 *
 * HOW IT DRAWS
 * ------------
 * The spotlight is one absolutely-positioned box in DOCUMENT coordinates with
 * a huge outer box-shadow that dims everything else. Because it scrolls with
 * the page, no scroll listener is needed; only a resize re-measures. Moving
 * between steps is a CSS transition of its position and size.
 *
 * ACCESSIBILITY
 * -------------
 * The card is a modal dialog (focus moves into it and stays there; Escape
 * ends the tour; ← and → move between steps). When the tour ends, focus
 * returns to whatever started it. Under reduced motion every glide is
 * instant (globals.css).
 */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, X } from '@phosphor-icons/react';
import { Button, cx } from '@/components/ui/primitives';
import { SECTION_FOCUS_EVENT } from '@/components/twin/visual/SectionNav';

/** One stop on the tour. */
export interface TourStep {
  /** Value of the `data-tour` attribute to highlight. */
  target: string;
  title: string;
  body: string;
  /** Runs before the step is shown (e.g. open the right tab). */
  before?: () => void;
}

/** A rectangle in document coordinates. */
interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** Extra room around the highlighted element, in pixels. */
const PAD = 10;
/** How long a smooth scroll is given before the spotlight measures its target. */
const SCROLL_SETTLE_MS = 420;
/** A second measurement, after any panel entrance animation has finished. */
const LATE_MEASURE_MS = 1200;
/** Card width in pixels (matches the w-[min(360px,…)] class). */
const CARD_W = 360;
/** A generous estimate of the card's height, used to decide whether it fits above or below. */
const CARD_H_EST = 270;
/** Space between the spotlight and the card. */
const GAP = 14;

export function GuidedTour({ steps, open, onClose }: { steps: TourStep[]; open: boolean; onClose: () => void }) {
  const ids = useId();
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const step = steps[index];

  /** Measures the current target and stores its padded box in document coordinates. */
  const measure = useCallback(() => {
    const el = step && document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    if (!el) return setBox(null);
    const r = el.getBoundingClientRect();
    setBox({ top: r.top + window.scrollY - PAD, left: r.left + window.scrollX - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
  }, [step]);

  // Remember who opened the tour (to give focus back) and start at step 1.
  useLayoutEffect(() => {
    if (!open) return;
    opener.current = document.activeElement as HTMLElement | null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resetting the step when the tour (re)opens is the intent
    setIndex(0);
  }, [open]);

  // Each step: run its setup, bring the target into view, then measure once the scroll settles.
  useEffect(() => {
    if (!open || !step) return;
    step.before?.();
    // Let the setup render (e.g. a tab switch) before looking for the target.
    const raf = requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: el.offsetHeight > window.innerHeight * 0.6 ? 'start' : 'center' });
      // Tell the section panel which part of the page this step shows (a centred
      // card may sit below its reading line, which used to light the card above).
      if (el?.id) window.dispatchEvent(new CustomEvent(SECTION_FOCUS_EVENT, { detail: el.id }));
    });
    const settle = setTimeout(measure, SCROLL_SETTLE_MS);
    // Panels may still be running their entrance animation (or loading content) when
    // the tour starts, so measure again once that has surely finished, and whenever
    // the target changes size.
    const late = setTimeout(measure, LATE_MEASURE_MS);
    const target = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    const ro = target && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measure()) : null;
    if (target) ro?.observe(target);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(settle);
      clearTimeout(late);
      ro?.disconnect();
    };
  }, [open, step, measure]);

  // Re-measure on resize (the spotlight lives in document coordinates, so it scrolls with the page).
  useEffect(() => {
    if (!open) return;
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open, measure]);

  // The CARD is placed in viewport coordinates, so a scroll must re-place it.
  // One state bump per animation frame at most keeps this cheap.
  const [, setScrollTick] = useState(0);
  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setScrollTick((t) => t + 1);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [open]);

  // Focus the card on open and after each step change, so screen readers announce it.
  useEffect(() => {
    if (open) card.current?.focus({ preventScroll: true });
  }, [open, index]);

  const end = useCallback(() => {
    onClose();
    // Give focus back to whatever started the tour.
    requestAnimationFrame(() => opener.current?.focus?.({ preventScroll: true }));
  }, [onClose]);

  const next = useCallback(() => (index < steps.length - 1 ? setIndex(index + 1) : end()), [index, steps.length, end]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  // Keyboard: Escape ends, arrows move, Tab stays inside the card.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      end();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      next();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      back();
    } else if (e.key === 'Tab' && card.current) {
      // Minimal focus trap: wrap between the first and last focusable controls.
      const focusables = card.current.querySelectorAll<HTMLElement>('button:not([disabled])');
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === card.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  if (!open || !step || typeof document === 'undefined') return null;

  // Place the card in VIEWPORT coordinates (position: fixed) so it can never end up off-screen:
  //   1. below the spotlight if the card fits under it,
  //   2. else above it if the card fits over it,
  //   3. else (the target is taller than the screen, like the graph) pinned to the
  //      bottom of the screen, over the lower corner of the highlighted area.
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const vTop = box ? box.top - window.scrollY : vh / 2;
  const vBottom = box ? vTop + box.height : vh / 2;
  const cardWidth = Math.min(CARD_W, vw - 24);
  let placement: React.CSSProperties;
  if (vBottom + GAP + CARD_H_EST <= vh) placement = { top: Math.max(12, vBottom + GAP) };
  else if (vTop - GAP - CARD_H_EST >= 0) placement = { top: vTop - GAP, transform: 'translateY(-100%)' };
  else placement = { bottom: 16 };
  // Horizontally: line up with the spotlight's left edge when pinned above/below, its right edge when pinned to the bottom.
  const anchorLeft = box ? ('bottom' in placement ? box.left - window.scrollX + box.width - cardWidth - PAD : box.left - window.scrollX) : 12;
  const cardLeft = Math.min(Math.max(12, anchorLeft), vw - cardWidth - 12);

  return createPortal(
    <div className="absolute inset-x-0 top-0 z-[60]" style={{ height: document.documentElement.scrollHeight }}>
      {/* Click-catcher: clicking the dimmed page ends the tour. */}
      <div className="absolute inset-0" onClick={end} aria-hidden />

      {/* The spotlight: a transparent box whose giant shadow dims everything else. */}
      <div
        aria-hidden
        className="pointer-events-none absolute rounded-[22px] ring-2 ring-violet-fill transition-[top,left,width,height] duration-500 ease-[var(--ease-out)]"
        style={{
          top: box?.top ?? window.scrollY + window.innerHeight / 2,
          left: box?.left ?? window.innerWidth / 2,
          width: box?.width ?? 0,
          height: box?.height ?? 0,
          boxShadow: '0 0 0 200vmax rgb(11 16 32 / 0.62), 0 0 40px 6px rgb(108 71 255 / 0.45)',
        }}
      />

      {/* The explanation card */}
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-t`}
        aria-describedby={`${ids}-b`}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="fixed w-[min(360px,calc(100vw-24px))] rounded-[22px] border border-line bg-card p-5 shadow-float outline-none transition-[top,left,bottom] duration-500 ease-[var(--ease-out)]"
        style={{ ...placement, left: cardLeft }}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="num text-[12px] font-semibold text-violet">
            Step {index + 1} of {steps.length}
          </p>
          <button
            type="button"
            onClick={end}
            className="-mr-2 -mt-2 inline-flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-paper-2 hover:text-ink"
            aria-label="End tour"
          >
            <X size={15} weight="bold" />
          </button>
        </div>
        {/* key: replays the entrance animation for each step's text */}
        <div key={index} className="rise-in">
          <h2 id={`${ids}-t`} className="mt-1 font-display text-[21px] leading-tight text-ink">
            {step.title}
          </h2>
          <p id={`${ids}-b`} className="mt-2 text-[14px] leading-relaxed text-ink-2">
            {step.body}
          </p>
        </div>

        {/* Progress dots: the current one stretches into a pill */}
        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5" aria-hidden>
            {steps.map((_, i) => (
              <span key={i} className={cx('h-1.5 rounded-full transition-[width,background-color] duration-300', i === index ? 'w-5 bg-violet-fill' : 'w-1.5 bg-line-2')} />
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            {index > 0 && (
              <Button size="sm" variant="quiet" icon={<ArrowLeft size={14} />} onClick={back}>
                Back
              </Button>
            )}
            <Button size="sm" variant="primary" onClick={next}>
              {index < steps.length - 1 ? 'Next' : 'Finish'} {index < steps.length - 1 && <ArrowRight size={14} aria-hidden />}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
