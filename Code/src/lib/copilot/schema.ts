/**
 * @file schema.ts
 * @module lib/copilot/schema
 *
 * Strict validation of the conversation the browser sends to `/api/copilot`.
 *
 * The route forwards messages to Claude on the project's own key, so it accepts
 * only the exact shapes the copilot produces: text, tool calls for the six known
 * tools, tool results, and the model's own thinking and fallback blocks. Images,
 * documents, server tools and unknown fields are rejected, and every string has a
 * length cap. Anything else is a 400 before a single token is spent.
 *
 * On top of the block shapes, `checkConversation` enforces how a real copilot
 * conversation looks: short typed questions, one <context> block at the start,
 * tool results only as answers to the tool calls just before them, and a total
 * size cap. Assistant turns are additionally verified by signature (proof.ts).
 */

import { z } from 'zod';
import { CONTEXT_OPEN, COPILOT_LIMITS, COPILOT_TOOL_NAMES } from './spec';

const text = (max: number) => z.string().max(max);

/** Tool-use ids are short opaque tokens; refusing anything else keeps them inert. */
const toolId = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);

const TextBlock = z.strictObject({ type: z.literal('text'), text: text(COPILOT_LIMITS.maxBlockChars).min(1) });

const ToolUseBlock = z.strictObject({
  type: z.literal('tool_use'),
  id: toolId,
  name: z.string().refine((n) => COPILOT_TOOL_NAMES.has(n), 'Unknown tool.'),
  // Tool inputs are tiny objects (one or two fields).
  input: z.record(z.string().max(64), z.union([z.string().max(200), z.number(), z.boolean(), z.null()])),
});

const ToolResultBlock = z.strictObject({
  type: z.literal('tool_result'),
  tool_use_id: toolId,
  content: text(COPILOT_LIMITS.maxBlockChars),
  is_error: z.boolean().optional(),
});

/** Thinking blocks are signed by the API; they are passed back byte-for-byte. */
const ThinkingBlock = z.strictObject({ type: z.literal('thinking'), thinking: z.string().max(200_000), signature: z.string().max(20_000) });
const RedactedThinkingBlock = z.strictObject({ type: z.literal('redacted_thinking'), data: z.string().max(200_000) });

/**
 * Marks where a fallback model took over after a decline; echoed back unchanged.
 * Its inner shape is the API's, so it is passed through as-is; this is safe
 * because assistant turns must carry this server's signature (proof.ts).
 */
const FallbackBlock = z.strictObject({
  type: z.literal('fallback'),
  from: z.looseObject({ model: z.string().max(64) }),
  to: z.looseObject({ model: z.string().max(64) }),
  trigger: z.unknown().optional(),
});

const UserMessage = z.strictObject({
  role: z.literal('user'),
  content: z
    .array(z.discriminatedUnion('type', [TextBlock, ToolResultBlock]))
    .min(1)
    .max(24),
});

const AssistantMessage = z.strictObject({
  role: z.literal('assistant'),
  content: z
    .array(z.discriminatedUnion('type', [TextBlock, ToolUseBlock, ThinkingBlock, RedactedThinkingBlock, FallbackBlock]))
    .min(1)
    .max(24),
});

/** Hex HMAC-SHA256, one per assistant turn, in order. */
const Proof = z.string().regex(/^[0-9a-f]{64}$/);

export const CopilotRequestSchema = z
  .strictObject({
    messages: z
      .array(z.discriminatedUnion('role', [UserMessage, AssistantMessage]))
      .min(1)
      .max(COPILOT_LIMITS.maxMessages)
      .refine((m) => m[0].role === 'user', 'The conversation must start with the user.')
      .refine((m) => m[m.length - 1].role === 'user', 'The last message must come from the user.'),
    proofs: z.array(Proof).max(COPILOT_LIMITS.maxMessages),
  })
  .superRefine((req, ctx) => {
    const problem = checkConversation(req.messages, req.proofs.length);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  });

export type CopilotRequest = z.infer<typeof CopilotRequestSchema>;
type Message = CopilotRequest['messages'][number];

/**
 * Returns why a conversation could not have come from the copilot, or null.
 * Exported for tests.
 */
export function checkConversation(messages: Message[], proofCount: number): string | null {
  if (messages.filter((m) => m.role === 'assistant').length !== proofCount) return 'Every assistant turn needs a proof.';
  // The copilot always alternates user → assistant → user; anything else was not made by it.
  for (let i = 1; i < messages.length; i++) if (messages[i].role === messages[i - 1].role) return 'Turns must alternate.';
  let userChars = 0;
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m.role !== 'user') continue;
    const previous = messages[i - 1];
    // Tool results may only answer the tool calls of the assistant turn right before.
    const openCalls = new Set(previous?.role === 'assistant' ? previous.content.flatMap((b) => (b.type === 'tool_use' ? [b.id] : [])) : []);
    for (let j = 0; j < m.content.length; j++) {
      const b = m.content[j];
      if (b.type === 'tool_result') {
        if (!openCalls.delete(b.tool_use_id)) return 'A tool result does not match a tool call.';
        userChars += b.content.length;
      } else {
        // Only the first block of the first message may be the (longer) context block.
        const isContext = i === 0 && j === 0 && b.text.startsWith(CONTEXT_OPEN);
        if (!isContext && b.text.length > COPILOT_LIMITS.maxQuestionChars) return 'A question is too long.';
        userChars += b.text.length;
      }
    }
  }
  if (userChars > COPILOT_LIMITS.maxRequestChars) return 'The conversation is too long.';
  return null;
}
