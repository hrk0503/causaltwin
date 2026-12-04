/**
 * @file protocol.ts
 * @module lib/engine/protocol
 *
 * Typed message contract between the UI thread and the engine Web Worker.
 *
 * Why a worker: a full analysis takes ~0.2–0.6 s of pure computation. Running it
 * on the main thread would freeze scrolling, typing and animation. In a worker the
 * UI stays at 60 fps and the analysis runs in parallel on another core.
 *
 * Every request carries an `id`; the worker answers with the same `id`, so many
 * requests can be in flight and each promise resolves with its own answer.
 */

import type { AnalysisResult, AnalyzeOptions } from '@/engine/analyze';
import type { Dataset, Intervention } from '@/engine/core/types';
import type { WhatIfResult } from '@/engine/causal/recommend';

/** Downsampled time series for charts (the raw 3,000 rows never cross the boundary). */
export interface ChartSeries {
  /** Sample index of each point (bucket centre). */
  t: number[];
  /** Bucket mean per variable id. */
  values: Record<string, number[]>;
  /** Rolling failure rate (0..1) per point. */
  risk: number[];
  /** Total samples in the source data. */
  samples: number;
}

/** What the UI receives after an analysis. */
export interface AnalysisPayload {
  result: AnalysisResult;
  series: ChartSeries;
}

/** Names of the tools the AI copilot may call (executed here, never by the model). */
export type ToolName = 'get_diagnosis' | 'simulate_intervention' | 'find_smallest_fix' | 'compare_correlation_vs_causation' | 'explain_variable' | 'get_experiment_log';

export type EngineRequest =
  | { id: number; type: 'analyze-scenario'; scenarioId: string; seed: number; samples: number; options?: AnalyzeOptions }
  | { id: number; type: 'analyze-dataset'; dataset: Dataset; options?: AnalyzeOptions }
  | { id: number; type: 'what-if'; interventions: Intervention[] }
  | { id: number; type: 'tool'; name: ToolName; args: Record<string, unknown> }
  /** Returns the current dataset as CSV text (so users can download and re-upload it). */
  | { id: number; type: 'export-csv' };

/** Distributive Omit, so each request variant keeps its own fields. */
export type EngineRequestBody = EngineRequest extends infer R ? (R extends EngineRequest ? Omit<R, 'id'> : never) : never;

export type EngineResponse = { id: number; ok: true; data: AnalysisPayload | WhatIfResult | unknown } | { id: number; ok: false; error: string };
