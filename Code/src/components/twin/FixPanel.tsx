'use client';

/**
 * @file FixPanel.tsx
 * @module components/twin/FixPanel
 *
 * "What should we change?" — the smallest fixes the twin found, plus a live
 * what-if console: drag any lever and the fitted causal model (in the worker)
 * answers in milliseconds, with a 90% interval from the bootstrap ensemble.
 *
 * DESIGN DECISIONS
 * ----------------
 * - Teal is the colour of a fix, so fixes, slider fills and the "better" answer
 *   are teal; an answer that makes things worse turns ember.
 * - Each fix is a row card with a "Try it" button. The highlighted card is the
 *   one currently APPLIED in the what-if console (derived from the slider state,
 *   so it always tells the truth): teal border and tint, and its button reads
 *   "Applied" with a check (`aria-pressed`). Pressing it again clears it.
 *   The "smallest fix" badge always stays on the recommended option.
 * - Each card's meter shows the predicted risk, the hatched 90% band and an ink
 *   tick at today's risk, so the improvement is visible without reading numbers.
 * - Sliders are native range inputs restyled in twin.module.css (teal fill from
 *   the zero tick to the thumb, violet focus ring), so keyboard and screen-reader
 *   behaviour is the browser's own.
 * - The answer card is an `aria-live` region; its big number is plain text, so
 *   every new answer is announced once.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { ArrowCounterClockwise, ArrowRight, Check, Lightning, SlidersHorizontal } from '@phosphor-icons/react';
import type { AnalysisResult } from '@/engine/analyze';
import type { WhatIfResult } from '@/engine/causal/recommend';
import type { Intervention } from '@/engine/core/types';
import { Button, cx } from '@/components/ui/primitives';
import { formatPoints, formatRisk, formatSignedPercent } from '@/lib/format';
import { Chip, IconTile } from './visual/Card';
import { RiskMeter } from './visual/RiskMeter';
import styles from './visual/twin.module.css';

/** Slider range, in percent change of the lever (shared by the input and its track paint). */
const MIN = -50;
const MAX = 100;
/** Maps a slider value to 0..1 along the track. */
const frac = (x: number) => (x - MIN) / (MAX - MIN);

/** The Fix tab: recommended smallest fixes and the live what-if console. */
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
  const active = Object.entries(shifts).filter(([, p]) => p !== 0);
  const anyActive = active.length > 0;
  // The fix currently applied in the console: exactly one lever moved, by exactly
  // that fix's amount. Derived from the sliders, so moving a slider by hand
  // (or pressing Reset) un-highlights the card at once.
  const appliedId = active.length === 1 ? rec.fixes.find((f) => f.variableId === active[0][0] && f.percent === active[0][1])?.variableId : undefined;

  return (
    <div className="space-y-6">
      {/* Recommended fixes */}
      <section aria-labelledby="fix-heading">
        <h3 id="fix-heading" className="font-display text-[16px] leading-6 text-ink">
          Smallest changes that bring failure risk to <span className="num text-teal">{formatRisk(rec.targetRisk)}</span>
        </h3>
        <p className="mt-1 text-[13px] leading-5 text-muted">
          Risk right now: <span className="num font-semibold text-ember-ink">{formatRisk(rec.baselineRisk)}</span>. Each change is tested on the fitted causal model; the hatched
          band is the 90% range across 20 refits.
        </p>
        {rec.fixes.length === 0 ? (
          <p className="mt-4 rounded-[8px] bg-paper px-4 py-3 text-[14px] text-ink-2">
            None of the levers you control has a causal path to failure in this data. The fix has to come from outside it.
          </p>
        ) : (
          <ol className="mt-4 space-y-2">
            {rec.fixes.slice(0, 4).map((f, i) => {
              // The recommended option keeps its badge whatever is applied.
              const recommended = i === 0 && f.reachable;
              const applied = f.variableId === appliedId;
              const name = `${label(f.variableId)} ${formatSignedPercent(f.percent)}`;
              return (
                <li
                  key={f.variableId}
                  className={cx(
                    'rise-in rounded-[10px] border p-4 transition-[border-color,background-color,box-shadow] duration-200',
                    // Applied = teal border + tint + ring; otherwise a plain card that darkens its border on hover.
                    applied ? 'border-teal-fill bg-teal-soft/40 shadow-[0_0_0_1px_var(--teal-fill)]' : 'border-line bg-card hover:border-line-2',
                  )}
                  style={{ '--i': i } as CSSProperties}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="truncate text-[14px] font-semibold text-ink">{label(f.variableId)}</span>
                      <span className="num text-[14px] font-semibold text-teal-ink">{formatSignedPercent(f.percent)}</span>
                      {recommended && <Chip tone="teal">Smallest fix</Chip>}
                      {!f.reachable && <Chip tone="stone">Helps, cannot reach target alone</Chip>}
                    </div>
                    <Button
                      size="sm"
                      variant={applied ? 'primary' : 'secondary'}
                      icon={applied ? <Check size={16} weight="bold" /> : <Lightning size={16} weight="bold" />}
                      // Toggle: applying sets this one lever; pressing "Applied" clears the console.
                      onClick={() => setShifts(applied ? {} : { [f.variableId]: f.percent })}
                      aria-pressed={applied}
                      // The name starts with the visible words (WCAG 2.5.3, label in name).
                      aria-label={`${applied ? 'Applied' : 'Try it'}: ${name} in the what-if console`}
                      className="shrink-0"
                    >
                      {applied ? 'Applied' : 'Try it'}
                    </Button>
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <RiskMeter
                      value={f.predictedRisk}
                      low={f.riskLow}
                      high={f.riskHigh}
                      max={Math.max(rec.baselineRisk, 0.05)}
                      marker={rec.baselineRisk}
                      tone="teal"
                      i={i}
                      label={`Predicted risk ${formatRisk(f.predictedRisk)}`}
                    />
                    {/* Predicted risk and its 90% range, right-aligned in a fixed column. */}
                    <span className="num w-[120px] shrink-0 text-right text-[13px]">
                      <span className="font-semibold text-ink">{formatRisk(f.predictedRisk)}</span>{' '}
                      <span className="text-muted">
                        ({formatRisk(f.riskLow)}–{formatRisk(f.riskHigh)})
                      </span>
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {rec.noEffect.length > 0 && (
          <p className="mt-3 flex gap-2 text-[13px] leading-5 text-muted">
            {/* Caution-yellow dot: these levers are refuted (the decoy colour). */}
            <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-caution-fill" />
            <span>No effect on failure: {rec.noEffect.map((f) => `${label(f.variableId)}${f.refutedByExperiment ? ' (tested)' : ''}`).join(', ')}.</span>
          </p>
        )}
      </section>

      {/* What-if console */}
      <section aria-labelledby="whatif-heading" className="border-t border-line pt-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <IconTile tone="teal">
              <SlidersHorizontal size={20} weight="duotone" />
            </IconTile>
            <h3 id="whatif-heading" className="font-display text-[16px] leading-6 text-ink">
              What if you changed…
            </h3>
          </div>
          <Button size="sm" variant="quiet" icon={<ArrowCounterClockwise size={16} weight="bold" />} onClick={() => setShifts({})} disabled={!anyActive}>
            Reset
          </Button>
        </div>
        <div className="mt-4 space-y-4">
          {levers.map((v) => {
            // Own keys only: never an inherited Object.prototype member.
            const value = Object.hasOwn(shifts, v.id) ? (shifts[v.id] ?? 0) : 0;
            const id = `lever-${v.id}`;
            // Track paint: zero tick, and teal fill between zero and the thumb.
            const track = { '--zero': frac(0), '--lo': frac(Math.min(0, value)), '--hi': frac(Math.max(0, value)) } as CSSProperties;
            return (
              <div key={v.id}>
                <div className="flex items-center justify-between gap-3 text-[14px]">
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <label htmlFor={id} className="font-medium text-ink-2">
                      {v.label}
                    </label>
                    {/* Refuted levers say so, in the decoy colour (outside the label, so the name stays short). */}
                    {v.verdict === 'no-effect' && <Chip tone="caution">No effect, tested</Chip>}
                  </span>
                  <output
                    htmlFor={id}
                    className={cx(
                      'num min-w-[52px] rounded-full px-2 py-0.5 text-right text-[13px] transition-colors duration-200',
                      value ? 'bg-teal-soft font-semibold text-teal-ink' : 'text-muted',
                    )}
                  >
                    {formatSignedPercent(value)}
                  </output>
                </div>
                <input
                  id={id}
                  type="range"
                  min={MIN}
                  max={MAX}
                  step={1}
                  value={value}
                  onChange={(e) => setShifts((s) => ({ ...s, [v.id]: Number(e.target.value) }))}
                  className={cx('mt-1', styles.range)}
                  style={track}
                />
              </div>
            );
          })}
        </div>

        {/* Answer: tinted by direction (teal = better, ember = worse). */}
        <div
          className={cx(
            'mt-5 rounded-[10px] border px-4 py-4 transition-colors duration-300',
            error
              ? 'border-ember-fill/40 bg-ember-soft'
              : answer && anyActive
                ? answer.risk < answer.baselineRisk
                  ? 'border-teal-fill/40 bg-teal-soft/60'
                  : 'border-ember-fill/40 bg-ember-soft'
                : 'border-line bg-paper',
          )}
          aria-live="polite"
        >
          {error ? (
            <p className="text-[14px] text-ember-ink">{error}</p>
          ) : answer && anyActive ? (
            <div className="space-y-3">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-ink-2">
                <span>Failure risk</span>
                <span className="num font-medium text-ink">{formatRisk(answer.baselineRisk)}</span>
                {/* Arrow icon between "now" and "after the change"; read as "to". */}
                <ArrowRight size={16} weight="bold" aria-hidden className="text-muted" />
                <span className="sr-only">to</span>
                <span className={cx('font-display text-[24px] leading-8 tabular-nums', answer.risk < answer.baselineRisk ? 'text-teal-ink' : 'text-ember-ink')}>
                  {formatRisk(answer.risk)}
                </span>
                <span className="num text-[13px] text-muted">
                  ({formatPoints(answer.risk - answer.baselineRisk)}, 90% range {formatRisk(answer.riskLow)}–{formatRisk(answer.riskHigh)})
                </span>
              </p>
              <RiskMeter
                value={answer.risk}
                low={answer.riskLow}
                high={answer.riskHigh}
                max={Math.max(answer.baselineRisk, answer.riskHigh, 0.05)}
                marker={answer.baselineRisk}
                tone={answer.risk < answer.baselineRisk ? 'teal' : 'ember'}
                size="lg"
                label={`Predicted risk ${formatRisk(answer.risk)}`}
              />
            </div>
          ) : (
            <p className="text-[14px] text-muted">{best ? `Move a slider, or press “Try it” on ${label(best.variableId)}.` : 'Move a slider to ask the twin.'}</p>
          )}
        </div>
      </section>
    </div>
  );
}
