# CausalTwin — Decision Log (append-only)

Every decision, with date, who decided, and why. Never edit an old row; add a new one that supersedes it.

| ID | Date (IST) | Decision | Decided by | Why / evidence |
|---|---|---|---|---|
| D-001 | 2026-12-04 16:20 | Build for challenge SNH-AI-01 (CausalTwin) | Harshit, on Claude's recommendation | Fewest likely competitors (sounds hard), most visual demo, accuracy provable against a known ground truth, core runs free with no API key. Runner-up: SNH-AI-05 TrustChain (easiest to finish, but many teams will build it) |
| D-002 | 2026-12-04 16:20 | No login / no accounts | Claude, agreed by Harshit | Judges must use the app instantly; no accounts means no credentials, sessions or personal data to protect |
| D-003 | 2026-12-04 16:20 | Three-tier AI copilot: no key / capped demo key / user's own key direct to Anthropic | Claude, agreed by Harshit ("you take call") | Free for everyone, safe handling of other people's keys, demo still works for judges |
| D-004 | 2026-12-04 16:20 | Hard spending cap enforced by Anthropic (separate "hackathon" key in a workspace with a $2 limit), not only by our code | Claude | An in-memory rate limit on serverless is per-instance and can be bypassed; the provider-side limit cannot |
| D-005 | 2026-12-04 16:20 | Keep the name CausalTwin | Claude ("you take call") | Judges instantly map it to the challenge |
| D-006 | 2026-12-04 16:24 | Stack: Next.js 16.5 + TypeScript + Tailwind 4 on Vercel; engine in TypeScript in a Web Worker | Claude | One deployment, no cold starts, zero server cost, data never leaves the browser. Python (DoWhy/causal-learn) rejected: second server, free hosts sleep ~50 s |
| D-007 | 2026-12-04 16:30 | Write our own causal engine rather than import a library | Claude | More impressive, no Python, fully explainable line by line; research confirmed no zero-install live tool exists (Research/02) |
| D-008 | 2026-12-04 16:31 | Factory scenario tuned: failure 4% → 42% as the pump wears; vibration (0.55) outranks coolant (0.42) by correlation | Claude | The decoy must be genuinely tempting, otherwise the demo proves nothing |
| D-009 | 2026-12-04 16:33 | Add Bartlett effective-sample-size correction to the Fisher-z test | Claude | First run had false links (ambient–coolant, rush–failure) from autocorrelated series; correction removed them |
| D-010 | 2026-12-04 16:36 | Root-cause attribution blames only each variable's OWN drift (residual shift for non-roots) | Claude | Otherwise bearing temperature (a mediator) would take the coolant's blame |
| D-011 | 2026-12-04 16:37 | Re-test the binary outcome's parents with a logistic likelihood-ratio test | Claude | Linear test left a false rush_order → failure link on seed 7; fixed, SHD 0 |
| D-012 | 2026-12-04 16:40 | Accuracy claim = recall ≥ 90% each seed, ≥ 95% average (not "100%") | Claude | Seed 2 misses the weak ambient link; we state the true number instead of tuning data to pass |
| D-013 | 2026-12-04 16:45 | Second built-in system: Checkout API (cloud), root cause cache TTL cut by a deploy; decoys log volume and GC pause | Claude | Shows the method is general (factory + software), not tuned to one story |
| D-014 | 2026-12-04 16:46 | Autocorrelation correction uses the residuals' lag-1 autocorrelation given the conditioning set | Claude | The raw-series correction was too harsh after the deploy's step change and dropped real links |
| D-015 | 2026-12-04 16:47 | Experiments replay the full run and measure on the "now" window; refuted variables are never recommended | Claude | Verdict and recommendation disagreed on pod replicas when tested under past conditions |
| D-016 | 2026-12-04 16:50 | UI direction "engineering notebook": warm paper, ember = failure, teal = fix, stone = decoy; Geist + Instrument Serif; facts as lists, not stat cards | Claude | Distinct from generic dark AI dashboards; colour carries meaning, not decoration |
| D-017 | 2026-12-04 16:52 | Engine runs in a Web Worker in the visitor's browser; no data is uploaded anywhere | Claude | Privacy by construction, free to host, UI stays responsive during analysis |
| D-018 | 2026-12-04 17:00 | Landing page numbers are computed by the engine at build time (`'use cache'`), never typed by hand | Claude | Every claim on the page is reproducible; nothing can drift from the real engine |
| D-019 | 2026-12-04 17:01 | A variable is called a "decoy" only when an experiment refuted it (not merely untested) | Claude | The marketing campaign (a real upstream cause) was wrongly shown as a decoy |
| D-020 | 2026-12-04 17:10 | Stability selection: drop links found in < 50% of bootstrap re-runs | Claude | Seed 11 kept a fragile rush_order → coolant_flow link (p = 0.008, in 37% of re-runs); factory precision 97.7% → 98.2% over 20 seeds |
| D-021 | 2026-12-04 17:14 | Tiers: control (set-points) before sensors | Claude | Graph sometimes drew "cache hit rate → cache TTL"; a reading cannot change a setting operators choose |
| D-022 | 2026-12-04 17:16 | Experiment evidence overrides passive data: missing paths are repaired, arrows contradicted by a non-response are flipped, redundant repairs removed at the end | Claude | Cloud root cause was right in only 14/20 seeds because the passive graph lost the path TTL → failure; now 19/20 |
| D-023 | 2026-12-04 17:18 | Experiment agent tests what changed first (drift between windows adds priority) | Claude | Seed 12 never tested cache TTL, the variable that actually changed |
| D-024 | 2026-12-04 17:19 | Campaign traffic effect 550 → 320 req/s in the Checkout API scenario | Claude | Random campaigns early in the run made the "healthy past" worse than now in 4/20 seeds, breaking the scenario's own story |
| D-025 | 2026-12-04 17:22 | Landing page grades 20 consecutive seeds per system (aggregate), not 8 hand-picked runs | Claude | Showing chosen seeds hid the cloud weakness; consecutive seeds cannot be cherry-picked |
