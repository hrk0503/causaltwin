/**
 * Tests for the graph layout (components/graph/layout.ts): no edge may pass under
 * a node it does not connect.
 *
 * Found 5 Dec by the independent QA pass: an edge that skipped layers was drawn
 * as one curve straight across the layers in between, so "coolant flow → bearing
 * temperature" ran under three other nodes and read as a different link.
 *
 * Geometry argued once, then checked on real graphs: between two layers an edge's
 * S-curve stays inside the empty gap (it starts and ends on the layer borders), and
 * inside a layer it runs straight along the main axis at its waypoint. So "never
 * under a node" holds when every layer an edge skips has a waypoint for it whose
 * line clears every node box in that layer.
 */

import { describe, expect, it } from 'vitest';
import { analyze } from '@/engine/analyze';
import { SCENARIOS } from '@/engine/scenarios';
import { simulate } from '@/engine/scenarios/scm';
import { layoutGraph, routeKey, type LayoutOptions } from '../layout';

// The sizes CausalGraph uses.
const OPTS: Record<'horizontal' | 'vertical', LayoutOptions> = {
  horizontal: { orientation: 'horizontal', nodeWidth: 160, nodeHeight: 48, layerGap: 64, siblingGap: 22, padding: 18 },
  vertical: { orientation: 'vertical', nodeWidth: 160, nodeHeight: 46, layerGap: 46, siblingGap: 14, padding: 18 },
};

// Both built-in systems over several seeds: real graphs, before and after experiments.
const graphs = SCENARIOS.flatMap((scenario) =>
  [1, 2, 3, 5, 8, 11, 13, 21, 34, 55].map((seed) => {
    const { result } = analyze(simulate(scenario, { samples: 2000, seed }), scenario, { datasetSeed: seed });
    return { name: `${scenario.id} seed ${seed}`, result };
  }),
);

describe('layout routes every edge around the nodes it does not connect', () => {
  for (const orientation of ['horizontal', 'vertical'] as const) {
    it(`${orientation}: a waypoint in every skipped layer, clear of every node box`, () => {
      const o = OPTS[orientation];
      const horizontal = orientation === 'horizontal';
      let longEdges = 0;
      for (const { name, result } of graphs) {
        const nodes = result.variables.map((v) => ({ id: v.id, isOutcome: v.id === result.outcomeId }));
        for (const edges of [result.graph, result.observationalGraph]) {
          const layout = layoutGraph(nodes, edges, o);
          for (const e of edges) {
            const a = layout.nodes.get(e.from)!;
            const b = layout.nodes.get(e.to)!;
            const skipped = b.layer - a.layer - 1;
            const route = layout.routes.get(routeKey(e.from, e.to)) ?? [];
            expect(route, `${name}: ${e.from} → ${e.to}`).toHaveLength(Math.max(0, skipped));
            if (skipped > 0) longEdges++;
            route.forEach((w, k) => {
              const li = a.layer + 1 + k;
              const wCross = horizontal ? w.y : w.x;
              for (const n of layout.nodes.values()) {
                if (n.layer !== li) continue;
                const nCross = horizontal ? n.y : n.x;
                const halfBox = (horizontal ? o.nodeHeight : o.nodeWidth) / 2;
                // The line (2–3 units wide) must stay outside the box, with air to spare.
                expect(Math.abs(wCross - nCross), `${name}: ${e.from} → ${e.to} under ${n.id}`).toBeGreaterThan(halfBox + 8);
              }
            });
          }
        }
      }
      // The case that failed must actually be exercised.
      expect(longEdges).toBeGreaterThan(0);
    });
  }

  it('is deterministic', () => {
    const { result } = graphs[0];
    const nodes = result.variables.map((v) => ({ id: v.id, isOutcome: v.id === result.outcomeId }));
    const a = layoutGraph(nodes, result.graph, OPTS.horizontal);
    const b = layoutGraph(nodes, result.graph, OPTS.horizontal);
    expect([...a.nodes.values()]).toEqual([...b.nodes.values()]);
    expect([...a.routes.entries()]).toEqual([...b.routes.entries()]);
  });
});
