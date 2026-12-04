'use client';

/**
 * @file CopilotPanel.tsx
 * @module components/twin/CopilotPanel
 *
 * "Ask the twin": questions in plain language, answered by Claude using the
 * engine's own tools. Each answer lists the tool steps it took, so a reader can
 * see that a number came from a simulation, not from the language model.
 *
 * Two modes:
 *   - Free demo (default): goes through /api/copilot on the project's capped key.
 *   - Your own key: the key stays in this tab (sessionStorage) and requests go
 *     straight to Anthropic. Offered automatically when the demo is unavailable.
 *
 * Replies are rendered as plain text (React escapes everything); no HTML or
 * markdown from the model is ever injected into the page.
 */

import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowUp, CheckCircle, Key, Sparkle, WarningCircle, X } from '@phosphor-icons/react';
import type Anthropic from '@anthropic-ai/sdk';
import type { AnalysisResult } from '@/engine/analyze';
import type { ToolName } from '@/lib/engine/protocol';
import { askCopilot, CopilotError, describeStep, type CopilotMode, type CopilotStep } from '@/lib/copilot/run';
import { COPILOT_LIMITS } from '@/lib/copilot/spec';
import { Badge, Button, cx } from '@/components/ui/primitives';

/** sessionStorage key: cleared when the tab closes, never sent to our server. */
const KEY_STORAGE = 'causaltwin.anthropic-key';

interface Turn {
  question: string;
  answer?: string;
  steps: CopilotStep[];
  note?: string;
  error?: string;
}

/** Reads the visitor's saved key (only ever called in the browser). */
function readSavedKey(): string {
  try {
    return sessionStorage.getItem(KEY_STORAGE) ?? '';
  } catch {
    return ''; // storage blocked (private mode, strict settings)
  }
}

/** Loose format check so an obviously wrong paste is caught before any request. */
const looksLikeKey = (k: string) => /^sk-ant-[A-Za-z0-9_-]{20,250}$/.test(k);

export function CopilotPanel({
  result,
  sourceName,
  runTool,
}: {
  result: AnalysisResult;
  /** "CNC line 4" or the uploaded file name, for the model's context. */
  sourceName: string;
  runTool: (name: ToolName, args: Record<string, unknown>) => Promise<unknown>;
}) {
  const [apiKey, setApiKey] = useState(readSavedKey);
  const [mode, setMode] = useState<'demo' | 'own-key'>(() => (readSavedKey() ? 'own-key' : 'demo'));
  const [keyFormOpen, setKeyFormOpen] = useState(false);
  const [demoDown, setDemoDown] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const history = useRef<Anthropic.Beta.BetaMessageParam[]>([]);
  // The demo server's signature of each assistant turn; sent back so it can
  // check the history is genuine. Empty in own-key mode.
  const proofs = useRef<string[]>([]);
  const abort = useRef<AbortController | null>(null);
  const logEnd = useRef<HTMLDivElement>(null);

  // Cancel a question still in flight if the panel goes away (new analysis, page change).
  useEffect(() => () => abort.current?.abort(), []);

  const label = (s: string) => result.variables.find((v) => v.id === s || v.label.toLowerCase() === s.toLowerCase())?.label ?? s;
  const outcome = result.variables.find((v) => v.id === result.outcomeId);

  /** What Claude is told about the open analysis (data only, no instructions). */
  const context = useMemo(() => {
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
    // `label` only reads `result`, which is already a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, outcome]);

  const effectiveMode: CopilotMode = mode === 'own-key' && looksLikeKey(apiKey) ? { kind: 'own-key', apiKey } : { kind: 'demo' };

  async function ask(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true);
    setQuestion('');
    const index = turns.length;
    setTurns((t) => [...t, { question: q, steps: [] }]);
    const update = (patch: Partial<Turn>) => setTurns((t) => t.map((turn, i) => (i === index ? { ...turn, ...patch } : turn)));
    requestAnimationFrame(() => logEnd.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));

    abort.current = new AbortController();
    const steps: CopilotStep[] = [];
    try {
      const res = await askCopilot({
        mode: effectiveMode,
        history: history.current,
        proofs: proofs.current,
        question: q,
        context,
        runTool,
        signal: abort.current.signal,
        onStep: (s) => {
          steps.push(s);
          update({ steps: [...steps] });
        },
      });
      history.current = res.history;
      proofs.current = res.proofs;
      update({ answer: res.text || undefined, steps: res.steps, note: res.note ?? (res.text ? undefined : 'No answer came back. Try rephrasing.') });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      const err = e instanceof CopilotError ? e : new CopilotError('other', 'Something went wrong.');
      // The demo is off or out of budget: offer the visitor's own key right away.
      if (effectiveMode.kind === 'demo' && (err.code === 'not_configured' || err.code === 'unavailable')) {
        setDemoDown(true);
        setKeyFormOpen(true);
      }
      if (err.code === 'bad_key') setKeyFormOpen(true);
      update({ error: err.message });
    } finally {
      setBusy(false);
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    ask(question);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends; Shift+Enter makes a new line (IME composition is left alone).
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      ask(question);
    }
  };

  const newConversation = () => {
    abort.current?.abort();
    history.current = [];
    proofs.current = [];
    setTurns([]);
    setBusy(false);
  };

  return (
    <div className="grid gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            <Sparkle size={16} weight="fill" className="text-ember" aria-hidden />
            Ask the twin
          </h2>
          <div className="flex items-center gap-1.5">
            <Badge tone={effectiveMode.kind === 'own-key' ? 'teal' : 'stone'}>{effectiveMode.kind === 'own-key' ? 'your key' : 'free demo'}</Badge>
            {turns.length > 0 && (
              <Button size="sm" variant="quiet" onClick={newConversation}>
                New conversation
              </Button>
            )}
          </div>
        </div>
        <p className="mt-1 text-[13px] text-muted">
          Claude answers with the engine’s own tools. Each answer shows the steps it ran, so every number traces back to the analysis above.
        </p>

        {/* Conversation */}
        {turns.length > 0 && (
          <ol className="mt-4 space-y-5" aria-label="Conversation" aria-live="polite">
            {turns.map((t, i) => (
              <li key={i} className="space-y-2.5">
                <p className="ml-auto w-fit max-w-[85%] rounded-[var(--r-md)] bg-paper-2 px-3.5 py-2 text-[13.5px] text-ink">{t.question}</p>
                {t.steps.length > 0 && (
                  <ul className="space-y-1" aria-label="Steps taken">
                    {t.steps.map((s, j) => (
                      <li key={j} className="num flex items-center gap-1.5 text-[12px] text-muted">
                        {s.ok ? <CheckCircle size={13} className="text-teal" aria-hidden /> : <WarningCircle size={13} className="text-ember" aria-hidden />}
                        {describeStep(s, label)}
                      </li>
                    ))}
                  </ul>
                )}
                {t.answer && <Answer text={t.answer} />}
                {!t.answer && !t.error && !t.note && busy && i === turns.length - 1 && (
                  <p className="flex items-center gap-2 text-[13px] text-muted" role="status">
                    <span className="inline-flex gap-1" aria-hidden>
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ink-2" />
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ink-2 [animation-delay:150ms]" />
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ink-2 [animation-delay:300ms]" />
                    </span>
                    Working it out…
                  </p>
                )}
                {t.note && <p className="text-[12.5px] text-muted">{t.note}</p>}
                {t.error && (
                  <p role="alert" className="rounded-[var(--r-md)] bg-ember-soft px-3 py-2 text-[13px] text-ember-ink">
                    {t.error}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
        <div ref={logEnd} />

        {/* Question box */}
        <form onSubmit={onSubmit} className="mt-4">
          <label htmlFor="copilot-question" className="sr-only">
            Your question
          </label>
          <div className="flex items-end gap-2 rounded-[var(--r-md)] border border-line-2 bg-card p-1.5 pl-3.5 transition-colors focus-within:border-ink-2">
            <textarea
              id="copilot-question"
              rows={1}
              value={question}
              maxLength={COPILOT_LIMITS.maxQuestionChars}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Ask why it fails, or what a change would do…"
              className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent py-2 text-[14px] text-ink outline-none [field-sizing:content] placeholder:text-muted"
            />
            <Button type="submit" variant="primary" size="sm" className="h-9 w-9 shrink-0 px-0" disabled={!question.trim() || busy} loading={busy} aria-label="Ask">
              {!busy && <ArrowUp size={16} weight="bold" />}
            </Button>
          </div>
        </form>
      </div>

      {/* Side column: starters and key settings */}
      <div className="space-y-5">
        <div>
          <h3 className="text-[13px] font-medium text-ink">Try asking</h3>
          <ul className="mt-2 space-y-1.5">
            {suggestions.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => ask(s)}
                  className="w-full rounded-[var(--r-sm)] border border-line bg-paper px-3 py-2 text-left text-[13px] text-ink-2 transition-colors hover:border-ink-2 hover:text-ink disabled:opacity-50"
                >
                  {s}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <KeySettings
          open={keyFormOpen}
          onOpenChange={setKeyFormOpen}
          demoDown={demoDown}
          savedKey={apiKey}
          usingOwnKey={effectiveMode.kind === 'own-key'}
          onSave={(k) => {
            try {
              sessionStorage.setItem(KEY_STORAGE, k);
            } catch {
              /* storage blocked: the key still works until the page reloads */
            }
            setApiKey(k);
            setMode('own-key');
            newConversation();
          }}
          onForget={() => {
            try {
              sessionStorage.removeItem(KEY_STORAGE);
            } catch {
              /* nothing stored */
            }
            setApiKey('');
            setMode('demo');
            newConversation();
          }}
        />
      </div>
    </div>
  );
}

/** Renders a reply as plain paragraphs and "- " lists; stray markdown emphasis is dropped. */
function Answer({ text }: { text: string }) {
  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const raw of text.replace(/\*\*|__/g, '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const isItem = /^[-•*]\s+/.test(line);
    const content = line.replace(/^[-•*]\s+/, '').replace(/^#+\s*/, '');
    const last = blocks[blocks.length - 1];
    if (last && last.list === isItem && isItem) last.lines.push(content);
    else blocks.push({ list: isItem, lines: [content] });
  }
  return (
    <div className="space-y-2 text-[14px] leading-relaxed text-ink">
      {blocks.map((b, i) =>
        b.list ? (
          <ul key={i} className="list-disc space-y-1 pl-5 marker:text-muted">
            {b.lines.map((l, j) => (
              <li key={j}>{l}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>{b.lines[0]}</p>
        ),
      )}
    </div>
  );
}

function KeySettings({
  open,
  onOpenChange,
  demoDown,
  savedKey,
  usingOwnKey,
  onSave,
  onForget,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  demoDown: boolean;
  savedKey: string;
  usingOwnKey: boolean;
  onSave: (key: string) => void;
  onForget: () => void;
}) {
  const [draft, setDraft] = useState('');
  const [invalid, setInvalid] = useState(false);

  if (usingOwnKey) {
    return (
      <div className="rounded-[var(--r-md)] border border-line px-3.5 py-3 text-[12.5px] text-ink-2">
        <p className="flex items-center gap-1.5 font-medium text-ink">
          <Key size={14} aria-hidden /> Using your key ({savedKey.slice(0, 10)}…)
        </p>
        <p className="mt-1 text-muted">Kept in this tab only and sent straight to Anthropic. Closing the tab forgets it.</p>
        <Button size="sm" variant="quiet" className="-ml-3 mt-1" icon={<X size={14} />} onClick={onForget}>
          Forget key
        </Button>
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink-2 underline decoration-line-2 underline-offset-2 hover:text-ink hover:decoration-ink"
      >
        <Key size={14} aria-hidden /> Use your own Anthropic key
      </button>
    );
  }

  return (
    <form
      className="rounded-[var(--r-md)] border border-line px-3.5 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        const k = draft.trim();
        if (!looksLikeKey(k)) return setInvalid(true);
        onSave(k);
        setDraft('');
      }}
    >
      {demoDown && <p className="mb-2 text-[12.5px] text-ember-ink">The free demo is unavailable right now. Your own key keeps the copilot working.</p>}
      <label htmlFor="own-key" className="text-[13px] font-medium text-ink">
        Your Anthropic API key
      </label>
      <input
        id="own-key"
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          setInvalid(false);
        }}
        placeholder="sk-ant-…"
        aria-invalid={invalid || undefined}
        aria-describedby="own-key-help"
        className={cx('mt-1.5 block h-9 w-full rounded-[var(--r-sm)] border bg-card px-3 font-mono text-[12.5px]', invalid ? 'border-ember' : 'border-line-2')}
      />
      <p id="own-key-help" className={cx('mt-1.5 text-[12px]', invalid ? 'text-ember-ink' : 'text-muted')}>
        {invalid
          ? 'That does not look like an Anthropic key (it starts with sk-ant-).'
          : 'Stays in this tab (session storage) and goes only to api.anthropic.com. Never to our server.'}
      </p>
      <div className="mt-2 flex gap-1.5">
        <Button type="submit" size="sm" variant="primary">
          Use key
        </Button>
        <Button size="sm" variant="quiet" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
