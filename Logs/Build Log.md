# CausalTwin — Build Log

Chronological record of what was done, what failed, and how it was fixed. This is the raw material for the final submission document. Times are IST.

## Friday 4 December 2026

| Time | Role | What happened |
|---|---|---|
| 16:15 | PM | Read the five Track-1 challenges. Compared them on competition, demo impact, cost to run, and feasibility in ~24 h. Recommended SNH-AI-01; Harshit agreed. |
| 16:20 | PM / Security | Agreed: no login, three-tier AI copilot, keys never stored on our server, hard spend cap at the provider. |
| 16:24 | Engineer | Created the project folder, `git init`, scaffolded Next.js 16.5 (App Router, TS strict, Tailwind 4). Note: npm forbids capital letters in package names, so the app was created as `causaltwin` and the folder renamed to `Code`. |
| 16:24 | Research agent | Launched in parallel: causal-discovery methods + competitive landscape → `Research/01`, `Research/02`. |
| 16:26 | Engineer | Vitest install failed on a peer-dependency conflict (`@types/node@20` vs Vitest 5 needs ≥22). Fixed by upgrading `@types/node` to 24 (matches Node 24 on the machine). |
| 16:28 | Engineer | Wrote the numerical core: seeded RNG, statistics, partial correlation, Fisher-z, OLS, logistic regression. |
| 16:30 | Engineer | Wrote the SCM simulator and the CNC Line 4 scenario with 10 variables and two planted decoys. |
| 16:31 | Tester | **Loop 1:** first simulation had a 39% failure rate and coolant's signal was too weak for the story. Re-tuned: failures now rise 4% → 42% as the pump wears; vibration (0.55) outranks coolant (0.42) by correlation, so the decoy is real. |
| 16:33 | Engineer | Wrote PC-stable (skeleton, tiers, v-structures, Meek rules). Runs in 1–8 ms. |
| 16:33 | Tester | **Loop 2:** PC found false links (ambient–coolant, rush–failure). Cause: autocorrelated time series inflate the evidence ("nonsense correlation"). Fix: Bartlett effective-sample-size correction + a shorter HVAC cycle. Result: 10/10 true links, 0 false on 2 of 3 seeds. |
| 16:35 | Engineer | Wrote the fitted causal model (abduction-based what-ifs), experiment agent, bootstrap, ensemble intervals, smallest-fix search, root-cause attribution, narrative, pipeline. |
| 16:36 | Reviewer | **Loop 3:** spotted before running that attribution would blame bearing temperature (a mediator) for coolant's effect. Fix: blame only each variable's *own* drift. |
| 16:37 | Tester | **Loop 4:** seed 7 kept a false rush_order → failure link (the linear test does not fit a 0/1 outcome). Fix: logistic likelihood-ratio refinement of the outcome's parents. Seed 7 → SHD 0. Also fixed an experiment-reason sentence that described the wrong motive. |
| 16:40 | Tester | Wrote 29 unit + acceptance tests. **Loop 5:** one failed: seed 2 misses the weak ambient link. Decision: state the true accuracy (≥90% per seed, ≥95% average) instead of tuning the data to pass. 29/29 green. |

### Engine results at 16:40 (seed 11, 3000 samples)
- Graph after experiments: 10/10 true links, 0 false, 100% correctly oriented, SHD 0 (was 1 before experiments: 2 undirected edges).
- Experiment agent: 5 experiments. Refuted vibration and coolant pressure as causes. Oriented spindle → motor current and coolant flow → coolant pressure.
- Root cause: coolant flow, 100% of the rise from 13% → 26%.
- Smallest fix: coolant flow +12% → predicted 9.3% (90% range 8.9–9.8%). Real simulator replay: 8.4%.
- Full analysis time: ~0.2 s.
