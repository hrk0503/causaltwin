/**
 * @file Card.tsx
 * @module components/twin/visual/Card
 *
 * The dashboard's card vocabulary: one surface (`Card`), one header layout
 * (`CardHeader`: icon tile, title, optional subtitle, actions on the right) and
 * the coloured icon tile itself (`IconTile`).
 *
 * WHY LOCAL TO /twin
 * ------------------
 * The shared `Panel` in components/ui/primitives.tsx is also used by the landing
 * page and has a large, friendly radius. The workspace is an enterprise
 * dashboard, so it uses a calmer surface: a 12 px radius, a hairline border and
 * an almost flat shadow. Keeping it here means the landing page cannot change.
 *
 * RULES
 * -----
 * - Every card on the dashboard uses `Card`, so radius, border and shadow are
 *   identical everywhere.
 * - Every card title uses `CardHeader`, so icon size (20 px, duotone), title type
 *   (Poppins 600, 16 px) and spacing (8 px grid) are identical everywhere.
 * - Tile colours follow the palette's meanings (ember cause, teal fix, caution
 *   decoy, signal evidence, violet AI, stone neutral).
 */

import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '@/components/ui/primitives';

/** Meaning-coloured tones shared by tiles, chips and accents on the dashboard. */
export type Tone = 'ember' | 'teal' | 'caution' | 'signal' | 'violet' | 'stone';

/** Tile background + icon colour per tone (soft tint, text-safe icon colour). */
const TILE: Record<Tone, string> = {
  ember: 'bg-ember-soft text-ember',
  teal: 'bg-teal-soft text-teal',
  caution: 'bg-caution-soft text-caution',
  signal: 'bg-signal-soft text-signal',
  violet: 'bg-violet-soft text-violet',
  stone: 'bg-stone-soft text-ink-2',
};

/**
 * The one raised surface of the dashboard.
 * Renders a <section> by default; any extra attribute (id, data-tour, aria-*) is passed through.
 */
export function Card({ as: Tag = 'section', className, children, ...rest }: { as?: 'section' | 'div' | 'aside' } & HTMLAttributes<HTMLElement>) {
  return (
    <Tag
      {...rest}
      // 12 px radius, hairline border, near-flat shadow: calm, enterprise surfaces.
      className={cx('rounded-[12px] border border-line bg-card shadow-[0_1px_2px_rgb(16_24_56/0.04)]', className)}
    >
      {children}
    </Tag>
  );
}

/** A square, tinted tile holding a card's or a stat's icon (decorative). */
export function IconTile({ tone, children, size = 'md' }: { tone: Tone; children: ReactNode; size?: 'sm' | 'md' }) {
  return (
    <span
      aria-hidden
      // md = 32 px tile for card headers, sm = 28 px for stat cards.
      className={cx('flex shrink-0 items-center justify-center rounded-[8px]', size === 'md' ? 'h-8 w-8' : 'h-7 w-7', TILE[tone])}
    >
      {children}
    </span>
  );
}

/**
 * The standard card header: icon tile + title (+ subtitle) on the left,
 * optional meta or actions on the right. Wraps under the title on narrow cards.
 *
 * @param titleId  Id for the heading, so the card can be `aria-labelledby` it.
 * @param level    Heading level (h2 for top-level cards, h3 inside a tab panel).
 */
export function CardHeader({
  icon,
  tone,
  title,
  titleId,
  subtitle,
  actions,
  level = 'h2',
  className,
}: {
  icon: ReactNode;
  tone: Tone;
  title: ReactNode;
  titleId?: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  level?: 'h2' | 'h3';
  className?: string;
}) {
  const Heading = level;
  return (
    <div className={cx('flex flex-wrap items-center justify-between gap-x-4 gap-y-3', className)}>
      <div className="flex min-w-0 items-center gap-3">
        <IconTile tone={tone}>{icon}</IconTile>
        <div className="min-w-0">
          {/* Card title: Poppins 600 at 16 px, the same on every card. */}
          <Heading id={titleId} className="font-display text-[16px] leading-6 text-ink">
            {title}
          </Heading>
          {subtitle && <p className="text-[13px] leading-5 text-muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/**
 * A small status chip (pill) with an optional leading icon. Used for statuses
 * and deltas; the colour carries the meaning, the text says it in words.
 */
export function Chip({ tone, icon, children, className }: { tone: Tone; icon?: ReactNode; children: ReactNode; className?: string }) {
  // Soft tint + the tone's darkest text colour, ≥ 4.5:1 on every tint.
  const look: Record<Tone, string> = {
    ember: 'bg-ember-soft text-ember-ink',
    teal: 'bg-teal-soft text-teal-ink',
    caution: 'bg-caution-soft text-caution',
    signal: 'bg-signal-soft text-signal',
    violet: 'bg-violet-soft text-violet-ink',
    stone: 'bg-stone-soft text-ink-2',
  };
  return (
    <span className={cx('num inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[12px] font-semibold', look[tone], className)}>
      {icon && (
        <span aria-hidden className="flex">
          {icon}
        </span>
      )}
      {children}
    </span>
  );
}
