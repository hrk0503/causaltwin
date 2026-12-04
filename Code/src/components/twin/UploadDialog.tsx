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
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { FileArrowUp, X } from '@phosphor-icons/react';
import type { Dataset } from '@/engine/core/types';
import { Button, cx } from '@/components/ui/primitives';
import { CSV_LIMITS, parseCsv, toDataset, type ParsedCsv } from '@/lib/csv';
import { formatCount } from '@/lib/format';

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
      className="m-auto w-[min(640px,calc(100vw-24px))] rounded-[var(--r-lg)] border border-line bg-card p-0 text-ink shadow-float backdrop:bg-ink/30 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
        <div>
          <h2 id="upload-title" className="text-base font-semibold">
            Analyse your own data
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">
            A CSV with one row per time step, numeric columns, and a 0/1 failure column. It is analysed in this tab and never uploaded.
          </p>
        </div>
        <button type="button" onClick={onClose} className="-mr-1 rounded-full p-1.5 text-muted hover:bg-paper-2 hover:text-ink" aria-label="Close">
          <X size={18} />
        </button>
      </div>

      <div className="max-h-[min(70dvh,560px)] space-y-5 overflow-y-auto px-5 py-4">
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-[var(--r-md)] border border-dashed border-line-2 bg-paper px-4 py-6 text-center transition-colors hover:border-ink-2 focus-within:border-ink-2">
          <FileArrowUp size={26} className="text-ink-2" aria-hidden />
          <span className="text-[13.5px] font-medium text-ink">{fileName || 'Choose a CSV file'}</span>
          <span className="text-[12px] text-muted">
            Up to 5 MB, {formatCount(CSV_LIMITS.minRows)}–{formatCount(CSV_LIMITS.maxRows)} rows, {CSV_LIMITS.maxColumns} columns
          </span>
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <p className="text-[12.5px] text-muted">
          No file handy?{' '}
          <button type="button" onClick={onDownloadSample} className="font-medium text-ink underline decoration-line-2 underline-offset-2 hover:decoration-ink">
            Download the current scenario as CSV
          </button>{' '}
          and upload it back.
        </p>

        {error && (
          <p role="alert" className="rounded-[var(--r-md)] bg-ember-soft px-3 py-2.5 text-[13px] text-ember-ink">
            {error}
          </p>
        )}

        {parsed && (
          <>
            <p className="text-[13px] text-ink-2">
              Found <span className="num">{formatCount(parsed.rows)}</span> complete rows and <span className="num">{parsed.columns.length}</span> numeric columns
              {parsed.droppedRows > 0 && <> ({formatCount(parsed.droppedRows)} rows with gaps were left out)</>}.
              {parsed.skipped.length > 0 && <> Skipped: {parsed.skipped.map((s) => `${s.label} (${s.reason})`).join(', ')}.</>}
            </p>

            <div>
              <label htmlFor="outcome-select" className="text-[13px] font-medium text-ink">
                Which column is the failure?
              </label>
              <select
                id="outcome-select"
                value={outcomeId}
                onChange={(e) => setOutcomeId(e.target.value)}
                className="mt-1.5 block h-10 w-full rounded-[var(--r-sm)] border border-line-2 bg-card px-3 text-[13.5px]"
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
              <legend className="text-[13px] font-medium text-ink">Describe the other columns</legend>
              <p className="mt-0.5 text-[12.5px] text-muted">
                “You control it” makes a column eligible as a fix. “External” means nothing in the system can cause it (weather, calendar, incoming demand).
              </p>
              <ul className="mt-2 divide-y divide-line rounded-[var(--r-md)] border border-line">
                {signals.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 text-[13px]">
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

      <div className="flex justify-end gap-2 border-t border-line px-5 py-3.5">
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

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return (
    <label className={cx('inline-flex cursor-pointer items-center gap-1.5', checked ? 'text-ink' : 'text-muted')}>
      <input type="checkbox" checked={checked} onChange={onChange} className="h-3.5 w-3.5 accent-[var(--teal)]" />
      {label}
    </label>
  );
}
