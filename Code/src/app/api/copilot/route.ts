/**
 * @file route.ts
 * @module app/api/copilot
 *
 * POST /api/copilot — the demo copilot, one model call per request.
 *
 * The browser runs the conversation loop: it sends the messages so far, gets back
 * Claude's reply, runs any requested tools locally in the engine worker, and calls
 * again with the results. This route only adds the key. It never stores messages.
 *
 * Defence in depth, in the order checks run:
 *   1. same-origin only (other sites cannot spend this key from their pages),
 *   2. JSON content type and a body size cap, checked before parsing,
 *   3. per-visitor and daily rate limits (visitors are keyed by a hash of their IP;
 *      the raw address is never kept),
 *   4. strict schema validation of every message and block,
 *   5. model, system prompt, tools and output cap fixed on the server,
 *   6. the key read from the environment only, never logged or echoed,
 *   7. upstream errors mapped to short generic messages.
 * The final backstop is the spend limit on the Anthropic workspace that owns the key.
 */

import { createHash } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { buildCopilotRequest, COPILOT_LIMITS } from '@/lib/copilot/spec';
import { CopilotRequestSchema } from '@/lib/copilot/schema';
import { takeToken } from '@/lib/copilot/rate-limit';

/** A single model call at low effort finishes well inside this. */
export const maxDuration = 60;

/** JSON error with no-store caching (errors must never be cached by a CDN). */
function fail(status: number, code: string, message: string, extra: Record<string, string> = {}) {
  return Response.json({ error: { code, message } }, { status, headers: { 'Cache-Control': 'no-store', ...extra } });
}

/** True when the request comes from a page on this same site. */
function isSameOrigin(req: Request): boolean {
  // Browsers mark cross-site requests; trust that first when present.
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return false;
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(req.url).host || new URL(origin).host === req.headers.get('host');
  } catch {
    return false;
  }
}

/** Stable, non-reversible visitor key from the client IP (set by the hosting proxy). */
function visitorKey(req: Request): string {
  const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  return createHash('sha256').update(`causaltwin:${ip}`).digest('hex').slice(0, 32);
}

/** One shared client per instance; created lazily so a missing key never crashes the build. */
let client: Anthropic | null = null;
function getClient(): Anthropic | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  // Two quick retries for 429/5xx, and a timeout well under maxDuration.
  client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 45_000 });
  return client;
}

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return fail(403, 'forbidden', 'Requests must come from the CausalTwin app.');
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return fail(415, 'bad_type', 'Send JSON.');

  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > COPILOT_LIMITS.maxBodyBytes) return fail(413, 'too_large', 'The conversation is too long. Start a new one.');

  const anthropic = getClient();
  if (!anthropic) return fail(503, 'not_configured', 'The free demo copilot is not switched on here. Use your own key instead.');

  const limit = takeToken(visitorKey(req));
  if (!limit.ok) return fail(429, 'rate_limited', limit.reason, { 'Retry-After': String(limit.retryAfterSeconds) });

  // Read with a hard cap even if Content-Length was missing or wrong.
  const raw = await req.text();
  if (raw.length > COPILOT_LIMITS.maxBodyBytes) return fail(413, 'too_large', 'The conversation is too long. Start a new one.');

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400, 'bad_json', 'The request was not valid JSON.');
  }
  const parsed = CopilotRequestSchema.safeParse(body);
  if (!parsed.success) return fail(400, 'invalid', 'The conversation was not in the expected format.');

  try {
    const message = await anthropic.beta.messages.create(buildCopilotRequest(parsed.data.messages));
    // Return only what the browser loop needs: no ids, usage or headers.
    return Response.json({ content: message.content, stop_reason: message.stop_reason }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    // Most specific first. Messages are generic on purpose: no upstream detail leaks.
    if (error instanceof Anthropic.RateLimitError) return fail(429, 'busy', 'The copilot is busy. Try again in a minute.', { 'Retry-After': '30' });
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      return fail(503, 'not_configured', 'The free demo copilot is unavailable right now. Use your own key instead.');
    }
    if (error instanceof Anthropic.BadRequestError) {
      // Also what a used-up workspace budget looks like; the app then offers own-key mode.
      return fail(503, 'unavailable', 'The free demo copilot is unavailable right now. Use your own key instead.');
    }
    if (error instanceof Anthropic.APIConnectionError) return fail(502, 'upstream', 'Could not reach the model. Try again.');
    if (error instanceof Anthropic.APIError) return fail(502, 'upstream', 'The model service returned an error. Try again.');
    return fail(500, 'internal', 'Something went wrong.');
  }
}
