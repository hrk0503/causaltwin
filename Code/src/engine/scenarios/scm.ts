/**
 * @file scm.ts
 * @module engine/scenarios/scm
 *
 * Structural Causal Model (SCM) runtime: the "physical plant" behind every
 * simulated scenario, and the thing the experiment agent can intervene on.
 *
 * WHAT AN SCM IS
 * --------------
 * Each variable X is produced by its own mechanism  X := f_X(parents(X), noise_X).
 * Evaluating every mechanism in topological order yields one observation. A
 * do-intervention replaces one mechanism (or modifies its output) while all other
 * mechanisms stay intact. That replacement is exactly how "correlation" differs
 * from "causation": correlation is read from passive data, causation is what
 * changes when a mechanism is overridden.
 *
 * GROUND TRUTH
 * ------------
 * Because the scenario author writes the mechanisms, the true causal graph is
 * known. The engine never reads it during discovery; it is used ONLY to score
 * how accurate the discovered graph is (see causal/metrics.ts).
 */

import { Rng } from '../core/random';
import type { Dataset, Edge, EventRecord, Intervention, VariableSpec } from '../core/types';

/** Values of all variables at the current time step, keyed by id. */
export type ValueMap = Record<string, number>;

/** Context handed to every mechanism when it computes its value. */
export interface MechanismContext {
  /** Values already computed at this time step (all parents are guaranteed present). */
  v: ValueMap;
  /** Values of the previous time step (for slow, autocorrelated exogenous drivers). */
  prev: ValueMap | null;
  /** Time-step index, 0-based. */
  t: number;
  /** Total number of steps in this run (lets drifts be expressed as a fraction). */
  n: number;
  /** Random stream for this run. */
  rng: Rng;
}

/** One structural equation: the variable's true parents and its mechanism. */
export interface Mechanism {
  /** TRUE causal parents (ids). Used only for ground-truth scoring and validation. */
  parents: string[];
  /** Computes the variable's value from its parents and noise. */
  compute: (ctx: MechanismContext) => number;
}

/** A complete simulated system: metadata, variables and mechanisms. */
export interface Scenario {
  id: string;
  name: string;
  /** One-line pitch shown on the scenario picker. */
  tagline: string;
  /** Paragraph explaining the system and the planted traps (shown in the UI). */
  description: string;
  variables: VariableSpec[];
  mechanisms: Record<string, Mechanism>;
  /** Id of the outcome (failure) variable. */
  outcomeId: string;
  /** Default number of samples to generate. */
  defaultSamples: number;
  /** Ids of variables planted as "correlated but not causal" decoys (for the story). */
  decoys: string[];
  /** Derives a human-readable event log from a generated run. */
  describeEvents?: (columns: Record<string, number[]>) => EventRecord[];
}

/**
 * Returns the variables of a scenario in a valid topological order (parents before
 * children). Throws if the mechanisms contain a cycle — a scenario-authoring bug.
 */
export function topologicalOrder(scenario: Scenario): string[] {
  const ids = scenario.variables.map((v) => v.id);
  const visited = new Set<string>();
  const onStack = new Set<string>();
  const order: string[] = [];
  // Depth-first search; a node is emitted after all of its parents.
  const visit = (id: string) => {
    if (visited.has(id)) return;
    if (onStack.has(id)) throw new Error(`Scenario "${scenario.id}" has a causal cycle at "${id}".`);
    onStack.add(id);
    for (const parent of scenario.mechanisms[id]?.parents ?? []) visit(parent);
    onStack.delete(id);
    visited.add(id);
    order.push(id);
  };
  ids.forEach(visit);
  return order;
}

/** The ground-truth edge list of a scenario (parent -> child for every mechanism). */
export function groundTruthEdges(scenario: Scenario): Edge[] {
  return scenario.variables.flatMap((v) =>
    (scenario.mechanisms[v.id]?.parents ?? []).map((parent) => ({ from: parent, to: v.id })),
  );
}

/** Options for one simulation run. */
export interface SimulateOptions {
  samples: number;
  seed: number;
  /** Interventions applied at every time step (do-operator). */
  interventions?: Intervention[];
}

/**
 * Runs the SCM forward and returns a {@link Dataset}.
 *
 * Interventions are applied right after a variable's natural mechanism runs, so
 * every DOWNSTREAM mechanism sees the intervened value while UPSTREAM variables are
 * untouched — precisely the semantics of Pearl's do-operator.
 */
export function simulate(scenario: Scenario, options: SimulateOptions): Dataset {
  const { samples, seed, interventions = [] } = options;
  const order = topologicalOrder(scenario);
  const rng = new Rng(seed);
  // Index interventions by variable for O(1) lookup inside the hot loop.
  const byVariable = new Map(interventions.map((i) => [i.variableId, i]));
  const specById = new Map(scenario.variables.map((v) => [v.id, v]));
  const series: Record<string, number[]> = Object.fromEntries(order.map((id) => [id, new Array<number>(samples)]));
  let prev: ValueMap | null = null;

  for (let t = 0; t < samples; t++) {
    const v: ValueMap = {};
    for (const id of order) {
      // 1) Natural mechanism.
      let value = scenario.mechanisms[id].compute({ v, prev, t, n: samples, rng });
      // 2) Optional intervention overrides or rescales the natural value.
      const intervention = byVariable.get(id);
      if (intervention) value = applyIntervention(value, intervention);
      // 3) Respect physical bounds (a pump cannot run at negative flow).
      const spec = specById.get(id);
      if (spec?.min !== undefined) value = Math.max(spec.min, value);
      if (spec?.max !== undefined) value = Math.min(spec.max, value);
      v[id] = value;
      series[id][t] = value;
    }
    prev = v;
  }

  return {
    variables: scenario.variables,
    columns: scenario.variables.map((spec) => series[spec.id]),
    events: scenario.describeEvents?.(series) ?? [],
    source: 'simulated',
    scenarioId: scenario.id,
  };
}

/** Applies one intervention to a naturally produced value. */
export function applyIntervention(natural: number, intervention: Intervention): number {
  if (intervention.mode === 'set') return intervention.value ?? natural;
  if (intervention.mode === 'offset') return natural + (intervention.value ?? 0);
  return natural * (1 + (intervention.percent ?? 0) / 100);
}
