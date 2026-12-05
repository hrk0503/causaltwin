/**
 * @file page.tsx
 * @module app/(landing)
 *
 * The landing page. A server component: it renders to static HTML at build time,
 * using numbers the real engine computed during the build (see lib/showcase.ts),
 * so search engines and first-time visitors get the full story as plain HTML.
 *
 * STRUCTURE (each section lives in components/landing/)
 * -----------------------------------------------------
 *   SiteHeader          sticky header (tiny client island: scroll-aware background)
 *   Hero                the promise + the real causal graph with story chips
 *   CorrelationSection  "The loudest signal is often the wrong one"
 *   ImpactSection       "If you had followed the dashboard" (decoy vs fix, replayed)
 *   MethodSection       six steps, with the run's real numbers
 *   AccuracySection     self-grading over 20 seeds per system (dark)
 *   ScaleSection        why it scales, architecture, measured benchmark, roadmap
 *   LimitsSection       honest limits and privacy
 *   FinalCta + footer
 *
 * MOTION
 * ------
 * Sections only declare motion with data attributes; two client islands mounted
 * once at the end animate them: ScrollMotion (reveals, split headings, counters,
 * parallax, line drawing) and LandingMotion (growing bars). With reduced motion
 * or without JavaScript the page is simply static and complete.
 *
 * ACCESSIBILITY
 * -------------
 * One h1 (hero), one h2 per section, h3 inside; every section is labelled by its
 * heading; `id="main"` is the skip link's target. The bottom-left corner is left
 * free for the floating copilot launcher.
 */

import { ScrollMotion } from '@/components/motion/ScrollMotion';
import { AccuracySection } from '@/components/landing/AccuracySection';
import { FinalCta, LimitsSection, SiteFooter } from '@/components/landing/Closing';
import { CorrelationSection } from '@/components/landing/CorrelationSection';
import { Hero } from '@/components/landing/Hero';
import { ImpactSection } from '@/components/landing/ImpactSection';
import { LandingMotion } from '@/components/landing/LandingMotion';
import { MethodSection } from '@/components/landing/MethodSection';
import { ScaleSection } from '@/components/landing/ScaleSection';
import { SiteHeader } from '@/components/landing/SiteHeader';
import { getShowcase } from '@/lib/showcase';
import { SITE, SITE_URL } from '@/lib/site';

/** The landing page (static; all figures from the build-time engine run). */
export default async function LandingPage() {
  const { hero, grades, impact, benchmark } = await getShowcase();

  // Structured data: tells search engines this is a free web application.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: SITE.name,
    url: SITE_URL,
    description: SITE.description,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Any (runs in the browser)',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    creator: { '@type': 'Person', name: 'Harshit Kumar' },
    featureList: [
      'Causal discovery from time-series sensor data',
      'Autonomous experiment agent on a digital twin',
      'Root-cause attribution',
      'Smallest-fix recommendation with confidence intervals',
      'Self-grading against known ground truth',
      'Runs locally; data never leaves the browser',
    ],
  };

  return (
    // `relative`: the header's scroll sentinel is positioned against this wrapper.
    <div className="relative min-h-dvh bg-paper text-ink">
      {/* JSON-LD: `<` is escaped so the payload can never close the script tag. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      <SiteHeader />

      <main id="main">
        <Hero hero={hero} />
        <CorrelationSection hero={hero} />
        <ImpactSection impact={impact} grades={grades} />
        <MethodSection hero={hero} />
        <AccuracySection grades={grades} />
        <ScaleSection benchmark={benchmark} />
        <LimitsSection />
        <FinalCta />
      </main>

      <SiteFooter />

      {/* Motion islands: mounted once, after all the content they animate. */}
      <ScrollMotion />
      <LandingMotion />
    </div>
  );
}
