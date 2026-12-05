/**
 * Tests of the landing page's build-time computations (lib/showcase.ts and
 * lib/benchmark.ts). The landing page quotes these numbers to judges, so the
 * claims it makes are asserted here: acting on a refuted decoy does nothing in
 * the replay, the recommended fix does, and the benchmark data is well formed.
 */
import { describe, expect, it, vi } from 'vitest';

// showcase.ts imports Next's cache API for its build-time wrapper; the pure
// functions under test never call it, so a no-op stub keeps Vitest framework-free.
vi.mock('next/cache', () => ({ cacheLife: () => undefined }));

import { analyze } from '@/engine/analyze';
import { factoryScenario } from '@/engine/scenarios/factory';
import { simulate } from '@/engine/scenarios/scm';
import { randomDagDataset, runBenchmark } from '../benchmark';
import { DECOY_CHANGE_PERCENT, computeImpact, loudestDecoy } from '../showcase';

const SEED = 3;
const dataset = simulate(factoryScenario, { samples: 3000, seed: SEED });
const analysis = analyze(dataset, factoryScenario, { datasetSeed: SEED });
const impact = computeImpact(analysis, factoryScenario, SEED)!;

describe('computeImpact (CNC Line 4)', () => {
  it('picks a refuted, correlated variable as the decoy and pushes it against its correlation', () => {
    const decoy = loudestDecoy(analysis.result)!;
    expect(decoy.verdict).toBe('no-effect');
    expect(factoryScenario.decoys).toContain(decoy.id);
    expect(impact.decoy.variableId).toBe(decoy.id);
    expect(Math.abs(impact.decoy.percent)).toBe(DECOY_CHANGE_PERCENT);
    expect(Math.sign(impact.decoy.percent)).toBe(-Math.sign(decoy.correlationWithOutcome));
  });

  it('uses the same observed risk as the engine’s own prediction check', () => {
    expect(impact.fix.observedRisk).toBeCloseTo(analysis.result.predictionCheck!.observedRisk, 10);
    expect(impact.fix.replayedRisk).toBeCloseTo(analysis.result.predictionCheck!.actualRisk, 10);
    expect(impact.decoy.observedMinutes).toBe(Math.round(impact.decoy.observedRisk * impact.windowMinutes));
  });

  it('acting on the decoy leaves the replayed failure rate unchanged', () => {
    // The decoys have no causal path to failure in the true mechanisms, and the
    // replay shares the random seed, so the failure series must be identical.
    expect(impact.decoy.replayedRisk).toBe(impact.decoy.observedRisk);
    // The learned twin agrees: its prediction stays within 2 points of the baseline.
    expect(Math.abs(impact.decoy.predictedRisk - analysis.result.recommendation.baselineRisk)).toBeLessThan(0.02);
  });

  it('the recommended fix cuts the replayed failure rate, close to the prediction', () => {
    expect(impact.fix.variableId).toBe(analysis.result.recommendation.fixes[0].variableId);
    expect(impact.fix.replayedRisk).toBeLessThan(impact.fix.observedRisk - 0.05);
    expect(Math.abs(impact.fix.predictedRisk - impact.fix.replayedRisk)).toBeLessThan(0.05);
    expect(impact.fix.predictedLow).toBeLessThanOrEqual(impact.fix.predictedRisk);
    expect(impact.fix.predictedHigh).toBeGreaterThanOrEqual(impact.fix.predictedRisk);
  });
});

describe('benchmark', () => {
  it('generates a deterministic random DAG dataset with one binary outcome last', () => {
    const a = randomDagDataset(10, 500, 5);
    const b = randomDagDataset(10, 500, 5);
    expect(a.dataset.columns).toEqual(b.dataset.columns);
    expect(a.dataset.variables).toHaveLength(10);
    expect(a.dataset.variables.filter((v) => v.kind === 'outcome')).toHaveLength(1);
    expect(a.dataset.variables[9].kind).toBe('outcome');
    expect(new Set(a.dataset.columns[9])).toEqual(new Set([0, 1]));
    expect(a.trueLinks).toBeGreaterThan(0);
  });

  it('rejects graphs too small to have a cause and an outcome', () => {
    expect(() => randomDagDataset(2, 100, 1)).toThrow();
  });

  it('times every requested size in order and skips sizes past the budget', () => {
    const run = runBenchmark({ sizes: [6, 8], rows: 400 });
    expect(run.points.map((p) => p.variables)).toEqual([6, 8]);
    for (const p of run.points) {
      expect(p.ms).toBeGreaterThanOrEqual(0);
      expect(p.testsRun).toBeGreaterThan(0);
    }
    const capped = runBenchmark({ sizes: [6, 8, 10], rows: 400, budgetMs: -1 });
    expect(capped.points.map((p) => p.variables)).toEqual([6]);
    expect(capped.skipped).toEqual([8, 10]);
  });
});
