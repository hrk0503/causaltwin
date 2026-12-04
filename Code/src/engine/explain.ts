/**
 * @file explain.ts
 * @module engine/explain
 *
 * The EXPLANATION LAYER: turns an analysis into plain sentences an operator can
 * act on. It is deterministic template text built only from computed numbers, so
 * it works offline, costs nothing, and cannot hallucinate. (The optional AI
 * copilot adds conversation on top, but must call the engine for every number.)
 */

import type { AnalysisResult } from './analyze';

/** Human-readable summary of an analysis. */
export interface Narrative {
  /** One line: the root cause, and the decoy if there is one. */
  headline: string;
  /** Two or three sentences: what changed, why, what to do. */
  summary: string;
  /** Supporting facts, one per line. */
  bullets: string[];
  /** Honest limits of this particular result. */
  caveats: string[];
}

/** Formats a probability (0..1) as a whole percent. */
export const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Formats a signed percent change, e.g. +9% or −7% (true minus sign). */
export const signedPct = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(Math.round(x))}%`;

/** Builds the narrative for an analysis result. Pure function. */
export function buildNarrative(result: AnalysisResult): Narrative {
  const label = (id: string) => result.variables.find((v) => v.id === id)?.label ?? id;
  const outcomeLabel = label(result.outcomeId);
  const { attribution, recommendation, predictionCheck } = result;
  const bullets: string[] = [];
  const caveats: string[] = [];

  // Root cause = largest positive own-drift contribution.
  const root = attribution.contributions.find((c) => c.causal && c.contribution > 0.005);
  const rise = attribution.currentRisk - attribution.referenceRisk;
  const rootShare = root && rise > 0 ? Math.min(1, root.contribution / rise) : 0;

  // Decoy = the variable most correlated with failure that has no causal effect.
  const decoy = [...result.variables]
    .filter((v) => v.id !== result.outcomeId && (!v.causalPathToOutcome || v.verdict === 'no-effect'))
    // Prefer decoys an experiment actually refuted (stronger evidence), then by correlation.
    .sort(
      (a, b) =>
        Number(b.verdict === 'no-effect') - Number(a.verdict === 'no-effect') ||
        Math.abs(b.correlationWithOutcome) - Math.abs(a.correlationWithOutcome),
    )[0];
  const decoyIsTempting = decoy && Math.abs(decoy.correlationWithOutcome) >= 0.2;

  const best = recommendation.fixes.find((f) => f.reachable) ?? recommendation.fixes[0];

  // ---- Headline --------------------------------------------------------
  let headline: string;
  if (root && rise > 0.01) {
    const direction = root.ownDrift < 0 ? 'falling' : 'rising';
    headline = `${outcomeLabel} risk is up because ${label(root.variableId).toLowerCase()} is ${direction}`;
    headline += decoyIsTempting ? ` — not because of ${label(decoy.id).toLowerCase()}.` : '.';
  } else if (best) {
    headline = `${outcomeLabel} risk is driven mainly by ${label(best.variableId).toLowerCase()}.`;
  } else {
    headline = `No actionable cause of ${outcomeLabel.toLowerCase()} was found in this data.`;
  }

  // ---- Summary ---------------------------------------------------------
  const parts: string[] = [];
  parts.push(`${outcomeLabel} risk went from ${pct(attribution.referenceRisk)} to ${pct(attribution.currentRisk)} between the first and the latest window.`);
  if (root && rise > 0.01) {
    parts.push(
      `About ${pct(rootShare)} of that rise traces back to ${label(root.variableId).toLowerCase()}, which moved ${signedPct(root.driftPercent)}.`,
    );
  }
  if (best) {
    parts.push(
      best.reachable
        ? `Smallest fix: change ${label(best.variableId).toLowerCase()} by ${signedPct(best.percent)} to bring risk to about ${pct(best.predictedRisk)} (90% range ${pct(best.riskLow)}–${pct(best.riskHigh)}).`
        : `No single change within ±${Math.abs(best.percent)}% reaches the ${pct(recommendation.targetRisk)} target; the strongest lever is ${label(best.variableId).toLowerCase()} (${signedPct(best.percent)} → ${pct(best.predictedRisk)}).`,
    );
  }

  // When the smallest fix is not the root cause, also name the root-cause repair.
  const rootFix = root ? recommendation.fixes.find((f) => f.variableId === root.variableId && f.reachable) : undefined;
  if (best && rootFix && rootFix !== best) {
    parts.push(
      `To repair the root cause instead, change ${label(rootFix.variableId).toLowerCase()} by ${signedPct(rootFix.percent)} (risk about ${pct(rootFix.predictedRisk)}).`,
    );
  }

  // ---- Bullets -----------------------------------------------------------
  if (decoyIsTempting) {
    const tested = decoy.verdict === 'no-effect';
    bullets.push(
      `${decoy.label} correlates ${decoy.correlationWithOutcome.toFixed(2)} with ${outcomeLabel.toLowerCase()}s, yet ` +
        (tested ? 'an experiment on the twin showed changing it does nothing.' : 'the causal graph has no path from it to the failure.'),
    );
  }
  for (const f of recommendation.noEffect.slice(0, 3)) {
    if (decoy && f.variableId === decoy.id) continue;
    bullets.push(`Changing ${label(f.variableId).toLowerCase()} would not reduce ${outcomeLabel.toLowerCase()} risk.`);
  }
  if (predictionCheck) {
    bullets.push(
      `Prediction check: the twin predicted ${pct(predictionCheck.predictedRisk)} after the fix; replaying the real system gave ${pct(predictionCheck.actualRisk)}.`,
    );
  }
  if (result.scoreAfter) {
    const s = result.scoreAfter;
    bullets.push(
      `Graph accuracy vs ground truth: ${s.truePositives}/${s.trueEdgeCount} true links found, ${s.falsePositives} false, ${Math.round(s.orientationAccuracy * 100)}% correctly oriented.`,
    );
  }

  // ---- Caveats -----------------------------------------------------------
  const weak = result.graph.filter((e) => e.stability < 0.6);
  if (weak.length) caveats.push(`${weak.length} link(s) appeared in fewer than 60% of bootstrap runs; treat them as tentative.`);
  const undirected = result.graph.filter((e) => e.status === 'undirected');
  if (undirected.length) caveats.push(`${undirected.length} link(s) have an unknown direction; the model assumed one.`);
  if (best && best.riskHigh - best.riskLow > 0.15) caveats.push('The prediction interval for the fix is wide: collect more data before committing.');
  if (!result.experiments) caveats.push('No simulator is attached, so causal claims rest on passive data and the stated assumptions.');

  return { headline, summary: parts.join(' '), bullets, caveats };
}
