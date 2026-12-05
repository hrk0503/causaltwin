/**
 * @file CorrelationSection.tsx
 * @module components/landing/CorrelationSection
 *
 * "The loudest signal is often the wrong one": correlation versus causation, as
 * two big colour blocks that list the same variables in the same order.
 *
 *   left  (signal tint)  what a correlation dashboard ranks: bars grow on scroll
 *   right (white card)   what the experiments on the twin proved, per variable
 *
 * Keeping the order identical lets the eye run across a row and see a loud bar
 * on the left turn into a caution-taped "decoy" on the right. Every value is
 * the engine's own output for the hero run.
 */

import { ChartBar, Flask, Warning } from '@phosphor-icons/react/ssr';
import type { AnalysisResult, VariableSummary } from '@/engine/analyze';
import { Eyebrow, SectionIntro } from './ui';

/** A signed correlation with a true minus sign. */
const corr = (r: number) => r.toFixed(2).replace('-', '−');

/** Whether a variable is a decoy: correlated with failure, proven harmless (same rule as the graph). */
const isDecoy = (v: VariableSummary) => v.verdict === 'no-effect' && Math.abs(v.correlationWithOutcome) >= 0.2;

/** The verdict chip for one variable, coloured by meaning. */
function Verdict({ v }: { v: VariableSummary }) {
  if (v.verdict === 'causes-failure')
    return <span className="inline-flex items-center gap-1 rounded-full bg-ember-fill px-2.5 py-1 text-[12.5px] font-semibold text-ink">Causes failure</span>;
  if (v.verdict === 'no-effect')
    return (
      <span className="inline-flex items-center overflow-hidden rounded-full bg-caution-fill text-[12.5px] font-semibold text-ink">
        {/* Caution tape: "looks guilty, proven harmless". */}
        <span aria-hidden className="caution-stripes h-6 w-4" />
        <span className="px-2.5 py-1">{isDecoy(v) ? 'Decoy: no effect' : 'No effect'}</span>
      </span>
    );
  return <span className="rounded-full bg-stone-soft px-2.5 py-1 text-[12.5px] font-medium text-ink-2">{v.causalPathToOutcome ? 'On the causal path' : 'Not tested'}</span>;
}

/** The correlation-versus-causation section. */
export function CorrelationSection({ hero }: { hero: AnalysisResult }) {
  // Every input, ranked by how strongly it moves with failures (what a dashboard shows).
  const ranked = hero.variables.filter((v) => v.id !== hero.outcomeId).sort((a, b) => Math.abs(b.correlationWithOutcome) - Math.abs(a.correlationWithOutcome));
  const decoys = ranked.filter(isDecoy);
  const max = Math.max(...ranked.map((v) => Math.abs(v.correlationWithOutcome)), 0.01);
  const outcome = hero.variables.find((v) => v.id === hero.outcomeId)?.label.toLowerCase() ?? 'failure';

  return (
    <section aria-labelledby="lies-h" className="bg-card">
      <div className="mx-auto max-w-[1240px] px-5 py-24 md:px-8 md:py-32">
        <SectionIntro
          id="lies-h"
          eyebrow={
            <Eyebrow tone="caution" icon={<Warning size={15} weight="duotone" aria-hidden />}>
              Correlation is not causation
            </Eyebrow>
          }
          title="The loudest signal is often the wrong one."
          lead={
            <>
              On CNC Line 4, {decoys.map((v) => `${v.label.toLowerCase()} (correlation ${Math.abs(v.correlationWithOutcome).toFixed(2)})`).join(' and ')}{' '}
              {decoys.length > 1 ? 'move' : 'moves'} with every {outcome}, so a correlation dashboard flags {decoys.length > 1 ? 'them' : 'it'}. The twin changed each suspect in a
              controlled experiment and watched the failures. {decoys.length > 1 ? 'Neither' : 'It'} made any difference.
            </>
          }
        />

        <div className="mt-14 grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* ── Left block: the dashboard's view ── */}
          <div data-reveal className="rounded-[var(--r-xl)] bg-signal-soft p-6 sm:p-9">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-[22px] leading-tight text-ink">What a dashboard ranks</h3>
                <p className="mt-1 text-[14px] text-ink-2">Correlation with {outcome}s, strongest first</p>
              </div>
              <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--r-sm)] bg-card text-signal shadow-card">
                <ChartBar size={24} weight="duotone" />
              </span>
            </div>
            {/* Rows are a fixed 34 px tall in both blocks so they line up across the two lists. */}
            <ol data-grow-group className="mt-7">
              {ranked.map((v, i) => (
                <li
                  key={v.id}
                  className="grid h-[34px] grid-cols-[1rem_minmax(0,8rem)_1fr_2.5rem] items-center gap-2.5 text-[13.5px] sm:grid-cols-[1.25rem_minmax(0,9.5rem)_1fr_3rem] sm:gap-3 sm:text-[14px]"
                >
                  <span className="num text-[12.5px] text-ink-2">{i + 1}</span>
                  <span className="truncate font-medium text-ink">{v.label}</span>
                  {/* The bar's length is |r| relative to the strongest signal. */}
                  <span aria-hidden className="h-3 rounded-full bg-card/80">
                    <span data-grow="x" className="block h-full rounded-full bg-signal-fill" style={{ width: `${(Math.abs(v.correlationWithOutcome) / max) * 100}%` }} />
                  </span>
                  <span className="num text-right text-[13px] text-ink-2">{corr(v.correlationWithOutcome)}</span>
                </li>
              ))}
            </ol>
            <p className="mt-6 border-t border-signal-fill/20 pt-4 text-[13px] leading-relaxed text-ink-2">
              Correlation only says two signals rise and fall together. It cannot say which one would change the failures if you changed it, so the decoys rank as high as the
              causes.
            </p>
          </div>

          {/* ── Right block: what the experiments proved ── */}
          <div data-reveal data-reveal-delay="0.12" className="rounded-[var(--r-xl)] bg-paper p-6 ring-1 ring-line sm:p-9">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-[22px] leading-tight text-ink">What the experiments proved</h3>
                <p className="mt-1 text-[14px] text-ink-2">Change it on the twin. Do failures change?</p>
              </div>
              <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--r-sm)] bg-ember-fill text-ink shadow-card">
                <Flask size={24} weight="duotone" />
              </span>
            </div>
            <ol className="mt-7">
              {ranked.map((v) => (
                <li key={v.id} className="flex h-[34px] items-center justify-between gap-3 text-[14px]">
                  <span className={`truncate font-medium ${isDecoy(v) ? 'text-ink-2 line-through decoration-caution-fill decoration-2' : 'text-ink'}`}>{v.label}</span>
                  <Verdict v={v} />
                </li>
              ))}
            </ol>
            <p className="mt-6 border-t border-line pt-4 text-[13px] leading-relaxed text-muted">
              Each verdict is a randomised A/B test on the digital twin: the variable is held low, then high, with the same random seed, and only failures that change count.
              Sensors that cannot be set by hand are left untested, not guessed.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
