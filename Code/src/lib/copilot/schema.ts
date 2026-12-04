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
 */

import { z } from 'zod';
import { COPILOT_LIMITS, COPILOT_TOOL_NAMES } from './spec';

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

/** Marks where a fallback model took over after a decline; echoed back unchanged. */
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
    .max(12),
});

const AssistantMessage = z.strictObject({
  role: z.literal('assistant'),
  content: z
    .array(z.discriminatedUnion('type', [TextBlock, ToolUseBlock, ThinkingBlock, RedactedThinkingBlock, FallbackBlock]))
    .min(1)
    .max(24),
});

export const CopilotRequestSchema = z.strictObject({
  messages: z
    .array(z.discriminatedUnion('role', [UserMessage, AssistantMessage]))
    .min(1)
    .max(COPILOT_LIMITS.maxMessages)
    .refine((m) => m[0].role === 'user', 'The conversation must start with the user.')
    .refine((m) => m[m.length - 1].role === 'user', 'The last message must come from the user.'),
});

export type CopilotRequest = z.infer<typeof CopilotRequestSchema>;
