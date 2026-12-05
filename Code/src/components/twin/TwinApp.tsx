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
 *
 * LAYOUT (enterprise dashboard)
 * -----------------------------
 *   ┌ top app bar: logo │ system switcher ············ Tour  New run  Upload  Report ┐
 *   ├ 2 px progress bar (only while the engine works) ───────────────────────────────┤
 *   │ section nav │ breadcrumb, page title + status chip, run meta                  │
 *   │  (≥1280 px) │ diagnosis card + 4 KPI cards                                     │
 *   │             │ causal graph (7/12)        │ details tabs (5/12)                 │
 *   │             │ failure rate over time                                           │
 *   │             │ ask the twin                                                     │
 *   │             │ limits of this result                                            │
 *   └─────────────┴──────────────────────────────────────────────────────────────────┘
 * White cards on the light grey canvas, hairline borders, colour only for meaning.
 *
 * LOADING
 * -------
 * - First load: skeleton cards in the real layout (shimmer; still with reduced motion).
 * - Re-run (scenario switch, New run, upload): the previous result stays on screen,
 *   dimmed and inert, while a slim bar runs under the top bar and the title shows an
 *   "Analysing…" chip. Nothing jumps when the answer lands.
 * - The `role="status"` line under the title announces progress and completion.
 *
 * MOTION
 * ------
 * Every completed run (`runId` changes) brings the cards in with a short GSAP
 * stagger, wrapped in `gsap.matchMedia('(prefers-reduced-motion: no-preference)')`.
 * The bottom-left corner of the viewport is left free for the copilot's floating
 * launcher (z-index 40); nothing here uses a z-index above 20.
 */

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import {
  ArrowsClockwise,
  CaretDown,
  CaretRight,
  ChartLine,
  ClockCounterClockwise,
  Check,
  CheckCircle,
  CircleNotch,
  Cloud,
  Compass,
  Cpu,
  Factory,
  FileCsv,
  FileText,
  Graph,
  Info,
  LinkSimple,
  List,
  ListMagnifyingGlass,
  Sparkle,
  SquaresFour,
  UploadSimple,
  WarningCircle,
} from '@phosphor-icons/react';
import type { Dataset, Intervention } from '@/engine/core/types';
import type { WhatIfResult } from '@/engine/causal/recommend';
import { SCENARIOS } from '@/engine/scenarios';
import { EngineClient } from '@/lib/engine/client';
import type { AnalysisPayload, EngineRequestBody, ToolName } from '@/lib/engine/protocol';
import { Button, cx } from '@/components/ui/primitives';
import { RiskTimeline } from '@/components/charts/RiskTimeline';
import { AccuracyPanel } from './AccuracyPanel';
import { CopilotPanel } from './CopilotPanel';
import { CopilotLauncher } from '@/components/copilot/CopilotLauncher';
import { useCopilotSession } from '@/components/copilot/useCopilotSession';
import { GuidedTour, type TourStep } from '@/components/tour/GuidedTour';
import { CorrelationPanel } from './CorrelationPanel';
import { DiagnosisBand } from './DiagnosisBand';
import { ExperimentLog } from './ExperimentLog';
import { FixPanel } from './FixPanel';
import { GraphPanel } from './GraphPanel';
import { ReportDialog } from './ReportDialog';
import { HistoryDialog } from './HistoryDialog';
import { historyStore, summarizeRun } from '@/lib/history/store';
import { UploadDialog } from './UploadDialog';
import { WhyPanel } from './WhyPanel';
import { Logo, Mark } from '@/components/ui/Mark';
import { Card, CardHeader, Chip, IconTile } from './visual/Card';
import { ScenarioSwitch } from './visual/ScenarioSwitch';
import { SectionDrawer, SectionNav, type SectionLink } from './visual/SectionNav';
import { UnderlineTabs } from './visual/UnderlineTabs';
import styles from './visual/twin.module.css';
import { starterFromParam } from '@/lib/copilot/starters';

// Register the React hook plugin once per bundle (a no-op if already registered).
gsap.registerPlugin(useGSAP);

/** Seeds whose runs we verified in the test suite; used as each scenario's default. */
const DEFAULT_SEED: Record<string, number> = { 'cnc-line-4': 11, 'checkout-api': 3 };
/** Rows simulated per built-in scenario run. */
const SAMPLES = 3000;

type Status = 'loading' | 'ready' | 'error';
type TabId = 'fix' | 'why' | 'experiments' | 'correlation' | 'accuracy';

/** Duotone icon per built-in system, shown in the switcher. */
const SCENARIO_ICON: Record<string, ReactNode> = {
  'cnc-line-4': <Factory size={16} weight="duotone" />,
  'checkout-api': <Cloud size={16} weight="duotone" />,
};
/** Icon for "your data" (an uploaded CSV). */
const UPLOAD_ICON = <FileCsv size={16} weight="duotone" />;

/** The left section navigation: one entry per card, in page order (ids are the cards' ids). */
const SECTIONS: SectionLink[] = [
  { id: 'overview', label: 'Overview', icon: <SquaresFour size={16} weight="duotone" /> },
  { id: 'graph', label: 'Causal graph', icon: <Graph size={16} weight="duotone" /> },
  { id: 'details', label: 'Details', icon: <ListMagnifyingGlass size={16} weight="duotone" /> },
  { id: 'timeline', label: 'Timeline', icon: <ChartLine size={16} weight="duotone" /> },
  { id: 'ask', label: 'Ask the twin', icon: <Sparkle size={16} weight="duotone" /> },
  { id: 'limits', label: 'Limits', icon: <Info size={16} weight="duotone" /> },
];

/** localStorage key remembering whether the reader hid the section panel. */
const NAV_STORAGE_KEY = 'ct-section-nav';
/** Same-tab signal that the panel choice changed (the `storage` event only fires in other tabs). */
const NAV_EVENT = 'ct-section-nav';
/** Duration of the panel ⇄ rail animation (ms); matches the column's CSS transition. */
const RAIL_MS = 300;
/** The breakpoint where the section panel exists (Tailwind `xl`). */
const WIDE_QUERY = '(min-width: 1280px)';
function readWide(): boolean {
  return window.matchMedia(WIDE_QUERY).matches;
}
function subscribeWide(onChange: () => void): () => void {
  const mq = window.matchMedia(WIDE_QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}
/** Whether the section panel is shown: open unless the reader hid it. */
function readNavOpen(): boolean {
  return window.localStorage.getItem(NAV_STORAGE_KEY) !== 'closed';
}
/** Re-reads the panel choice when it changes here or in another tab. */
function subscribeNav(onChange: () => void): () => void {
  window.addEventListener(NAV_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(NAV_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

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

/** The whole /twin workspace: toolbar, run context, results and the upload dialog. */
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
  /** The report format picker (opened from the toolbar's Report button). */
  const [reportOpen, setReportOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  // Identity of the run on screen, so the History window can mark it "Open now".
  const [currentKey, setCurrentKey] = useState<string | null>(null);
  // Section navigation. Wide screens: the left panel, which the menu button hides
  // and shows (remembered across visits, read through a tiny external store so the
  // server render, always "open", and the first client paint agree). Narrow
  // screens: a slide-in drawer.
  const navOpen = useSyncExternalStore(subscribeNav, readNavOpen, () => true);
  // Whether the screen is wide enough for the panel (≥1280 px); below that the menu opens the drawer.
  const isWide = useSyncExternalStore(subscribeWide, readWide, () => true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  /** The menu button: toggles the panel where there is one, else opens the drawer. */
  const toggleNav = useCallback(() => {
    if (readWide()) {
      // Hiding or showing the panel changes the content's width, so cards reflow and
      // the page height changes. Keep the reader's place: remember where the section
      // they are reading sits now, and put it back there after the reflow.
      const anchor = SECTIONS.map((s) => document.getElementById(s.id))
        .filter((el): el is HTMLElement => el !== null)
        .filter((el) => el.getBoundingClientRect().top <= 140)
        .pop();
      const before = anchor?.getBoundingClientRect().top ?? 0;
      window.localStorage.setItem(NAV_STORAGE_KEY, readNavOpen() ? 'closed' : 'open');
      window.dispatchEvent(new Event(NAV_EVENT));
      // The column animates for RAIL_MS, reflowing the cards on every frame, so the
      // anchor is held in place on every frame of the animation, not just once.
      if (anchor) {
        const start = performance.now();
        const hold = () => {
          const drift = anchor.getBoundingClientRect().top - before;
          if (Math.abs(drift) > 0.5) window.scrollBy({ top: drift, behavior: 'instant' });
          if (performance.now() - start < RAIL_MS + 80) requestAnimationFrame(hold);
        };
        requestAnimationFrame(hold);
      }
    } else {
      setDrawerOpen(true);
    }
  }, []);
  /** Increments with every completed analysis; used as a reset key for panels. */
  const [runId, setRunId] = useState(0);
  /** The results container whose children enter on every completed run. */
  const resultsRef = useRef<HTMLDivElement>(null);
  /** The sticky top bar: its live height keeps section jumps clear of it (see globals.css). */
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const header = headerRef.current;
    if (!header || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty('--ct-header-h', `${Math.ceil(header.getBoundingClientRect().height)}px`));
    ro.observe(header);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--ct-header-h');
    };
  }, []);
  /** A question carried over from the landing page (?ask=…), shown ready to send, never auto-sent. */
  const [askDraft, setAskDraft] = useState<string | null>(null);
  /** The guided tour: open from the toolbar, or automatically with ?tour=1. */
  const [tourOpen, setTourOpen] = useState(false);
  const [tourRequested, setTourRequested] = useState(false);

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
      // Every finished analysis goes into this browser's run history (a summary
      // only: never the data itself). Storage problems never break the analysis.
      try {
        const scenario = next.kind === 'scenario' ? SCENARIOS.find((s) => s.id === next.scenarioId) : undefined;
        const summary = summarizeRun(data.result, {
          source: next.kind === 'scenario' ? { kind: 'scenario', scenarioId: next.scenarioId, seed: next.seed } : { kind: 'upload' },
          sourceName: scenario ? splitName(scenario.name)[0] : next.kind === 'upload' ? next.name : 'Uploaded data',
          at: new Date(),
        });
        historyStore.addRun(summary);
        setCurrentKey(summary.key);
      } catch {
        setCurrentKey(null);
      }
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
    // One-shot hand-offs from the landing page. Read once, then removed from the
    // address bar, so a reload or a shared link does not replay them.
    // `?ask` is honoured only when it is exactly one of our own starter questions,
    // so a shared link can never pre-fill text we did not write (security review, 5 Dec).
    const ask = starterFromParam(params.get('ask'));
    const wantsTour = params.get('tour') === '1';
    // "Use your own CSV" on the landing page: open the upload dialog straight away.
    const wantsUpload = params.get('upload') === '1';
    // Strip `ask` even when it was refused, so a rejected value never lingers in the address bar.
    if (params.has('ask') || wantsTour || wantsUpload) {
      const clean = new URL(window.location.href);
      clean.searchParams.delete('ask');
      clean.searchParams.delete('tour');
      clean.searchParams.delete('upload');
      window.history.replaceState(null, '', clean);
    }
    // Reading the URL is a one-time sync with the browser on mount, not a cascading update.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (ask) setAskDraft(ask);
    if (wantsTour) setTourRequested(true);
    if (wantsUpload) setUploadOpen(true);
    const sid = SCENARIOS.some((s) => s.id === params.get('scenario')) ? params.get('scenario')! : 'cnc-line-4';
    const seedParam = Number(params.get('seed'));
    const seed = Number.isInteger(seedParam) && seedParam >= 1 && seedParam <= 1_000_000 ? seedParam : DEFAULT_SEED[sid];
    // Starting the worker job is the effect's purpose (syncing with an external
    // system); its loading-state update is intended, not a cascading render.
    runScenario(sid, seed);
  }, [runScenario]);

  const whatIf = useCallback((interventions: Intervention[]) => engine.current!.request<WhatIfResult>({ type: 'what-if', interventions }), []);
  /** Runs one copilot tool against the analysis held in the worker. */
  const runTool = useCallback((name: ToolName, args: Record<string, unknown>) => engine.current!.request<unknown>({ type: 'tool', name, args }), []);

  const onUpload = (dataset: Dataset, name: string) => {
    setUploadOpen(false);
    historyStore.log(
      'upload',
      `Uploaded ${name} (${dataset.variables.length} columns, ${(dataset.columns[0]?.length ?? 0).toLocaleString('en-US')} rows; analysed on this device)`,
    );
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

  // Panel entrance, once per completed analysis. Runs in a layout effect (via
  // useGSAP), so the panels are already at their start state on the first paint
  // of the new result. The targets are the results container's children, with
  // `data-enter-group` wrappers (the graph/tabs row) expanded into their own
  // children so each panel gets its own beat in the stagger.
  useGSAP(
    () => {
      const root = resultsRef.current;
      if (!root || runId === 0) return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const items = Array.from(root.children).flatMap((c) => (c.hasAttribute('data-enter-group') ? Array.from(c.children) : [c]));
        gsap.fromTo(
          items,
          // The copilot panel (#ask) only fades: a transform on it would briefly
          // re-anchor any position:fixed launcher it renders to the panel.
          { autoAlpha: 0, y: (_: number, el: Element) => (el.id === 'ask' ? 0 : 12) },
          { autoAlpha: 1, y: 0, duration: 0.5, ease: 'expo.out', stagger: 0.06, clearProps: 'opacity,visibility,transform' },
        );
      });
    },
    // Revert the previous run's tweens before starting the next run's.
    { dependencies: [runId], scope: resultsRef, revertOnUpdate: true },
  );

  const result = payload?.result;
  const scenario = source.kind === 'scenario' ? SCENARIOS.find((s) => s.id === source.scenarioId) : undefined;

  // One copilot conversation, shown both inline (#ask) and in the floating chat.
  // A new analysis (runId) starts a fresh conversation inside the hook.
  const copilot = useCopilotSession({
    result: result ?? null,
    sourceName: scenario?.name ?? (source.kind === 'upload' ? source.name : 'Uploaded data'),
    runTool,
    runId,
  });

  // A tour requested by link starts once the first analysis is on screen.
  useEffect(() => {
    if (!tourRequested || !result) return;
    // Opening the tour once the content it points at exists is the intent here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTourOpen(true);
    setTourRequested(false);
  }, [tourRequested, result]);

  /**
   * The guided tour's stops. Built from the open run, so the text is true for
   * it (an uploaded file has no simulator, hence no experiments).
   */
  const tourSteps: TourStep[] = [
    {
      target: 'diagnosis',
      title: 'The verdict, in one sentence',
      body: 'What rose, the root cause behind it, and the loud signal it ruled out. Every number on this page is computed in your browser, on this device.',
    },
    {
      target: 'graph',
      title: 'The causal graph it discovered',
      body: 'An arrow means “changing this changes that”. Pulses flow along the orange path into the failure. Yellow, dashed nodes are decoys: they move with failures, but changing them does nothing. Click any node to inspect it.',
    },
    {
      target: 'details',
      before: () => setTab('experiments'),
      title: result?.experiments ? 'It tested its own guesses' : 'Why it cannot run experiments here',
      body: result?.experiments
        ? 'Passive data cannot tell a cause from a coincidence, so an agent ran controlled experiments on the digital twin: hold one variable low, then high, with the same random seed, and compare the failures.'
        : 'An uploaded file comes without a simulator, so no experiments can be run. Some link directions stay unknown, and the app says so instead of guessing.',
    },
    {
      target: 'details',
      before: () => setTab('fix'),
      title: 'The smallest fix, with a range',
      body: 'Every lever you control is searched for the smallest change that brings risk to the target, with a 90% range. On simulated systems the fix is replayed to check the prediction. Drag a slider to try your own change.',
    },
    {
      target: 'timeline',
      title: 'Failure rate over time',
      body: 'The healthy past against the latest window. Select a variable in the graph to overlay it and see its drift for yourself.',
    },
    {
      target: 'ask',
      title: 'Ask the twin',
      body: 'Claude answers in plain language by running the engine’s own tools, and lists every simulation it ran. The same chat is one click away in the bottom-left corner.',
    },
  ];
  const overlayId = selected ?? result?.attribution.contributions.find((c) => c.causal && c.contribution > 0)?.variableId ?? null;
  const overlay = result?.variables.find((v) => v.id === overlayId && v.id !== result.outcomeId) ?? null;

  const tabs: { id: TabId; label: string }[] = [
    { id: 'fix', label: 'Fix' },
    { id: 'why', label: 'Why' },
    { id: 'experiments', label: 'Experiments' },
    { id: 'correlation', label: 'Correlation' },
    ...(result?.scoreAfter ? [{ id: 'accuracy' as const, label: 'Accuracy' }] : []),
  ];

  // Which option the switcher shows as selected, and its items (with icons).
  const switchValue = source.kind === 'scenario' ? source.scenarioId : 'upload';
  const switchItems = [
    ...SCENARIOS.map((s) => ({ id: s.id, label: s.name, icon: SCENARIO_ICON[s.id] ?? UPLOAD_ICON })),
    { id: 'upload', label: source.kind === 'upload' ? source.name : 'Your data', icon: UPLOAD_ICON },
  ];
  // Human name of the data source, for the report dialog.
  const sourceName = scenario?.name ?? (source.kind === 'upload' ? source.name : 'Uploaded data');
  const loading = status === 'loading';

  return (
    <div className="dash min-h-dvh bg-paper">
      {/* ── Top app bar ─────────────────────────────────────────────────── */}
      <header ref={headerRef} className="sticky top-0 z-20 border-b border-line bg-card">
        <div className="mx-auto flex min-h-14 max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 md:px-6">
          {/* Menu button: hides/shows the section panel on wide screens, opens the
              section drawer on narrow ones. Disabled until there are sections to show. */}
          <button
            type="button"
            onClick={toggleNav}
            disabled={!result}
            aria-label={isWide ? (navOpen ? 'Collapse the section panel' : 'Expand the section panel') : 'Open sections'}
            aria-controls={isWide ? 'section-nav' : 'section-drawer'}
            aria-expanded={isWide ? navOpen : drawerOpen}
            title={isWide ? (navOpen ? 'Collapse panel' : 'Expand panel') : 'Sections'}
            className="-ml-1.5 flex size-9 shrink-0 items-center justify-center rounded-[8px] text-ink-2 transition-colors duration-150 hover:bg-paper-2 hover:text-ink disabled:opacity-40"
          >
            <List size={20} weight="bold" aria-hidden />
          </button>
          {/* A flex link, so the mark and the wordmark sit on the same centre line as the
              menu button (an inline wrapper put them on the text baseline, a few px off). */}
          <Link href="/" aria-label="CausalTwin" className="-mx-1.5 -my-1 flex shrink-0 items-center rounded-[8px] px-1.5 py-1 transition-opacity duration-200 hover:opacity-80">
            {/* Phones get the mark alone, so the logo and the actions share one row. */}
            <Mark size={28} className="block sm:hidden" />
            {/* Wide screens: the wordmark folds away with the section rail, and back. */}
            <Logo size={28} className="max-sm:hidden" compact={!navOpen} compactWideOnly />
          </Link>
          {/* Hairline divider between the brand and the system switcher (desktop only). */}
          <span aria-hidden className="hidden h-6 w-px bg-line sm:block" />
          <div className="order-3 -mx-1 w-[calc(100%+8px)] overflow-x-auto px-1 py-0.5 sm:order-none sm:mx-0 sm:w-auto sm:px-0">
            <ScenarioSwitch
              label="System to diagnose"
              value={switchValue}
              onChange={(id) => (id === 'upload' ? setUploadOpen(true) : runScenario(id, DEFAULT_SEED[id] ?? 1))}
              items={switchItems}
            />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Button
              size="sm"
              variant="quiet"
              icon={<Compass size={16} weight="bold" />}
              disabled={!result}
              onClick={() => setTourOpen(true)}
              title="A one-minute guided tour of this page"
            >
              <span className="max-lg:sr-only">Tour</span>
            </Button>
            {/* Run history and activity log (this browser only). */}
            <Button
              size="sm"
              variant="quiet"
              icon={<ClockCounterClockwise size={16} weight="bold" />}
              onClick={() => setHistoryOpen(true)}
              aria-haspopup="dialog"
              title="Past runs, comparisons and the activity log (kept in this browser)"
            >
              <span className="max-lg:sr-only">History</span>
            </Button>
            {source.kind === 'scenario' && (
              <Button
                size="sm"
                variant="secondary"
                // The arrows turn while the engine works; the bar under the toolbar is the main feedback.
                icon={<ArrowsClockwise size={16} weight="bold" className={cx(loading && 'animate-spin')} />}
                disabled={loading}
                onClick={() => runScenario(source.scenarioId, Math.floor(Math.random() * 99_999) + 1)}
                title="Generate a fresh run of this system with a new random seed"
              >
                <span className="max-sm:sr-only">New run</span>
              </Button>
            )}
            <Button size="sm" variant="secondary" icon={<UploadSimple size={16} weight="bold" />} onClick={() => setUploadOpen(true)} className="max-md:hidden">
              Upload CSV
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon={<FileText size={16} weight="bold" />}
              disabled={!result}
              // Opens the format picker (PDF, CSV, JSON…), which does the download.
              onClick={() => setReportOpen(true)}
              aria-haspopup="dialog"
              title="Export the diagnosis as a report"
            >
              {/* Phones narrower than 400 px cannot fit five buttons and the logo on one row: icon only there. */}
              <span className="max-[399.98px]:sr-only">Report</span>
            </Button>
          </div>
        </div>
        {/* Slim indeterminate progress bar while the engine works (decorative;
            the status line under the page title announces progress). */}
        {loading && (
          <div aria-hidden className="absolute inset-x-0 -bottom-px h-[2px]">
            <div className={styles.progress} />
          </div>
        )}
      </header>

      <div
        className={cx(
          'mx-auto max-w-[1600px] px-4 md:px-6 xl:grid xl:gap-6 xl:transition-[grid-template-columns] xl:duration-300 xl:ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none',
          navOpen ? 'xl:grid-cols-[208px_minmax(0,1fr)]' : 'xl:grid-cols-[40px_minmax(0,1fr)]',
        )}
      >
        {/* ── Section nav (≥1280 px): sticky, follows the scroll. The menu button folds
            it into an icon-only rail (40 px: the icons stay, the labels slide away). ── */}
        <aside className="hidden min-w-0 xl:block">
          <div className="sticky top-[57px] pt-6">{result && <SectionNav id="section-nav" links={SECTIONS} label="Sections" collapsed={!navOpen} />}</div>
        </aside>
        {/* ── The same list as a slide-in drawer (narrow screens) ─────────── */}
        {result && <SectionDrawer id="section-drawer" open={drawerOpen} onClose={() => setDrawerOpen(false)} links={SECTIONS} label="Sections" />}

        <main id="main" className="min-w-0 space-y-6 pb-32 pt-6">
          <PageHeader source={source} result={result ?? null} status={status} />

          {status === 'error' && (
            <Card className="flex flex-wrap items-center justify-between gap-3 border-ember-fill/40 bg-ember-soft px-5 py-4" role="alert">
              <p className="flex items-center gap-2 text-[14px] font-medium text-ember-ink">
                <WarningCircle size={20} weight="duotone" aria-hidden className="shrink-0" />
                {error}
              </p>
              {source.kind === 'scenario' && (
                <Button size="sm" variant="primary" onClick={() => runScenario(source.scenarioId, source.seed)}>
                  Try again
                </Button>
              )}
            </Card>
          )}

          {!result ? (
            status !== 'error' && <LoadingSkeleton />
          ) : (
            <div
              ref={resultsRef}
              // Re-run: the previous result stays in place, dimmed and inert (no clicks, no focus).
              inert={loading}
              aria-busy={loading}
              className={cx('space-y-6 transition-opacity duration-300', loading && 'opacity-50')}
            >
              <div id="overview" data-tour="diagnosis">
                <DiagnosisBand key={runId} result={result} />
              </div>

              <div className="grid gap-6 lg:grid-cols-12" data-enter-group>
                <Card id="graph" className="min-w-0 overflow-hidden lg:col-span-7" data-tour="graph" aria-labelledby="graph-heading">
                  <GraphPanel result={result} selectedId={selected} onSelect={setSelected} />
                </Card>
                <Card id="details" className="min-w-0 overflow-hidden lg:col-span-5" data-tour="details" aria-label="Diagnosis details">
                  <div className="border-b border-line px-5">
                    <UnderlineTabs items={tabs} value={tab} onChange={setTab} label="Diagnosis details" idBase="details" />
                  </div>
                  {tabs.map((t) => (
                    <div
                      key={t.id}
                      id={`details-panel-${t.id}`}
                      role="tabpanel"
                      hidden={t.id !== tab}
                      aria-labelledby={`details-tab-${t.id}`}
                      tabIndex={0}
                      // The panel is focusable (WAI-ARIA tabs); its violet focus ring is drawn inside.
                      className="p-5 focus-visible:outline-offset-[-6px]"
                    >
                      {/* Content mounts only for the active tab; the wrapper's entrance
                          animation therefore plays exactly when the tab changes. */}
                      {t.id === tab && (
                        <div className={styles.tabEnter}>
                          {t.id === 'fix' && <FixPanel key={runId} result={result} whatIf={whatIf} />}
                          {t.id === 'why' && <WhyPanel result={result} />}
                          {t.id === 'experiments' && <ExperimentLog result={result} />}
                          {t.id === 'correlation' && <CorrelationPanel result={result} />}
                          {t.id === 'accuracy' && <AccuracyPanel result={result} />}
                        </div>
                      )}
                    </div>
                  ))}
                </Card>
              </div>

              <Card id="timeline" className="p-5" data-tour="timeline" aria-labelledby="timeline-heading">
                <CardHeader
                  icon={<ChartLine size={20} weight="duotone" />}
                  // Ember tile: this chart is about the failure.
                  tone="ember"
                  title="Failure rate over time"
                  titleId="timeline-heading"
                  subtitle={
                    overlay ? (
                      <>
                        Overlay: <span className="font-semibold text-signal">{overlay.label}</span>. Select another variable in the graph to compare.
                      </>
                    ) : (
                      'Select a variable in the graph to overlay it.'
                    )
                  }
                />
                <div className="mt-4">
                  <RiskTimeline
                    series={payload.series}
                    windows={result.windows}
                    events={result.dataset.events}
                    overlay={overlay}
                    outcomeLabel={result.variables.find((v) => v.id === result.outcomeId)?.label ?? 'Failure'}
                    drawKey={runId}
                  />
                </div>
              </Card>

              {/* The shared conversation (also in the floating chat); reset per analysis by the hook. */}
              <Card id="ask" className="p-5" data-tour="ask">
                <CopilotPanel session={copilot} />
              </Card>

              <Card as="div" id="limits" className="ct-anchor">
                <details className="group text-[14px] text-ink-2">
                  <summary className="flex cursor-pointer select-none list-none items-center gap-3 rounded-[12px] px-5 py-4 [&::-webkit-details-marker]:hidden">
                    {/* Caution tile: limits are "read with care", not errors. */}
                    <IconTile tone="caution">
                      <Info size={20} weight="duotone" />
                    </IconTile>
                    <span className="font-display text-[16px] leading-6 text-ink">Limits of this result</span>
                    <span className="text-[13px] text-muted max-sm:hidden">{result.narrative.caveats.length + result.assumptions.length} notes on how to read it</span>
                    <CaretDown size={16} weight="bold" aria-hidden className="ml-auto text-muted transition-transform duration-300 ease-[var(--ease-out)] group-open:rotate-180" />
                  </summary>
                  <ul className="list-disc space-y-2 border-t border-line px-5 py-4 pl-[68px] leading-relaxed marker:text-caution">
                    {[...result.narrative.caveats, ...result.assumptions].map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </details>
              </Card>
            </div>
          )}
        </main>
      </div>

      <UploadDialog open={uploadOpen} onClose={() => setUploadOpen(false)} onAnalyze={onUpload} onDownloadSample={downloadCsv} />

      {/* Report format picker (PDF, CSV, JSON…); mounted once a result exists. */}
      {result && (
        <ReportDialog
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          result={result}
          sourceName={sourceName}
          onExported={(file) => historyStore.log('report', `Exported ${file} (${sourceName})`)}
        />
      )}
      <HistoryDialog open={historyOpen} onClose={() => setHistoryOpen(false)} onReopen={(id, seed) => runScenario(id, seed)} currentKey={currentKey} />

      {/* Floating chat (bottom-left), sharing the inline panel's conversation. Keyed on the
          carried-over question so the question box mounts with it already filled in. */}
      <CopilotLauncher key={askDraft ?? 'chat'} session={copilot} initialDraft={askDraft ?? undefined} defaultOpen={!!askDraft} />

      <GuidedTour steps={tourSteps} open={tourOpen} onClose={() => setTourOpen(false)} />
    </div>
  );
}

/** "CNC Line 4 · spindle overheat" → ["CNC Line 4", "Spindle overheat"]. */
function splitName(name: string): [string, string] {
  const [short, ...rest] = name.split(' · ');
  const detail = rest.join(', ');
  // Sentence case for the detail, which is shown on its own line.
  return [short, detail ? detail[0].toUpperCase() + detail.slice(1) : ''];
}

/**
 * The page header: breadcrumb, title with a status chip, a one-line description
 * and the run meta. The meta line is the workspace's `role="status"` region, so
 * "Analysing…" and the finished summary are announced once each.
 */
function PageHeader({ source, result, status }: { source: Source; result: AnalysisPayload['result'] | null; status: Status }) {
  const scenario = source.kind === 'scenario' ? SCENARIOS.find((s) => s.id === source.scenarioId) : undefined;
  const [title, detail] = scenario ? splitName(scenario.name) : [source.kind === 'upload' ? source.name : 'Your data', ''];
  const loading = status === 'loading';
  // The status chip mirrors the diagnosis: teal when a root cause was found.
  const hasRoot = !!result?.attribution.contributions.some((c) => c.causal && c.contribution > 0);
  // A link back to exactly this run (scenario runs only; uploads never leave the device).
  const [copied, setCopied] = useState(false);
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      historyStore.log('link', `Copied the link to ${title}${source.kind === 'scenario' ? ` run #${source.seed}` : ''}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard refused (permissions, insecure context): nothing to undo.
    }
  };

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {/* Breadcrumb: where this run sits (Systems / system / run). */}
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted">
            <li>Systems</li>
            <li aria-hidden className="flex">
              <CaretRight size={12} weight="bold" />
            </li>
            <li className="min-w-0 truncate">{source.kind === 'scenario' ? title : 'Your data'}</li>
            <li aria-hidden className="flex">
              <CaretRight size={12} weight="bold" />
            </li>
            <li aria-current="page" className="num min-w-0 truncate font-medium text-ink-2">
              {source.kind === 'scenario' ? `Run #${source.seed}` : title}
            </li>
          </ol>
        </nav>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
          {/* Page title: Poppins 600 at 26 px, the largest text on the page. */}
          <h1 className="min-w-0 break-words font-display text-[24px] leading-8 text-ink sm:text-[26px]">{title}</h1>
          {loading ? (
            <Chip tone="signal" icon={<CircleNotch size={14} weight="bold" className="animate-spin" />}>
              Analysing…
            </Chip>
          ) : status === 'error' ? (
            <Chip tone="ember" icon={<WarningCircle size={14} weight="bold" />}>
              Analysis failed
            </Chip>
          ) : result ? (
            <Chip tone={hasRoot ? 'teal' : 'stone'} icon={<CheckCircle size={14} weight="bold" />}>
              {hasRoot ? 'Root cause found' : 'No single root cause'}
            </Chip>
          ) : null}
        </div>

        {(detail || scenario) && (
          <p className="mt-1 text-[14px] leading-6 text-ink-2">
            {detail && <span className="font-medium text-ink">{detail}. </span>}
            {scenario?.tagline}
          </p>
        )}

        {/* Run meta + live status for screen readers. */}
        <p role="status" aria-live="polite" className="mt-2 flex items-center gap-2 text-[13px] text-muted">
          <Cpu size={16} weight="duotone" aria-hidden className="shrink-0" />
          <span className="num">
            {loading
              ? source.kind === 'scenario'
                ? `Analysing ${SAMPLES.toLocaleString('en-US')} samples on this device…`
                : 'Analysing your file on this device…'
              : result
                ? `Analysed ${result.dataset.samples.toLocaleString('en-US')} samples in ${(result.stats.durationMs / 1000).toFixed(1)} s, on this device`
                : ''}
          </span>
        </p>
      </div>

      {source.kind === 'scenario' && (
        <Button
          size="sm"
          variant="secondary"
          icon={copied ? <Check size={16} weight="bold" className="text-teal" /> : <LinkSimple size={16} weight="bold" />}
          onClick={copyLink}
          title="Copy a link that reproduces this exact run"
        >
          {/* The label itself confirms the copy (no toast needed). */}
          {copied ? 'Link copied' : 'Copy link'}
        </Button>
      )}
    </div>
  );
}

/** One skeleton card: a header (tile + title bar) above a content block of the given height. */
function SkeletonCard({ className, body }: { className?: string; body: string }) {
  return (
    <Card as="div" className={cx('p-5', className)}>
      <div className="flex items-center gap-3">
        <div className="skeleton h-8 w-8 rounded-[8px]" />
        <div className="skeleton h-4 w-36 rounded-[6px]" />
      </div>
      <div className={cx('skeleton mt-5 w-full rounded-[8px]', body)} />
    </Card>
  );
}

/**
 * First-load placeholder: white cards in the exact grid of the final layout,
 * each with a shimmering header and body, so nothing jumps when the first answer
 * lands. Decorative (aria-hidden); the status line announces the progress.
 */
function LoadingSkeleton() {
  return (
    <div className="space-y-6" aria-hidden>
      {/* Diagnosis card: two text lines and a paragraph. */}
      <Card as="div" className="p-5">
        <div className="flex items-center gap-3">
          <div className="skeleton h-8 w-8 rounded-[8px]" />
          <div className="skeleton h-4 w-28 rounded-[6px]" />
        </div>
        <div className="skeleton mt-5 h-6 w-[min(640px,90%)] rounded-[6px]" />
        <div className="skeleton mt-3 h-4 w-[min(820px,100%)] rounded-[6px]" />
        <div className="skeleton mt-2 h-4 w-[min(560px,80%)] rounded-[6px]" />
      </Card>
      {/* KPI row: four stat cards. */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Card as="div" key={i} className="p-4">
            <div className="skeleton h-4 w-24 rounded-[6px]" />
            <div className="skeleton mt-4 h-8 w-20 rounded-[6px]" />
            <div className="skeleton mt-3 h-3.5 w-32 max-w-full rounded-[6px]" />
          </Card>
        ))}
      </div>
      {/* Graph and details, same 7/5 split as the real row. */}
      <div className="grid gap-6 lg:grid-cols-12">
        <SkeletonCard className="lg:col-span-7" body="h-[420px]" />
        <SkeletonCard className="lg:col-span-5" body="h-[420px]" />
      </div>
      <SkeletonCard body="h-[200px]" />
    </div>
  );
}
