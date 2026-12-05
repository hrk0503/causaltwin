/**
 * @file format.ts
 * @module lib/format
 *
 * Number and text formatting shared by every screen, so the same quantity always
 * reads the same way (one decimal for risk under 10%, whole percent above, true
 * minus signs, thin spaces before units).
 */

/** Probability (0..1) → "8.4%" / "42%". */
export function formatRisk(p: number): string {
  const v = p * 100;
  if (!Number.isFinite(v)) return '—';
  // Below 0.05% one decimal would print "0.0%", which reads as certainty that it
  // never fails; say "<0.1%" instead (found 5 Dec by the QA pass on a +69% what-if).
  if (v < 0.05) return '<0.1%';
  return `${v < 10 ? v.toFixed(1) : Math.round(v)}%`;
}

/** Signed percent with a true minus sign: +12%, −7%. */
export function formatSignedPercent(x: number, digits = 0): string {
  const r = Number(x.toFixed(digits));
  return `${r > 0 ? '+' : r < 0 ? '−' : '±'}${Math.abs(r).toFixed(digits)}%`;
}

/** Risk difference in percentage points, signed: "−17.2 pts". */
export function formatPoints(delta: number): string {
  const v = delta * 100;
  return `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(1)} pts`;
}

/** A measured value with its unit, rounded sensibly for its magnitude. */
export function formatValue(x: number, unit = ''): string {
  const a = Math.abs(x);
  const s = a >= 1000 ? Math.round(x).toLocaleString('en-US') : a >= 100 ? x.toFixed(0) : a >= 10 ? x.toFixed(1) : x.toFixed(2);
  const n = s.replace('-', '−');
  // A percent sign sits on the number ("52.7%"), as everywhere else in the app; other units get a thin space.
  return !unit ? n : unit === '%' ? `${n}%` : `${n} ${unit}`;
}

/** "3000" → "3,000". */
export const formatCount = (n: number) => n.toLocaleString('en-US');
