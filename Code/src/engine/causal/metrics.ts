/**
 * @file metrics.ts
 * @module engine/causal/metrics
 *
 * Scores a discovered causal graph against the known ground truth of a simulated
 * scenario. This is how CausalTwin grades itself in public: every number on the
 * accuracy scoreboard comes from here.
 *
 * METRICS
 * -------
 * - Skeleton precision / recall: did we find the right PAIRS of connected variables?
 * - Orientation accuracy: of the true edges we found AND oriented, how many point
 *   the right way?
 * - SHD (Structural Hamming Distance): the number of single edits (add, delete or
 *   flip an edge) needed to turn our graph into the truth. 0 is perfect. An
 *   undirected edge that exists in the truth counts as half an error (it is right
 *   about the connection but silent about the direction).
 */

import type { DiscoveredEdge, Edge } from '../core/types';

/** Accuracy of a discovered graph versus the truth. */
export interface GraphScore {
  skeletonPrecision: number;
  skeletonRecall: number;
  /** Share of correctly found true edges that are also correctly oriented (0..1). */
  orientationAccuracy: number;
  /** Structural Hamming Distance (lower is better, 0 = identical). */
  shd: number;
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  /** Edges left undirected (direction unknown). */
  undirected: number;
  /** Total number of true edges. */
  trueEdgeCount: number;
}

/** Canonical key of an unordered pair, independent of edge direction. */
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Scores `found` against `truth`. Pure function, no side effects. */
export function scoreGraph(found: DiscoveredEdge[], truth: Edge[]): GraphScore {
  const truthPairs = new Map(truth.map((e) => [pairKey(e.from, e.to), e]));
  const foundPairs = new Map(found.map((e) => [pairKey(e.from, e.to), e]));

  let tp = 0;
  let fp = 0;
  let oriented = 0;
  let orientedCorrect = 0;
  let undirected = 0;
  let shd = 0;

  for (const [key, edge] of foundPairs) {
    const trueEdge = truthPairs.get(key);
    if (edge.status === 'undirected') undirected++;
    if (!trueEdge) {
      // Extra edge: one deletion needed.
      fp++;
      shd += 1;
      continue;
    }
    tp++;
    if (edge.status === 'undirected') {
      // Right connection, unknown direction: half an edit.
      shd += 0.5;
      continue;
    }
    oriented++;
    if (edge.from === trueEdge.from && edge.to === trueEdge.to) orientedCorrect++;
    else shd += 1; // reversed: one flip needed
  }
  // Missing true edges: one addition each.
  const fn = [...truthPairs.keys()].filter((k) => !foundPairs.has(k)).length;
  shd += fn;

  return {
    skeletonPrecision: tp + fp === 0 ? 1 : tp / (tp + fp),
    skeletonRecall: truth.length === 0 ? 1 : tp / truth.length,
    orientationAccuracy: oriented === 0 ? 0 : orientedCorrect / oriented,
    shd,
    truePositives: tp,
    falsePositives: fp,
    falseNegatives: fn,
    undirected,
    trueEdgeCount: truth.length,
  };
}
