'use client';

/**
 * @file CopilotPanel.tsx
 * @module components/twin/CopilotPanel
 *
 * "Ask the twin", inline on the workspace: questions in plain language, answered
 * by Claude using the engine's own tools. Each answer lists the tool steps it
 * took, so a reader can see that a number came from a simulation, not from the
 * language model.
 *
 * The conversation itself lives in {@link useCopilotSession} (owned by TwinApp)
 * and is shared with the floating chat, so both always show the same thing.
 *
 * Two transports:
 *   - Free demo (default): /api/copilot on the project's capped, signed-history key.
 *   - Your own key: kept in this tab (sessionStorage), sent straight to Anthropic.
 *     Offered automatically when the demo is unavailable. The key form opens as a
 *     centred modal dialog (KeySettings → KeyDialog in CopilotViews), so this
 *     panel's layout never changes height when it opens.
 *
 * Typography: rendered inside the dashboard's `.dash` scope, so `font-display`
 * is Poppins and body text Figtree; no monospace UI text.
 */

import { ArrowCounterClockwise, Sparkle } from '@phosphor-icons/react';
import { Badge, Button } from '@/components/ui/primitives';
import { Conversation, KeySettings, QuestionBox, Suggestions } from '@/components/copilot/CopilotViews';
import type { CopilotSession } from '@/components/copilot/useCopilotSession';

/** The inline layout: conversation on the left, starters and key settings on the right. */
export function CopilotPanel({ session }: { session: CopilotSession }) {
  return (
    <div className="grid gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      {/* Main column: title, conversation, question box */}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Same header scale as the other dashboard cards: 16px Poppins semibold (font-display in .dash). */}
          <h2 className="flex items-center gap-2 font-display text-[16px] leading-6 text-ink">
            {/* A plain duotone icon in the AI's violet (no gradient tile, no glow). */}
            <Sparkle size={20} weight="duotone" className="shrink-0 text-violet" aria-hidden />
            Ask the twin
          </h2>
          <div className="flex items-center gap-1.5">
            <Badge tone={session.modeKind === 'own-key' ? 'teal' : 'violet'}>{session.modeKind === 'own-key' ? 'your key' : 'free demo'}</Badge>
            {session.turns.length > 0 && (
              <Button size="sm" variant="quiet" icon={<ArrowCounterClockwise size={15} weight="bold" aria-hidden />} onClick={session.newConversation}>
                New conversation
              </Button>
            )}
          </div>
        </div>
        <p className="mt-2 max-w-[64ch] text-[14px] text-muted">
          Claude answers with the engine’s own tools. Each answer shows the steps it ran, so every number traces back to the analysis above.
        </p>

        <div className="mt-5">
          <Conversation session={session} />
        </div>
        <div className="mt-4">
          <QuestionBox session={session} />
        </div>
      </div>

      {/* Side column: starter questions and key settings */}
      <div className="space-y-5">
        <div>
          {/* Sentence-case label (no all-caps eyebrow). */}
          <h3 className="text-[13px] font-semibold text-ink-2">Try asking</h3>
          <div className="mt-2.5">
            <Suggestions session={session} />
          </div>
        </div>
        {/* "Use your own key": a quiet link here; the form itself is a modal dialog. */}
        <KeySettings session={session} />
      </div>
    </div>
  );
}
