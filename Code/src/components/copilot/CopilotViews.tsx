'use client';

/**
 * @file CopilotViews.tsx
 * @module components/copilot/CopilotViews
 *
 * The building blocks of "Ask the twin", shared by the inline panel
 * (components/twin/CopilotPanel.tsx) and the floating chat (CopilotLauncher.tsx):
 *
 *   Conversation   the questions, the tool steps each answer ran, and the answers
 *   QuestionBox    the input (Enter sends, Shift+Enter adds a line)
 *   Suggestions    starter questions built from the open run
 *   KeySettings    "use your own Anthropic key": a quiet link that opens a modal
 *                  dialog (KeyDialog), or the "Using your key" card once a key is set
 *
 * Every view instance makes its own element ids (useId), so the two copies of
 * the copilot on one page never collide (a duplicate id breaks label↔input
 * links for screen readers).
 *
 * TYPOGRAPHY: inside the dashboard these views inherit its `.dash` scope
 * (Poppins headings through `font-display`, Figtree text, `.num` = Figtree with
 * tabular figures). Nothing here uses a monospace face.
 *
 * SAFETY: replies are rendered as plain text (React escapes everything). No
 * HTML or markdown from the model is ever injected into the page. The API key
 * is only ever handed to the session hook (saveKey), which keeps it in this
 * tab's sessionStorage; it is never logged or rendered (only its first
 * characters, as `keyPreview`).
 */

import { useEffect, useId, useState, useSyncExternalStore, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowSquareOut, ChatCircleText, CheckCircle, Key, LockSimple, PaperPlaneTilt, ShieldCheck, WarningCircle, X } from '@phosphor-icons/react';
import { describeStep } from '@/lib/copilot/run';
import { COPILOT_LIMITS } from '@/lib/copilot/spec';
import { Button, cx } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/Modal';
import { looksLikeKey, type CopilotSession } from './useCopilotSession';

// ---------------------------------------------------------------------------
// Conversation
// ---------------------------------------------------------------------------

/** The conversation log. `compact` tightens spacing for the floating chat. */
export function Conversation({ session, compact = false }: { session: CopilotSession; compact?: boolean }) {
  const { turns, busy, label } = session;
  if (!turns.length) return null;
  return (
    <ol className={cx(compact ? 'space-y-4' : 'space-y-5')} aria-label="Conversation" aria-live="polite">
      {turns.map((t, i) => (
        <li key={i} className="space-y-2.5">
          {/* The visitor's question: right-aligned bubble in the AI's violet tint. */}
          <p className="rise-in ml-auto w-fit max-w-[88%] rounded-[18px] rounded-br-md bg-violet-soft px-3.5 py-2 text-[14px] font-medium text-violet-ink">{t.question}</p>

          {/* The tool steps Claude ran: proof that each number came from the engine. */}
          {t.steps.length > 0 && (
            <ul className="space-y-1" aria-label="Steps taken">
              {t.steps.map((s, j) => (
                <li key={j} className="pop-in flex items-center gap-1.5 text-[12.5px] text-muted" style={{ '--i': j } as CSSProperties}>
                  {/* Same 14px icon size as every other meta line in the copilot. */}
                  {s.ok ? (
                    <CheckCircle size={14} weight="fill" className="shrink-0 text-teal" aria-hidden />
                  ) : (
                    <WarningCircle size={14} weight="fill" className="shrink-0 text-ember" aria-hidden />
                  )}
                  {/* `.num`: tabular figures so the numbers in a step line up (Figtree in the dashboard). */}
                  <span className="num">{describeStep(s, label)}</span>
                </li>
              ))}
            </ul>
          )}

          {t.answer && <Answer text={t.answer} />}

          {/* Thinking indicator: only on the newest turn, only while waiting. */}
          {!t.answer && !t.error && !t.note && busy && i === turns.length - 1 && (
            <p className="flex items-center gap-2 text-[13px] text-muted" role="status">
              <span className="inline-flex gap-1" aria-hidden>
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-violet-fill [animation-delay:-0.3s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-violet-fill [animation-delay:-0.15s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-violet-fill" />
              </span>
              Running the twin…
            </p>
          )}
          {t.note && <p className="text-[12.5px] text-muted">{t.note}</p>}
          {t.error && (
            <p role="alert" className="rise-in flex gap-2 rounded-[var(--r-md)] border border-ember/20 bg-ember-soft px-3 py-2 text-[13px] text-ember-ink">
              <WarningCircle size={16} weight="fill" className="mt-px shrink-0" aria-hidden />
              <span>{t.error}</span>
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Renders a reply as plain paragraphs and "- " lists; stray markdown emphasis is dropped. */
function Answer({ text }: { text: string }) {
  // Group consecutive list lines into one list; everything else is a paragraph.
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
    <div className="rise-in space-y-2 rounded-[18px] rounded-bl-md border border-line bg-card px-4 py-3 text-[14px] leading-relaxed text-ink shadow-card">
      {blocks.map((b, i) =>
        b.list ? (
          <ul key={i} className="list-disc space-y-1 pl-5 marker:text-violet">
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

// ---------------------------------------------------------------------------
// Question box
// ---------------------------------------------------------------------------

/**
 * The question input. Keeps its own draft, so typing in one view does not echo
 * into the other. `inputRef` lets the floating chat focus it on open.
 *
 * Focus styling: the wrapper carries `data-field`, so globals.css draws ONE focus
 * state on the wrapper (violet border + soft halo) and none on the textarea inside.
 * No component-level ring or outline is added here, which is what used to double it.
 */
export function QuestionBox({ session, initialDraft = '', inputRef }: { session: CopilotSession; initialDraft?: string; inputRef?: React.Ref<HTMLTextAreaElement> }) {
  const id = useId();
  const [draft, setDraft] = useState(initialDraft);
  /** Sends the draft (if any, and if nothing is in flight), then clears it. */
  const send = () => {
    if (!draft.trim() || session.busy) return;
    session.ask(draft);
    setDraft('');
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends; Shift+Enter makes a new line (IME composition is left alone).
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };
  return (
    <form onSubmit={onSubmit}>
      <label htmlFor={`${id}-q`} className="sr-only">
        Your question
      </label>
      {/* data-field: the wrapper, not the textarea, shows the focus state (see above). */}
      <div data-field className="flex items-end gap-2 rounded-[18px] border border-line-2 bg-card p-1.5 pl-4 shadow-card transition-[border-color,box-shadow] duration-200">
        <textarea
          ref={inputRef}
          id={`${id}-q`}
          rows={1}
          value={draft}
          maxLength={COPILOT_LIMITS.maxQuestionChars}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Ask why it fails, or what a change would do…"
          // field-sizing grows the box with the text, up to max-h-40, then it scrolls.
          className="max-h-40 min-h-[38px] flex-1 resize-none border-0 bg-transparent py-2 text-[14.5px] leading-snug text-ink outline-none [field-sizing:content] placeholder:text-muted"
        />
        {/* Send: a 40px round brand button; the spinner replaces the icon while busy. */}
        <Button type="submit" variant="brand" size="sm" className="h-10 w-10 shrink-0 px-0" disabled={!draft.trim() || session.busy} loading={session.busy} aria-label="Ask">
          {!session.busy && <PaperPlaneTilt size={18} weight="fill" aria-hidden />}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------

/** Starter questions as tappable chips (or a stacked list in the wide layout). */
export function Suggestions({ session, layout = 'list' }: { session: CopilotSession; layout?: 'list' | 'chips' }) {
  return (
    <ul className={cx(layout === 'chips' ? 'flex flex-wrap gap-2' : 'space-y-2')}>
      {session.suggestions.map((s, i) => (
        <li key={s} className="pop-in" style={{ '--i': i } as CSSProperties}>
          <button
            type="button"
            disabled={session.busy}
            onClick={() => session.ask(s)}
            className={cx(
              'group flex items-center gap-2.5 border border-line bg-card text-left text-[13.5px] font-medium text-ink-2 shadow-card transition-[border-color,color,transform,box-shadow] duration-200',
              'hover:-translate-y-0.5 hover:border-violet hover:text-violet-ink disabled:pointer-events-none disabled:opacity-50',
              layout === 'chips' ? 'rounded-full px-3.5 py-1.5' : 'w-full rounded-[var(--r-md)] px-3.5 py-2.5',
            )}
          >
            {/* A speech-bubble icon: "ask this". 16px, the copilot's list-icon size. */}
            <ChatCircleText size={16} weight="duotone" className="shrink-0 text-violet transition-transform duration-200 group-hover:scale-110" aria-hidden />
            {s}
          </button>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Key settings
// ---------------------------------------------------------------------------

/**
 * "Use your own key": a quiet link that opens the key dialog, or, once a key is
 * saved, a small card with its first characters and a "Forget key" button.
 */
export function KeySettings({ session }: { session: CopilotSession }) {
  // Already on the visitor's own key: show it (first characters only) and a way out.
  if (session.modeKind === 'own-key') {
    return (
      <div className="rounded-[var(--r-md)] border border-teal/25 bg-teal-soft/60 px-3.5 py-3 text-[12.5px] text-ink-2">
        <p className="flex items-center gap-1.5 font-semibold text-teal-ink">
          <Key size={14} weight="duotone" aria-hidden /> Using your key (<span className="num">{session.keyPreview}</span>…)
        </p>
        <p className="mt-1 text-muted">Kept in this tab only and sent straight to Anthropic. Closing the tab forgets it.</p>
        <Button size="sm" variant="quiet" className="-ml-3 mt-1" icon={<X size={14} aria-hidden />} onClick={session.forgetKey}>
          Forget key
        </Button>
      </div>
    );
  }

  // On the free demo: a quiet link that opens the dialog (aria-haspopup tells AT it opens one).
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => session.setKeyFormOpen(true)}
        className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-2 underline decoration-line-2 underline-offset-2 transition-colors hover:text-violet-ink hover:decoration-violet"
      >
        <Key size={14} weight="duotone" aria-hidden /> Use your own Anthropic key
      </button>
      <KeyDialog session={session} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Key dialog (one per page)
// ---------------------------------------------------------------------------

/*
 * KeySettings appears twice on the workspace (inline panel + floating chat), and
 * both read the same `session.keyFormOpen`. Two dialogs must never open at once,
 * so mounted KeyDialogs register in this tiny store and only the FIRST one
 * renders. If that view unmounts, the next one takes over.
 */
const keyDialogOwners: string[] = [];
const keyDialogListeners = new Set<() => void>();
/** Notifies every KeyDialog that the owner list changed. */
const emitOwners = () => keyDialogListeners.forEach((l) => l());
/** useSyncExternalStore subscription. */
const subscribeOwners = (l: () => void) => {
  keyDialogListeners.add(l);
  return () => {
    keyDialogListeners.delete(l);
  };
};
/** The id of the KeyDialog that renders (a string, so the snapshot is stable). */
const currentOwner = () => keyDialogOwners[0] ?? null;

/**
 * The "Use your own Anthropic key" modal. Behaviour and security are exactly
 * those of the old inline form: password field, no autocomplete or spellcheck,
 * the same format check, and the key handed only to `session.saveKey` (which
 * stores it in this tab's sessionStorage).
 */
function KeyDialog({ session }: { session: CopilotSession }) {
  const id = useId();
  const [draft, setDraft] = useState('');
  const [invalid, setInvalid] = useState(false);

  // Register as a candidate owner while mounted; render only if first in line.
  useEffect(() => {
    keyDialogOwners.push(id);
    emitOwners();
    return () => {
      keyDialogOwners.splice(keyDialogOwners.indexOf(id), 1);
      emitOwners();
    };
  }, [id]);
  const owner = useSyncExternalStore(subscribeOwners, currentOwner, () => null);
  if (owner !== id) return null;

  /** Closes without saving, and forgets whatever was typed. */
  const close = () => {
    session.setKeyFormOpen(false);
    setDraft('');
    setInvalid(false);
  };

  /** Validates the format, then hands the key to the session (which closes the dialog). */
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const k = draft.trim();
    if (!looksLikeKey(k)) return setInvalid(true);
    session.saveKey(k);
    setDraft(''); // never keep the key in component state longer than needed
  };

  const formId = `${id}-form`;
  const helpId = `${id}-help`;

  return (
    <Modal
      open={session.keyFormOpen}
      onClose={close}
      size="sm"
      icon={<Key size={20} weight="duotone" />}
      title="Use your own Anthropic key"
      description="The copilot then runs on your Anthropic account instead of the free demo. Same answers, your own limits."
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={close}>
            Cancel
          </Button>
          {/* Submits the form below through the `form` attribute (the footer sits outside it). */}
          <Button type="submit" form={formId} variant="primary" size="sm" icon={<LockSimple size={15} weight="bold" aria-hidden />}>
            Use key
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate>
        {/* The demo is down: say so first, it is why the dialog may have opened by itself. */}
        {session.demoDown && (
          <p className="mb-4 flex gap-2 rounded-[var(--r-md)] border border-ember/20 bg-ember-soft px-3 py-2.5 text-[13px] text-ember-ink" role="status">
            <WarningCircle size={16} weight="fill" className="mt-px shrink-0" aria-hidden />
            <span>The free demo is unavailable right now. Your own key keeps the copilot working.</span>
          </p>
        )}

        <label htmlFor={`${id}-key`} className="block text-[13px] font-semibold text-ink">
          Anthropic API key
        </label>
        {/* type=password + autoComplete=off: never shown on screen, never saved by the browser. */}
        <input
          id={`${id}-key`}
          type="password"
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setInvalid(false);
          }}
          placeholder="sk-ant-…"
          aria-invalid={invalid || undefined}
          aria-describedby={helpId}
          className={cx(
            // One focus state comes from globals.css (border turns violet + soft halo).
            'mt-1.5 block h-11 w-full rounded-[var(--r-sm)] border bg-card px-3.5 text-[14px] text-ink transition-[border-color,box-shadow] duration-200 placeholder:text-muted',
            // Invalid: the border and halo stay ember even while focused (`!` beats the global violet focus rule).
            invalid ? 'border-ember focus-visible:border-ember! focus-visible:shadow-[0_0_0_3px_var(--ember-soft)]!' : 'border-line-2 hover:border-stone',
          )}
        />
        {/* Helper text, or the format error in its place (announced through aria-describedby). */}
        <p id={helpId} className={cx('mt-1.5 flex items-start gap-1.5 text-[12.5px] leading-relaxed', invalid ? 'text-ember-ink' : 'text-muted')}>
          {invalid ? (
            <>
              <WarningCircle size={14} weight="fill" className="mt-0.5 shrink-0" aria-hidden />
              That does not look like an Anthropic key (it starts with sk-ant-).
            </>
          ) : (
            <>
              <ShieldCheck size={14} weight="duotone" className="mt-0.5 shrink-0 text-teal" aria-hidden />
              Stays in this tab and goes only to api.anthropic.com. Never to our server; closing the tab forgets it.
            </>
          )}
        </p>

        {/* Where to get one. Opens a new tab; no referrer and no window.opener handed over. */}
        <a
          href="https://console.anthropic.com/settings/keys"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-violet-ink underline decoration-violet/30 underline-offset-2 transition-colors hover:decoration-violet"
        >
          Get a key at console.anthropic.com
          <ArrowSquareOut size={14} weight="bold" aria-hidden />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </form>
    </Modal>
  );
}
