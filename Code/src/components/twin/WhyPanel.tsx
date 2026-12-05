/**
 * @file WhyPanel.tsx
 * @module components/twin/WhyPanel
 *
 * "Why did failures rise?" — root-cause attribution. Each bar is the share of the
 * rise that disappears in a counterfactual where only that variable's OWN change
 * is undone (its parents left as they are), so a mediator is not blamed for what
 * its cause did. Variables that drifted but have no causal path get zero blame.
 *
 * DESIGN DECISIONS
 * ----------------
 * - A "healthy past, now" strip at the top states the rise as two equal stat
 *   cells joined by an arrow icon, with the change as an ember chip, so the
 *   bars below read as "pieces of that jump".
 * - Bars are solid ember (cause), grow in from the left with a short stagger,
 *   and the largest one is the root cause, marked with a filled ember dot.
 * - Variables that drifted but are not causes show an empty track and a
 *   caution "not a cause" chip: they moved, and the twin proved it did not matter.
 */

import type { CSSProperties } from 'react';
import { ArrowRight, ArrowUpRight } from '@phosphor-icons/react';
import type { AnalysisResult } from '@/engine/analyze';
import { cx } from '@/components/ui/primitives';
import { formatPoints, formatRisk, formatSignedPercent } from '@/lib/format';
import { Chip } from './visual/Card';
import styles from './visual/twin.module.css';

/** The Why tab: the rise in failure risk, split by variable. */
export function WhyPanel({ result }: { result: AnalysisResult }) {
  const a = result.attribution;
  const rise = a.currentRisk - a.referenceRisk;
  const label = (id: string) => result.variables.find((v) => v.id === id)?.label ?? id;
  const rows = a.contributions.filter((c) => Math.abs(c.driftPercent) >= 1 || c.contribution > 0.002).slice(0, 8);
  const scale = Math.max(...rows.map((c) => c.contribution), 1e-6);
  // The single biggest causal contributor: the root cause.
  const top = rows.find((c) => c.causal && c.contribution > 0)?.variableId;

  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-display text-[16px] leading-6 text-ink">Why failures rose</h3>
        <p className="mt-1 text-[13px] leading-5 text-muted">
          Failure risk went from <span className="num font-medium text-ink-2">{formatRisk(a.referenceRisk)}</span> in the healthy past to{' '}
          <span className="num font-medium text-ember-ink">{formatRisk(a.currentRisk)}</span> now ({formatPoints(rise)}). Each bar shows how much of that rise disappears if only
          that variable&apos;s own change is undone.
        </p>
      </div>

      {/* Healthy past, now: a decorative restatement of the sentence above. */}
      <div aria-hidden className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-[10px] border border-line bg-paper px-4 py-3">
        <div>
          <p className="text-[12px] font-medium text-muted">Healthy past</p>
          <p className="font-display text-[20px] leading-7 tabular-nums text-ink">{formatRisk(a.referenceRisk)}</p>
        </div>
        <div className="flex flex-col items-center gap-1">
          <ArrowRight size={16} weight="bold" className="text-muted" />
          <Chip tone="ember" icon={<ArrowUpRight size={12} weight="bold" />}>
            {formatPoints(rise)}
          </Chip>
        </div>
        <div className="text-right">
          <p className="text-[12px] font-medium text-muted">Now</p>
          <p className="font-display text-[20px] leading-7 tabular-nums text-ember">{formatRisk(a.currentRisk)}</p>
        </div>
      </div>

      <ol className="space-y-4">
        {rows.map((c, i) => (
          <li key={c.variableId}>
            <div className="flex items-center justify-between gap-3 text-[14px]">
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                {/* Root cause gets a filled ember dot; other causes a ring; non-causes none. */}
                {c.causal && <span aria-hidden className={cx('h-2 w-2 shrink-0 rounded-full', c.variableId === top ? 'bg-ember-fill' : 'ring-2 ring-inset ring-ember-fill')} />}
                <span className="truncate font-medium text-ink">{label(c.variableId)}</span>
                <span className="num text-[13px] text-muted">drifted {formatSignedPercent(c.driftPercent)}</span>
                {!c.causal && <Chip tone="caution">Not a cause</Chip>}
              </span>
              <span className={cx('num shrink-0 text-[13px]', c.causal ? 'font-semibold text-ember-ink' : 'text-muted')}>
                {c.causal ? formatPoints(-c.contribution).replace('−', '') : '0 pts'}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-paper-2">
              <div
                className={cx('h-full rounded-full bg-ember-fill', styles.growX)}
                style={{ width: `${c.causal ? Math.max(0, (c.contribution / scale) * 100) : 0}%`, '--i': i } as CSSProperties}
              />
            </div>
          </li>
        ))}
      </ol>

      {/* Single-factor counterfactuals need not add up to the total rise: */}
      {a.unexplained > 0.01 && (
        <p className="text-[13px] leading-5 text-muted">
          <span className="num">{formatPoints(a.unexplained).replace('+', '')}</span> of the rise comes from several changes acting together and is not assigned to any single
          variable.
        </p>
      )}
      {a.unexplained < -0.01 && (
        <p className="text-[13px] leading-5 text-muted">
          The bars add up to more than the rise because other changes in the same period pulled risk down by{' '}
          <span className="num">{formatPoints(-a.unexplained).replace('+', '')}</span>, hiding part of the damage.
        </p>
      )}
    </div>
  );
}
