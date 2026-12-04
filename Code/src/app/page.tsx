/**
 * @file page.tsx
 * @module app/(landing)
 *
 * The landing page. A server component: it renders to static HTML at build time,
 * using numbers the real engine computed during the build (see lib/showcase.ts),
 * so search engines and first-time visitors get the full story with zero
 * client-side JavaScript beyond the small animated graph.
 */

import Link from 'next/link';
import { ArrowRight, FileCsv, LockSimple } from '@phosphor-icons/react/ssr';
import { CausalGraph } from '@/components/graph/CausalGraph';
import { Mark } from '@/components/ui/Mark';
import { formatCount, formatRisk, formatSignedPercent } from '@/lib/format';
import { getShowcase } from '@/lib/showcase';
import { SITE, SITE_URL } from '@/lib/site';

const pct = (x: number) => `${Math.round(x * 100)}%`;

export default async function LandingPage() {
  const { hero, scores } = await getShowcase();
  const label = (id: string) => hero.variables.find((v) => v.id === id)?.label ?? id;
  const lower = (id: string) => label(id).toLowerCase();
  const fix = hero.recommendation.fixes[0];
  const check = hero.predictionCheck;
  const ranked = hero.variables.filter((v) => v.id !== hero.outcomeId).sort((a, b) => Math.abs(b.correlationWithOutcome) - Math.abs(a.correlationWithOutcome));
  const experiments = hero.experiments?.experiments.length ?? 0;
  // Planted decoys that the experiments refuted (the story of the section below).
  const decoys = ranked.filter((v) => v.verdict === 'no-effect' && Math.abs(v.correlationWithOutcome) >= 0.2);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const allRootsRight = scores.every((s) => s.rootCauseCorrect);
  const allDecoysRefuted = scores.every((s) => s.decoysRefuted);
  const maxPredErr = Math.max(...scores.map((s) => s.predictionError ?? 0));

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
    featureList: [
      'Causal discovery from time-series sensor data',
      'Autonomous experiment agent on a digital twin',
      'Root-cause attribution',
      'Smallest-fix recommendation with confidence intervals',
      'Runs locally; data never leaves the browser',
    ],
  };

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      <header className="mx-auto flex max-w-[1200px] items-center justify-between px-5 py-5 md:px-8">
        <Link href="/" className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em]">
          <Mark />
          CausalTwin
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1 text-[13.5px]">
          <a href="#method" className="rounded-full px-3 py-1.5 text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink max-sm:hidden">
            Method
          </a>
          <a href="#accuracy" className="rounded-full px-3 py-1.5 text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink max-sm:hidden">
            Accuracy
          </a>
          <Link
            href="/twin"
            className="ml-1 inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 font-medium text-paper transition-[background-color,transform] hover:bg-[#33302a] active:scale-[0.97]"
          >
            Open the twin <ArrowRight size={14} aria-hidden />
          </Link>
        </nav>
      </header>

      <main id="main">
        {/* ── Hero ─────────────────────────────────────────────────────── */}
        <section className="mx-auto grid max-w-[1200px] items-center gap-x-12 gap-y-10 px-5 pb-20 pt-8 md:px-8 md:pt-14 lg:grid-cols-[1fr_1.05fr]">
          <div>
            <h1 className="font-display text-[44px] leading-[1.02] tracking-[-0.02em] text-ink sm:text-[58px] lg:text-[64px]">
              Dashboards show what moved. <em className="text-ember">CausalTwin finds what caused it.</em>
            </h1>
            <p className="mt-6 max-w-[52ch] text-pretty text-[17px] leading-relaxed text-ink-2">
              It learns how a machine or service works from its sensor data, runs its own experiments on a digital twin to confirm it, names the root cause of the failures, and
              finds the smallest change that stops them. All in your browser.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/twin"
                className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-[15px] font-medium text-paper transition-[background-color,transform] hover:bg-[#33302a] active:scale-[0.97]"
              >
                Diagnose a failing machine <ArrowRight size={16} aria-hidden />
              </Link>
              <Link
                href="/twin"
                className="inline-flex h-11 items-center gap-2 rounded-full border border-line-2 bg-card px-5 text-[15px] font-medium text-ink transition-[border-color,background-color,transform] hover:border-ink-2 active:scale-[0.97]"
              >
                <FileCsv size={17} aria-hidden /> Use your own CSV
              </Link>
            </div>
            <p className="mt-5 flex items-center gap-1.5 text-[13px] text-muted">
              <LockSimple size={14} aria-hidden /> Free, no sign-up. Your data never leaves the tab.
            </p>
          </div>

          <figure className="m-0 rounded-[var(--r-lg)] border border-line bg-card shadow-float">
            <CausalGraph
              className="px-2 pt-3"
              variables={hero.variables}
              edges={hero.graph}
              outcomeId={hero.outcomeId}
              label={`Causal graph the twin discovered for ${SITE.name}'s CNC Line 4 example`}
            />
            <figcaption className="border-t border-line px-5 py-4">
              <p className="text-[15px] font-medium leading-snug text-ink">{hero.narrative.headline}</p>
              {fix && check && (
                <p className="mt-1.5 text-[13px] text-muted">
                  Fix: {lower(fix.variableId)} <span className="num text-teal-ink">{formatSignedPercent(fix.percent)}</span>. Twin predicted{' '}
                  <span className="num text-ink">{formatRisk(check.predictedRisk)}</span> failure risk; a replay of the real system gave{' '}
                  <span className="num text-teal-ink">{formatRisk(check.actualRisk)}</span>.
                </p>
              )}
            </figcaption>
          </figure>
        </section>

        {/* ── Correlation vs causation ─────────────────────────────────── */}
        <section aria-labelledby="lies" className="border-y border-line bg-card">
          <div className="mx-auto max-w-[1200px] px-5 py-20 md:px-8">
            <h2 id="lies" className="max-w-[22ch] font-display text-[38px] leading-[1.05] tracking-[-0.015em] sm:text-[46px]">
              The loudest signal is often the wrong one.
            </h2>
            <p className="mt-5 max-w-[62ch] text-[16px] leading-relaxed text-ink-2">
              On CNC Line 4, {decoys.map((v) => `${v.label.toLowerCase()} (correlation ${Math.abs(v.correlationWithOutcome).toFixed(2)})`).join(' and ')} move with every overheat
              trip, so a correlation dashboard flags {decoys.length > 1 ? 'them' : 'it'}. The twin changed each suspect in a controlled experiment and watched what happened to the
              failures. {decoys.length > 1 ? 'Neither' : 'It'} made any difference.
            </p>

            <div className="mt-12 grid gap-10 md:grid-cols-2">
              <div>
                <h3 className="text-[15px] font-semibold">What a dashboard ranks</h3>
                <p className="mt-1 text-[13px] text-muted">Correlation with overheat trips</p>
                <ol className="mt-4 divide-y divide-line border-y border-line">
                  {ranked.map((v, i) => (
                    <li key={v.id} className="flex items-center justify-between gap-4 py-2.5 text-[14px]">
                      <span className="flex items-center gap-3">
                        <span className="num w-4 text-muted">{i + 1}</span>
                        {v.label}
                      </span>
                      <span className="num text-ink-2">{v.correlationWithOutcome.toFixed(2).replace('-', '−')}</span>
                    </li>
                  ))}
                </ol>
              </div>
              <div>
                <h3 className="text-[15px] font-semibold">What the experiments proved</h3>
                <p className="mt-1 text-[13px] text-muted">Change it, and does failure change?</p>
                <ol className="mt-4 divide-y divide-line border-y border-line">
                  {ranked.map((v) => (
                    <li key={v.id} className="flex items-center justify-between gap-4 py-2.5 text-[14px]">
                      <span>{v.label}</span>
                      {v.verdict === 'causes-failure' ? (
                        <span className="rounded-full bg-ember-soft px-2 py-0.5 text-[12px] font-medium text-ember-ink">causes failure</span>
                      ) : v.verdict === 'no-effect' ? (
                        <span className="rounded-full bg-stone-soft px-2 py-0.5 text-[12px] font-medium text-ink-2">no effect</span>
                      ) : (
                        <span className="text-[12.5px] text-muted">{v.causalPathToOutcome ? 'on the causal path' : 'not tested'}</span>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </section>

        {/* ── Method ───────────────────────────────────────────────────── */}
        <section id="method" aria-labelledby="method-h" className="mx-auto max-w-[1200px] scroll-mt-6 px-5 py-20 md:px-8">
          <h2 id="method-h" className="max-w-[24ch] font-display text-[38px] leading-[1.05] tracking-[-0.015em] sm:text-[46px]">
            Six steps, from raw sensor logs to a fix you can trust.
          </h2>
          <ol className="mt-12 grid gap-x-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            {[
              {
                t: 'Discover the graph',
                d: `The PC-stable algorithm tests which signals stay related once others are accounted for (${formatCount(hero.stats.testsRun)} independence tests here), corrected for the autocorrelation of time series. ${hero.stats.bootstrapRounds} bootstrap re-runs give every link a stability score.`,
              },
              {
                t: 'Run experiments',
                d: `Passive data cannot tell cause from coincidence. An agent picks the experiments that settle the most open questions and runs them on the simulator: ${experiments} experiments here, each holding one variable low and then high.`,
              },
              {
                t: 'Fit the twin',
                d: `A structural causal model is fitted on the confirmed graph, then refitted ${hero.stats.ensembleRounds} times on resampled data so every prediction comes with a 90% range.`,
              },
              {
                t: 'Explain the failure',
                d: 'Each variable is credited only for its own change, not for what its causes did to it, so the fault is traced to its source rather than to the symptom next to the failure.',
              },
              {
                t: 'Find the smallest fix',
                d: 'Every lever you control is searched in 1% steps for the smallest change that brings risk to target. Levers an experiment proved useless are never recommended.',
              },
              {
                t: 'Check its own prediction',
                d: check
                  ? `On simulated systems the fix is replayed on the real simulator with the same random seed. Here the twin predicted ${formatRisk(check.predictedRisk)} and the replay gave ${formatRisk(check.actualRisk)}.`
                  : 'On simulated systems the fix is replayed on the real simulator to check the prediction.',
              },
            ].map((s, i) => (
              <li key={s.t} className="grid grid-cols-[2.25rem_1fr] gap-x-2 border-t border-line py-6">
                <span className="num pt-0.5 text-[13px] text-muted">{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <h3 className="text-[17px] font-semibold tracking-[-0.01em]">{s.t}</h3>
                  <p className="mt-1.5 max-w-[56ch] text-[15px] leading-relaxed text-ink-2">{s.d}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* ── Self-grading ─────────────────────────────────────────────── */}
        <section id="accuracy" aria-labelledby="acc-h" className="scroll-mt-6 border-y border-line bg-card">
          <div className="mx-auto max-w-[1200px] px-5 py-20 md:px-8">
            <h2 id="acc-h" className="max-w-[24ch] font-display text-[38px] leading-[1.05] tracking-[-0.015em] sm:text-[46px]">
              It grades itself, in public.
            </h2>
            <p className="mt-5 max-w-[64ch] text-[16px] leading-relaxed text-ink-2">
              The built-in systems are simulated, so the true causal graph is known. These are the scores from {scores.length} independent runs, computed by the engine when this
              page was built. Across them, the experiments cut the total number of graph mistakes from <span className="num text-ink">{sum(scores.map((s) => s.shdBefore))}</span>{' '}
              to <span className="num text-teal-ink">{sum(scores.map((s) => s.shdAfter))}</span>.
            </p>

            <div className="mt-10 overflow-x-auto rounded-[var(--r-md)] border border-line">
              <table className="w-full min-w-[720px] border-collapse text-[14px]">
                <caption className="sr-only">Accuracy of the causal twin on simulated systems with known ground truth</caption>
                <thead className="bg-paper text-left text-[12.5px] text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-normal">
                      System
                    </th>
                    <th scope="col" className="px-4 py-3 font-normal">
                      Run
                    </th>
                    <th scope="col" className="px-4 py-3 font-normal">
                      Real links found
                    </th>
                    <th scope="col" className="px-4 py-3 font-normal">
                      Links that are real
                    </th>
                    <th scope="col" className="px-4 py-3 font-normal">
                      Mistakes (SHD), before → after experiments
                    </th>
                    <th scope="col" className="px-4 py-3 font-normal">
                      Root cause
                    </th>
                    <th scope="col" className="px-4 py-3 font-normal">
                      Fix prediction error
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {scores.map((s) => (
                    <tr key={`${s.scenario}-${s.seed}`} className="border-t border-line">
                      <th scope="row" className="px-4 py-2.5 text-left font-medium">
                        {s.scenario.split(' · ')[0]}
                      </th>
                      <td className="num px-4 py-2.5 text-ink-2">#{s.seed}</td>
                      <td className="num px-4 py-2.5">{pct(s.recallAfter)}</td>
                      <td className="num px-4 py-2.5">{pct(s.precisionAfter)}</td>
                      <td className="num px-4 py-2.5">
                        <span className="text-muted">{s.shdBefore}</span> → <span className="font-semibold text-teal-ink">{s.shdAfter}</span>
                      </td>
                      <td className="px-4 py-2.5">{s.rootCauseCorrect ? <span className="text-teal-ink">correct</span> : <span className="text-ember-ink">missed</span>}</td>
                      <td className="num px-4 py-2.5 text-ink-2">{s.predictionError === null ? '—' : `${(s.predictionError * 100).toFixed(1)} pts`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-[13px] text-muted">
              {allRootsRight ? 'Root cause named correctly in every run. ' : ''}
              {allDecoysRefuted ? 'Every planted decoy was refuted by experiment. ' : ''}
              Largest gap between predicted and replayed risk: <span className="num">{(maxPredErr * 100).toFixed(1)} points</span>. SHD counts missing, extra and reversed links
              (lower is better).
            </p>
          </div>
        </section>

        {/* ── Limits & privacy ─────────────────────────────────────────── */}
        <section aria-labelledby="limits-h" className="mx-auto grid max-w-[1200px] gap-x-16 gap-y-12 px-5 py-20 md:px-8 lg:grid-cols-2">
          <div>
            <h2 id="limits-h" className="font-display text-[34px] leading-[1.08] tracking-[-0.01em] sm:text-[40px]">
              What it cannot do
            </h2>
            <ul className="mt-6 space-y-3 text-[15px] leading-relaxed text-ink-2">
              <li>It assumes every important cause is measured. A hidden common cause can still fool it.</li>
              <li>Its tests look for roughly linear relationships; strongly non-linear effects can be missed.</li>
              <li>Weak links in short or noisy data can be missed; the self-grading table shows where.</li>
              <li>On an uploaded file there is no simulator, so no experiments: some link directions stay unknown, and it says so.</li>
            </ul>
          </div>
          <div>
            <h2 className="font-display text-[34px] leading-[1.08] tracking-[-0.01em] sm:text-[40px]">Your data stays with you</h2>
            <ul className="mt-6 space-y-3 text-[15px] leading-relaxed text-ink-2">
              <li>The whole engine runs in a background thread of your browser tab. Uploaded files are never sent anywhere.</li>
              <li>No account, no cookies, no tracking.</li>
              <li>The optional AI copilot only sees the diagnosis summary it asks for, never your raw rows.</li>
            </ul>
            <Link
              href="/twin"
              className="mt-8 inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-[15px] font-medium text-paper transition-[background-color,transform] hover:bg-[#33302a] active:scale-[0.97]"
            >
              Open the twin <ArrowRight size={16} aria-hidden />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-5 py-6 text-[13px] text-muted md:px-8">
          <span className="flex items-center gap-2">
            <Mark size={18} /> CausalTwin, built for hackathon challenge {SITE.challenge}.
          </span>
          <span>Made by Harshit Kumar with Claude.</span>
        </div>
      </footer>
    </div>
  );
}
