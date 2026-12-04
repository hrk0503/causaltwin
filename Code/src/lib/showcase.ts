/**
 * @file showcase.ts
 * @module lib/showcase
 *
 * Numbers for the landing page, computed by the real engine at build time.
 *
 * Nothing on the landing page is typed in by hand: every figure (accuracy, the
 * prediction check, the decoy's correlation) comes from running `analyze()` on
 * the built-in scenarios here. `'use cache'` with the `max` profile makes Next.js
 * run this once during the build and serve the result as static HTML.
 */

import { cacheLife } from 'next/cache';
import { analyze, type AnalysisResult } from '@/engine/analyze';
import { getScenario } from '@/engine/scenarios';
import { simulate } from '@/engine/scenarios/scm';

/** Aggregate self-grade of one built-in system over consecutive seeds. */
export interface SystemGrade {
  scenario: string;
  runs: number;
  /** Seeds graded: 1..runs (consecutive, never hand-picked). */
  recall: number;
  precision: number;
  shdBefore: number;
  shdAfter: number;
  rootCauseCorrect: number;
  decoysRefuted: number;
  /** Runs whose fix prediction landed within 5 points of the simulator replay. */
  predictionWithin5: number;
  /** Median |predicted − replayed| risk, in points (0..1). */
  medianPredictionError: number;
}

export interface Showcase {
  /** The featured run shown in the hero (factory, default seed). */
  hero: AnalysisResult;
  grades: SystemGrade[];
}

/** The planted root cause of each built-in scenario (what a correct diagnosis names). */
const PLANTED_ROOT: Record<string, string> = { 'cnc-line-4': 'coolant_flow', 'checkout-api': 'cache_ttl' };

/** Runs per system. Seeds 1..RUNS: consecutive, so nothing is cherry-picked. */
const RUNS = 20;

/** Runs one scenario at one seed exactly as the browser app does. */
function runScenario(scenarioId: string, seed: number): AnalysisResult {
  const scenario = getScenario(scenarioId)!;
  const dataset = simulate(scenario, { samples: 3000, seed });
  return analyze(dataset, scenario, { datasetSeed: seed }).result;
}

export async function getShowcase(): Promise<Showcase> {
  'use cache';
  cacheLife('max');

  const grades: SystemGrade[] = [];
  for (const scenarioId of ['cnc-line-4', 'checkout-api']) {
    const scenario = getScenario(scenarioId)!;
    const g = { recall: 0, precision: 0, shdBefore: 0, shdAfter: 0, root: 0, decoys: 0, within5: 0 };
    const errors: number[] = [];
    for (let seed = 1; seed <= RUNS; seed++) {
      const r = runScenario(scenarioId, seed);
      g.recall += r.scoreAfter!.skeletonRecall;
      g.precision += r.scoreAfter!.skeletonPrecision;
      g.shdBefore += r.scoreBefore!.shd;
      g.shdAfter += r.scoreAfter!.shd;
      const root = r.attribution.contributions.find((c) => c.causal && c.contribution > 0)?.variableId;
      if (root === PLANTED_ROOT[scenarioId]) g.root++;
      if (scenario.decoys.every((d) => r.experiments?.verdicts[d] === 'no-effect')) g.decoys++;
      if (r.predictionCheck) {
        const err = Math.abs(r.predictionCheck.predictedRisk - r.predictionCheck.actualRisk);
        errors.push(err);
        if (err <= 0.05) g.within5++;
      }
    }
    errors.sort((a, b) => a - b);
    grades.push({
      scenario: scenario.name,
      runs: RUNS,
      recall: g.recall / RUNS,
      precision: g.precision / RUNS,
      shdBefore: g.shdBefore / RUNS,
      shdAfter: g.shdAfter / RUNS,
      rootCauseCorrect: g.root,
      decoysRefuted: g.decoys,
      predictionWithin5: g.within5,
      medianPredictionError: errors.length ? errors[Math.floor(errors.length / 2)] : 0,
    });
  }
  return { hero: runScenario('cnc-line-4', 11), grades };
}
