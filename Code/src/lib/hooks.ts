'use client';

/**
 * @file hooks.ts
 * @module lib/hooks
 *
 * Small React hooks shared by the visual components.
 */

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';

/** Measures an element's content width with a ResizeObserver (null until mounted). */
export function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number | null] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/** Subscribes to the reduced-motion media query (shared by every caller). */
function subscribeReducedMotion(onChange: () => void): () => void {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

/**
 * True when the visitor asked the OS for reduced motion (updates live).
 * `useSyncExternalStore` reads the media query without an effect-driven re-render;
 * the server snapshot is `false`, so static HTML always contains the full design.
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false,
  );
}
