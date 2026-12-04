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
