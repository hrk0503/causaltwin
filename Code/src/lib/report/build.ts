/**
 * @file build.ts
 * @module lib/report/build
 *
 * Pure builders behind "Report" (components/twin/ReportDialog.tsx). They turn
 * one finished {@link AnalysisResult} into the files a user can download:
 *
 *   buildReportModel   one structured summary of the diagnosis (the single source
 *                      for the printable PDF page, the Markdown and the CSVs)
 *   variablesCsv       Excel-friendly table of every variable and its role
 *   linksCsv           Excel-friendly table of every causal link found
 *   reportMarkdown     a summary to paste into a ticket or a wiki page
 *   reportJson         the full machine-readable diagnosis
 *   reportFilename     a safe, descriptive file name
 *
 * RULES
 * -----
 *   - Never invent a number: every figure comes from the result (or is left out).
 *   - No DOM, no I/O, no clock reads (the date comes in through `meta`), so every
 *     builder is deterministic and unit-tested in __tests__/build.test.ts.
 *   - CSV is hardened against spreadsheet formula injection (see `csvCell`):
 *     variable names in uploaded data are user input and end up in Excel.
 */

import type { AnalysisResult } from '@/engine/analyze';
import type { CausalVerdict } from '@/engine/causal/experiments';
import type { EdgeStatus, VariableKind } from '@/engine/core/types';
import { formatCount, formatPoints, formatRisk, formatSignedPercent, formatValue } from '@/lib/format';

// ---------------------------------------------------------------------------
// Inputs and the report model
// ---------------------------------------------------------------------------

/** Facts about the report that are not inside the result itself. */
export interface ReportMeta {
  /** Human name of the data source ("CNC Line 4", or the uploaded file name). */
  sourceName: string;
  /** When the report is generated (passed in, so builders stay pure). */
  generatedAt: Date;
  /** Random seed of the run, when known (simulated scenarios). */
  seed?: number | null;
}

/** The part a variable plays in this diagnosis. */
export type VariableRole = 'root cause' | 'cause' | 'decoy' | 'outcome' | 'other';

/** One row of the variables table. Raw numbers; formatting happens per output. */
export interface VariableRow {
  id: string;
  name: string;
  unit: string;
  kind: VariableKind;
  role: VariableRole;
  /** Pearson correlation with the failure flag (−1..1). */
  correlation: number;
  /** Percent change of the mean, now vs the healthy past (null when not measured). */
  driftPercent: number | null;
  /** Risk removed if this variable alone went back to normal, in percentage points (null when not measured). */
  contributionPoints: number | null;
  verdict: CausalVerdict;
  testedByExperiment: boolean;
  /** Change in failure risk between the experiment's high and low arm, in percentage points. */
  experimentEffectPoints: number | null;
}

/** One causal link of the final graph. */
export interface LinkRow {
  fromId: string;
  toId: string;
  from: string;
  to: string;
  status: EdgeStatus;
  /** Share of bootstrap re-runs that found the link, 0..1. */
  stability: number;
  /** Standardised effect strength from the fitted model (signed). */
  strength: number;
  confirmedByExperiment: boolean;
}

/** A root cause: a variable whose drift explains part of the rise in failures. */
export interface RootCause {
  id: string;
  label: string;
  unit: string;
  driftPercent: number;
  referenceMean: number;
  currentMean: number;
  /** Risk removed if it alone went back to normal (0..1). */
  contribution: number;
}

/** A decoy: correlated with failure, yet an experiment showed it changes nothing. */
export interface Decoy {
  id: string;
  label: string;
  correlation: number;
  /** One sentence of experiment evidence, or null when no experiment record exists. */
  evidence: string | null;
}

/** A headline figure for the KPI table. */
export interface Kpi {
  label: string;
  value: string;
  detail: string;
}

/** Everything a report shows, in one structure. */
export interface ReportModel {
  title: string;
  sourceName: string;
  sourceKind: 'simulated' | 'uploaded';
  seed: number | null;
  generatedAtIso: string;
  /** "5 Dec 2026, 14:03" (the viewer's locale-independent English format). */
  generatedLabel: string;
  samples: number;
  outcomeLabel: string;
  headline: string;
  summary: string;
  kpis: Kpi[];
  rootCauses: RootCause[];
  decoys: Decoy[];
  fix: {
    label: string;
    percent: number;
    reachable: boolean;
    baselineRisk: number;
    predictedRisk: number;
    riskLow: number;
    riskHigh: number;
    targetRisk: number;
  } | null;
  check: { observedRisk: number; predictedRisk: number; actualRisk: number } | null;
  variables: VariableRow[];
  links: LinkRow[];
  experimentsRun: number;
  assumptions: string[];
  caveats: string[];
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** Rounds to `digits` decimals and turns −0 into 0 (cleaner CSV cells). */
export const round = (x: number, digits: number) => {
  const r = Number(x.toFixed(digits));
  return Object.is(r, -0) ? 0 : r;
};

/** A signed number for reading (not for CSV): rounded, with a true minus sign. "−0.25". */
export const readableNumber = (x: number, digits: number) => String(round(x, digits)).replace('-', '−');

/** A correlation with at least this magnitude counts as "moves with failures" (same rule as the dashboard). */
const DECOY_MIN_CORRELATION = 0.2;
/** Contributions below this (0.2 points) are noise and are not listed as root causes (same rule as the Why panel). */
const MIN_CONTRIBUTION = 0.002;
/** A second root cause must explain at least this fraction of what the top cause explains. */
const ROOT_MIN_SHARE = 0.1;

/** "5 Dec 2026, 14:03" in the local time zone, without depending on the viewer's locale. */
export function formatDateLabel(d: Date): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "2026-12-05" in the local time zone. */
export function isoDay(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Plain-language name of an edge's evidence. */
export function linkEvidence(status: EdgeStatus): string {
  return status === 'verified' ? 'confirmed by experiment' : status === 'observational' ? 'from observational data' : 'direction undecided';
}

// ---------------------------------------------------------------------------
// The model
// ---------------------------------------------------------------------------

/** Builds the structured report from a finished analysis. */
export function buildReportModel(result: AnalysisResult, meta: ReportMeta): ReportModel {
  /** Display label of a variable id (falls back to the id). */
  const label = (id: string) => result.variables.find((v) => v.id === id)?.label ?? id;
  const unitOf = (id: string) => result.variables.find((v) => v.id === id)?.unit ?? '';
  const a = result.attribution;
  const experiments = result.experiments?.experiments ?? [];
  /** The LAST experiment run on a variable (later experiments refine earlier ones). */
  const experimentOn = (id: string) => [...experiments].reverse().find((e) => e.targetId === id);

  // Root causes: causal drifters that explain a real share of the rise, largest first.
  // "Real share" = at least ROOT_MIN_SHARE of the largest cause's contribution, so the
  // report names what the dashboard names. (Found 5 Dec by the QA pass: a cause worth
  // 0.2 points of a 13-point rise was listed as a second root cause in the PDF.)
  const topContribution = Math.max(0, ...a.contributions.filter((c) => c.causal).map((c) => c.contribution));
  const rootCauses: RootCause[] = a.contributions
    .filter((c) => c.causal && c.contribution > MIN_CONTRIBUTION && c.contribution >= ROOT_MIN_SHARE * topContribution)
    .map((c) => ({
      id: c.variableId,
      label: label(c.variableId),
      unit: unitOf(c.variableId),
      driftPercent: c.driftPercent,
      referenceMean: c.referenceMean,
      currentMean: c.currentMean,
      contribution: c.contribution,
    }));
  // The single top root cause, exactly as the dashboard's headline picks it.
  const primaryRoot = a.contributions.find((c) => c.causal && c.contribution > 0)?.variableId ?? null;

  // Decoys: move with failures, but an experiment showed changing them does nothing.
  const decoyVars = result.variables.filter((v) => v.id !== result.outcomeId && v.verdict === 'no-effect' && Math.abs(v.correlationWithOutcome) >= DECOY_MIN_CORRELATION);
  const decoys: Decoy[] = decoyVars.map((v) => {
    const e = experimentOn(v.id);
    const evidence = e
      ? `Held at ${formatValue(e.lowValue, v.unit)} vs ${formatValue(e.highValue, v.unit)} (${formatCount(e.samplesPerArm)} samples per run): failure risk ${
          e.outcomeEffect.moved ? `changed by ${formatPoints(e.outcomeEffect.difference)}` : `unchanged (${formatPoints(e.outcomeEffect.difference)})`
        }, p = ${e.outcomeEffect.pValue < 0.001 ? '< 0.001' : e.outcomeEffect.pValue.toFixed(3)}.`
      : null;
    return { id: v.id, label: v.label, correlation: v.correlationWithOutcome, evidence };
  });
  const decoyIds = new Set(decoyVars.map((v) => v.id));

  // The recommended fix: the smallest change that reaches the target, else the best partial one.
  const rec = result.recommendation;
  const best = rec.fixes.find((f) => f.reachable) ?? rec.fixes[0];
  const fix = best
    ? {
        label: label(best.variableId),
        percent: best.percent,
        reachable: best.reachable,
        baselineRisk: rec.baselineRisk,
        predictedRisk: best.predictedRisk,
        riskLow: best.riskLow,
        riskHigh: best.riskHigh,
        targetRisk: rec.targetRisk,
      }
    : null;
  const check = result.predictionCheck
    ? { observedRisk: result.predictionCheck.observedRisk, predictedRisk: result.predictionCheck.predictedRisk, actualRisk: result.predictionCheck.actualRisk }
    : null;

  // Every variable, with its role and the evidence behind it.
  const variables: VariableRow[] = result.variables.map((v) => {
    const c = a.contributions.find((x) => x.variableId === v.id);
    const e = experimentOn(v.id);
    const role: VariableRole =
      v.id === result.outcomeId
        ? 'outcome'
        : v.id === primaryRoot
          ? 'root cause'
          : decoyIds.has(v.id)
            ? 'decoy'
            : v.causalPathToOutcome || v.verdict === 'causes-failure'
              ? 'cause'
              : 'other';
    return {
      id: v.id,
      name: v.label,
      unit: v.unit,
      kind: v.kind,
      role,
      correlation: v.correlationWithOutcome,
      driftPercent: c ? c.driftPercent : null,
      contributionPoints: c ? (c.causal ? c.contribution * 100 : 0) : null,
      verdict: v.verdict,
      testedByExperiment: !!e,
      experimentEffectPoints: e ? e.outcomeEffect.difference * 100 : null,
    };
  });

  // The final causal graph (after experiments), strongest evidence first.
  const statusRank: Record<EdgeStatus, number> = { verified: 0, observational: 1, undirected: 2 };
  const links: LinkRow[] = [...result.graph]
    .sort((x, y) => statusRank[x.status] - statusRank[y.status] || y.stability - x.stability)
    .map((e) => ({
      fromId: e.from,
      toId: e.to,
      from: label(e.from),
      to: label(e.to),
      status: e.status,
      stability: e.stability,
      strength: e.strength,
      confirmedByExperiment: e.status === 'verified',
    }));

  // Headline figures, each with the one fact that explains it.
  const kpis: Kpi[] = [{ label: 'Failure rate now', value: formatRisk(a.currentRisk), detail: `up from ${formatRisk(a.referenceRisk)} in the healthy past` }];
  if (rootCauses[0]) kpis.push({ label: 'Root cause', value: rootCauses[0].label, detail: `drifted ${formatSignedPercent(rootCauses[0].driftPercent)}` });
  if (fix)
    kpis.push({
      label: 'Smallest fix',
      value: `${fix.label} ${formatSignedPercent(fix.percent)}`,
      detail: `predicted risk ${formatRisk(fix.predictedRisk)} (90%: ${formatRisk(fix.riskLow)}–${formatRisk(fix.riskHigh)})`,
    });
  if (check) kpis.push({ label: 'Prediction check', value: formatRisk(check.actualRisk), detail: `measured on a replay; the twin predicted ${formatRisk(check.predictedRisk)}` });
  kpis.push({ label: 'Samples analysed', value: formatCount(result.dataset.samples), detail: result.dataset.source === 'simulated' ? 'simulated system' : 'uploaded data' });
  kpis.push({
    label: 'Causal links',
    value: formatCount(links.length),
    detail: `${formatCount(links.filter((l) => l.confirmedByExperiment).length)} confirmed by ${formatCount(experiments.length)} experiment${experiments.length === 1 ? '' : 's'}`,
  });
  if (result.scoreAfter)
    kpis.push({
      label: 'Accuracy vs ground truth',
      value: `${result.scoreAfter.truePositives} of ${result.scoreAfter.trueEdgeCount}`,
      detail: `true links found; ${result.scoreAfter.falsePositives} false, ${result.scoreAfter.undirected} undirected`,
    });

  const outcomeLabel = label(result.outcomeId);
  return {
    title: `Failure diagnosis: ${meta.sourceName}`,
    sourceName: meta.sourceName,
    sourceKind: result.dataset.source,
    seed: meta.seed ?? null,
    generatedAtIso: meta.generatedAt.toISOString(),
    generatedLabel: formatDateLabel(meta.generatedAt),
    samples: result.dataset.samples,
    outcomeLabel,
    headline: result.narrative.headline,
    summary: result.narrative.summary,
    kpis,
    rootCauses,
    decoys,
    fix,
    check,
    variables,
    links,
    experimentsRun: experiments.length,
    assumptions: result.assumptions,
    caveats: result.narrative.caveats,
  };
}

// ---------------------------------------------------------------------------
// CSV (Excel-friendly)
// ---------------------------------------------------------------------------

/** A CSV cell value before escaping. null/undefined become an empty cell. */
export type CsvValue = string | number | boolean | null | undefined;

/** UTF-8 byte-order mark: tells Excel the file is UTF-8 (so "°C" and "−" survive). */
export const BOM = '﻿';

/**
 * Escapes one CSV cell.
 *   - Formula injection: a TEXT cell starting with = + - @ (or a tab / carriage
 *     return) would run as a formula in Excel or Sheets, so it gets a leading
 *     single quote, which makes the spreadsheet treat it as text (OWASP advice).
 *     Real numbers are left alone: −12.5 must stay a number.
 *   - Quoting (RFC 4180): a cell containing a comma, a quote or a line break is
 *     wrapped in double quotes, with inner quotes doubled.
 */
export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  let s = value;
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Joins rows into CSV text: CRLF line endings (what Excel writes), BOM first. */
export function toCsv(rows: CsvValue[][]): string {
  return BOM + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** The variables table: one row per variable, with its role and the evidence. */
export function variablesCsv(model: ReportModel): string {
  const header = [
    'Variable ID',
    'Name',
    'Unit',
    'Kind',
    'Role',
    'Correlation with failure',
    'Drift (%)',
    'Contribution to risk rise (pts)',
    'Experiment verdict',
    'Tested by experiment',
    'Experiment effect on failure (pts)',
  ];
  const rows = model.variables.map((v) => [
    v.id,
    v.name,
    v.unit,
    v.kind,
    v.role,
    round(v.correlation, 3),
    v.driftPercent === null ? null : round(v.driftPercent, 1),
    v.contributionPoints === null ? null : round(v.contributionPoints, 2),
    v.verdict,
    v.testedByExperiment,
    v.experimentEffectPoints === null ? null : round(v.experimentEffectPoints, 2),
  ]);
  return toCsv([header, ...rows]);
}

/** The causal links table: one row per link of the final graph. */
export function linksCsv(model: ReportModel): string {
  const header = ['From', 'To', 'From ID', 'To ID', 'Evidence', 'Stability (% of bootstrap runs)', 'Strength (standardised)', 'Confirmed by experiment'];
  const rows = model.links.map((l) => [l.from, l.to, l.fromId, l.toId, linkEvidence(l.status), round(l.stability * 100, 0), round(l.strength, 3), l.confirmedByExperiment]);
  return toCsv([header, ...rows]);
}

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------

/**
 * Makes text safe to drop into Markdown: escapes the characters that would
 * start emphasis, links, HTML or a table cell break, and flattens line breaks
 * (variable names in uploaded data are user input).
 */
export function mdText(s: string): string {
  return s
    .replace(/[\r\n]+/g, ' ')
    .replace(/([\\`*_[\]<>|#])/g, '\\$1')
    .trim();
}

/** A Markdown table from a header row and body rows (cells escaped). */
function mdTable(header: string[], rows: string[][]): string[] {
  const line = (cells: string[]) => `| ${cells.map(mdText).join(' | ')} |`;
  return [line(header), `| ${header.map(() => '---').join(' | ')} |`, ...rows.map(line)];
}

/** The ticket/wiki summary. */
export function reportMarkdown(model: ReportModel): string {
  const out: string[] = [];
  out.push(`# ${mdText(model.title)}`, '');
  const facts = [
    `**Data:** ${mdText(model.sourceName)} (${model.sourceKind}, ${formatCount(model.samples)} samples)`,
    model.seed !== null ? `**Run:** seed ${model.seed}` : null,
    `**Generated:** ${model.generatedLabel}`,
  ].filter(Boolean);
  out.push(facts.join(' · '), '');
  out.push(`> **${mdText(model.headline)}**`, '', mdText(model.summary), '');

  out.push(
    '## Key figures',
    '',
    ...mdTable(
      ['Measure', 'Value', 'Detail'],
      model.kpis.map((k) => [k.label, k.value, k.detail]),
    ),
    '',
  );

  out.push('## Root causes', '');
  if (model.rootCauses.length)
    for (const r of model.rootCauses)
      out.push(
        `- **${mdText(r.label)}** drifted ${formatSignedPercent(r.driftPercent)} (${mdText(formatValue(r.referenceMean, r.unit))} → ${mdText(formatValue(r.currentMean, r.unit))}); returning it to normal removes ${formatPoints(-r.contribution).replace('−', '')} of failure risk.`,
      );
  else out.push('- No single variable explains the rise in failures.');
  out.push('');

  if (model.decoys.length) {
    out.push('## Decoys refuted by experiment', '');
    for (const d of model.decoys)
      out.push(
        `- **${mdText(d.label)}** moves with failures (correlation ${readableNumber(d.correlation, 2)}), yet it is not a cause. ${d.evidence ? mdText(d.evidence) : ''}`.trimEnd(),
      );
    out.push('');
  }

  out.push('## Recommended fix', '');
  if (model.fix) {
    out.push(
      `- Change **${mdText(model.fix.label)}** by ${formatSignedPercent(model.fix.percent)}: predicted failure risk ${formatRisk(model.fix.predictedRisk)} (90% interval ${formatRisk(model.fix.riskLow)}–${formatRisk(model.fix.riskHigh)}), from ${formatRisk(model.fix.baselineRisk)} today; target ${formatRisk(model.fix.targetRisk)}.${model.fix.reachable ? '' : ' This change helps but cannot reach the target alone.'}`,
    );
    if (model.check)
      out.push(
        `- Replay check: applying it on the simulator gave ${formatRisk(model.check.actualRisk)} (the twin predicted ${formatRisk(model.check.predictedRisk)}; without the fix ${formatRisk(model.check.observedRisk)}).`,
      );
  } else out.push('- None of the levers you control has a causal path to failure in this data.');
  out.push('');

  out.push(
    '## Causal links',
    '',
    ...mdTable(
      ['From', 'To', 'Evidence', 'Stability'],
      model.links.map((l) => [l.from, l.to, linkEvidence(l.status), `${Math.round(l.stability * 100)}%`]),
    ),
    '',
  );

  out.push('## Assumptions and limits', '');
  for (const s of [...model.assumptions, ...model.caveats]) out.push(`- ${mdText(s)}`);
  out.push('', '---', '', '_Generated by CausalTwin. The analysis ran on this device._', '');
  return out.join('\n');
}

// ---------------------------------------------------------------------------
// JSON and file names
// ---------------------------------------------------------------------------

/** The full machine-readable diagnosis (the same JSON the Report button always produced). */
export function reportJson(result: AnalysisResult): string {
  return JSON.stringify(result, null, 2);
}

/** Lower-case, dash-separated, ASCII-only slug; never empty. */
export function slugify(s: string, max = 40): string {
  const slug = s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // strip accents left over by NFKD
    .toLowerCase()
    .replace(/\.[a-z0-9]{1,5}$/, '') // drop a file extension ("line4.csv" → "line4")
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, max)
    .replace(/^-+|-+$/g, '');
  return slug || 'data';
}

/**
 * "causaltwin-cnc-line-4-seed11-2026-12-05-variables.csv". Only [a-z0-9.-], so it
 * is safe on every file system and needs no escaping in a download attribute.
 */
export function reportFilename(meta: ReportMeta, ext: 'pdf' | 'csv' | 'json' | 'md', part?: string): string {
  const seed = meta.seed !== null && meta.seed !== undefined && Number.isInteger(meta.seed) ? `-seed${meta.seed}` : '';
  const suffix = part ? `-${slugify(part, 20)}` : '';
  return `causaltwin-${slugify(meta.sourceName)}${seed}-${isoDay(meta.generatedAt)}${suffix}.${ext}`;
}

/** "3.2 KB" for a size hint. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
