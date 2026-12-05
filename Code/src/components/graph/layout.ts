/**
 * @file layout.ts
 * @module components/graph/layout
 *
 * Layered ("Sugiyama-style") layout for small causal graphs, written in-house to
 * avoid a heavy graph-drawing dependency:
 *
 *  1. Layering   — each node's layer is the length of the longest directed path
 *                  that reaches it (causes on the left, effects on the right). The
 *                  outcome is forced into the last layer: it is what we explain.
 *  2. Waypoints  — an edge that skips layers gets one invisible waypoint in every
 *                  layer it crosses. Without them the edge was drawn as a single
 *                  curve straight across whatever node sat in between (found 5 Dec
 *                  by the QA pass: "coolant flow → bearing temperature" ran under
 *                  three other nodes and read as "coolant flow → spindle speed").
 *                  Waypoints take a narrow slot in their layer, so the edge runs
 *                  through a gap between nodes, never under one.
 *  3. Ordering   — inside each layer, nodes and waypoints are sorted by the average
 *                  position of their neighbours (barycentre heuristic), sweeping
 *                  forward and backward a few times to reduce edge crossings.
 *  4. Placement  — layers are spread evenly along the main axis; inside a layer,
 *                  each node takes its box size and each waypoint a narrow slot,
 *                  centred.
 *
 * Pure function: same input, same coordinates. Runs in well under 1 ms for the
 * 10–20 node graphs this app draws.
 */

export interface LayoutNode {
  id: string;
  /** True for the failure outcome (always placed last). */
  isOutcome: boolean;
}

export interface LayoutEdge {
  from: string;
  to: string;
}

export interface Positioned {
  id: string;
  x: number;
  y: number;
  layer: number;
}

export interface LayoutResult {
  nodes: Map<string, Positioned>;
  /**
   * Waypoints of edges that skip layers, keyed by `routeKey(from, to)`, in order
   * from the source to the target. Edges between adjacent layers have no entry.
   */
  routes: Map<string, { x: number; y: number }[]>;
  width: number;
  height: number;
  orientation: 'horizontal' | 'vertical';
}

export interface LayoutOptions {
  orientation: 'horizontal' | 'vertical';
  /** Size of one node box (used for spacing). */
  nodeWidth: number;
  nodeHeight: number;
  /** Gap between layers and between siblings. */
  layerGap: number;
  siblingGap: number;
  padding: number;
}

/** Key of an edge in `LayoutResult.routes`. */
export const routeKey = (from: string, to: string) => `${from}>${to}`;

/** Cross-axis size of a waypoint's slot: a line's width plus some air. */
const WAYPOINT_SLOT = 12;

/** Computes node coordinates for a layered drawing of the graph. */
export function layoutGraph(nodes: LayoutNode[], edges: LayoutEdge[], opts: LayoutOptions): LayoutResult {
  const ids = nodes.map((n) => n.id);
  const parents = new Map(ids.map((id) => [id, [] as string[]]));
  const children = new Map(ids.map((id) => [id, [] as string[]]));
  for (const e of edges) {
    if (!parents.has(e.to) || !children.has(e.from)) continue;
    parents.get(e.to)!.push(e.from);
    children.get(e.from)!.push(e.to);
  }

  // ---- 1. Longest-path layering (memoised DFS; cycles are cut defensively) --
  const layer = new Map<string, number>();
  const visiting = new Set<string>();
  const depth = (id: string): number => {
    if (layer.has(id)) return layer.get(id)!;
    if (visiting.has(id)) return 0; // cycle guard: should not happen on a DAG
    visiting.add(id);
    const ps = parents.get(id) ?? [];
    const d = ps.length === 0 ? 0 : Math.max(...ps.map(depth)) + 1;
    visiting.delete(id);
    layer.set(id, d);
    return d;
  };
  ids.forEach(depth);
  const maxLayer = Math.max(0, ...layer.values());
  // The outcome always sits alone at the far end.
  const outcome = nodes.find((n) => n.isOutcome)?.id;
  if (outcome) {
    // If another node already occupies the last layer, open a new one for the outcome.
    const shared = ids.some((id) => id !== outcome && layer.get(id) === maxLayer);
    layer.set(outcome, shared ? maxLayer + 1 : maxLayer);
  }
  const layerCount = Math.max(...layer.values()) + 1;

  // Group ids by layer, initial order = input order (stable).
  const layers: string[][] = Array.from({ length: layerCount }, () => []);
  for (const id of ids) layers[layer.get(id)!].push(id);

  // ---- 2. Waypoints for edges that skip layers ---------------------------------
  // Each becomes a chain source → w1 → w2 … → target in the ordering graph, so the
  // barycentre sweep places waypoints next to the nodes they connect.
  const waypointsOf = new Map<string, string[]>();
  const isWaypoint = new Set<string>();
  const seenEdges = new Set<string>();
  for (const e of edges) {
    const key = routeKey(e.from, e.to);
    if (seenEdges.has(key) || !layer.has(e.from) || !layer.has(e.to)) continue;
    seenEdges.add(key);
    const from = layer.get(e.from)!;
    const to = layer.get(e.to)!;
    if (to - from < 2) continue; // adjacent layers: nothing in between
    const chain: string[] = [];
    let prev = e.from;
    for (let li = from + 1; li < to; li++) {
      const w = `\u0000wp:${key}:${li}`; // cannot clash with a column id
      isWaypoint.add(w);
      layers[li].push(w);
      parents.set(w, [prev]);
      children.set(w, []);
      children.get(prev)!.push(w);
      chain.push(w);
      prev = w;
    }
    // The waypoint chain stands in for the direct edge in the ordering graph.
    children.set(
      e.from,
      children.get(e.from)!.filter((c) => c !== e.to),
    );
    parents.set(e.to, [...parents.get(e.to)!.filter((p) => p !== e.from), prev]);
    children.get(prev)!.push(e.to);
    waypointsOf.set(key, chain);
  }

  // ---- 3. Barycentre ordering ------------------------------------------------
  const position = new Map<string, number>();
  const index = () => layers.forEach((l) => l.forEach((id, i) => position.set(id, i)));
  index();
  const bary = (id: string, neighbours: string[]) => (neighbours.length ? neighbours.reduce((s, n) => s + (position.get(n) ?? 0), 0) / neighbours.length : (position.get(id) ?? 0));
  for (let sweep = 0; sweep < 6; sweep++) {
    // Forward sweep uses parents, backward sweep uses children.
    const forward = sweep % 2 === 0;
    const order = forward
      ? layers.map((_, i) => i).slice(1)
      : layers
          .map((_, i) => i)
          .reverse()
          .slice(1);
    for (const li of order) {
      layers[li].sort((a, b) => bary(a, forward ? parents.get(a)! : children.get(a)!) - bary(b, forward ? parents.get(b)! : children.get(b)!));
      index();
    }
  }

  // ---- 4. Placement ------------------------------------------------------------
  const { nodeWidth, nodeHeight, layerGap, siblingGap, padding, orientation } = opts;
  const horizontal = orientation === 'horizontal';
  const mainStep = (horizontal ? nodeWidth : nodeHeight) + layerGap;
  const nodeCross = horizontal ? nodeHeight : nodeWidth; // a node box across the main axis
  const slot = (id: string) => (isWaypoint.has(id) ? WAYPOINT_SLOT : nodeCross);
  // Length of a layer across the main axis: its slots plus the gaps between them.
  const span = (l: string[]) => l.reduce((sum, id) => sum + slot(id), 0) + Math.max(0, l.length - 1) * siblingGap;
  const widest = Math.max(...layers.map(span));
  const mainSize = padding * 2 + (layerCount - 1) * mainStep + (horizontal ? nodeWidth : nodeHeight);
  const crossSize = padding * 2 + widest;

  const out = new Map<string, Positioned>();
  const waypointAt = new Map<string, { x: number; y: number }>();
  layers.forEach((l, li) => {
    const main = padding + li * mainStep + (horizontal ? nodeWidth : nodeHeight) / 2;
    let cursor = padding + (widest - span(l)) / 2; // centre short layers
    for (const id of l) {
      const cross = cursor + slot(id) / 2;
      cursor += slot(id) + siblingGap;
      const point = { x: horizontal ? main : cross, y: horizontal ? cross : main };
      if (isWaypoint.has(id)) waypointAt.set(id, point);
      else out.set(id, { id, layer: li, ...point });
    }
  });

  const routes = new Map<string, { x: number; y: number }[]>();
  for (const [key, chain] of waypointsOf)
    routes.set(
      key,
      chain.map((w) => waypointAt.get(w)!),
    );

  return {
    nodes: out,
    routes,
    width: horizontal ? mainSize : crossSize,
    height: horizontal ? crossSize : mainSize,
    orientation,
  };
}
