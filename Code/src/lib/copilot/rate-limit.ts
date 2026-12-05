/**
 * @file rate-limit.ts
 * @module lib/copilot/rate-limit
 *
 * Abuse limits for the demo copilot route. Server-only.
 *
 * Two layers, from soft to hard:
 *   1. Per-visitor sliding windows (per minute and per day), so one visitor cannot
 *      use up the demo for everyone else.
 *   2. A daily ceiling on all model calls, so a crowd cannot either.
 * Both live in memory. On serverless hosting each running instance keeps its own
 * counters, so they are a speed bump, not a guarantee. The guarantee is the spend
 * limit Anthropic enforces on the workspace that owns the key: when that budget
 * is used up, calls fail and the app falls back to "use your own key" mode.
 *
 * Swapping the Map for Redis/Upstash (same interface) makes the limits global.
 */

import { createHash } from 'node:crypto';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const RATE_LIMITS = {
  /** Model calls per visitor per minute. A typical question takes 2–3 calls (up to 6). */
  perMinute: 8,
  /** Model calls per visitor per day (about 8–12 questions). */
  perDay: 24,
  /** Model calls per instance per day, across all visitors. */
  globalPerDay: 150,
  /** Visitors tracked at once; the oldest are evicted first. */
  maxTracked: 5000,
} as const;

/** Timestamps of recent calls, per visitor key. Map keeps insertion order for eviction. */
const hits = new Map<string, number[]>();
let globalDay = { start: Date.now(), count: 0 };

export type LimitResult = { ok: true } | { ok: false; retryAfterSeconds: number; reason: string };

/** Records one model call for `key` if it is within every limit. */
export function takeToken(key: string, now = Date.now()): LimitResult {
  if (now - globalDay.start >= DAY) globalDay = { start: now, count: 0 };
  if (globalDay.count >= RATE_LIMITS.globalPerDay) {
    return { ok: false, retryAfterSeconds: Math.ceil((globalDay.start + DAY - now) / 1000), reason: 'The free demo has reached its limit for today.' };
  }

  // Drop timestamps older than a day; re-insert so the key becomes the newest.
  const recent = (hits.get(key) ?? []).filter((t) => now - t < DAY);
  hits.delete(key);

  const lastMinute = recent.filter((t) => now - t < MINUTE);
  if (lastMinute.length >= RATE_LIMITS.perMinute) {
    hits.set(key, recent);
    return { ok: false, retryAfterSeconds: Math.ceil((lastMinute[0] + MINUTE - now) / 1000), reason: 'Too many questions at once. Wait a moment and try again.' };
  }
  if (recent.length >= RATE_LIMITS.perDay) {
    hits.set(key, recent);
    return { ok: false, retryAfterSeconds: Math.ceil((recent[0] + DAY - now) / 1000), reason: 'You have used today’s free questions. Add your own key to keep going.' };
  }

  recent.push(now);
  hits.set(key, recent);
  globalDay.count++;

  // Bound memory: evict the least recently active visitors.
  while (hits.size > RATE_LIMITS.maxTracked) {
    const oldest = hits.keys().next().value;
    if (oldest === undefined) break;
    hits.delete(oldest);
  }
  return { ok: true };
}

/** Test helper: clears all counters. */
export function resetRateLimits(): void {
  hits.clear();
  globalDay = { start: Date.now(), count: 0 };
  spend = { start: Date.now(), usd: 0 };
}

// ─── Spend cap ───────────────────────────────────────────────────────────────
//
// Call counts alone do not bound cost: one call can carry a long conversation.
// (Security review, 5 Dec: about 30k input tokens per call, so a single script
// within the per-minute limit could empty a $2 demo budget in about a minute.)
// So the route also adds up what each reply actually cost, from the `usage`
// Anthropic returns, and stops the free demo for the day at a dollar ceiling,
// below the workspace's own hard limit. Per instance, like the counters above.

/** USD per million tokens for the copilot model (Claude Opus 5.5). */
export const MODEL_PRICE = { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 } as const;

/** Daily demo budget per instance in USD (env COPILOT_DEMO_BUDGET_USD, default 1.5). */
function budgetUsd(): number {
  const v = Number(process.env.COPILOT_DEMO_BUDGET_USD);
  return Number.isFinite(v) && v > 0 ? v : 1.5;
}

let spend = { start: Date.now(), usd: 0 };

/** Token counts as the Messages API reports them (cache fields may be absent or null). */
export interface UsageLike {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

/** Cost of one reply in USD. */
export function costOf(u: UsageLike): number {
  return (
    (u.input_tokens * MODEL_PRICE.input +
      (u.cache_creation_input_tokens ?? 0) * MODEL_PRICE.cacheWrite +
      (u.cache_read_input_tokens ?? 0) * MODEL_PRICE.cacheRead +
      u.output_tokens * MODEL_PRICE.output) /
    1e6
  );
}

/** True while today's demo budget is not used up. */
export function budgetLeft(now = Date.now()): boolean {
  if (now - spend.start >= DAY) spend = { start: now, usd: 0 };
  return spend.usd < budgetUsd();
}

/** Adds one reply's cost to today's total. */
export function recordSpend(u: UsageLike | null | undefined, now = Date.now()): void {
  if (!u) return; // the API always reports usage; stay safe if a reply ever lacks it
  if (now - spend.start >= DAY) spend = { start: now, usd: 0 };
  spend.usd += costOf(u);
}

/**
 * Stable, non-reversible visitor key from the client IP.
 *
 * On Vercel these headers are set by the platform and cannot be forged by the
 * client; behind another host, configure its proxy to overwrite them. IPv6
 * visitors are keyed by their /64 network: one connection usually owns a whole
 * /64, so keying by full address would give each of them endless fresh limits.
 */
export function visitorKey(req: Request): string {
  const raw = (req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0] ?? 'unknown').trim().toLowerCase();
  const ip = raw.includes(':') ? ipv6Prefix64(raw) : raw;
  return createHash('sha256').update(`causaltwin:${ip}`).digest('hex').slice(0, 32);
}

/** First four hextets of an IPv6 address (expanding "::"), e.g. "2001:db8:0:1". */
export function ipv6Prefix64(ip: string): string {
  const [head, tail = ''] = ip.split('%')[0].split('::');
  const left = head ? head.split(':') : [];
  const right = ip.includes('::') && tail ? tail.split(':') : [];
  const full = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return full
    .slice(0, 4)
    .map((h) => h.replace(/^0+(?=.)/, ''))
    .join(':');
}
