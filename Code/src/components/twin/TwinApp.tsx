'use client';

/**
 * @file TwinApp.tsx
 * @module components/twin/TwinApp
 *
 * The CausalTwin workspace. Owns the application state and the engine worker;
 * every panel below it is a pure view of the latest {@link AnalysisPayload}.
 *
 * STATE FLOW
 * ----------
 *   toolbar / upload ──► run(request) ──► engine worker ──► payload ──► panels
 *   what-if sliders  ──► whatIf()     ──► engine worker ──► FixPanel
 *
 * A monotonically increasing ticket guards against out-of-order answers: if the
 * user switches scenario twice quickly, only the latest analysis is ever shown.
 *
 * SHAREABLE RUNS
 * --------------
 * `?scenario=<id>&seed=<n>` reproduces a run exactly (the engine is deterministic
 * given the seed), so a judge can send a link to the very result they saw.
 */

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowsClockwise, DownloadSimple, UploadSimple } from '@phosphor-icons/react';
import type { Dataset, Intervention } from '@/engine/core/types';
import type { WhatIfResult } from '@/engine/causal/recommend';
import { SCENARIOS } from '@/engine/scenarios';
import { EngineClient } from '@/lib/engine/client';
import type { AnalysisPayload, EngineRequestBody, ToolName } from '@/lib/engine/protocol';
import { Button, Panel, Segmented, Tabs, cx } from '@/components/ui/primitives';
import { RiskTimeline } from '@/components/charts/RiskTimeline';
import { AccuracyPanel } from './AccuracyPanel';
import { CopilotPanel } from './CopilotPanel';
import { CorrelationPanel } from './CorrelationPanel';
import { DiagnosisBand } from './DiagnosisBand';
import { ExperimentLog } from './ExperimentLog';
import { FixPanel } from './FixPanel';
import { GraphPanel } from './GraphPanel';
import { UploadDialog } from './UploadDialog';
import { WhyPanel } from './WhyPanel';
import { Mark } from '@/components/ui/Mark';

/** Seeds whose runs we verified in the test suite; used as each scenario's default. */
const DEFAULT_SEED: Record<string, number> = { 'cnc-line-4': 11, 'checkout-api': 3 };
const SAMPLES = 3000;

type Status = 'loading' | 'ready' | 'error';
type TabId = 'fix' | 'why' | 'experiments' | 'correlation' | 'accuracy';

/** Source of the data currently shown. */
type Source = { kind: 'scenario'; scenarioId: string; seed: number } | { kind: 'upload'; name: string };

/** Triggers a browser download of in-memory text (no server round trip). */
function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function TwinApp() {
  const engine = useRef<EngineClient | null>(null);
  const ticket = useRef(0);
  const [source, setSource] = useState<Source>({ kind: 'scenario', scenarioId: 'cnc-line-4', seed: DEFAULT_SEED['cnc-line-4'] });
  const [payload, setPayload] = useState<AnalysisPayload | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('fix');
  const [uploadOpen, setUploadOpen] = useState(false);
  /** Increments with every completed analysis; used as a reset key for panels. */
  const [runId, setRunId] = useState(0);

  // One engine worker for the lifetime of the page.
  useEffect(() => {
    engine.current = new EngineClient();
    const tickets = ticket; // the ref object itself; its live value is bumped below
    return () => {
      tickets.current++; // invalidate anything in flight on this worker
      engine.current?.dispose();
      engine.current = null;
    };
  }, []);

  /** Runs an analysis request; only the newest request's answer is applied. */
  const run = useCallback(async (body: EngineRequestBody, next: Source) => {
    const my = ++ticket.current;
    setStatus('loading');
    setError(null);
    setSource(next);
    try {
      const data = await engine.current!.request<AnalysisPayload>(body);
      if (my !== ticket.current) return;
      setPayload(data);
      setRunId((r) => r + 1);
      setStatus('ready');
      setSelected(null);
      // The Accuracy tab only exists for simulated data; fall back if it vanished.
      setTab((t) => (t === 'accuracy' && !data.result.scoreAfter ? 'fix' : t));
    } catch (e) {
      // A superseded request (or one cancelled by unmount) is not an error to show.
      if (my !== ticket.current) return;
      setError(e instanceof Error ? e.message : 'The analysis failed.');
      setStatus('error');
    }
  }, []);

  const runScenario = useCallback(
    (scenarioId: string, seed: number) => {
      run({ type: 'analyze-scenario', scenarioId, seed, samples: SAMPLES }, { kind: 'scenario', scenarioId, seed });
      // Keep the address bar shareable without adding history entries.
      const url = new URL(window.location.href);
      url.searchParams.set('scenario', scenarioId);
      url.searchParams.set('seed', String(seed));
      window.history.replaceState(null, '', url);
    },
    [run],
  );

  // First run: honour a shared link, otherwise the default scenario. (In React's
  // development double-mount, the first run is cancelled with its worker and the
  // ticket guard discards its rejection; the second run is the one shown.)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sid = SCENARIOS.some((s) => s.id === params.get('scenario')) ? params.get('scenario')! : 'cnc-line-4';
    const seedParam = Number(params.get('seed'));
    const seed = Number.isInteger(seedParam) && seedParam >= 1 && seedParam <= 1_000_000 ? seedParam : DEFAULT_SEED[sid];
    // Starting the worker job is the effect's purpose (syncing with an external
    // system); its loading-state update is intended, not a cascading render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    runScenario(sid, seed);
  }, [runScenario]);

  const whatIf = useCallback((interventions: Intervention[]) => engine.current!.request<WhatIfResult>({ type: 'what-if', interventions }), []);
  /** Runs one copilot tool against the analysis held in the worker. */
  const runTool = useCallback((name: ToolName, args: Record<string, unknown>) => engine.current!.request<unknown>({ type: 'tool', name, args }), []);

  const onUpload = (dataset: Dataset, name: string) => {
    setUploadOpen(false);
    run({ type: 'analyze-dataset', dataset }, { kind: 'upload', name });
    window.history.replaceState(null, '', window.location.pathname);
  };

  const downloadCsv = async () => {
    try {
      const csv = await engine.current!.request<string>({ type: 'export-csv' });
      const name = source.kind === 'scenario' ? `causaltwin-${source.scenarioId}-seed${source.seed}.csv` : 'causaltwin-data.csv';
      download(name, csv, 'text/csv');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export failed.');
    }
  };

  const result = payload?.result;
  const scenario = source.kind === 'scenario' ? SCENARIOS.find((s) => s.id === source.scenarioId) : undefined;
  const overlayId = selected ?? result?.attribution.contributions.find((c) => c.causal && c.contribution > 0)?.variableId ?? null;
  const overlay = result?.variables.find((v) => v.id === overlayId && v.id !== result.outcomeId) ?? null;

  const tabs: { id: TabId; label: string }[] = [
    { id: 'fix', label: 'Fix' },
    { id: 'why', label: 'Why' },
    { id: 'experiments', label: 'Experiments' },
    { id: 'correlation', label: 'Correlation' },
    ...(result?.scoreAfter ? [{ id: 'accuracy' as const, label: 'Accuracy' }] : []),
  ];

  return (
    <div className="min-h-dvh bg-paper">
      {/* ── Toolbar ─────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-20 border-b border-line bg-paper/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 md:px-6">
          <Link href="/" className="flex items-center gap-2 rounded-md text-[15px] font-semibold tracking-[-0.01em] text-ink">
            <Mark />
            CausalTwin
          </Link>
          <div className="order-3 w-full overflow-x-auto sm:order-none sm:w-auto">
            <Segmented
              label="System to diagnose"
              size="md"
              value={source.kind === 'scenario' ? source.scenarioId : 'upload'}
              onChange={(id) => (id === 'upload' ? setUploadOpen(true) : runScenario(id, DEFAULT_SEED[id] ?? 1))}
              items={[...SCENARIOS.map((s) => ({ id: s.id, label: s.name })), { id: 'upload', label: source.kind === 'upload' ? source.name : 'Your data' }]}
            />
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            {source.kind === 'scenario' && (
              <Button
                size="sm"
                variant="quiet"
                icon={<ArrowsClockwise size={15} />}
                disabled={status === 'loading'}
                onClick={() => runScenario(source.scenarioId, Math.floor(Math.random() * 99_999) + 1)}
                title="Generate a fresh run of this system with a new random seed"
              >
                New run
              </Button>
            )}
            <Button size="sm" variant="quiet" icon={<UploadSimple size={15} />} onClick={() => setUploadOpen(true)} className="max-md:hidden">
              Upload CSV
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={<DownloadSimple size={15} />}
              disabled={!result}
              onClick={() => result && download(`causaltwin-report-${result.dataset.scenarioId ?? 'upload'}.json`, JSON.stringify(result, null, 2), 'application/json')}
              title="Download the full diagnosis as JSON"
            >
              Report
            </Button>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-[1400px] space-y-6 px-4 pb-16 pt-6 md:px-6 md:pt-8">
        {/* Context line + live status for screen readers */}
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
          {source.kind === 'scenario' && scenario ? (
            <>
              <span>{scenario.tagline}</span>
              <span className="num" aria-hidden>
                ·
              </span>
              <span className="num">run #{source.seed}</span>
            </>
          ) : (
            <span>Your file: {source.kind === 'upload' ? source.name : ''}</span>
          )}
          <span role="status" aria-live="polite" className={cx('num', status === 'loading' ? 'text-ink-2' : 'text-muted')}>
            {status === 'loading'
              ? 'Analysing…'
              : result
                ? `analysed ${result.dataset.samples.toLocaleString('en-US')} samples in ${(result.stats.durationMs / 1000).toFixed(1)} s, on this device`
                : ''}
          </span>
        </p>

        {status === 'error' && (
          <Panel className="flex flex-wrap items-center justify-between gap-3 border-ember/30 px-5 py-4" role="alert">
            <p className="text-sm text-ember-ink">{error}</p>
            {source.kind === 'scenario' && (
              <Button size="sm" onClick={() => runScenario(source.scenarioId, source.seed)}>
                Try again
              </Button>
            )}
          </Panel>
        )}

        {!result ? (
          status !== 'error' && <LoadingSkeleton />
        ) : (
          <div className={cx('space-y-6 transition-opacity duration-200', status === 'loading' && 'pointer-events-none opacity-60')} aria-busy={status === 'loading'}>
            <DiagnosisBand result={result} />

            <div className="grid gap-6 lg:grid-cols-12">
              <Panel className="min-w-0 overflow-hidden lg:col-span-7">
                <GraphPanel result={result} selectedId={selected} onSelect={setSelected} />
              </Panel>
              <Panel className="min-w-0 lg:col-span-5">
                <div className="border-b border-line px-4 py-3">
                  <Tabs items={tabs} value={tab} onChange={setTab} label="Diagnosis details" idBase="details" />
                </div>
                {tabs.map((t) => (
                  <div
                    key={t.id}
                    id={`details-panel-${t.id}`}
                    role="tabpanel"
                    hidden={t.id !== tab}
                    aria-labelledby={`details-tab-${t.id}`}
                    tabIndex={0}
                    className="px-5 py-5 outline-none"
                  >
                    {t.id === tab && t.id === 'fix' && <FixPanel key={runId} result={result} whatIf={whatIf} />}
                    {t.id === tab && t.id === 'why' && <WhyPanel result={result} />}
                    {t.id === tab && t.id === 'experiments' && <ExperimentLog result={result} />}
                    {t.id === tab && t.id === 'correlation' && <CorrelationPanel result={result} />}
                    {t.id === tab && t.id === 'accuracy' && <AccuracyPanel result={result} />}
                  </div>
                ))}
              </Panel>
            </div>

            {/* Re-mounted per analysis, so a conversation never mixes two runs. */}
            <Panel id="ask" className="scroll-mt-20 px-5 py-5">
              <CopilotPanel key={runId} result={result} sourceName={scenario?.name ?? (source.kind === 'upload' ? source.name : 'Uploaded data')} runTool={runTool} />
            </Panel>

            <Panel className="px-5 py-4">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-ink">Failure rate over time</h2>
                <p className="text-[12.5px] text-muted">
                  {overlay ? `Overlay: ${overlay.label}. Select another variable in the graph to compare.` : 'Select a variable in the graph to overlay it.'}
                </p>
              </div>
              <RiskTimeline
                series={payload.series}
                windows={result.windows}
                events={result.dataset.events}
                overlay={overlay}
                outcomeLabel={result.variables.find((v) => v.id === result.outcomeId)?.label ?? 'Failure'}
              />
            </Panel>

            <details className="group rounded-[var(--r-lg)] border border-line px-5 py-3 text-[13px] text-ink-2 open:bg-card">
              <summary className="cursor-pointer select-none font-medium text-ink marker:text-muted">Limits of this result</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {[...result.narrative.caveats, ...result.assumptions].map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </details>
          </div>
        )}
      </main>

      <UploadDialog open={uploadOpen} onClose={() => setUploadOpen(false)} onAnalyze={onUpload} onDownloadSample={downloadCsv} />
    </div>
  );
}

/** Placeholder with the same shapes as the real layout, so nothing jumps on load. */
function LoadingSkeleton() {
  return (
    <div className="space-y-6" aria-hidden>
      <div className="grid gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
        <div className="space-y-3">
          <div className="skeleton h-8 w-4/5 rounded-md" />
          <div className="skeleton h-4 w-full rounded" />
          <div className="skeleton h-4 w-3/4 rounded" />
        </div>
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-8 rounded" />
          ))}
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="skeleton h-[460px] rounded-[var(--r-lg)] lg:col-span-7" />
        <div className="skeleton h-[460px] rounded-[var(--r-lg)] lg:col-span-5" />
      </div>
      <div className="skeleton h-[240px] rounded-[var(--r-lg)]" />
    </div>
  );
}
