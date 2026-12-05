'use client';

/**
 * @file CountUp.tsx
 * @module components/twin/visual/CountUp
 *
 * A number that counts up to its value when it mounts (or when the value
 * changes), so a finished analysis "lands" on screen instead of just appearing.
 *
 * DESIGN DECISIONS
 * ----------------
 * - Finite rAF tween (~0.9 s, expo-out), not a loop: it stops on its own and is
 *   cancelled on unmount or when a newer value arrives.
 * - The tween starts from the number currently shown, so a value that changes
 *   while visible glides from old to new instead of restarting at zero.
 * - Screen readers never hear the intermediate numbers: the animated text is
 *   aria-hidden and the final value sits beside it in an sr-only span.
 * - Reduced motion: the final value is rendered directly, nothing animates.
 * - The caller formats the number (risk, signed percent…), so the same
 *   formatting helpers as the rest of the app are used for every frame.
 */

import { useEffect, useRef, useState } from 'react';
import { usePrefersReducedMotion } from '@/lib/hooks';

/** Expo-out easing: fast start, long soft landing (matches the CSS --ease-out feel). */
const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

/**
 * Renders `format(value)`, tweening the number up to `value` on mount and on change.
 *
 * @param value    Final number to show.
 * @param format   Turns a number into display text (called on every frame).
 * @param duration Tween length in milliseconds.
 * @param delay    Wait before the tween starts, in milliseconds (for staggering).
 * @param from     Starting number on first mount (default 0).
 */
export function CountUp({
  value,
  format,
  duration = 900,
  delay = 0,
  from = 0,
  className,
}: {
  value: number;
  format: (n: number) => string;
  duration?: number;
  delay?: number;
  from?: number;
  className?: string;
}) {
  const reduced = usePrefersReducedMotion();
  // The number painted on the current frame; starts at `from` so the first
  // paint is already the beginning of the tween (no flash of the final value).
  const [shown, setShown] = useState(from);
  // Mirror of `shown` readable inside the effect without re-subscribing to it.
  const current = useRef(from);

  useEffect(() => {
    if (reduced) return; // render path below shows the final value directly
    const start = current.current;
    const t0 = performance.now() + delay;
    let raf = 0;
    const tick = (now: number) => {
      // Progress 0..1; negative while still inside the delay.
      const t = Math.min(1, Math.max(0, (now - t0) / duration));
      const next = start + (value - start) * easeOutExpo(t);
      current.current = next;
      setShown(next);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, delay, reduced]);

  return (
    <span className={className}>
      {/* What sighted users see while the number moves. */}
      <span aria-hidden>{format(reduced ? value : shown)}</span>
      {/* What assistive tech reads: always the final value. */}
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
