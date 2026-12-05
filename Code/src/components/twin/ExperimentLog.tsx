/**
 * @file ExperimentLog.tsx
 * @module components/twin/ExperimentLog
 *
 * The experiment agent's lab notebook: for every experiment, why the agent chose
 * it, what it did (hold the variable low vs high on a replay of the system), what
 * it measured, and which links it settled or corrected.
 *
 * DESIGN DECISIONS
 * ----------------
 * - A vertical timeline: a hairline rail with one numbered marker per step in
 *   signal blue (evidence), so the log reads as a sequence of lab runs.
 * - The verdict chip leads each step's results in the palette's meaning:
 *   ember = changing it moved failure risk (a cause), caution = no effect (the
 *   decoy colour). Settled directions are teal (verified), corrections signal.
 * - "Held X at a vs b" shows the two values as small chips so the intervention
 *   itself is visible at a glance.
 * - Steps rise in with a short stagger when the tab opens.
 */

import type { CSSProperties } from 'react';
import { Flask } from '@phosphor-icons/react';
import type { AnalysisResult } from '@/engine/analyze';
import { formatCount, formatPoints, formatValue } from '@/lib/format';
import { Chip } from './visual/Card';

/** The Experiments tab: the agent's ordered log of interventions and findings. */
export function ExperimentLog({ result }: { result: AnalysisResult }) {
  const report = result.experiments;
  const v = (id: string) => result.variables.find((x) => x.id === id);

  if (!report) {
    return (
      <div className="flex gap-3 rounded-[10px] border border-line bg-paper p-4">
        <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-signal-soft text-signal">
          <Flask size={20} weight="duotone" />
        </span>
        <p className="text-[14px] leading-6 text-ink-2">
          No experiments were run: an uploaded file is a record of the past, with no simulator to intervene on. The graph comes from the data alone, so links marked “direction
          unknown” stay unknown.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-display text-[16px] leading-6 text-ink">Experiments on the twin</h3>
        <p className="mt-1 text-[13px] leading-5 text-muted">
          Passive data cannot tell cause from coincidence, so the agent ran controlled experiments. Each one replays the system twice with the same random noise, holding one
          variable low in one run and high in the other, then measures what moved.
        </p>
      </div>
      <div className="relative">
        {/* The timeline rail behind the step markers. A sibling of the list, not a
            child: an <ol> may only contain <li> elements. */}
        <span aria-hidden className="absolute bottom-4 left-[15px] top-4 w-px bg-line-2" />
        <ol className="relative space-y-4">
          {report.experiments.map((e, i) => {
            const target = v(e.targetId);
            const risk = e.outcomeEffect;
            return (
              <li key={e.step} className="rise-in relative pl-11" style={{ '--i': i } as CSSProperties}>
                {/* Step marker: the step number in a signal-blue disc (evidence). */}
                <span
                  aria-hidden
                  className="num absolute left-0 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-signal-soft text-[13px] font-semibold text-signal ring-4 ring-card"
                >
                  {e.step}
                </span>
                <div className="rounded-[10px] border border-line bg-card p-4 transition-colors duration-200 hover:border-line-2">
                  <h4 className="flex flex-wrap items-center gap-1.5 text-[14px] font-semibold leading-6 text-ink">
                    <Flask size={16} weight="duotone" aria-hidden className="text-signal" />
                    Held {target?.label ?? e.targetId} at
                    <span className="num rounded-[6px] bg-signal-soft px-1.5 text-[13px] font-medium text-signal">{formatValue(e.lowValue, target?.unit)}</span>
                    vs
                    <span className="num rounded-[6px] bg-signal-soft px-1.5 text-[13px] font-medium text-signal">{formatValue(e.highValue, target?.unit)}</span>
                  </h4>
                  <p className="mt-1 text-[13px] leading-5 text-muted">{e.reason}</p>
                  <ul className="mt-2 space-y-1 text-[14px] leading-6 text-ink-2">
                    {e.findings.map((f, k) => (
                      <li key={k} className="flex gap-2">
                        {/* Small evidence-blue bullet, aligned to the first line. */}
                        <span aria-hidden className="mt-[11px] h-1 w-1 shrink-0 rounded-full bg-signal-fill" />
                        {f}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {/* Verdict: ember when failure risk moved (a cause), caution when it did not. */}
                    <Chip tone={risk.moved ? 'ember' : 'caution'}>Failure risk {risk.moved ? formatPoints(risk.difference) : 'unchanged'}</Chip>
                    {e.oriented.length > 0 && <Chip tone="teal">{e.oriented.length === 1 ? '1 direction settled' : `${e.oriented.length} directions settled`}</Chip>}
                    {e.corrected.length > 0 && <Chip tone="signal">{e.corrected.length === 1 ? '1 wrong guess corrected' : `${e.corrected.length} wrong guesses corrected`}</Chip>}
                    <span className="num text-[12px] text-muted">{formatCount(e.samplesPerArm)} samples per run</span>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="rounded-[8px] border border-line bg-paper px-3 py-2 text-[13px] leading-5 text-muted">
        <span className="font-medium text-ink-2">Stopped:</span> {report.stopReason}
      </p>
    </div>
  );
}
