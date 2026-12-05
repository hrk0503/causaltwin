'use client';

/**
 * @file useCopilotSession.ts
 * @module components/copilot/useCopilotSession
 *
 * One copilot conversation, shared by every view that shows it.
 *
 * WHY A HOOK
 * ----------
 * "Ask the twin" appears twice on the workspace: inline under the diagnosis and
 * in the floating chat (bottom-left). Both must show the SAME conversation, or
 * a question asked in one would vanish from the other. So the conversation
 * lives here, owned by TwinApp, and the views receive it as a prop.
 *
 * WHAT IT OWNS
 * ------------
 *   turns      the visible conversation (question, tool steps, answer or error)
 *   history    the exact API message history (append-only; thinking blocks kept)
 *   proofs     the demo server's signature of each assistant turn (see lib/copilot/proof.ts)
 *   mode/key   free demo vs the visitor's own key (sessionStorage only)
 *
 * A new analysis (new `runId`) starts a fresh conversation, so an answer about
 * one run is never mixed with another.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type Anthropic from '@anthropic-ai/sdk';
import type { AnalysisResult } from '@/engine/analyze';
import type { ToolName } from '@/lib/engine/protocol';
import { askCopilot, CopilotError, type CopilotMode, type CopilotStep } from '@/lib/copilot/run';

/** sessionStorage key: cleared when the tab closes, never sent to our server. */
const KEY_STORAGE = 'causaltwin.anthropic-key';

/** One question and everything that came back for it. */
export interface CopilotTurn {
  question: string;
  answer?: string;
  steps: CopilotStep[];
  note?: string;
  error?: string;
}

/** Loose format check so an obviously wrong paste is caught before any request. */
export const looksLikeKey = (k: string) => /^sk-ant-[A-Za-z0-9_-]{20,250}$/.test(k);

/** Reads the visitor's saved key; '' on the server or when storage is blocked. */
function readSavedKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return sessionStorage.getItem(KEY_STORAGE) ?? '';
  } catch {
    return ''; // storage blocked (private mode, strict settings)
  }
}

/** Everything a view needs to render and drive the conversation. */
export interface CopilotSession {
  turns: CopilotTurn[];
  busy: boolean;
  /** Starter questions built from this run, so they always make sense. */
  suggestions: string[];
  /** Which transport is in use right now. */
  modeKind: CopilotMode['kind'];
  /** The demo answered "not switched on / unavailable": the key form should be offered. */
  demoDown: boolean;
  keyFormOpen: boolean;
  /** First characters of the saved key, for "Using your key (sk-ant-api…)". */
  keyPreview: string;
  /** Maps a variable id or label to its display label (for tool-step lines). */
  label: (idOrLabel: string) => string;
  ask: (text: string) => void;
  newConversation: () => void;
  setKeyFormOpen: (open: boolean) => void;
  saveKey: (key: string) => void;
  forgetKey: () => void;
}

export function useCopilotSession({
  result,
  sourceName,
  runTool,
  runId,
}: {
  /** The open analysis; null while the first one is still running (asking is then disabled). */
  result: AnalysisResult | null;
  /** "CNC Line 4" or the uploaded file name, for the model's context. */
  sourceName: string;
  runTool: (name: ToolName, args: Record<string, unknown>) => Promise<unknown>;
  /** Changes with every completed analysis; a change starts a new conversation. */
  runId: number;
}): CopilotSession {
  // Lazy initialisers read storage once, on the client's first render.
  const [apiKey, setApiKey] = useState(readSavedKey);
  const [mode, setMode] = useState<'demo' | 'own-key'>(() => (readSavedKey() ? 'own-key' : 'demo'));
  const [keyFormOpen, setKeyFormOpen] = useState(false);
  const [demoDown, setDemoDown] = useState(false);
  const [turns, setTurns] = useState<CopilotTurn[]>([]);
  const [busy, setBusy] = useState(false);

  // API state that must not trigger renders: the raw history, the server's
  // signatures for it, and the controller of the request in flight.
  const history = useRef<Anthropic.Beta.BetaMessageParam[]>([]);
  const proofs = useRef<string[]>([]);
  const abort = useRef<AbortController | null>(null);
  // Bumped on every reset: an answer that arrives for an older conversation is dropped.
  const generation = useRef(0);
  // Number of turns asked in this conversation; gives each new turn its index synchronously.
  const turnCount = useRef(0);

  /** Clears the conversation and cancels anything in flight. */
  const newConversation = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    generation.current++;
    turnCount.current = 0;
    history.current = [];
    proofs.current = [];
    setTurns([]);
    setBusy(false);
  }, []);

  // A new analysis means a new conversation. (Effect, not render: it also
  // aborts a network request, which is a side effect.)
  useEffect(() => {
    // Resetting UI state when the analysis it describes is replaced is the
    // purpose of this effect, not a cascading update.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    newConversation();
  }, [runId, newConversation]);

  // Cancel a question still in flight when the page goes away.
  useEffect(() => () => abort.current?.abort(), []);

  const outcome = result?.variables.find((v) => v.id === result.outcomeId);

  const label = useCallback((s: string) => result?.variables.find((v) => v.id === s || v.label.toLowerCase() === s.toLowerCase())?.label ?? s, [result]);

  /** What Claude is told about the open analysis (data only, no instructions). */
  const context = useMemo(() => {
    if (!result) return '';
    const rows = result.variables.map((v) => `${v.id} | ${v.label} | ${v.unit || '-'} | ${v.kind}${v.actionable ? ' | operator controls it' : ''}`);
    return [
      `Data: ${sourceName}, ${result.dataset.samples} samples. ${result.experiments ? 'A simulator is attached, so experiments were run.' : 'No simulator is attached; conclusions rest on observational data only.'}`,
      `Failure flag: ${outcome?.label ?? result.outcomeId} (id ${result.outcomeId})`,
      'Variables (id | label | unit | kind | control):',
      ...rows,
    ].join('\n');
  }, [result, sourceName, outcome]);

  /** Starter questions built from this run, so they always make sense. */
  const suggestions = useMemo(() => {
    if (!result) return [];
    const root = result.attribution.contributions.find((c) => c.causal && c.contribution > 0)?.variableId;
    const lever = result.recommendation.fixes[0]?.variableId ?? result.variables.find((v) => v.actionable && v.id !== result.outcomeId)?.id;
    // The loudest decoy: the most correlated variable that experiments showed has no effect.
    const decoy = result.variables
      .filter((v) => v.id !== result.outcomeId && v.verdict === 'no-effect' && Math.abs(v.correlationWithOutcome) >= 0.2)
      .sort((a, b) => Math.abs(b.correlationWithOutcome) - Math.abs(a.correlationWithOutcome))[0];
    const out: string[] = [`Why is ${(outcome?.label ?? 'failure').toLowerCase()} going up?`];
    if (decoy) out.push(`${decoy.label} moves with failures. Is it a cause?`);
    if (lever) out.push(`What happens if we raise ${label(lever).toLowerCase()} by 20%?`);
    out.push('What is the smallest change that fixes this?');
    if (root && !lever) out.push(`How sure are you about ${label(root).toLowerCase()}?`);
    return out.slice(0, 4);
  }, [result, outcome, label]);

  // Own-key mode only counts when the stored key is well-formed; otherwise the demo is used.
  // Memoised so `ask` keeps a stable identity between renders.
  const effectiveMode = useMemo<CopilotMode>(() => (mode === 'own-key' && looksLikeKey(apiKey) ? { kind: 'own-key', apiKey } : { kind: 'demo' }), [mode, apiKey]);

  const ask = useCallback(
    async (text: string) => {
      const q = text.trim();
      // Nothing to ask about until the first analysis lands.
      if (!q || busy || !result) return;
      setBusy(true);
      const myGeneration = generation.current;
      // Position of this turn, taken synchronously (state updaters may run later).
      const index = turnCount.current++;
      setTurns((t) => [...t, { question: q, steps: [] }]);
      /** Patches this turn, unless the conversation was reset in the meantime. */
      const update = (patch: Partial<CopilotTurn>) => {
        if (myGeneration !== generation.current) return;
        setTurns((t) => t.map((turn, i) => (i === index ? { ...turn, ...patch } : turn)));
      };

      const controller = new AbortController();
      abort.current = controller;
      const steps: CopilotStep[] = [];
      try {
        const res = await askCopilot({
          mode: effectiveMode,
          history: history.current,
          proofs: proofs.current,
          question: q,
          context,
          runTool,
          signal: controller.signal,
          onStep: (s) => {
            steps.push(s);
            update({ steps: [...steps] });
          },
        });
        if (myGeneration !== generation.current) return; // reset while waiting
        history.current = res.history;
        proofs.current = res.proofs;
        update({ answer: res.text || undefined, steps: res.steps, note: res.note ?? (res.text ? undefined : 'No answer came back. Try rephrasing.') });
      } catch (e) {
        if ((e as Error).name === 'AbortError' || myGeneration !== generation.current) return;
        const err = e instanceof CopilotError ? e : new CopilotError('other', 'Something went wrong.');
        // The demo is off or out of budget: offer the visitor's own key right away.
        if (effectiveMode.kind === 'demo' && (err.code === 'not_configured' || err.code === 'unavailable')) {
          setDemoDown(true);
          setKeyFormOpen(true);
        }
        if (err.code === 'bad_key') setKeyFormOpen(true);
        update({ error: err.message });
      } finally {
        if (myGeneration === generation.current) setBusy(false);
      }
    },
    [busy, result, effectiveMode, context, runTool],
  );

  const saveKey = useCallback(
    (k: string) => {
      try {
        sessionStorage.setItem(KEY_STORAGE, k);
      } catch {
        /* storage blocked: the key still works until the page reloads */
      }
      setApiKey(k);
      setMode('own-key');
      setKeyFormOpen(false);
      newConversation(); // the demo's signed history cannot continue on another transport
    },
    [newConversation],
  );

  const forgetKey = useCallback(() => {
    try {
      sessionStorage.removeItem(KEY_STORAGE);
    } catch {
      /* nothing stored */
    }
    setApiKey('');
    setMode('demo');
    newConversation();
  }, [newConversation]);

  return {
    turns,
    // Until an analysis exists the copilot reports itself busy, which disables every send control.
    busy: busy || !result,
    suggestions,
    modeKind: effectiveMode.kind,
    demoDown,
    keyFormOpen,
    keyPreview: apiKey.slice(0, 10),
    label,
    ask,
    newConversation,
    setKeyFormOpen,
    saveKey,
    forgetKey,
  };
}
