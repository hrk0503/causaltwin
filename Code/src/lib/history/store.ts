/**
 * @file store.ts
 * @module lib/history/store
 *
 * Run history and activity log, kept in THIS BROWSER ONLY (localStorage).
 *
 * WHY IN THE BROWSER
 * ------------------
 * A company using CausalTwin needs to look back: which runs were made, what each
 * one concluded, what changed between Monday and Friday, who exported what. The
 * engine already runs on the visitor's device and an uploaded CSV never leaves it,
 * so the history follows the same rule: it is stored next to the data, never on a
 * server. Nothing here makes a network request. (A team edition would move this
 * to a database behind sign-in and roles; see the README's enterprise roadmap.)
 *
 * WHAT IS STORED
 * --------------
 * - Runs: a SUMMARY of each analysis (source, failure rate then and now, root cause,
 *   decoys, recommended fix, graph accuracy). Never the raw data: an uploaded file
 *   is not kept, so reopening an upload means choosing the file again.
 * - Activity: one line per action (analysis, upload, report export, link copied,
 *   run reopened, history cleared), exportable as CSV for an audit trail.
 *
 * SAFETY
 * ------
 * localStorage is user-editable, so everything read back is validated with Zod and
 * capped in size; a corrupt or tampered entry is dropped, never rendered. Text is
 * only ever rendered as React text. Exports go through the report module's CSV
 * cell escaping (formula injection guard). Storage errors (quota, private mode)
 * fall back to memory for the session.
 *
 * Pure helpers (summarizeRun, compareRuns, activityCsv, runsCsv) take plain values
 * so they are unit-tested without a browser.
 */

import { z } from 'zod';
import type { AnalysisResult } from '@/engine/analyze';
import { buildReportModel, formatDateLabel, round, toCsv } from '@/lib/report/build';

/** localStorage key (versioned, so a future format can migrate or start fresh). */
export const HISTORY_KEY = 'ct-history-v1';
/** Most runs kept; the oldest are dropped first. */
export const MAX_RUNS = 50;
/** Most activity lines kept; the oldest are dropped first. */
export const MAX_ACTIVITY = 300;
/** Two identical analyses closer together than this are logged once (ms). */
export const REPEAT_WINDOW_MS = 5000;

// ─── Shapes ──────────────────────────────────────────────────────────────────

const Text = (max: number) => z.string().max(max);
const Risk = z.number().min(0).max(1);

const RunSourceSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('scenario'), scenarioId: Text(40), seed: z.number().int().min(1).max(1_000_000) }),
  z.strictObject({ kind: z.literal('upload') }),
]);

const RunSchema = z.strictObject({
  id: Text(40),
  /** When the run finished (epoch ms). */
  at: z.number().int().nonnegative(),
  /** Identity of the run, to avoid duplicates when the same run is opened again. */
  key: Text(240),
  source: RunSourceSchema,
  sourceName: Text(120),
  outcomeLabel: Text(80),
  samples: z.number().int().nonnegative(),
  riskBefore: Risk,
  riskNow: Risk,
  rootCause: Text(80).nullable(),
  rootDriftPercent: z.number().nullable(),
  decoys: z.array(Text(80)).max(6),
  fix: z.strictObject({ label: Text(80), percent: z.number(), predictedRisk: Risk, reachable: z.boolean() }).nullable(),
  /** Share of true links found with the right direction, before and after experiments (simulated data only). */
  accuracyBefore: z.number().min(0).max(1).nullable(),
  accuracyAfter: z.number().min(0).max(1).nullable(),
  experiments: z.number().int().nonnegative(),
  durationMs: z.number().nonnegative(),
});

export type RunSummary = z.infer<typeof RunSchema>;
export type RunSource = z.infer<typeof RunSourceSchema>;

/** The kinds of action the activity log records. */
export const ACTIVITY_KINDS = ['analysis', 'upload', 'report', 'link', 'reopen', 'clear'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

const ActivitySchema = z.strictObject({
  id: Text(40),
  at: z.number().int().nonnegative(),
  kind: z.enum(ACTIVITY_KINDS),
  text: Text(200),
});
export type Activity = z.infer<typeof ActivitySchema>;

export interface HistoryState {
  runs: RunSummary[];
  activity: Activity[];
}

/** Human labels for activity kinds (UI and CSV). */
export const ACTIVITY_LABEL: Record<ActivityKind, string> = {
  analysis: 'Analysis',
  upload: 'Upload',
  report: 'Report exported',
  link: 'Link copied',
  reopen: 'Run reopened',
  clear: 'History cleared',
};

// ─── Pure helpers ────────────────────────────────────────────────────────────

/** A short random id (no crypto needed: ids only tell entries apart). */
function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Clips text to a field's limit, so a long file name can never make an entry invalid. */
const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1)}…`);

/**
 * Turns an analysis into the summary the history keeps.
 *
 * Uses the report builder, so the history says exactly what the dashboard and the
 * exported report say (same root-cause and decoy rules).
 */
export function summarizeRun(result: AnalysisResult, meta: { source: RunSource; sourceName: string; at: Date }): RunSummary {
  const model = buildReportModel(result, { sourceName: meta.sourceName, generatedAt: meta.at, seed: meta.source.kind === 'scenario' ? meta.source.seed : null });
  const root = model.rootCauses[0] ?? null;
  const key =
    meta.source.kind === 'scenario'
      ? `scenario:${meta.source.scenarioId}:${meta.source.seed}`
      : // An upload is identified by what it contains, as far as the summary can tell.
        `upload:${meta.sourceName}:${result.dataset.samples}:${round(result.attribution.currentRisk, 4)}`;
  return {
    id: newId(),
    at: meta.at.getTime(),
    key: clip(key, 240),
    source: meta.source,
    sourceName: clip(meta.sourceName, 120),
    outcomeLabel: clip(model.outcomeLabel, 80),
    samples: result.dataset.samples,
    riskBefore: clamp01(result.attribution.referenceRisk),
    riskNow: clamp01(result.attribution.currentRisk),
    rootCause: root ? clip(root.label, 80) : null,
    rootDriftPercent: root ? round(root.driftPercent, 1) : null,
    decoys: model.decoys.slice(0, 6).map((d) => clip(d.label, 80)),
    fix: model.fix
      ? { label: clip(model.fix.label, 80), percent: round(model.fix.percent, 1), predictedRisk: clamp01(model.fix.predictedRisk), reachable: model.fix.reachable }
      : null,
    accuracyBefore: result.scoreBefore ? clamp01(result.scoreBefore.orientationAccuracy) : null,
    accuracyAfter: result.scoreAfter ? clamp01(result.scoreAfter.orientationAccuracy) : null,
    experiments: model.experimentsRun,
    durationMs: Math.max(0, Math.round(result.stats.durationMs)),
  };
}

function clamp01(x: number): number {
  return Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0;
}

/** Adds a run at the top. The same run (same key) is moved up instead of duplicated. */
export function withRun(state: HistoryState, run: RunSummary): HistoryState {
  const rest = state.runs.filter((r) => r.key !== run.key);
  return { ...state, runs: [run, ...rest].slice(0, MAX_RUNS) };
}

/** Adds an activity line at the top. */
export function withActivity(state: HistoryState, kind: ActivityKind, text: string, at = Date.now()): HistoryState {
  const entry: Activity = { id: newId(), at, kind, text: clip(text, 200) };
  return { ...state, activity: [entry, ...state.activity].slice(0, MAX_ACTIVITY) };
}

/**
 * Reads stored history, keeping only entries that pass validation.
 * Anything malformed (hand-edited, from an old version, or hostile) is dropped.
 */
export function parseStored(raw: string | null): HistoryState {
  if (!raw) return { runs: [], activity: [] };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { runs: [], activity: [] };
  }
  const obj = (data && typeof data === 'object' ? data : {}) as { runs?: unknown; activity?: unknown };
  const list = (v: unknown) => (Array.isArray(v) ? v : []);
  const runs = list(obj.runs)
    .slice(0, MAX_RUNS)
    .flatMap((r) => {
      const p = RunSchema.safeParse(r);
      return p.success ? [p.data] : [];
    });
  const activity = list(obj.activity)
    .slice(0, MAX_ACTIVITY)
    .flatMap((a) => {
      const p = ActivitySchema.safeParse(a);
      return p.success ? [p.data] : [];
    });
  return { runs, activity };
}

/** "26%" style percentage of a 0..1 risk. */
export const pct = (x: number, digits = 0) => `${(x * 100).toFixed(digits)}%`;
/** "+12%" / "−21%" style signed percentage. */
export const signedPct = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(Math.abs(x) < 10 ? 1 : 0)}%`;

/** One row of a two-run comparison. `changed` marks rows whose values differ. */
export interface CompareRow {
  label: string;
  a: string;
  b: string;
  changed: boolean;
}

/** Side-by-side comparison of two runs (A = older, B = newer), in reading order. */
export function compareRuns(a: RunSummary, b: RunSummary): CompareRow[] {
  const row = (label: string, va: string, vb: string): CompareRow => ({ label, a: va, b: vb, changed: va !== vb });
  const fix = (r: RunSummary) => (r.fix ? `${r.fix.label} ${signedPct(r.fix.percent)}` : 'None needed');
  const acc = (r: RunSummary) => (r.accuracyAfter === null ? 'n/a (real data)' : pct(r.accuracyAfter));
  return [
    row('Ran on', formatDateLabel(new Date(a.at)), formatDateLabel(new Date(b.at))),
    row('Data', runLabel(a), runLabel(b)),
    row('Samples', a.samples.toLocaleString('en-US'), b.samples.toLocaleString('en-US')),
    row('Failure rate, healthy past', pct(a.riskBefore, 1), pct(b.riskBefore, 1)),
    row('Failure rate, now', pct(a.riskNow, 1), pct(b.riskNow, 1)),
    row('Root cause', a.rootCause ?? 'None found', b.rootCause ?? 'None found'),
    row('Root cause drift', a.rootDriftPercent === null ? '–' : signedPct(a.rootDriftPercent), b.rootDriftPercent === null ? '–' : signedPct(b.rootDriftPercent)),
    row('Decoys ruled out', a.decoys.join(', ') || 'None', b.decoys.join(', ') || 'None'),
    row('Smallest fix', fix(a), fix(b)),
    row('Predicted risk after fix', a.fix ? pct(a.fix.predictedRisk, 1) : '–', b.fix ? pct(b.fix.predictedRisk, 1) : '–'),
    row('Experiments run', String(a.experiments), String(b.experiments)),
    row('Graph accuracy after experiments', acc(a), acc(b)),
  ];
}

/** "CNC Line 4 · run #11" or "my-file.csv". */
export function runLabel(r: RunSummary): string {
  return r.source.kind === 'scenario' ? `${r.sourceName} · run #${r.source.seed}` : r.sourceName;
}

/** The activity log as CSV (oldest first, like a ledger). */
export function activityCsv(activity: Activity[]): string {
  const rows = [...activity].reverse().map((e) => [new Date(e.at).toISOString(), formatDateLabel(new Date(e.at)), ACTIVITY_LABEL[e.kind], e.text]);
  return toCsv([['timestamp_utc', 'local_time', 'action', 'detail'], ...rows]);
}

/** The run history as CSV (newest first, as shown). */
export function runsCsv(runs: RunSummary[]): string {
  const rows = runs.map((r) => [
    new Date(r.at).toISOString(),
    runLabel(r),
    r.source.kind === 'scenario' ? 'simulated' : 'uploaded',
    r.samples,
    round(r.riskBefore * 100, 2),
    round(r.riskNow * 100, 2),
    r.rootCause ?? '',
    r.rootDriftPercent ?? '',
    r.decoys.join('; '),
    r.fix?.label ?? '',
    r.fix?.percent ?? '',
    r.fix ? round(r.fix.predictedRisk * 100, 2) : '',
    r.accuracyAfter === null ? '' : round(r.accuracyAfter * 100, 1),
  ]);
  return toCsv([
    [
      'finished_utc',
      'run',
      'data',
      'samples',
      'failure_rate_past_pct',
      'failure_rate_now_pct',
      'root_cause',
      'root_cause_drift_pct',
      'decoys',
      'fix_variable',
      'fix_change_pct',
      'predicted_risk_after_fix_pct',
      'graph_accuracy_pct',
    ],
    ...rows,
  ]);
}

// ─── The browser store (useSyncExternalStore) ────────────────────────────────

const EMPTY: HistoryState = { runs: [], activity: [] };
let state: HistoryState | null = null;
const listeners = new Set<() => void>();

/** Loads once from localStorage (client only). */
function current(): HistoryState {
  if (state) return state;
  try {
    state = parseStored(window.localStorage.getItem(HISTORY_KEY));
  } catch {
    state = { runs: [], activity: [] }; // storage blocked: keep history for this session only
  }
  return state;
}

/** Saves and notifies. A failed write (quota, private mode) keeps the in-memory copy. */
function commit(next: HistoryState) {
  state = next;
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    /* in memory only for this session */
  }
  for (const l of listeners) l();
}

export const historyStore = {
  /** For useSyncExternalStore: re-reads when another tab changes the history too. */
  subscribe(onChange: () => void): () => void {
    listeners.add(onChange);
    const onStorage = (e: StorageEvent) => {
      if (e.key !== HISTORY_KEY) return;
      state = parseStored(e.newValue);
      onChange();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(onChange);
      window.removeEventListener('storage', onStorage);
    };
  },
  getSnapshot: (): HistoryState => current(),
  getServerSnapshot: (): HistoryState => EMPTY,

  /** Records a finished analysis (and its activity line). */
  addRun(run: RunSummary) {
    const text = `${runLabel(run)}: ${run.rootCause ? `root cause ${run.rootCause}` : 'no root cause found'}, failure rate ${pct(run.riskNow, 1)}`;
    const now = current();
    // The same analysis finishing twice within a few seconds (a double click, or
    // React's development double-mount) is one event, not two: log it once.
    const last = now.activity[0];
    const repeat = last?.kind === 'analysis' && last.text === text && run.at - last.at < REPEAT_WINDOW_MS;
    const withNewRun = withRun(now, run);
    commit(repeat ? withNewRun : withActivity(withNewRun, 'analysis', text, run.at));
  },
  /** Records one action in the activity log. */
  log(kind: ActivityKind, text: string) {
    commit(withActivity(current(), kind, text));
  },
  /** Deletes all runs and activity, leaving one line that says so. */
  clear() {
    commit(withActivity({ runs: [], activity: [] }, 'clear', 'Run history and activity log cleared'));
  },
};
