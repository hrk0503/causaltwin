/**
 * @file benchmark.ts
 * @module lib/benchmark
 *
 * A small, honest scaling benchmark for the landing page's "Scale" section.
 *
 * WHAT IT MEASURES
 * ----------------
 * How long the engine's OBSERVATIONAL analysis takes as the number of variables
 * grows: `analyze(dataset, null)`, i.e. PC-stable discovery, the bootstrap,
 * the model ensemble, attribution and the smallest-fix search, exactly what runs
 * in a visitor's browser when they upload their own CSV (no simulator, so no
 * experiments). It is timed on the machine that builds the site, and the page
 * says so: a visitor's laptop may be faster or slower.
 *
 * THE DATASETS
 * ------------
 * Random linear-Gaussian DAGs, the standard synthetic benchmark of causal
 * discovery: variables are ordered, each one takes about two parents among the
 * earlier ones with random coefficients, plus Gaussian noise. The last variable
 * is a binary failure that is logistic in its parents, because the engine needs
 * exactly one outcome column. Everything is seeded, so the datasets (not the
 * timings, which depend on the hardware) are identical on every build.
 *
 * DESIGN DECISIONS
 * ----------------
 * - Plain functions with no Next.js imports, so Vitest can test them directly;
 *   lib/showcase.ts wraps them in the build-time cache.
 * - Sizes are capped by a time budget: if one size takes too long, larger sizes
 *   are skipped and reported as skipped rather than silently dropped.
 */

import { analyze } from '@/engine/analyze';
import { Rng } from '@/engine/core/random';
import { sigmoid } from '@/engine/core/stats';
import type { Dataset, VariableSpec } from '@/engine/core/types';

/** One timed size of the benchmark. */
export interface BenchmarkPoint {
  /** Number of columns in the dataset, the failure outcome included. */
  variables: number;
  /** Number of rows. */
  rows: number;
  /** Wall-clock time of `analyze()` in milliseconds (median of the repeats). */
  ms: number;
  /** Number of true links in the generated graph (context for the chart). */
  trueLinks: number;
  /** Conditional-independence tests the PC-stable search ran. */
  testsRun: number;
}

/** Full benchmark result, as rendered by the landing page. */
export interface BenchmarkResult {
  points: BenchmarkPoint[];
  /** Sizes that were not run because a smaller size already exceeded the budget. */
  skipped: number[];
  rows: number;
  /** How many timed repeats each size had (the median is reported). */
  repeats: number;
  /** Bootstrap rounds used (the browser app's default). */
  bootstrapRounds: number;
}

/** Options of {@link runBenchmark}. All optional; defaults are the landing page's settings. */
export interface BenchmarkOptions {
  sizes?: number[];
  rows?: number;
  repeats?: number;
  seed?: number;
  /** Stop growing once one size takes longer than this (ms). */
  budgetMs?: number;
}

/**
 * Generates a random linear-Gaussian DAG dataset with `p` columns (the last one
 * is a binary failure). Columns are in topological order, so column order is a
 * valid causal order; the engine does not know that and gets no tiers beyond
 * "sensor" and "outcome".
 *
 * @param p    Number of columns, outcome included (≥ 3).
 * @param rows Number of samples.
 * @param seed Seed for the graph, the coefficients and the noise.
 * @returns The dataset and the number of true links it was generated from.
 */
export function randomDagDataset(p: number, rows: number, seed: number): { dataset: Dataset; trueLinks: number } {
  if (p < 3) throw new Error('A benchmark graph needs at least three variables.');
  const rng = new Rng(seed);
  const features = p - 1;
  // Parent lists and coefficients. Each node j picks each earlier node with
  // probability 2/j, so the expected in-degree stays near 2 whatever the size:
  // the graph gets bigger, not denser, which is how real plants grow.
  const parents: number[][] = [];
  const weights: number[][] = [];
  for (let j = 0; j < features; j++) {
    const ps: number[] = [];
    const ws: number[] = [];
    for (let i = 0; i < j; i++) {
      if (rng.uniform() < Math.min(1, 2 / j)) {
        ps.push(i);
        // |coefficient| in [0.5, 1.2] with a random sign: clearly detectable links.
        ws.push((0.5 + 0.7 * rng.uniform()) * (rng.uniform() < 0.5 ? -1 : 1));
      }
    }
    parents.push(ps);
    weights.push(ws);
  }
  // The failure depends on two of the last three features (always real causes).
  const outcomeParents = [features - 1, features - 3].filter((i) => i >= 0);

  // Forward simulation in topological order.
  const columns: number[][] = Array.from({ length: p }, () => new Array<number>(rows));
  for (let t = 0; t < rows; t++) {
    for (let j = 0; j < features; j++) {
      let value = rng.normal(0, 1);
      parents[j].forEach((i, k) => (value += weights[j][k] * columns[i][t]));
      columns[j][t] = value;
    }
    // Standardise roughly by the parents' count so the logistic stays in range.
    const drive = outcomeParents.reduce((s, i) => s + columns[i][t], 0) / Math.sqrt(outcomeParents.length * 2);
    columns[features][t] = rng.bernoulli(sigmoid(1.2 * drive - 1)) ? 1 : 0;
  }

  // Generic metadata: the first two thirds are "controls" so the smallest-fix
  // search has levers to search (it is part of what a visitor's run costs).
  const variables: VariableSpec[] = columns.map((_, j) =>
    j === features
      ? { id: 'failure', label: 'Failure', unit: '', kind: 'outcome', binary: true, actionable: false, description: 'Synthetic failure flag.', min: 0, max: 1 }
      : {
          id: `x${j + 1}`,
          label: `Signal ${j + 1}`,
          unit: '',
          kind: 'sensor',
          actionable: j < (features * 2) / 3,
          description: 'Synthetic linear-Gaussian signal.',
        },
  );
  const trueLinks = parents.reduce((s, ps) => s + ps.length, 0) + outcomeParents.length;
  return { dataset: { variables, columns, events: [], source: 'uploaded' }, trueLinks };
}

/** Median of a non-empty list (the list is copied, not mutated). */
function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Times `analyze()` (observational: no simulator) on growing random DAGs.
 * The first, untimed run warms up the JIT so the smallest size is not penalised.
 */
export function runBenchmark(options: BenchmarkOptions = {}): BenchmarkResult {
  const sizes = options.sizes ?? [8, 12, 16, 24];
  const rows = options.rows ?? 3000;
  const repeats = Math.max(1, options.repeats ?? 1);
  const seed = options.seed ?? 7;
  const budgetMs = options.budgetMs ?? 8000;
  const bootstrapRounds = 30; // analyze()'s default, i.e. what the browser runs

  // Warm-up: compile the hot paths once on a small graph.
  analyze(randomDagDataset(6, 600, seed).dataset, null);

  const points: BenchmarkPoint[] = [];
  const skipped: number[] = [];
  for (const p of sizes) {
    // Once a size blows the budget, larger ones would only be slower: skip them.
    if (points.length && points[points.length - 1].ms > budgetMs) {
      skipped.push(p);
      continue;
    }
    const { dataset, trueLinks } = randomDagDataset(p, rows, seed + p);
    const times: number[] = [];
    let testsRun = 0;
    for (let r = 0; r < repeats; r++) {
      const started = performance.now();
      const { result } = analyze(dataset, null, { bootstrapRounds });
      times.push(performance.now() - started);
      testsRun = result.stats.testsRun;
    }
    points.push({ variables: p, rows, ms: Math.round(median(times)), trueLinks, testsRun });
  }
  return { points, skipped, rows, repeats, bootstrapRounds };
}
