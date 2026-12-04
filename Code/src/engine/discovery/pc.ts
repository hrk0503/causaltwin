/**
 * @file pc.ts
 * @module engine/discovery/pc
 *
 * The PC-stable causal discovery algorithm (Spirtes, Glymour & Scheines; the
 * order-independent "stable" variant of Colombo & Maathuis, 2014) with a Fisher-z
 * partial-correlation test and tiered background knowledge.
 *
 * PIPELINE
 * --------
 * 1. Skeleton  — start from a complete graph; delete i - j whenever some set S of
 *                current neighbours makes i and j conditionally independent.
 *                The separating set S is remembered.
 * 2. Tiers     — background knowledge: a variable in a later tier can never cause
 *                one in an earlier tier (weather is not caused by the machine; the
 *                failure is a sink). Cross-tier edges are oriented forward.
 * 3. Colliders — for every unshielded triple i - k - j with k NOT in sepset(i, j),
 *                orient i -> k <- j (a v-structure; the only pattern that
 *                observational data can orient on its own).
 * 4. Meek      — propagate orientations with Meek's rules R1–R3 until nothing
 *                changes, never creating a cycle or a new v-structure.
 *
 * What remains undirected is genuinely undecidable from passive data. Those edges
 * are handed to the experiment agent (causal/experiments.ts), which settles them
 * by intervening on the digital twin.
 */

import {
  correlationMatrix,
  fisherZPValue,
  lagCorrelationMatrix,
  logisticLikelihoodRatioPValue,
  partialCorrelation,
  residualAutocorrelation,
  type Matrix,
} from '../core/stats';
import { MixedGraph, combinations } from './graph';

/** Tuning knobs for one PC run. */
export interface PcOptions {
  /** Significance level of each conditional-independence test (default 0.01). */
  alpha?: number;
  /** Largest conditioning set tried (bounds run time; default 3). */
  maxConditioningSize?: number;
  /**
   * Tier of each variable (same order as the columns). Lower tiers can cause higher
   * tiers, never the reverse. Variables in the same tier are unconstrained.
   */
  tiers?: number[];
  /** Pre-computed correlation matrix (lets bootstrap rounds skip recomputation). */
  correlation?: Matrix;
  /**
   * Correct each test's sample size for autocorrelation (default true).
   * Time series are not independent draws: two slowly drifting signals look
   * correlated by accident ("nonsense correlation", Yule 1926). Bartlett's
   * correction shrinks n to n_eff = n * (1 - a_i*a_j) / (1 + a_i*a_j), where a is
   * the lag-1 autocorrelation of each variable's residual given the conditioning
   * set, so slow signals need stronger evidence.
   */
  autocorrelationCorrection?: boolean;
}

/** Lag-1 autocorrelation of a series (how much each value resembles the previous). */
export function lag1Autocorrelation(values: ArrayLike<number>): number {
  const n = values.length;
  if (n < 3) return 0;
  let m = 0;
  for (let i = 0; i < n; i++) m += values[i];
  m /= n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - m;
    den += d * d;
    if (i > 0) num += d * (values[i - 1] - m);
  }
  // Clamp to [0, 0.98]: negative autocorrelation does not inflate false positives,
  // and the cap keeps n_eff from collapsing to zero on near-constant series.
  return den === 0 ? 0 : Math.max(0, Math.min(0.98, num / den));
}

/** Output of PC: the CPDAG plus the evidence behind every edge. */
export interface PcResult {
  graph: MixedGraph;
  /** sepsets[i][j]: the set that separated i and j, or null if they stayed adjacent. */
  sepsets: (number[] | null)[][];
  /** For retained edges: the LARGEST p-value seen (weakest evidence, still < alpha). */
  edgePValue: number[][];
  /** Number of conditional-independence tests performed (reported in the UI). */
  testsRun: number;
}

/**
 * Runs PC-stable on column-major data.
 * @param columns One numeric array per variable, all the same length.
 */
export function runPc(columns: number[][], options: PcOptions = {}): PcResult {
  const p = columns.length;
  const n = p ? columns[0].length : 0;
  const alpha = options.alpha ?? 0.01;
  const maxK = options.maxConditioningSize ?? 3;
  const corr = options.correlation ?? correlationMatrix(columns);
  const graph = new MixedGraph(p, true);
  const sepsets: (number[] | null)[][] = Array.from({ length: p }, () => new Array(p).fill(null));
  const edgePValue: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  let testsRun = 0;
  // Effective-sample-size correction for autocorrelated series (Bartlett). The
  // autocorrelation used is that of each variable's RESIDUAL given the conditioning
  // set, computed from the lag-1 cross-correlation matrix (PCMCI-style idea): a
  // trend already explained by S does not count against the test.
  const lag = options.autocorrelationCorrection === false ? null : lagCorrelationMatrix(columns);
  const clampAcf = (x: number) => Math.max(0, Math.min(0.98, x));
  const effectiveN = (a: number, b: number, given: readonly number[]) => {
    if (!lag) return n;
    const ab = clampAcf(residualAutocorrelation(corr, lag, a, given)) * clampAcf(residualAutocorrelation(corr, lag, b, given));
    return Math.max(10, (n * (1 - ab)) / (1 + ab));
  };

  // ---- Step 1: skeleton (PC-stable) -------------------------------------
  for (let k = 0; k <= maxK; k++) {
    // PC-stable: freeze every node's neighbour set at the START of each level, so
    // the result does not depend on the order in which pairs are visited.
    const frozen = Array.from({ length: p }, (_, i) => graph.neighbors(i));
    let anyTestable = false;
    for (const [i, j] of graph.pairs()) {
      // Try conditioning sets drawn from either endpoint's frozen neighbours.
      for (const [a, b] of [[i, j], [j, i]] as const) {
        if (!graph.adj[a][b]) break; // already removed via the other endpoint
        const candidates = frozen[a].filter((x) => x !== b);
        if (candidates.length < k) continue;
        anyTestable = true;
        for (const subset of combinations(candidates, k)) {
          const r = partialCorrelation(corr, a, b, subset);
          const pValue = fisherZPValue(r, effectiveN(a, b, subset), subset.length);
          testsRun++;
          // Track the weakest evidence for dependence among all tests of this pair.
          edgePValue[i][j] = edgePValue[j][i] = Math.max(edgePValue[i][j], pValue);
          if (pValue > alpha) {
            // Independent given `subset`: delete the edge, remember why.
            graph.removeEdge(a, b);
            sepsets[a][b] = sepsets[b][a] = subset;
            break;
          }
        }
      }
    }
    if (!anyTestable) break; // no node has enough neighbours for a larger set
  }

  // ---- Step 2: tiered background knowledge ------------------------------
  const tiers = options.tiers;
  if (tiers) {
    for (const [i, j] of graph.pairs()) {
      if (tiers[i] < tiers[j]) graph.orient(i, j);
      else if (tiers[j] < tiers[i]) graph.orient(j, i);
    }
  }

  // ---- Step 3: v-structures (colliders) ---------------------------------
  for (let k = 0; k < p; k++) {
    const nbrs = graph.neighbors(k);
    for (const [i, j] of combinations(nbrs, 2)) {
      if (graph.adj[i][j]) continue; // shielded triple: not a collider candidate
      const sep = sepsets[i][j];
      if (sep && sep.includes(k)) continue; // k explains the independence: not a collider
      // Orient i -> k <- j, but never against background knowledge or into a cycle.
      if (graph.isUndirected(i, k) && !(tiers && tiers[k] < tiers[i])) graph.tryOrient(i, k);
      if (graph.isUndirected(j, k) && !(tiers && tiers[k] < tiers[j])) graph.tryOrient(j, k);
    }
  }

  // ---- Step 4: Meek rules ------------------------------------------------
  applyMeekRules(graph);

  return { graph, sepsets, edgePValue, testsRun };
}

/**
 * Applies Meek's orientation rules R1–R3 until a fixed point.
 * Exported because the experiment agent re-runs it after each new orientation.
 *
 *  R1: a -> b - c,  a and c not adjacent           =>  b -> c   (avoid a new collider)
 *  R2: a -> b -> c, a - c                           =>  a -> c   (avoid a cycle)
 *  R3: a - b, a - c, a - d, c -> b <- d, c, d not adjacent  =>  a -> b
 */
export function applyMeekRules(graph: MixedGraph): void {
  const p = graph.size;
  let changed = true;
  while (changed) {
    changed = false;
    for (let b = 0; b < p; b++) {
      for (let c = 0; c < p; c++) {
        if (!graph.isUndirected(b, c)) continue;
        // R1
        const r1 = graph.parents(b).some((a) => a !== c && !graph.adj[a][c]);
        if (r1 && graph.tryOrient(b, c)) {
          changed = true;
          continue;
        }
        // R2 (with b playing "a" and c playing "c": b -> x -> c and b - c)
        const r2 = graph.children(b).some((x) => graph.isDirected(x, c));
        if (r2 && graph.tryOrient(b, c)) {
          changed = true;
          continue;
        }
        // R3 (b plays "a", c plays "b")
        const undirectedNbrs = graph.neighbors(b).filter((x) => x !== c && graph.isUndirected(b, x));
        const intoC = undirectedNbrs.filter((x) => graph.isDirected(x, c));
        let r3 = false;
        for (const [x, y] of combinations(intoC, 2)) {
          if (!graph.adj[x][y]) {
            r3 = true;
            break;
          }
        }
        if (r3 && graph.tryOrient(b, c)) changed = true;
      }
    }
  }
}

/**
 * Refines the parents of a BINARY outcome with a test that matches its type.
 *
 * Partial correlation assumes linear-Gaussian relations. A 0/1 failure that depends
 * logistically on temperature breaks that assumption: a variable correlated with
 * temperature can keep a small residual correlation with the failure even after
 * conditioning on temperature, producing a false "X -> failure" link. A logistic
 * likelihood-ratio test asks the right question — does X add information about
 * the failure once the other candidate parents are known? — and drops X if not.
 *
 * Runs after PC. Only edges INTO the outcome are touched; returns the removed ids.
 */
export function refineBinaryOutcomeParents(
  graph: MixedGraph,
  columns: number[][],
  outcome: number,
  alpha: number,
  pValues?: number[][],
): number[] {
  const removed: number[] = [];
  const y = columns[outcome];
  const autoY = lag1Autocorrelation(y);
  let changed = true;
  // Repeat until stable: removing one parent can change the others' tests.
  while (changed) {
    changed = false;
    const parents = graph.neighbors(outcome);
    if (parents.length < 2) break;
    let weakest = -1;
    let weakestP = alpha;
    for (const candidate of parents) {
      const others = parents.filter((x) => x !== candidate).map((x) => columns[x]);
      const ab = autoY * lag1Autocorrelation(columns[candidate]);
      const pValue = logisticLikelihoodRatioPValue(y, others, columns[candidate], (1 - ab) / (1 + ab));
      if (pValues) pValues[candidate][outcome] = pValues[outcome][candidate] = pValue;
      if (pValue > weakestP) {
        weakestP = pValue;
        weakest = candidate;
      }
    }
    if (weakest >= 0) {
      graph.removeEdge(weakest, outcome);
      removed.push(weakest);
      changed = true;
    }
  }
  return removed;
}
