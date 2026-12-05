'use client';

/**
 * @file RiskTimeline.tsx
 * @module components/charts/RiskTimeline
 *
 * Time chart of the rolling failure rate, with:
 *  - the "healthy past" and "now" windows the diagnosis compares (shaded),
 *  - discrete events from the event log (rush orders, deploys) as ticks,
 *  - an optional overlay of one selected signal on its own right-hand scale,
 *  - a keyboard- and pointer-accessible crosshair readout.
 *
 * Plain SVG, no chart library: the whole chart is ~200 lines and ships ~0 KB of
 * dependencies. The SVG is drawn at the container's real pixel width (measured),
 * so text stays at its true size on a phone instead of shrinking with a viewBox.
 *
 * COLOUR AND MOTION (Design System v2)
 * ------------------------------------
 * - Healthy window: teal tint (healthy); latest window: ember tint (failure).
 * - Failure rate: an ember line over an ember gradient area.
 * - Overlay signal: signal blue (data/evidence), dashed, with its own scale.
 * - The line draws itself (stroke-dashoffset over pathLength=1) whenever a new
 *   run arrives (`drawKey` changes) and whenever another overlay is chosen; the
 *   area fades in under it. Pointer and keyboard reading never replay it.
 */

import { useId, useMemo, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { EventRecord, VariableSpec } from '@/engine/core/types';
import type { ChartSeries } from '@/lib/engine/protocol';
import { formatRisk, formatValue } from '@/lib/format';
import { useWidth } from '@/lib/hooks';
import styles from '@/components/twin/visual/twin.module.css';

export interface RiskTimelineProps {
  series: ChartSeries;
  windows: { reference: [number, number]; current: [number, number] };
  events: EventRecord[];
  /** Variable to overlay (its own scale on the right), or null. */
  overlay: VariableSpec | null;
  outcomeLabel: string;
  /**
   * Changes with every new analysis (e.g. the workspace's run counter). The
   * curve re-draws itself when it changes; unrelated re-renders leave it still.
   */
  drawKey?: string | number;
}

// Margins in pixels around the plotting area.
const M = { top: 22, right: 46, bottom: 26, left: 40 };

/** Measures its container, then draws the chart at that exact pixel width. */
export function RiskTimeline(props: RiskTimelineProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  return <div ref={ref}>{width === null ? <div className="skeleton h-[200px] w-full rounded-md" aria-hidden /> : <Chart {...props} W={Math.max(280, Math.round(width))} />}</div>;
}

/** The chart itself, at width W (pixels). */
function Chart({ series, windows, events, overlay, outcomeLabel, drawKey, W }: RiskTimelineProps & { W: number }) {
  const H = W < 520 ? 180 : 210;
  const [hover, setHover] = useState<number | null>(null);
  // Unique id for the area gradient (two charts on one page must not share it).
  const areaId = `${useId().replace(/:/g, '')}-area`;
  const n = series.samples;
  const innerW = W - M.left - M.right;
  const innerH = H - M.top - M.bottom;

  // Scales: x = sample index, y = failure rate (headroom above the max).
  // Rounded up to a "nice" ceiling so the axis reads 0 / 25% / 50%, never 51% / 102%.
  const peak = Math.max(0.02, ...series.risk) * 1.08;
  const maxRisk = [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1].find((c) => c >= peak) ?? 1;
  const x = (t: number) => M.left + (t / Math.max(1, n - 1)) * innerW;
  const y = (r: number) => M.top + innerH - (r / maxRisk) * innerH;

  const overlayValues = overlay ? series.values[overlay.id] : null;
  const [oMin, oMax] = useMemo((): [number, number] => {
    if (!overlayValues) return [0, 1];
    const lo = Math.min(...overlayValues);
    const hi = Math.max(...overlayValues);
    return hi - lo < 1e-9 ? [lo - 1, hi + 1] : [lo, hi];
  }, [overlayValues]);
  const yo = (v: number) => M.top + innerH - ((v - oMin) / (oMax - oMin)) * innerH;

  const riskPath = series.t.map((t, i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)} ${y(series.risk[i]).toFixed(1)}`).join(' ');
  const areaPath = `${riskPath} L${x(series.t[series.t.length - 1]).toFixed(1)} ${y(0)} L${x(series.t[0]).toFixed(1)} ${y(0)} Z`;
  const overlayPath = overlayValues ? series.t.map((t, i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)} ${yo(overlayValues[i]).toFixed(1)}`).join(' ') : '';

  // Context events only (failures are already the curve itself).
  const ticks = events.filter((e) => e.type !== 'failure').slice(0, 80);
  const hours = n / 60;
  const tickCount = W < 520 ? 3 : 5;
  const xTicks = Array.from({ length: tickCount }, (_, i) => Math.round((i / (tickCount - 1)) * (n - 1)));

  /** Maps a pointer x position to the nearest chart point. */
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * W;
    const t = ((sx - M.left) / innerW) * (n - 1);
    let best = 0;
    for (let i = 1; i < series.t.length; i++) if (Math.abs(series.t[i] - t) < Math.abs(series.t[best] - t)) best = i;
    setHover(best);
  };
  /** Arrow keys walk the crosshair for keyboard users. */
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setHover((h) => {
      const cur = h ?? series.t.length - 1;
      return Math.max(0, Math.min(series.t.length - 1, cur + (e.key === 'ArrowRight' ? 1 : -1) * 4));
    });
  };

  const h = hover !== null ? { t: series.t[hover], r: series.risk[hover], o: overlayValues?.[hover] } : null;

  return (
    <figure className="m-0">
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        className="block touch-none outline-none"
        role="img"
        tabIndex={0}
        aria-label={`${outcomeLabel} rate over ${Math.round(hours)} hours: ${formatRisk(series.risk[0])} at the start, ${formatRisk(series.risk[series.risk.length - 1])} at the end. Use the arrow keys to read values.`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
      >
        <defs>
          {/* Area under the failure curve: ember fading to transparent at the baseline. */}
          <linearGradient id={areaId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--ember-fill)" stopOpacity={0.28} />
            <stop offset="1" stopColor="var(--ember-fill)" stopOpacity={0.02} />
          </linearGradient>
        </defs>

        {/* Compared windows: teal = healthy past, ember = now (tint + top edge + label). */}
        {(
          [
            ['reference', 'Healthy past', 'var(--teal-soft)', 'var(--teal-fill)', 'var(--teal)'],
            ['current', 'Now', 'var(--ember-soft)', 'var(--ember-fill)', 'var(--ember)'],
          ] as const
        ).map(([key, label, fill, edge, ink]) => {
          const [a, b] = windows[key];
          const w = Math.max(0, x(b - 1) - x(a));
          return (
            <g key={key}>
              <rect x={x(a)} y={M.top} width={w} height={innerH} fill={fill} opacity={0.75} />
              <rect x={x(a)} y={M.top} width={w} height={2.5} fill={edge} />
              <text x={x(a) + 4} y={M.top - 7} fontSize={11} fontWeight={600} fill={ink}>
                {label}
              </text>
            </g>
          );
        })}

        {/* Gridlines + y labels */}
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={M.left} x2={W - M.right} y1={y(f * maxRisk)} y2={y(f * maxRisk)} stroke="var(--line)" strokeDasharray={f ? '3 4' : undefined} />
            <text x={M.left - 6} y={y(f * maxRisk) + 3.5} fontSize={11} textAnchor="end" fill="var(--muted)" className="num">
              {`${Math.round(f * maxRisk * 100)}%`}
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <text key={t} x={x(t)} y={H - 8} fontSize={11} textAnchor="middle" fill="var(--muted)" className="num">
            {`${(t / 60).toFixed(0)} h`}
          </text>
        ))}

        {/* Event ticks */}
        {ticks.map((e, i) => (
          <line key={`${e.t}-${i}`} x1={x(e.t)} x2={x(e.t)} y1={M.top + innerH - 7} y2={M.top + innerH} stroke="var(--ink-2)" strokeWidth={1.2}>
            <title>{`${e.detail} (hour ${(e.t / 60).toFixed(1)})`}</title>
          </line>
        ))}

        {/* Failure-rate curve. Keyed on the run, so a new run re-mounts both
            paths and replays their entrance: the area fades in, the line draws. */}
        <path key={`area-${drawKey}`} d={areaPath} fill={`url(#${areaId})`} className={styles.fadeIn} style={{ '--delay': '250ms' } as CSSProperties} />
        <path
          key={`line-${drawKey}`}
          d={riskPath}
          fill="none"
          stroke="var(--ember)"
          strokeWidth={2.2}
          strokeLinejoin="round"
          strokeLinecap="round"
          pathLength={1}
          className={styles.drawLine}
        />

        {/* Optional overlay signal on its own scale (signal blue = data). It draws
            in again whenever a different variable is chosen. */}
        {overlay && overlayValues && (
          <>
            <g key={`overlay-${drawKey}-${overlay.id}`} className={styles.fadeIn}>
              <path d={overlayPath} fill="none" stroke="var(--signal-fill)" strokeWidth={1.6} strokeDasharray="5 3" strokeLinejoin="round" />
            </g>
            <text x={W - M.right + 6} y={yo(oMax) + 4} fontSize={11} fill="var(--signal)" className="num">
              {formatValue(oMax)}
            </text>
            <text x={W - M.right + 6} y={yo(oMin)} fontSize={11} fill="var(--signal)" className="num">
              {formatValue(oMin)}
            </text>
          </>
        )}

        {/* Crosshair */}
        {h && (
          <g pointerEvents="none">
            <line x1={x(h.t)} x2={x(h.t)} y1={M.top} y2={M.top + innerH} stroke="var(--ink)" strokeWidth={1} opacity={0.4} />
            <circle cx={x(h.t)} cy={y(h.r)} r={4.5} fill="var(--ember-fill)" stroke="var(--card)" strokeWidth={2} />
            {/* Matching dot on the overlay line, when one is shown. */}
            {overlay && h.o !== undefined && <circle cx={x(h.t)} cy={yo(h.o)} r={3.5} fill="var(--signal-fill)" stroke="var(--card)" strokeWidth={1.5} />}
          </g>
        )}
      </svg>
      <figcaption className="mt-2 flex min-h-5 flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-muted">
        {h ? (
          <>
            <span className="num font-medium text-ink">Hour {(h.t / 60).toFixed(1)}</span>
            <span>
              {outcomeLabel} rate <span className="num font-semibold text-ember-ink">{formatRisk(h.r)}</span>
            </span>
            {overlay && h.o !== undefined && (
              <span>
                {overlay.label} <span className="num font-semibold text-signal">{formatValue(h.o, overlay.unit)}</span>
              </span>
            )}
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-[3px] w-4 rounded bg-ember" aria-hidden /> {outcomeLabel} rate (rolling)
            </span>
            {overlay && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0 w-4 border-t-2 border-dashed border-signal-fill" aria-hidden /> {overlay.label} (right scale)
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-3 rounded-[3px] bg-teal-soft ring-1 ring-inset ring-teal-fill" aria-hidden /> Healthy past
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-3 rounded-[3px] bg-ember-soft ring-1 ring-inset ring-ember-fill" aria-hidden /> Now
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-px bg-ink-2" aria-hidden /> Events
            </span>
          </>
        )}
      </figcaption>
    </figure>
  );
}
