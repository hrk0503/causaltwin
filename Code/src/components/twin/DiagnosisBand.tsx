'use client';

/**
 * @file DiagnosisBand.tsx
 * @module components/twin/DiagnosisBand
 *
 * The answer first. The top of every run: a "Diagnosis" card with the engine's
 * one-sentence verdict and its summary, then a row of four KPI stat cards
 * (failure rate, root cause, smallest fix, prediction check).
 *
 * DESIGN DECISIONS
 * ----------------
 * - Enterprise stat cards: white surface, a small meaning-coloured icon tile,
 *   a 13 px label, the value in Poppins 600, and one line of context below.
 *   Colour is meaning, never decoration:
 *     Failure rate      ember tile, ember delta chip   (the failure)
 *     Root cause        ember tile, ember drift chip   (the cause)
 *     Smallest fix      teal tile, teal result         (the fix)
 *     Prediction check  teal tile, signal "predicted"  (verified by a replay)
 * - The verdict sentence is plain text from the engine. Inside it, the root
 *   cause is coloured ember and a decoy gets a soft caution-yellow mark, found by
 *   a case-insensitive match on the variable labels. Still React text only:
 *   nothing from the engine is ever rendered as HTML.
 * - Numbers count up when a run finishes. The workspace re-mounts this band per
 *   run (`key={runId}`), so the count replays exactly once per analysis.
 * - Semantics: the card is a <section> labelled by its h2; the KPIs are a <dl>
 *   of term/value pairs (each card is a <div> group of <dt>/<dd>).
 */

import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Crosshair, SealCheck, Stethoscope, TrendUp, Wrench } from '@phosphor-icons/react';
import type { AnalysisResult } from '@/engine/analyze';
import { formatPoints, formatRisk, formatSignedPercent } from '@/lib/format';
import { CountUp } from './visual/CountUp';
import { Card, CardHeader, Chip, IconTile, type Tone } from './visual/Card';

/** One highlight rule for the headline: a phrase and how to paint it. */
type Mark = { text: string; kind: 'cause' | 'decoy' };

/**
 * Splits `text` into plain and highlighted pieces for every phrase in `marks`
 * (case-insensitive, earliest match first). Returns React nodes, never HTML.
 */
function highlight(text: string, marks: Mark[]): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let key = 0;
  // Ignore empty labels; longer phrases first so "Coolant pressure" wins over "Coolant".
  const usable = marks.filter((m) => m.text.trim().length > 1).sort((a, b) => b.text.length - a.text.length);
  while (rest) {
    const lower = rest.toLowerCase();
    // Find the earliest occurrence of any phrase in what is left of the sentence.
    let best: { at: number; mark: Mark } | null = null;
    for (const m of usable) {
      const at = lower.indexOf(m.text.toLowerCase());
      if (at >= 0 && (!best || at < best.at)) best = { at, mark: m };
    }
    if (!best) {
      out.push(rest);
      break;
    }
    if (best.at > 0) out.push(rest.slice(0, best.at));
    const word = rest.slice(best.at, best.at + best.mark.text.length);
    out.push(
      best.mark.kind === 'cause' ? (
        // Root cause: the text-safe ember (≥ 4.6:1 on white).
        <span key={key++} className="text-ember">
          {word}
        </span>
      ) : (
        // Decoy: a soft caution-yellow mark behind ink text (the decoy colour, calm).
        <span key={key++} className="rounded-[4px] bg-caution-soft px-1 [box-decoration-break:clone]">
          {word}
        </span>
      ),
    );
    rest = rest.slice(best.at + best.mark.text.length);
  }
  return out;
}

/** The run's diagnosis card and its four KPI stat cards. */
export function DiagnosisBand({ result }: { result: AnalysisResult }) {
  const a = result.attribution;
  const fix = result.recommendation.fixes.find((f) => f.reachable) ?? result.recommendation.fixes[0];
  const root = a.contributions.find((c) => c.causal && c.contribution > 0);
  const label = (id: string) => result.variables.find((v) => v.id === id)?.label ?? id;
  const check = result.predictionCheck;
  // Decoys as the graph defines them: correlated with failure, proven harmless.
  const decoys = result.variables.filter((v) => v.id !== result.outcomeId && v.verdict === 'no-effect' && Math.abs(v.correlationWithOutcome) >= 0.2);
  const marks: Mark[] = [...(root ? [{ text: label(root.variableId), kind: 'cause' as const }] : []), ...decoys.map((d) => ({ text: d.label, kind: 'decoy' as const }))];
  // Change in failure risk between the healthy past and now (percentage points).
  const rise = a.currentRisk - a.referenceRisk;

  return (
    <div className="space-y-4">
      {/* Diagnosis card: the verdict sentence and the engine's summary. */}
      <Card aria-labelledby="diagnosis-heading" className="p-5 sm:p-6">
        <CardHeader icon={<Stethoscope size={20} weight="duotone" />} tone="ember" title="Diagnosis" titleId="diagnosis-heading" />
        {/* The verdict: the strongest sentence on the page, 20-22 px Poppins. */}
        <p className="mt-4 max-w-[60ch] font-display text-[20px] leading-[1.4] text-ink sm:text-[22px]">{highlight(result.narrative.headline, marks)}</p>
        <p className="mt-2 max-w-[80ch] text-[14px] leading-6 text-ink-2">{result.narrative.summary}</p>
      </Card>

      {/* KPI row: four equal stat cards (2 × 2 on tablets and phones). */}
      <dl className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4">
        {/* 1. Failure rate: the problem, in ember. */}
        <Stat term="Failure rate" tone="ember" icon={<TrendUp size={16} weight="bold" />}>
          <div className="flex flex-wrap items-center gap-2">
            <CountUp value={a.currentRisk} format={formatRisk} className="font-display text-[28px] leading-9 text-ink tabular-nums" />
            {/* Delta chip: direction and size of the change, ember when it got worse. */}
            <Chip tone={rise > 0 ? 'ember' : 'teal'} icon={rise > 0 ? <ArrowUpRight size={12} weight="bold" /> : <ArrowDownRight size={12} weight="bold" />}>
              {formatPoints(rise)}
            </Chip>
          </div>
          <Meta>
            Up from <span className="num font-medium text-ink-2">{formatRisk(a.referenceRisk)}</span> in the healthy past
          </Meta>
        </Stat>

        {/* 2. Root cause: the named cause and how far it drifted. */}
        <Stat term="Root cause" tone="ember" icon={<Crosshair size={16} weight="bold" />}>
          {root ? (
            <>
              <span className="block truncate font-display text-[20px] leading-9 text-ink" title={label(root.variableId)}>
                {label(root.variableId)}
              </span>
              <Meta>
                Drifted <CountUp value={root.driftPercent} format={(n) => formatSignedPercent(n)} className="num font-semibold text-ember-ink" delay={120} /> since the healthy past
              </Meta>
            </>
          ) : (
            <>
              <span className="block font-display text-[20px] leading-9 text-ink">None found</span>
              <Meta>No single variable explains the rise</Meta>
            </>
          )}
        </Stat>

        {/* 3. Smallest fix: the action and where it brings risk. */}
        <Stat term="Smallest fix" tone="teal" icon={<Wrench size={16} weight="bold" />}>
          {fix ? (
            <>
              <span className="flex min-w-0 items-baseline gap-2 font-display text-[20px] leading-9 text-ink">
                <span className="truncate" title={label(fix.variableId)}>
                  {label(fix.variableId)}
                </span>
                <CountUp value={fix.percent} format={(n) => formatSignedPercent(n)} className="shrink-0 text-teal tabular-nums" delay={200} />
              </span>
              <Meta>
                {/* "26% → 9.3%": today's risk, an arrow icon, the predicted risk. */}
                <span className="num">{formatRisk(a.currentRisk)}</span>
                <ArrowRight size={12} weight="bold" aria-hidden className="mx-1 inline align-[-1px]" />
                <span className="sr-only">to </span>
                <CountUp value={fix.predictedRisk} format={formatRisk} className="num font-semibold text-teal-ink" delay={200} /> predicted risk
              </Meta>
            </>
          ) : (
            <>
              <span className="block font-display text-[20px] leading-9 text-ink">No lever</span>
              <Meta>None of your levers reaches the failure</Meta>
            </>
          )}
        </Stat>

        {/* 4. Prediction check: the fix replayed on the simulator. */}
        <Stat term="Prediction check" tone="teal" icon={<SealCheck size={16} weight="bold" />}>
          {check ? (
            <>
              <CountUp value={check.actualRisk} format={formatRisk} delay={280} className="block font-display text-[28px] leading-9 text-teal-ink tabular-nums" />
              <Meta>
                Measured on a replay; the twin predicted <span className="num font-semibold text-ink-2">{formatRisk(check.predictedRisk)}</span>
              </Meta>
            </>
          ) : (
            <>
              <span className="block font-display text-[20px] leading-9 text-ink">Not available</span>
              <Meta>Uploaded data has no simulator to replay</Meta>
            </>
          )}
        </Stat>
      </dl>
    </div>
  );
}

/** The one-line context under a KPI value (13 px, muted). */
function Meta({ children }: { children: ReactNode }) {
  return <span className="mt-1 block text-[13px] leading-5 text-muted">{children}</span>;
}

/**
 * One KPI stat card: icon tile and label on top, the value and its context below.
 * A <div> group of <dt>/<dd>, which is valid inside the parent <dl>.
 */
function Stat({ term, tone, icon, children }: { term: string; tone: Tone; icon: ReactNode; children: ReactNode }) {
  return (
    <Card as="div" className="flex min-w-0 flex-col gap-3 p-4">
      <dt className="flex items-center gap-2 text-[13px] font-medium text-ink-2">
        <IconTile tone={tone} size="sm">
          {icon}
        </IconTile>
        {term}
      </dt>
      <dd className="min-w-0">{children}</dd>
    </Card>
  );
}
