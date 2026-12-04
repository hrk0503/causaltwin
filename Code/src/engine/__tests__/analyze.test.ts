/**
 * End-to-end acceptance tests of the full engine on the factory scenario.
 *
 * These are the claims made on stage, written as assertions. If a code change
 * breaks any claim, the build fails before the claim can be repeated to a judge.
 */
import { describe, expect, it } from 'vitest';
import { analyze } from '../analyze';
import { factoryScenario } from '../scenarios/factory';
import { simulate } from '../scenarios/scm';

const SEEDS = [1, 2, 3, 7, 11, 42];
const runs = SEEDS.map((seed) => {
  const dataset = simulate(factoryScenario, { samples: 3000, seed });
  return { seed, ...analyze(dataset, factoryScenario, { datasetSeed: seed, seed: 1 }) };
});

describe('CausalTwin on CNC Line 4 (acceptance)', () => {
  it('recovers the true causal graph: recall and precision >= 90% on every seed, recall >= 95% on average', () => {
    // Honest claim: the weakest true link (ambient -> bearing temperature) is
    // occasionally missed on short runs; nothing else is.
    for (const { result } of runs) {
      expect(result.scoreAfter!.skeletonRecall).toBeGreaterThanOrEqual(0.9);
      expect(result.scoreAfter!.skeletonPrecision).toBeGreaterThanOrEqual(0.9);
    }
    const meanRecall = runs.reduce((s, r) => s + r.result.scoreAfter!.skeletonRecall, 0) / runs.length;
    expect(meanRecall).toBeGreaterThanOrEqual(0.95);
  });

  it('experiments improve or keep the structural distance (SHD after <= before)', () => {
    for (const { result } of runs) expect(result.scoreAfter!.shd).toBeLessThanOrEqual(result.scoreBefore!.shd);
  });

  it('exposes both decoys: vibration and coolant pressure have no effect on failure', () => {
    for (const { result } of runs) {
      const v = result.variables.find((x) => x.id === 'vibration')!;
      const p = result.variables.find((x) => x.id === 'coolant_pressure')!;
      expect(v.verdict).toBe('no-effect');
      expect(p.verdict).toBe('no-effect');
      expect(v.causalPathToOutcome).toBe(false);
      expect(result.recommendation.noEffect.map((f) => f.variableId)).toEqual(expect.arrayContaining(['vibration', 'coolant_pressure']));
    }
  });

  it('names coolant flow as the root cause of the rise in failures', () => {
    for (const { result } of runs) expect(result.attribution.contributions[0].variableId).toBe('coolant_flow');
  });

  it('recommends a reachable fix whose prediction matches the real simulator within 5 points', () => {
    for (const { result } of runs) {
      const best = result.recommendation.fixes[0];
      expect(best.reachable).toBe(true);
      expect(Math.abs(result.predictionCheck!.predictedRisk - result.predictionCheck!.actualRisk)).toBeLessThan(0.05);
    }
  });

  it('is deterministic: the same seed gives the same answer', () => {
    const dataset = simulate(factoryScenario, { samples: 3000, seed: 11 });
    const a = analyze(dataset, factoryScenario, { datasetSeed: 11, seed: 1 }).result;
    const b = analyze(dataset, factoryScenario, { datasetSeed: 11, seed: 1 }).result;
    expect({ ...a, stats: null }).toEqual({ ...b, stats: null });
  });

  it('runs fast enough for an interactive UI (< 2 s per full analysis)', () => {
    for (const { result } of runs) expect(result.stats.durationMs).toBeLessThan(2000);
  });

  it('works without a simulator (uploaded data): no experiments, still a diagnosis', () => {
    const dataset = { ...simulate(factoryScenario, { samples: 2000, seed: 5 }), source: 'uploaded' as const };
    const { result } = analyze(dataset, null);
    expect(result.experiments).toBeNull();
    expect(result.truth).toBeNull();
    expect(result.recommendation.fixes.length).toBeGreaterThan(0);
    expect(result.narrative.caveats.join(' ')).toMatch(/No simulator/);
  });
});

describe('CausalTwin on the Checkout API (acceptance, second domain)', () => {
  // Same engine, different industry: proves nothing above is tuned to one scenario.
  // Imported lazily inside the block so the factory suite stays independent.
  const load = async () => (await import('../scenarios/cloud')).cloudScenario;

  it('refutes both decoys, blames the cache TTL deploy, and keeps graph precision >= 90%', async () => {
    const cloud = await load();
    for (const seed of [3, 11]) {
      const dataset = simulate(cloud, { samples: 3000, seed });
      const { result } = analyze(dataset, cloud, { datasetSeed: seed, seed: 1 });
      expect(result.variables.find((v) => v.id === 'log_volume')!.verdict).toBe('no-effect');
      expect(result.variables.find((v) => v.id === 'gc_pause')!.verdict).toBe('no-effect');
      expect(result.attribution.contributions[0].variableId).toBe('cache_ttl');
      expect(result.scoreAfter!.skeletonPrecision).toBeGreaterThanOrEqual(0.9);
      expect(result.scoreAfter!.skeletonRecall).toBeGreaterThanOrEqual(0.85);
      // Never recommend something an experiment refuted.
      const refuted = Object.entries(result.experiments!.verdicts)
        .filter(([, v]) => v === 'no-effect')
        .map(([id]) => id);
      for (const fix of result.recommendation.fixes) expect(refuted).not.toContain(fix.variableId);
    }
  });

  // Robustness over consecutive seeds (not hand-picked). Guards the fixes made
  // after the 20-seed audit: path repair, arrow refutation, drift-first testing.
  it('is right about the root cause and the decoys across seeds 1–10', async () => {
    const cloud = await load();
    let roots = 0;
    let predictionsClose = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const { result } = analyze(simulate(cloud, { samples: 3000, seed }), cloud, { datasetSeed: seed });
      const root = result.attribution.contributions.find((c) => c.causal && c.contribution > 0)?.variableId;
      if (root === 'cache_ttl') roots++;
      expect(result.experiments!.verdicts.log_volume).toBe('no-effect');
      expect(result.experiments!.verdicts.gc_pause).toBe('no-effect');
      const check = result.predictionCheck!;
      if (Math.abs(check.predictedRisk - check.actualRisk) <= 0.05) predictionsClose++;
    }
    expect(roots).toBeGreaterThanOrEqual(9);
    expect(predictionsClose).toBeGreaterThanOrEqual(8);
  }, 30_000);
});
