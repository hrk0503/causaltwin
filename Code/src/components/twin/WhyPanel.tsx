/**
 * @file WhyPanel.tsx
 * @module components/twin/WhyPanel
 *
 * "Why did failures rise?" — root-cause attribution. Each bar is the share of the
 * rise that disappears in a counterfactual where only that variable's OWN change
 * is undone (its parents left as they are), so a mediator is not blamed for what
 * its cause did. Variables that drifted but have no causal path get zero blame.
 */

import type { AnalysisResult } from '@/engine/analyze';
import { Badge } from '@/components/ui/primitives';
import { formatPoints, formatRisk, formatSignedPercent } from '@/lib/format';

export function WhyPanel({ result }: { result: AnalysisResult }) {
  const a = result.attribution;
  const rise = a.currentRisk - a.referenceRisk;
  const label = (id: string) => result.variables.find((v) => v.id === id)?.label ?? id;
  const rows = a.contributions.filter((c) => Math.abs(c.driftPercent) >= 1 || c.contribution > 0.002).slice(0, 8);
  const scale = Math.max(...rows.map((c) => c.contribution), 1e-6);

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-sm font-semibold text-ink">Why failures rose</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">
          Failure risk went from <span className="num text-ink">{formatRisk(a.referenceRisk)}</span> in the healthy past to{' '}
          <span className="num text-ember-ink">{formatRisk(a.currentRisk)}</span> now ({formatPoints(rise)}). Each bar shows how much of that rise disappears if only that
          variable&apos;s own change is undone.
        </p>
      </div>

      <ol className="space-y-3">
        {rows.map((c) => (
          <li key={c.variableId}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate font-medium text-ink">{label(c.variableId)}</span>
                <span className="num text-muted">drifted {formatSignedPercent(c.driftPercent)}</span>
                {!c.causal && <Badge tone="stone">not a cause</Badge>}
              </span>
              <span className="num shrink-0 text-ink-2">{c.causal ? formatPoints(-c.contribution).replace('−', '') : '0 pts'}</span>
            </div>
            <div className="mt-1.5 h-2 w-full rounded-full bg-paper-2">
              <div
                className="h-2 rounded-full bg-ember transition-[width] duration-500 ease-[var(--ease-out)]"
                style={{ width: `${c.causal ? Math.max(0, (c.contribution / scale) * 100) : 0}%` }}
              />
            </div>
          </li>
        ))}
      </ol>

      {/* Single-factor counterfactuals need not add up to the total rise: */}
      {a.unexplained > 0.01 && (
        <p className="text-[12.5px] text-muted">
          <span className="num">{formatPoints(a.unexplained).replace('+', '')}</span> of the rise comes from several changes acting together and is not assigned to any single
          variable.
        </p>
      )}
      {a.unexplained < -0.01 && (
        <p className="text-[12.5px] text-muted">
          The bars add up to more than the rise because other changes in the same period pulled risk down by{' '}
          <span className="num">{formatPoints(-a.unexplained).replace('+', '')}</span>, hiding part of the damage.
        </p>
      )}
    </div>
  );
}
