/**
 * @file AccuracyPanel.tsx
 * @module components/twin/AccuracyPanel
 *
 * Self-grading. Because the built-in scenarios are simulated, the true causal
 * graph is known, so the twin can score itself honestly — before and after its
 * experiments — and check its own fix prediction against a real replay.
 */

import type { AnalysisResult } from '@/engine/analyze';
import type { GraphScore } from '@/engine/causal/metrics';
import { Meter } from '@/components/ui/primitives';
import { formatRisk } from '@/lib/format';

const pctText = (x: number) => `${Math.round(x * 100)}%`;

export function AccuracyPanel({ result }: { result: AnalysisResult }) {
  const before = result.scoreBefore;
  const after = result.scoreAfter;
  const check = result.predictionCheck;
  if (!before || !after) {
    return <p className="text-[13px] text-muted">Your own data has no known true graph, so accuracy cannot be scored. Run a built-in scenario to see the twin grade itself.</p>;
  }

  const metrics: { key: string; label: string; hint: string; get: (s: GraphScore) => number }[] = [
    { key: 'recall', label: 'Real links found', hint: 'share of the true links the twin discovered', get: (s) => s.skeletonRecall },
    { key: 'precision', label: 'Links that are real', hint: 'share of the twin’s links that exist in truth', get: (s) => s.skeletonPrecision },
    { key: 'orient', label: 'Directions right', hint: 'share of found links pointing the right way (unknown counts as half)', get: (s) => s.orientationAccuracy },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-ink">How right is the twin?</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">
          This system is simulated, so its true causal graph ({after.trueEdgeCount} links) is known and the twin can be graded against it.
        </p>
      </div>

      <table className="w-full border-collapse text-[13px]">
        <caption className="sr-only">Graph accuracy from passive data only and after experiments</caption>
        <thead>
          <tr className="border-b border-line text-left text-[12px] text-muted">
            <th scope="col" className="py-2 pr-3 font-normal">
              Measure
            </th>
            <th scope="col" className="py-2 pr-3 font-normal">
              Passive data
            </th>
            <th scope="col" className="py-2 font-normal">
              After experiments
            </th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((m) => (
            <tr key={m.key} className="border-b border-line/70">
              <th scope="row" className="py-2.5 pr-3 text-left font-normal">
                <span className="block font-medium text-ink">{m.label}</span>
                <span className="block text-[12px] text-muted">{m.hint}</span>
              </th>
              <td className="py-2.5 pr-3 align-top">
                <span className="num text-ink-2">{pctText(m.get(before))}</span>
                <div className="mt-1 w-20">
                  <Meter value={m.get(before)} tone="stone" label={`${m.label} from passive data: ${pctText(m.get(before))}`} />
                </div>
              </td>
              <td className="py-2.5 align-top">
                <span className="num font-semibold text-teal-ink">{pctText(m.get(after))}</span>
                <div className="mt-1 w-20">
                  <Meter value={m.get(after)} tone="teal" label={`${m.label} after experiments: ${pctText(m.get(after))}`} />
                </div>
              </td>
            </tr>
          ))}
          <tr className="border-b border-line/70">
            <th scope="row" className="py-2.5 pr-3 text-left font-normal">
              <span className="block font-medium text-ink">Mistakes (SHD)</span>
              <span className="block text-[12px] text-muted">missing, extra or reversed links; lower is better</span>
            </th>
            <td className="num py-2.5 pr-3 align-top text-ink-2">{before.shd}</td>
            <td className="num py-2.5 align-top font-semibold text-teal-ink">{after.shd}</td>
          </tr>
        </tbody>
      </table>

      {check && (
        <div className="border-t border-line pt-5">
          <h3 className="text-sm font-semibold text-ink">Did the fix prediction come true?</h3>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">
            The twin predicted the effect of its recommended fix from data alone. Then the real simulator was re-run with the fix applied, using the same random seed.
          </p>
          <dl className="mt-3 grid grid-cols-3 gap-3 text-[13px]">
            <div>
              <dt className="text-muted">Without the fix</dt>
              <dd className="num text-lg font-semibold text-ember-ink">{formatRisk(check.observedRisk)}</dd>
            </div>
            <div>
              <dt className="text-muted">Twin predicted</dt>
              <dd className="num text-lg font-semibold text-ink">{formatRisk(check.predictedRisk)}</dd>
            </div>
            <div>
              <dt className="text-muted">Replay measured</dt>
              <dd className="num text-lg font-semibold text-teal-ink">{formatRisk(check.actualRisk)}</dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
