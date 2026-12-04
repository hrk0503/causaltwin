/**
 * @file graph.ts
 * @module engine/discovery/graph
 *
 * A small mixed graph (directed + undirected edges) over variable indices 0..p-1,
 * the working representation of a CPDAG during causal discovery.
 *
 * ENCODING
 * --------
 *   adj[i][j] === true            i and j are adjacent (symmetric)
 *   dir[i][j] === true            the edge is oriented i -> j
 *   adjacent and neither dir set  the edge is undirected  i - j
 * Invariant: dir[i][j] and dir[j][i] are never both true.
 */

export class MixedGraph {
  /** Number of nodes. */
  readonly size: number;
  /** Symmetric adjacency matrix. */
  readonly adj: boolean[][];
  /** Orientation matrix; dir[i][j] means i -> j. */
  readonly dir: boolean[][];

  constructor(size: number, complete = false) {
    this.size = size;
    // A complete graph is PC's starting point; an empty one is used for copies.
    this.adj = Array.from({ length: size }, (_, i) => Array.from({ length: size }, (_, j) => complete && i !== j));
    this.dir = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  }

  /** Deep copy (graphs are mutated during orientation, so callers copy first). */
  clone(): MixedGraph {
    const g = new MixedGraph(this.size);
    for (let i = 0; i < this.size; i++) {
      for (let j = 0; j < this.size; j++) {
        g.adj[i][j] = this.adj[i][j];
        g.dir[i][j] = this.dir[i][j];
      }
    }
    return g;
  }

  /** Removes the edge between i and j entirely. */
  removeEdge(i: number, j: number): void {
    this.adj[i][j] = this.adj[j][i] = false;
    this.dir[i][j] = this.dir[j][i] = false;
  }

  /** Adds an undirected edge (used when building graphs from edge lists). */
  addUndirected(i: number, j: number): void {
    this.adj[i][j] = this.adj[j][i] = true;
    this.dir[i][j] = this.dir[j][i] = false;
  }

  /** Orients i -> j. The pair must already be adjacent. */
  orient(i: number, j: number): void {
    this.dir[i][j] = true;
    this.dir[j][i] = false;
  }

  /** True when the edge exists and is still undirected. */
  isUndirected(i: number, j: number): boolean {
    return this.adj[i][j] && !this.dir[i][j] && !this.dir[j][i];
  }

  /** True when the edge is oriented i -> j. */
  isDirected(i: number, j: number): boolean {
    return this.adj[i][j] && this.dir[i][j];
  }

  /** Indices adjacent to i (any edge type). */
  neighbors(i: number): number[] {
    const out: number[] = [];
    for (let j = 0; j < this.size; j++) if (this.adj[i][j]) out.push(j);
    return out;
  }

  /** Indices with an oriented edge INTO i. */
  parents(i: number): number[] {
    const out: number[] = [];
    for (let j = 0; j < this.size; j++) if (this.dir[j][i] && this.adj[j][i]) out.push(j);
    return out;
  }

  /** Indices with an oriented edge OUT of i. */
  children(i: number): number[] {
    const out: number[] = [];
    for (let j = 0; j < this.size; j++) if (this.dir[i][j] && this.adj[i][j]) out.push(j);
    return out;
  }

  /** Every unordered adjacent pair (i < j). */
  pairs(): [number, number][] {
    const out: [number, number][] = [];
    for (let i = 0; i < this.size; i++) for (let j = i + 1; j < this.size; j++) if (this.adj[i][j]) out.push([i, j]);
    return out;
  }

  /**
   * True if a directed path from `from` to `to` exists using only oriented edges.
   * Used to reject an orientation that would create a cycle.
   */
  hasDirectedPath(from: number, to: number): boolean {
    const seen = new Set<number>([from]);
    const stack = [from];
    while (stack.length) {
      const node = stack.pop()!;
      if (node === to) return true;
      for (const child of this.children(node)) {
        if (!seen.has(child)) {
          seen.add(child);
          stack.push(child);
        }
      }
    }
    return false;
  }

  /**
   * Orients i -> j only if it is legal: the edge is undirected and the new arrow
   * does not close a directed cycle. Returns true when the orientation was applied.
   */
  tryOrient(i: number, j: number): boolean {
    if (!this.isUndirected(i, j)) return false;
    if (this.hasDirectedPath(j, i)) return false; // would create j ~> i -> j
    this.orient(i, j);
    return true;
  }
}

/** Every k-element subset of `items` (k is small: PC caps the conditioning size). */
export function combinations<T>(items: readonly T[], k: number): T[][] {
  const out: T[][] = [];
  const current: T[] = [];
  const recurse = (start: number) => {
    if (current.length === k) {
      out.push([...current]);
      return;
    }
    for (let i = start; i < items.length; i++) {
      current.push(items[i]);
      recurse(i + 1);
      current.pop();
    }
  };
  recurse(0);
  return out;
}
