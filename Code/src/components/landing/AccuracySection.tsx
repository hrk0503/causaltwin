/**
 * @file AccuracySection.tsx
 * @module components/landing/AccuracySection
 *
 * "It grades itself, in public": the self-grading scoreboard.
 *
 * DESIGN DECISIONS
 * ----------------
 * - The one DARK section of the page (ink + a white dot field), so the proof
 *   reads as a separate, serious chapter between the story and the scale case.
 * - Big count-up scorecards per built-in system first (the glanceable claim),
 *   then the full, honest table (the evidence), including the note about the
 *   Checkout API's misses. Nothing is rounded up or left out.
 * - Colours on ink: white text, and vivid fills only for the large numbers
 *   (teal-fill, caution-fill, ember-fill are all ≥ 6:1 on ink). The table sits
 *   on a white card so it keeps the standard text-safe tokens.
 */

import type { CSSProperties } from 'react';
import { Exam } from '@phosphor-icons/react/ssr';
import type { SystemGrade } from '@/lib/showcase';
import { Count, Eyebrow, SectionIntro } from './ui';

/** A decimal share (0..1) as a whole percent. */
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** One big number on the dark scoreboard. */
function Score({ value, suffix = '', of, label, color }: { value: number; suffix?: string; of?: number; label: string; color: string }) {
  return (
    <div className="rounded-[var(--r-md)] bg-white/[0.06] p-4 ring-1 ring-white/10 transition-colors duration-200 hover:bg-white/[0.09]">
      <p className={`font-display text-[40px] leading-none sm:text-[46px] ${color}`}>
        <Count value={value} suffix={suffix} mono={false} />
        {of !== undefined && <span className="text-[22px] tabular-nums text-white/70"> / {of}</span>}
      </p>
      <p className="mt-2 text-[13.5px] leading-snug text-white/80">{label}</p>
    </div>
  );
}

/** The accuracy section: scorecards, then the full table. */
export function AccuracySection({ grades }: { grades: SystemGrade[] }) {
  const runs = grades[0]?.runs ?? 0;
  return (
    <section id="accuracy" aria-labelledby="acc-h" className="dot-grid scroll-mt-20 bg-ink text-white" style={{ '--dot': 'rgb(255 255 255 / .08)' } as CSSProperties}>
      <div className="mx-auto max-w-[1240px] px-5 py-24 md:px-8 md:py-32">
        <SectionIntro
          id="acc-h"
          dark
          eyebrow={
            <Eyebrow dark icon={<Exam size={15} weight="duotone" aria-hidden />}>
              Accuracy
            </Eyebrow>
          }
          title="It grades itself, in public."
          lead={`The built-in systems are simulated, so the true causal graph is known and every answer can be checked. Each system was run ${runs} times with seeds 1 to ${runs}, consecutive and not hand-picked, by the engine when this page was built.`}
        />

        {/* ── Scorecards ── */}
        <div data-stagger className="mt-14 grid grid-cols-1 gap-5 lg:grid-cols-2">
          {grades.map((g) => (
            <article key={g.scenario} data-reveal className="rounded-[var(--r-xl)] bg-white/[0.04] p-6 ring-1 ring-white/10 sm:p-8">
              <h3 className="font-display text-[24px] leading-tight text-white">{g.scenario.split(' · ')[0]}</h3>
              <p className="mt-1 text-[14px] text-white/70">{g.scenario.split(' · ')[1] ?? ''}</p>
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Score value={g.rootCauseCorrect} of={g.runs} label="Root cause named correctly" color="text-ember-fill" />
                <Score value={g.decoysRefuted} of={g.runs} label="Runs with every decoy refuted" color="text-caution-fill" />
                <Score value={g.predictionWithin5} of={g.runs} label="Fix within 5 points of the replay" color="text-teal-fill" />
                <Score value={Math.round(g.recall * 100)} suffix="%" label="Real links found (recall)" color="text-white" />
                <Score value={Math.round(g.precision * 100)} suffix="%" label="Links that are real (precision)" color="text-white" />
                <div className="rounded-[var(--r-md)] bg-white/[0.06] p-4 ring-1 ring-white/10">
                  <p className="whitespace-nowrap font-display text-[30px] leading-[1.1] text-white">
                    <span className="tabular-nums text-white/70">{g.shdBefore.toFixed(1)}</span>{' '}
                    <span aria-hidden className="text-[20px]">
                      →
                    </span>
                    <span className="sr-only">to</span> <span className="tabular-nums text-teal-fill">{g.shdAfter.toFixed(1)}</span>
                  </p>
                  <p className="mt-2 text-[13.5px] leading-snug text-white/80">Graph mistakes per run, before → after experiments</p>
                </div>
              </div>
            </article>
          ))}
        </div>

        {/* ── The full table, on a white card ── */}
        <div data-reveal className="mt-8 overflow-hidden rounded-[var(--r-lg)] bg-card text-ink">
          {/* Focusable so keyboard users can scroll the table sideways on narrow screens. */}
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Accuracy table (scrolls sideways on small screens)">
            <table className="w-full min-w-[760px] border-collapse text-[14px]">
              <caption className="sr-only">Accuracy of the causal twin on simulated systems with known ground truth, {runs} runs each</caption>
              <thead className="bg-paper text-left align-bottom text-[12.5px] text-ink-2">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    System
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Root cause named correctly
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Decoys refuted by experiment
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Real links found
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Links that are real
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Graph mistakes per run, before → after experiments
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Fix prediction within 5 points of replay
                  </th>
                </tr>
              </thead>
              <tbody>
                {grades.map((g) => (
                  <tr key={g.scenario} className="border-t border-line">
                    <th scope="row" className="px-4 py-3.5 text-left font-semibold">
                      {g.scenario.split(' · ')[0]}
                    </th>
                    <td className="num px-4 py-3.5">
                      {g.rootCauseCorrect} / {g.runs}
                    </td>
                    <td className="num px-4 py-3.5">
                      {g.decoysRefuted} / {g.runs}
                    </td>
                    <td className="num px-4 py-3.5">{pct(g.recall)}</td>
                    <td className="num px-4 py-3.5">{pct(g.precision)}</td>
                    <td className="num px-4 py-3.5">
                      <span className="text-muted">{g.shdBefore.toFixed(2)}</span> → <span className="font-semibold text-teal-ink">{g.shdAfter.toFixed(2)}</span>
                    </td>
                    <td className="num px-4 py-3.5">
                      {g.predictionWithin5} / {g.runs} <span className="text-muted">(median gap {(g.medianPredictionError * 100).toFixed(1)} pts)</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <p data-reveal className="mt-5 max-w-[88ch] text-[13.5px] leading-relaxed text-white/75">
          Graph mistakes (structural Hamming distance) count missing, extra and reversed links; lower is better. The Checkout API is the harder system: its weakest link (traffic →
          cache hit rate) is often missed, and when a marketing campaign falls in the latest window the twin can underestimate how much traffic still hurts after the fix. Those
          runs are counted above, not hidden.
        </p>
      </div>
    </section>
  );
}
