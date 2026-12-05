'use client';

/**
 * @file ScrollMotion.tsx
 * @module components/motion/ScrollMotion
 *
 * One small client component that brings a server-rendered page to life.
 * Pages stay static HTML (fast, indexable, readable without JavaScript); they
 * only mark elements with data attributes, and this component animates them
 * with GSAP + ScrollTrigger once the page is in the browser.
 *
 * DATA ATTRIBUTES
 * ---------------
 *   data-reveal                 fade + rise when scrolled into view
 *   data-reveal="left|right"    slide in from that side
 *   data-reveal="scale"         grow from 92% (cards, figures)
 *   data-reveal-delay="0.2"     extra delay in seconds
 *   data-stagger                on a parent: its [data-reveal] children enter one after another
 *   data-split                  a heading whose lines rise out of a mask, word by word
 *   data-count-to="19"          a number that counts up from 0 when visible
 *     data-count-decimals="1"   …with this many decimals (default 0)
 *     data-count-suffix="%"     …and this text after it
 *   data-parallax="0.15"        drifts against the scroll by this fraction of its height
 *   data-draw                   an SVG path/line that draws itself as you scroll past
 *
 * ACCESSIBILITY AND SAFETY
 * ------------------------
 * - Reduced motion: nothing animates and nothing is ever hidden (the inline
 *   bootstrap in layout.tsx never adds html.js-motion, and gsap.matchMedia
 *   skips every tween).
 * - Final values are in the HTML: counters and split headings show their real
 *   text to search engines, screen readers and no-JS visitors.
 * - Everything is created inside useGSAP's context, so navigating away reverts
 *   every tween and ScrollTrigger (no leaks between pages).
 *
 * RELIABILITY (why a reveal can never get stuck half-way)
 * -------------------------------------------------------
 * - Every reveal gets a real start state. React renders a bare `data-reveal` as
 *   `data-reveal="true"`, which is not a reveal kind; it used to look up nothing,
 *   so most elements (the Method steps among them) never hid or animated at all.
 *   Unknown kinds now mean the default rise, and the start state is written
 *   with an explicit gsap.set() before a plain to() tween plays it in.
 * - The page uses CSS `scroll-behavior: smooth`. ScrollTrigger measures by
 *   scrolling to the top and back during every refresh; with smooth scrolling
 *   that jump-back is animated and gets cut short (a #method link landed near
 *   the top of the page). Smooth scrolling is switched off for the duration of
 *   each refresh, and a #hash in the URL is re-applied after the first one.
 * - Trigger positions follow the layout: a ResizeObserver on <body> refreshes
 *   them whenever the page height changes (charts and the graph measure their
 *   width after hydration, web fonts swap in), not only on window resize.
 * - Scroll-scrubbed lines use clamp()ed start/end, so a line near the bottom of
 *   the page still reaches 100% when the page cannot scroll any further.
 */

import { useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { useGSAP } from '@gsap/react';

// Register once per bundle; registering again is a no-op.
gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

declare global {
  interface Window {
    /** Set when the motion code has run; the layout's failsafe checks it. */
    __ctMotionReady?: boolean;
  }
}

/** Where an element starts before it is revealed, by reveal kind. */
const FROM: Record<string, gsap.TweenVars> = {
  up: { y: 28, opacity: 0 },
  left: { x: -40, opacity: 0 },
  right: { x: 40, opacity: 0 },
  scale: { scale: 0.92, opacity: 0 },
};

/**
 * Whether a #hash in the URL has already been scrolled back into view (module
 * scope: survives React's development double-mount, so it happens once per load).
 */
let hashApplied = false;

/**
 * The start state for an element's reveal kind, as a FRESH object (gsap.set
 * writes into the vars it is given, so the shared table must never be passed).
 * React renders a bare `data-reveal` attribute as `data-reveal="true"`, so any
 * value that is not a known kind ("true", "") means the default rise ("up").
 * Looking "true" up directly used to return undefined: the element got no start
 * state at all and never visibly revealed.
 */
function fromState(kind: string | undefined): gsap.TweenVars {
  return { ...(FROM[kind ?? ''] ?? FROM.up) };
}

/** Formats a counter frame exactly like the server-rendered final value. */
function formatCount(value: number, decimals: number, suffix: string) {
  return `${value.toFixed(decimals)}${suffix}`;
}

/**
 * Mount once near the end of a page. `refreshKey` re-scans the page when
 * content that carries data attributes is added later.
 */
export function ScrollMotion({ refreshKey }: { refreshKey?: string | number }) {
  // An empty anchor: useGSAP needs a scope ref; the scan itself covers the document.
  const anchor = useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      // Tell the layout's failsafe that motion is in charge of hidden elements now.
      window.__ctMotionReady = true;
      const root = document.documentElement;
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        // ── 0. Keep ScrollTrigger's measuring scroll instant ──────────────────
        // During refresh ScrollTrigger scrolls to 0 and back; with CSS smooth
        // scrolling that restore would animate and stop short. Turn smooth
        // scrolling off for the refresh only (an inline style beats the stylesheet).
        const instantScroll = () => root.style.setProperty('scroll-behavior', 'auto');
        const smoothScroll = () => root.style.removeProperty('scroll-behavior');
        ScrollTrigger.addEventListener('refreshInit', instantScroll);
        ScrollTrigger.addEventListener('refresh', smoothScroll);

        // ── 1. Reveals, grouped so siblings in a [data-stagger] parent cascade ──
        const seen = new Set<Element>();
        document.querySelectorAll<HTMLElement>('[data-stagger]').forEach((group) => {
          const kids = Array.from(group.querySelectorAll<HTMLElement>(':scope [data-reveal]')).filter((k) => !seen.has(k));
          kids.forEach((k) => seen.add(k));
          if (!kids.length) return;
          // Hidden start state, written immediately (see RELIABILITY)…
          gsap.set(kids, fromState(kids[0].dataset.reveal));
          // …then one tween plays them in, one after another, when the group arrives.
          gsap.to(kids, {
            x: 0,
            y: 0,
            scale: 1,
            opacity: 1,
            duration: 0.8,
            ease: 'expo.out',
            stagger: 0.09,
            scrollTrigger: { trigger: group, start: 'top 85%', once: true },
          });
        });
        document.querySelectorAll<HTMLElement>('[data-reveal]').forEach((el) => {
          if (seen.has(el)) return;
          // Hidden start state, written immediately (see RELIABILITY)…
          gsap.set(el, fromState(el.dataset.reveal));
          // …then the reveal plays once, when the element's top reaches 88% of the screen.
          gsap.to(el, {
            x: 0,
            y: 0,
            scale: 1,
            opacity: 1,
            duration: 0.9,
            ease: 'expo.out',
            delay: Number(el.dataset.revealDelay || 0),
            scrollTrigger: { trigger: el, start: 'top 88%', once: true },
          });
        });

        // ── 2. Split headings: each line rises out of its own mask ──────────
        document.querySelectorAll<HTMLElement>('[data-split]').forEach((el) => {
          SplitText.create(el, {
            type: 'lines,words',
            mask: 'lines',
            autoSplit: true, // re-splits when fonts load or the width changes
            onSplit: (self) =>
              gsap.from(self.words, {
                yPercent: 110,
                opacity: 0,
                duration: 0.9,
                ease: 'expo.out',
                stagger: 0.035,
                // Hide the words immediately, so a heading never flashes before it rises.
                lazy: false,
                scrollTrigger: { trigger: el, start: 'top 90%', once: true },
              }),
          });
        });

        // ── 3. Counters ───────────────────────────────────────────────────
        document.querySelectorAll<HTMLElement>('[data-count-to]').forEach((el) => {
          const to = Number(el.dataset.countTo);
          if (!Number.isFinite(to)) return;
          const decimals = Number(el.dataset.countDecimals || 0);
          const suffix = el.dataset.countSuffix || '';
          const state = { v: 0 };
          el.textContent = formatCount(0, decimals, suffix);
          gsap.to(state, {
            v: to,
            duration: 1.6,
            ease: 'power3.out',
            scrollTrigger: { trigger: el, start: 'top 92%', once: true },
            onUpdate: () => {
              el.textContent = formatCount(state.v, decimals, suffix);
            },
          });
        });

        // ── 4. Parallax drift ─────────────────────────────────────────────
        document.querySelectorAll<HTMLElement>('[data-parallax]').forEach((el) => {
          const amount = Number(el.dataset.parallax || 0.15);
          gsap.fromTo(el, { yPercent: amount * 50 }, { yPercent: -amount * 50, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true } });
        });

        // ── 5. SVG lines that draw as you scroll ──────────────────────────
        document.querySelectorAll<SVGGeometryElement>('[data-draw]').forEach((el) => {
          // Length in the path's own user units: dash lengths are in the same units,
          // so this stays exact even inside a stretched (preserveAspectRatio="none") SVG.
          const length = el.getTotalLength?.() ?? 0;
          if (!length) return;
          gsap.fromTo(
            el,
            { strokeDasharray: length, strokeDashoffset: length },
            {
              strokeDashoffset: 0,
              ease: 'none',
              lazy: false, // write the undrawn state now, before the first refresh measures
              // The drawn tip stays pinned at 85% of the screen height: it starts when the
              // line's top reaches that point and is complete when its bottom does. So
              // whatever the line connects is already joined by the time it is on screen
              // (the old "bottom 45%" end left the rail half-drawn with its last steps in
              // full view). clamp() keeps both points inside the scrollable range, so the
              // line still reaches 100% if the page ends before its bottom gets there.
              scrollTrigger: { trigger: el, start: 'clamp(top 85%)', end: 'clamp(bottom 85%)', scrub: 0.6 },
            },
          );
        });

        // ── 6. Keep trigger positions in step with the layout ────────────────
        // Charts and the causal graph measure their width after hydration and web
        // fonts swap in late, so the page height changes after the triggers were
        // measured. Re-measure (debounced to one refresh per burst) whenever <body>
        // changes height; width changes already refresh through the window resize.
        let lastHeight = document.body.offsetHeight;
        let pending = 0;
        const observer = new ResizeObserver(() => {
          const height = document.body.offsetHeight;
          if (height === lastHeight) return; // only height matters for trigger positions
          lastHeight = height;
          window.clearTimeout(pending);
          pending = window.setTimeout(() => ScrollTrigger.refresh(), 120);
        });
        observer.observe(document.body);
        // Fonts change line breaks (and so heights) once they finish loading.
        document.fonts?.ready.then(() => ScrollTrigger.refresh()).catch(() => undefined);

        // Layout may have shifted while fonts loaded: recompute trigger positions.
        ScrollTrigger.refresh();

        // A first visit to /#method: the browser started a scroll to the anchor, the
        // refresh above interrupted it, so put the anchored element back in view.
        const anchored = window.location.hash ? document.getElementById(decodeURIComponent(window.location.hash.slice(1))) : null;
        if (anchored && !hashApplied) {
          hashApplied = true; // only on the first run, never on later re-scans
          anchored.scrollIntoView({ behavior: 'instant', block: 'start' });
        }

        // Cleanup when the media query stops matching or the component unmounts.
        return () => {
          observer.disconnect();
          window.clearTimeout(pending);
          ScrollTrigger.removeEventListener('refreshInit', instantScroll);
          ScrollTrigger.removeEventListener('refresh', smoothScroll);
          smoothScroll();
        };
      });

      // Everything above now owns its own start state; stop hiding [data-reveal] via CSS.
      root.classList.remove('js-motion');
      return () => mm.revert();
    },
    { scope: anchor, dependencies: [refreshKey], revertOnUpdate: true },
  );

  return <span ref={anchor} hidden />;
}
