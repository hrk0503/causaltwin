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

### 16:41 – 17:05 — second scenario and the app

| Time | Role | What happened |
|---|---|---|
| 16:45 | Engineer | Added the Checkout API scenario (deploy cuts cache TTL 300 → 120 s; decoys log volume and GC pause). |
| 16:46 | Tester | **Loop 6:** on the cloud scenario the raw autocorrelation correction removed real links, because the deploy's step change makes every series look autocorrelated. Fix: measure autocorrelation on the residuals given the conditioning set. |
| 16:47 | Tester | **Loop 7:** experiments said "pod replicas: no effect" while the fix list recommended it. Cause: experiments ran under past conditions. Fix: replay the whole run, measure on the current window, and never recommend a refuted lever. 30/30 tests green. |
| 16:50 | Designer | Set the visual language (warm paper, ember/teal/stone meaning, Geist + Instrument Serif) and built the primitives, graph layout and animated causal graph. |
| 16:52 | Engineer | Engine moved into a Web Worker with a typed request protocol; copilot tool calls validated and clamped in the worker. |
| 16:55 | Engineer | Built /twin: diagnosis band, graph panel, Fix / Why / Experiments / Correlation / Accuracy tabs, timeline, CSV upload and export. |
| 16:56 | Tester | **Loop 8 (browser):** "Engine stopped." on load. Cause: React's development double-mount disposed the worker mid-request. Fix: ticket guard ignores superseded requests. |
| 16:57 | Tester | **Loop 9 (browser):** every graph node stacked in one corner. Cause: the CSS entrance animation's `transform` overrode the SVG `transform` attribute. Fix: position on an outer group, animate an inner group. |
| 16:58 | Tester | **Loop 10 (browser):** graph drawn at 1.7× scale; labels clipped. Fix: choose orientation by fit, cap upscaling at 1.15×, wider nodes. Headline said "cache ttl": acronyms now kept. Marketing campaign wrongly marked as a decoy: decoys now require an experiment. |
| 16:59 | Tester | **Loop 11 (375 px phone):** panels overflowed sideways (grid items need `min-width: 0`); timeline text unreadable (viewBox scaling). Fix: chart drawn at measured pixel width. |
| 17:00 | Engineer | Landing page: hero with live graph, "loudest signal is the wrong one", six-step method, self-grading table over 8 runs, limits, privacy, JSON-LD. Numbers computed at build time. |
| 17:02 | Tester | `next build` OK (both routes static). ESLint flagged setState-in-effect: fixed with `useSyncExternalStore` and a reset key instead of effects. Prettier config added. Lint, types, 30 tests, build: all pass. Commit 8ccd911 pushed. |

**Open item noted:** on seed 11 the current engine finds one extra link (precision 91%, SHD 1.5 → 1); earlier in the day it was SHD 0. Shown honestly on the landing page; investigate which link before the demo.

### 17:05 – 17:25 — the 20-seed audit (loop 12–15)

The landing page graded hand-picked seeds. Before trusting it, every claim was re-measured over 20 consecutive seeds per system.

| Loop | Found | Fix | Result |
|---|---|---|---|
| 12 | Hero seed 11 had one fragile extra link (rush order → coolant flow, p = 0.008, present in only 37% of bootstrap re-runs) | Stability selection: report only links found in ≥ 50% of re-runs | Factory precision 97.7% → 98.2%, SHD 0.25 → 0.20 |
| 13 | **Checkout API root cause right in only 14/20 runs.** In 4 runs an experiment proved TTL causes breaches but the passive graph had no TTL → failure path, so latency (a symptom) was blamed. In 2 runs the graph said "hit rate → TTL". | Path repair from experiment evidence; controls ordered before sensors | 18/20 |
| 14 | Seed 12 never tested TTL; 4 runs had a worse "healthy past" than now (random campaigns) | Agent tests what drifted first; campaign load 550 → 320 req/s | 20/20 root cause, 19/20 risk rises |
| 15 | Fix prediction off by up to 36 points on 3 runs: latency → database CPU was reversed, so adding pods looked like a cure | Arrow refutation: with common random numbers, a true child of a moved variable cannot stay exactly unchanged; flip such arrows. Remove repair links made redundant later | 19/20 predictions within 5 points; SHD after experiments 2.77 → 2.33 |

**Final, 20 consecutive seeds each:** CNC Line 4: root cause 20/20, decoys refuted 20/20, recall 100%, precision 98%, prediction within 5 pts 20/20. Checkout API: root cause 19/20, decoys 20/20, recall 90%, precision 97%, SHD 2.52 → 2.33, prediction within 5 pts 19/20. The remaining cloud misses (a campaign inside the latest window; the weak traffic → hit-rate link) are stated on the landing page.

Added a regression test over cloud seeds 1–10. 31/31 tests, lint, types and build pass.

### 17:26 – 17:50 — AI copilot, security headers, SEO (loops 16–19)

| Time | Role | What happened |
|---|---|---|
| 17:26 | Engineer | Read the Claude API guide (model `claude-opus-5-5`, adaptive thinking always on, effort, server-side refusal fallback, append-only history with signed thinking blocks) and the Next.js 16 CSP and route-handler docs before writing code. |
| 17:28 | Engineer | Shared copilot spec: one system prompt, six strict tools (diagnosis, what-if, smallest fix, correlation vs causation, explain variable, experiment log), fixed limits. Used by both the server route and own-key mode, so they cannot drift. |
| 17:29 | Security | `/api/copilot`: same-origin check, JSON + size cap before parsing, hashed-IP rate limits, strict Zod schema (no images, documents, unknown tools, system messages or client-chosen model), generic error messages. |
| 17:30 | Designer | "Ask the twin" panel: starter questions built from the run, visible tool steps under each answer, plain-text rendering, own-key form that opens by itself when the demo is unavailable. |
| 17:31 | Security | Static CSP + HSTS, nosniff, frame-ancestors none, COOP/CORP, Permissions-Policy, no X-Powered-By. |
| 17:31 | SEO | robots.txt, sitemap.xml, web manifest, brand SVG icon, Apple icon, Open Graph card (rendered at build time). Removed the starter Next.js assets. |
| 17:32 | Tester | **Loop 16:** new tests caught a real bug: `onStep?.(steps[steps.push(...)])` never recorded steps when no callback was given (optional calls skip their arguments). Fixed. 48/48 tests. |
| 17:35 | Tester | **Loop 17:** production server checked: all headers present, CSP does not block the worker, robots/sitemap/OG correct, API refuses cross-origin (403) and says "not configured" (503) with no key. |
| 17:38 | Designer | **Loop 18:** OG card's decoy note collided with an arrow and used a wrong label ("Tool failure"); redrawn with the real factory variables. Starter question now names the loudest decoy, worded "moves with" (correct for negative correlations too). |
| 17:45 | Tester | **Loop 19 (axe-core, WCAG 2.2 AA):** 3 issues found and fixed (tab aria-controls pointed at missing ids; interactive graph marked `img`; h4 after h2). Re-scan: 0 violations on every tab of both systems, the key form and the landing page. `npm audit`: 0 vulnerabilities. |

### 17:50 – 18:10 — independent security review and fixes (loop 20)

A separate agent reviewed the code read-only, with a written threat model: key spending, XSS, exfiltration, DoS, headers, secrets, rate limits. It found no critical or high issues.

| Severity | Finding | Fix | Proof |
|---|---|---|---|
| Medium | A script (which can forge `Origin`) could send invented assistant turns and 160 KB of padding, draining the $2 in about 10 calls, or use the route as a free off-topic proxy | HMAC-signed assistant turns; tool results bound to signed tool calls; questions ≤ 1,200 chars, one context block, ≤ 60k chars per request; output cap 2,048; tighter limits | Tests: an edited turn and an invented turn are both refused; a real multi-question conversation still passes through the real route |
| Low | Per-visitor limit bypassed by rotating IPv6 addresses | Visitors keyed by IPv6 /64 | Test: addresses inside one /64 share a key |
| Low | A chunked body without Content-Length was fully buffered; the cap counted characters, not bytes | Byte-counted stream read, cancelled past the cap | Test: a 400 KB chunked body gets 413 |
| Low | Comment overclaimed what the CSP prevents | Comments and README corrected; HSTS `preload` removed | — |
| Info | 45 s timeout × 2 retries could outlive `maxDuration` 60 s | 25 s × 1 retry | — |

Checked and fine: no XSS path (no HTML from data, uploads or model output; `?scenario` allow-listed, `?seed` an integer), no exfiltration channel in model output, worker validates every tool argument and dataset, no secrets in the repo or its history, `npm audit` 0.

54/54 tests, lint, types and build pass. Production server re-checked in the browser.

### 20:55 (4 Dec) – 08:10 (5 Dec): design v2 "Signal Lab", floating copilot, guided tour, judging-criteria pass (loops 21–24)

Harshit's review of the local build (20:55), five requests:
1. the free demo copilot didn't work;
2. a floating "Ask the twin" chat in the bottom-left corner;
3. a better logo;
4. Font Awesome allowed;
5. a much more vivid design with real animation, judged against the official criteria (technical 25, innovation 20, impact 20, UX 15, scalability 10, presentation 10).

| Time | Role | What happened |
|---|---|---|
| 21:00 | Tester | **Demo copilot diagnosed:** `Code/.env.local` did not exist, so the server had no key and correctly answered "not switched on". Not a code bug. Created `.env.local` (owner-only permissions, ignored by git) with a random history-signing secret generated straight into the file, plus an empty `ANTHROPIC_API_KEY=` line for Harshit to fill. The key never passes through chat. |
| 21:00 | PM | **Rules check from his screenshots:** "Individual participation only" → README and submission draft now name Harshit as the individual participant, with Claude listed as an AI tool (rule 07 allows generative AI tools). "Repositories accessible to evaluators" → the repo is private: Harshit must decide whether to make it public or invite the evaluators. |
| 21:05 | Designer | **Design system v2:** cool white surfaces, navy ink; every hue keeps one meaning: ember = cause, green = fix, caution yellow = decoy, blue = evidence, violet = AI. Text colours are contrast-checked (all ≥ 4.5:1; two shades darkened after measuring). Fonts: Bricolage Grotesque (display), Figtree (text), JetBrains Mono (numbers). Spec: `Research/03 - Design System v2 (Signal Lab).md`. |
| 21:08 | Designer | **Logo:** 4 concepts drawn and compared at 16–128 px. Chosen: a violet→blue tile with an open loop that reads as "C" and closes on an orange root-cause dot. Favicon and Apple icon redrawn. |
| 21:10 | Engineer | **Motion engine:** GSAP 3.15 + ScrollTrigger + SplitText (free licence), with `npm audit` still at 0. A declarative `ScrollMotion` component lets static server-rendered pages animate through `data-*` attributes (reveal, stagger, split headings, count-up, parallax, draw-on-scroll). Reduced motion: nothing hidden, nothing moves. A failsafe un-hides content if the script never arrives. |
| 21:12 | PM | **Two agents started in parallel on disjoint files:** landing page (incl. new impact and scalability sections) and the workspace panels. The copilot, the tour and the shared pieces stayed with me. |
| 21:20 | Engineer | **Copilot refactor:** the conversation moved into `useCopilotSession`, so the inline panel and the floating chat share one conversation. Each view makes its own element ids (no duplicate ids). Stale answers from a reset conversation are dropped (generation counter). |
| 21:30 | Designer | **Floating chat** (`CopilotLauncher`): bottom-left gradient button, circle-reveal opening, staggered contents, sparkle↔close icon morph, three attention pulses then rest, a one-time greeting. Non-modal dialog, `inert` when closed, Escape returns focus. On pages without an analysis, its starters open `/twin?ask=…` with the question ready (never auto-sent, so no AI spend on page load). Verified in the browser. |
| 21:40 | Designer | **Guided tour** (for the Presentation & Demo criterion): a spotlight that glides between parts of the workspace, with a step card; keyboard and screen-reader friendly. |
| late 4 Dec | Engineer (agent A) | **Landing page rebuilt** in the new design, with two new sections for the judging criteria. *Impact*: the loudest decoy vs the twin's fix, replayed on the simulator. *Scale*: a seeded benchmark of 8–48 variables, timed at build time. New tests for both. 61 tests, axe 0. |
| late 4 Dec | Engineer (agent B) | **Workspace redesigned**: colour-block KPIs with count-up, graph pulses along the causal path, sliding tab pill, styled sliders, experiment timeline, draw-on risk chart, engine-running card, drag-and-drop upload. axe 0 in 30 states. |
| late 4 Dec | Engineer | **Integration:** the inline panel and the floating chat share one conversation on `/twin`; `?ask=` and `?tour=1` hand-offs from the landing page; a "Take the 1-minute tour" link in the hero. |
| late 4 Dec | Tester | **Loop 21 (tour, browser):** the step-2 card was placed at −274 px, off-screen, because the graph is taller than the window and the card went "above" it. Fix: the card is placed in viewport coordinates (below → above → pinned to the bottom) and follows scrolling. Re-checked all 6 steps: every card on screen. |
| late 4 Dec | Tester | **Loop 22 (tour, 375 px):** the step-1 spotlight was a thin column because it measured the panel during its entrance animation, and the sticky toolbar covered the headline. Fix: re-measure on resize and once after the animation; `scroll-margin-top` on tour targets. Verified on a phone-size screen. |
| late 4 Dec | Tester | **Loop 23 (axe):** the open chat added a second banner and footer landmark (its `<header>`/`<footer>` tags). Changed to `<div>`. Re-scan below. |
| 5 Dec 07:50 | Security (agent C) | **Independent review of the new UI code** (read-only, threat model: XSS, URL injection, key leakage, DoS, CSP, dependencies). No critical, high or medium issues. One low: a shared `/twin?ask=` link could pre-fill hidden extra lines into the focused chat box, sent with one Enter. One info: an out-of-date CSP comment. |
| 5 Dec 08:00 | Engineer | **Loop 24 (fix):** `?ask=` is now honoured only when it exactly matches one of our three starter questions (`lib/copilot/starters.ts`), and is always removed from the address bar. 4 new tests. CSP comment corrected. Browser: a tampered link is ignored, a real starter still opens the chat pre-filled. |
| 5 Dec 08:05 | Tester | **Full loop:** types, lint, Prettier clean; **65/65 tests**; production build passes; **axe-core 0 violations in 42 scans** (21 states × 1280 px and 375 px: landing, both chats, the `?ask` hand-off, tour steps, every workspace tab of both systems, node selection, upload dialog). Production server restarted on :3100. |
| 5 Dec 11:30 | Designer | **Harshit's review, round 2:** menu button + logo aligned on one line; the panel folds to an animated icon rail and the logo folds to its symbol with it; dev "N" badge switched off; tab title "CausalTwin \| Diagnose a failing system". |
| 5 Dec 11:45 | Tester | **Loop 25 ("Details" lit "Causal graph"):** trackpad momentum after a click released the pinned entry. Fix: 1.2 s grace period + a flash ring on the target card. A second, independent QA tester agent was started with real mouse/trackpad input. |
| 5 Dec 12:00 | Security (agent D) | **Copilot review:** 4 findings: signed answers replayable in another conversation, no turn alternation, no daily spend cap, junk requests consumed rate limits. Plus prototype-name CSV headers. All fixed with 9 new tests (commit 1d25fdf). |
| 5 Dec 12:40 | Engineer | **Run history + activity log** (browser only, Harshit's request): Compare two runs, reopen simulated runs, CSV exports, Zod-validated storage, 8 tests. |
| 5 Dec 13:00 | Tester | **Loop 26 (history):** a duplicate "analysis" line on one load (React dev double mount) → the same analysis within 5 s is logged once (+1 test). Phone header wrapped to two rows after the new button → "Report" icon-only below 400 px. Browser: compare, reopen, both CSVs, two-step clear, 375 px sheet. |
| 5 Dec 13:10 | Tester | **Full loop:** tsc, eslint, Prettier clean; **111/111 tests**; `npm audit` 0; production build passes; headers present; cross-origin copilot POST → 403; **axe-core 0 violations in 46 scans**. Commit 3ffbeb4. |
| 5 Dec 13:15 | Tester (agent E) | **Independent QA, real input, prod build:** 3 major (graph edges under nodes; scroll-spy skipped "Ask the twin"; 768 px jumps under the toolbar), 3 minor (landing CSV links, report root causes, text cells dropping a column), 4 polish groups. |
| 5 Dec 13:30 | Engineer | **Loop 27, all fixed:** graph waypoints + routed edges (new layout test), sliding reading line + tour pin, measured toolbar height, `?upload=1`, root-cause share rule, mixed numeric columns, unit split, one number style, honest "<0.1%", greeting placement, footer/focus. tsc/eslint/Prettier clean; **122/122 tests**; build OK; **axe 0 in 46 scans**; browser re-checks of every finding. |
