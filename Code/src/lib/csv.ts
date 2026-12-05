/**
 * @file csv.ts
 * @module lib/csv
 *
 * Turns a user's CSV file into an engine {@link Dataset}, entirely in the browser.
 *
 * SECURITY / ROBUSTNESS
 * ---------------------
 * - The file never leaves the device: parsing happens here, analysis in the worker.
 * - Hard limits (size, rows, columns) are enforced before any heavy work, so a
 *   hostile or accidental huge file cannot freeze the tab.
 * - Header text is only ever rendered as React text (escaped), never as HTML.
 * - Values are parsed with Number(). A column counts as numeric when at least
 *   MIN_NUMERIC_SHARE of its filled cells are numbers: the odd text cell in it
 *   ("error", "N/A") becomes a gap, and the user is told how many. A column that
 *   is mostly text or dates is skipped, with a visible reason. (Until 5 Dec one
 *   text cell dropped the whole column, which could hide the real root cause;
 *   found by the QA pass.)
 */

import type { Dataset, VariableKind, VariableSpec } from '@/engine/core/types';

export const CSV_LIMITS = { maxBytes: 5 * 1024 * 1024, maxRows: 50_000, minRows: 200, maxColumns: 40 } as const;

/** A column is numeric when at least this share of its filled cells are numbers. */
export const MIN_NUMERIC_SHARE = 0.5;

/** One numeric column found in the file. */
export interface CsvColumn {
  /** Stable, unique, URL-safe id derived from the header. */
  id: string;
  /** Original header text (trimmed, length-capped). */
  label: string;
  values: number[];
  /** True when every value is 0 or 1 (a candidate failure outcome). */
  binary: boolean;
  min: number;
  max: number;
}

export interface ParsedCsv {
  columns: CsvColumn[];
  rows: number;
  /** Columns that were ignored, with the reason (shown to the user). */
  skipped: { label: string; reason: string }[];
  /** Rows dropped because a numeric column had a missing value. */
  droppedRows: number;
  /** Numeric columns that had some text cells, which were treated as gaps. */
  textAsGaps: { label: string; cells: number }[];
}

/** Splits one CSV line, honouring double-quoted fields and "" escapes. */
function splitLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      out.push(field);
      field = '';
    } else field += ch;
  }
  out.push(field);
  return out.map((f) => f.trim());
}

/** Builds a unique snake_case id from a header. */
function toId(label: string, taken: Set<string>): string {
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'column';
  let id = base;
  for (let k = 2; taken.has(id); k++) id = `${base}_${k}`;
  taken.add(id);
  return id;
}

/**
 * Parses CSV text into numeric columns.
 * @throws Error with a user-facing message when the file cannot be used at all.
 */
export function parseCsv(text: string): ParsedCsv {
  const clean = text.replace(/^﻿/, ''); // strip a UTF-8 byte-order mark
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) throw new Error('The file has no data rows.');
  if (lines.length - 1 > CSV_LIMITS.maxRows) throw new Error(`The file has more than ${CSV_LIMITS.maxRows.toLocaleString('en-US')} rows.`);

  // Delimiter: whichever of , ; or tab splits the header into the most fields.
  const delimiter = [',', ';', '\t'].reduce((best, d) => (splitLine(lines[0], d).length > splitLine(lines[0], best).length ? d : best), ',');
  const headers = splitLine(lines[0], delimiter).map((h, i) => h.slice(0, 60) || `Column ${i + 1}`);
  if (headers.length > CSV_LIMITS.maxColumns + 5) throw new Error(`The file has more than ${CSV_LIMITS.maxColumns} columns.`);

  // Parse every cell once; NaN marks a missing or non-numeric value.
  const raw: number[][] = headers.map(() => []);
  const nonEmpty = headers.map(() => 0);
  const nonNumeric = headers.map(() => 0);
  for (let r = 1; r < lines.length; r++) {
    const cells = splitLine(lines[r], delimiter);
    for (let c = 0; c < headers.length; c++) {
      const cell = cells[c] ?? '';
      if (cell === '') {
        raw[c].push(NaN);
        continue;
      }
      nonEmpty[c]++;
      const x = Number(cell);
      if (!Number.isFinite(x)) nonNumeric[c]++;
      raw[c].push(Number.isFinite(x) ? x : NaN);
    }
  }

  // Keep columns that are numeric and not constant.
  // (Reasons are shown after the column name, so they carry no brackets of their own.)
  const skipped: ParsedCsv['skipped'] = [];
  const textAsGaps: ParsedCsv['textAsGaps'] = [];
  const keep: number[] = [];
  headers.forEach((h, c) => {
    if (nonEmpty[c] === 0) skipped.push({ label: h, reason: 'empty' });
    else if (nonEmpty[c] - nonNumeric[c] < MIN_NUMERIC_SHARE * nonEmpty[c]) skipped.push({ label: h, reason: 'mostly text or dates, not numbers' });
    else {
      keep.push(c);
      if (nonNumeric[c] > 0) textAsGaps.push({ label: h, cells: nonNumeric[c] });
    }
  });
  if (keep.length < 2) throw new Error('Need at least two numeric columns (signals plus a 0/1 failure column).');

  // Drop rows with any missing value in a kept column (complete-case analysis).
  const rowsOk: number[] = [];
  for (let r = 0; r < lines.length - 1; r++) if (keep.every((c) => !Number.isNaN(raw[c][r]))) rowsOk.push(r);
  if (rowsOk.length < CSV_LIMITS.minRows) throw new Error(`Need at least ${CSV_LIMITS.minRows} complete rows; found ${rowsOk.length}.`);

  // Pre-filled with Object.prototype's own names, so a column called "constructor"
  // (or "toString", "hasOwnProperty"…) gets a safe id like "constructor_2". Ids are
  // used as keys of plain objects; an inherited name would read a function, not a
  // number (security review, 5 Dec: "constructor" crashed the Fix panel).
  const taken = new Set<string>(Object.getOwnPropertyNames(Object.prototype));
  const columns: CsvColumn[] = [];
  for (const c of keep) {
    const values = rowsOk.map((r) => raw[c][r]);
    let min = Infinity;
    let max = -Infinity;
    for (const v of values) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
    if (max - min < 1e-12) {
      skipped.push({ label: headers[c], reason: 'constant, never changes' });
      continue;
    }
    columns.push({ id: toId(headers[c], taken), label: headers[c], values, binary: values.every((v) => v === 0 || v === 1), min, max });
  }
  if (columns.length > CSV_LIMITS.maxColumns) throw new Error(`Use at most ${CSV_LIMITS.maxColumns} numeric columns.`);
  return { columns, rows: rowsOk.length, skipped, droppedRows: lines.length - 1 - rowsOk.length, textAsGaps };
}

/** User choices made in the upload dialog. */
export interface CsvRoles {
  outcomeId: string;
  /** Columns the operator can change (eligible for fixes). */
  actionable: Set<string>;
  /** Columns that nothing else can cause (weather, calendar, external load). */
  exogenous: Set<string>;
}

/**
 * Assembles the engine dataset. Each variable's allowed range is its observed range
 * widened by 10%: fixes are never extrapolated far beyond what the data has seen.
 */
/**
 * Splits a unit off the end of a column header: "Fan speed (%)" → label "Fan speed",
 * unit "%"; "Load [kW]" → "Load", "kW". Without this the unit ended up inside
 * sentences ("fan speed (%) is falling") and made labels too long for the graph's
 * node boxes (found 5 Dec by the QA pass).
 */
export function splitUnit(header: string): { label: string; unit: string } {
  const m = /^(.*\S)\s*[([]\s*([^()[\]]{1,12}?)\s*[)\]]$/.exec(header.trim());
  return m ? { label: m[1], unit: m[2] } : { label: header, unit: '' };
}

export function toDataset(parsed: ParsedCsv, roles: CsvRoles): Dataset {
  const variables: VariableSpec[] = parsed.columns.map((col) => {
    const kind: VariableKind = col.id === roles.outcomeId ? 'outcome' : roles.exogenous.has(col.id) ? 'environment' : roles.actionable.has(col.id) ? 'control' : 'sensor';
    const pad = (col.max - col.min) * 0.1;
    const { label, unit } = splitUnit(col.label);
    return {
      id: col.id,
      label,
      unit,
      kind,
      description: kind === 'outcome' ? 'Failure flag from your file (1 = failed).' : `Column "${col.label}" from your file.`,
      actionable: kind === 'control',
      binary: col.binary || undefined,
      min: col.binary ? 0 : col.min - pad,
      max: col.binary ? 1 : col.max + pad,
    };
  });
  return { variables, columns: parsed.columns.map((c) => c.values), events: [], source: 'uploaded' };
}
