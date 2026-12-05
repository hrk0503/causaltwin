/**
 * @file MethodSection.tsx
 * @module components/landing/MethodSection
 *
 * "Six steps, from raw sensor logs to a fix you can trust": a vertical timeline.
 *
 * DESIGN DECISIONS
 * ----------------
 * - A rail runs through the six step icons and DRAWS itself as the visitor
 *   scrolls (ScrollMotion `data-draw`). Its gradient walks through the colour
 *   meanings in the order the method uses them: evidence (signal) → model
 *   (violet) → cause (ember) → fix and verification (teal).
 * - Each step quotes the real number from the hero run (tests run, bootstrap
 *   rounds, experiments, ensemble refits, the root cause's share, the fix and its
 *   replay), so the method reads as a log of what actually happened.
 * - The rail is an SVG with a 0..100 user-space height and
 *   preserveAspectRatio="none": its x scale stays 1, so the stroke width does not
 *   distort, and its length (what data-draw measures) matches what is drawn.
 */

import type { ReactNode } from 'react';
import { Crosshair, Cube, Flask, Graph, Path, SealCheck, Wrench } from '@phosphor-icons/react/ssr';
import type { AnalysisResult } from '@/engine/analyze';
import { formatCount, formatRisk, formatSignedPercent } from '@/lib/format';
import { Count, Eyebrow, SectionIntro } from './ui';

/** Colour meaning of one step: soft tile + text-safe icon colour. */
const STEP_TONE = {
  signal: { tile: 'bg-signal-soft text-signal ring-signal-fill/30', text: 'text-signal' },
  violet: { tile: 'bg-violet-soft text-violet-ink ring-violet-fill/30', text: 'text-violet' },
  ember: { tile: 'bg-ember-soft text-ember-ink ring-ember-fill/30', text: 'text-ember' },
  teal: { tile: 'bg-teal-soft text-teal-ink ring-teal-fill/30', text: 'text-teal' },
} as const;

/** One step of the method, with the number that proves it ran. */
interface Step {
  title: string;
  body: string;
  tone: keyof typeof STEP_TONE;
  icon: ReactNode;
  stat: ReactNode;
  statLabel: string;
}

/** The method timeline. Every number comes from the hero run. */
export function MethodSection({ hero }: { hero: AnalysisResult }) {
  const label = (id: string) => hero.variables.find((v) => v.id === id)?.label ?? id;
  const experiments = hero.experiments?.experiments.length ?? 0;
  const confirmedLinks = hero.experiments?.verifiedEdges.length ?? 0;
  const root = hero.attribution.contributions.find((c) => c.causal && c.contribution > 0);
  const fix = hero.recommendation.fixes[0];
  const check = hero.predictionCheck;
  const iconProps = { size: 24, weight: 'duotone', 'aria-hidden': true } as const;

  const steps: Step[] = [
    {
      title: 'Discover the graph',
      body: `The PC-stable algorithm tests which signals stay related once the others are accounted for, corrected for the autocorrelation of time series. ${hero.stats.bootstrapRounds} bootstrap re-runs give every link a stability score.`,
      tone: 'signal',
      icon: <Graph {...iconProps} />,
      stat: <Count mono={false} value={hero.stats.testsRun} />,
      statLabel: 'independence tests',
    },
    {
      title: 'Run experiments',
      body: `Passive data cannot tell cause from coincidence. An agent picks the experiments that settle the most open questions and runs them on the simulator, each holding one variable low and then high. Here they confirmed ${confirmedLinks} links.`,
      tone: 'signal',
      icon: <Flask {...iconProps} />,
      stat: <Count mono={false} value={experiments} />,
      statLabel: 'A/B experiments on the twin',
    },
    {
      title: 'Fit the twin',
      body: 'A structural causal model is fitted on the confirmed graph, then refitted on resampled data, so every prediction comes with a 90% range instead of a single guess.',
      tone: 'violet',
      icon: <Cube {...iconProps} />,
      stat: <Count mono={false} value={hero.stats.ensembleRounds} />,
      statLabel: 'ensemble refits',
    },
    {
      title: 'Explain the failure',
      body: root
        ? `Each variable is credited only for its own change, not for what its causes did to it, so the fault is traced to its source. Risk rose from ${formatRisk(hero.attribution.referenceRisk)} to ${formatRisk(hero.attribution.currentRisk)}; restoring ${label(root.variableId).toLowerCase()} alone to its healthy level would cut today’s risk by ${(root.contribution * 100).toFixed(1)} points.${
            // Single-factor counterfactuals need not add up to the net rise (see engine/causal/attribution.ts):
            // say so when one cause alone exceeds the rise, so the two numbers never look contradictory.
            root.contribution > hero.attribution.currentRisk - hero.attribution.referenceRisk
              ? ' That is more than the net rise, because other changes in the same window partly offset it.'
              : ''
          }`
        : 'Each variable is credited only for its own change, not for what its causes did to it, so the fault is traced to its source rather than to the symptom next to the failure.',
      tone: 'ember',
      icon: <Crosshair {...iconProps} />,
      stat: root ? <Count mono={false} value={Number((root.contribution * 100).toFixed(1))} decimals={1} suffix=" pts" /> : <span className="tabular-nums">—</span>,
      statLabel: root ? `less risk if ${label(root.variableId).toLowerCase()} alone were restored` : 'no single root cause',
    },
    {
      title: 'Find the smallest fix',
      body: 'Every lever an operator controls is searched in 1% steps for the smallest change that brings risk to the target. Levers an experiment proved useless are never recommended.',
      tone: 'teal',
      icon: <Wrench {...iconProps} />,
      stat: fix ? <span className="tabular-nums">{formatSignedPercent(fix.percent)}</span> : <span className="tabular-nums">—</span>,
      statLabel: fix ? label(fix.variableId).toLowerCase() : 'no lever reaches the target',
    },
    {
      title: 'Check its own prediction',
      body: check
        ? `On simulated systems the fix is replayed on the real simulator with the same random seed. Here the twin predicted ${formatRisk(check.predictedRisk)} and the replay gave ${formatRisk(check.actualRisk)}.`
        : 'On simulated systems the fix is replayed on the real simulator with the same random seed, and the gap is reported.',
      tone: 'teal',
      icon: <SealCheck {...iconProps} />,
      stat: check ? (
        <Count mono={false} value={Number((Math.abs(check.predictedRisk - check.actualRisk) * 100).toFixed(1))} decimals={1} suffix=" pts" />
      ) : (
        <span className="tabular-nums">—</span>
      ),
      statLabel: 'gap, prediction vs replay',
    },
  ];

  return (
    <section id="method" aria-labelledby="method-h" className="scroll-mt-20 bg-card">
      {/* Wide screens: the intro stays pinned on the left while the timeline scrolls on the right. */}
      <div className="mx-auto grid max-w-[1240px] grid-cols-1 gap-x-16 gap-y-14 px-5 py-24 md:px-8 md:py-32 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <SectionIntro
            id="method-h"
            layout="stack"
            eyebrow={
              <Eyebrow tone="signal" icon={<Path size={15} weight="duotone" aria-hidden />}>
                Method
              </Eyebrow>
            }
            title="Six steps, from raw sensor logs to a fix you can trust."
            lead={`Every number here is from the CNC Line 4 run at the top of this page: ${formatCount(hero.dataset.samples)} minutes of data from ${hero.variables.length} signals, analysed by the same code your browser runs.`}
          />
        </div>

        {/* The rail sits in a wrapper next to the list (an <ol> may only contain <li>). */}
        <div className="relative">
          {/* The rail: grey track plus a colour line that draws as you scroll.
              The SVG fills a positioned wrapper (h-full) instead of being stretched by
              top/bottom itself: an absolutely positioned <svg> is a replaced element, so
              with height:auto it keeps its intrinsic 4:100 ratio (4px wide → 100px tall)
              and the rail stopped after the first step. */}
          <div aria-hidden className="absolute bottom-10 left-[20px] top-10 w-1 sm:left-[26px]">
            <svg className="block h-full w-full overflow-visible" viewBox="0 0 4 100" preserveAspectRatio="none">
              <defs>
                <linearGradient id="method-rail" x1="0" y1="0" x2="0" y2="100" gradientUnits="userSpaceOnUse">
                  <stop offset="0" stopColor="var(--signal-fill)" />
                  <stop offset="0.38" stopColor="var(--violet-fill)" />
                  <stop offset="0.62" stopColor="var(--ember-fill)" />
                  <stop offset="1" stopColor="var(--teal-fill)" />
                </linearGradient>
              </defs>
              <path d="M2 0 V100" stroke="var(--line)" strokeWidth="2" fill="none" />
              {/* Butt caps: the SVG is stretched vertically, so a round cap would become a
                  tall ellipse (and a dot would show at the top before any drawing). */}
              <path data-draw d="M2 0 V100" stroke="url(#method-rail)" strokeWidth="3" strokeLinecap="butt" fill="none" />
            </svg>
          </div>

          <ol className="relative">
            {steps.map((s, i) => (
              <li key={s.title} data-reveal className="relative grid grid-cols-[44px_minmax(0,1fr)] gap-x-3 pb-10 last:pb-0 sm:grid-cols-[56px_minmax(0,1fr)] sm:gap-x-7 sm:pb-12">
                <span className={`relative z-10 grid h-11 w-11 place-items-center sm:h-14 sm:w-14 rounded-[var(--r-md)] ring-4 ring-card ${STEP_TONE[s.tone].tile}`}>{s.icon}</span>
                <div className="group rounded-[var(--r-lg)] bg-paper p-4 ring-1 ring-line transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-card sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                    <div>
                      <p className={`num text-[12.5px] font-semibold ${STEP_TONE[s.tone].text}`}>Step {String(i + 1).padStart(2, '0')}</p>
                      <h3 className="mt-1 font-display text-[22px] leading-tight text-ink">{s.title}</h3>
                    </div>
                    {/* The step's proof number. */}
                    <div className="text-right max-sm:text-left">
                      <p className="font-display text-[30px] leading-none text-ink">{s.stat}</p>
                      <p className="mt-1 text-[12.5px] text-ink-2">{s.statLabel}</p>
                    </div>
                  </div>
                  <p className="mt-3 text-[15px] leading-relaxed text-ink-2">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
