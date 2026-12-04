/**
 * Unit tests for the numerical core (engine/core). These pin down the maths every
 * other module depends on: if one of these fails, nothing downstream can be trusted.
 */
import { describe, expect, it } from 'vitest';
import { Rng } from '../core/random';
import {
  compareMeans,
  correlation,
  fisherZPValue,
  fitLinear,
  fitLogistic,
  invert,
  logisticLikelihoodRatioPValue,
  normalCdf,
  partialCorrelation,
  correlationMatrix,
  quantile,
  sigmoid,
} from '../core/stats';

describe('Rng', () => {
  it('is deterministic for a given seed', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 100; i++) expect(a.uniform()).toBe(b.uniform());
  });

  it('produces standard normal draws with mean ~0 and sd ~1', () => {
    const rng = new Rng(7);
    const xs = Array.from({ length: 20000 }, () => rng.normal());
    const m = xs.reduce((s, x) => s + x, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
    expect(Math.abs(m)).toBeLessThan(0.03);
    expect(Math.abs(sd - 1)).toBeLessThan(0.03);
  });
});

describe('linear algebra', () => {
  it('inverts a matrix (A * A^-1 = I)', () => {
    const A = [
      [4, 2, 0.5],
      [2, 3, 1],
      [0.5, 1, 2],
    ];
    const inv = invert(A)!;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const v = A[i].reduce((s, a, k) => s + a * inv[k][j], 0);
        expect(v).toBeCloseTo(i === j ? 1 : 0, 9);
      }
    }
  });

  it('returns null for a singular matrix', () => {
    expect(
      invert([
        [1, 2],
        [2, 4],
      ]),
    ).toBeNull();
  });
});

describe('distributions and tests', () => {
  it('normalCdf matches known values', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6);
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(normalCdf(-1.96)).toBeCloseTo(0.025, 3);
  });

  it('fisherZPValue: zero correlation is not significant, strong one is', () => {
    expect(fisherZPValue(0, 1000, 0)).toBeCloseTo(1, 6);
    expect(fisherZPValue(0.3, 1000, 2)).toBeLessThan(1e-10);
  });

  it('quantile interpolates', () => {
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(quantile([0, 10], 0.25)).toBe(2.5);
  });

  it('compareMeans detects a real shift and ignores none', () => {
    const rng = new Rng(1);
    const a = Array.from({ length: 2000 }, () => rng.normal(1, 1));
    const b = Array.from({ length: 2000 }, () => rng.normal(0, 1));
    const c = Array.from({ length: 2000 }, () => rng.normal(0, 1));
    expect(compareMeans(a, b).pValue).toBeLessThan(1e-10);
    expect(compareMeans(c, b).pValue).toBeGreaterThan(0.001);
  });
});

describe('partial correlation (the core of causal discovery)', () => {
  // Chain X -> Z -> Y: X and Y are correlated, but independent given Z.
  const rng = new Rng(3);
  const n = 5000;
  const X = Array.from({ length: n }, () => rng.normal());
  const Z = X.map((x) => 0.8 * x + rng.normal(0, 0.6));
  const Y = Z.map((z) => 0.8 * z + rng.normal(0, 0.6));
  const R = correlationMatrix([X, Z, Y]);

  it('sees the marginal correlation', () => {
    expect(Math.abs(correlation(X, Y))).toBeGreaterThan(0.4);
  });

  it('removes it when conditioning on the mediator', () => {
    expect(Math.abs(partialCorrelation(R, 0, 2, [1]))).toBeLessThan(0.05);
  });
});

describe('regression', () => {
  it('fitLinear recovers known coefficients', () => {
    const rng = new Rng(5);
    const x1 = Array.from({ length: 4000 }, () => rng.normal());
    const x2 = Array.from({ length: 4000 }, () => rng.normal());
    const y = x1.map((v, i) => 2 + 3 * v - 1.5 * x2[i] + rng.normal(0, 0.5));
    const fit = fitLinear(y, [x1, x2]);
    expect(fit.intercept).toBeCloseTo(2, 1);
    expect(fit.coefficients[0]).toBeCloseTo(3, 1);
    expect(fit.coefficients[1]).toBeCloseTo(-1.5, 1);
    expect(fit.residualSd).toBeCloseTo(0.5, 1);
  });

  it('fitLogistic recovers a known slope', () => {
    const rng = new Rng(9);
    const x = Array.from({ length: 8000 }, () => rng.normal(0, 2));
    const y = x.map((v) => (rng.bernoulli(sigmoid(-1 + 1.2 * v)) ? 1 : 0));
    const fit = fitLogistic(y, [x]);
    expect(fit.intercept).toBeCloseTo(-1, 0);
    expect(fit.coefficients[0]).toBeGreaterThan(1.0);
    expect(fit.coefficients[0]).toBeLessThan(1.4);
  });

  it('logistic likelihood-ratio test rejects a useless predictor and keeps a useful one', () => {
    const rng = new Rng(11);
    const t = Array.from({ length: 4000 }, () => rng.normal());
    const noise = t.map((v) => 0.7 * v + rng.normal(0, 0.7)); // correlated with t, no own effect
    const y = t.map((v) => (rng.bernoulli(sigmoid(2 * v)) ? 1 : 0));
    expect(logisticLikelihoodRatioPValue(y, [t], noise)).toBeGreaterThan(0.01);
    expect(logisticLikelihoodRatioPValue(y, [noise], t)).toBeLessThan(1e-6);
  });
});
