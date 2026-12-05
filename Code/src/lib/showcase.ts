/**
 * @file showcase.ts
 * @module lib/showcase
 *
 * Numbers for the landing page, computed by the real engine at build time.
 *
 * Nothing on the landing page is typed in by hand: every figure (accuracy, the
 * prediction check, the decoy's correlation, the "if you had followed the
 * dashboard" comparison, the scaling benchmark) comes from running the engine
 * here. `'use cache'` with the `max` profile makes Next.js run this once during
 * the build and serve the result as static HTML.
 *
 * IMPACT: "IF YOU HAD FOLLOWED THE DASHBOARD"
 * -------------------------------------------
 * {@link computeImpact} compares two actions on the same system, at the same
 * moment, with the same random seed:
 *   - the dashboard's move: push the loudest DECOY (the most correlated variable
 *     that an experiment proved harmless) by {@link DECOY_CHANGE_PERCENT}% in the
 *     direction its correlation suggests would help;
 *   - the twin's move: the smallest fix it recommended.
 * Each action gets TWO numbers, kept apart and labelled on the page:
 *   - a MODEL PREDICTION from the learned twin (with its 90% ensemble interval);
 *   - a SIMULATOR REPLAY: the real scenario mechanisms re-run with the action
 *     applied, exactly like `predictionCheck` in engine/analyze.ts. Both use
 *     the engine's `shift` intervention, which works on any variable of the
 *     scenario's SCM (sensor or control), the same do-operator the experiment
 *     agent uses, so no special path is needed for a decoy that is a sensor.
 */

import { cacheLife } from 'next/cache';
import { analyze, runWhatIf, type Analysis, type AnalysisResult } from '@/engine/analyze';
import { mean } from '@/engine/core/stats';
import type { Intervention } from '@/engine/core/types';
import { getScenario } from '@/engine/scenarios';
import { simulate, type Scenario } from '@/engine/scenarios/scm';
import { runBenchmark, type BenchmarkResult } from './benchmark';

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
  /** Mean replayed risk change over all runs when acting on the loudest decoy (0..1, negative = better). */
  meanDecoyReplayChange: number;
  /** Mean replayed risk change over all runs when applying the recommended fix (0..1). */
  meanFixReplayChange: number;
}

/** One action of the impact comparison, with prediction and replay kept apart. */
export interface ImpactArm {
  variableId: string;
  variableLabel: string;
  /** Signed percent change applied to the variable (shift intervention). */
  percent: number;
  /** Failure rate actually observed in the latest window, before any action. */
  observedRisk: number;
  /** MODEL PREDICTION: risk the learned twin predicts after the action. */
  predictedRisk: number;
  /** 90% interval of the prediction across the bootstrap ensemble. */
  predictedLow: number;
  predictedHigh: number;
  /** SIMULATOR REPLAY: risk the real scenario mechanisms produce with the action applied (same seed). */
  replayedRisk: number;
  /** Failure minutes in the latest window: observed, and in the replay. One row = one minute. */
  observedMinutes: number;
  replayedMinutes: number;
}

/** "Dashboard move" versus "twin move" on one system. */
export interface Impact {
  scenarioId: string;
  scenarioName: string;
  /** Rows (minutes) in the latest window, where every risk above is measured. */
  windowMinutes: number;
  /** The loudest refuted variable, acted on as a correlation dashboard would suggest. */
  decoy: ImpactArm & { correlation: number };
  /** The twin's smallest recommended fix. */
  fix: ImpactArm;
}

export interface Showcase {
  /** The featured run shown in the hero (factory, default seed). */
  hero: AnalysisResult;
  grades: SystemGrade[];
  /** Impact comparison per built-in system (same seed as the hero), when both arms exist. */
  impact: Impact[];
  /** Observational analysis time versus graph size, measured on the build machine. */
  benchmark: BenchmarkResult;
}

/** The planted root cause of each built-in scenario (what a correct diagnosis names). */
const PLANTED_ROOT: Record<string, string> = { 'cnc-line-4': 'coolant_flow', 'checkout-api': 'cache_ttl' };

/** Runs per system. Seeds 1..RUNS: consecutive, so nothing is cherry-picked. */
const RUNS = 20;

/** The featured run's seed (the hero and the impact section use the same run). */
const HERO_SEED = 11;

/**
 * Size of the "dashboard move" on the decoy, in percent. Deliberately generous
 * (three times a typical recommended fix), so the decoy gets a fair chance to matter.
 */
export const DECOY_CHANGE_PERCENT = 30;

/** Rows per simulated run (the browser app's default). */
const SAMPLES = 3000;

/** Runs one scenario at one seed exactly as the browser app does, keeping the live model. */
function runScenario(scenario: Scenario, seed: number): Analysis {
  const dataset = simulate(scenario, { samples: SAMPLES, seed });
  return analyze(dataset, scenario, { datasetSeed: seed });
}

/**
 * The loudest decoy of a run: the variable most correlated with failure among
 * those an experiment proved to have no effect. Uses the same |r| ≥ 0.2 rule as
 * the graph's "decoy" label, so the page and the graph always agree.
 */
export function loudestDecoy(result: AnalysisResult) {
  return result.variables
    .filter((v) => v.id !== result.outcomeId && v.verdict === 'no-effect' && Math.abs(v.correlationWithOutcome) >= 0.2)
    .sort((a, b) => Math.abs(b.correlationWithOutcome) - Math.abs(a.correlationWithOutcome))[0];
}

/**
 * Compares acting on the loudest decoy with applying the recommended fix, on one
 * finished analysis of a simulated scenario.
 *
 * @param analysis    The full analysis (its live ensemble answers the what-ifs).
 * @param scenario    The simulator the data came from (for the replays).
 * @param datasetSeed Seed that generated the data; replays reuse it (common random numbers).
 * @returns The comparison, or null when the run has no refuted decoy or no fix.
 */
export function computeImpact(analysis: Analysis, scenario: Scenario, datasetSeed: number): Impact | null {
  const { result, currentRows } = analysis;
  const decoy = loudestDecoy(result);
  const fix = result.recommendation.fixes[0];
  if (!decoy || !fix) return null;
  const outcome = result.variables.findIndex((v) => v.id === result.outcomeId);
  const samples = result.dataset.samples;
  const label = (id: string) => result.variables.find((v) => v.id === id)?.label ?? id;

  // The observed failure series: the very data the twin was fitted on.
  const observed = analysis.ensemble.main.dataset.columns[outcome];
  const observedRisk = mean(currentRows.map((r) => observed[r]));
  const observedMinutes = currentRows.reduce((s, r) => s + observed[r], 0);

  /** Predicts with the learned twin, then replays the real mechanisms, for one intervention. */
  const arm = (intervention: Intervention): ImpactArm => {
    const predicted = runWhatIf(analysis, [intervention]);
    const replay = simulate(scenario, { samples, seed: datasetSeed, interventions: [intervention] }).columns[outcome];
    return {
      variableId: intervention.variableId,
      variableLabel: label(intervention.variableId),
      percent: intervention.percent ?? 0,
      observedRisk,
      predictedRisk: predicted.risk,
      predictedLow: predicted.riskLow,
      predictedHigh: predicted.riskHigh,
      replayedRisk: mean(currentRows.map((r) => replay[r])),
      observedMinutes,
      replayedMinutes: currentRows.reduce((s, r) => s + replay[r], 0),
    };
  };

  // A dashboard reads the sign of the correlation: "it rises with failures, so cut it".
  const decoyPercent = decoy.correlationWithOutcome > 0 ? -DECOY_CHANGE_PERCENT : DECOY_CHANGE_PERCENT;
  return {
    scenarioId: scenario.id,
    scenarioName: scenario.name,
    windowMinutes: currentRows.length,
    decoy: { ...arm({ variableId: decoy.id, mode: 'shift', percent: decoyPercent }), correlation: decoy.correlationWithOutcome },
    fix: arm({ variableId: fix.variableId, mode: 'shift', percent: fix.percent }),
  };
}

/** Grades one built-in system over seeds 1..RUNS and returns its hero-seed impact. */
function gradeSystem(scenarioId: string): { grade: SystemGrade; impact: Impact | null } {
  const scenario = getScenario(scenarioId)!;
  const g = { recall: 0, precision: 0, shdBefore: 0, shdAfter: 0, root: 0, decoys: 0, within5: 0, decoyChange: 0, fixChange: 0, impactRuns: 0 };
  const errors: number[] = [];
  let heroImpact: Impact | null = null;
  for (let seed = 1; seed <= RUNS; seed++) {
    const analysis = runScenario(scenario, seed);
    const r = analysis.result;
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
    // The impact comparison on every seed, so the page can quote an average, not one lucky run.
    const impact = computeImpact(analysis, scenario, seed);
    if (impact) {
      g.decoyChange += impact.decoy.replayedRisk - impact.decoy.observedRisk;
      g.fixChange += impact.fix.replayedRisk - impact.fix.observedRisk;
      g.impactRuns++;
    }
    if (seed === HERO_SEED) heroImpact = impact;
  }
  errors.sort((a, b) => a - b);
  const grade: SystemGrade = {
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
    meanDecoyReplayChange: g.impactRuns ? g.decoyChange / g.impactRuns : 0,
    meanFixReplayChange: g.impactRuns ? g.fixChange / g.impactRuns : 0,
  };
  return { grade, impact: heroImpact };
}

export async function getShowcase(): Promise<Showcase> {
  'use cache';
  cacheLife('max');

  const grades: SystemGrade[] = [];
  const impact: Impact[] = [];
  for (const scenarioId of ['cnc-line-4', 'checkout-api']) {
    const graded = gradeSystem(scenarioId);
    grades.push(graded.grade);
    if (graded.impact) impact.push(graded.impact);
  }
  // Scaling benchmark: 8 → 48 variables × 3000 rows; median of two timed runs each.
  const benchmark = runBenchmark({ sizes: [8, 16, 24, 32, 48], rows: SAMPLES, repeats: 2 });
  return { hero: runScenario(getScenario('cnc-line-4')!, HERO_SEED).result, grades, impact, benchmark };
}
