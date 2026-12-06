# 01 - Causal Methods (implementation notes for the TS engine)

Researched 4 Dec 2026. Everything below is linear-Gaussian, so it matches our simulator. Sources are at the bottom; [n] refers to them.

## a) PC + Fisher-z, with time lags

**CI test (Fisher-z) [1][2]**
- Partial correlation r(i,j|S): invert the covariance submatrix over {i,j}∪S to get precision P, then r = -P_ij / sqrt(P_ii·P_jj). For |S| ≤ 3 a small Gauss-Jordan inverse is enough.
- z = 0.5·ln((1+r)/(1-r)); statistic = sqrt(n - |S| - 3)·|z|. Call i ⫫ j | S independent when the statistic < Φ⁻¹(1-α/2).
- **Choosing α:** 0.05 is the usual default (gCastle). Tigramite's PCMCI uses pc_alpha = 0.2 in its condition-selection stage [4][5]. A high α there keeps more edges, which the later stages then prune. Use 0.01 to 0.05 for the final skeleton.

**Skeleton (use PC-stable [3])**
1. Start from the complete undirected graph. Set ℓ = 0.
2. For each level ℓ, freeze every node's adjacency set first. This is what makes the result independent of variable order. Then, for each adjacent pair (i,j), test every subset S ⊆ adj(i)\{j} of size ℓ. If a test says independent, delete i–j and store sepset(i,j) = S.
3. Increase ℓ and repeat until no node has more than ℓ neighbours.

**Orientation**
- **V-structures:** for every non-adjacent pair i, k with a common neighbour j, if j ∉ sepset(i,k), orient i→j←k.
- **Meek rules [6]**, applied repeatedly until nothing changes:
  - R1: a→b–c with a, c non-adjacent ⇒ b→c.
  - R2: a→c→b with a–b ⇒ a→b, which avoids a cycle.
  - R3: a–c, a–d, c→b, d→b, a–b, with c, d non-adjacent ⇒ a→b.
  - R4 is only needed for general background knowledge. Under tiered (time-ordered) knowledge only R1 is required [7].
- Any edges still undirected are "orientable only by experiment". That is exactly the job of the experiment agent.

**Time lags (PCMCI idea [4][5])**
- Build the lagged variable set X_t, X_{t-1}, …, X_{t-τmax}; τmax = 2 to 3 is typical.
- Use time as tiers: any edge from a lagged node to a node at time t is forced to point forward, and edges between two past nodes are ignored.
- PCMCI runs in two stages:
  - **PC1:** a PC-style search that only removes candidate parents of each X_t.
  - **MCI:** tests X_{t-τ}→Y_t conditioning on the parents of both Y_t and X_{t-τ}. This controls false positives caused by autocorrelation.
- Contemporaneous edges (lag 0) still need the v-structure and R1 steps.
- Cheap version for us: PC1 followed by a single MCI pass over the surviving links.

## b) Interventional verification (the experiment agent)

- Observational data only identify the Markov equivalence class. Each undirected edge left after the Meek rules is ambiguous. In addition, a confounder can produce a dependence that no observational test removes.
- **Choosing the target:** Hauser & Bühlmann's OptSingle picks the single-vertex intervention that maximises the number of edges that become oriented, in the worst case, once the rules are re-run [8][9]. Our heuristic version:
  - Score each candidate node v as the number of undirected edges incident to v, plus the number of suspected spurious edges (high correlation with failure, weak conditional dependence).
  - Intervene on the top-scoring node, update the graph, and repeat until the budget is used up.
- **Test:** for edge X–Y, run do(X = x_hi) and do(X = x_lo), N runs or windows each, then compare Y.
  - Effect = mean(Y|do hi) - mean(Y|do lo).
  - Use Welch's t-test (or a permutation test). Significant means X→Y is confirmed.
  - Then run do(Y) and check X. No change means the edge is not Y→X.
- **Confounder trap:** do(sensor) leaves failure unchanged, so the edge is refuted. This is the demo moment. Show both bars side by side with the p-value.

## c) Effect estimation and do-propagation

- **Fit the SEM:** for each node, fit X_j = β·Pa(X_j) + c + ε by OLS, solving (AᵀA)β = Aᵀy (a small ridge λ ≈ 1e-6 helps stability). Store the residual variance σ_j² for simulation.
- **Backdoor adjustment [10]:** a set Z identifies the effect of X on Y if:
  - no node in Z is a descendant of X, and
  - Z blocks every path into X.
  - **Simplest valid choice:** Z = Pa(X).
  - Then the coefficient on X in the regression Y ~ X + Pa(X) is the total effect, in the linear case.
- **do(X = x) propagation:**
  - Cut X's incoming edges and fix X = x.
  - Visit the remaining nodes in topological order and compute X_j = Σβ·parents + c.
  - Expected effect: set noise to 0. Uncertainty band: sample ε ~ N(0, σ_j²) about 500 times.
  - Linear shortcut: the total effect of X on Y is the sum, over all directed paths, of the product of the edge coefficients on each path.
- **Lagged twin:** unroll the model over T steps so the intervention's effect can be watched over time.
- **Minimal intervention:** for each actionable node, binary-search the smallest |Δ| that keeps the predicted P(failure) below the threshold. Rank candidates by |Δ| relative to each node's allowed range, then confirm the winner on the real simulator.

## d) Confidence and scoring

- **Bootstrap stability [11]:**
  - Resample rows B = 50 to 100 times. With time series, resample contiguous blocks, not single rows.
  - Rerun PC on each sample. Confidence(edge) = the fraction of runs that contain the edge. Track the fraction for each direction separately.
  - In the UI, draw edges with confidence ≥ 0.8 solid, 0.5 to 0.8 dashed, and hide edges below 0.5.
- **Scoring against ground truth:**
  - **SHD [12]:** the number of extra edges, plus missing edges, plus reversed edges. Count an undirected edge as half or as one, and state which.
  - **Adjacency precision and recall:** computed on the skeleton.
  - **Orientation accuracy:** among true edges that were found, the share oriented correctly.
  - **Before and after experiments:** report all three metrics both times. The improvement is our headline number.
- **Quick refutation checks (DoWhy-style [13]):**
  - **Placebo treatment:** permute X. The estimated effect should fall to about 0.
  - **Random common cause:** add a noise covariate. The estimate should not move.
  - **Data subset:** re-estimate on 80% of the data. The estimate should stay stable.

## e) Pitfalls and honest UI phrasing

- **Faithfulness:** effects that cancel along two paths, or are almost zero, make PC miss edges. Near-violations happen often in finite samples [14].
- **Nonlinearity and non-Gaussian noise:** partial correlation only detects linear dependence. Thresholds and saturation in the machine model can hide edges.
- **Hidden confounders:** PC assumes causal sufficiency, meaning no unmeasured common causes. Only interventions or FCI-type methods handle latent confounders. Say so explicitly.
- **Sample size and multiple testing:** the number of tests grows quickly with the number of variables and τmax. Small n gives low power, and many tests give false edges. Bootstrap stability helps.
- **Benchmark gaming:** in simulated data, variance often increases along the causal order ("varsortability"), which makes discovery look easy. Standardise each variable before running PC, and say we did [15].
- **Autocorrelation:** time-series Granger or regression approaches produce spurious links unless conditioned as in MCI [4].

**UI wording:**
- "Discovered relationships are hypotheses from observational data under linear-Gaussian, no-hidden-confounder assumptions."
- "Edges marked ✓ were confirmed by a simulated intervention; others are statistical."
- "Confidence = fraction of bootstrap re-runs that recover the edge, not a probability of causation."
- "Recommendations are validated on the simulator, not on a physical machine."

## Sources
1. Kalisch & Bühlmann, PC for high-dim DAGs, JMLR 2007: https://jmlr.org/papers/v8/kalisch07a.html
2. causal-learn PC docs: https://causal-learn.readthedocs.io/en/latest/search_methods_index/Constraint-based%20causal%20discovery%20methods/PC.html ; gCastle PC source (α = 0.05): https://gcastle.readthedocs.io/en/latest/_modules/castle/algorithms/pc/pc.html
3. Colombo & Maathuis, PC-stable, JMLR 2014: https://jmlr.org/papers/v15/colombo14a.html
4. Runge et al., PCMCI, Science Advances 2019: https://pmc.ncbi.nlm.nih.gov/articles/PMC6881151 (preprint https://arxiv.org/abs/1702.07007)
5. Tigramite PCMCI source / docs: https://jakobrunge.github.io/tigramite/_modules/tigramite/pcmci.html , https://github.com/jakobrunge/tigramite
6. Meek, Causal inference and explanation with background knowledge, UAI 1995: https://www.microsoft.com/en-us/research/?p=154081
7. Bang & Didelez, tiered background knowledge, UAI 2023: https://arxiv.org/abs/2306.01638
8. Hauser & Bühlmann, optimal active-learning strategies: https://arxiv.org/abs/1205.4174
9. pcalg `opt.target` (OptSingle/OptUnb): https://search.r-project.org/CRAN/refmans/pcalg/html/opt.target.html
10. Pearl, Causal inference in statistics: an overview (back-door, sec. 3.3.1), 2009: https://ftp.cs.ucla.edu/pub/stat_ser/r350-reprint.pdf
11. Friedman, Goldszmidt & Wyner, bootstrap confidence for network features, UAI 1999: https://arxiv.org/abs/1301.6695
12. Tsamardinos et al., MMHC / SHD, Mach. Learn. 2006: https://link.springer.com/doi/10.1007/s10994-006-6889-7
13. DoWhy paper (refuters): https://arxiv.org/abs/2011.04216
14. Uhler et al., Geometry of faithfulness, Ann. Stat. 2013: https://arxiv.org/abs/1207.0547
15. Reisach et al., Beware of the simulated DAG, NeurIPS 2021: https://arxiv.org/abs/2102.13647
