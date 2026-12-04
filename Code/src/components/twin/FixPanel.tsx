'use client';

/**
 * @file FixPanel.tsx
 * @module components/twin/FixPanel
 *
 * "What should we change?" — the smallest fixes the twin found, plus a live
 * what-if console: drag any lever and the fitted causal model (in the worker)
 * answers in milliseconds, with a 90% interval from the bootstrap ensemble.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowCounterClockwise } from '@phosphor-icons/react';
import type { AnalysisResult } from '@/engine/analyze';
import type { WhatIfResult } from '@/engine/causal/recommend';
import type { Intervention } from '@/engine/core/types';
import { Badge, Button, Meter, cx } from '@/components/ui/primitives';
import { formatPoints, formatRisk, formatSignedPercent } from '@/lib/format';

export function FixPanel({
  result,
  whatIf,
}: {
  result: AnalysisResult;
  /** Asks the engine worker a what-if question. */
  whatIf: (interventions: Intervention[]) => Promise<WhatIfResult>;
}) {
  const rec = result.recommendation;
  const label = (id: string) => result.variables.find((v) => v.id === id)?.label ?? id;
  const levers = useMemo(() => result.variables.filter((v) => v.actionable && v.id !== result.outcomeId), [result]);

  // Slider positions (percent change per lever). The parent re-mounts this panel
  // (via `key`) for every new analysis, so state never leaks between runs.
  const [shifts, setShifts] = useState<Record<string, number>>({});
  const [answer, setAnswer] = useState<WhatIfResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ticket = useRef(0);

  // Debounced what-if: only the latest question's answer is shown. With every
  // slider at zero the answer is hidden at render time (see `anyActive`).
  useEffect(() => {
    const my = ++ticket.current; // also discards any answer still in flight
    const active = Object.entries(shifts).filter(([, p]) => p !== 0);
    if (!active.length) return;
    const timer = setTimeout(() => {
      whatIf(active.map(([variableId, percent]) => ({ variableId, mode: 'shift', percent })))
        .then((a) => {
          if (my === ticket.current) {
            setAnswer(a);
            setError(null);
          }
        })
        .catch((e: Error) => my === ticket.current && setError(e.message));
    }, 90);
    return () => clearTimeout(timer);
  }, [shifts, whatIf]);

  const best = rec.fixes[0];
  const anyActive = Object.values(shifts).some((p) => p !== 0);

  return (
    <div className="space-y-6">
      {/* Recommended fixes */}
      <section aria-labelledby="fix-heading">
        <h3 id="fix-heading" className="text-sm font-semibold text-ink">
          Smallest changes that bring failure risk to {formatRisk(rec.targetRisk)}
        </h3>
        <p className="mt-1 text-[13px] text-muted">
          Risk right now: <span className="num text-ember-ink">{formatRisk(rec.baselineRisk)}</span>. Each change is tested on the fitted causal model; the shaded band is the 90%
          range across 20 refits.
        </p>
        {rec.fixes.length === 0 ? (
          <p className="mt-3 rounded-[var(--r-md)] bg-paper-2 px-3 py-2.5 text-[13px] text-ink-2">
            None of the levers you control has a causal path to failure in this data. The fix has to come from outside it.
          </p>
        ) : (
          <ol className="mt-3 divide-y divide-line">
            {rec.fixes.slice(0, 4).map((f, i) => (
              <li key={f.variableId} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-[13.5px] font-medium text-ink">{label(f.variableId)}</span>
                  <span className="num text-[13px] text-teal-ink">{formatSignedPercent(f.percent)}</span>
                  {i === 0 && f.reachable && <Badge tone="teal">smallest fix</Badge>}
                  {!f.reachable && <Badge tone="stone">helps, cannot reach target alone</Badge>}
                </div>
                <Button
                  size="sm"
                  variant="quiet"
                  onClick={() => setShifts({ [f.variableId]: f.percent })}
                  aria-label={`Try ${label(f.variableId)} ${formatSignedPercent(f.percent)} in the what-if console`}
                >
                  Try it
                </Button>
                <div className="col-span-2 flex items-center gap-3">
                  <Meter
                    value={f.predictedRisk}
                    low={f.riskLow}
                    high={f.riskHigh}
                    max={Math.max(rec.baselineRisk, 0.05)}
                    tone="teal"
                    label={`Predicted risk ${formatRisk(f.predictedRisk)}`}
                  />
                  <span className="num w-[118px] shrink-0 text-right text-[12px] text-ink-2">
                    {formatRisk(f.predictedRisk)}{' '}
                    <span className="text-muted">
                      ({formatRisk(f.riskLow)}–{formatRisk(f.riskHigh)})
                    </span>
                  </span>
                </div>
              </li>
            ))}
          </ol>
        )}
        {rec.noEffect.length > 0 && (
          <p className="mt-2 text-[12.5px] text-muted">
            No effect on failure: {rec.noEffect.map((f) => `${label(f.variableId)}${f.refutedByExperiment ? ' (tested)' : ''}`).join(', ')}.
          </p>
        )}
      </section>

      {/* What-if console */}
      <section aria-labelledby="whatif-heading" className="border-t border-line pt-5">
        <div className="flex items-center justify-between gap-3">
          <h3 id="whatif-heading" className="text-sm font-semibold text-ink">
            What if you changed…
          </h3>
          <Button size="sm" variant="quiet" icon={<ArrowCounterClockwise size={14} />} onClick={() => setShifts({})} disabled={!anyActive}>
            Reset
          </Button>
        </div>
        <div className="mt-3 space-y-3.5">
          {levers.map((v) => {
            const value = shifts[v.id] ?? 0;
            const id = `lever-${v.id}`;
            return (
              <div key={v.id}>
                <div className="flex items-baseline justify-between gap-3 text-[13px]">
                  <label htmlFor={id} className="text-ink-2">
                    {v.label}
                    {v.verdict === 'no-effect' && <span className="text-muted"> · no effect, tested</span>}
                  </label>
                  <output htmlFor={id} className={cx('num', value ? 'text-ink' : 'text-muted')}>
                    {formatSignedPercent(value)}
                  </output>
                </div>
                <input
                  id={id}
                  type="range"
                  min={-50}
                  max={100}
                  step={1}
                  value={value}
                  onChange={(e) => setShifts((s) => ({ ...s, [v.id]: Number(e.target.value) }))}
                  className="mt-1 w-full accent-[var(--teal)]"
                />
              </div>
            );
          })}
        </div>

        {/* Answer */}
        <div className="mt-4 rounded-[var(--r-md)] bg-paper-2 px-4 py-3" aria-live="polite">
          {error ? (
            <p className="text-[13px] text-ember-ink">{error}</p>
          ) : answer && anyActive ? (
            <div className="space-y-2">
              <p className="text-[13px] text-ink-2">
                Failure risk <span className="num text-ink">{formatRisk(answer.baselineRisk)}</span> →{' '}
                <span className={cx('num text-base font-semibold', answer.risk < answer.baselineRisk ? 'text-teal-ink' : 'text-ember-ink')}>{formatRisk(answer.risk)}</span>{' '}
                <span className="num text-muted">
                  ({formatPoints(answer.risk - answer.baselineRisk)}, 90% range {formatRisk(answer.riskLow)}–{formatRisk(answer.riskHigh)})
                </span>
              </p>
              <Meter
                value={answer.risk}
                low={answer.riskLow}
                high={answer.riskHigh}
                max={Math.max(answer.baselineRisk, answer.riskHigh, 0.05)}
                tone={answer.risk < answer.baselineRisk ? 'teal' : 'ember'}
                label={`Predicted risk ${formatRisk(answer.risk)}`}
              />
            </div>
          ) : (
            <p className="text-[13px] text-muted">{best ? `Move a slider, or press “Try it” on ${label(best.variableId)}.` : 'Move a slider to ask the twin.'}</p>
          )}
        </div>
      </section>
    </div>
  );
}
