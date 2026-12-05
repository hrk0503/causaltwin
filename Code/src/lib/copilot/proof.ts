/**
 * @file proof.ts
 * @module lib/copilot/proof
 *
 * Signs every assistant turn the demo route returns, and refuses any history whose
 * assistant turns it did not sign. Server-only.
 *
 * Why: the browser holds the conversation and sends it back each call. Without a
 * signature, a script could invent "assistant" turns (padding, or a fake history
 * that steers Claude off-topic) and spend the demo budget as a free general proxy.
 * With it, the only assistant text that reaches Claude is text Claude really wrote
 * in this conversation. Tool results cannot be signed (the browser computes them),
 * so they are bound to signed tool calls and size-capped instead (see schema.ts).
 *
 * HMAC-SHA256 over the canonical JSON of the turn TOGETHER WITH every message
 * before it. (Security review, 5 Dec: signing the turn alone let one real signed
 * turn be replayed 23 times inside an invented conversation. Bound to its prefix,
 * a signature is valid only at the exact place in the exact conversation where
 * this server produced it.) The browser sends the history back unchanged, so it
 * needs no change. The secret is
 * COPILOT_HISTORY_SECRET if set, otherwise derived from the API key, so a deploy
 * needs no extra configuration. Signatures carry no expiry: they only prove origin,
 * and every call is still rate-limited.
 */

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type Anthropic from '@anthropic-ai/sdk';
import { canonicalJson } from './spec';

/** The signing key, or null when the route is not configured. */
function secret(): Buffer | null {
  const base = process.env.COPILOT_HISTORY_SECRET || process.env.ANTHROPIC_API_KEY;
  if (!base) return null;
  // Domain-separated, so the raw API key is never used directly as an HMAC key.
  return createHash('sha256').update(`causaltwin/copilot-history/v1:${base}`).digest();
}

/**
 * Hex HMAC of one assistant turn, bound to the conversation before it.
 *
 * @param prefix  - Every message that came before this turn, as the request carried them.
 * @param content - The assistant turn's content blocks.
 */
export function signTurn(prefix: unknown[], content: Anthropic.Beta.BetaContentBlockParam[] | unknown): string {
  const key = secret();
  if (!key) throw new Error('Copilot is not configured.');
  return createHmac('sha256', key).update(canonicalJson({ prefix, content })).digest('hex');
}

/** True only if `proof` is this server's signature of `content` at this exact place (constant-time compare). */
export function verifyTurn(prefix: unknown[], content: unknown, proof: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(proof)) return false;
  const expected = Buffer.from(signTurn(prefix, content), 'hex');
  const given = Buffer.from(proof, 'hex');
  return expected.length === given.length && timingSafeEqual(expected, given);
}
