/**
 * @file random.ts
 * @module engine/core/random
 *
 * Deterministic, seedable random number generation for the CausalTwin engine.
 *
 * WHY THIS EXISTS
 * ---------------
 * `Math.random()` cannot be seeded. A causal engine must be reproducible: the same
 * seed must always produce the same simulated plant, the same discovered graph and
 * the same recommendation, so that a judge, a test, or an auditor can re-run any
 * result and get an identical answer. Every random draw in the engine therefore
 * flows through an instance of {@link Rng}.
 *
 * ALGORITHMS
 * ----------
 * - Uniform: Mulberry32, a fast 32-bit generator with a full 2^32 period. It is NOT
 *   cryptographically secure and must never be used for secrets (we never do).
 * - Normal: Box–Muller transform, caching the second value of each pair.
 */

/** A seedable pseudo-random number generator. One instance per independent stream. */
export class Rng {
  /** Internal 32-bit state of the Mulberry32 generator. */
  private state: number;

  /** Second normal deviate produced by the last Box–Muller call, if not yet used. */
  private spareNormal: number | null = null;

  /**
   * @param seed Any finite number. It is folded into an unsigned 32-bit integer so
   *             that seeds such as 0, 42 or Date.now() all work.
   */
  constructor(seed: number) {
    // `>>> 0` converts any number into an unsigned 32-bit integer.
    this.state = Math.floor(seed) >>> 0;
  }

  /** Returns a uniform float in the half-open interval [0, 1). */
  uniform(): number {
    // Mulberry32: advance the state by a fixed odd constant (Weyl sequence)...
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    // ...then scramble the bits with two multiply-xorshift rounds.
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    // Divide by 2^32 to map the 32-bit integer into [0, 1).
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * Returns a normally distributed value.
   * @param mean Mean of the distribution (default 0).
   * @param sd   Standard deviation (default 1). Must be >= 0.
   */
  normal(mean = 0, sd = 1): number {
    // Box–Muller produces two independent deviates; reuse the cached one if present.
    if (this.spareNormal !== null) {
      const cached = this.spareNormal;
      this.spareNormal = null;
      return mean + sd * cached;
    }
    // Draw u1 from (0, 1] so that Math.log(u1) is always finite.
    const u1 = 1 - this.uniform();
    const u2 = this.uniform();
    // Radius and angle of the polar form.
    const radius = Math.sqrt(-2 * Math.log(u1));
    const angle = 2 * Math.PI * u2;
    // Keep the sine branch for the next call, return the cosine branch now.
    this.spareNormal = radius * Math.sin(angle);
    return mean + sd * radius * Math.cos(angle);
  }

  /** Returns true with probability `p` (a Bernoulli trial). */
  bernoulli(p: number): boolean {
    return this.uniform() < p;
  }

  /** Returns an integer in [0, maxExclusive). Used for bootstrap resampling. */
  int(maxExclusive: number): number {
    return Math.floor(this.uniform() * maxExclusive);
  }

  /**
   * Derives an independent child generator. Lets parallel jobs (for example each
   * bootstrap round) own their own stream without sharing mutable state.
   */
  fork(salt: number): Rng {
    // Mix the current draw with the salt using a large odd multiplier (golden ratio).
    return new Rng(Math.imul((this.uniform() * 4294967296) >>> 0, 0x9e3779b1) ^ salt);
  }
}
