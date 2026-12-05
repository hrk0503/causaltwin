'use client';

/**
 * @file CausalGraph.tsx
 * @module components/graph/CausalGraph
 *
 * Interactive SVG drawing of a discovered causal graph. Used by the workspace
 * (clickable, with selection) and by the landing page (read-only image).
 *
 * VISUAL LANGUAGE (Design System v2 "Signal Lab"; identical everywhere)
 * ---------------------------------------------------------------------
 *   ember edge + flowing pulses     the causal path into the failure (the ONE
 *                                   perpetual motion besides the risk pulse)
 *   ink edge                        a causal link elsewhere in the system
 *   dashed edge, no arrowhead       direction unknown from data
 *   signal-blue check on an edge    confirmed by an experiment on the twin
 *   faded edge                      found in few bootstrap runs (low confidence)
 *   ember-filled node + pulse ring  the failure being explained
 *   ember-outlined node             a cause on the path to the failure
 *   caution-yellow node, tape strip correlated with failure, proven harmless (decoy)
 *   signal-blue check badge         a cause confirmed by an experiment
 *   white node                      everything else
 *
 * ARROWHEADS
 * ----------
 * Each arrowhead is a solid triangle drawn by hand (not an SVG <marker>), so it
 * is ONE continuous shape with its line:
 *   - it points along the curve's end tangent (the last Bézier control point
 *     sits on the main axis, so the tangent at the target is exactly that axis);
 *   - its size grows with the stroke width (a thick causal-path edge gets a
 *     bigger head than a thin grey one);
 *   - the curve is shortened to end exactly at the head's base, and the tip
 *     touches the outer edge of the target node's border (no gap, no overlap);
 *   - it is painted after the line and its flowing pulses, in the line's own
 *     colour, so no dash or pulse ever shows through or past the head; dashed
 *     edges keep a solid head.
 *
 * Colour contrast: every line/outline that carries meaning is ≥ 3:1 on white
 * (WCAG 1.4.11), which is why lines use ember-fill or the text-safe tokens,
 * never teal-fill or caution-fill. Text on the ember-filled outcome is ink.
 *
 * MOTION
 * ------
 * - Entrance: edges draw themselves (`draw-edge`), nodes rise in, badges pop.
 * - Signature: dashes flow along causal-path edges toward the failure, using the
 *   global `flow-dash` keyframe. They start only after their edge has drawn.
 * - Reduced motion (or `animate={false}`): no pulses, no risk ring; the global
 *   reduced-motion rule makes every entrance instant.
 *
 * Layout is horizontal (causes → effects, left to right) on wide containers and
 * vertical on phones, chosen from the container's measured width.
 */

import { useId, useMemo, type CSSProperties } from 'react';
import type { VariableSummary } from '@/engine/analyze';
import type { DiscoveredEdge, Edge } from '@/engine/core/types';
import { layoutGraph, routeKey } from './layout';
import { usePrefersReducedMotion, useWidth } from '@/lib/hooks';
// Interaction styles (focus ring, hover lift, delayed fades). They live in the
// workspace's helper folder; see the file header there.
import styles from '@/components/twin/visual/graph.module.css';

export interface CausalGraphProps {
  variables: VariableSummary[];
  edges: DiscoveredEdge[];
  outcomeId: string;
  /** Ground-truth edges; when `showTruth` is on, edges are coloured by correctness. */
  truth?: Edge[] | null;
  showTruth?: boolean;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** Disables every animation: entrances, path pulses, risk ring (e.g. for screenshots). */
  animate?: boolean;
  /** Accessible name of the figure. */
  label: string;
  className?: string;
}

/** Node box sizes per orientation, in SVG user units. */
const SIZE = {
  horizontal: { w: 160, h: 48, layerGap: 64, siblingGap: 22 },
  vertical: { w: 160, h: 46, layerGap: 46, siblingGap: 14 },
} as const;

/** Canonical unordered key for comparing edges regardless of direction. */
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * Edge colours, keyed by the CSS custom property they use (the arrowhead of an
 * edge is filled with the same property). All are ≥ 3:1 against the white canvas.
 */
type EdgeColor = 'ember-fill' | 'ember' | 'ink-2' | 'stone' | 'teal';

/** Stroke widths: the causal path is drawn bold, every other link thin. */
const STROKE = { path: 2.8, link: 1.6, missed: 1.5 } as const;

/**
 * Arrowhead size for a stroke width, in user units: length along the line and
 * half of the base width. Proportional to the stroke (plus a floor so thin
 * links still get a readable head): 1.6 → 9.2 × 4.3, 2.8 → 11.6 × 5.6.
 */
const arrowSize = (strokeWidth: number) => ({ length: 6 + 2 * strokeWidth, halfWidth: 2.5 + 1.1 * strokeWidth });

/**
 * How far the arrow tip stops short of the target box's geometric edge: half of
 * the widest node outline (2 units), so the tip touches the OUTER edge of the
 * border instead of poking into it.
 */
const TIP_INSET = 1;

/** Length of the straight run between the end of an edge's curve and its arrowhead. */
const NECK = 5;

/** Geometry of one edge: the (shortened) curve, its midpoint and its arrowhead. */
interface EdgeGeom {
  /** SVG path of the curve, ending at the arrowhead's base. */
  d: string;
  /** Exact midpoint of the curve (where the "verified" badge sits). */
  mid: { x: number; y: number };
  /** Arrowhead triangle (tip and both base corners) as an SVG path. */
  arrow: string;
}

/** Draw-in timing of edge i (ms); pulses and badges wait for their edge. */
const DRAW_MS = 700;
const drawDelay = (i: number) => i * 45;

/** Period of the path pulse dash pattern; must match `flow-dash` (offset −28). */
const PULSE_DASH = '7 21';

/** Corner radius of node boxes (user units). */
const NODE_RX = 13;

export function CausalGraph({ variables, edges, outcomeId, truth, showTruth = false, selectedId = null, onSelect, animate = true, label, className }: CausalGraphProps) {
  const uid = useId().replace(/:/g, '');
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const reducedMotion = usePrefersReducedMotion();

  // ---- Derived graph facts -------------------------------------------------
  const byId = useMemo(() => new Map(variables.map((v) => [v.id, v])), [variables]);

  // Nodes that can reach the outcome along directed edges (the causal path).
  const reachesOutcome = useMemo(() => {
    const parentsOf = new Map<string, string[]>();
    for (const e of edges) {
      if (e.status === 'undirected') continue;
      parentsOf.set(e.to, [...(parentsOf.get(e.to) ?? []), e.from]);
    }
    const seen = new Set<string>([outcomeId]);
    const stack = [outcomeId];
    while (stack.length) {
      const id = stack.pop()!;
      for (const p of parentsOf.get(id) ?? [])
        if (!seen.has(p)) {
          seen.add(p);
          stack.push(p);
        }
    }
    return seen;
  }, [edges, outcomeId]);

  // A decoy is a variable that LOOKS guilty (correlates with failure) but an
  // experiment proved that changing it does nothing. Untested variables are never
  // called decoys: absence of evidence is not evidence of absence.
  const isDecoy = (v: VariableSummary) => v.id !== outcomeId && Math.abs(v.correlationWithOutcome) >= 0.2 && v.verdict === 'no-effect';

  // Truth comparison (only used when showTruth is on).
  const truthKeys = useMemo(() => new Map((truth ?? []).map((e) => [pairKey(e.from, e.to), e])), [truth]);
  const foundKeys = useMemo(() => new Set(edges.map((e) => pairKey(e.from, e.to))), [edges]);
  const missed = showTruth && truth ? truth.filter((e) => !foundKeys.has(pairKey(e.from, e.to))) : [];

  // ---- Layout ----------------------------------------------------------------
  // Both orientations are laid out (cheap: ~10 nodes). Left-to-right reads best,
  // so it is used whenever it fits the container at a legible scale (≥ 0.8);
  // otherwise the graph is drawn top-to-bottom, which suits narrow screens.
  const layouts = useMemo(() => {
    const nodes = variables.map((v) => ({
      id: v.id,
      isOutcome: v.id === outcomeId,
    }));
    const links = edges.map((e) => ({ from: e.from, to: e.to }));
    const make = (o: 'horizontal' | 'vertical') =>
      layoutGraph(nodes, links, {
        orientation: o,
        nodeWidth: SIZE[o].w,
        nodeHeight: SIZE[o].h,
        layerGap: SIZE[o].layerGap,
        siblingGap: SIZE[o].siblingGap,
        padding: 18,
      });
    return { horizontal: make('horizontal'), vertical: make('vertical') };
  }, [variables, edges, outcomeId]);
  const orientation: 'horizontal' | 'vertical' = width === null || width / layouts.horizontal.width >= 0.8 ? 'horizontal' : 'vertical';
  const layout = layouts[orientation];
  const size = SIZE[orientation];
  // Never enlarge the drawing by more than 15%: big boxes look clumsy, not clear.
  const drawWidth = width === null ? 0 : Math.min(width, layout.width * 1.15);

  /**
   * Cubic Bézier between two node boxes along the layout's main axis, plus a
   * solid arrowhead that continues it.
   *
   * The arrow tip T touches the target's border; the curve ends at the head's
   * base B = T − length·u, where u is the unit main-axis direction. The last
   * control point lies on the same axis line as B, so the curve's end tangent
   * (B − P2) is parallel to u: the head points exactly along the line and its
   * base sits square across the stroke; a short straight neck joins the curve to
   * the base. The midpoint of the curved part is B(0.5) =
   * (P0 + 3·P1 + 3·P2 + P3) / 8, where the "verified" dot is drawn.
   *
   * An edge that skips layers passes through its waypoints (see layout.ts): a
   * straight run through the gap in each layer it crosses, joined by the same
   * S-curves, so it never passes under another node. Its dot sits on the middle
   * curve.
   */
  const edgeGeom = (from: string, to: string, strokeWidth: number): EdgeGeom | null => {
    const a = layout.nodes.get(from);
    const b = layout.nodes.get(to);
    if (!a || !b) return null;
    const { length, halfWidth } = arrowSize(strokeWidth);
    const horizontal = orientation === 'horizontal';
    // Work in (main, cross) coordinates so one formula serves both orientations:
    // main runs from causes to effects (x when horizontal, y when vertical).
    const half = horizontal ? size.w / 2 : size.h / 2; // half the box along the main axis
    const aMain = horizontal ? a.x : a.y;
    const aCross = horizontal ? a.y : a.x;
    const bMain = horizontal ? b.x : b.y;
    const bCross = horizontal ? b.y : b.x;
    // Direction of travel along the main axis (+1 normally; −1 guards a back edge).
    const dir = bMain >= aMain ? 1 : -1;
    const start = aMain + dir * half; // leaves the source box at its border
    const tip = bMain - dir * (half + TIP_INSET); // touches the target's outer border
    const base = tip - dir * length; // the line stops where the head begins
    // A short straight "neck" before the head: the curve finishes its bend first,
    // so the last stretch of line runs dead straight into the head's base and the
    // two read as one shape, even on steep S-curves between offset nodes.
    const neckEnd = base - dir * NECK;
    // Control-point reach: exactly half the curved distance, so both control points
    // meet at the middle and the curve is a clean S. (A fixed minimum used to push
    // the control points PAST each other on short hops, kinking the curve sideways
    // right before the head, so the line seemed to miss its arrow.)
    // Back to (x, y): a (main, cross) pair becomes [x, y] for either orientation.
    const pt = (main: number, cross: number): [number, number] => (horizontal ? [main, cross] : [cross, main]);
    // Stops the line must pass: out of the source, through each waypoint's gap
    // (entering and leaving it along the main axis), and into the neck.
    const via = (layout.routes.get(routeKey(from, to)) ?? []).map((w) => ({ main: horizontal ? w.x : w.y, cross: horizontal ? w.y : w.x }));
    let d = `M ${pt(start, aCross).join(' ')}`;
    const curves: [number, number][][] = [];
    let cur = { main: start, cross: aCross };
    // One S-curve from `cur` to (main, cross), with both control points at half reach.
    const curveTo = (main: number, cross: number) => {
      const reach = (main - cur.main) / 2;
      const c = [pt(cur.main, cur.cross), pt(cur.main + reach, cur.cross), pt(main - reach, cross), pt(main, cross)];
      curves.push(c);
      d += ` C ${c[1].join(' ')}, ${c[2].join(' ')}, ${c[3].join(' ')}`;
      cur = { main, cross };
    };
    for (const w of via) {
      curveTo(w.main - dir * half, w.cross);
      d += ` L ${pt(w.main + dir * half, w.cross).join(' ')}`; // straight through the gap
      cur = { main: w.main + dir * half, cross: w.cross };
    }
    curveTo(neckEnd, bCross);
    d += ` L ${pt(base, bCross).join(' ')}`; // the straight neck, ending at the head's base
    // The badge sits at the middle of the middle curve.
    const [p0, p1, p2, p3] = curves[Math.floor(curves.length / 2)];
    // Arrowhead: tip on the axis, base corners ±halfWidth across it.
    const t = pt(tip, bCross);
    const c1 = pt(base, bCross - halfWidth);
    const c2 = pt(base, bCross + halfWidth);
    return {
      d,
      mid: {
        x: (p0[0] + 3 * p1[0] + 3 * p2[0] + p3[0]) / 8,
        y: (p0[1] + 3 * p1[1] + 3 * p2[1] + p3[1]) / 8,
      },
      arrow: `M ${t[0]} ${t[1]} L ${c1[0]} ${c1[1]} L ${c2[0]} ${c2[1]} Z`,
    };
  };

  const touchesSelection = (e: Edge) => !selectedId || e.from === selectedId || e.to === selectedId;
  /** Perpetual motion (path pulses, risk ring) only when allowed and wanted. */
  const showPulses = animate && !reducedMotion;

  // Plain-text description for screen readers (the SVG itself is decorative detail).
  const description = edges
    .map((e) => `${byId.get(e.from)?.label ?? e.from} ${e.status === 'undirected' ? 'is linked with' : 'causes'} ${byId.get(e.to)?.label ?? e.to}`)
    .join('; ');

  return (
    // A flex column that centres the drawing vertically: when the parent stretches
    // this box taller than the graph (the dashboard's graph card matches the height
    // of the details card beside it), the spare room is shared above and below
    // instead of collecting as an empty band under the drawing.
    <div ref={wrapRef} className={`flex flex-col justify-center ${className ?? ''}`}>
      {/* With clickable nodes the graph is a group of buttons; role="img" would
          hide them from assistive tech. A read-only graph (landing page) is an image. */}
      {width !== null && (
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          width={drawWidth}
          className="mx-auto block h-auto max-w-full"
          role={onSelect ? 'group' : 'img'}
          aria-labelledby={`${uid}-t ${uid}-d`}
        >
          <title id={`${uid}-t`}>{label}</title>
          <desc id={`${uid}-d`}>{description}</desc>
          <defs>
            {/* Caution tape (yellow/ink stripes): the decoy motif, "looks guilty, proven harmless". */}
            <pattern id={`${uid}-tape`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="8" height="8" fill="var(--caution-fill)" />
              <rect width="4" height="8" fill="var(--ink)" />
            </pattern>
            {/* Node outline used to clip the coloured accent strips to the rounded box. */}
            <clipPath id={`${uid}-node`}>
              <rect width={size.w} height={size.h} rx={NODE_RX} />
            </clipPath>
          </defs>

          {/* ---- Missed truth edges (accuracy view only) ---- */}
          {missed.map((e) => {
            const geom = edgeGeom(e.from, e.to, STROKE.missed);
            if (!geom) return null;
            return (
              <g key={`missed-${e.from}-${e.to}`}>
                <path d={geom.d} fill="none" stroke="var(--stone)" strokeWidth={STROKE.missed} strokeDasharray="2 5">
                  <title>{`Missed: ${byId.get(e.from)?.label} → ${byId.get(e.to)?.label}`}</title>
                </path>
                {/* Solid head even though the line is dotted: the direction is still known. */}
                <path d={geom.arrow} fill="var(--stone)" aria-hidden />
              </g>
            );
          })}

          {/* ---- Discovered edges ---- */}
          {edges.map((e, i) => {
            const onPath = e.status !== 'undirected' && reachesOutcome.has(e.to) && reachesOutcome.has(e.from);
            // Default colouring: the causal path in vivid ember, other links in ink.
            let color: EdgeColor = onPath ? 'ember-fill' : 'ink-2';
            let dash = e.status === 'undirected' ? '6 5' : undefined;
            let note = '';
            if (showTruth && truth) {
              // Accuracy view: colour by correctness against the known true graph.
              const t = truthKeys.get(pairKey(e.from, e.to));
              if (!t) [color, dash, note] = ['ember', '2 4', 'Not in the true system (false link)'];
              else if (e.status === 'undirected') [color, note] = ['stone', 'Right link, direction unknown'];
              else if (t.from === e.from) [color, note] = ['teal', 'Correct'];
              else [color, dash, note] = ['ember', '6 4', 'Wrong direction'];
            }
            const dim = !touchesSelection(e);
            // Low-stability links fade (35% floor); unrelated links fade further while a node is selected.
            const opacity = (dim ? 0.18 : 1) * (0.35 + 0.65 * e.stability);
            const pathStyle = onPath && !showTruth;
            // Geometry depends on the stroke width: a bolder line gets a bigger head,
            // and the curve is shortened by exactly that head's length.
            const strokeWidth = pathStyle ? STROKE.path : STROKE.link;
            const geom = edgeGeom(e.from, e.to, strokeWidth);
            if (!geom) return null;
            const d = geom.d;
            // Undirected links ("direction unknown") are the only edges without a head.
            const directed = e.status !== 'undirected';
            return (
              <g key={`${e.from}-${e.to}`} style={{ opacity, transition: 'opacity 200ms var(--ease-out)' }}>
                <path
                  d={d}
                  fill="none"
                  stroke={`var(--${color})`}
                  strokeWidth={strokeWidth}
                  strokeDasharray={dash}
                  // Round caps soften the start (hidden under the source box); the end's
                  // cap reaches only half a stroke into the head, which is painted on top.
                  strokeLinecap="round"
                  // pathLength normalises every edge to 400 units, so one dash
                  // length draws any edge in full (draw-edge entrance).
                  pathLength={dash ? undefined : 400}
                  style={
                    dash || !animate
                      ? undefined
                      : {
                          strokeDasharray: 400,
                          animation: `draw-edge ${DRAW_MS}ms var(--ease-out) ${drawDelay(i)}ms both`,
                        }
                  }
                >
                  <title>
                    {`${byId.get(e.from)?.label} ${e.status === 'undirected' ? '—' : '→'} ${byId.get(e.to)?.label}. ` +
                      `${e.status === 'verified' ? 'Confirmed by experiment. ' : e.status === 'undirected' ? 'Direction unknown. ' : 'From passive data. '}` +
                      `Found in ${Math.round(e.stability * 100)}% of bootstrap runs.${note ? ` ${note}.` : ''}`}
                  </title>
                </path>
                {/* SIGNATURE MOTION: signal pulses flowing along the causal path
                    toward the failure. A second, thicker dashed stroke in the deeper
                    ember slides forward forever (`flow-dash` moves the dash offset by
                    one 28-unit period). Starts once its edge has finished drawing. */}
                {showPulses && pathStyle && !dim && (
                  <g className={styles.pulseIn} style={{ '--delay': `${drawDelay(i) + DRAW_MS - 150}ms` } as CSSProperties} aria-hidden>
                    <path
                      d={d}
                      fill="none"
                      stroke="var(--ember)"
                      strokeWidth={4.2}
                      strokeLinecap="round"
                      strokeDasharray={PULSE_DASH}
                      style={{ animation: 'flow-dash 1.05s linear infinite' }}
                    />
                  </g>
                )}
                {/* The arrowhead, painted AFTER the line and its pulses so neither shows
                    through it. Same colour as the line, always solid (also on dashed
                    edges). It appears as the drawing line arrives at the target. */}
                {directed && (
                  <path
                    d={geom.arrow}
                    fill={`var(--${color})`}
                    className={animate ? styles.arrowIn : undefined}
                    style={animate ? ({ '--delay': `${drawDelay(i) + DRAW_MS * 0.55}ms` } as CSSProperties) : undefined}
                    aria-hidden
                  />
                )}
                {/* Signal-blue check = this link was confirmed by an experiment on the twin. */}
                {e.status === 'verified' && !showTruth && (
                  <g transform={`translate(${geom.mid.x} ${geom.mid.y})`}>
                    <g className={animate ? styles.badgePop : undefined} style={{ '--delay': `${drawDelay(i) + DRAW_MS}ms` } as CSSProperties}>
                      <circle r={7.5} fill="var(--signal-fill)" stroke="var(--card)" strokeWidth={2} />
                      <path d="M -3.2 0.2 L -1 2.4 L 3.4 -2.2" fill="none" stroke="#fff" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
                    </g>
                  </g>
                )}
              </g>
            );
          })}

          {/* ---- Nodes ---- */}
          {variables.map((v, i) => {
            const p = layout.nodes.get(v.id);
            if (!p) return null;
            const outcome = v.id === outcomeId;
            const decoy = isDecoy(v);
            const onPath = reachesOutcome.has(v.id) && !outcome;
            const confirmed = !outcome && v.verdict === 'causes-failure';
            const selected = selectedId === v.id;
            const dim = selectedId !== null && !selected && !edges.some((e) => touchesSelection(e) && (e.from === v.id || e.to === v.id));
            // Role → paint. Outcome: vivid ember block. Cause on the path: white with
            // an ember outline and accent strip. Decoy: caution tint, dashed outline,
            // tape strip. Everything else: plain white card.
            const fill = outcome ? 'var(--ember-fill)' : decoy ? 'var(--caution-soft)' : 'var(--card)';
            const stroke = outcome ? 'var(--ember)' : decoy ? 'var(--caution)' : onPath ? 'var(--ember-fill)' : 'var(--line-2)';
            const strokeWidth = outcome ? 1.6 : onPath ? 2 : decoy ? 1.4 : 1.2;
            const sub = outcome
              ? 'the failure'
              : decoy
                ? `decoy · r ${v.correlationWithOutcome.toFixed(2)}`
                : v.verdict === 'causes-failure'
                  ? 'cause · tested'
                  : onPath
                    ? 'on causal path'
                    : v.kind;
            // Leave room for the coloured strip on the left of causes and decoys.
            const textX = onPath || decoy ? 17 : 13;
            // Long names are shortened to fit the box (the corner badge sits above the text line).
            // Cut at a word boundary when one is near ("Ambient wet-bulb…", not
            // "Ambient wet-bulb tem…"); the full name shows on hover (<title>).
            const truncated = v.label.length > 21;
            const cut = v.label.slice(0, 20);
            const space = cut.lastIndexOf(' ');
            const name = truncated ? `${(space >= 12 ? cut.slice(0, space) : cut).trimEnd()}…` : v.label;
            return (
              // Position lives on an outer <g> attribute; the entrance animation runs on
              // the middle <g>, and the hover lift on the inner one. (A CSS transform on
              // the element holding the SVG transform attribute would replace it and
              // stack every node at 0,0.)
              <g key={v.id} transform={`translate(${p.x - size.w / 2} ${p.y - size.h / 2})`}>
                <g
                  style={{
                    opacity: dim ? 0.35 : 1,
                    transition: 'opacity 200ms var(--ease-out)',
                    animation: animate ? `rise-in 360ms var(--ease-out) ${i * 35}ms both` : undefined,
                  }}
                >
                  <g
                    className={onSelect ? `${styles.node} cursor-pointer` : undefined}
                    tabIndex={onSelect ? 0 : undefined}
                    role={onSelect ? 'button' : undefined}
                    aria-pressed={onSelect ? selected : undefined}
                    aria-label={onSelect ? `${v.label}: ${sub}` : undefined}
                    onClick={onSelect ? () => onSelect(selected ? null : v.id) : undefined}
                    onKeyDown={
                      onSelect
                        ? (ev) => {
                            if (ev.key === 'Enter' || ev.key === ' ') {
                              ev.preventDefault();
                              onSelect(selected ? null : v.id);
                            }
                          }
                        : undefined
                    }
                  >
                    {/* "At risk": a ring that breathes out of the failure node (perpetual, by design). */}
                    {outcome && showPulses && (
                      <rect
                        width={size.w}
                        height={size.h}
                        rx={NODE_RX}
                        fill="none"
                        stroke="var(--ember-fill)"
                        strokeWidth={2.2}
                        style={{
                          transformOrigin: `${size.w / 2}px ${size.h / 2}px`,
                          animation: 'risk-pulse 2.4s var(--ease-out) infinite',
                        }}
                      />
                    )}
                    {/* Keyboard focus ring (violet), shown only on :focus-visible. */}
                    {onSelect && (
                      <rect
                        className={styles.nodeRing}
                        x={-5}
                        y={-5}
                        width={size.w + 10}
                        height={size.h + 10}
                        rx={NODE_RX + 5}
                        fill="none"
                        stroke="var(--violet)"
                        strokeWidth={2}
                      />
                    )}
                    {/* Selection: a solid ink ring with a soft halo, readable on every fill. */}
                    {selected && (
                      <rect x={-3.5} y={-3.5} width={size.w + 7} height={size.h + 7} rx={NODE_RX + 3.5} fill="rgb(11 16 32 / 0.06)" stroke="var(--ink)" strokeWidth={2} />
                    )}
                    <rect
                      className={styles.nodeBox}
                      width={size.w}
                      height={size.h}
                      rx={NODE_RX}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                      strokeDasharray={decoy ? '5 3' : undefined}
                    />
                    {/* Accent strip on the left edge, clipped to the rounded box:
                        caution tape for decoys, solid ember for causes on the path. */}
                    {(decoy || onPath) && (
                      <g clipPath={`url(#${uid}-node)`}>
                        <rect width={decoy ? 8 : 6} height={size.h} fill={decoy ? `url(#${uid}-tape)` : 'var(--ember-fill)'} />
                      </g>
                    )}
                    {/* Name and role in ONE <text> (two lines via <tspan>), with a real
                        space between them, so the visible text reads "Coolant flow cause ·
                        tested" — the same words as the aria-label (WCAG 2.5.3, label in
                        name). A shortened name would no longer match, so in that rare case
                        the text is hidden from assistive tech and the aria-label speaks. */}
                    {truncated && <title>{v.label}</title>}
                    <text aria-hidden={truncated || undefined}>
                      <tspan x={textX} y={20} fontSize={12.5} fontWeight={650} fill="var(--ink)">
                        {name}
                      </tspan>{' '}
                      <tspan
                        x={textX}
                        y={36}
                        fontSize={10.5}
                        fontWeight={outcome ? 600 : 500}
                        fill={outcome ? 'var(--ink)' : decoy ? 'var(--caution)' : onPath ? 'var(--ember)' : 'var(--muted)'}
                        // The dashboard's sans (Figtree) with tabular figures, so "r 0.44"
                        // lines up and the subtitle matches the panel type scale.
                        fontFamily="var(--font-sans)"
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        {sub}
                      </tspan>
                    </text>
                    {/* Signal-blue seal on the corner: causation confirmed by an experiment. */}
                    {confirmed && (
                      <g transform={`translate(${size.w - 3} 3)`}>
                        <g className={animate ? styles.badgePop : undefined} style={{ '--delay': `${400 + i * 35}ms` } as CSSProperties}>
                          <circle r={8.5} fill="var(--signal-fill)" stroke="var(--card)" strokeWidth={2} />
                          <path d="M -3.4 0.2 L -1.1 2.5 L 3.6 -2.3" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                        </g>
                      </g>
                    )}
                  </g>
                </g>
              </g>
            );
          })}
        </svg>
      )}
      {width === null && <div className="skeleton aspect-[16/8] w-full" aria-hidden />}
    </div>
  );
}
