/**
 * @file ExperimentLog.tsx
 * @module components/twin/ExperimentLog
 *
 * The experiment agent's lab notebook: for every experiment, why the agent chose
 * it, what it did (hold the variable low vs high on a replay of the system), what
 * it measured, and which links it settled or corrected.
 */

import type { AnalysisResult } from '@/engine/analyze';
import { Badge } from '@/components/ui/primitives';
import { formatCount, formatPoints, formatValue } from '@/lib/format';

export function ExperimentLog({ result }: { result: AnalysisResult }) {
  const report = result.experiments;
  const v = (id: string) => result.variables.find((x) => x.id === id);

  if (!report) {
    return (
      <p className="text-[13px] leading-relaxed text-muted">
        No experiments were run: an uploaded file is a record of the past, with no simulator to intervene on. The graph comes from the data alone, so links marked “direction
        unknown” stay unknown.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-[13px] leading-relaxed text-muted">
        Passive data cannot tell cause from coincidence, so the agent ran controlled experiments on the twin. Each one replays the system twice with the same random noise, holding
        one variable low in one run and high in the other, then measures what moved.
      </p>
      <ol className="relative space-y-4 border-l border-line pl-5">
        {report.experiments.map((e) => {
          const target = v(e.targetId);
          const risk = e.outcomeEffect;
          return (
            <li key={e.step} className="relative">
              <span className="num absolute -left-[31px] top-0 flex h-5 w-5 items-center justify-center rounded-full border border-line bg-card text-[11px] text-ink-2" aria-hidden>
                {e.step}
              </span>
              <h3 className="text-[13.5px] font-medium text-ink">
                Held {target?.label ?? e.targetId} at {formatValue(e.lowValue, target?.unit)} vs {formatValue(e.highValue, target?.unit)}
              </h3>
              <p className="mt-0.5 text-[12.5px] text-muted">{e.reason}</p>
              <ul className="mt-1.5 space-y-0.5 text-[13px] text-ink-2">
                {e.findings.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <Badge tone={risk.moved ? 'ember' : 'stone'}>failure risk {risk.moved ? formatPoints(risk.difference) : 'unchanged'}</Badge>
                {e.oriented.length > 0 && <Badge tone="teal">{e.oriented.length === 1 ? '1 direction settled' : `${e.oriented.length} directions settled`}</Badge>}
                {e.corrected.length > 0 && <Badge tone="ember">{e.corrected.length === 1 ? '1 wrong guess corrected' : `${e.corrected.length} wrong guesses corrected`}</Badge>}
                <span className="num text-[11.5px] text-muted">{formatCount(e.samplesPerArm)} samples per run</span>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="text-[12.5px] text-muted">Stopped: {report.stopReason}</p>
    </div>
  );
}
