/**
 * @file stats.ts
 * @module engine/core/stats
 *
 * Numerical and statistical primitives used by every other part of the engine:
 * descriptive statistics, correlation and partial correlation, the Fisher-z
 * conditional-independence test, linear (OLS) and logistic regression, and the
 * two-sample tests used by the experiment agent.
 *
 * DESIGN NOTES
 * ------------
 * - Zero dependencies. Everything is plain TypeScript so the engine runs the same
 *   in a browser Web Worker, in Node (tests) and on a server.
 * - Data is column-major (`number[]` per variable). Causal discovery repeatedly
 *   needs whole columns, so this layout avoids copying.
 * - Every function is pure (no hidden state), which makes it trivially testable
 *   and safe to call from parallel workers.
 */

/** A dense matrix stored as an array of rows. Small (<= 64x64) in this engine. */
export type Matrix = number[][];

// ---------------------------------------------------------------------------
// Descriptive statistics
// ---------------------------------------------------------------------------

/** Arithmetic mean. Returns NaN for an empty array (caller must guard). */
export function mean(values: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return sum / values.length;
}

/** Unbiased sample variance (divides by n - 1). */
export function variance(values: ArrayLike<number>): number {
  const m = mean(values);
  let sumSq = 0;
  for (let i = 0; i < values.length; i++) {
    const d = values[i] - m;
    sumSq += d * d;
  }
  return sumSq / Math.max(1, values.length - 1);
}

/** Sample standard deviation. */
export function std(values: ArrayLike<number>): number {
  return Math.sqrt(variance(values));
}

/** Linear-interpolated quantile, q in [0, 1]. Does not mutate the input. */
export function quantile(values: ArrayLike<number>, q: number): number {
  const sorted = Array.from(values).sort((a, b) => a - b);
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  // Blend the two neighbours in proportion to the fractional position.
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Pearson correlation between two equal-length columns. 0 if either is constant. */
export function correlation(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const ma = mean(a);
  const mb = mean(b);
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let i = 0; i < a.length; i++) {
    const da = a[i] - ma;
    const db = b[i] - mb;
    sab += da * db;
    saa += da * da;
    sbb += db * db;
  }
  // A constant column has no defined correlation; report "no linear relation".
  if (saa === 0 || sbb === 0) return 0;
  return sab / Math.sqrt(saa * sbb);
}

/**
 * Full correlation matrix of a set of columns, O(p^2 * n).
 * Computed once per analysis and reused by every conditional-independence test.
 */
export function correlationMatrix(columns: ArrayLike<number>[]): Matrix {
  const p = columns.length;
  const n = p === 0 ? 0 : columns[0].length;
  // Standardise each column once (z-scores) so each pair costs one dot product.
  const z = columns.map((col) => {
    const m = mean(col);
    const s = std(col) || 1; // constant column -> divide by 1, stays all zeros
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = (col[i] - m) / s;
    return out;
  });
  const corr: Matrix = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  for (let i = 0; i < p; i++) {
    corr[i][i] = 1;
    for (let j = i + 1; j < p; j++) {
      let dot = 0;
      for (let k = 0; k < n; k++) dot += z[i][k] * z[j][k];
      // Divide by n - 1 to match the unbiased std used in standardisation; clamp
      // against floating-point drift just outside [-1, 1].
      const r = Math.max(-1, Math.min(1, dot / Math.max(1, n - 1)));
      corr[i][j] = r;
      corr[j][i] = r;
    }
  }
  return corr;
}

/**
 * Lag-1 cross-correlation matrix: L[a][b] = corr(x_a(t), x_b(t-1)) on z-scores.
 * Together with the ordinary correlation matrix it gives the lag-1
 * autocorrelation of ANY linear residual in O(k^2) (see residualAutocorrelation),
 * without touching the raw data again.
 */
export function lagCorrelationMatrix(columns: ArrayLike<number>[]): Matrix {
  const p = columns.length;
  const n = p === 0 ? 0 : columns[0].length;
  const z = columns.map((col) => {
    const m = mean(col);
    const s = std(col) || 1;
    return Float64Array.from({ length: n }, (_, i) => (col[i] - m) / s);
  });
  const L: Matrix = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  for (let a = 0; a < p; a++) {
    for (let b = 0; b < p; b++) {
      let dot = 0;
      for (let t = 1; t < n; t++) dot += z[a][t] * z[b][t - 1];
      L[a][b] = dot / Math.max(1, n - 1);
    }
  }
  return L;
}

/**
 * Lag-1 autocorrelation of the residual of variable i after linear regression on
 * the set S, computed from the correlation matrix R and the lag matrix L:
 *   e = z_i - b'z_S,  b = R_SS^-1 R_Si
 *   acf(e) = [L_ii - b'L_Si - L_iS b + b'L_SS b] / [1 - R_iS b]
 * This is what matters for a conditional-independence test: a slow trend that the
 * conditioning set already explains should not shrink the effective sample size.
 */
export function residualAutocorrelation(R: Matrix, L: Matrix, i: number, S: readonly number[]): number {
  if (S.length === 0) return L[i][i];
  const Rss = S.map((a) => S.map((b) => R[a][b] + (a === b ? 1e-9 : 0)));
  const b = solve(
    Rss,
    S.map((a) => R[a][i]),
  );
  if (!b) return L[i][i];
  let num = L[i][i];
  let den = 1;
  S.forEach((sa, k) => {
    num -= b[k] * (L[sa][i] + L[i][sa]);
    den -= b[k] * R[i][sa];
    S.forEach((sb, l) => (num += b[k] * b[l] * L[sa][sb]));
  });
  return den <= 1e-9 ? 0 : num / den;
}

// ---------------------------------------------------------------------------
// Linear algebra
// ---------------------------------------------------------------------------

/**
 * Inverts a square matrix with Gauss–Jordan elimination and partial pivoting.
 * @returns The inverse, or `null` when the matrix is singular / ill-conditioned.
 */
export function invert(matrix: Matrix): Matrix | null {
  const n = matrix.length;
  // Build the augmented matrix [A | I] as a working copy (never mutate the input).
  const a = matrix.map((row, i) => {
    const identity = new Array<number>(n).fill(0);
    identity[i] = 1;
    return [...row, ...identity];
  });
  for (let col = 0; col < n; col++) {
    // Partial pivoting: pick the row with the largest absolute value in this column
    // to keep the elimination numerically stable.
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    }
    if (Math.abs(a[pivot][col]) < 1e-12) return null; // singular
    [a[col], a[pivot]] = [a[pivot], a[col]];
    // Scale the pivot row so the pivot becomes exactly 1.
    const pv = a[col][col];
    for (let c = 0; c < 2 * n; c++) a[col][c] /= pv;
    // Eliminate this column from every other row.
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = a[r][col];
      if (factor === 0) continue;
      for (let c = 0; c < 2 * n; c++) a[r][c] -= factor * a[col][c];
    }
  }
  // The right half of the augmented matrix is now A^-1.
  return a.map((row) => row.slice(n));
}

/** Solves the linear system A x = b. Returns null when A is singular. */
export function solve(A: Matrix, b: number[]): number[] | null {
  const inv = invert(A);
  if (!inv) return null;
  return inv.map((row) => row.reduce((acc, v, j) => acc + v * b[j], 0));
}

// ---------------------------------------------------------------------------
// Conditional independence: partial correlation + Fisher-z
// ---------------------------------------------------------------------------

/**
 * Partial correlation of variables i and j given a conditioning set, computed
 * from the precision (inverse) of the correlation sub-matrix:
 *   rho_ij|S = -P_ij / sqrt(P_ii * P_jj),  P = (R[{i,j} ∪ S])^-1
 * Under a linear-Gaussian model, rho = 0 exactly when i ⫫ j | S.
 */
export function partialCorrelation(corr: Matrix, i: number, j: number, given: readonly number[]): number {
  if (given.length === 0) return corr[i][j];
  const idx = [i, j, ...given];
  const sub = idx.map((r) => idx.map((c) => corr[r][c]));
  // Add a tiny ridge on the diagonal so near-collinear sensors do not break inversion.
  for (let k = 0; k < sub.length; k++) sub[k][k] += 1e-9;
  const precision = invert(sub);
  if (!precision) return 0; // degenerate set -> treat as no evidence of dependence
  const r = -precision[0][1] / Math.sqrt(precision[0][0] * precision[1][1]);
  return Math.max(-0.999999, Math.min(0.999999, r));
}

/**
 * Standard normal cumulative distribution function.
 * Uses the Abramowitz & Stegun 7.1.26 erf approximation (|error| < 1.5e-7).
 */
export function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

/**
 * Fisher-z test p-value for H0: partial correlation r = 0.
 * @param r Sample partial correlation.
 * @param n Number of samples.
 * @param k Size of the conditioning set (each conditioned variable costs a degree of freedom).
 */
export function fisherZPValue(r: number, n: number, k: number): number {
  const dof = n - k - 3;
  if (dof <= 0) return 1; // not enough data to reject independence
  const z = 0.5 * Math.log((1 + r) / (1 - r)) * Math.sqrt(dof);
  return 2 * (1 - normalCdf(Math.abs(z)));
}

// ---------------------------------------------------------------------------
// Regression
// ---------------------------------------------------------------------------

/** Result of an ordinary-least-squares fit y = intercept + Σ beta_k x_k + e. */
export interface LinearFit {
  intercept: number;
  /** One coefficient per predictor, in the order the predictors were given. */
  coefficients: number[];
  /** Standard deviation of the residuals (used to simulate noise in what-ifs). */
  residualSd: number;
  /** Coefficient of determination, 0..1. */
  r2: number;
}

/**
 * Ordinary least squares via the normal equations (X'X + λI) β = X'y.
 * A tiny ridge λ keeps the solve stable when two sensors are almost collinear.
 */
export function fitLinear(y: ArrayLike<number>, predictors: ArrayLike<number>[], ridge = 1e-6): LinearFit {
  const n = y.length;
  const p = predictors.length + 1; // +1 for the intercept column
  // Accumulate X'X and X'y without materialising the design matrix.
  const xtx: Matrix = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const xty = new Array<number>(p).fill(0);
  const row = new Array<number>(p);
  for (let i = 0; i < n; i++) {
    row[0] = 1;
    for (let k = 1; k < p; k++) row[k] = predictors[k - 1][i];
    for (let a = 0; a < p; a++) {
      xty[a] += row[a] * y[i];
      for (let b = a; b < p; b++) xtx[a][b] += row[a] * row[b];
    }
  }
  // Mirror the upper triangle and add the ridge (not on the intercept).
  for (let a = 0; a < p; a++) {
    for (let b = 0; b < a; b++) xtx[a][b] = xtx[b][a];
    if (a > 0) xtx[a][a] += ridge * n;
  }
  const beta = solve(xtx, xty) ?? new Array<number>(p).fill(0);
  // Residual statistics for noise simulation and goodness of fit.
  const yMean = mean(y);
  let sse = 0;
  let sst = 0;
  for (let i = 0; i < n; i++) {
    let pred = beta[0];
    for (let k = 1; k < p; k++) pred += beta[k] * predictors[k - 1][i];
    sse += (y[i] - pred) ** 2;
    sst += (y[i] - yMean) ** 2;
  }
  return {
    intercept: beta[0],
    coefficients: beta.slice(1),
    residualSd: Math.sqrt(sse / Math.max(1, n - p)),
    r2: sst === 0 ? 0 : 1 - sse / sst,
  };
}

/** Logistic function σ(x) = 1 / (1 + e^-x), written to avoid overflow for large |x|. */
export function sigmoid(x: number): number {
  if (x >= 0) return 1 / (1 + Math.exp(-x));
  const e = Math.exp(x);
  return e / (1 + e);
}

/** Result of a logistic-regression fit P(y=1) = σ(intercept + Σ beta_k x_k). */
export interface LogisticFit {
  intercept: number;
  coefficients: number[];
  /** Means and standard deviations used to standardise the predictors internally. */
  centers: number[];
  scales: number[];
}

/**
 * Logistic regression by iteratively re-weighted least squares (Newton's method)
 * on standardised predictors, with an L2 ridge for stability on rare events.
 * Coefficients are returned on the ORIGINAL scale of each predictor.
 */
export function fitLogistic(y: ArrayLike<number>, predictors: ArrayLike<number>[], ridge = 1e-3, iterations = 30): LogisticFit {
  const n = y.length;
  const k = predictors.length;
  // Standardise predictors so Newton steps are well conditioned.
  const centers = predictors.map((c) => mean(c));
  const scales = predictors.map((c) => std(c) || 1);
  const z = predictors.map((c, j) => Float64Array.from(c as ArrayLike<number>, (v) => (v - centers[j]) / scales[j]));
  // Start from the base rate: intercept = logit(mean(y)).
  const base = Math.min(0.999, Math.max(0.001, mean(y)));
  const w = new Array<number>(k + 1).fill(0);
  w[0] = Math.log(base / (1 - base));
  for (let it = 0; it < iterations; it++) {
    // Gradient g = X'(y - p) - λw and Hessian H = X'WX + λI, with W = p(1-p).
    const g = new Array<number>(k + 1).fill(0);
    const H: Matrix = Array.from({ length: k + 1 }, () => new Array<number>(k + 1).fill(0));
    for (let i = 0; i < n; i++) {
      let eta = w[0];
      for (let j = 0; j < k; j++) eta += w[j + 1] * z[j][i];
      const p = sigmoid(eta);
      const weight = Math.max(1e-9, p * (1 - p));
      const resid = y[i] - p;
      for (let a = 0; a <= k; a++) {
        const xa = a === 0 ? 1 : z[a - 1][i];
        g[a] += xa * resid;
        for (let b = a; b <= k; b++) {
          const xb = b === 0 ? 1 : z[b - 1][i];
          H[a][b] += weight * xa * xb;
        }
      }
    }
    for (let a = 0; a <= k; a++) {
      for (let b = 0; b < a; b++) H[a][b] = H[b][a];
      if (a > 0) {
        H[a][a] += ridge * n;
        g[a] -= ridge * n * w[a];
      }
    }
    const step = solve(H, g);
    if (!step) break;
    let maxStep = 0;
    for (let a = 0; a <= k; a++) {
      w[a] += step[a];
      maxStep = Math.max(maxStep, Math.abs(step[a]));
    }
    if (maxStep < 1e-7) break; // converged
  }
  // Convert from standardised to original units: β_j = w_j / s_j, intercept absorbs centres.
  const coefficients = w.slice(1).map((wj, j) => wj / scales[j]);
  const intercept = w[0] - coefficients.reduce((acc, bj, j) => acc + bj * centers[j], 0);
  return { intercept, coefficients, centers, scales };
}

/** Bernoulli log-likelihood of 0/1 data `y` under a fitted logistic model. */
export function logisticLogLikelihood(y: ArrayLike<number>, predictors: ArrayLike<number>[], fit: LogisticFit): number {
  let ll = 0;
  for (let i = 0; i < y.length; i++) {
    let eta = fit.intercept;
    for (let k = 0; k < predictors.length; k++) eta += fit.coefficients[k] * predictors[k][i];
    // Clamp probabilities away from 0 and 1 so log() stays finite.
    const p = Math.min(1 - 1e-12, Math.max(1e-12, sigmoid(eta)));
    ll += y[i] === 1 ? Math.log(p) : Math.log(1 - p);
  }
  return ll;
}

/**
 * Likelihood-ratio test for ONE extra predictor in a logistic regression.
 * Deviance D = 2 (ll_full - ll_reduced) follows a chi-square with 1 degree of
 * freedom under H0, so p = P(chi2_1 > D) = 2 (1 - Phi(sqrt(D))).
 * @param scale Optional factor (n_eff / n) to deflate D for autocorrelated data.
 */
export function logisticLikelihoodRatioPValue(y: ArrayLike<number>, others: ArrayLike<number>[], candidate: ArrayLike<number>, scale = 1): number {
  const reduced = fitLogistic(y, others);
  const full = fitLogistic(y, [...others, candidate]);
  const deviance = Math.max(0, 2 * (logisticLogLikelihood(y, [...others, candidate], full) - logisticLogLikelihood(y, others, reduced)));
  return 2 * (1 - normalCdf(Math.sqrt(deviance * scale)));
}

// ---------------------------------------------------------------------------
// Two-sample tests (used by the experiment agent)
// ---------------------------------------------------------------------------

/** Outcome of a two-sample comparison. */
export interface TwoSampleResult {
  /** Treatment minus control. */
  difference: number;
  /** Standard error of the difference. */
  standardError: number;
  /** Two-sided p-value. */
  pValue: number;
}

/**
 * Welch two-sample z-test for a difference in means (large-sample form).
 * Works for both continuous outcomes and 0/1 outcomes (where it equals the
 * unpooled two-proportion z-test).
 */
export function compareMeans(treatment: ArrayLike<number>, control: ArrayLike<number>): TwoSampleResult {
  const difference = mean(treatment) - mean(control);
  const standardError = Math.sqrt(variance(treatment) / treatment.length + variance(control) / control.length);
  if (standardError === 0) return { difference, standardError, pValue: difference === 0 ? 1 : 0 };
  const z = difference / standardError;
  return { difference, standardError, pValue: 2 * (1 - normalCdf(Math.abs(z))) };
}
