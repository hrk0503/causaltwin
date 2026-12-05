/**
 * @file CorrelationPanel.tsx
 * @module components/twin/CorrelationPanel
 *
 * "Correlation lies": the ranking a naive dashboard would show (by correlation
 * with failure) side by side with what the twin established causally. The rows
 * where they disagree are the whole point of the product.
 *
 * DESIGN DECISIONS
 * ----------------
 * - Bars grow in, staggered top to bottom, so the ranking is "read out".
 * - Bar colour is the causal verdict, not the correlation: ember for causes,
 *   caution tape (yellow/ink stripes) for decoys, stone for everything else.
 *   A loud yellow bar next to a "no effect" chip is the product's story in one row.
 * - Decoy rows get a soft caution tint and a tape strip on the left edge.
 * - Type follows the dashboard scale: 16 px title, 13 px description, 14 px rows.
 * - Kept as a real <table> (caption, scoped headers) for assistive tech.
 */

import type { CSSProperties } from 'react';
import type { AnalysisResult } from '@/engine/analyze';
import { cx } from '@/components/ui/primitives';
import { VerdictBadge } from './VerdictBadge';
import styles from './visual/twin.module.css';

/** The Correlation tab: correlation ranking vs causal verdict. */
export function CorrelationPanel({ result }: { result: AnalysisResult }) {
  const rows = result.variables.filter((v) => v.id !== result.outcomeId).sort((a, b) => Math.abs(b.correlationWithOutcome) - Math.abs(a.correlationWithOutcome));
  const scale = Math.max(...rows.map((r) => Math.abs(r.correlationWithOutcome)), 0.01);
  const decoys = rows.filter((r) => r.verdict === 'no-effect' && Math.abs(r.correlationWithOutcome) >= 0.2);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-display text-[16px] leading-6 text-ink">What a dashboard would blame, and what actually causes failure</h3>
        <p className="mt-1 text-[13px] leading-5 text-muted">
          Sorted by correlation with failure, the way most monitoring tools rank suspects.
          {decoys.length > 0 &&
            ` ${decoys.map((d) => d.label).join(' and ')} ${decoys.length === 1 ? 'looks' : 'look'} guilty, but changing ${decoys.length === 1 ? 'it' : 'them'} in an experiment did nothing.`}
        </p>
      </div>
      <table className="w-full border-collapse text-[14px]">
        <caption className="sr-only">Variables ranked by correlation with failure, with the causal verdict</caption>
        <thead>
          <tr className="border-b border-line text-left text-[12px] text-muted">
            <th scope="col" className="py-2 pl-2.5 pr-3 font-medium">
              Variable
            </th>
            <th scope="col" className="w-[38%] py-2 pr-3 font-medium">
              Correlation
            </th>
            <th scope="col" className="py-2 font-medium">
              Causal verdict
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const c = r.correlationWithOutcome;
            const isDecoy = decoys.includes(r);
            const causal = r.verdict === 'causes-failure' || r.causalPathToOutcome;
            return (
              <tr key={r.id} className={cx('border-b border-line/70 transition-colors duration-200', isDecoy ? 'bg-caution-soft/50' : 'hover:bg-paper')}>
                <th
                  scope="row"
                  // Decoys carry the caution-tape strip on their left edge (inset shadow + stripes).
                  className={cx('relative py-3 pl-2.5 pr-3 text-left font-medium text-ink', isDecoy && 'pl-4')}
                >
                  {isDecoy && <span aria-hidden className="caution-stripes absolute inset-y-1 left-0 w-1.5 rounded-full" />}
                  {r.label}
                </th>
                <td className="py-3 pr-3">
                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-paper-2">
                      <div
                        className={cx('h-full rounded-full', causal ? 'bg-ember-fill' : isDecoy ? 'caution-stripes' : 'bg-stone', styles.growX)}
                        style={{ width: `${(Math.abs(c) / scale) * 100}%`, '--i': i } as CSSProperties}
                      />
                    </div>
                    <span className="num w-10 text-right text-[13px] text-ink-2">{c.toFixed(2).replace('-', '−')}</span>
                  </div>
                </td>
                <td className="py-3">
                  {r.verdict === 'untested' && r.causalPathToOutcome ? (
                    <span className="text-[13px] text-ember-ink">Path to failure (from data)</span>
                  ) : (
                    <VerdictBadge verdict={r.verdict} />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
