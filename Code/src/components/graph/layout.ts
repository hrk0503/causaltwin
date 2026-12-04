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
 *  2. Ordering   — inside each layer, nodes are sorted by the average position of
 *                  their neighbours (barycentre heuristic), sweeping forward and
 *                  backward a few times to reduce edge crossings.
 *  3. Placement  — layers are spread evenly along the main axis, nodes evenly
 *                  along the cross axis, centred.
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

  // ---- 2. Barycentre ordering ------------------------------------------------
  const position = new Map<string, number>();
  const index = () => layers.forEach((l) => l.forEach((id, i) => position.set(id, i)));
  index();
  const bary = (id: string, neighbours: string[]) => (neighbours.length ? neighbours.reduce((s, n) => s + (position.get(n) ?? 0), 0) / neighbours.length : (position.get(id) ?? 0));
  for (let sweep = 0; sweep < 4; sweep++) {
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

  // ---- 3. Placement ------------------------------------------------------------
  const { nodeWidth, nodeHeight, layerGap, siblingGap, padding, orientation } = opts;
  const horizontal = orientation === 'horizontal';
  const mainStep = (horizontal ? nodeWidth : nodeHeight) + layerGap;
  const crossStep = (horizontal ? nodeHeight : nodeWidth) + siblingGap;
  const widest = Math.max(...layers.map((l) => l.length));
  const mainSize = padding * 2 + (layerCount - 1) * mainStep + (horizontal ? nodeWidth : nodeHeight);
  const crossSize = padding * 2 + (widest - 1) * crossStep + (horizontal ? nodeHeight : nodeWidth);

  const out = new Map<string, Positioned>();
  layers.forEach((l, li) => {
    const offset = ((widest - l.length) * crossStep) / 2; // centre short layers
    l.forEach((id, k) => {
      const main = padding + li * mainStep + (horizontal ? nodeWidth : nodeHeight) / 2;
      const cross = padding + offset + k * crossStep + (horizontal ? nodeHeight : nodeWidth) / 2;
      out.set(id, { id, layer: li, x: horizontal ? main : cross, y: horizontal ? cross : main });
    });
  });

  return {
    nodes: out,
    width: horizontal ? mainSize : crossSize,
    height: horizontal ? crossSize : mainSize,
    orientation,
  };
}
