'use client';

/**
 * @file UploadDialog.tsx
 * @module components/twin/UploadDialog
 *
 * Bring-your-own-data flow, in two steps:
 *   1. pick a CSV (parsed locally; the file never leaves the device),
 *   2. say which column is the failure flag, which levers you control, and which
 *      columns are external (nothing in the system can cause them).
 *
 * Uses the native <dialog> element: focus trapping, Escape-to-close and the
 * inert background come from the browser, not from custom code.
 *
 * DESIGN DECISIONS
 * ----------------
 * - Open/close is a CSS transition (scale + fade, blurred backdrop) defined in
 *   twin.module.css with `@starting-style`, so the dialog's JavaScript — and
 *   with it focus handling and Escape — is exactly the browser's own.
 * - The file picker is a large drop zone. Its dashed outline is an SVG rect so
 *   the dashes can march while a file is dragged over it; dropping a file runs
 *   the same `onFile` path as choosing one. The <label> still wraps the hidden
 *   <input type="file">, so click and keyboard behave as before.
 * - Colours: signal blue (data) for the drop zone and file icon, teal for the
 *   "you control it" checkboxes (levers → fixes), ember only for errors.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle, FileCsv, UploadSimple, X } from '@phosphor-icons/react';
import type { Dataset } from '@/engine/core/types';
import { Button, cx } from '@/components/ui/primitives';
import { CSV_LIMITS, parseCsv, toDataset, type ParsedCsv } from '@/lib/csv';
import { formatCount } from '@/lib/format';
import styles from './visual/twin.module.css';

/** Modal dialog to load a CSV and describe its columns before analysis. */
export function UploadDialog({
  open,
  onClose,
  onAnalyze,
  onDownloadSample,
}: {
  open: boolean;
  onClose: () => void;
  onAnalyze: (dataset: Dataset, name: string) => void;
  /** Downloads the current scenario as CSV, so there is always a file to try. */
  onDownloadSample: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [outcomeId, setOutcomeId] = useState('');
  const [actionable, setActionable] = useState<Set<string>>(new Set());
  const [exogenous, setExogenous] = useState<Set<string>>(new Set());
  /** True while a file is dragged over the drop zone (drives the marching dashes). */
  const [dragging, setDragging] = useState(false);

  // Keep the native dialog in sync with the `open` prop.
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const reset = () => {
    setParsed(null);
    setFileName('');
    setError(null);
    setOutcomeId('');
    setActionable(new Set());
    setExogenous(new Set());
  };

  const onFile = async (file: File | undefined) => {
    reset();
    if (!file) return;
    if (file.size > CSV_LIMITS.maxBytes) return setError(`The file is ${(file.size / 1048576).toFixed(1)} MB; the limit is 5 MB.`);
    try {
      const p = parseCsv(await file.text());
      const binaries = p.columns.filter((c) => c.binary);
      if (!binaries.length) throw new Error('No column contains only 0 and 1. Add a failure flag column (1 = failed).');
      setParsed(p);
      setFileName(file.name.slice(0, 80));
      // Sensible default: the last 0/1 column is usually the outcome.
      setOutcomeId(binaries[binaries.length - 1].id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read this file.');
    }
  };

  const toggle = (set: Set<string>, id: string, update: (s: Set<string>) => void) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    update(next);
  };

  const signals = useMemo(() => parsed?.columns.filter((c) => c.id !== outcomeId) ?? [], [parsed, outcomeId]);
  const canRun = !!parsed && !!outcomeId && signals.length >= 1;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="upload-title"
      className={cx('m-auto w-[min(640px,calc(100vw-24px))] rounded-[16px] border border-line bg-card p-0 text-ink shadow-float', styles.dialog)}
    >
      <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
        <div className="flex gap-3">
          {/* Signal blue = data coming in. */}
          <span aria-hidden className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-signal-soft text-signal">
            <UploadSimple size={20} weight="duotone" />
          </span>
          <div>
            <h2 id="upload-title" className="font-display text-[18px] leading-7">
              Analyse your own data
            </h2>
            <p className="mt-1 text-[13px] leading-5 text-muted">
              A CSV with one row per time step, numeric columns, and a 0/1 failure column. It is analysed in this tab and never uploaded.
            </p>
          </div>
        </div>
        <button type="button" onClick={onClose} className="-mr-1 rounded-full p-1.5 text-muted transition-colors duration-200 hover:bg-paper-2 hover:text-ink" aria-label="Close">
          <X size={16} weight="bold" />
        </button>
      </div>

      <div className="max-h-[min(70dvh,560px)] space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
        <label
          className={cx(
            'relative flex cursor-pointer flex-col items-center gap-2 rounded-[12px] px-4 py-8 text-center transition-[background-color,transform] duration-200 ease-[var(--ease-out)]',
            styles.dropZone,
            dragging ? cx('scale-[1.01] bg-signal-soft', styles.dropActive) : parsed ? 'bg-teal-soft/50' : 'bg-paper hover:bg-signal-soft/50',
          )}
          // Drag and drop: the zone accepts a dropped file exactly like a chosen one.
          onDragEnter={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragOver={(e) => e.preventDefault() /* required, or the browser opens the file */}
          onDragLeave={(e) => {
            // Ignore leave events fired when moving between the zone's own children.
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            onFile(e.dataTransfer.files?.[0]);
          }}
        >
          {/* Animated dashed outline (SVG, so its dashes can move on drag-over). The
              rect fills the box; half its stroke spills outside, shown by overflow-visible. */}
          <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
            <rect className={styles.dropBorder} width="100%" height="100%" rx="12" fill="none" strokeWidth="1.5" />
          </svg>
          <span
            aria-hidden
            className={cx(
              'flex h-12 w-12 items-center justify-center rounded-full transition-transform duration-300 ease-[var(--ease-spring)]',
              parsed ? 'bg-teal-fill text-ink' : 'bg-card text-signal shadow-card',
              dragging && '-translate-y-1 scale-110',
            )}
          >
            {parsed ? <CheckCircle size={24} weight="duotone" /> : <FileCsv size={24} weight="duotone" />}
          </span>
          <span className="text-[14px] font-semibold text-ink">{fileName || (dragging ? 'Drop it here' : 'Drop a CSV here, or choose a file')}</span>
          <span className="text-[12px] text-muted">
            Up to 5 MB, {formatCount(CSV_LIMITS.minRows)}–{formatCount(CSV_LIMITS.maxRows)} rows, {CSV_LIMITS.maxColumns} columns
          </span>
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <p className="text-[13px] text-muted">
          No file handy?{' '}
          <button type="button" onClick={onDownloadSample} className="font-semibold text-signal underline decoration-signal/30 underline-offset-2 hover:decoration-signal">
            Download the current scenario as CSV
          </button>{' '}
          and upload it back.
        </p>

        {error && (
          <p role="alert" className="pop-in rounded-[8px] bg-ember-soft px-3 py-2.5 text-[13px] text-ember-ink">
            {error}
          </p>
        )}

        {parsed && (
          <>
            <p className="text-[14px] text-ink-2">
              Found <span className="num">{formatCount(parsed.rows)}</span> complete rows and <span className="num">{parsed.columns.length}</span> numeric columns
              {parsed.droppedRows > 0 && <> ({formatCount(parsed.droppedRows)} rows with gaps were left out)</>}.
              {parsed.textAsGaps.length > 0 && <> Text cells were treated as gaps in {parsed.textAsGaps.map((t) => `${t.label}: ${formatCount(t.cells)}`).join('; ')}.</>}
              {parsed.skipped.length > 0 && <> Skipped: {parsed.skipped.map((s) => `${s.label}: ${s.reason}`).join('; ')}.</>}
            </p>

            <div>
              <label htmlFor="outcome-select" className="text-[14px] font-medium text-ink">
                Which column is the failure?
              </label>
              <select
                id="outcome-select"
                value={outcomeId}
                onChange={(e) => setOutcomeId(e.target.value)}
                className="mt-1.5 block h-10 w-full rounded-[8px] border border-line-2 bg-card px-3 text-[13.5px] transition-colors duration-200 hover:border-ink-2"
              >
                {parsed.columns
                  .filter((c) => c.binary)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
              </select>
            </div>

            <fieldset>
              <legend className="text-[14px] font-medium text-ink">Describe the other columns</legend>
              <p className="mt-0.5 text-[13px] leading-5 text-muted">
                “You control it” makes a column eligible as a fix. “External” means nothing in the system can cause it (weather, calendar, incoming demand).
              </p>
              <ul className="mt-2 divide-y divide-line overflow-hidden rounded-[10px] border border-line">
                {signals.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 text-[13px] transition-colors duration-150 hover:bg-paper">
                    <span className="min-w-0 truncate text-ink">{c.label}</span>
                    <span className="flex gap-4">
                      <Check label="You control it" checked={actionable.has(c.id)} onChange={() => toggle(actionable, c.id, setActionable)} />
                      <Check label="External" checked={exogenous.has(c.id)} onChange={() => toggle(exogenous, c.id, setExogenous)} />
                    </span>
                  </li>
                ))}
              </ul>
            </fieldset>
          </>
        )}
      </div>

      <div className="flex justify-end gap-2 border-t border-line bg-paper/60 px-5 py-3.5 sm:px-6">
        <Button variant="quiet" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          disabled={!canRun}
          onClick={() => {
            if (!parsed) return;
            onAnalyze(toDataset(parsed, { outcomeId, actionable, exogenous }), fileName);
            reset();
          }}
        >
          Find the cause
        </Button>
      </div>
    </dialog>
  );
}

/** A small labelled checkbox (teal accent: these choices define the levers). */
function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return (
    <label className={cx('inline-flex cursor-pointer items-center gap-1.5', checked ? 'text-ink' : 'text-muted')}>
      <input type="checkbox" checked={checked} onChange={onChange} className="h-3.5 w-3.5 accent-[var(--teal)]" />
      {label}
    </label>
  );
}
