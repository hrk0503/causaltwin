/**
 * @file model.ts
 * @module engine/causal/model
 *
 * The LEARNED digital twin: a structural causal model fitted to data on top of the
 * discovered graph. This is what answers "what if?" for any dataset — including
 * uploaded data where no simulator exists.
 *
 * HOW IT WORKS
 * ------------
 * 1. Fit   — every node with parents gets a regression on exactly its causal
 *            parents: linear (OLS) for continuous signals, logistic for the binary
 *            outcome. Regressing on the parents is a valid back-door adjustment, so
 *            each coefficient is a direct causal effect under the model's assumptions.
 * 2. Abduct — keep every row's residual. Replaying a row through the model with its
 *            own residuals reproduces that row exactly (a counterfactual baseline).
 * 3. Act   — apply interventions: override or rescale a node's value.
 * 4. Predict — push values through the graph in topological order, so the change
 *            reaches every descendant and only descendants. The outcome's
 *            probability is averaged over the chosen rows: that is the predicted risk.
 *
 * LIMITS (also shown in the UI): linear mechanisms, no hidden confounders, and
 * a graph that is right. The experiment agent and bootstrap exist to test that.
 */

import { fitLinear, fitLogistic, sigmoid, type LinearFit, type LogisticFit } from '../core/stats';
import type { Dataset, Edge, Intervention } from '../core/types';
import { applyIntervention } from '../scenarios/scm';

/** The fitted mechanism of one node. */
interface NodeModel {
  /** Column index in the dataset. */
  index: number;
  /** Parent column indices (from the causal graph). */
  parents: number[];
  kind: 'root' | 'linear' | 'logistic';
  linear?: LinearFit;
  logistic?: LogisticFit;
  /** Residual per row (linear nodes only), used for counterfactual replay. */
  residuals?: Float64Array;
}

/** A fitted causal model. Lives in the Web Worker; never serialised to the UI. */
export interface CausalModel {
  dataset: Dataset;
  /** Node evaluation order (parents first). */
  order: number[];
  nodes: NodeModel[];
  outcomeIndex: number;
  /** Lookup from variable id to column index. */
  indexOf: Map<string, number>;
}

/**
 * Topologically sorts nodes of a DAG given as directed edges (Kahn's algorithm).
 * Throws if the edges contain a cycle — the discovery stage guarantees they don't.
 */
export function topologicalSort(size: number, parents: number[][]): number[] {
  const indegree = parents.map((ps) => ps.length);
  const children: number[][] = Array.from({ length: size }, () => []);
  parents.forEach((ps, child) => ps.forEach((p) => children[p].push(child)));
  const queue = indegree.flatMap((d, i) => (d === 0 ? [i] : []));
  const order: number[] = [];
  while (queue.length) {
    const node = queue.shift()!;
    order.push(node);
    for (const c of children[node]) if (--indegree[c] === 0) queue.push(c);
  }
  if (order.length !== size) throw new Error('Causal graph contains a cycle; cannot fit a model.');
  return order;
}

/**
 * Fits a causal model to `dataset` using the directed `edges` as the graph.
 * @param rows Optional row subset to fit on (used for bootstrap refits).
 */
export function fitCausalModel(dataset: Dataset, edges: Edge[], rows?: number[]): CausalModel {
  const p = dataset.variables.length;
  const indexOf = new Map(dataset.variables.map((v, i) => [v.id, i]));
  const parents: number[][] = Array.from({ length: p }, () => []);
  for (const e of edges) {
    const from = indexOf.get(e.from);
    const to = indexOf.get(e.to);
    if (from === undefined || to === undefined) continue;
    parents[to].push(from);
  }
  // Pick rows (all by default) and materialise the columns we fit on.
  const use = rows ?? Array.from({ length: dataset.columns[0]?.length ?? 0 }, (_, i) => i);
  const col = (i: number) => use.map((r) => dataset.columns[i][r]);
  const outcomeIndex = dataset.variables.findIndex((v) => v.kind === 'outcome');

  const nodes: NodeModel[] = dataset.variables.map((spec, index) => {
    const ps = parents[index];
    if (ps.length === 0) return { index, parents: ps, kind: 'root' };
    const y = col(index);
    const xs = ps.map(col);
    if (index === outcomeIndex && spec.binary) {
      // Binary failure outcome: logistic regression on its causal parents.
      return { index, parents: ps, kind: 'logistic', logistic: fitLogistic(y, xs) };
    }
    const linear = fitLinear(y, xs);
    // Residuals are stored for EVERY dataset row (not only the fit rows), so the
    // model can replay any row of the original data counterfactually.
    const n = dataset.columns[index].length;
    const residuals = new Float64Array(n);
    for (let r = 0; r < n; r++) {
      let pred = linear.intercept;
      ps.forEach((pi, k) => (pred += linear.coefficients[k] * dataset.columns[pi][r]));
      residuals[r] = dataset.columns[index][r] - pred;
    }
    return { index, parents: ps, kind: 'linear', linear, residuals };
  });

  return { dataset, order: topologicalSort(p, parents), nodes, outcomeIndex, indexOf };
}

/** Result of pushing a set of rows through the model under interventions. */
export interface Prediction {
  /** Mean predicted probability of the outcome (0..1). */
  risk: number;
  /** Mean value of every variable under the intervention (same order as variables). */
  means: number[];
}

/**
 * Replays `rows` through the model with `interventions` applied.
 * With no interventions, linear nodes reproduce the observed data exactly.
 */
export function predict(model: CausalModel, rows: number[], interventions: Intervention[] = []): Prediction {
  const { dataset, order, nodes, outcomeIndex } = model;
  const p = dataset.variables.length;
  const byIndex = new Map<number, Intervention>();
  for (const iv of interventions) {
    const idx = model.indexOf.get(iv.variableId);
    if (idx !== undefined) byIndex.set(idx, iv);
  }
  const sums = new Array<number>(p).fill(0);
  let riskSum = 0;
  const values = new Array<number>(p).fill(0);

  for (const r of rows) {
    for (const idx of order) {
      const node = nodes[idx];
      const spec = dataset.variables[idx];
      let value: number;
      if (node.kind === 'root') {
        // Exogenous: take the observed value of this row.
        value = dataset.columns[idx][r];
      } else if (node.kind === 'linear') {
        // Structural equation with this row's own residual (abduction).
        value = node.linear!.intercept + node.residuals![r];
        node.parents.forEach((pi, k) => (value += node.linear!.coefficients[k] * values[pi]));
      } else {
        // Outcome: expected probability rather than a 0/1 draw (lower variance).
        let eta = node.logistic!.intercept;
        node.parents.forEach((pi, k) => (eta += node.logistic!.coefficients[k] * values[pi]));
        value = sigmoid(eta);
      }
      const iv = byIndex.get(idx);
      if (iv) value = applyIntervention(value, iv);
      // Keep interventions inside the variable's physical range.
      if (spec.min !== undefined) value = Math.max(spec.min, value);
      if (spec.max !== undefined) value = Math.min(spec.max, value);
      values[idx] = value;
      sums[idx] += value;
    }
    // Outcome without parents (degenerate graph): its observed rate is the risk.
    riskSum += outcomeIndex >= 0 ? values[outcomeIndex] : 0;
  }
  const n = Math.max(1, rows.length);
  return { risk: riskSum / n, means: sums.map((s) => s / n) };
}

/** Returns the set of node indices from which `target` is reachable (its ancestors). */
export function ancestorsOf(model: CausalModel, target: number): Set<number> {
  const result = new Set<number>();
  const stack = [target];
  while (stack.length) {
    const node = stack.pop()!;
    for (const parent of model.nodes[node].parents) {
      if (!result.has(parent)) {
        result.add(parent);
        stack.push(parent);
      }
    }
  }
  return result;
}
