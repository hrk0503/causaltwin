'use client';

/**
 * @file LandingMotion.tsx
 * @module components/landing/LandingMotion
 *
 * Landing-only motion that the shared ScrollMotion engine does not cover:
 * bars that GROW to their value when they scroll into view.
 *
 * DATA ATTRIBUTES
 * ---------------
 *   data-grow="x"      a bar that grows from its left edge (scaleX 0 → 1)
 *   data-grow="y"      a bar that grows from its bottom edge (scaleY 0 → 1)
 *   data-grow-group    on a parent: its bars grow one after another
 *
 * DESIGN DECISIONS
 * ----------------
 * - The bars are rendered at their true size on the server; this island only
 *   animates them, so the static HTML is always correct and readable.
 * - Transforms only (no width/height tweens): no layout work while scrolling.
 * - Everything runs inside gsap.matchMedia('(prefers-reduced-motion:
 *   no-preference)'), so visitors who ask for less motion see the final bars.
 * - Mount once per page, next to <ScrollMotion />.
 */

import { useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

// Registering again is a no-op if ScrollMotion already did it.
gsap.registerPlugin(useGSAP, ScrollTrigger);

/** Animates every [data-grow] bar on the page once, when it scrolls into view. */
export function LandingMotion() {
  // useGSAP needs a scope element; the scan itself covers the whole document.
  const anchor = useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        /** One grow tween for a set of bars sharing a trigger. */
        const grow = (bars: HTMLElement[], trigger: Element) => {
          // Split by axis so x-bars and y-bars in one group each get the right origin.
          for (const axis of ['x', 'y'] as const) {
            const set = bars.filter((b) => b.dataset.grow === axis);
            if (!set.length) continue;
            const from = axis === 'x' ? { scaleX: 0, transformOrigin: 'left center' } : { scaleY: 0, transformOrigin: 'center bottom' };
            gsap.from(set, {
              ...from,
              duration: 1.1,
              ease: 'expo.out',
              stagger: 0.08,
              scrollTrigger: { trigger, start: 'top 85%', once: true },
            });
          }
        };

        // Grouped bars first (they cascade), then any loose bar on its own.
        const seen = new Set<Element>();
        document.querySelectorAll<HTMLElement>('[data-grow-group]').forEach((group) => {
          const bars = Array.from(group.querySelectorAll<HTMLElement>('[data-grow]'));
          bars.forEach((b) => seen.add(b));
          if (bars.length) grow(bars, group);
        });
        document.querySelectorAll<HTMLElement>('[data-grow]').forEach((bar) => {
          if (!seen.has(bar)) grow([bar], bar);
        });
      });
      return () => mm.revert();
    },
    { scope: anchor },
  );

  return <span ref={anchor} hidden />;
}
