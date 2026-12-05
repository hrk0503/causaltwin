'use client';

/**
 * @file GraphPanel.tsx
 * @module components/twin/GraphPanel
 *
 * The discovered causal graph with its controls:
 *  - "After experiments" vs "Passive data only" (what the experiment agent changed),
 *  - "Check against truth" (simulated scenarios only: right / wrong / missed links),
 *  - a legend, and an inspector for the selected variable.
 *
 * DESIGN DECISIONS
 * ----------------
 * - The standard card header (signal-blue icon tile = evidence, 16 px title) with
 *   the graph controls on its right. The canvas sits on the faint lab grid
 *   (`.paper-grid`) so the graph reads as an instrument.
 * - The legend uses exactly the marks the graph draws (same colours, dashes,
 *   badge and tape pattern) as a plain inline key, and swaps with the truth
 *   overlay so it always explains what is on screen.
 * - The inspector takes the colour of the selected node's role (ember cause,
 *   caution decoy, ink outcome…) as a left accent, so selection feels connected.
 *   It is an `aria-live` region: selecting a node announces its summary.
 */

import { useState, type ReactNode } from 'react';
import { Check, CursorClick, Graph } from '@phosphor-icons/react';
import type { AnalysisResult } from '@/engine/analyze';
import { CausalGraph } from '@/components/graph/CausalGraph';
import { Segmented, Switch, cx } from '@/components/ui/primitives';
import { formatValue } from '@/lib/format';
import { CardHeader, Chip } from './visual/Card';
import { VerdictBadge } from './VerdictBadge';

type View = 'after' | 'before';

/** The graph card: header controls, the interactive graph, legend and inspector. */
export function GraphPanel({ result, selectedId, onSelect }: { result: AnalysisResult; selectedId: string | null; onSelect: (id: string | null) => void }) {
  const hasExperiments = !!result.experiments && result.experiments.experiments.length > 0;
  const [view, setView] = useState<View>('after');
  const [showTruth, setShowTruth] = useState(false);
  const edges = view === 'after' || !hasExperiments ? result.graph : result.observationalGraph;
  const selected = result.variables.find((v) => v.id === selectedId) ?? null;
  const label = (id: string) => result.variables.find((v) => v.id === id)?.label ?? id;

  return (
    <div className="flex h-full flex-col">
      <CardHeader
        className="px-5 pt-5"
        icon={<Graph size={20} weight="duotone" />}
        // Signal blue = evidence: the graph is what the data and experiments showed.
        tone="signal"
        title="Causal graph"
        titleId="graph-heading"
        subtitle={`${edges.length} links between ${result.variables.length} variables`}
        actions={
          <>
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
          </>
        }
      />

      <CausalGraph
        className="paper-grid mx-3 mt-4 flex-1 rounded-[10px] border border-line px-1 py-2 sm:mx-5 sm:px-2"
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
      <ul className="flex flex-wrap gap-x-5 gap-y-2 px-5 py-4 text-[13px] text-ink-2" aria-label="Legend">
        {showTruth && result.truth ? (
          <>
            <LegendItem swatch={<LineSwatch stroke="var(--teal)" />} text="Correct link" />
            <LegendItem swatch={<LineSwatch stroke="var(--ember)" dash="5 3" />} text="Wrong direction" />
            <LegendItem swatch={<LineSwatch stroke="var(--ember)" dash="1.5 3" />} text="Link that is not real" />
            <LegendItem swatch={<LineSwatch stroke="var(--stone)" dash="1.5 3" />} text="Missed link" />
          </>
        ) : (
          <>
            <LegendItem swatch={<LineSwatch stroke="var(--ember-fill)" pulse width={2.6} />} text="Path to failure" />
            <LegendItem swatch={<LineSwatch stroke="var(--ink-2)" />} text="Direct cause" />
            <LegendItem swatch={<LineSwatch stroke="var(--ink-2)" dash="4 3" />} text="Direction unknown" />
            <LegendItem
              swatch={
                <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-signal-fill text-white">
                  <Check size={9} weight="bold" />
                </span>
              }
              text="Confirmed by experiment"
            />
            <LegendItem swatch={<span className="caution-stripes h-3 w-4 rounded-[3px] ring-1 ring-caution" />} text="Correlated decoy" />
            <LegendItem swatch={<span className="h-3 w-4 rounded-[3px] bg-ember-fill ring-1 ring-ember" />} text="The failure" />
          </>
        )}
      </ul>

      {/* Inspector: announces the selected variable (aria-live). */}
      <div className="min-h-[88px] border-t border-line px-5 py-4" aria-live="polite">
        {selected ? (
          <div key={selected.id} className={cx('rise-in space-y-2.5 border-l-[3px] pl-3.5', accentFor(selected))}>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-[16px] leading-6 text-ink">{selected.label}</h3>
              <VerdictBadge verdict={selected.verdict} isOutcome={selected.id === result.outcomeId} />
              {selected.actionable && <Chip tone="teal">You can change this</Chip>}
            </div>
            <p className="text-[14px] leading-6 text-ink-2">{selected.description}</p>
            <dl className="grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-4">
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
          <p className="flex items-center gap-2 text-[14px] text-muted">
            <CursorClick size={16} weight="duotone" aria-hidden className="shrink-0 text-signal" />
            Select a variable in the graph to see what drives it and what it drives.
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Left-accent colour for the inspector, matching the selected node's role in
 * the graph: ink for the failure, ember for causes, caution for refuted
 * variables, stone otherwise.
 */
function accentFor(v: AnalysisResult['variables'][number]): string {
  if (v.verdict === 'causes-failure' || v.causalPathToOutcome) return 'border-ember-fill';
  if (v.verdict === 'no-effect') return 'border-caution-fill';
  return 'border-line-2';
}

/** One legend entry: a small swatch drawn like the graph's own mark, plus its meaning. */
function LegendItem({ swatch, text }: { swatch: ReactNode; text: string }) {
  return (
    <li className="inline-flex items-center gap-2">
      <span aria-hidden className="flex items-center">
        {swatch}
      </span>
      {text}
    </li>
  );
}

/**
 * A short line sample. With `pulse`, darker dashes sit on the line like the
 * causal-path pulses in the graph. They are drawn still on purpose: the design
 * system allows only one perpetual motion (the pulses in the graph itself).
 */
function LineSwatch({ stroke, dash, width = 1.8, pulse = false }: { stroke: string; dash?: string; width?: number; pulse?: boolean }) {
  return (
    <svg width="24" height="10" className="overflow-visible">
      <line x1="2" y1="5" x2="22" y2="5" stroke={stroke} strokeWidth={width} strokeDasharray={dash} strokeLinecap="round" />
      {pulse && <line x1="2" y1="5" x2="22" y2="5" stroke="var(--ember)" strokeWidth={3.4} strokeLinecap="round" strokeDasharray="5 9" strokeDashoffset={-3} />}
    </svg>
  );
}

/** One inspector fact, as a small tinted tile (dt above dd). */
function Stat({ term, value }: { term: string; value: string }) {
  return (
    <div className="min-w-0 rounded-[8px] border border-line bg-paper px-3 py-2">
      <dt className="text-[12px] text-muted">{term}</dt>
      <dd className="num truncate text-ink" title={value}>
        {value}
      </dd>
    </div>
  );
}
