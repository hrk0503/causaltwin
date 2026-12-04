'use client';

/**
 * @file GraphPanel.tsx
 * @module components/twin/GraphPanel
 *
 * The discovered causal graph with its controls:
 *  - "After experiments" vs "Passive data only" (what the experiment agent changed),
 *  - "Check against truth" (simulated scenarios only: right / wrong / missed links),
 *  - a legend, and an inspector for the selected variable.
 */

import { useState } from 'react';
import type { AnalysisResult } from '@/engine/analyze';
import { CausalGraph } from '@/components/graph/CausalGraph';
import { Badge, Segmented, Switch } from '@/components/ui/primitives';
import { formatValue } from '@/lib/format';
import { VerdictBadge } from './VerdictBadge';

type View = 'after' | 'before';

export function GraphPanel({ result, selectedId, onSelect }: { result: AnalysisResult; selectedId: string | null; onSelect: (id: string | null) => void }) {
  const hasExperiments = !!result.experiments && result.experiments.experiments.length > 0;
  const [view, setView] = useState<View>('after');
  const [showTruth, setShowTruth] = useState(false);
  const edges = view === 'after' || !hasExperiments ? result.graph : result.observationalGraph;
  const selected = result.variables.find((v) => v.id === selectedId) ?? null;
  const label = (id: string) => result.variables.find((v) => v.id === id)?.label ?? id;

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
        <h2 className="text-[15px] font-semibold text-ink">Causal graph</h2>
        <div className="flex flex-wrap items-center gap-3">
          {hasExperiments && (
            <Segmented
              label="Graph version"
              value={view}
              onChange={setView}
              items={[
                { id: 'after', label: 'After experiments' },
                { id: 'before', label: 'Passive data only' },
              ]}
            />
          )}
          {result.truth && <Switch checked={showTruth} onChange={setShowTruth} label="Check against truth" />}
        </div>
      </div>

      <CausalGraph
        className="mt-2 flex-1 px-2"
        variables={result.variables}
        edges={edges}
        outcomeId={result.outcomeId}
        truth={result.truth}
        showTruth={showTruth}
        selectedId={selectedId}
        onSelect={onSelect}
        label={`Causal graph ${view === 'after' ? 'after experiments' : 'from passive data only'}: ${edges.length} links between ${result.variables.length} variables.`}
      />

      {/* Legend: switches with the truth overlay so it always explains what is drawn. */}
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-line px-5 py-3 text-[12px] text-muted" aria-label="Legend">
        {showTruth && result.truth ? (
          <>
            <LegendItem stroke="var(--teal)" text="correct link" />
            <LegendItem stroke="var(--ember)" dash="5 3" text="wrong direction" />
            <LegendItem stroke="var(--ember)" dash="1.5 3" text="link that is not real" />
            <LegendItem stroke="var(--stone)" dash="1.5 3" text="missed link" />
          </>
        ) : (
          <>
            <LegendItem stroke="var(--ember)" text="path to failure" />
            <LegendItem stroke="var(--ink-2)" text="cause → effect" />
            <LegendItem stroke="var(--ink-2)" dash="4 3" text="link, direction unknown" />
            <li className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-teal" aria-hidden /> confirmed by experiment
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span className="h-3 w-4 rounded-[4px] border border-dashed border-stone" aria-hidden /> correlated decoy
            </li>
          </>
        )}
      </ul>

      {/* Inspector */}
      <div className="min-h-[92px] border-t border-line px-5 py-3.5" aria-live="polite">
        {selected ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-ink">{selected.label}</h3>
              <VerdictBadge verdict={selected.verdict} isOutcome={selected.id === result.outcomeId} />
              {selected.actionable && <Badge tone="stone">you can change this</Badge>}
            </div>
            <p className="text-[13px] leading-relaxed text-ink-2">{selected.description}</p>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-[12.5px] sm:grid-cols-4">
              <Stat term="Average" value={formatValue(selected.mean, selected.unit)} />
              {selected.id !== result.outcomeId && <Stat term="Correlation with failure" value={selected.correlationWithOutcome.toFixed(2).replace('-', '−')} />}
              <Stat
                term="Caused by"
                value={
                  result.graph
                    .filter((e) => e.to === selected.id && e.status !== 'undirected')
                    .map((e) => label(e.from))
                    .join(', ') || 'nothing measured'
                }
              />
              <Stat
                term="Affects"
                value={
                  result.graph
                    .filter((e) => e.from === selected.id && e.status !== 'undirected')
                    .map((e) => label(e.to))
                    .join(', ') || 'nothing measured'
                }
              />
            </dl>
          </div>
        ) : (
          <p className="text-[13px] text-muted">Select a variable in the graph to see what drives it and what it drives.</p>
        )}
      </div>
    </div>
  );
}

function LegendItem({ stroke, dash, text }: { stroke: string; dash?: string; text: string }) {
  return (
    <li className="inline-flex items-center gap-1.5">
      <svg width="22" height="8" aria-hidden>
        <line x1="1" y1="4" x2="21" y2="4" stroke={stroke} strokeWidth="1.8" strokeDasharray={dash} strokeLinecap="round" />
      </svg>
      {text}
    </li>
  );
}

function Stat({ term, value }: { term: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted">{term}</dt>
      <dd className="num truncate text-ink" title={value}>
        {value}
      </dd>
    </div>
  );
}
