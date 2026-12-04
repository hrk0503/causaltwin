# CausalTwin — CORE (project memory)

**Read this in full at the start of every session and after every context compaction.**
It is the operating picture of the project. It is rewritten (not appended) when facts change.
The decision history lives in `DECISIONS.md` (append-only); the day-by-day record lives in `Daily Logs/`.

---

## 1. What we are building

**CausalTwin** — an AI that discovers *why* a system is failing, not just *that* it will fail.
Hackathon challenge **SNH-AI-01** (Track 1 — Artificial Intelligence).
Team: Harshit Kumar + Claude (Claude Code, Opus 5.5). **Deadline: Sat 5 Dec 2026, 5:00 PM IST.**
Submission: code files + deployed link (+ anything else the organisers ask for later).

**One-line pitch:** *Every dashboard says vibration predicts failure. CausalTwin runs experiments on a digital twin, proves vibration is innocent, finds the real cause, and tells you the smallest fix — with a confidence interval and a check against reality.*

## 2. Decisions in force (details + dates in DECISIONS.md)

| Area | Decision |
|---|---|
| Challenge | SNH-AI-01 CausalTwin (chosen over 02–05: fewest competitors, most visual, provable against ground truth, free to run) |
| Stack | Next.js 16.5 (App Router) + React 19 + TypeScript strict + Tailwind 4, deployed on Vercel |
| Engine | Our own TypeScript causal engine (no causal libraries), runs in the browser in a Web Worker. Zero server cost, data never leaves the device |
| AI copilot | Optional. Three tiers: (1) no key → full engine, template explanations; (2) demo key on our server, strictly rate-limited, hard cap set in the Anthropic console; (3) user's own key, browser → Anthropic directly, never touches our server |
| Accounts | **No login.** Judges must be inside in 2 seconds; no accounts = no credentials to steal |
| Name | Keep "CausalTwin" (judges recognise the challenge) |

## 3. Engine — what exists and is tested (29/29 tests)

`Code/src/engine/`
- `core/` random (seeded Mulberry32), stats (correlation, partial correlation, Fisher-z, OLS, logistic IRLS, LR test, Welch test), types
- `scenarios/` SCM runtime (`scm.ts`, do-operator: set / shift / offset), `factory.ts` (CNC Line 4)
- `discovery/` PC-stable + tiers + v-structures + Meek R1–R3, Bartlett autocorrelation correction, logistic LR refinement of the binary outcome's parents, block bootstrap
- `causal/` experiment agent (A/B tests on the twin, common random numbers), fitted SCM + abduction, ensemble intervals, smallest-fix search, own-drift root-cause attribution, ground-truth metrics (SHD, precision, recall, orientation)
- `analyze.ts` pipeline (~0.2–0.35 s), `explain.ts` deterministic narrative

**Measured (6 seeds, 3000 samples):** recall ≥ 90% every seed (avg ≥ 95%), precision ≥ 90%, SHD after experiments ≤ before, both decoys refuted every seed, root cause = coolant flow every seed, prediction vs real-simulator replay within 5 points.
Known limit: the weakest true link (ambient → bearing temp) is missed on ~1 in 10 seeds.

## 4. Where we are / next

See the latest file in `Daily Logs/` for the live status and the next steps.

## 5. Rules for this project

1. Never touch my other private project (read-only reference only).
2. Measure, then claim. Every number on screen must come from code, never typed by hand.
3. No secrets in the repo. `.env*` is gitignored. Keys go into Vercel's environment settings only.
4. Every decision gets a row in `DECISIONS.md` the moment it is made.
5. Loop engineering: build → test → review → fix → re-test until it passes; log what failed and why.
6. Comment code at an industry standard: every file has a header, every exported function a doc block, every non-obvious line a comment.
