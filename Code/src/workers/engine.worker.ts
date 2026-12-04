/**
 * @file engine.worker.ts
 * @module workers/engine
 *
 * The causal engine's home in the browser. Runs analyses off the main thread,
 * keeps the latest fitted model in memory for instant what-ifs, and executes the
 * AI copilot's tool calls.
 *
 * SECURITY NOTES
 * --------------
 * - Every message is validated before use (unknown types and malformed fields are
 *   rejected with an error, never executed).
 * - Tool arguments from the AI are treated as untrusted input: variable names are
 *   looked up in the current dataset (never evaluated), numbers are clamped.
 * - No network access is ever made from here; data never leaves the device.
 */

/// <reference lib="webworker" />

import { analyze, runWhatIf, type Analysis } from '@/engine/analyze';
import { recommendFixes } from '@/engine/causal/recommend';
import type { Dataset, Intervention } from '@/engine/core/types';
import { getScenario } from '@/engine/scenarios';
import { simulate } from '@/engine/scenarios/scm';
import type { ChartSeries, EngineRequest, EngineResponse } from '@/lib/engine/protocol';

declare const self: DedicatedWorkerGlobalScope;

/** Latest analysis and its dataset (one at a time: the UI shows one system). */
let current: { analysis: Analysis; dataset: Dataset } | null = null;

/** Points per chart line: enough for a smooth curve, small enough to send instantly. */
const CHART_POINTS = 240;

/** Builds downsampled chart series (bucket means) plus a rolling failure rate. */
function buildSeries(dataset: Dataset): ChartSeries {
  const n = dataset.columns[0]?.length ?? 0;
  const buckets = Math.min(CHART_POINTS, n);
  const size = n / buckets;
  const t: number[] = [];
  const values: Record<string, number[]> = {};
  dataset.variables.forEach((v) => (values[v.id] = []));
  const outcome = dataset.variables.findIndex((v) => v.kind === 'outcome');
  const risk: number[] = [];
  // Rolling window for the failure rate: ~7% of the run, long enough to show the
  // trend instead of every short burst (bursts remain visible as gentle bumps).
  const window = Math.max(60, Math.floor(n / 15));
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * size);
    const end = Math.max(start + 1, Math.floor((b + 1) * size));
    t.push(Math.round((start + end) / 2));
    dataset.variables.forEach((v, i) => {
      let sum = 0;
      for (let r = start; r < end; r++) sum += dataset.columns[i][r];
      values[v.id].push(sum / (end - start));
    });
    if (outcome >= 0) {
      const from = Math.max(0, end - window);
      let s = 0;
      for (let r = from; r < end; r++) s += dataset.columns[outcome][r];
      risk.push(s / (end - from));
    }
  }
  return { t, values, risk, samples: n };
}

/** Resolves a variable id or label sent by the copilot to a real variable id. */
function resolveVariable(name: unknown): string {
  if (!current) throw new Error('No analysis has been run yet.');
  if (typeof name !== 'string' || name.length > 80) throw new Error('Variable name must be a short string.');
  const needle = name.trim().toLowerCase();
  const match = current.dataset.variables.find((v) => v.id === needle || v.label.toLowerCase() === needle);
  if (!match) {
    const known = current.dataset.variables.map((v) => v.id).join(', ');
    throw new Error(`Unknown variable "${name}". Known variables: ${known}.`);
  }
  return match.id;
}

/** Clamps a number into a range, rejecting non-finite input. */
function clampNumber(x: unknown, min: number, max: number, name: string): number {
  const n = typeof x === 'number' ? x : Number(x);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number.`);
  return Math.min(max, Math.max(min, n));
}

/** Executes one copilot tool. Returns compact JSON the model can read. */
function runTool(name: string, args: Record<string, unknown>): unknown {
  if (!current) throw new Error('Run an analysis first.');
  const { analysis, dataset } = current;
  const r = analysis.result;
  const label = (id: string) => dataset.variables.find((v) => v.id === id)?.label ?? id;
  const pct = (x: number) => Math.round(x * 1000) / 10; // probability -> percent, 1 decimal

  switch (name) {
    case 'get_diagnosis':
      return {
        headline: r.narrative.headline,
        summary: r.narrative.summary,
        failure_risk_percent: { past_window: pct(r.attribution.referenceRisk), current_window: pct(r.attribution.currentRisk) },
        root_causes: r.attribution.contributions
          .filter((c) => c.contribution > 0.002)
          .slice(0, 4)
          .map((c) => ({ variable: c.variableId, label: label(c.variableId), drift_percent: Math.round(c.driftPercent), risk_points_explained: pct(c.contribution) })),
        caveats: r.narrative.caveats,
      };
    case 'simulate_intervention': {
      const variableId = resolveVariable(args.variable);
      const percent = clampNumber(args.percent_change, -90, 300, 'percent_change');
      const res = runWhatIf(analysis, [{ variableId, mode: 'shift', percent }]);
      const outcomeLabel = label(r.outcomeId);
      return {
        intervention: `${label(variableId)} ${percent >= 0 ? '+' : ''}${percent}%`,
        [`${outcomeLabel} risk now (percent)`]: pct(res.baselineRisk),
        [`${outcomeLabel} risk after (percent)`]: pct(res.risk),
        interval_90_percent: [pct(res.riskLow), pct(res.riskHigh)],
        downstream_changes: Object.entries(res.means)
          .filter(([id, m]) => id !== variableId && Math.abs(m.after - m.before) > 1e-6 * (Math.abs(m.before) + 1))
          .map(([id, m]) => ({ variable: label(id), before: +m.before.toFixed(3), after: +m.after.toFixed(3) })),
      };
    }
    case 'find_smallest_fix': {
      const target = clampNumber(args.target_risk_percent ?? 10, 0.5, 95, 'target_risk_percent') / 100;
      const refuted = r.experiments
        ? Object.entries(r.experiments.verdicts)
            .filter(([, v]) => v === 'no-effect')
            .map(([id]) => id)
        : [];
      const rec = recommendFixes(analysis.ensemble, analysis.currentRows, { targetRisk: target, refutedByExperiment: refuted });
      return {
        target_risk_percent: pct(target),
        current_risk_percent: pct(rec.baselineRisk),
        fixes: rec.fixes.slice(0, 4).map((f) => ({
          variable: label(f.variableId),
          change_percent: f.percent,
          reaches_target: f.reachable,
          predicted_risk_percent: pct(f.predictedRisk),
          interval_90_percent: [pct(f.riskLow), pct(f.riskHigh)],
        })),
        no_effect: rec.noEffect.map((f) => ({ variable: label(f.variableId), refuted_by_experiment: !!f.refutedByExperiment })),
      };
    }
    case 'compare_correlation_vs_causation':
      return r.variables
        .filter((v) => v.id !== r.outcomeId)
        .map((v) => ({
          variable: v.label,
          correlation_with_failure: +v.correlationWithOutcome.toFixed(2),
          causal_path_to_failure: v.causalPathToOutcome,
          experiment_verdict: v.verdict,
        }))
        .sort((a, b) => Math.abs(b.correlation_with_failure) - Math.abs(a.correlation_with_failure));
    case 'explain_variable': {
      const id = resolveVariable(args.variable);
      const v = r.variables.find((x) => x.id === id)!;
      return {
        variable: v.label,
        unit: v.unit,
        kind: v.kind,
        description: v.description,
        mean: +v.mean.toFixed(3),
        correlation_with_failure: +v.correlationWithOutcome.toFixed(2),
        causal_path_to_failure: v.causalPathToOutcome,
        experiment_verdict: v.verdict,
        causes: r.graph.filter((e) => e.to === id).map((e) => ({ from: label(e.from), status: e.status, bootstrap_stability: +e.stability.toFixed(2) })),
        effects: r.graph.filter((e) => e.from === id).map((e) => ({ to: label(e.to), status: e.status, bootstrap_stability: +e.stability.toFixed(2) })),
      };
    }
    case 'get_experiment_log':
      return r.experiments
        ? r.experiments.experiments.map((e) => ({ step: e.step, tested: label(e.targetId), why: e.reason, findings: e.findings }))
        : { note: 'No simulator is attached to this dataset, so no experiments were run.' };
    default:
      throw new Error(`Unknown tool "${name}".`);
  }
}

/** Validates the shape of an uploaded dataset before it reaches the engine. */
function assertDataset(d: unknown): asserts d is Dataset {
  const ds = d as Dataset;
  if (!ds || !Array.isArray(ds.variables) || !Array.isArray(ds.columns)) throw new Error('Malformed dataset.');
  if (ds.variables.length !== ds.columns.length || ds.variables.length < 2 || ds.variables.length > 40) throw new Error('A dataset needs 2–40 columns.');
  const n = ds.columns[0].length;
  if (n < 200 || n > 50000) throw new Error('A dataset needs 200–50,000 rows.');
  for (const col of ds.columns) {
    if (!Array.isArray(col) || col.length !== n) throw new Error('All columns must have the same length.');
    for (const x of col) if (typeof x !== 'number' || !Number.isFinite(x)) throw new Error('All values must be finite numbers.');
  }
  if (ds.variables.filter((v) => v.kind === 'outcome').length !== 1) throw new Error('Mark exactly one column as the failure outcome.');
}

self.onmessage = (event: MessageEvent<EngineRequest>) => {
  const msg = event.data;
  const reply = (r: EngineResponse) => self.postMessage(r);
  try {
    if (!msg || typeof msg.id !== 'number') return; // not ours: ignore silently
    switch (msg.type) {
      case 'analyze-scenario': {
        const scenario = getScenario(msg.scenarioId);
        if (!scenario) throw new Error(`Unknown scenario "${msg.scenarioId}".`);
        const seed = Math.floor(clampNumber(msg.seed, 1, 1_000_000, 'seed'));
        const samples = Math.floor(clampNumber(msg.samples, 400, 20000, 'samples'));
        const dataset = simulate(scenario, { samples, seed });
        const analysis = analyze(dataset, scenario, { ...msg.options, datasetSeed: seed });
        current = { analysis, dataset };
        reply({ id: msg.id, ok: true, data: { result: analysis.result, series: buildSeries(dataset) } });
        return;
      }
      case 'analyze-dataset': {
        assertDataset(msg.dataset);
        const dataset: Dataset = { ...msg.dataset, source: 'uploaded', scenarioId: undefined };
        const analysis = analyze(dataset, null, msg.options);
        current = { analysis, dataset };
        reply({ id: msg.id, ok: true, data: { result: analysis.result, series: buildSeries(dataset) } });
        return;
      }
      case 'what-if': {
        if (!current) throw new Error('Run an analysis first.');
        const interventions: Intervention[] = (msg.interventions ?? []).slice(0, 20).map((iv) => ({
          variableId: resolveVariable(iv.variableId),
          mode: iv.mode === 'set' ? 'set' : 'shift',
          percent: iv.mode === 'set' ? undefined : clampNumber(iv.percent ?? 0, -90, 300, 'percent'),
          value: iv.mode === 'set' ? clampNumber(iv.value, -1e9, 1e9, 'value') : undefined,
        }));
        reply({ id: msg.id, ok: true, data: runWhatIf(current.analysis, interventions) });
        return;
      }
      case 'export-csv': {
        if (!current) throw new Error('Run an analysis first.');
        const { variables, columns } = current.dataset;
        const n = columns[0]?.length ?? 0;
        const lines = [variables.map((v) => v.id).join(',')];
        // Six significant digits keep the file small without changing any result.
        for (let r = 0; r < n; r++) lines.push(columns.map((c) => +c[r].toPrecision(6)).join(','));
        reply({ id: msg.id, ok: true, data: lines.join('\n') });
        return;
      }
      case 'tool':
        reply({ id: msg.id, ok: true, data: runTool(msg.name, msg.args ?? {}) });
        return;
      default:
        throw new Error('Unknown request type.');
    }
  } catch (err) {
    reply({ id: msg?.id ?? -1, ok: false, error: err instanceof Error ? err.message : 'Engine error.' });
  }
};
