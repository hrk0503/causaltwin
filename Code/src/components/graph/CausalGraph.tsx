'use client';

/**
 * @file CausalGraph.tsx
 * @module components/graph/CausalGraph
 *
 * Interactive SVG drawing of a discovered causal graph.
 *
 * VISUAL LANGUAGE (kept identical everywhere in the product)
 * ----------------------------------------------------------
 *   ember edge + flowing particles  the causal path into the failure
 *   ink edge                        a causal link elsewhere in the system
 *   dashed edge, no arrowhead       direction unknown from data
 *   teal dot on an edge             confirmed by an experiment on the twin
 *   faded edge                      found in few bootstrap runs (low confidence)
 *   dashed stone node + "decoy"     correlated with failure but no causal effect
 *   ember node with a pulse         the failure being explained
 *
 * Layout is horizontal (causes → effects, left to right) on wide containers and
 * vertical on phones, chosen from the container's measured width.
 */

import { useId, useMemo } from 'react';
import type { VariableSummary } from '@/engine/analyze';
import type { DiscoveredEdge, Edge } from '@/engine/core/types';
import { layoutGraph } from './layout';
import { usePrefersReducedMotion, useWidth } from '@/lib/hooks';

export interface CausalGraphProps {
  variables: VariableSummary[];
  edges: DiscoveredEdge[];
  outcomeId: string;
  /** Ground-truth edges; when `showTruth` is on, edges are coloured by correctness. */
  truth?: Edge[] | null;
  showTruth?: boolean;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** Disables the flowing particles (e.g. for screenshots or reduced motion). */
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
   * Cubic Bézier between two node boxes along the layout's main axis.
   * Returns the SVG path and the curve's exact midpoint, B(0.5) =
   * (P0 + 3·P1 + 3·P2 + P3) / 8, where the "verified" dot is drawn.
   */
  const edgeGeom = (from: string, to: string): { d: string; mid: { x: number; y: number } } | null => {
    const a = layout.nodes.get(from);
    const b = layout.nodes.get(to);
    if (!a || !b) return null;
    let p0: [number, number], p1: [number, number], p2: [number, number], p3: [number, number];
    if (orientation === 'horizontal') {
      const x1 = a.x + size.w / 2;
      const x2 = b.x - size.w / 2 - 4;
      const dx = Math.max(30, (x2 - x1) / 2);
      [p0, p1, p2, p3] = [
        [x1, a.y],
        [x1 + dx, a.y],
        [x2 - dx, b.y],
        [x2, b.y],
      ];
    } else {
      const y1 = a.y + size.h / 2;
      const y2 = b.y - size.h / 2 - 4;
      const dy = Math.max(24, (y2 - y1) / 2);
      [p0, p1, p2, p3] = [
        [a.x, y1],
        [a.x, y1 + dy],
        [b.x, y2 - dy],
        [b.x, y2],
      ];
    }
    return {
      d: `M ${p0[0]} ${p0[1]} C ${p1[0]} ${p1[1]}, ${p2[0]} ${p2[1]}, ${p3[0]} ${p3[1]}`,
      mid: {
        x: (p0[0] + 3 * p1[0] + 3 * p2[0] + p3[0]) / 8,
        y: (p0[1] + 3 * p1[1] + 3 * p2[1] + p3[1]) / 8,
      },
    };
  };

  const touchesSelection = (e: Edge) => !selectedId || e.from === selectedId || e.to === selectedId;
  const showParticles = animate && !reducedMotion;

  // Plain-text description for screen readers (the SVG itself is decorative detail).
  const description = edges
    .map((e) => `${byId.get(e.from)?.label ?? e.from} ${e.status === 'undirected' ? 'is linked with' : 'causes'} ${byId.get(e.to)?.label ?? e.to}`)
    .join('; ');

  return (
    <div ref={wrapRef} className={className}>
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
            {(['ember', 'ink-2', 'stone', 'teal'] as const).map((c) => (
              <marker key={c} id={`${uid}-arrow-${c}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill={`var(--${c})`} />
              </marker>
            ))}
          </defs>

          {/* ---- Missed truth edges (accuracy view only) ---- */}
          {missed.map((e) => (
            <path
              key={`missed-${e.from}-${e.to}`}
              d={edgeGeom(e.from, e.to)?.d ?? ''}
              fill="none"
              stroke="var(--stone)"
              strokeWidth={1.5}
              strokeDasharray="2 5"
              markerEnd={`url(#${uid}-arrow-stone)`}
            >
              <title>{`Missed: ${byId.get(e.from)?.label} → ${byId.get(e.to)?.label}`}</title>
            </path>
          ))}

          {/* ---- Discovered edges ---- */}
          {edges.map((e, i) => {
            const geom = edgeGeom(e.from, e.to);
            if (!geom) return null;
            const d = geom.d;
            const onPath = e.status !== 'undirected' && reachesOutcome.has(e.to) && reachesOutcome.has(e.from);
            let color: 'ember' | 'ink-2' | 'stone' | 'teal' = onPath ? 'ember' : 'ink-2';
            let dash = e.status === 'undirected' ? '6 5' : undefined;
            let note = '';
            if (showTruth && truth) {
              const t = truthKeys.get(pairKey(e.from, e.to));
              if (!t) [color, dash, note] = ['ember', '2 4', 'Not in the true system (false link)'];
              else if (e.status === 'undirected') [color, note] = ['stone', 'Right link, direction unknown'];
              else if (t.from === e.from) [color, note] = ['teal', 'Correct'];
              else [color, dash, note] = ['ember', '6 4', 'Wrong direction'];
            }
            const dim = !touchesSelection(e);
            const opacity = (dim ? 0.18 : 1) * (0.35 + 0.65 * e.stability);
            return (
              <g key={`${e.from}-${e.to}`} style={{ opacity, transition: 'opacity 200ms var(--ease-out)' }}>
                <path
                  d={d}
                  fill="none"
                  stroke={`var(--${color})`}
                  strokeWidth={onPath && !showTruth ? 2.4 : 1.6}
                  strokeDasharray={dash}
                  strokeLinecap="round"
                  markerEnd={e.status === 'undirected' ? undefined : `url(#${uid}-arrow-${color})`}
                  pathLength={dash ? undefined : 400}
                  style={
                    dash || !animate
                      ? undefined
                      : {
                          strokeDasharray: 400,
                          animation: `draw-edge 700ms var(--ease-out) ${i * 45}ms both`,
                        }
                  }
                >
                  <title>
                    {`${byId.get(e.from)?.label} ${e.status === 'undirected' ? '—' : '→'} ${byId.get(e.to)?.label}. ` +
                      `${e.status === 'verified' ? 'Confirmed by experiment. ' : e.status === 'undirected' ? 'Direction unknown. ' : 'From passive data. '}` +
                      `Found in ${Math.round(e.stability * 100)}% of bootstrap runs.${note ? ` ${note}.` : ''}`}
                  </title>
                </path>
                {/* Teal dot = verified by an experiment on the twin. */}
                {e.status === 'verified' && !showTruth && <circle cx={geom.mid.x} cy={geom.mid.y} r={3.5} fill="var(--teal)" stroke="var(--card)" strokeWidth={1.5} />}
                {/* Influence flowing into the failure along the causal path. */}
                {showParticles && onPath && !showTruth && !dim && (
                  <circle r={2.6} fill="var(--ember)">
                    <animateMotion dur="2.2s" repeatCount="indefinite" begin={`${(i % 5) * 0.37}s`} path={d} />
                  </circle>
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
            const selected = selectedId === v.id;
            const dim = selectedId !== null && !selected && !edges.some((e) => touchesSelection(e) && (e.from === v.id || e.to === v.id));
            const stroke = outcome ? 'var(--ember)' : decoy ? 'var(--stone)' : onPath ? 'var(--ink)' : 'var(--line-2)';
            const fill = outcome ? 'var(--ember-soft)' : 'var(--card)';
            const sub = outcome
              ? 'the failure'
              : decoy
                ? `decoy · r ${v.correlationWithOutcome.toFixed(2)}`
                : v.verdict === 'causes-failure'
                  ? 'cause · tested'
                  : onPath
                    ? 'on causal path'
                    : v.kind;
            return (
              // Position lives on an outer <g> attribute; the entrance animation runs on
              // the inner <g>. (A CSS transform animation on the same element would
              // replace the SVG transform attribute and stack every node at 0,0.)
              <g key={v.id} transform={`translate(${p.x - size.w / 2} ${p.y - size.h / 2})`}>
                <g
                  className={onSelect ? 'cursor-pointer outline-none' : undefined}
                  style={{
                    opacity: dim ? 0.35 : 1,
                    transition: 'opacity 200ms var(--ease-out)',
                    animation: animate ? `rise-in 360ms var(--ease-out) ${i * 35}ms both` : undefined,
                  }}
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
                  {outcome && !reducedMotion && animate && (
                    <rect
                      width={size.w}
                      height={size.h}
                      rx={12}
                      fill="none"
                      stroke="var(--ember)"
                      strokeWidth={2}
                      style={{
                        transformOrigin: `${size.w / 2}px ${size.h / 2}px`,
                        animation: 'risk-pulse 2.4s var(--ease-out) infinite',
                      }}
                    />
                  )}
                  <rect
                    width={size.w}
                    height={size.h}
                    rx={12}
                    fill={fill}
                    stroke={selected ? 'var(--ember)' : stroke}
                    strokeWidth={selected ? 2.2 : outcome || onPath ? 1.6 : 1.2}
                    strokeDasharray={decoy ? '4 3' : undefined}
                    style={{
                      filter: 'drop-shadow(0 1px 1.5px rgb(60 45 20 / 0.08))',
                    }}
                  />
                  <text x={12} y={20} fontSize={12.5} fontWeight={600} fill={decoy ? 'var(--muted)' : 'var(--ink)'}>
                    {v.label.length > 21 ? `${v.label.slice(0, 20)}…` : v.label}
                  </text>
                  <text x={12} y={36} fontSize={10.5} fill={outcome ? 'var(--ember-ink)' : decoy ? 'var(--stone)' : 'var(--muted)'} fontFamily="var(--font-mono)">
                    {sub}
                  </text>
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
