/**
 * @file starters.ts
 * @module lib/copilot/starters
 *
 * The starter questions the floating chat offers on pages that have no analysis
 * yet (the landing page), and the ONE rule for carrying a question across to the
 * workspace in the address bar (`/twin?ask=…`).
 *
 * WHY AN ALLOW-LIST
 * -----------------
 * The workspace opens its chat with the carried question already typed in and
 * the cursor in the box, so a single Enter sends it. If `?ask=` accepted any
 * text, anyone could share a link whose first line looks innocent and whose
 * hidden lines carry instructions for the AI; the visitor would send them with
 * one key press. Nothing is ever auto-sent, but the safest link is one that can
 * only ever carry a question WE wrote. So `?ask=` is honoured only when it
 * matches one of these starters exactly; anything else is ignored.
 *
 * Nothing here may import server-only code: it is bundled for the browser.
 */

/** Starter questions offered on pages without an analysis. Each opens the workspace with it ready to send. */
export const LANDING_STARTERS = ['Why is overheat trip going up?', 'Vibration moves with failures. Is it a cause?', 'What is the smallest change that fixes this?'] as const;

/** One of the fixed starter questions. */
export type LandingStarter = (typeof LANDING_STARTERS)[number];

/** Builds the workspace link that carries a starter question across. */
export function askLink(question: LandingStarter): string {
  return `/twin?ask=${encodeURIComponent(question)}`;
}

/**
 * Reads the `?ask=` value from the address bar.
 *
 * @param value - The raw parameter (already URL-decoded by URLSearchParams), or null.
 * @returns The matching starter question, or null when the value is missing or is
 *          not exactly one of our own starters (surrounding spaces are forgiven).
 */
export function starterFromParam(value: string | null | undefined): LandingStarter | null {
  if (!value) return null;
  const trimmed = value.trim();
  return LANDING_STARTERS.find((q) => q === trimmed) ?? null;
}
