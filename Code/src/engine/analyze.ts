/**
 * @file analyze.ts
 * @module engine/analyze
 *
 * The single entry point of the CausalTwin engine. `analyze()` turns a dataset into
 * a complete, JSON-serialisable diagnosis:
 *
 *   data ──► PC-stable discovery ──► bootstrap confidence
 *        ──► experiment agent (when a simulator exists)
 *        ──► fitted causal model + ensemble
 *        ──► root-cause attribution ──► smallest-fix search ──► prediction check
 *        ──► plain-language narrative
 *
 * The returned {@link Analysis} carries an {@link AnalysisResult} (pure JSON, safe
 * to render, export or hand to an LLM) and the live model ensemble (kept inside the
 * Web Worker to answer interactive what-if questions instantly).
 */

import { correlation, mean, std } from './core/stats';
import type { Dataset, DiscoveredEdge, Edge, EventRecord, Intervention, VariableSpec } from './core/types';
import { bootstrapEdges } from './discovery/bootstrap';
import type { MixedGraph } from './discovery/graph';
import { refineBinaryOutcomeParents, runPc } from './discovery/pc';
import { attributeRiskChange, type Attribution } from './causal/attribution';
import { edgeKey, runExperimentAgent, type CausalVerdict, type ExperimentReport } from './causal/experiments';
import { scoreGraph, type GraphScore } from './causal/metrics';
import { buildEnsemble, recommendFixes, whatIf, type ModelEnsemble, type Recommendation, type WhatIfResult } from './causal/recommend';
import { groundTruthEdges, simulate, type Scenario } from './scenarios/scm';
import { buildNarrative, type Narrative } from './explain';

/** Tunable analysis settings (all optional; defaults are the demo settings). */
export interface AnalyzeOptions {
  /** CI-test significance level. */
  alpha?: number;
  /** Bootstrap rounds for edge confidence. */
  bootstrapRounds?: number;
  /** Bootstrap refits for prediction intervals. */
  ensembleRounds?: number;
  /** Maximum experiments the agent may run. */
  experimentBudget?: number;
  /** Desired failure probability after the fix. */
  targetRisk?: number;
  /** Share of rows forming the "healthy past" and the "now" windows. */
  windowFraction?: number;
  /** Seed for every random step (bootstrap, experiments). */
  seed?: number;
  /** Seed that generated the dataset (enables the prediction check on simulators). */
  datasetSeed?: number;
}

/** Per-variable summary shown in the UI and given to the copilot. */
export interface VariableSummary extends VariableSpec {
  mean: number;
  sd: number;
  /** Pearson correlation with the outcome (the naive "importance"). */
  correlationWithOutcome: number;
  /** Experiment agent verdict, or 'untested'. */
  verdict: CausalVerdict;
  /** True if the final graph has a directed path from this variable to the outcome. */
  causalPathToOutcome: boolean;
}

/** Did the twin's prediction match what really happened when the fix was applied? */
export interface PredictionCheck {
  intervention: Intervention;
  /** Failure rate observed in the current window without the fix. */
  observedRisk: number;
  /** What the learned twin predicted after the fix. */
  predictedRisk: number;
  /** What the real simulator produced after the fix (same random seed). */
  actualRisk: number;
}

/** Complete JSON result of one analysis. */
export interface AnalysisResult {
  version: 1;
  dataset: { source: Dataset['source']; scenarioId?: string; samples: number; events: EventRecord[] };
  variables: VariableSummary[];
  outcomeId: string;
  /** Graph from passive data only (before the experiment agent acted). */
  observationalGraph: DiscoveredEdge[];
  /** Final graph after experiments. */
  graph: DiscoveredEdge[];
  experiments: ExperimentReport | null;
  /** Ground-truth scoring (simulated scenarios only). */
  truth: Edge[] | null;
  scoreBefore: GraphScore | null;
  scoreAfter: GraphScore | null;
  windows: { reference: [number, number]; current: [number, number] };
  attribution: Attribution;
  recommendation: Recommendation;
  predictionCheck: PredictionCheck | null;
  narrative: Narrative;
  stats: { testsRun: number; bootstrapRounds: number; ensembleRounds: number; durationMs: number };
  assumptions: string[];
}

/** Result plus the live model ensemble for interactive what-ifs. */
export interface Analysis {
  result: AnalysisResult;
  ensemble: ModelEnsemble;
  /** Row indices of the current window (what-ifs are asked about "now"). */
  currentRows: number[];
}

/** Minimum bootstrap frequency for a link to be reported (stability selection). */
const MIN_STABILITY = 0.5;

/** Background-knowledge tier of a variable kind (see discovery/pc.ts). */
export function tierOf(spec: VariableSpec): number {
  if (spec.kind === 'environment' || spec.kind === 'event') return 0; // nothing in the system causes these
  if (spec.kind === 'control') return 1; // set-points: chosen by operators, not caused by readings
  if (spec.kind === 'sensor') return 2;
  return 3; // the failure outcome causes nothing
}

/** Converts a mixed graph into edge records with evidence attached. */
function toEdges(graph: MixedGraph, ids: string[], stability: { adjacency: number[][]; direction: number[][] }, pValues: number[][], verified: Set<string>): DiscoveredEdge[] {
  const edges: DiscoveredEdge[] = [];
  for (const [i, j] of graph.pairs()) {
    const directed = graph.isDirected(i, j) ? [i, j] : graph.isDirected(j, i) ? [j, i] : null;
    const [from, to] = directed ?? [i, j];
    const key = edgeKey(ids[from], ids[to]);
    edges.push({
      from: ids[from],
      to: ids[to],
      status: !directed ? 'undirected' : verified.has(key) ? 'verified' : 'observational',
      stability: stability.adjacency[i][j],
      strength: 0, // filled in once the model is fitted
      pValue: pValues[i][j],
    });
  }
  return edges;
}

/** Orients every remaining undirected edge (tier first, then column order) for model fitting. */
function completeToDag(graph: MixedGraph, tiers: number[]): MixedGraph {
  const g = graph.clone();
  for (const [i, j] of g.pairs()) {
    if (!g.isUndirected(i, j)) continue;
    const [a, b] = tiers[i] <= tiers[j] ? [i, j] : [j, i];
    if (!g.tryOrient(a, b)) g.tryOrient(b, a);
  }
  return g;
}

/** Contiguous row range [start, end) as an index array. */
const range = (start: number, end: number) => Array.from({ length: Math.max(0, end - start) }, (_, k) => start + k);

/**
 * Runs the complete CausalTwin analysis.
 * @param dataset  Data to explain. Must contain exactly one `outcome` variable.
 * @param scenario Simulator for the experiment agent and ground truth (optional).
 */
export function analyze(dataset: Dataset, scenario: Scenario | null, options: AnalyzeOptions = {}): Analysis {
  const started = performance.now();
  const alpha = options.alpha ?? 0.01;
  const seed = options.seed ?? 1;
  const bootstrapRounds = options.bootstrapRounds ?? 30;
  const ensembleRounds = options.ensembleRounds ?? 20;
  const windowFraction = options.windowFraction ?? 0.25;
  const vars = dataset.variables;
  const ids = vars.map((v) => v.id);
  const outcome = vars.findIndex((v) => v.kind === 'outcome');
  if (outcome < 0) throw new Error('The dataset needs exactly one outcome (failure) column.');
  const n = dataset.columns[outcome].length;
  const tiers = vars.map(tierOf);

  // ---- 1. Discovery from passive data ------------------------------------
  const pcOptions = { alpha, tiers };
  const pc = runPc(dataset.columns, pcOptions);
  // Binary failure outcome: re-test its parents with a logistic likelihood-ratio test.
  if (vars[outcome].binary) refineBinaryOutcomeParents(pc.graph, dataset.columns, outcome, alpha, pc.edgePValue);
  const boot = bootstrapEdges(dataset.columns, pcOptions, bootstrapRounds, seed, 50, vars[outcome].binary ? outcome : -1);
  // Stability selection: a link found in fewer than half of the block-bootstrap
  // re-runs depends on the particular sample, not on the system, so it is dropped.
  // (It only just passed the significance test; one fixed alpha cannot see that.)
  for (const [i, j] of [...pc.graph.pairs()]) if (boot.adjacency[i][j] < MIN_STABILITY) pc.graph.removeEdge(i, j);
  const observationalGraph = toEdges(pc.graph, ids, boot, pc.edgePValue, new Set());

  // ---- 2. Experiments on the twin (simulated systems only) ----------------
  const finalGraph = pc.graph.clone();
  const experiments = scenario ? runExperimentAgent(scenario, dataset, finalGraph, { budget: options.experimentBudget ?? 6, seed: seed + 101 }) : null;
  const graph = toEdges(finalGraph, ids, boot, pc.edgePValue, new Set(experiments?.verifiedEdges ?? []));

  // ---- 3. Fit the learned twin -------------------------------------------
  const dag = completeToDag(finalGraph, tiers);
  const dagEdges: Edge[] = [];
  for (let i = 0; i < vars.length; i++) for (const j of dag.children(i)) dagEdges.push({ from: ids[i], to: ids[j] });
  const ensemble = buildEnsemble(dataset, dagEdges, ensembleRounds, seed + 7);
  // Standardised edge strengths from the main fit.
  const sds = dataset.columns.map((c) => std(c) || 1);
  for (const list of [graph, observationalGraph]) {
    for (const e of list) {
      const to = ids.indexOf(e.to);
      const from = ids.indexOf(e.from);
      const node = ensemble.main.nodes[to];
      const k = node.parents.indexOf(from);
      if (k < 0) continue;
      e.strength = node.linear ? (node.linear.coefficients[k] * sds[from]) / sds[to] : (node.logistic?.coefficients[k] ?? 0) * sds[from]; // log-odds per SD
    }
  }

  // ---- 4. Why is it failing? (root-cause attribution) --------------------
  const windowSize = Math.max(50, Math.floor(n * windowFraction));
  const referenceRows = range(0, windowSize);
  const currentRows = range(n - windowSize, n);
  const attribution = attributeRiskChange(ensemble.main, referenceRows, currentRows);

  // ---- 5. Smallest fix ----------------------------------------------------
  const refuted = experiments
    ? Object.entries(experiments.verdicts)
        .filter(([, v]) => v === 'no-effect')
        .map(([id]) => id)
    : [];
  const recommendation = recommendFixes(ensemble, currentRows, { targetRisk: options.targetRisk ?? 0.1, refutedByExperiment: refuted });

  // ---- 6. Prediction check against the real simulator --------------------
  let predictionCheck: PredictionCheck | null = null;
  const best = recommendation.fixes[0];
  if (scenario && best && options.datasetSeed !== undefined) {
    const intervention: Intervention = { variableId: best.variableId, mode: 'shift', percent: best.percent };
    const replay = simulate(scenario, { samples: n, seed: options.datasetSeed, interventions: [intervention] });
    predictionCheck = {
      intervention,
      observedRisk: mean(currentRows.map((r) => dataset.columns[outcome][r])),
      predictedRisk: best.predictedRisk,
      actualRisk: mean(currentRows.map((r) => replay.columns[outcome][r])),
    };
  }

  // ---- 7. Summaries, scoring, narrative ----------------------------------
  const ancestorsFinal = new Set<number>();
  for (let i = 0; i < vars.length; i++) if (dag.hasDirectedPath(i, outcome)) ancestorsFinal.add(i);
  const variables: VariableSummary[] = vars.map((spec, i) => ({
    ...spec,
    mean: mean(dataset.columns[i]),
    sd: sds[i],
    correlationWithOutcome: i === outcome ? 1 : correlation(dataset.columns[i], dataset.columns[outcome]),
    verdict: experiments?.verdicts[spec.id] ?? 'untested',
    causalPathToOutcome: ancestorsFinal.has(i),
  }));
  const truth = scenario ? groundTruthEdges(scenario) : null;
  const result: AnalysisResult = {
    version: 1,
    dataset: { source: dataset.source, scenarioId: dataset.scenarioId, samples: n, events: dataset.events },
    variables,
    outcomeId: ids[outcome],
    observationalGraph,
    graph,
    experiments,
    truth,
    scoreBefore: truth ? scoreGraph(observationalGraph, truth) : null,
    scoreAfter: truth ? scoreGraph(graph, truth) : null,
    windows: { reference: [0, windowSize], current: [n - windowSize, n] },
    attribution,
    recommendation,
    predictionCheck,
    narrative: { headline: '', summary: '', bullets: [], caveats: [] },
    stats: { testsRun: pc.testsRun, bootstrapRounds, ensembleRounds, durationMs: 0 },
    assumptions: [
      'Mechanisms are approximately linear; the failure is logistic in its direct causes.',
      'No important hidden common cause is missing from the data.',
      'Background knowledge: environment and events are never caused by the machine; the failure causes nothing.',
      scenario
        ? 'Experiments were run on the digital twin simulator, not on the physical plant.'
        : 'No simulator is attached, so directions that passive data cannot decide stay undirected.',
    ],
  };
  result.narrative = buildNarrative(result);
  result.stats.durationMs = Math.round(performance.now() - started);
  return { result, ensemble, currentRows };
}

/** Interactive what-if against a finished analysis (runs inside the worker). */
export function runWhatIf(analysis: Analysis, interventions: Intervention[]): WhatIfResult {
  return whatIf(analysis.ensemble, analysis.currentRows, interventions);
}
