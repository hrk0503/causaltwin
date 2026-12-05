'use client';

/**
 * @file HistoryDialog.tsx
 * @module components/twin/HistoryDialog
 *
 * The workspace's History window: every analysis run in this browser, an activity
 * log, a side-by-side comparison of any two runs, and CSV exports of both.
 *
 * - Data comes from `lib/history/store` (localStorage, validated on read). This
 *   component never makes a network request.
 * - Simulated runs reopen exactly (scenario + seed). Uploaded runs cannot: the file
 *   itself is never stored, by design, so the row says how to reopen it.
 * - Compare: tick two runs; the older one is A, the newer B, and rows that differ
 *   are highlighted, which answers "what changed between Monday and Friday".
 * - Clearing asks for a second click (no browser confirm() pop-up), and leaves one
 *   activity line recording that it happened.
 */

import { useState, useSyncExternalStore } from 'react';
import { ArrowCounterClockwise, ArrowRight, ArrowsLeftRight, ClockCounterClockwise, DownloadSimple, Trash } from '@phosphor-icons/react';
import { Modal } from '@/components/ui/Modal';
import { Button, cx } from '@/components/ui/primitives';
import { formatDateLabel, isoDay } from '@/lib/report/build';
import { ACTIVITY_LABEL, activityCsv, compareRuns, historyStore, pct, runLabel, runsCsv, signedPct, type RunSummary } from '@/lib/history/store';
import { UnderlineTabs } from './visual/UnderlineTabs';

type View = 'runs' | 'activity';

/** Hands in-memory text to the browser as a file download. No server round trip. */
function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export interface HistoryDialogProps {
  open: boolean;
  onClose: () => void;
  /** Reopens a simulated run (the dialog closes first). */
  onReopen: (scenarioId: string, seed: number) => void;
  /** Key of the run on screen now, to mark it "Open now". */
  currentKey: string | null;
}

export function HistoryDialog({ open, onClose, onReopen, currentKey }: HistoryDialogProps) {
  const history = useSyncExternalStore(historyStore.subscribe, historyStore.getSnapshot, historyStore.getServerSnapshot);
  const [view, setView] = useState<View>('runs');
  // Ids of the runs ticked for comparison (at most two).
  const [picked, setPicked] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  // Two-step clear: the first click arms it for a few seconds.
  const [armed, setArmed] = useState(false);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 2 ? [...p, id] : p));
  const pair = picked.map((id) => history.runs.find((r) => r.id === id)).filter((r): r is RunSummary => !!r);
  // Older run first, so the comparison reads A → B in time.
  const [a, b] = [...pair].sort((x, y) => x.at - y.at);

  const close = () => {
    setComparing(false);
    setArmed(false);
    onClose();
  };

  const clear = () => {
    if (!armed) {
      setArmed(true);
      setTimeout(() => setArmed(false), 4000);
      return;
    }
    historyStore.clear();
    setPicked([]);
    setComparing(false);
    setArmed(false);
  };

  // Today's date for file names, read at click time (reading the clock while
  // rendering would be frozen into the prerendered page).
  const today = () => isoDay(new Date());

  return (
    <Modal
      open={open}
      onClose={close}
      size="lg"
      icon={<ClockCounterClockwise size={20} weight="duotone" />}
      title="History"
      description="Every analysis you run, and what you did with it. Kept only in this browser: nothing is sent to a server, and uploaded files are never stored."
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button
            size="sm"
            variant="quiet"
            icon={<Trash size={16} weight="bold" />}
            onClick={clear}
            disabled={!history.runs.length && history.activity.length <= 1}
            aria-live="polite"
          >
            {armed ? 'Click again to clear' : 'Clear history'}
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<DownloadSimple size={16} weight="bold" />}
              onClick={() => downloadText(`causaltwin-run-history-${today()}.csv`, runsCsv(history.runs))}
              disabled={!history.runs.length}
            >
              Runs CSV
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={<DownloadSimple size={16} weight="bold" />}
              onClick={() => downloadText(`causaltwin-activity-log-${today()}.csv`, activityCsv(history.activity))}
              disabled={!history.activity.length}
            >
              Activity log CSV
            </Button>
          </div>
        </div>
      }
    >
      {comparing && a && b ? (
        // ── Comparison of two runs ─────────────────────────────────────────
        <div>
          <button
            type="button"
            onClick={() => setComparing(false)}
            className="mb-3 inline-flex items-center gap-1.5 rounded-[6px] text-[13px] font-medium text-signal hover:underline"
          >
            <ArrowCounterClockwise size={14} weight="bold" aria-hidden /> Back to all runs
          </button>
          <div className="overflow-x-auto rounded-[10px] border border-line">
            <table className="w-full min-w-[520px] text-left text-[13px]">
              <caption className="sr-only">Comparison of two runs. Rows that differ are marked as changed.</caption>
              <thead className="bg-paper-2 text-[12px] text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    &nbsp;
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    A · earlier
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    B · later
                  </th>
                </tr>
              </thead>
              <tbody>
                {compareRuns(a, b).map((row) => (
                  <tr key={row.label} className={cx('border-t border-line', row.changed && 'bg-signal-soft/50')}>
                    <th scope="row" className="px-3 py-2 align-top font-medium text-ink-2">
                      {row.label}
                      {row.changed && <span className="sr-only"> (changed)</span>}
                    </th>
                    <td className="num px-3 py-2 align-top text-ink">{row.a}</td>
                    <td className={cx('num px-3 py-2 align-top', row.changed ? 'font-semibold text-ink' : 'text-ink')}>{row.b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[12px] text-muted">Highlighted rows changed between the two runs.</p>
        </div>
      ) : (
        <div>
          <div className="border-b border-line">
            <UnderlineTabs
              idBase="history"
              label="History views"
              value={view}
              onChange={setView}
              items={[
                { id: 'runs', label: `Runs (${history.runs.length})` },
                { id: 'activity', label: `Activity (${history.activity.length})` },
              ]}
            />
          </div>

          {view === 'runs' ? (
            <div id="history-panel-runs" role="tabpanel" aria-labelledby="history-tab-runs" className="pt-3">
              {history.runs.length === 0 ? (
                <p className="py-8 text-center text-[14px] text-muted">No runs yet. Every analysis you run appears here.</p>
              ) : (
                <>
                  {/* Compare bar: appears once a run is ticked. */}
                  <div className="mb-2 flex min-h-9 flex-wrap items-center justify-between gap-2">
                    <p className="text-[13px] text-muted">{picked.length === 2 ? 'Two runs picked.' : 'Tick two runs to compare them side by side.'}</p>
                    <Button size="sm" variant="primary" icon={<ArrowsLeftRight size={16} weight="bold" />} disabled={picked.length !== 2} onClick={() => setComparing(true)}>
                      Compare
                    </Button>
                  </div>
                  <ul className="divide-y divide-line rounded-[10px] border border-line">
                    {history.runs.map((r) => {
                      const isCurrent = r.key === currentKey;
                      const checked = picked.includes(r.id);
                      return (
                        <li key={r.id} className={cx('flex items-start gap-3 px-3 py-3', checked && 'bg-paper-2')}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!checked && picked.length >= 2}
                            onChange={() => toggle(r.id)}
                            aria-label={`Pick ${runLabel(r)} from ${formatDateLabel(new Date(r.at))} for comparison`}
                            className="mt-1 size-4 shrink-0 accent-[var(--signal)]"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="flex flex-wrap items-center gap-2 text-[14px] font-medium text-ink">
                              <span className="truncate">{runLabel(r)}</span>
                              <span className="rounded-full bg-paper-2 px-2 py-0.5 text-[11px] font-medium text-ink-2">
                                {r.source.kind === 'scenario' ? 'Simulated' : 'Uploaded'}
                              </span>
                              {isCurrent && <span className="rounded-full bg-teal-soft px-2 py-0.5 text-[11px] font-medium text-teal-ink">Open now</span>}
                            </p>
                            <p className="num mt-0.5 text-[12px] text-muted">{formatDateLabel(new Date(r.at))}</p>
                            <p className="mt-1 text-[13px] text-ink-2">
                              {r.rootCause ? (
                                <>
                                  Root cause <strong className="font-semibold text-ember-ink">{r.rootCause}</strong>
                                  {r.rootDriftPercent !== null && <span className="num"> ({signedPct(r.rootDriftPercent)})</span>}
                                </>
                              ) : (
                                'No root cause found'
                              )}
                              <span aria-hidden> · </span>
                              <span className="num">
                                Failure {pct(r.riskBefore)}
                                <ArrowRight size={12} weight="bold" aria-hidden className="mx-0.5 inline align-[-1px]" />
                                <span className="sr-only"> to </span>
                                {pct(r.riskNow)}
                              </span>
                              {r.fix && (
                                <>
                                  <span aria-hidden> · </span>
                                  Fix{' '}
                                  <span className="num">
                                    {r.fix.label} {signedPct(r.fix.percent)}
                                  </span>
                                </>
                              )}
                            </p>
                          </div>
                          {r.source.kind === 'scenario' ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={isCurrent}
                              onClick={() => {
                                if (r.source.kind !== 'scenario') return;
                                historyStore.log('reopen', `Reopened ${runLabel(r)}`);
                                close();
                                onReopen(r.source.scenarioId, r.source.seed);
                              }}
                            >
                              Open
                            </Button>
                          ) : (
                            <span className="max-w-[9rem] shrink-0 text-right text-[11px] leading-snug text-muted">The file is not stored. Upload it again to reopen.</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>
          ) : (
            <div id="history-panel-activity" role="tabpanel" aria-labelledby="history-tab-activity" className="pt-3">
              {history.activity.length === 0 ? (
                <p className="py-8 text-center text-[14px] text-muted">No activity yet.</p>
              ) : (
                <ol className="divide-y divide-line rounded-[10px] border border-line">
                  {history.activity.map((e) => (
                    <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2.5">
                      <span className="num w-[8.5rem] shrink-0 text-[12px] text-muted">{formatDateLabel(new Date(e.at))}</span>
                      <span className="w-[7.5rem] shrink-0 text-[12px] font-medium text-ink-2">{ACTIVITY_LABEL[e.kind]}</span>
                      <span className="min-w-0 flex-1 text-[13px] break-words text-ink">{e.text}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
