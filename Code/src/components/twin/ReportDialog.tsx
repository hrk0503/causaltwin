'use client';

/**
 * @file ReportDialog.tsx
 * @module components/twin/ReportDialog
 *
 * "Report": a dialog that asks which file to make from the current diagnosis.
 * The workspace toolbar opens it.
 *
 *   PDF report         a print-ready, one-to-two-page report. Made by the browser:
 *                      the report is rendered into a print-only container and
 *                      window.print() opens the print dialog, where "Save as PDF"
 *                      writes the file. No PDF library, no network, CSP-safe.
 *   Variables (CSV)    every variable with its role and evidence; opens in Excel
 *   Causal links (CSV) every link of the causal graph with its evidence
 *   Markdown summary   for pasting into a ticket or a wiki page
 *   JSON               the full machine-readable diagnosis
 *
 * Every file is built on this device by the pure builders in lib/report/build.ts
 * and handed to the browser as a Blob download (object URL revoked right after).
 * Data is only ever rendered as React text: nothing is injected as HTML.
 */

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { BracketsCurly, DownloadSimple, FileCsv, FileMd, FilePdf, Printer, TreeStructure } from '@phosphor-icons/react';
import type { AnalysisResult } from '@/engine/analyze';
import { Modal } from '@/components/ui/Modal';
import { cx } from '@/components/ui/primitives';
import { formatCount, formatPoints, formatRisk, formatSignedPercent, formatValue } from '@/lib/format';
import {
  buildReportModel,
  formatBytes,
  linkEvidence,
  linksCsv,
  reportFilename,
  reportJson,
  readableNumber,
  reportMarkdown,
  variablesCsv,
  type ReportMeta,
  type ReportModel,
} from '@/lib/report/build';
import styles from './ReportDialog.module.css';

/** Props of the report dialog. Final: other code is written against them. */
export interface ReportDialogProps {
  /** Whether the dialog is shown. */
  open: boolean;
  /** Called when the dialog should close (Escape, backdrop click, close button, after a download). */
  onClose: () => void;
  /** The diagnosis to export. */
  result: AnalysisResult;
  /** Human name of the data source, e.g. "CNC Line 4" or the uploaded file name. */
  sourceName: string;
  /** Called after an export starts, with the file name (for the activity log). Optional. */
  onExported?: (fileName: string) => void;
}

/** The export formats offered, in the order shown. */
type FormatId = 'pdf' | 'csv-variables' | 'csv-links' | 'md' | 'json';

/** One format card: what it is, what it is for, how big it will be. */
interface FormatOption {
  id: FormatId;
  title: string;
  description: string;
  /** Size or page hint, e.g. "≈ 3.1 KB" or "1–2 pages". */
  hint: string;
  icon: ReactNode;
  /** Icon tile colours (meaning-coded: ember = report, teal = tables, signal = data, violet = text). */
  tone: string;
  /** Verb on the right-hand side of the card. */
  action: 'Print' | 'Download';
}

/** Reads the run's seed from the address bar (?seed=), where the workspace keeps it. */
function seedFromUrl(): number | null {
  if (typeof window === 'undefined') return null;
  const n = Number(new URLSearchParams(window.location.search).get('seed'));
  return Number.isInteger(n) && n >= 1 && n <= 1_000_000 ? n : null;
}

/** Byte size of a string once UTF-8 encoded (what the downloaded file will weigh). */
const byteSize = (text: string) => new TextEncoder().encode(text).length;

/** Hands in-memory text to the browser as a file download. No server round trip. */
function downloadText(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  a.click();
  // Revoke once the browser has started the download (a tick later is enough).
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The format picker dialog. See the file header. */
export function ReportDialog({ open, onClose, result, sourceName, onExported }: ReportDialogProps) {
  // The report's facts outside the result: the source, the time and the run seed.
  // Captured when the dialog opens, so every file of one export carries the same time.
  const [meta, setMeta] = useState<ReportMeta | null>(null);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    // Adjusting state while rendering when a prop changes (React's documented pattern).
    setWasOpen(open);
    if (open) setMeta({ sourceName, generatedAt: new Date(), seed: seedFromUrl() });
  }

  // The structured report, rebuilt only when the result or the export moment changes.
  const model = useMemo(() => (meta ? buildReportModel(result, meta) : null), [result, meta]);

  // The text formats, built up front so the cards can show their real sizes.
  const files = useMemo(() => {
    if (!model || !meta) return null;
    return {
      'csv-variables': { name: reportFilename(meta, 'csv', 'variables'), text: variablesCsv(model), type: 'text/csv;charset=utf-8' },
      'csv-links': { name: reportFilename(meta, 'csv', 'causal-links'), text: linksCsv(model), type: 'text/csv;charset=utf-8' },
      md: { name: reportFilename(meta, 'md'), text: reportMarkdown(model), type: 'text/markdown;charset=utf-8' },
      json: { name: reportFilename(meta, 'json'), text: reportJson(result), type: 'application/json' },
    } as const;
  }, [model, meta, result]);

  // While a print is pending, the printable report is mounted (see PrintReport).
  const [printing, setPrinting] = useState<ReportModel | null>(null);

  // Print once the dialog has closed and the report is in the DOM; tidy up afterwards.
  useEffect(() => {
    if (!printing || !meta) return;
    const previousTitle = document.title;
    /** Restores the page title and unmounts the printable report. */
    const done = () => {
      document.title = previousTitle;
      setPrinting(null);
    };
    window.addEventListener('afterprint', done, { once: true });
    // Give the dialog's exit transition and the page's scroll lock time to clear first.
    const timer = setTimeout(() => {
      // The browser suggests the document title as the PDF's file name.
      document.title = reportFilename(meta, 'pdf').replace(/\.pdf$/, '');
      window.print();
    }, 260);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('afterprint', done);
    };
  }, [printing, meta]);

  /** Runs one export, then closes the dialog (the contract: close after a download). */
  const choose = (id: FormatId) => {
    if (!model || !files) return;
    if (id === 'pdf') setPrinting(model);
    else downloadText(files[id].name, files[id].text, files[id].type);
    onExported?.(id === 'pdf' && meta ? reportFilename(meta, 'pdf') : id === 'pdf' ? 'PDF report' : files[id].name);
    onClose();
  };

  const options: FormatOption[] = files
    ? [
        {
          id: 'pdf',
          title: 'PDF report',
          description: 'A print-ready summary for sharing. Opens your browser’s Save as PDF.',
          hint: '1–2 pages, A4',
          icon: <FilePdf size={22} weight="duotone" />,
          tone: 'bg-ember-soft text-ember',
          action: 'Print',
        },
        {
          id: 'csv-variables',
          title: 'Variables table (CSV)',
          description: 'Every variable with its role, drift and experiment result. Opens in Excel.',
          hint: formatBytes(byteSize(files['csv-variables'].text)),
          icon: <FileCsv size={22} weight="duotone" />,
          tone: 'bg-teal-soft text-teal',
          action: 'Download',
        },
        {
          id: 'csv-links',
          title: 'Causal links (CSV)',
          description: 'Every cause → effect link, with its confidence and whether an experiment confirmed it.',
          hint: formatBytes(byteSize(files['csv-links'].text)),
          icon: <TreeStructure size={22} weight="duotone" />,
          tone: 'bg-teal-soft text-teal',
          action: 'Download',
        },
        {
          id: 'md',
          title: 'Markdown summary',
          description: 'Paste into a ticket, a pull request or a wiki page.',
          hint: formatBytes(byteSize(files.md.text)),
          icon: <FileMd size={22} weight="duotone" />,
          tone: 'bg-violet-soft text-violet',
          action: 'Download',
        },
        {
          id: 'json',
          title: 'JSON',
          description: 'The full machine-readable diagnosis, for scripts and other tools.',
          hint: formatBytes(byteSize(files.json.text)),
          icon: <BracketsCurly size={22} weight="duotone" />,
          tone: 'bg-signal-soft text-signal',
          action: 'Download',
        },
      ]
    : [];

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        size="md"
        icon={<DownloadSimple size={20} weight="bold" />}
        title="Export this diagnosis"
        description={
          <>
            Choose a format for <span className="font-semibold text-ink-2">{sourceName}</span>. Files are made on this device; nothing is uploaded.
          </>
        }
      >
        {/* One button per format: the whole card is the target (icon, title, description, size). */}
        <ul className="space-y-2" aria-label="Formats">
          {options.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => choose(o.id)}
                className={cx(
                  'group flex w-full items-center gap-3.5 rounded-[var(--r-md)] border border-line bg-card px-3.5 py-3 text-left',
                  'transition-[border-color,box-shadow,transform] duration-200 ease-[var(--ease-out)] hover:-translate-y-px hover:border-violet/60 hover:shadow-card',
                )}
              >
                {/* Icon tile, colour-coded by kind of file. */}
                <span className={cx('inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]', o.tone)} aria-hidden>
                  {o.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[14.5px] font-semibold text-ink">{o.title}</span>
                    <span className="num text-[12px] text-muted">{o.hint}</span>
                  </span>
                  <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">{o.description}</span>
                </span>
                {/* Action affordance: an icon on phones, icon + verb from sm up. */}
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-paper-2 px-2.5 py-1.5 text-[12.5px] font-semibold text-ink-2 transition-colors group-hover:bg-ink group-hover:text-white">
                  {o.action === 'Print' ? <Printer size={15} weight="bold" aria-hidden /> : <DownloadSimple size={15} weight="bold" aria-hidden />}
                  <span className="max-sm:sr-only">{o.action}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Modal>

      {/* The printable report: mounted only while a print is pending. */}
      {printing && <PrintReport model={printing} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// The printable report (PDF)
// ---------------------------------------------------------------------------

/** A section heading of the printed report. */
function H2({ children }: { children: ReactNode }) {
  return <h2 className="mb-2 mt-6 border-b border-[#e0e3ec] pb-1.5 font-display text-[14px] text-[#0b1020]">{children}</h2>;
}

/** Shared table cell styles for the printed report. */
const TH = 'border-b border-[#c7ccda] py-1.5 pr-3 text-left text-[10px] font-semibold uppercase tracking-[0.05em] text-[#5b6377]';
const TD = 'border-b border-[#e0e3ec] py-1.5 pr-3 align-top';

/**
 * The report as printed: rendered straight into <body> (outside the app, which
 * the print CSS hides), A4-sized, black on white, with a few colour accents.
 */
function PrintReport({ model }: { model: ReportModel }) {
  return createPortal(
    <div className={cx(styles.printRoot, 'dash font-sans text-[11px] leading-[1.5]')} aria-hidden>
      {/* Header: brand and document type on the left, date on the right. */}
      <div className="flex items-center justify-between border-b-2 border-[#0b1020] pb-2.5">
        <div className="flex items-center gap-2">
          {/* A simple, self-contained brand tile (no shared SVG gradient ids). */}
          <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden>
            <rect width="32" height="32" rx="9" fill="#5b36f2" />
            <path d="M22.4 9.9 A8.6 8.6 0 1 0 22.4 22.1" fill="none" stroke="#fff" strokeWidth="2.7" strokeLinecap="round" />
            <circle cx="16" cy="16" r="3.4" fill="#ff5a1f" stroke="#fff" strokeWidth="1.4" />
          </svg>
          <span className="font-display text-[13px]">CausalTwin</span>
          <span className="text-[#5b6377]">· Failure diagnosis report</span>
        </div>
        <span className="num text-[#5b6377]">{model.generatedLabel}</span>
      </div>

      {/* Title and the facts of the run. */}
      <h1 className="mt-4 font-display text-[22px] leading-tight">{model.title}</h1>
      <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[10.5px]">
        {[
          ['Data source', `${model.sourceName} (${model.sourceKind})`],
          ['Samples', formatCount(model.samples)],
          ['Run', model.seed !== null ? `seed ${model.seed}` : 'uploaded data'],
          ['Failure flag', model.outcomeLabel],
        ].map(([k, v]) => (
          <div key={k} className="flex gap-1.5">
            <dt className="text-[#5b6377]">{k}:</dt>
            <dd className="num font-semibold">{v}</dd>
          </div>
        ))}
      </dl>

      {/* The verdict: the engine's own headline and summary, verbatim. */}
      <div data-keep className="mt-4 rounded-[10px] border border-[#ffd2bf] bg-[#fff4ee] px-4 py-3">
        <p className="text-[9.5px] font-semibold uppercase tracking-[0.06em] text-[#a3300a]">Verdict</p>
        <p className="mt-1 font-display text-[14px] leading-snug">{model.headline}</p>
        <p className="mt-1.5 text-[11px] text-[#343b4f]">{model.summary}</p>
      </div>

      {/* Headline figures. */}
      <H2>Key figures</H2>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={TH}>Measure</th>
            <th className={TH}>Value</th>
            <th className={TH}>Detail</th>
          </tr>
        </thead>
        <tbody>
          {model.kpis.map((k) => (
            <tr key={k.label}>
              <td className={cx(TD, 'text-[#343b4f]')}>{k.label}</td>
              <td className={cx(TD, 'num font-semibold')}>{k.value}</td>
              <td className={cx(TD, 'text-[#5b6377]')}>{k.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Root causes, with how much of the rise each one explains. */}
      <H2>Root causes</H2>
      {model.rootCauses.length ? (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={TH}>Variable</th>
              <th className={TH}>Drift</th>
              <th className={TH}>Healthy past → now</th>
              <th className={cx(TH, 'text-right')}>Risk it explains</th>
            </tr>
          </thead>
          <tbody>
            {model.rootCauses.map((r, i) => (
              <tr key={r.id}>
                <td className={cx(TD, 'font-semibold', i === 0 && 'text-[#c73a06]')}>{r.label}</td>
                <td className={cx(TD, 'num')}>{formatSignedPercent(r.driftPercent)}</td>
                <td className={cx(TD, 'num')}>
                  {formatValue(r.referenceMean, r.unit)} → {formatValue(r.currentMean, r.unit)}
                </td>
                <td className={cx(TD, 'num text-right font-semibold')}>{formatPoints(-r.contribution).replace('−', '')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>No single variable explains the rise in failures.</p>
      )}

      {/* Decoys: correlated, but refuted by a controlled experiment. */}
      {model.decoys.length > 0 && (
        <>
          <H2>Decoys refuted by experiment</H2>
          <ul className="space-y-1.5">
            {model.decoys.map((d) => (
              <li key={d.id} className="flex gap-2">
                <span aria-hidden className="mt-[5px] h-2 w-2 shrink-0 rounded-full border border-[#7a5300] bg-[#ffc21a]" />
                <span>
                  <span className="font-semibold">{d.label}</span> moves with failures (correlation <span className="num">{readableNumber(d.correlation, 2)}</span>), yet it is not
                  a cause. {d.evidence && <span className="text-[#343b4f]">{d.evidence}</span>}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {/* The smallest fix, its uncertainty, and the replay that checked it. */}
      <H2>Recommended fix</H2>
      {model.fix ? (
        <div data-keep className="rounded-[10px] border border-[#a6e9cb] bg-[#effcf6] px-4 py-3">
          <p className="font-display text-[14px]">
            Change {model.fix.label} by <span className="num">{formatSignedPercent(model.fix.percent)}</span>
          </p>
          <p className="mt-1 text-[#343b4f]">
            Predicted failure risk <span className="num font-semibold">{formatRisk(model.fix.predictedRisk)}</span> (90% interval{' '}
            <span className="num">
              {formatRisk(model.fix.riskLow)}–{formatRisk(model.fix.riskHigh)}
            </span>
            ), down from <span className="num">{formatRisk(model.fix.baselineRisk)}</span> today. Target: <span className="num">{formatRisk(model.fix.targetRisk)}</span>.
            {!model.fix.reachable && ' This change helps, but cannot reach the target alone.'}
          </p>
          {model.check && (
            <p className="mt-1 text-[#343b4f]">
              Replay check: applying the fix on the simulator gave <span className="num font-semibold text-[#007a52]">{formatRisk(model.check.actualRisk)}</span>; the twin
              predicted <span className="num">{formatRisk(model.check.predictedRisk)}</span> (without the fix: <span className="num">{formatRisk(model.check.observedRisk)}</span>).
            </p>
          )}
        </div>
      ) : (
        <p>None of the levers you control has a causal path to failure in this data.</p>
      )}

      {/* The causal graph as a table. */}
      <H2>Causal links</H2>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={TH}>Cause</th>
            <th className={TH}>Effect</th>
            <th className={TH}>Evidence</th>
            <th className={cx(TH, 'text-right')}>Stability</th>
            <th className={cx(TH, 'text-right')}>Strength</th>
          </tr>
        </thead>
        <tbody>
          {model.links.map((l) => (
            <tr key={`${l.fromId}|${l.toId}`}>
              <td className={TD}>{l.from}</td>
              <td className={TD}>{l.to}</td>
              <td className={cx(TD, l.confirmedByExperiment ? 'font-semibold text-[#007a52]' : 'text-[#5b6377]')}>{linkEvidence(l.status)}</td>
              <td className={cx(TD, 'num text-right')}>{Math.round(l.stability * 100)}%</td>
              <td className={cx(TD, 'num text-right')}>{readableNumber(l.strength, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* What the conclusions rest on. */}
      <H2>Assumptions and limits</H2>
      <ul className="list-disc space-y-1 pl-4 text-[#343b4f]">
        {[...model.assumptions, ...model.caveats].map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>

      {/* Footer. */}
      <p className="mt-6 border-t border-[#e0e3ec] pt-2 text-[9.5px] text-[#5b6377]">
        Generated by CausalTwin, analysis ran on this device. {model.experimentsRun > 0 ? `${model.experimentsRun} experiments were run on the digital twin simulator.` : ''}
      </p>
    </div>,
    document.body,
  );
}
