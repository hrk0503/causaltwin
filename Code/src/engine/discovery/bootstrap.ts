/**
 * @file bootstrap.ts
 * @module engine/discovery/bootstrap
 *
 * Edge-level confidence by (moving-block) bootstrap, after Friedman, Goldszmidt &
 * Wyner (1999): re-run causal discovery on many resampled copies of the data and
 * count how often each edge reappears. An edge found in 29 of 30 runs is solid;
 * one found in 9 of 30 is a coin flip and is drawn faded in the UI.
 *
 * WHY BLOCKS
 * ----------
 * Time-series rows are not independent. Resampling single rows would destroy the
 * autocorrelation and make every edge look more certain than it is. Resampling
 * contiguous blocks keeps the local time structure intact.
 */

import { Rng } from '../core/random';
import { refineBinaryOutcomeParents, runPc, type PcOptions } from './pc';

/** How often each edge appeared across bootstrap runs. */
export interface BootstrapResult {
  rounds: number;
  /** adjacency[i][j]: share of runs in which i and j were adjacent (symmetric). */
  adjacency: number[][];
  /** direction[i][j]: share of runs in which the edge was oriented i -> j. */
  direction: number[][];
}

/** Returns row indices of a moving-block bootstrap resample of length n. */
export function blockResample(n: number, blockLength: number, rng: Rng): number[] {
  const rows: number[] = [];
  while (rows.length < n) {
    // Pick a random block start and copy the whole block (truncated at the end).
    const start = rng.int(Math.max(1, n - blockLength + 1));
    for (let k = 0; k < blockLength && rows.length < n; k++) rows.push(start + k);
  }
  return rows;
}

/**
 * Runs PC on `rounds` block-bootstrap resamples.
 * @param columns  Column-major data.
 * @param pcOptions Same options as the main discovery run (tiers, alpha, ...).
 * @param binaryOutcome Column of a 0/1 outcome to refine with a logistic test (-1 = none).
 */
export function bootstrapEdges(
  columns: number[][],
  pcOptions: PcOptions,
  rounds = 30,
  seed = 1,
  blockLength = 50,
  binaryOutcome = -1,
): BootstrapResult {
  const p = columns.length;
  const n = p ? columns[0].length : 0;
  const adjacency = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const direction = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const rng = new Rng(seed);
  for (let b = 0; b < rounds; b++) {
    const rows = blockResample(n, blockLength, rng.fork(b));
    const sample = columns.map((col) => rows.map((r) => col[r]));
    // The correlation matrix must be recomputed for each resample.
    const { graph } = runPc(sample, { ...pcOptions, correlation: undefined });
    // Same refinement as the main run, so stability reflects the full method.
    if (binaryOutcome >= 0) refineBinaryOutcomeParents(graph, sample, binaryOutcome, pcOptions.alpha ?? 0.01);
    for (let i = 0; i < p; i++) {
      for (let j = 0; j < p; j++) {
        if (i === j || !graph.adj[i][j]) continue;
        adjacency[i][j] += 1 / rounds;
        if (graph.dir[i][j]) direction[i][j] += 1 / rounds;
      }
    }
  }
  return { rounds, adjacency, direction };
}
