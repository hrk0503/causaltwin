/**
 * @file types.ts
 * @module engine/core/types
 *
 * Shared, serialisable data contracts of the CausalTwin engine.
 *
 * Every type here is plain JSON (no classes, no functions, no Maps) so that it can
 * cross a Web Worker boundary, be sent to an API route, be exported in a report,
 * or be handed to an LLM tool call without any conversion. Keep it that way: it is
 * the contract between the engine, the UI and the AI copilot.
 */

/** What role a variable plays in the monitored system. Drives UI and search rules. */
export type VariableKind =
  /** A set-point an operator can change directly (pump speed, replica count...). */
  | 'control'
  /** A measured physical or software signal (temperature, latency...). */
  | 'sensor'
  /** An external condition outside the plant (weather, user traffic...). */
  | 'environment'
  /** A discrete event stream turned into a 0/1 indicator (rush order, deploy...). */
  | 'event'
  /** The failure we are trying to explain and prevent. Exactly one per dataset. */
  | 'outcome';

/** Static description of one variable (column) in a dataset. */
export interface VariableSpec {
  /** Stable machine id, `snake_case`, unique within a dataset. */
  id: string;
  /** Human label shown in the UI. */
  label: string;
  /** Display unit (°C, L/min, %, ...). Empty string when unitless. */
  unit: string;
  kind: VariableKind;
  /** One-sentence explanation shown in tooltips and given to the copilot. */
  description: string;
  /**
   * True when an operator could realistically change this variable on purpose.
   * Only actionable variables are proposed as interventions.
   */
  actionable: boolean;
  /** True for 0/1 variables (events and the failure outcome). */
  binary?: boolean;
  /** Safe operating range; interventions are never proposed outside it. */
  min?: number;
  max?: number;
}

/** A timestamped discrete event (heterogeneous input next to the time series). */
export interface EventRecord {
  /** Sample index at which the event started. */
  t: number;
  /** Event type, matches the id of an `event` variable when one exists. */
  type: string;
  /** Free-text detail for the timeline. */
  detail: string;
}

/**
 * A complete dataset: aligned time series (one column per variable) plus an
 * optional event log. Columns are column-major: `columns[v][t]`.
 */
export interface Dataset {
  variables: VariableSpec[];
  columns: number[][];
  /** Optional event log rendered on the timeline. */
  events: EventRecord[];
  /** Where the data came from. Uploaded data has no simulator for experiments. */
  source: 'simulated' | 'uploaded';
  /** Scenario id when simulated. */
  scenarioId?: string;
}

/** A directed edge `from -> to` between variable ids. */
export interface Edge {
  from: string;
  to: string;
}

/** How sure we are about one discovered edge, and why. */
export type EdgeStatus =
  /** Confirmed by an intervention experiment on the simulator. */
  | 'verified'
  /** Found from observational data only; not (yet) tested by experiment. */
  | 'observational'
  /** Direction could not be decided from data; shown as undirected. */
  | 'undirected';

/** One edge of the discovered causal graph, with its evidence. */
export interface DiscoveredEdge extends Edge {
  status: EdgeStatus;
  /** Share of bootstrap re-runs that found this edge, 0..1. */
  stability: number;
  /** Standardised linear effect strength (signed), from the fitted model. */
  strength: number;
  /** Strongest p-value seen while testing independence (smaller = stronger evidence). */
  pValue: number;
}

/** A single intervention on one variable. */
export interface Intervention {
  variableId: string;
  /**
   * `shift`: multiply the variable's natural value by (1 + percent/100), keeping
   *          its natural variation (a realistic set-point change).
   * `set`:   hold the variable at a fixed value (an idealised do(X = x)).
   * `offset`: add a fixed amount to the natural value (used by root-cause
   *          attribution to "undo" a drift, e.g. +9 L/min of coolant).
   */
  mode: 'shift' | 'set' | 'offset';
  /** Percent change for `shift` mode, e.g. -7 means "reduce by 7%". */
  percent?: number;
  /** Absolute value for `set` mode, or the amount added for `offset` mode. */
  value?: number;
}
