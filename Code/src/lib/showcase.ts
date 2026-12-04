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

/** One row of the self-grading table. */
export interface SeedScore {
  scenario: string;
  seed: number;
  recallBefore: number;
  recallAfter: number;
  precisionAfter: number;
  orientationBefore: number;
  orientationAfter: number;
  shdBefore: number;
  shdAfter: number;
  /** Did the root cause match the scenario's planted fault? */
  rootCauseCorrect: boolean;
  /** Were all planted decoys refuted by experiment? */
  decoysRefuted: boolean;
  /** |predicted − replayed| risk after the recommended fix, in points (0..1). */
  predictionError: number | null;
}

export interface Showcase {
  /** The featured run shown in the hero (factory, default seed). */
  hero: AnalysisResult;
  scores: SeedScore[];
}

/** The planted root cause of each built-in scenario (what a correct diagnosis names). */
const PLANTED_ROOT: Record<string, string> = { 'cnc-line-4': 'coolant_flow', 'checkout-api': 'cache_ttl' };

/** Seeds graded on the landing page (the same seeds the test suite checks). */
const GRADED: { scenarioId: string; seeds: number[] }[] = [
  { scenarioId: 'cnc-line-4', seeds: [1, 2, 3, 7, 11, 42] },
  { scenarioId: 'checkout-api', seeds: [3, 11] },
];

/** Runs one scenario at one seed exactly as the browser app does. */
function runScenario(scenarioId: string, seed: number): AnalysisResult {
  const scenario = getScenario(scenarioId)!;
  const dataset = simulate(scenario, { samples: 3000, seed });
  return analyze(dataset, scenario, { datasetSeed: seed }).result;
}

export async function getShowcase(): Promise<Showcase> {
  'use cache';
  cacheLife('max');

  const scores: SeedScore[] = [];
  let hero: AnalysisResult | null = null;
  for (const { scenarioId, seeds } of GRADED) {
    const scenario = getScenario(scenarioId)!;
    for (const seed of seeds) {
      const r = runScenario(scenarioId, seed);
      if (scenarioId === 'cnc-line-4' && seed === 11) hero = r;
      const root = r.attribution.contributions.find((c) => c.causal && c.contribution > 0)?.variableId;
      const verdicts = r.experiments?.verdicts ?? {};
      scores.push({
        scenario: scenario.name,
        seed,
        recallBefore: r.scoreBefore!.skeletonRecall,
        recallAfter: r.scoreAfter!.skeletonRecall,
        precisionAfter: r.scoreAfter!.skeletonPrecision,
        orientationBefore: r.scoreBefore!.orientationAccuracy,
        orientationAfter: r.scoreAfter!.orientationAccuracy,
        shdBefore: r.scoreBefore!.shd,
        shdAfter: r.scoreAfter!.shd,
        rootCauseCorrect: root === PLANTED_ROOT[scenarioId],
        decoysRefuted: scenario.decoys.every((d) => verdicts[d] === 'no-effect'),
        predictionError: r.predictionCheck ? Math.abs(r.predictionCheck.predictedRisk - r.predictionCheck.actualRisk) : null,
      });
    }
  }
  return { hero: hero!, scores };
}
