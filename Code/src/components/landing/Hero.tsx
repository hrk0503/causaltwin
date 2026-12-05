/**
 * @file Hero.tsx
 * @module components/landing/Hero
 *
 * The first screen: the promise (h1), what it does, two calls to action, a trust
 * row, and the product itself, the real causal graph from the build-time run
 * inside an app-window frame, with four "story chips" orbiting it.
 *
 * DESIGN DECISIONS
 * ----------------
 * - The hero visual IS the product: the graph is the engine's own output for
 *   CNC Line 4, not an illustration. The chips quote numbers from the same run.
 * - Each chip carries one colour meaning: ember = the cause, caution (with the
 *   tape stripes) = the decoy, signal = experiments, teal = the verified fix.
 * - On wide screens the chips float around the frame (the only perpetual motion
 *   besides the signal pulses on the causal path). Below `lg` they become a calm
 *   2-column grid under the frame: no overflow and no floating at 375 px.
 * - The background is soft blurred colour blobs plus a masked dot grid, all
 *   decorative and aria-hidden; one blob drifts with a light parallax.
 */

import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { CheckCircle, Compass, FileCsv, Flask, Gift, LockSimple, UserCircleMinus, Warning } from '@phosphor-icons/react/ssr';
import { CausalGraph } from '@/components/graph/CausalGraph';
import type { AnalysisResult } from '@/engine/analyze';
import { formatRisk, formatSignedPercent } from '@/lib/format';
import { CtaLink } from './ui';
import styles from './landing.module.css';

/** Placement of each chip around the frame on wide screens (below lg they flow in a grid). */
// Chips sit on the frame's edges (over the window chrome and below the caption), never over graph nodes.
const CHIP_POSITION = ['lg:-left-8 lg:top-0', 'lg:-right-6 lg:top-6', 'lg:-left-6 lg:bottom-3', 'lg:-right-8 lg:-bottom-1'] as const;

/**
 * One story chip. The outer element enters once (ScrollMotion `data-reveal`);
 * the inner element floats (global `.float-y`, phase-shifted by `--i`). They are
 * separate elements because both animations use `transform`.
 */
function StoryChip({
  index,
  accent,
  icon,
  title,
  children,
  stripes = false,
}: {
  index: number;
  accent: string;
  icon: ReactNode;
  title: string;
  children: ReactNode;
  stripes?: boolean;
}) {
  return (
    <li data-reveal="scale" className={`lg:absolute lg:z-10 ${CHIP_POSITION[index]}`}>
      <div
        className={`float-y ${styles.noFloatBelowLg} relative h-full overflow-hidden rounded-[var(--r-md)] bg-card p-3 pl-4 shadow-float ring-1 ring-line transition-transform duration-200 hover:-translate-y-0.5 lg:w-[232px]`}
        style={{ '--i': index } as CSSProperties}
      >
        {/* Colour edge: the chip's meaning at a glance (caution tape for the decoy). */}
        <span aria-hidden className={`absolute inset-y-0 left-0 w-1.5 ${stripes ? 'caution-stripes' : accent}`} />
        <p className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-2">
          {icon}
          {title}
        </p>
        <div className="mt-1 text-[14px] leading-snug text-ink">{children}</div>
      </div>
    </li>
  );
}

/** The hero section. All numbers come from the build-time run in `hero`. */
export function Hero({ hero }: { hero: AnalysisResult }) {
  const label = (id: string) => hero.variables.find((v) => v.id === id)?.label ?? id;
  // The root cause the attribution names: the first causal contributor that raised risk.
  const root = hero.attribution.contributions.find((c) => c.causal && c.contribution > 0);
  // The loudest decoy: most correlated variable an experiment proved harmless (same rule as the graph's "decoy" label).
  const decoy = hero.variables
    .filter((v) => v.id !== hero.outcomeId && v.verdict === 'no-effect' && Math.abs(v.correlationWithOutcome) >= 0.2)
    .sort((a, b) => Math.abs(b.correlationWithOutcome) - Math.abs(a.correlationWithOutcome))[0];
  const experiments = hero.experiments?.experiments.length ?? 0;
  const refuted = hero.variables.filter((v) => v.verdict === 'no-effect').length;
  const confirmed = hero.variables.filter((v) => v.verdict === 'causes-failure').length;
  const fix = hero.recommendation.fixes[0];
  const check = hero.predictionCheck;

  return (
    <section aria-labelledby="hero-h" className="relative isolate overflow-hidden">
      {/* ── Decorative background: colour blobs + a fading dot field ── */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className={`${styles.blob} left-[-8%] top-[-6%] h-[420px] w-[420px] bg-violet-fill/45`} />
        <div className={`${styles.blob} right-[-6%] top-[8%] h-[460px] w-[520px] bg-signal-fill/35`} data-parallax="0.25" />
        <div className={`${styles.blob} bottom-[-10%] left-[38%] h-[360px] w-[420px] bg-ember-fill/30`} />
        <div className={`dot-grid ${styles.fadeMask} absolute inset-0`} />
      </div>

      <div className="mx-auto grid max-w-[1240px] grid-cols-1 items-center gap-x-14 gap-y-14 px-5 pb-20 pt-10 md:px-8 md:pb-28 md:pt-16 lg:items-start lg:pt-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* ── Promise and actions ── (top-aligned on wide screens so the CTAs stay clear of the bottom-left copilot launcher) */}
        <div className="lg:pt-12">
          <p
            data-reveal
            className="inline-flex items-center gap-2 rounded-full bg-card/80 py-1 pl-1 pr-3 text-[13px] font-medium text-ink-2 shadow-card ring-1 ring-line backdrop-blur"
          >
            <span className="shrink-0 whitespace-nowrap rounded-full bg-ink px-2 py-0.5 text-[11.5px] font-semibold text-white">Causal AI</span>
            Finds causes by running its own experiments
          </p>
          <h1 id="hero-h" data-split className="mt-6 font-display text-[46px] leading-[0.98] text-ink sm:text-[62px] lg:text-[58px] xl:text-[66px]">
            Dashboards show what moved. <span className="text-ember">CausalTwin finds what caused it.</span>
          </h1>
          <p data-reveal data-reveal-delay="0.2" className="mt-7 max-w-[54ch] text-[17px] leading-relaxed text-ink-2 sm:text-[18.5px]">
            It learns how a machine or service works from its sensor logs, runs its own experiments on a digital twin to tell causes from decoys, names the root cause of the
            failures, and finds the smallest change that stops them. Then it replays the system to check its own prediction.
          </p>
          <div data-reveal data-reveal-delay="0.3" className="mt-9 flex flex-wrap items-center gap-3">
            <CtaLink href="/twin">Diagnose a failing machine</CtaLink>
            <CtaLink href="/twin?upload=1" variant="secondary" arrow={false} icon={<FileCsv size={19} weight="duotone" aria-hidden className="text-signal" />}>
              Use your own CSV
            </CtaLink>
            {/* For judges and first-time visitors: opens the workspace and starts the guided tour. */}
            <Link
              href="/twin?tour=1"
              className="group inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-[15px] font-semibold text-violet-ink transition-colors hover:bg-violet-soft"
            >
              <Compass size={19} weight="duotone" aria-hidden className="transition-transform duration-300 group-hover:rotate-45" />
              Take the 1-minute tour
            </Link>
          </div>
          {/* Trust row: the three objections a first-time visitor has. */}
          <ul data-reveal data-reveal-delay="0.4" className="mt-8 flex flex-wrap gap-x-6 gap-y-2.5 text-[14px] font-medium text-ink-2">
            <li className="flex items-center gap-2">
              <Gift size={19} weight="duotone" aria-hidden className="text-violet" /> Free
            </li>
            <li className="flex items-center gap-2">
              <UserCircleMinus size={19} weight="duotone" aria-hidden className="text-signal" /> No sign-up
            </li>
            <li className="flex items-center gap-2">
              <LockSimple size={19} weight="duotone" aria-hidden className="text-teal" /> Data never leaves your tab
            </li>
          </ul>
        </div>

        {/* ── The product: real graph in an app frame, with story chips ── */}
        <div className="relative lg:pb-[92px] lg:pt-14">
          <figure
            data-reveal="scale"
            className="relative m-0 overflow-hidden rounded-[var(--r-lg)] bg-card shadow-[0_2px_6px_rgb(16_24_56/0.06),0_40px_80px_-30px_rgb(16_24_56/0.4)] ring-1 ring-line"
          >
            {/* Window chrome: traffic lights, an address pill and a live badge. */}
            <div aria-hidden className="flex items-center gap-3 border-b border-line bg-paper/70 px-4 py-2.5">
              <span className="flex gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-ember-fill/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-caution-fill/90" />
                <span className="h-2.5 w-2.5 rounded-full bg-teal-fill/80" />
              </span>
              <span className="num min-w-0 flex-1 truncate rounded-full bg-card px-3 py-1 text-center text-[11.5px] text-muted ring-1 ring-line">
                causaltwin / twin / cnc-line-4
              </span>
              <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-teal-ink">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inset-0 rounded-full bg-teal-fill" />
                </span>
                Diagnosed
              </span>
            </div>
            <CausalGraph
              className="px-2 pb-1 pt-3 sm:px-3"
              variables={hero.variables}
              edges={hero.graph}
              outcomeId={hero.outcomeId}
              label="Causal graph the twin discovered for the CNC Line 4 example"
            />
            <figcaption className="border-t border-line bg-paper/50 px-5 py-4">
              <p className="text-[15px] font-semibold leading-snug text-ink">{hero.narrative.headline}</p>
              <p className="mt-1 text-[12.5px] text-muted">
                Live output of the engine on the built-in CNC Line 4 system: {experiments} experiments, {confirmed} causes confirmed, {refuted} decoys refuted.
              </p>
            </figcaption>
          </figure>

          {/* Story chips: a grid under the frame on small screens, orbiting it on wide ones. */}
          <ul data-stagger aria-label="What this run found" className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:contents">
            {root && (
              <StoryChip index={0} accent="bg-ember-fill" icon={<Warning size={15} weight="duotone" aria-hidden className="text-ember" />} title="Root cause">
                <span className="font-semibold">{label(root.variableId)}</span>{' '}
                <span className="num text-[12.5px] font-semibold text-ember">{formatSignedPercent(root.driftPercent)}</span>
                <span className="mt-0.5 block text-[12.5px] text-ink-2">Changed since the healthy past</span>
              </StoryChip>
            )}
            {decoy && (
              <StoryChip index={1} accent="" stripes icon={<Warning size={15} weight="duotone" aria-hidden className="text-caution" />} title="Decoy refuted">
                <span className="font-semibold">{decoy.label}</span>{' '}
                <span className="num text-[12.5px] font-semibold text-caution">r {decoy.correlationWithOutcome.toFixed(2)}</span>
                <span className="mt-0.5 block text-[12.5px] text-ink-2">Moves with failures, no effect</span>
              </StoryChip>
            )}
            <StoryChip index={2} accent="bg-signal-fill" icon={<Flask size={15} weight="duotone" aria-hidden className="text-signal" />} title="Evidence">
              <span className="font-semibold">
                <span className="num text-signal">{experiments}</span> experiments
              </span>
              <span className="mt-0.5 block text-[12.5px] text-ink-2">A/B tests run on the twin</span>
            </StoryChip>
            {fix && check && (
              <StoryChip index={3} accent="bg-teal-fill" icon={<CheckCircle size={15} weight="duotone" aria-hidden className="text-teal" />} title="Smallest fix">
                <span className="font-semibold">
                  {label(fix.variableId)} <span className="num text-teal">{formatSignedPercent(fix.percent)}</span>
                </span>
                <span className="mt-0.5 block text-[12.5px] text-ink-2">
                  Risk <span className="num">{formatRisk(check.observedRisk)}</span> → predicted <span className="num">{formatRisk(check.predictedRisk)}</span> → replayed{' '}
                  <span className="num font-semibold text-teal">{formatRisk(check.actualRisk)}</span>
                </span>
              </StoryChip>
            )}
          </ul>
        </div>
      </div>
    </section>
  );
}
