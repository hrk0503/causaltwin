/**
 * @file run.ts
 * @module lib/copilot/run
 *
 * The copilot's conversation loop, run in the browser.
 *
 *   question ─▶ Claude ─▶ wants a tool? ─yes─▶ run it in the engine worker ─▶ Claude …
 *                                      └─no──▶ answer
 *
 * Two transports send the identical request (built by `buildCopilotRequest`):
 *   - "demo": POST /api/copilot, where the server adds the project's capped key;
 *   - "own-key": straight from this tab to Anthropic with the visitor's own key,
 *     which is kept in sessionStorage only and never touches our server.
 *
 * The conversation is append-only: Claude's replies are stored exactly as returned
 * (signed thinking blocks included) and only ever extended, which the API requires.
 */

import type Anthropic from '@anthropic-ai/sdk';
import type { ToolName } from '@/lib/engine/protocol';
import { buildCopilotRequest, COPILOT_LIMITS, COPILOT_TOOL_NAMES } from './spec';

type MessageParam = Anthropic.Beta.BetaMessageParam;
type ContentBlockParam = Anthropic.Beta.BetaContentBlockParam;

export type CopilotMode = { kind: 'demo' } | { kind: 'own-key'; apiKey: string };

/** A failure the UI can explain. `code` drives what the panel offers next. */
export class CopilotError extends Error {
  constructor(
    public code: 'not_configured' | 'unavailable' | 'rate_limited' | 'busy' | 'bad_key' | 'too_long' | 'network' | 'other',
    message: string,
  ) {
    super(message);
  }
}

/** One tool call, shown to the user as a step ("Simulated coolant flow +20%"). */
export interface CopilotStep {
  tool: ToolName;
  args: Record<string, unknown>;
  ok: boolean;
}

export interface CopilotAnswer {
  /** The full conversation after this question, to pass back next time. */
  history: MessageParam[];
  /** Claude's final text for this question. */
  text: string;
  steps: CopilotStep[];
  /** Set when the answer is incomplete (step cap, output cap, decline). */
  note?: string;
}

/** What one model call returns, whichever transport made it. */
interface ModelReply {
  content: Anthropic.Beta.BetaContentBlock[];
  stop_reason: Anthropic.Beta.BetaStopReason | null;
}

// ─── Transports ──────────────────────────────────────────────────────────────

async function callDemo(messages: MessageParam[], signal?: AbortSignal): Promise<ModelReply> {
  let res: Response;
  try {
    res = await fetch('/api/copilot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages }),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new CopilotError('network', 'Could not reach the server. Check your connection.');
  }
  if (res.ok) return (await res.json()) as ModelReply;
  const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  const code = body?.error?.code;
  const message = body?.error?.message ?? 'The copilot is unavailable.';
  if (code === 'not_configured' || code === 'unavailable') throw new CopilotError(code, message);
  if (code === 'rate_limited' || code === 'busy') throw new CopilotError(code, message);
  if (code === 'too_large') throw new CopilotError('too_long', message);
  throw new CopilotError('other', message);
}

async function callOwnKey(apiKey: string, messages: MessageParam[], signal?: AbortSignal): Promise<ModelReply> {
  // Loaded only when someone actually uses their own key, so the SDK never
  // weighs down the page for everyone else.
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  // `dangerouslyAllowBrowser` is right here: the key is the visitor's own, typed
  // into this tab, and sent only to api.anthropic.com (the CSP allows no other host).
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 60_000 });
  try {
    const message = await client.beta.messages.create(buildCopilotRequest(messages), { signal });
    return { content: message.content, stop_reason: message.stop_reason };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) throw new CopilotError('bad_key', 'Anthropic did not accept this key.');
    if (error instanceof Anthropic.PermissionDeniedError) throw new CopilotError('bad_key', 'This key cannot use the model. Check its workspace permissions.');
    if (error instanceof Anthropic.RateLimitError) throw new CopilotError('busy', 'Your key hit a rate limit. Try again in a minute.');
    if (error instanceof Anthropic.BadRequestError) throw new CopilotError('other', 'Anthropic rejected the request. Your account may be out of credit.');
    if (error instanceof Anthropic.APIConnectionError) throw new CopilotError('network', 'Could not reach Anthropic. Check your connection.');
    if (error instanceof Anthropic.APIError) throw new CopilotError('other', 'Anthropic returned an error. Try again.');
    throw error;
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Turns Claude's reply into blocks we can send back. Thinking and fallback blocks
 * are kept exactly as returned; text drops its null `citations`; tool calls keep
 * only id, name and input. Block types this copilot never asks for are dropped.
 */
function toParams(content: Anthropic.Beta.BetaContentBlock[]): ContentBlockParam[] {
  const out: ContentBlockParam[] = [];
  for (const b of content) {
    if (b.type === 'text') {
      if (b.text) out.push({ type: 'text', text: b.text });
    } else if (b.type === 'tool_use') out.push({ type: 'tool_use', id: b.id, name: b.name, input: b.input });
    else if (b.type === 'thinking') out.push({ type: 'thinking', thinking: b.thinking, signature: b.signature });
    else if (b.type === 'redacted_thinking') out.push({ type: 'redacted_thinking', data: b.data });
    else if (b.type === 'fallback') out.push({ type: 'fallback', from: b.from, to: b.to, trigger: b.trigger } as ContentBlockParam);
  }
  return out;
}

/** Serialises a tool result, capped so one result can never blow up the conversation. */
function toResultText(data: unknown): string {
  const json = JSON.stringify(data);
  const cap = COPILOT_LIMITS.maxBlockChars - 40;
  return json.length <= cap ? json : `${json.slice(0, cap)} … [truncated]`;
}

// ─── The loop ────────────────────────────────────────────────────────────────

export async function askCopilot(opts: {
  mode: CopilotMode;
  history: MessageParam[];
  question: string;
  /** Description of the open analysis; sent with the first question only. */
  context: string;
  runTool: (name: ToolName, args: Record<string, unknown>) => Promise<unknown>;
  onStep?: (step: CopilotStep) => void;
  signal?: AbortSignal;
}): Promise<CopilotAnswer> {
  const question = opts.question.trim().slice(0, COPILOT_LIMITS.maxQuestionChars);
  const first: ContentBlockParam[] =
    opts.history.length === 0 ? [{ type: 'text', text: `<context>\n${opts.context.slice(0, COPILOT_LIMITS.maxBlockChars - 30)}\n</context>` }] : [];
  const messages: MessageParam[] = [...opts.history, { role: 'user', content: [...first, { type: 'text', text: question }] }];
  const call = (m: MessageParam[]) => (opts.mode.kind === 'demo' ? callDemo(m, opts.signal) : callOwnKey(opts.mode.apiKey, m, opts.signal));

  const steps: CopilotStep[] = [];
  const texts: string[] = [];
  let note: string | undefined;

  for (let round = 0; round < COPILOT_LIMITS.maxSteps; round++) {
    if (messages.length > COPILOT_LIMITS.maxMessages - 2) {
      note = 'This conversation is full. Start a new one to keep asking.';
      break;
    }
    const reply = await call(messages);
    const blocks = toParams(reply.content);
    if (blocks.length) messages.push({ role: 'assistant', content: blocks });
    for (const b of reply.content) if (b.type === 'text' && b.text.trim()) texts.push(b.text.trim());

    if (reply.stop_reason === 'tool_use') {
      const uses = reply.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
      // All results of one turn go back in ONE user message, in call order.
      const results = await Promise.all(
        uses.map(async (u): Promise<ContentBlockParam> => {
          const args = (u.input ?? {}) as Record<string, unknown>;
          if (!COPILOT_TOOL_NAMES.has(u.name)) return { type: 'tool_result', tool_use_id: u.id, content: `Unknown tool "${u.name}".`, is_error: true };
          // Record the step first: `onStep?.(...)` would skip evaluating its
          // argument when no callback is given, silently losing the step.
          const record = (ok: boolean) => {
            const step: CopilotStep = { tool: u.name as ToolName, args, ok };
            steps.push(step);
            opts.onStep?.(step);
          };
          try {
            const data = await opts.runTool(u.name as ToolName, args);
            record(true);
            return { type: 'tool_result', tool_use_id: u.id, content: toResultText(data) };
          } catch (e) {
            record(false);
            // Tool errors are our own validation messages (never stack traces).
            return { type: 'tool_result', tool_use_id: u.id, content: (e as Error).message.slice(0, 300), is_error: true };
          }
        }),
      );
      messages.push({ role: 'user', content: results });
      // Text written before a tool call is a progress note, not the answer.
      texts.length = 0;
      if (round === COPILOT_LIMITS.maxSteps - 1) note = 'The copilot needed more steps than allowed. Try a narrower question.';
      continue;
    }
    if (reply.stop_reason === 'refusal') note = 'The model declined to answer this question.';
    if (reply.stop_reason === 'max_tokens') note = 'The answer was cut short.';
    break;
  }

  return { history: messages, text: texts.join('\n\n'), steps, note };
}

/** Plain-language label for a step, e.g. "Simulated Coolant flow +20%". */
export function describeStep(step: CopilotStep, label: (idOrLabel: string) => string): string {
  const v = typeof step.args.variable === 'string' ? label(step.args.variable) : '';
  switch (step.tool) {
    case 'get_diagnosis':
      return 'Read the diagnosis';
    case 'simulate_intervention': {
      const p = Number(step.args.percent_change);
      return `Simulated ${v} ${p >= 0 ? '+' : '−'}${Math.abs(p)}%`;
    }
    case 'find_smallest_fix':
      return `Searched for the smallest fix (target ${Number(step.args.target_risk_percent)}%)`;
    case 'compare_correlation_vs_causation':
      return 'Compared correlation with causation';
    case 'explain_variable':
      return `Looked up ${v}`;
    case 'get_experiment_log':
      return 'Read the experiment log';
  }
}
