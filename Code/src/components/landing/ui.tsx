/**
 * @file ui.tsx
 * @module components/landing/ui
 *
 * Small server-rendered building blocks shared by every landing section: the
 * eyebrow pill, the section intro (eyebrow + h2 + lead), pill-shaped call-to-
 * action links, and an animated number.
 *
 * DESIGN DECISIONS
 * ----------------
 * - Server components only. Motion is declared with the data attributes that
 *   components/motion/ScrollMotion reads, so the HTML already contains every
 *   final value (search engines, screen readers and no-JS visitors see the truth).
 * - Colour follows the design system's meanings (see globals.css): an eyebrow's
 *   tone tells the reader what kind of claim the section makes.
 * - Text colours come only from the text-safe tokens (or white on ink).
 */

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight } from '@phosphor-icons/react/ssr';

/** Colour meanings available to landing elements (see the design system). */
export type Tone = 'ember' | 'teal' | 'caution' | 'signal' | 'violet' | 'stone';

/** Soft tint + text-safe ink for each tone (all pairs are ≥ 4.5:1). */
const EYEBROW_TONE: Record<Tone, string> = {
  ember: 'bg-ember-soft text-ember-ink',
  teal: 'bg-teal-soft text-teal-ink',
  caution: 'bg-caution-soft text-caution',
  signal: 'bg-signal-soft text-signal',
  violet: 'bg-violet-soft text-violet-ink',
  stone: 'bg-stone-soft text-ink-2',
};

/**
 * A small pill above a heading that names the section's theme.
 * `dark` renders it for ink backgrounds (white on translucent white).
 */
export function Eyebrow({ tone = 'violet', icon, dark = false, children }: { tone?: Tone; icon?: ReactNode; dark?: boolean; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-semibold tracking-[0.01em] ${
        dark ? 'bg-white/10 text-white ring-1 ring-white/15' : EYEBROW_TONE[tone]
      }`}
    >
      {icon}
      {children}
    </span>
  );
}

/**
 * Eyebrow + section heading (h2) + lead paragraph, with the entry motion every
 * section shares: the heading's lines rise out of a mask (`data-split`), the
 * eyebrow and lead fade up.
 *
 * Layouts:
 *   split (default)  heading on the left, lead on the right from `lg` up, so
 *                    wide screens get a strong two-column rhythm instead of a
 *                    narrow block with empty space beside it;
 *   stack            heading above lead (used inside a narrow column).
 *
 * @param id   Id of the h2, referenced by the section's aria-labelledby.
 * @param dark Use the light-on-ink colour set.
 */
export function SectionIntro({
  id,
  eyebrow,
  title,
  lead,
  dark = false,
  layout = 'split',
}: {
  id: string;
  eyebrow?: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  dark?: boolean;
  layout?: 'split' | 'stack';
}) {
  const split = layout === 'split';
  return (
    <div className={split ? 'lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-end lg:gap-16' : ''}>
      <div>
        {eyebrow && <div data-reveal>{eyebrow}</div>}
        <h2 id={id} data-split className={`mt-5 max-w-[20ch] font-display text-[40px] leading-[1.02] sm:text-[50px] lg:text-[58px] ${dark ? 'text-white' : 'text-ink'}`}>
          {title}
        </h2>
      </div>
      {lead && (
        <p
          data-reveal
          data-reveal-delay="0.15"
          className={`mt-5 max-w-[62ch] text-[17px] leading-relaxed sm:text-[18px] ${split ? 'lg:mt-0 lg:pb-1.5' : ''} ${dark ? 'text-white/80' : 'text-ink-2'}`}
        >
          {lead}
        </p>
      )}
    </div>
  );
}

/** Visual variants of {@link CtaLink}. */
type CtaVariant = 'primary' | 'secondary' | 'light' | 'ghostLight';

const CTA_STYLES: Record<CtaVariant, string> = {
  // Solid ink pill: the one main action on a surface.
  primary: 'bg-ink text-white hover:bg-[#1d2440] hover:shadow-[0_10px_24px_-10px_rgb(11_16_32/0.65)]',
  // White pill with an outline: the alternative action.
  secondary: 'border border-line-2 bg-card text-ink hover:border-ink-2 hover:shadow-card',
  // White pill on a coloured or dark block.
  light: 'bg-white text-ink hover:shadow-[0_10px_30px_-10px_rgb(0_0_0/0.45)]',
  // Outline pill on a coloured or dark block.
  ghostLight: 'border border-white/50 text-white hover:border-white hover:bg-white/10',
};

/**
 * A call to action styled as a pill. Hover lifts it by a pixel and nudges the
 * arrow; the text is the accessible name (icons are decorative).
 */
export function CtaLink({
  href,
  variant = 'primary',
  icon,
  arrow = true,
  size = 'lg',
  children,
}: {
  href: string;
  variant?: CtaVariant;
  icon?: ReactNode;
  arrow?: boolean;
  size?: 'md' | 'lg';
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={`group inline-flex items-center gap-2 rounded-full font-semibold transition-[transform,box-shadow,background-color,border-color] duration-200 ease-[var(--ease-out)] hover:-translate-y-px active:translate-y-0 active:scale-[0.98] ${
        size === 'lg' ? 'h-12 px-6 text-[15.5px]' : 'h-10 px-4 text-[14px]'
      } ${CTA_STYLES[variant]}`}
    >
      {icon}
      {children}
      {arrow && <ArrowRight size={size === 'lg' ? 17 : 15} weight="bold" aria-hidden className="transition-transform duration-200 group-hover:translate-x-1" />}
    </Link>
  );
}

/**
 * A number that counts up from zero when scrolled into view. The final value is
 * rendered on the server, so the HTML is always correct; ScrollMotion animates it.
 *
 * `mono` (default) sets it in JetBrains Mono like all data; pass `mono={false}`
 * for big display numbers, which stay in the surrounding display face but keep
 * tabular figures so the count does not jitter sideways.
 */
export function Count({ value, decimals = 0, suffix = '', mono = true, className }: { value: number; decimals?: number; suffix?: string; mono?: boolean; className?: string }) {
  return (
    <span className={`${mono ? 'num' : 'tabular-nums'} ${className ?? ''}`} data-count-to={value} data-count-decimals={decimals} data-count-suffix={suffix}>
      {`${value.toFixed(decimals)}${suffix}`}
    </span>
  );
}

/**
 * Splits a probability into the parts {@link Count} needs, using the product's
 * risk format (one decimal under 10%, whole percent above; see lib/format).
 */
export function riskParts(p: number): { value: number; decimals: number } {
  const v = p * 100;
  return v < 10 ? { value: Number(v.toFixed(1)), decimals: 1 } : { value: Math.round(v), decimals: 0 };
}

/** A risk (0..1) as an animated percentage in the product's format. */
export function RiskCount({ risk, mono = true, className }: { risk: number; mono?: boolean; className?: string }) {
  const { value, decimals } = riskParts(risk);
  return <Count value={value} decimals={decimals} suffix="%" mono={mono} className={className} />;
}
