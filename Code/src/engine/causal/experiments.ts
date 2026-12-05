/**
 * @file experiments.ts
 * @module engine/causal/experiments
 *
 * The EXPERIMENT AGENT: an autonomous loop that decides which intervention to run
 * on the digital twin, runs it, reads the result, and updates the causal graph.
 *
 * WHY IT MATTERS
 * --------------
 * Passive data can only show correlation (and a few orientations, via colliders).
 * To know whether changing X changes Y, you must change X. The agent does what a
 * good reliability engineer would do, but in seconds:
 *
 *   observe → form hypotheses → pick the most informative experiment → act →
 *   measure → update beliefs → repeat until the budget is spent or nothing is left
 *   to learn.
 *
 * DESIGN OF ONE EXPERIMENT
 * ------------------------
 * A randomised A/B test on the plant: arm A holds X at its 10th percentile, arm B
 * at its 90th. The twin replays the whole observed period under each arm and the
 * effect is measured on the CURRENT window only, so every experiment answers
 * "what would this change do under today's conditions?" (an effect measured in a
 * healthy past can be zero while the same change matters a lot now). Both arms use the SAME random seed
 * (common random numbers), so every difference between the arms is caused by the
 * intervention and nothing else. Each variable's mean is compared with a Welch
 * z-test; a change counts only if it is both statistically significant AND large
 * enough to matter (an effect-size floor), so a huge sample cannot make a trivial
 * wobble look like a cause.
 *
 * WHAT IT CONCLUDES
 * -----------------
 * - For every edge X - Y left undirected by discovery: Y moved => X -> Y, else Y -> X.
 * - For an edge oriented Y -> X by discovery where Y moved under do(X): the
 *   observational orientation was wrong; the agent flips it and says so.
 * - Whether X has a causal effect on the failure outcome at all (the decoy test).
 *
 * Target selection (cheap version of Hauser & Bühlmann's "OptSingle"): score every
 * actionable, untested variable by how many open questions one experiment on it
 * would settle, and run the highest scorer.
 */

import { compareMeans, correlation, mean, quantile, std } from '../core/stats';
import type { Dataset, Edge, Intervention } from '../core/types';
import { applyMeekRules } from '../discovery/pc';
import type { MixedGraph } from '../discovery/graph';
import { simulate, type Scenario } from '../scenarios/scm';

/** Effect of one experiment on one measured variable. */
export interface MeasuredEffect {
  variableId: string;
  /** Mean under high arm minus mean under low arm. */
  difference: number;
  /** Difference in units of the variable's observational standard deviation. */
  standardizedDifference: number;
  pValue: number;
  /** True when the change is both significant and above the effect-size floor. */
  moved: boolean;
}

/** One completed experiment, as shown in the agent's log. */
export interface ExperimentRecord {
  /** 1-based sequence number in the log. */
  step: number;
  targetId: string;
  /** Plain-language reason the agent chose this experiment. */
  reason: string;
  lowValue: number;
  highValue: number;
  samplesPerArm: number;
  effects: MeasuredEffect[];
  /** Effect on the failure outcome (risk difference high - low). */
  outcomeEffect: MeasuredEffect;
  /** Plain-language findings (what the agent learned). */
  findings: string[];
  /** Edges whose direction this experiment decided. */
  oriented: Edge[];
  /** Edges this experiment flipped versus the observational guess. */
  corrected: Edge[];
}

/** Agent verdict on whether a variable causally affects the outcome. */
export type CausalVerdict = 'causes-failure' | 'no-effect' | 'untested';

/** Output of the experiment agent. */
export interface ExperimentReport {
  experiments: ExperimentRecord[];
  /** Verdict per variable id. */
  verdicts: Record<string, CausalVerdict>;
  /** Keys "from|to" of edges confirmed by experiment. */
  verifiedEdges: string[];
  /** Why the agent stopped. */
  stopReason: string;
}

/** Options for the agent loop. */
export interface ExperimentOptions {
  /** Maximum experiments to run (each is cheap on a twin, costly on a real plant). */
  budget?: number;
  /** Length of each replay (defaults to the dataset length). */
  samplesPerArm?: number;
  /** Fraction of the replay, at its end, on which effects are measured (default 0.25). */
  measureFraction?: number;
  seed?: number;
  /** p-value threshold for "moved". */
  alpha?: number;
  /** Minimum standardised effect for "moved" (fraction of one standard deviation). */
  minEffect?: number;
  /** Minimum absolute change in failure probability for "causes failure". */
  minRiskEffect?: number;
}

/** Edge key used across the engine. */
export const edgeKey = (from: string, to: string) => `${from}|${to}`;

/**
 * Runs the experiment agent. MUTATES `graph` (orients and corrects edges) — pass
 * a clone if the observational graph must be preserved.
 */
export function runExperimentAgent(scenario: Scenario, dataset: Dataset, graph: MixedGraph, options: ExperimentOptions = {}): ExperimentReport {
  const budget = options.budget ?? 6;
  const samplesPerArm = options.samplesPerArm ?? dataset.columns[0].length;
  const measureFrom = Math.floor(samplesPerArm * (1 - (options.measureFraction ?? 0.25)));
  const seed = options.seed ?? 1;
  const alpha = options.alpha ?? 0.001;
  const minEffect = options.minEffect ?? 0.08;
  const minRiskEffect = options.minRiskEffect ?? 0.01;

  const vars = dataset.variables;
  const ids = vars.map((v) => v.id);
  const outcome = vars.findIndex((v) => v.kind === 'outcome');
  // Observational standard deviations and correlations with the outcome.
  const sds = dataset.columns.map((c) => std(c) || 1);
  const corrWithOutcome = dataset.columns.map((c) => (outcome >= 0 ? correlation(c, dataset.columns[outcome]) : 0));

  const tested = new Set<number>();
  const verdicts: Record<string, CausalVerdict> = Object.fromEntries(ids.map((id) => [id, 'untested' as CausalVerdict]));
  const verified = new Set<string>();
  const experiments: ExperimentRecord[] = [];
  let stopReason = 'Budget reached.';

  // Standardised drift of every variable between the first and last windows.
  const n = dataset.columns[0].length;
  const windowRows = Math.max(1, Math.floor(n * (options.measureFraction ?? 0.25)));
  const drift = dataset.columns.map((col, i) => {
    const sd = sds[i] || 1;
    return Math.abs(mean(col.slice(n - windowRows)) - mean(col.slice(0, windowRows))) / sd;
  });

  /** Links added by path repair, re-checked at the end. */
  const repairs: [number, number][] = [];

  for (let step = 1; step <= budget; step++) {
    // ---- 1. Choose the most informative experiment ----------------------
    let best = -1;
    let bestScore = 0;
    let bestReason = '';
    vars.forEach((spec, i) => {
      if (!spec.actionable || i === outcome || tested.has(i)) return;
      const openEdges = graph.neighbors(i).filter((j) => graph.isUndirected(i, j));
      const hasPath = outcome >= 0 && graph.hasDirectedPath(i, outcome);
      const r = Math.abs(corrWithOutcome[i]);
      // Changed: how far the variable moved between the healthy past and now (in
      // standard deviations). "Test what changed" is the first rule of diagnosis.
      const shift = drift[i];
      // Suspect: correlates with failure but the graph shows no causal path. A decoy?
      const suspect = !hasPath && r > 0.15;
      // Candidate fix: on a causal path to failure; worth confirming before recommending.
      const candidate = hasPath;
      const score = 3 * openEdges.length + (suspect ? 4 + 4 * r : 0) + (candidate ? 2 + 4 * r : 0) + 3 * Math.min(shift, 2);
      if (score > bestScore) {
        bestScore = score;
        best = i;
        const label = spec.label;
        const others = openEdges.map((j) => vars[j].label).join(', ');
        if (suspect && openEdges.length > 0) {
          bestReason = `${label} correlates ${r.toFixed(2)} with failures, and whether it drives them hinges on an arrow passive data cannot settle (${label} — ${others}). One experiment answers both questions.`;
        } else if (suspect) {
          bestReason = `${label} correlates ${r.toFixed(2)} with failures, but the learned graph shows no causal path from it to the failure. Testing whether changing it would actually help.`;
        } else if (shift >= 1 && !hasPath) {
          bestReason = `${label} shifted by ${shift.toFixed(1)} standard deviations between the healthy past and now, yet the learned graph shows no path from it to failure. Testing whether that change matters.`;
        } else if (openEdges.length > 0) {
          bestReason = `Passive data cannot tell which way ${label} — ${others} points. One intervention on ${label} settles ${openEdges.length === 1 ? 'it' : 'all of them'}.`;
        } else {
          bestReason = `${label} lies on a causal path to failure (correlation ${r.toFixed(2)}). Confirming the effect by experiment before recommending it as a fix.`;
        }
      }
    });
    if (best < 0 || bestScore < 1) {
      stopReason = 'No experiment left that would teach the twin anything new.';
      break;
    }

    // ---- 2. Run the randomised A/B test on the twin ---------------------
    const target = best;
    tested.add(target);
    const low = quantile(dataset.columns[target], 0.1);
    const high = quantile(dataset.columns[target], 0.9);
    const run = (value: number) =>
      simulate(scenario, {
        samples: samplesPerArm,
        seed: seed + step * 7919, // same seed for both arms: common random numbers
        interventions: [{ variableId: ids[target], mode: 'set', value } satisfies Intervention],
      });
    const armLow = run(low);
    const armHigh = run(high);

    // ---- 3. Measure every variable --------------------------------------
    const effects: MeasuredEffect[] = vars.map((spec, i) => {
      // Compare the arms on the current window only (today's operating conditions).
      const res = compareMeans(armHigh.columns[i].slice(measureFrom), armLow.columns[i].slice(measureFrom));
      const standardizedDifference = res.difference / sds[i];
      const floor = i === outcome ? minRiskEffect / sds[i] : minEffect;
      return {
        variableId: spec.id,
        difference: res.difference,
        standardizedDifference,
        pValue: res.pValue,
        moved: i !== target && res.pValue < alpha && Math.abs(standardizedDifference) >= floor,
      };
    });
    const outcomeEffect = effects[outcome];

    // ---- 4. Update the graph -------------------------------------------
    const oriented: Edge[] = [];
    const corrected: Edge[] = [];
    const findings: string[] = [];
    for (const j of graph.neighbors(target)) {
      const movedJ = effects[j].moved;
      if (graph.isUndirected(target, j)) {
        // Direction decided by whether the neighbour responded to the push.
        const [from, to] = movedJ ? [target, j] : [j, target];
        if (graph.tryOrient(from, to)) {
          oriented.push({ from: ids[from], to: ids[to] });
          if (movedJ) verified.add(edgeKey(ids[from], ids[to]));
          findings.push(
            movedJ
              ? `${vars[j].label} responded, so ${vars[target].label} → ${vars[j].label}.`
              : `${vars[j].label} did not respond, so the arrow is ${vars[j].label} → ${vars[target].label}.`,
          );
        }
      } else if (graph.isDirected(j, target) && movedJ) {
        // Discovery guessed j -> target, but pushing target moved j: flip it.
        graph.orient(target, j);
        corrected.push({ from: ids[target], to: ids[j] });
        verified.add(edgeKey(ids[target], ids[j]));
        findings.push(`Overturned a guess from passive data: it is ${vars[target].label} → ${vars[j].label}, not the reverse.`);
      } else if (graph.isDirected(target, j) && movedJ) {
        verified.add(edgeKey(ids[target], ids[j]));
      }
    }
    applyMeekRules(graph); // propagate the new arrows

    // ---- 5. Refute arrows that the experiment contradicts ------------------
    // If the experiment moved A but B, a supposed effect of A, did not respond,
    // then A -> B is contradicted and the arrow is flipped (the dependence is real;
    // its direction was wrong). Two levels of evidence count as "did not respond":
    //  - exactly zero change: both arms share their random noise (common random
    //    numbers), so any true child of A must differ at least slightly. Zero is
    //    proof, however small A's move was;
    //  - no significant change although A moved strongly (≥ 0.5 SD).
    for (let a = 0; a < ids.length; a++) {
      if (a === target || !effects[a].moved) continue;
      const strong = Math.abs(effects[a].standardizedDifference) >= 0.5;
      for (const b of graph.children(a)) {
        if (b === target || b === outcome || effects[b].moved) continue;
        const exactlyUnchanged = Math.abs(effects[b].difference) <= 1e-12 * (Math.abs(sds[b]) + 1);
        if (!exactlyUnchanged && !(strong && effects[b].pValue >= 0.1)) continue;
        graph.addUndirected(a, b);
        if (graph.tryOrient(b, a)) {
          corrected.push({ from: ids[b], to: ids[a] });
          findings.push(
            `${vars[a].label} moved strongly but ${vars[b].label} did not respond, so ${vars[a].label} cannot be driving it: corrected to ${vars[b].label} → ${vars[a].label}.`,
          );
        } else graph.orient(a, b); // flipping would create a cycle: keep the original arrow
      }
    }

    // ---- 6. Repair missing causal paths ----------------------------------
    // An experiment that moved Y proves the target is an ANCESTOR of Y. If the
    // graph from passive data has no directed path target ~> Y (a weak link was
    // missed), the interventional evidence wins: add target -> Y. Only the most
    // upstream unreachable variables get a new arrow; anything downstream of them
    // becomes reachable through them, which keeps the number of added links small.
    const added: Edge[] = [];
    for (let guard = 0; guard < ids.length; guard++) {
      const missing = effects.map((e, j) => j).filter((j) => j !== target && effects[j].moved && !graph.hasDirectedPath(target, j));
      const heads = missing.filter((j) => !missing.some((k) => k !== j && graph.hasDirectedPath(k, j)) && !graph.hasDirectedPath(j, target));
      if (!heads.length) break;
      for (const j of heads) {
        graph.addUndirected(target, j); // replaces any undirected link between the pair

        graph.orient(target, j);
        added.push({ from: ids[target], to: ids[j] });
        repairs.push([target, j]);
        verified.add(edgeKey(ids[target], ids[j]));
        findings.push(`${vars[j].label} responded, but passive data had no path from ${vars[target].label} to it: added ${vars[target].label} → ${vars[j].label}.`);
      }
    }
    oriented.push(...added);

    // Verdict on the outcome.
    if (outcome >= 0) {
      const causes = outcomeEffect.moved;
      verdicts[ids[target]] = causes ? 'causes-failure' : 'no-effect';
      const pts = (Math.abs(outcomeEffect.difference) * 100).toFixed(1);
      findings.unshift(
        causes
          ? `Changing ${vars[target].label} from ${fmt(low)} to ${withUnit(high, vars[target].unit)} moved failure risk by ${pts} points: a real cause.`
          : `Changing ${vars[target].label} from ${fmt(low)} to ${withUnit(high, vars[target].unit)} left failure risk unchanged (${pts} points, p = ${outcomeEffect.pValue.toFixed(2)}): correlated, not causal.`,
      );
    }

    experiments.push({
      step,
      targetId: ids[target],
      reason: bestReason,
      lowValue: low,
      highValue: high,
      samplesPerArm,
      effects,
      outcomeEffect,
      findings,
      oriented,
      corrected,
    });
  }

  // ---- Tidy up: drop repair links that later evidence made redundant -------
  // A repair X -> Y was needed when no path X ~> Y existed. If later experiments
  // restored such a path, the shortcut is no longer needed and would only blur the
  // graph (an indirect effect drawn as a direct one).
  for (const [x, y] of repairs) {
    if (!graph.isDirected(x, y)) continue;
    graph.removeEdge(x, y);
    if (graph.hasDirectedPath(x, y)) verified.delete(edgeKey(ids[x], ids[y]));
    else {
      graph.addUndirected(x, y);
      graph.orient(x, y);
    }
  }

  return { experiments, verdicts, verifiedEdges: [...verified], stopReason };
}

/**
 * Compact number formatting for log sentences, matching the dashboard's
 * `formatValue` (lib/format.ts): thousands separators ("7,587"), true minus signs.
 */
function fmt(x: number): string {
  const a = Math.abs(x);
  const s = a >= 1000 ? Math.round(x).toLocaleString('en-US') : a >= 10 ? x.toFixed(1) : x.toFixed(2);
  return s.replace('-', '−');
}

/** A value with its unit, as the dashboard writes it: "9,021 rpm" (thin space), "52.7%" (no space before %). */
function withUnit(x: number, unit: string): string {
  return !unit ? fmt(x) : unit === '%' ? `${fmt(x)}%` : `${fmt(x)} ${unit}`;
}
