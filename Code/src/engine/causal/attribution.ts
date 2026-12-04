/**
 * @file attribution.ts
 * @module engine/causal/attribution
 *
 * ROOT-CAUSE ATTRIBUTION: "failures went from 4% to 42% — which change caused
 * that?" This answers the challenge's central question, WHY the system is failing.
 *
 * METHOD
 * ------
 * Compare a reference window (the healthy past) with the current window. For each
 * variable that is a causal ancestor of the failure, ask the twin a counterfactual:
 * "the system exactly as it is now, except this one variable is back at its old
 * average." The risk that disappears is the share of the rise caused by that
 * variable's drift. Because the question is asked through the causal graph,
 * variables that drifted but have no causal path to failure get exactly zero
 * blame, however strongly they correlate.
 *
 * OWN DRIFT vs INHERITED DRIFT
 * ---------------------------
 * A downstream signal (bearing temperature) drifts because its causes drifted. Blaming
 * it would just re-count its parents' blame. So only each variable's OWN change is
 * undone: for root variables the change of their value, for every other variable the
 * change of its residual (the part of its value its parents do not explain — a
 * changed mechanism, e.g. a fouled heat exchanger). That is what makes this a ROOT
 * cause attribution.
 *
 * This is single-factor counterfactual attribution (not a full Shapley split); when
 * factors interact, the parts need not add up exactly to the total. The UI shows
 * the remainder as "interaction / unexplained" instead of hiding it.
 */

import { mean } from '../core/stats';
import { ancestorsOf, predict, type CausalModel } from './model';

/** Contribution of one variable's drift to the change in risk. */
export interface DriftContribution {
  variableId: string;
  /** Mean in the reference window. */
  referenceMean: number;
  /** Mean in the current window. */
  currentMean: number;
  /** Percent change of the mean, current vs reference. */
  driftPercent: number;
  /** Risk removed if this variable alone returned to its reference mean (points, 0..1). */
  contribution: number;
  /** False when the variable has no causal path to failure (blame forced to zero). */
  causal: boolean;
  /** Size of the variable's OWN change (root: value shift; others: residual shift), in its units. */
  ownDrift: number;
}

/** Full attribution of a change in failure risk. */
export interface Attribution {
  referenceRisk: number;
  currentRisk: number;
  /** Sorted by contribution, largest first. Includes non-causal drifters with 0. */
  contributions: DriftContribution[];
  /** Part of the rise not explained by single-factor counterfactuals. */
  unexplained: number;
}

/**
 * Attributes the change in risk between two row windows to individual variables.
 * @param referenceRows Rows of the healthy past.
 * @param currentRows   Rows of the present.
 */
export function attributeRiskChange(model: CausalModel, referenceRows: number[], currentRows: number[]): Attribution {
  const { dataset, outcomeIndex } = model;
  const ancestors = ancestorsOf(model, outcomeIndex);
  const referenceRisk = predict(model, referenceRows).risk;
  const currentRisk = predict(model, currentRows).risk;
  const contributions: DriftContribution[] = [];

  dataset.variables.forEach((spec, i) => {
    if (i === outcomeIndex) return;
    const col = dataset.columns[i];
    const referenceMean = mean(referenceRows.map((r) => col[r]));
    const currentMean = mean(currentRows.map((r) => col[r]));
    const scale = Math.abs(referenceMean) > 1e-9 ? Math.abs(referenceMean) : 1;
    const driftPercent = ((currentMean - referenceMean) / scale) * 100;
    const causal = ancestors.has(i);
    // Own drift: roots shift as a whole; other nodes only by their unexplained part.
    const residuals = model.nodes[i].residuals;
    const ownDrift = residuals
      ? mean(currentRows.map((r) => residuals[r])) - mean(referenceRows.map((r) => residuals[r]))
      : currentMean - referenceMean;
    let contribution = 0;
    if (causal) {
      // Counterfactual: undo this variable's own drift only, keep everything else as now.
      const cf = predict(model, currentRows, [{ variableId: spec.id, mode: 'offset', value: -ownDrift }]);
      contribution = currentRisk - cf.risk;
    }
    contributions.push({ variableId: spec.id, referenceMean, currentMean, driftPercent, contribution, causal, ownDrift });
  });

  contributions.sort((a, b) => b.contribution - a.contribution);
  const explained = contributions.reduce((acc, c) => acc + Math.max(0, c.contribution), 0);
  return { referenceRisk, currentRisk, contributions, unexplained: currentRisk - referenceRisk - explained };
}
