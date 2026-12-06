# CausalTwin — CORE (project memory)

**Read this in full at the start of every session and after every context compaction.**
It is the operating picture of the project. It is rewritten (not appended) when facts change.
The decision history lives in `DECISIONS.md` (append-only); the day-by-day record lives in `Daily Logs/`.

---

## 1. What we are building

**CausalTwin** — an AI that discovers *why* a system is failing, not just *that* it will fail.
Hackathon challenge **SNH-AI-01** (Track 1 — Artificial Intelligence).
Participant: Harshit Kumar (individual entry); Claude (Claude Code, Opus 5.5) used as an AI tool under rule 07. **Deadline: Sun 6 Dec 2026, 2:00 PM IST** (moved from Sat 5 Dec, 5 PM).
Submission: code files + deployed link (+ anything else the organisers ask for later).

**One-line pitch:** *Every dashboard says vibration predicts failure. CausalTwin runs experiments on a digital twin, proves vibration is innocent, finds the real cause, and tells you the smallest fix — with a confidence interval and a check against reality.*

## 2. Decisions in force (details + dates in DECISIONS.md)

| Area | Decision |
|---|---|
| Challenge | SNH-AI-01 CausalTwin (chosen over 02–05: fewest competitors, most visual, provable against ground truth, free to run) |
| Stack | Next.js 16.5 (App Router) + React 19 + TypeScript strict + Tailwind 4, deployed on Vercel |
| Engine | Our own TypeScript causal engine (no causal libraries), runs in the browser in a Web Worker. Zero server cost, data never leaves the device |
| AI copilot | Claude Opus 5.5 (`claude-opus-5-5`), Messages API, 6 engine tools run in the browser worker. Tiers: (1) no key → full engine, template explanations; (2) demo key on `/api/copilot`, same-origin, strict schema, rate-limited, $2 workspace cap; (3) visitor's own key, browser → Anthropic directly, kept in sessionStorage |
| Accounts | **No login.** Judges must be inside in 2 seconds; no accounts = no credentials to steal |
| Name | Keep "CausalTwin" (judges recognise the challenge) |

## 3. What exists and is tested (48/48 tests, lint, types, build, axe 0 violations, npm audit 0)

`Code/src/engine/` — our own causal engine (no causal libraries)
- `core/` random (seeded Mulberry32), stats (correlation, partial correlation, Fisher-z, OLS, logistic IRLS, LR test, Welch test), types
- `scenarios/` SCM runtime (do-operator), `factory.ts` (CNC Line 4), `cloud.ts` (Checkout API)
- `discovery/` PC-stable + tiers (env 0, control 1, sensor 2, outcome 3) + v-structures + Meek, residual-autocorrelation correction, logistic LR refinement of the outcome's parents, block bootstrap + stability selection (≥ 50%)
- `causal/` experiment agent (common random numbers, drift-first targets, path repair, arrow refutation), fitted SCM + ensemble intervals, smallest-fix search, own-drift attribution, ground-truth metrics
- `analyze.ts` pipeline (~0.2 s), `explain.ts` deterministic narrative

App: `/` landing (numbers computed at build time over 20 consecutive seeds per system), `/twin` workspace (graph, Fix/Why/Experiments/Correlation/Accuracy tabs, timeline, CSV upload/export, "Ask the twin" copilot), `/api/copilot`. Static CSP + security headers; robots, sitemap, manifest, icons, OG card.

**Measured (20 consecutive seeds each):** CNC Line 4 root cause 20/20, decoys 20/20, recall 100%, precision 98%, prediction within 5 pts 20/20. Checkout API root cause 19/20, decoys 20/20, recall 90%, precision 97%, prediction within 5 pts 19/20.

## 4. Where we are / next

See the latest file in `Daily Logs/` for the live status and the next steps.

## 5. Rules for this project

1. Never touch my other private project (read-only reference only).
2. Measure, then claim. Every number on screen must come from code, never typed by hand.
3. No secrets in the repo. `.env*` is gitignored. Keys go into Vercel's environment settings only.
4. Every decision gets a row in `DECISIONS.md` the moment it is made.
5. Loop engineering: build → test → review → fix → re-test until it passes; log what failed and why.
6. Comment code at an industry standard: every file has a header, every exported function a doc block, every non-obvious line a comment.
7. Every problem we find and fix is written up plainly (what was wrong, why it mattered, what we changed, how we proved it) and saved word for word in `Report Material.md`. It is the raw material for the final report.
