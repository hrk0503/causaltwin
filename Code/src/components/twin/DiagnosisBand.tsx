/**
 * @file DiagnosisBand.tsx
 * @module components/twin/DiagnosisBand
 *
 * The answer first: one headline (root cause and decoy), a short summary, and the
 * four numbers that matter, laid out as a quiet fact list rather than stat cards.
 */

import type { AnalysisResult } from '@/engine/analyze';
import { formatRisk, formatSignedPercent } from '@/lib/format';

export function DiagnosisBand({ result }: { result: AnalysisResult }) {
  const a = result.attribution;
  const fix = result.recommendation.fixes.find((f) => f.reachable) ?? result.recommendation.fixes[0];
  const root = a.contributions.find((c) => c.causal && c.contribution > 0);
  const label = (id: string) => result.variables.find((v) => v.id === id)?.label ?? id;
  const check = result.predictionCheck;

  return (
    <section aria-labelledby="diagnosis-heading" className="grid gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
      <div className="min-w-0">
        <h1 id="diagnosis-heading" className="text-balance text-[26px] font-semibold leading-tight tracking-[-0.015em] text-ink sm:text-[30px]">
          {result.narrative.headline}
        </h1>
        <p className="mt-3 max-w-[68ch] text-pretty text-[15px] leading-relaxed text-ink-2">{result.narrative.summary}</p>
      </div>

      <dl className="divide-y divide-line self-start border-y border-line text-[13.5px]">
        <Fact term="Failure rate">
          <span className="num text-ink-2">{formatRisk(a.referenceRisk)}</span>
          <span className="text-muted"> then → </span>
          <span className="num font-semibold text-ember-ink">{formatRisk(a.currentRisk)}</span>
          <span className="text-muted"> now</span>
        </Fact>
        {root && (
          <Fact term="Root cause">
            <span className="font-medium text-ink">{label(root.variableId)}</span> <span className="num text-muted">({formatSignedPercent(root.driftPercent)})</span>
          </Fact>
        )}
        {fix && (
          <Fact term="Smallest fix">
            <span className="font-medium text-ink">{label(fix.variableId)}</span> <span className="num text-teal-ink">{formatSignedPercent(fix.percent)}</span>
            <span className="text-muted"> → </span>
            <span className="num font-semibold text-teal-ink">{formatRisk(fix.predictedRisk)}</span>
          </Fact>
        )}
        {check && (
          <Fact term="Prediction check">
            <span className="text-muted">predicted </span>
            <span className="num text-ink">{formatRisk(check.predictedRisk)}</span>
            <span className="text-muted">, replay gave </span>
            <span className="num font-semibold text-teal-ink">{formatRisk(check.actualRisk)}</span>
          </Fact>
        )}
      </dl>
    </section>
  );
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-muted">{term}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}
