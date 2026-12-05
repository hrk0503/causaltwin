'use client';

/**
 * @file CopilotLauncher.tsx
 * @module components/copilot/CopilotLauncher
 *
 * The floating "Ask the twin" chat, pinned to the bottom-left corner of every
 * page: a round launcher button that opens a chat sheet.
 *
 * TWO MODES
 * ---------
 *   With a `session` (the /twin workspace): the full copilot, sharing its
 *     conversation with the inline panel (see useCopilotSession).
 *   Without one (the landing page): no analysis exists yet, so the sheet
 *     introduces the copilot and its starter questions open the workspace with
 *     the question ready to send (/twin?ask=…). Nothing is sent automatically:
 *     the visitor presses send, so no AI spend happens on a page load.
 *
 * MOTION
 * ------
 *   - The sheet grows out of the button as a circle reveal (.copilot-sheet in
 *     globals.css), and its sections rise in one after another on every open.
 *   - The icon morphs between sparkle and close with a rotate + scale.
 *   - The button rings three times after load, then rests (no endless loop).
 *   - A one-time greeting bubble appears once per tab session.
 *   All of it collapses to instant under prefers-reduced-motion.
 *
 * ACCESSIBILITY
 * -------------
 *   - The button is a disclosure: aria-expanded + aria-controls.
 *   - The sheet is a non-modal dialog (role="dialog", labelled by its title):
 *     the page behind stays usable. When closed it is `inert`, so it can't be
 *     focused or clicked.
 *   - Opening moves focus to the question box; Escape or the close button
 *     returns focus to the launcher.
 *   - "Use your own Anthropic key" opens a centred modal dialog (ui/Modal) on top
 *     of everything; Escape inside it closes only the dialog, not this sheet.
 *
 * SHAPE
 * -----
 *   At rest the launcher is a perfect circle (equal width and height, icon centred):
 *   the hover label contributes no width, gap or padding until it slides out.
 */

import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { ArrowCounterClockwise, ArrowRight, ChatCircleText, Sparkle, X } from '@phosphor-icons/react';
import { Badge, cx } from '@/components/ui/primitives';
import { Mark } from '@/components/ui/Mark';
import { Conversation, KeySettings, QuestionBox, Suggestions } from './CopilotViews';
import type { CopilotSession } from './useCopilotSession';
import { askLink, LANDING_STARTERS } from '@/lib/copilot/starters';

/** The greeting bubble's box (CSS px): width, a generous height, and its gap above the launcher's bottom. */
const BUBBLE_W = 240;
const BUBBLE_H = 92;
const BUBBLE_OFFSET = 74;
/** Things the bubble must never cover. */
const READABLE = 'a, button, input, select, textarea, label, summary, h1, h2, h3, h4, p, li, td, th, figcaption, svg, img, canvas';

/** sessionStorage flag: the greeting bubble has been shown in this tab. */
const GREETED = 'causaltwin.copilot-greeted';

export function CopilotLauncher({
  session,
  initialDraft,
  defaultOpen = false,
}: {
  /** The shared conversation (on /twin). Omit on pages without an analysis. */
  session?: CopilotSession;
  /** Pre-filled question (from a landing-page starter). */
  initialDraft?: string;
  /** Open the sheet on mount (when arriving with a pre-filled question). */
  defaultOpen?: boolean;
}) {
  const ids = useId();
  const sheetId = `${ids}-sheet`;
  const titleId = `${ids}-title`;
  const [open, setOpen] = useState(defaultOpen);
  const [greeting, setGreeting] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLElement>(null);

  /** Closes the sheet and hands focus back to the launcher. */
  const close = useCallback(() => {
    setOpen(false);
    launcher.current?.focus();
  }, []);

  // When it opens: focus the question box (or the sheet itself on the landing page).
  useEffect(() => {
    if (!open) return;
    // Wait one frame: the sheet stops being `inert` on this render.
    const raf = requestAnimationFrame(() => (input.current ?? sheet.current)?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(raf);
  }, [open]);

  // Escape closes the sheet from anywhere inside it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && sheet.current?.contains(document.activeElement)) {
        e.preventDefault();
        close();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);

  // Keep the newest message in view inside the sheet's scroll area.
  const lastTurn = session?.turns[session.turns.length - 1];
  useEffect(() => {
    if (!open || !body.current) return;
    body.current.scrollTo({ top: body.current.scrollHeight, behavior: 'smooth' });
  }, [open, session?.turns.length, lastTurn?.answer, lastTurn?.steps.length, lastTurn?.error]);

  // A one-time greeting bubble, a few seconds after the first visit in this tab.
  useEffect(() => {
    let shown = false;
    try {
      shown = sessionStorage.getItem(GREETED) === '1';
    } catch {
      /* storage blocked: show it, it is harmless */
    }
    if (shown || defaultOpen) return;

    // The bubble sits over the page, so it only appears where it hides nothing the
    // reader needs: no link, button, field or text under the spot it would take.
    // (Found 5 Dec by the QA pass: it covered the hero's "Take the 1-minute tour"
    // link, and the footer credit when the reader was already at the bottom.)
    const covers = () => {
      const r = launcher.current?.getBoundingClientRect();
      if (!r) return true;
      const top = r.bottom - BUBBLE_OFFSET - BUBBLE_H;
      for (let i = 0; i <= 4; i++)
        for (let j = 0; j <= 3; j++) {
          const el = document.elementFromPoint(r.left + (BUBBLE_W * i) / 4, top + (BUBBLE_H * j) / 3);
          if (el && !launcher.current?.parentElement?.contains(el) && el.closest(READABLE) && !el.closest('[aria-hidden="true"]')) return true;
        }
      return false;
    };

    let hide = 0;
    let tries = 0;
    const timers: number[] = [];
    const attempt = () => {
      // Try again a little later (the reader may scroll to a clear spot), at most 6 times.
      if (covers()) {
        if (++tries < 6) timers.push(window.setTimeout(attempt, 2500));
        return;
      }
      setGreeting(true);
      try {
        sessionStorage.setItem(GREETED, '1');
      } catch {
        /* ignore */
      }
      hide = window.setTimeout(() => setGreeting(false), 5500); // then it gets out of the way
    };
    timers.push(window.setTimeout(attempt, 3500));
    // Once it shows, scrolling moves the page under it: it leaves rather than cover anything.
    const leave = () => setGreeting(false);
    window.addEventListener('scroll', leave, { passive: true });
    return () => {
      for (const t of timers) clearTimeout(t);
      clearTimeout(hide);
      window.removeEventListener('scroll', leave);
    };
  }, [defaultOpen]);

  const hasTurns = !!session?.turns.length;

  return (
    <>
      {/* Workspace only: an invisible spacer at the end of the page, as tall as the launcher
          plus its margin, so the last section can always scroll clear of the floating button. */}
      {session && <div aria-hidden className="h-20 sm:h-24" />}
      <div className="fixed bottom-4 left-4 z-40 sm:bottom-6 sm:left-6">
        {/* ── The chat sheet ─────────────────────────────────────────────── */}
        <section
          ref={sheet}
          id={sheetId}
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          tabIndex={-1}
          data-open={open}
          inert={!open}
          className={cx(
            'copilot-sheet flex flex-col overflow-hidden border border-line bg-paper shadow-[0_30px_80px_-20px_rgb(16_24_56/0.45)] outline-none',
            // Phone: a near-full-height sheet. Larger screens: a card above the launcher.
            'fixed inset-x-2 bottom-2 top-[max(0.75rem,6dvh)] rounded-[26px]',
            'sm:absolute sm:inset-auto sm:bottom-[76px] sm:left-0 sm:h-[min(640px,calc(100dvh-7.5rem))] sm:w-[400px]',
          )}
        >
          {/* Header: brand gradient, title, mode, actions */}
          {/* A <div>, not <header>: inside a dialog a <header> would add a second page-level "banner" landmark. */}
          <div className="bg-brand relative shrink-0 overflow-hidden px-5 pb-4 pt-4 text-white">
            {/* Decorative dot field on the gradient. */}
            <div className="dot-grid pointer-events-none absolute inset-0 opacity-60" style={{ '--dot': 'rgb(255 255 255 / 0.12)' } as CSSProperties} aria-hidden />
            <div className="sheet-item relative flex items-center gap-3" style={{ '--i': 0 } as CSSProperties}>
              <span className="inline-flex rounded-[12px] bg-white/15 p-1 ring-1 ring-white/25" aria-hidden>
                <Mark size={30} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="font-display text-[19px] leading-tight">
                  Ask the twin
                </h2>
                <p className="text-[12.5px] text-white/85">Claude, answering with the engine’s own tools</p>
              </div>
              {/* Header actions sit on the gradient: white icons, soft white hover. */}
              {hasTurns && (
                <button
                  type="button"
                  onClick={session?.newConversation}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/15 hover:text-white"
                  aria-label="New conversation"
                  title="New conversation"
                >
                  <ArrowCounterClockwise size={17} weight="bold" />
                </button>
              )}
              <button
                type="button"
                onClick={close}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/15 hover:text-white"
                aria-label="Close chat"
              >
                <X size={18} weight="bold" />
              </button>
            </div>
          </div>

          {/* Body: the conversation (or the welcome), scrolling inside the sheet */}
          <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
            {session ? (
              hasTurns ? (
                <Conversation session={session} compact />
              ) : (
                <Welcome>
                  <Suggestions session={session} />
                </Welcome>
              )
            ) : (
              <Welcome>
                {/* No analysis on this page: starters open the workspace with the question ready. */}
                <ul className="space-y-2">
                  {LANDING_STARTERS.map((q, i) => (
                    <li key={q} className="sheet-item" style={{ '--i': i + 2 } as CSSProperties}>
                      <Link
                        href={askLink(q)}
                        className="group flex items-center gap-2 rounded-[var(--r-md)] border border-line bg-card px-3.5 py-2.5 text-[13.5px] font-medium text-ink-2 shadow-card transition-[border-color,color,transform] duration-200 hover:-translate-y-0.5 hover:border-violet hover:text-violet-ink"
                      >
                        <ChatCircleText size={16} weight="duotone" className="shrink-0 text-violet" aria-hidden />
                        <span className="flex-1">{q}</span>
                        <ArrowRight size={14} weight="bold" className="shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </Welcome>
            )}
          </div>

          {/* Footer: the question box and key settings (workspace only). The key form itself
          opens as a centred modal (KeySettings → KeyDialog), so this footer never grows. */}
          {/* A <div>, not <footer>, for the same reason (a second "contentinfo" landmark). */}
          <div className="shrink-0 space-y-2.5 border-t border-line bg-card px-4 pb-4 pt-3">
            {session ? (
              <>
                <QuestionBox session={session} initialDraft={initialDraft} inputRef={input} />
                <div className="flex items-center justify-between gap-2">
                  <KeySettings session={session} />
                  {session.modeKind === 'demo' && <Badge tone="violet">free demo</Badge>}
                </div>
              </>
            ) : (
              <Link
                href="/twin"
                className="flex h-11 items-center justify-center gap-2 rounded-full bg-ink text-[14.5px] font-semibold text-white transition-[transform,box-shadow] duration-200 hover:-translate-y-px hover:shadow-[0_8px_20px_-8px_rgb(11_16_32/0.6)]"
              >
                Open the twin and ask <ArrowRight size={16} weight="bold" aria-hidden />
              </Link>
            )}
          </div>
        </section>

        {/* ── Greeting bubble (once per tab session) ─────────────────────── */}
        {/* Desktop only (sm and up): on a phone the bubble would sit over the page content. */}
        {greeting && !open && (
          <div
            className="pop-in absolute max-sm:hidden bottom-[74px] left-0 w-[240px] rounded-[18px] rounded-bl-md border border-line bg-card px-4 py-3 text-[13.5px] text-ink shadow-float"
            role="status"
          >
            <button
              type="button"
              onClick={() => setGreeting(false)}
              className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-paper-2 hover:text-ink"
              aria-label="Dismiss"
            >
              <X size={13} weight="bold" />
            </button>
            <p className="pr-5 font-semibold">Wondering why it fails?</p>
            <p className="mt-0.5 text-muted">Ask the twin. Every answer is checked against a simulation.</p>
          </div>
        )}

        {/* ── The launcher button ────────────────────────────────────────── */}
        <button
          ref={launcher}
          type="button"
          onClick={() => {
            if (open) return close();
            setGreeting(false); // the visitor found the chat: the nudge has done its job
            setOpen(true);
          }}
          aria-expanded={open}
          aria-controls={sheetId}
          aria-label={open ? 'Close the twin chat' : 'Ask the twin (AI chat)'}
          className={cx(
            // At rest the button is a perfect circle: 7px padding + the 42px icon well + 7px
            // padding = 56px = h-14 (60px = 7 + 46 + 7 from sm up). There is no flex `gap`:
            // the label's own margins (0 at rest) make the space, so a hidden label adds nothing.
            'group relative flex h-14 min-w-14 items-center rounded-full p-[7px] text-white shadow-glow sm:h-[60px] sm:min-w-[60px]',
            'transition-[transform,box-shadow] duration-300 ease-[var(--ease-out)] hover:-translate-y-0.5 active:scale-95',
            'bg-brand',
            // Hidden on phones while the full-height sheet is open (the sheet has its own close button).
            open && 'max-sm:pointer-events-none max-sm:opacity-0',
          )}
        >
          {/* Attention ring: three pulses after load, then rest. A square the size of the resting
            button, pinned to its left edge, so the ring is a circle centred on the icon even if
            the label is sliding out at that moment. */}
          {!open && <span className="launcher-ring bg-brand pointer-events-none absolute left-0 top-0 h-14 w-14 rounded-full sm:h-[60px] sm:w-[60px]" aria-hidden />}
          {/* Icon well: sparkle ↔ close morph, both icons centred on top of each other. */}
          <span
            className="relative inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/25 sm:h-[46px] sm:w-[46px]"
            aria-hidden
          >
            <Sparkle
              size={22}
              weight="fill"
              className={cx(
                'absolute transition-[transform,opacity] duration-300 ease-[var(--ease-spring)]',
                open ? 'rotate-90 scale-50 opacity-0' : 'rotate-0 scale-100 opacity-100',
              )}
            />
            <X
              size={20}
              weight="bold"
              className={cx(
                'absolute transition-[transform,opacity] duration-300 ease-[var(--ease-spring)]',
                open ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-50 opacity-0',
              )}
            />
          </span>
          {/* Label slides out on hover/focus (desktop). At rest: zero width, zero margins, invisible,
            so it takes no space. On hover its max-width AND its margins animate together. */}
          <span
            className={cx(
              'ml-0 mr-0 max-w-0 overflow-hidden whitespace-nowrap text-[14.5px] font-semibold opacity-0 transition-[max-width,opacity,margin] duration-300 ease-[var(--ease-out)]',
              !open &&
                'sm:group-hover:ml-2.5 sm:group-hover:mr-3 sm:group-hover:max-w-[140px] sm:group-hover:opacity-100 sm:group-focus-visible:ml-2.5 sm:group-focus-visible:mr-3 sm:group-focus-visible:max-w-[140px] sm:group-focus-visible:opacity-100',
            )}
            aria-hidden
          >
            Ask the twin
          </span>
        </button>
      </div>
    </>
  );
}

/** The empty-state welcome: what the copilot does, then starter questions. */
function Welcome({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <div className="sheet-item rounded-[18px] rounded-bl-md border border-line bg-card px-4 py-3.5 shadow-card" style={{ '--i': 1 } as CSSProperties}>
        <p className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
          <Sparkle size={15} weight="fill" className="text-violet" aria-hidden /> Hi, I’m the twin’s copilot.
        </p>
        <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">
          Ask why the system is failing, whether a loud signal is really a cause, or what a change would do. I answer by running the engine, and show you every step.
        </p>
      </div>
      <div>
        <p className="sheet-item mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted" style={{ '--i': 2 } as CSSProperties}>
          Try asking
        </p>
        {children}
      </div>
    </div>
  );
}
