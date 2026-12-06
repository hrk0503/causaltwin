/**
 * @file Closing.tsx
 * @module components/landing/Closing
 *
 * The last three blocks of the landing page:
 *   - LimitsSection: what it cannot do, and how your data stays with you;
 *   - FinalCta: the brand-gradient band with the closing line and buttons;
 *   - SiteFooter: logo, builder credit and links.
 *
 * DESIGN DECISIONS
 * ----------------
 * - The limits are written plainly and kept in full: naming a known weakness is
 *   part of the pitch (docs/research/02), not small print.
 * - The final band is the page's one large use of the brand gradient; white
 *   text on it is within the contrast rule (white on violet/blue ≥ 4.5:1).
 * - The footer keeps extra room at the bottom so the floating copilot launcher
 *   (bottom-left, ~80 × 80 px, added later) never covers its content.
 * - The builder is credited as an individual: hackathon SNH-AI-01 is
 *   individual participation; AI assistance is disclosed, as the rules allow.
 */

import type { CSSProperties } from 'react';
import Link from 'next/link';
import { FileCsv, LockSimple, ShieldCheck, WarningCircle } from '@phosphor-icons/react/ssr';
import { Logo } from '@/components/ui/Mark';
import { CtaLink } from './ui';

/** "What it cannot do" and "Your data stays with you", as two cards. */
export function LimitsSection() {
  return (
    <section aria-labelledby="limits-h" className="bg-card">
      <div data-stagger className="mx-auto grid max-w-[1240px] grid-cols-1 gap-5 px-5 py-24 md:px-8 md:py-28 lg:grid-cols-2">
        <div data-reveal className="rounded-[var(--r-xl)] bg-paper p-7 ring-1 ring-line sm:p-10">
          <span aria-hidden className="grid h-12 w-12 place-items-center rounded-[var(--r-sm)] bg-caution-fill text-ink">
            <WarningCircle size={26} weight="duotone" />
          </span>
          <h2 id="limits-h" className="mt-5 font-display text-[34px] leading-[1.05] text-ink sm:text-[40px]">
            What it cannot do
          </h2>
          <ul className="mt-6 space-y-3.5 text-[15.5px] leading-relaxed text-ink-2">
            {[
              'It assumes every important cause is measured. A hidden common cause can still fool it.',
              'Its tests look for roughly linear relationships; strongly non-linear effects can be missed.',
              'Weak links in short or noisy data can be missed; the self-grading table shows where.',
              'On an uploaded file there is no simulator, so no experiments: some link directions stay unknown, and it says so.',
            ].map((t) => (
              <li key={t} className="flex gap-3">
                <span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-caution-fill ring-2 ring-caution-fill/30" />
                {t}
              </li>
            ))}
          </ul>
        </div>

        <div data-reveal className="rounded-[var(--r-xl)] bg-teal-soft p-7 sm:p-10">
          <span aria-hidden className="grid h-12 w-12 place-items-center rounded-[var(--r-sm)] bg-teal-fill text-ink">
            <ShieldCheck size={26} weight="duotone" />
          </span>
          <h2 className="mt-5 font-display text-[34px] leading-[1.05] text-ink sm:text-[40px]">Your data stays with you</h2>
          <ul className="mt-6 space-y-3.5 text-[15.5px] leading-relaxed text-ink-2">
            {[
              'The whole engine runs in a background thread of your browser tab. Uploaded files are never sent anywhere.',
              'No account, no cookies, no tracking.',
              'The optional AI copilot only sees the diagnosis summary it asks for, never your raw rows.',
            ].map((t) => (
              <li key={t} className="flex gap-3">
                <LockSimple size={18} weight="duotone" aria-hidden className="mt-1 shrink-0 text-teal" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/** The closing call to action on the brand gradient. */
export function FinalCta() {
  return (
    <section aria-labelledby="cta-h" className="px-5 py-20 md:px-8 md:py-24">
      <div data-reveal="scale" className="relative mx-auto max-w-[1176px] overflow-hidden rounded-[var(--r-xl)] bg-brand px-6 py-16 text-center shadow-glow sm:px-12 md:py-24">
        {/* Decorative: a soft dot field and an ember glow, the "root cause found" dot of the logo. */}
        <div aria-hidden className="dot-grid pointer-events-none absolute inset-0 opacity-60" style={{ '--dot': 'rgb(255 255 255 / .12)' } as CSSProperties} />
        <div aria-hidden className="pointer-events-none absolute -bottom-44 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-ember-fill/35 blur-3xl" />
        <div className="relative">
          <h2 id="cta-h" data-split className="mx-auto max-w-[18ch] font-display text-[40px] leading-[1.02] text-white sm:text-[56px] lg:text-[64px]">
            Stop fixing the loudest signal. Fix the cause.
          </h2>
          <p className="mx-auto mt-5 max-w-[52ch] text-[17px] leading-relaxed text-white sm:text-[18px]">
            Open the twin, watch it run its experiments, and see the fix it recommends, checked against a replay. All of it runs in your browser.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <CtaLink href="/twin" variant="light">
              Open the twin
            </CtaLink>
            <CtaLink href="/twin?upload=1" variant="ghostLight" arrow={false} icon={<FileCsv size={19} weight="duotone" aria-hidden />}>
              Try it on your own CSV
            </CtaLink>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Site footer: logo, credit, links. */
export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-paper">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-8 px-5 pb-28 pt-12 md:flex-row md:items-start md:justify-between md:px-8">
        <div className="max-w-[46ch]">
          <Link href="/" aria-label="CausalTwin home" className="-mx-1.5 -my-1 inline-block rounded-lg px-1.5 py-1">
            <Logo />
          </Link>
          <p className="mt-4 text-[14px] leading-relaxed text-ink-2">
            {/* Credit line, written out literally (the challenge name stays on one line). */}
            Built by Harshit Kumar for hackathon challenge <span className="whitespace-nowrap">SpectoV SNH-AI-01</span>
          </p>
        </div>
        {/* The app link on its own line, then the four page sections in an even 2 × 2 grid. */}
        <nav aria-label="Footer" className="flex flex-col gap-3 text-[14px]">
          <Link href="/twin" className="font-semibold text-ink underline-offset-4 hover:underline">
            Open the twin
          </Link>
          <ul className="grid grid-cols-2 gap-x-12 gap-y-2">
            {[
              { href: '#impact', label: 'Impact' },
              { href: '#method', label: 'Method' },
              { href: '#accuracy', label: 'Accuracy' },
              { href: '#scale', label: 'Scale' },
            ].map((l) => (
              <li key={l.href}>
                <a href={l.href} className="text-ink-2 underline-offset-4 hover:text-ink hover:underline">
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
