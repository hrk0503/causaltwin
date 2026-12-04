/**
 * @file recommend.ts
 * @module engine/causal/recommend
 *
 * What-if simulation with confidence intervals, and the SMALLEST-INTERVENTION
 * search: for every variable an operator can change, find the smallest change
 * that brings predicted failure risk down to the target — and say plainly which
 * changes would do nothing at all.
 *
 * CONFIDENCE
 * ----------
 * A point prediction is not enough to act on. The engine refits the whole causal
 * model on block-bootstrap resamples (an ensemble) and reports the 5th–95th
 * percentile of the ensemble's predictions as the interval. Wide interval = the
 * data does not pin this effect down; the UI says so.
 */

import { Rng } from '../core/random';
import { quantile } from '../core/stats';
import type { Dataset, Edge, Intervention } from '../core/types';
import { blockResample } from '../discovery/bootstrap';
import { ancestorsOf, fitCausalModel, predict, type CausalModel } from './model';

/** A fitted model plus bootstrap refits, used for every prediction with an interval. */
export interface ModelEnsemble {
  main: CausalModel;
  replicas: CausalModel[];
}

/** Builds the ensemble (main fit + `rounds` block-bootstrap refits on the same graph). */
export function buildEnsemble(dataset: Dataset, edges: Edge[], rounds = 20, seed = 3): ModelEnsemble {
  const n = dataset.columns[0]?.length ?? 0;
  const rng = new Rng(seed);
  const main = fitCausalModel(dataset, edges);
  const replicas = Array.from({ length: rounds }, (_, b) => fitCausalModel(dataset, edges, blockResample(n, 50, rng.fork(b))));
  return { main, replicas };
}

/** Outcome of a what-if question. */
export interface WhatIfResult {
  /** Risk with no intervention, on the same rows. */
  baselineRisk: number;
  /** Predicted risk under the interventions. */
  risk: number;
  /** 90% interval of the predicted risk across the bootstrap ensemble. */
  riskLow: number;
  riskHigh: number;
  /** Mean of every variable before and after, keyed by variable id. */
  means: Record<string, { before: number; after: number }>;
}

/** Answers "what if we apply these interventions to these rows?". */
export function whatIf(ensemble: ModelEnsemble, rows: number[], interventions: Intervention[]): WhatIfResult {
  const base = predict(ensemble.main, rows);
  const after = predict(ensemble.main, rows, interventions);
  const replicaRisks = ensemble.replicas.map((m) => predict(m, rows, interventions).risk);
  const vars = ensemble.main.dataset.variables;
  return {
    baselineRisk: base.risk,
    risk: after.risk,
    riskLow: replicaRisks.length ? Math.min(after.risk, quantile(replicaRisks, 0.05)) : after.risk,
    riskHigh: replicaRisks.length ? Math.max(after.risk, quantile(replicaRisks, 0.95)) : after.risk,
    means: Object.fromEntries(vars.map((v, i) => [v.id, { before: base.means[i], after: after.means[i] }])),
  };
}

/** One candidate fix for one actionable variable. */
export interface FixCandidate {
  variableId: string;
  /** Signed percent change to the variable's set-point (e.g. +9 = raise by 9%). */
  percent: number;
  /** True if this change reaches the target risk within the allowed range. */
  reachable: boolean;
  baselineRisk: number;
  predictedRisk: number;
  riskLow: number;
  riskHigh: number;
  /** Risk change (in probability points, negative = better) for a 10% change in the best direction. */
  effectPer10Percent: number;
  /** Whether the variable has any causal path to the outcome in the graph. */
  hasCausalPath: boolean;
  /** True when an experiment on the twin showed changing it does not affect the outcome. */
  refutedByExperiment?: boolean;
}

/** The full recommendation. */
export interface Recommendation {
  targetRisk: number;
  baselineRisk: number;
  /** Variables that can reduce risk, best (smallest reachable change) first. */
  fixes: FixCandidate[];
  /** Actionable variables whose change has (practically) no effect on risk. */
  noEffect: FixCandidate[];
}

/** Options for the smallest-intervention search. */
export interface RecommendOptions {
  /** Desired failure probability after the fix (default 0.10). */
  targetRisk?: number;
  /** Largest change considered, in percent (default 150; each variable's min/max still bounds it). */
  maxPercent?: number;
  /** A 10% change that moves risk by less than this many points is "no effect". */
  negligibleRisk?: number;
  /**
   * Ids of variables an experiment found to have NO effect on the outcome. They
   * are never recommended, even if the fitted model disagrees: a direct
   * experiment outranks an estimate from passive data.
   */
  refutedByExperiment?: string[];
}

/**
 * Searches, for every actionable variable, the smallest percentage change that
 * brings predicted risk to the target. Single-variable changes only: they are the
 * easiest to approve and the easiest to verify. Rows are typically the most recent
 * window ("the system as it is now").
 */
export function recommendFixes(ensemble: ModelEnsemble, rows: number[], options: RecommendOptions = {}): Recommendation {
  const targetRisk = options.targetRisk ?? 0.1;
  const maxPercent = options.maxPercent ?? 150;
  const negligible = options.negligibleRisk ?? 0.005;
  const model = ensemble.main;
  const vars = model.dataset.variables;
  const ancestors = ancestorsOf(model, model.outcomeIndex);
  const baselineRisk = predict(model, rows).risk;
  const fixes: FixCandidate[] = [];
  const noEffect: FixCandidate[] = [];

  vars.forEach((spec, i) => {
    if (!spec.actionable || i === model.outcomeIndex || spec.binary) return;
    const riskAt = (percent: number) =>
      predict(model, rows, [{ variableId: spec.id, mode: 'shift', percent }]).risk;
    // Pick the direction that lowers risk.
    const up = riskAt(10);
    const down = riskAt(-10);
    const sign = up <= down ? 1 : -1;
    const effectPer10Percent = Math.min(up, down) - baselineRisk;
    const hasCausalPath = ancestors.has(i);
    const refuted = options.refutedByExperiment?.includes(spec.id) ?? false;
    if (!hasCausalPath || refuted || effectPer10Percent > -negligible) {
      noEffect.push({
        variableId: spec.id,
        percent: 0,
        reachable: false,
        baselineRisk,
        predictedRisk: baselineRisk,
        riskLow: baselineRisk,
        riskHigh: baselineRisk,
        effectPer10Percent: Math.min(0, effectPer10Percent),
        hasCausalPath,
        refutedByExperiment: refuted,
      });
      return;
    }
    // Scan outward in 1% steps; risk is monotone in a linear-logistic model, so the
    // first step that meets the target is the smallest one.
    let chosen = sign * maxPercent;
    let reachable = false;
    for (let step = 1; step <= maxPercent; step++) {
      if (riskAt(sign * step) <= targetRisk) {
        chosen = sign * step;
        reachable = true;
        break;
      }
    }
    const result = whatIf(ensemble, rows, [{ variableId: spec.id, mode: 'shift', percent: chosen }]);
    fixes.push({
      variableId: spec.id,
      percent: chosen,
      reachable,
      baselineRisk,
      predictedRisk: result.risk,
      riskLow: result.riskLow,
      riskHigh: result.riskHigh,
      effectPer10Percent,
      hasCausalPath,
    });
  });

  // Reachable fixes first, smallest change first; then the rest by best risk.
  fixes.sort((a, b) =>
    a.reachable !== b.reachable ? (a.reachable ? -1 : 1) : a.reachable ? Math.abs(a.percent) - Math.abs(b.percent) : a.predictedRisk - b.predictedRisk,
  );
  return { targetRisk, baselineRisk, fixes, noEffect };
}
