'use client';

/**
 * @file SiteHeader.tsx
 * @module components/landing/SiteHeader
 *
 * The landing page's sticky header: logo, anchor navigation and the main call
 * to action. It is transparent over the hero and turns into a translucent,
 * blurred bar once the page has scrolled.
 *
 * WHY A CLIENT ISLAND
 * -------------------
 * "Has the page scrolled?" is detected with an IntersectionObserver on a 1 px
 * sentinel at the top of the page, not with a scroll handler (the design system
 * forbids scroll listeners). CSS scroll-driven animations could do this without
 * JavaScript, but they are not supported in every browser yet; the observer is
 * a few lines and works everywhere. Without JavaScript the header simply stays
 * transparent, which is still readable: the page behind it is light.
 */

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from '@phosphor-icons/react';
import { Logo } from '@/components/ui/Mark';

/** In-page sections linked from the header, in page order. */
const NAV = [
  { href: '#impact', label: 'Impact' },
  { href: '#method', label: 'Method' },
  { href: '#accuracy', label: 'Accuracy' },
  { href: '#scale', label: 'Scale' },
] as const;

/** Sticky landing header with a scroll-aware background. */
export function SiteHeader() {
  const sentinel = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    // The sentinel leaves the viewport as soon as the page scrolls past ~8 px.
    const io = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <>
      {/* Invisible marker at the very top of the page (the root wrapper is relative). */}
      <div ref={sentinel} aria-hidden className="pointer-events-none absolute left-0 top-0 h-2 w-px" />
      <header
        className={`sticky top-0 z-30 transition-[background-color,box-shadow,backdrop-filter] duration-300 ease-[var(--ease-out)] ${
          scrolled ? 'bg-paper/75 shadow-[0_1px_0_var(--line),0_10px_30px_-20px_rgb(16_24_56/0.35)] backdrop-blur-xl backdrop-saturate-150' : 'bg-transparent'
        }`}
      >
        <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-4 px-5 md:h-[72px] md:px-8">
          <Link href="/" aria-label="CausalTwin home" className="-mx-1.5 -my-1 rounded-lg px-1.5 py-1">
            <Logo />
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1">
            <ul className="flex items-center gap-0.5 max-md:hidden">
              {NAV.map((item) => (
                <li key={item.href}>
                  <a href={item.href} className="rounded-full px-3.5 py-2 text-[14px] font-medium text-ink-2 transition-colors duration-150 hover:bg-ink/5 hover:text-ink">
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
            <Link
              href="/twin"
              className="group ml-2 inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[14px] font-semibold text-white transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-px hover:bg-[#1d2440] hover:shadow-[0_8px_20px_-8px_rgb(11_16_32/0.6)] active:scale-[0.97]"
            >
              Open the twin
              <ArrowRight size={15} weight="bold" aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          </nav>
        </div>
      </header>
    </>
  );
}
