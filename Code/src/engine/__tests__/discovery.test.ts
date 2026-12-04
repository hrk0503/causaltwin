/**
 * Tests for causal discovery (PC-stable + Meek rules) on small graphs whose
 * correct answer is known by construction.
 */
import { describe, expect, it } from 'vitest';
import { Rng } from '../core/random';
import { MixedGraph } from '../discovery/graph';
import { applyMeekRules, runPc } from '../discovery/pc';
import { scoreGraph } from '../causal/metrics';

/** Generates n samples from a linear-Gaussian SEM given in topological order. */
function sem(n: number, seed: number, equations: ((v: number[]) => number)[]): number[][] {
  const rng = new Rng(seed);
  const cols = equations.map(() => new Array<number>(n));
  for (let t = 0; t < n; t++) {
    const v: number[] = [];
    equations.forEach((eq, i) => {
      v[i] = eq(v) + rng.normal();
      cols[i][t] = v[i];
    });
  }
  return cols;
}

describe('PC-stable', () => {
  it('finds and orients a collider X -> Z <- Y', () => {
    const cols = sem(3000, 1, [() => 0, () => 0, (v) => 0.8 * v[0] + 0.8 * v[1]]);
    const { graph } = runPc(cols, { autocorrelationCorrection: false });
    expect(graph.adj[0][1]).toBe(false); // X and Y independent
    expect(graph.isDirected(0, 2)).toBe(true);
    expect(graph.isDirected(1, 2)).toBe(true);
  });

  it('keeps a chain X -> Z -> Y undirected without background knowledge (Markov equivalence)', () => {
    const cols = sem(3000, 2, [() => 0, (v) => 0.9 * v[0], (v) => 0.9 * v[1]]);
    const { graph } = runPc(cols, { autocorrelationCorrection: false });
    expect(graph.adj[0][2]).toBe(false);
    expect(graph.isUndirected(0, 1)).toBe(true);
    expect(graph.isUndirected(1, 2)).toBe(true);
  });

  it('orients a chain once tiers say X comes first', () => {
    const cols = sem(3000, 2, [() => 0, (v) => 0.9 * v[0], (v) => 0.9 * v[1]]);
    const { graph } = runPc(cols, { autocorrelationCorrection: false, tiers: [0, 1, 1] });
    expect(graph.isDirected(0, 1)).toBe(true);
    expect(graph.isDirected(1, 2)).toBe(true); // propagated by Meek rule R1
  });

  it('is order-independent (PC-stable): permuting columns gives the same skeleton', () => {
    const cols = sem(2000, 4, [() => 0, (v) => 0.7 * v[0], (v) => 0.7 * v[0], (v) => 0.6 * v[1] + 0.6 * v[2]]);
    const a = runPc(cols, { autocorrelationCorrection: false }).graph;
    const perm = [3, 1, 0, 2];
    const b = runPc(
      perm.map((i) => cols[i]),
      { autocorrelationCorrection: false },
    ).graph;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) expect(b.adj[perm.indexOf(i)][perm.indexOf(j)]).toBe(a.adj[i][j]);
    }
  });
});

describe('Meek rules', () => {
  it('R1 orients b - c when a -> b and a, c are not adjacent', () => {
    const g = new MixedGraph(3);
    g.addUndirected(0, 1);
    g.addUndirected(1, 2);
    g.orient(0, 1);
    applyMeekRules(g);
    expect(g.isDirected(1, 2)).toBe(true);
  });

  it('R2 orients a - c when a -> b -> c', () => {
    const g = new MixedGraph(3);
    g.addUndirected(0, 1);
    g.addUndirected(1, 2);
    g.addUndirected(0, 2);
    g.orient(0, 1);
    g.orient(1, 2);
    applyMeekRules(g);
    expect(g.isDirected(0, 2)).toBe(true);
  });

  it('never creates a cycle', () => {
    const g = new MixedGraph(3);
    g.addUndirected(0, 1);
    g.addUndirected(1, 2);
    g.addUndirected(2, 0);
    g.orient(0, 1);
    g.orient(1, 2);
    expect(g.tryOrient(2, 0)).toBe(false);
  });
});

describe('scoreGraph', () => {
  it('gives SHD 0 for a perfect graph and counts errors otherwise', () => {
    const truth = [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
    ];
    const perfect = truth.map((e) => ({ ...e, status: 'verified' as const, stability: 1, strength: 1, pValue: 0 }));
    expect(scoreGraph(perfect, truth).shd).toBe(0);
    const flipped = [
      { from: 'b', to: 'a', status: 'observational' as const, stability: 1, strength: 1, pValue: 0 },
      { from: 'c', to: 'd', status: 'observational' as const, stability: 1, strength: 1, pValue: 0 },
    ];
    const s = scoreGraph(flipped, truth);
    expect(s.falsePositives).toBe(1);
    expect(s.falseNegatives).toBe(1);
    expect(s.shd).toBe(3); // flip + delete + add
  });
});
