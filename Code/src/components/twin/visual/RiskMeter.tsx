/**
 * @file RiskMeter.tsx
 * @module components/twin/visual/RiskMeter
 *
 * A horizontal risk bar with its uncertainty band, used by the Fix tab and the
 * Accuracy tab. A richer sibling of the design system's `Meter`:
 *
 *   ┌──────────────────────────────────────────────┐
 *   │█████████████▓▓▓▓▓░░░░░░░░░░░░░░░░│░░░░░░░░░░░│  track (paper-2)
 *   └──────────────────────────────────────────────┘
 *    value bar   interval band          marker (optional, e.g. "now")
 *
 * DESIGN DECISIONS
 * ----------------
 * - The bar grows in from the left when it mounts (scaleX, no layout work) and
 *   glides when its value changes (width transition), so a slider move is felt.
 * - The 90% interval is drawn as hatching: white hatching over the bar below
 *   the estimate, hue-coloured hatching on the empty track above it, so the
 *   whole band stays visible but lighter than the estimate itself.
 * - An optional marker draws a reference (e.g. today's risk) as a thin ink tick.
 * - `role="img"` + `aria-label`: the caller supplies the sentence a screen
 *   reader should hear; the shapes inside are decorative.
 */

import type { CSSProperties } from 'react';
import { cx } from '@/components/ui/primitives';
import styles from './twin.module.css';

/** Vivid fills per meaning: a bar is a shape, not text, so it uses -fill tokens. */
const FILL = {
  teal: 'var(--teal-fill)',
  ember: 'var(--ember-fill)',
  stone: 'var(--stone)',
  signal: 'var(--signal-fill)',
} as const;

/**
 * @param value   Estimate to draw (same units as `max`).
 * @param low     Lower end of the interval band (optional).
 * @param high    Upper end of the interval band (optional).
 * @param max     Value at the right end of the track.
 * @param marker  Optional reference value, drawn as a tick.
 * @param i       Stagger index for the grow-in animation.
 * @param size    Track thickness.
 */
export function RiskMeter({
  value,
  low,
  high,
  max = 1,
  marker,
  tone = 'teal',
  label,
  i = 0,
  size = 'md',
}: {
  value: number;
  low?: number;
  high?: number;
  max?: number;
  marker?: number;
  tone?: keyof typeof FILL;
  label: string;
  i?: number;
  size?: 'sm' | 'md' | 'lg';
}) {
  // Clamp to 0..100% of the track.
  const pct = (x: number) => Math.max(0, Math.min(100, (x / max) * 100));
  const fill = FILL[tone];
  return (
    <div role="img" aria-label={label} className={cx('relative w-full overflow-hidden rounded-full bg-paper-2', size === 'sm' ? 'h-1.5' : size === 'lg' ? 'h-3.5' : 'h-2.5')}>
      {/* Wrapper that grows in once on mount; children keep their own transitions. */}
      <div className={cx('absolute inset-0', styles.growX)} style={{ '--i': i } as CSSProperties}>
        {/* The estimate itself: solid, rounded, gliding when the value changes. */}
        <div className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 ease-[var(--ease-out)]" style={{ width: `${pct(value)}%`, background: fill }} />
        {low !== undefined && high !== undefined && (
          <>
            {/* Interval below the estimate: light hatching ON the bar, so it stays visible. */}
            <div
              className="absolute inset-y-0 transition-[left,width] duration-500 ease-[var(--ease-out)]"
              style={{
                left: `${pct(Math.min(low, value))}%`,
                width: `${Math.max(0, pct(value) - pct(Math.min(low, value)))}%`,
                backgroundImage: 'repeating-linear-gradient(-45deg, rgb(255 255 255 / 0.6) 0 2px, transparent 2px 5px)',
              }}
            />
            {/* Interval above the estimate: hatching in the bar's own hue on the empty track. */}
            <div
              className="absolute inset-y-0 rounded-r-full opacity-60 transition-[left,width] duration-500 ease-[var(--ease-out)]"
              style={{
                left: `${pct(value)}%`,
                width: `${Math.max(0, pct(high) - pct(value))}%`,
                backgroundImage: `repeating-linear-gradient(-45deg, ${fill} 0 2px, transparent 2px 5px)`,
              }}
            />
          </>
        )}
      </div>
      {marker !== undefined && <div className="absolute inset-y-0 w-0.5 -translate-x-1/2 rounded-full bg-ink" style={{ left: `${pct(marker)}%` }} />}
    </div>
  );
}
