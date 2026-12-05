/**
 * @file Mark.tsx
 * @module components/ui/Mark
 *
 * The CausalTwin brand: the mark (app-icon tile) and the full logo (mark + wordmark).
 * Plain, server-compatible components, so pages that show the logo do not pull
 * the interactive app into their bundle.
 *
 * THE MARK
 * --------
 * A violet-to-blue tile holding a white "C" drawn as an open loop of signals.
 * The loop starts at a node (a measured variable) and closes in on an
 * ember dot in the centre: the root cause, found. In one shape it says Causal,
 * a loop of evidence, and a cause at the centre of the system.
 */

import { useId } from 'react';

/** The brand mark as a square tile. `size` is in CSS pixels. */
export function Mark({ size = 28, className }: { size?: number; className?: string }) {
  // Every copy gets its OWN gradient id. A shared id breaks the logo whenever the
  // first copy on the page is hidden (`display: none`, e.g. the phone-only mark in
  // the workspace bar): the browser resolves `url(#id)` to that hidden copy's
  // gradient, which is not rendered, and the visible tile is painted empty.
  // useId is allowed in Server Components, so this stays server-compatible.
  const gradientId = `ct-mark-${useId().replace(/[^\w-]/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className={className}>
      <defs>
        {/* Diagonal brand gradient: violet (AI) into signal blue (evidence). */}
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7a4dff" />
          <stop offset="1" stopColor="#2f6bff" />
        </linearGradient>
      </defs>
      {/* The tile. */}
      <rect width="32" height="32" rx="9" fill={`url(#${gradientId})`} />
      {/* The open loop: a 280° arc that reads as a "C". */}
      <path d="M22.4 9.9 A8.6 8.6 0 1 0 22.4 22.1" fill="none" stroke="#fff" strokeWidth="2.7" strokeLinecap="round" />
      {/* Where the loop starts: a measured variable. */}
      <circle cx="22.4" cy="9.9" r="2.8" fill="#fff" />
      {/* The root cause at the centre, ringed in white so it pops off the gradient. */}
      <circle cx="16" cy="16" r="3.4" fill="#ff5a1f" stroke="#fff" strokeWidth="1.4" />
    </svg>
  );
}

/**
 * The full logo: mark + "CausalTwin" wordmark. "Twin" takes the brand gradient,
 * echoing the tile. Use inside a link; the text is the accessible name.
 *
 * `compact` folds the wordmark away with an animation (the workspace does this
 * when its section panel folds into an icon rail, so the corner matches the rail).
 * `compactWideOnly` limits that fold to screens wide enough to have the rail.
 */
export function Logo({ size = 30, className, compact = false, compactWideOnly = false }: { size?: number; className?: string; compact?: boolean; compactWideOnly?: boolean }) {
  return (
    <span className={`inline-flex items-center ${className ?? ''}`}>
      <Mark size={size} className="shrink-0 drop-shadow-[0_6px_14px_rgba(108,71,255,0.35)]" />
      {/* The wordmark keeps its text for screen readers even when folded (it is clipped, not removed). */}
      <span
        className={[
          'ct-rail-label ml-2.5 font-display text-[19px] leading-none tracking-[-0.04em] whitespace-nowrap text-ink',
          compact ? 'ct-rail-label--hidden' : '',
          compact && compactWideOnly ? 'ct-rail-label--wide-only' : '',
        ].join(' ')}
      >
        Causal<span className="text-gradient">Twin</span>
      </span>
    </span>
  );
}
