/**
 * @file CorrelationPanel.tsx
 * @module components/twin/CorrelationPanel
 *
 * "Correlation lies": the ranking a naive dashboard would show (by correlation
 * with failure) side by side with what the twin established causally. The rows
 * where they disagree are the whole point of the product.
 */

import type { AnalysisResult } from '@/engine/analyze';
import { cx } from '@/components/ui/primitives';
import { VerdictBadge } from './VerdictBadge';

export function CorrelationPanel({ result }: { result: AnalysisResult }) {
  const rows = result.variables.filter((v) => v.id !== result.outcomeId).sort((a, b) => Math.abs(b.correlationWithOutcome) - Math.abs(a.correlationWithOutcome));
  const scale = Math.max(...rows.map((r) => Math.abs(r.correlationWithOutcome)), 0.01);
  const decoys = rows.filter((r) => r.verdict === 'no-effect' && Math.abs(r.correlationWithOutcome) >= 0.2);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-ink">What a dashboard would blame vs what actually causes failure</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">
          Sorted by correlation with failure, the way most monitoring tools rank suspects.
          {decoys.length > 0 &&
            ` ${decoys.map((d) => d.label).join(' and ')} ${decoys.length === 1 ? 'looks' : 'look'} guilty, but changing ${decoys.length === 1 ? 'it' : 'them'} in an experiment did nothing.`}
        </p>
      </div>
      <table className="w-full border-collapse text-[13px]">
        <caption className="sr-only">Variables ranked by correlation with failure, with the causal verdict</caption>
        <thead>
          <tr className="border-b border-line text-left text-[12px] text-muted">
            <th scope="col" className="py-2 pr-3 font-normal">
              Variable
            </th>
            <th scope="col" className="w-[38%] py-2 pr-3 font-normal">
              Correlation
            </th>
            <th scope="col" className="py-2 font-normal">
              Causal verdict
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const c = r.correlationWithOutcome;
            const isDecoy = decoys.includes(r);
            return (
              <tr key={r.id} className={cx('border-b border-line/70', isDecoy && 'bg-stone-soft/60')}>
                <th scope="row" className="py-2 pr-3 text-left font-medium text-ink">
                  {r.label}
                </th>
                <td className="py-2 pr-3">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 rounded-full bg-paper-2">
                      <div
                        className={cx('h-1.5 rounded-full', r.verdict === 'causes-failure' || r.causalPathToOutcome ? 'bg-ember' : 'bg-stone')}
                        style={{ width: `${(Math.abs(c) / scale) * 100}%` }}
                      />
                    </div>
                    <span className="num w-10 text-right text-ink-2">{c.toFixed(2).replace('-', '−')}</span>
                  </div>
                </td>
                <td className="py-2">
                  {r.verdict === 'untested' && r.causalPathToOutcome ? (
                    <span className="text-[12.5px] text-ink-2">path to failure (from data)</span>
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
