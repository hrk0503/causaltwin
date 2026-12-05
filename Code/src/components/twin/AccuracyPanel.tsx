/**
 * @file AccuracyPanel.tsx
 * @module components/twin/AccuracyPanel
 *
 * Self-grading. Because the built-in scenarios are simulated, the true causal
 * graph is known, so the twin can score itself honestly — before and after its
 * experiments — and check its own fix prediction against a real replay.
 *
 * DESIGN DECISIONS
 * ----------------
 * - A real <table> on a fixed grid (`table-fixed` + <colgroup>): the two score
 *   columns, "Passive data" and "After experiments", are exactly equal in width
 *   and use the same type size and weight. The improvement is shown by colour
 *   (teal on the "after" score and its bar) and by a small delta chip in its
 *   own column, never by making one number bigger than the other.
 * - Each score carries a thin bar of the same length scale, so the two columns
 *   can be compared at a glance.
 * - The prediction check is three equal stat cells in reading order:
 *   without the fix (ember) → twin predicted (ink) → replay measured (teal).
 */

import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from '@phosphor-icons/react';
import type { AnalysisResult } from '@/engine/analyze';
import type { GraphScore } from '@/engine/causal/metrics';
import { cx } from '@/components/ui/primitives';
import { formatRisk } from '@/lib/format';
import { Chip } from './visual/Card';
import { CountUp } from './visual/CountUp';
import { RiskMeter } from './visual/RiskMeter';

/** 0..1 → "83%". */
const pctText = (x: number) => `${Math.round(x * 100)}%`;

/** The Accuracy tab (simulated scenarios only): graph scores and the prediction check. */
export function AccuracyPanel({ result }: { result: AnalysisResult }) {
  const before = result.scoreBefore;
  const after = result.scoreAfter;
  const check = result.predictionCheck;
  if (!before || !after) {
    return <p className="text-[14px] text-muted">Your own data has no known true graph, so accuracy cannot be scored. Run a built-in scenario to see the twin grade itself.</p>;
  }

  // Share-type measures (higher is better), shown as percentages with bars.
  const metrics: { key: string; label: string; hint: string; get: (s: GraphScore) => number }[] = [
    { key: 'recall', label: 'Real links found', hint: 'Share of the true links the twin discovered', get: (s) => s.skeletonRecall },
    { key: 'precision', label: 'Links that are real', hint: 'Share of the twin’s links that exist in truth', get: (s) => s.skeletonPrecision },
    { key: 'orient', label: 'Directions right', hint: 'Found links pointing the right way (unknown counts as half)', get: (s) => s.orientationAccuracy },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-display text-[16px] leading-6 text-ink">How right is the twin?</h3>
        <p className="mt-1 text-[13px] leading-5 text-muted">
          This system is simulated, so its true causal graph ({after.trueEdgeCount} links) is known and the twin can be graded against it.
        </p>
      </div>

      <table className="w-full table-fixed border-collapse text-[14px]">
        <caption className="sr-only">Graph accuracy from passive data only and after experiments</caption>
        {/* Fixed grid: measure 36%, the two score columns 22% each (equal), change 20%. */}
        <colgroup>
          <col className="w-[36%]" />
          <col className="w-[22%]" />
          <col className="w-[22%]" />
          <col className="w-[20%]" />
        </colgroup>
        <thead>
          {/* Bottom-aligned, so a header that wraps ("After experiments") keeps the baseline. */}
          <tr className="border-b border-line text-left align-bottom text-[12px] text-muted">
            <th scope="col" className="py-2 pr-3 font-medium">
              Measure
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              Passive data
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              After experiments
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              Change
            </th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((m, i) => {
            const b = m.get(before);
            const a = m.get(after);
            return (
              <tr key={m.key} className="border-b border-line/70 align-top">
                <th scope="row" className="py-3 pr-3 text-left font-normal">
                  <span className="block font-medium text-ink">{m.label}</span>
                  <span className="block text-[12px] leading-4 text-muted">{m.hint}</span>
                </th>
                {/* Both score cells: identical type; only the colour differs. */}
                <td className="py-3 pr-3">
                  <Score>{pctText(b)}</Score>
                  <div className="mt-2 pr-2">
                    <RiskMeter value={b} tone="stone" size="sm" i={i} label={`${m.label} from passive data: ${pctText(b)}`} />
                  </div>
                </td>
                <td className="py-3 pr-3">
                  <Score className="text-teal">
                    <CountUp value={a} format={pctText} delay={i * 90} />
                  </Score>
                  <div className="mt-2 pr-2">
                    <RiskMeter value={a} tone="teal" size="sm" i={i + 1} label={`${m.label} after experiments: ${pctText(a)}`} />
                  </div>
                </td>
                <td className="py-3 text-right">
                  {/* Higher is better for these measures. */}
                  <Delta value={Math.round((a - b) * 100)} unit=" pts" better={a > b} />
                </td>
              </tr>
            );
          })}
          <tr className="border-b border-line/70 align-top">
            <th scope="row" className="py-3 pr-3 text-left font-normal">
              <span className="block font-medium text-ink">Mistakes (SHD)</span>
              <span className="block text-[12px] leading-4 text-muted">Missing, extra or reversed links; lower is better</span>
            </th>
            <td className="py-3 pr-3">
              <Score>{before.shd}</Score>
            </td>
            <td className="py-3 pr-3">
              <Score className="text-teal">
                <CountUp value={after.shd} from={before.shd} format={(n) => String(Math.round(n))} delay={300} />
              </Score>
            </td>
            <td className="py-3 text-right">
              {/* Lower is better for mistakes. */}
              <Delta value={after.shd - before.shd} unit="" better={after.shd < before.shd} />
            </td>
          </tr>
        </tbody>
      </table>

      {check && (
        <div className="border-t border-line pt-6">
          <h3 className="font-display text-[16px] leading-6 text-ink">Did the fix prediction come true?</h3>
          <p className="mt-1 text-[13px] leading-5 text-muted">
            The twin predicted the effect of its recommended fix from data alone. Then the real simulator was re-run with the fix applied, using the same random seed.
          </p>
          <dl className="mt-4 grid grid-cols-3 gap-2">
            <Block term="Without the fix" dot="bg-ember-fill">
              <CountUp value={check.observedRisk} format={formatRisk} className="text-ember" />
            </Block>
            <Block term="Twin predicted" dot="bg-ink-2">
              <CountUp value={check.predictedRisk} format={formatRisk} delay={120} className="text-ink" />
            </Block>
            <Block term="Replay measured" dot="bg-teal-fill">
              <CountUp value={check.actualRisk} format={formatRisk} delay={240} className="text-teal" />
            </Block>
          </dl>
        </div>
      )}
    </div>
  );
}

/** A score value: the same size and weight in both columns (Poppins 600, 20 px). */
function Score({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('block font-display text-[20px] leading-7 tabular-nums text-ink', className)}>{children}</span>;
}

/**
 * The change between the two columns as a small chip: teal with an up/down
 * arrow when it improved, stone with a dash when it did not change, ember when worse.
 */
function Delta({ value, unit, better }: { value: number; unit: string; better: boolean }) {
  if (value === 0)
    return (
      <Chip tone="stone" icon={<Minus size={12} weight="bold" />}>
        0<span className="max-sm:hidden">{unit}</span>
      </Chip>
    );
  // The arrow follows the number's direction; the colour follows "better or worse".
  const icon = value > 0 ? <ArrowUpRight size={12} weight="bold" /> : <ArrowDownRight size={12} weight="bold" />;
  return (
    <Chip tone={better ? 'teal' : 'ember'} icon={icon}>
      {value > 0 ? '+' : '−'}
      {Math.abs(value)}
      {/* The unit is dropped on phones, where the column is narrow (the header says "Change"). */}
      <span className="max-sm:hidden">{unit}</span>
    </Chip>
  );
}

/** One stat cell of the prediction check (a dt/dd group inside the parent <dl>). */
function Block({ term, dot, children }: { term: string; dot: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-[10px] border border-line bg-card px-3 py-3">
      <dt className="flex items-center gap-1.5 text-[12px] font-medium leading-4 text-ink-2">
        {/* Colour key: ember = without the fix, ink = prediction, teal = measured. */}
        <span aria-hidden className={cx('h-2 w-2 shrink-0 rounded-full', dot)} />
        {term}
      </dt>
      <dd className="mt-2 font-display text-[20px] leading-7 tabular-nums sm:text-[22px]">{children}</dd>
    </div>
  );
}
