# CausalTwin

**Dashboards show what moved. CausalTwin finds what caused it.**

CausalTwin is a browser-based causal AI for failing systems. Give it sensor or service logs and it:

1. learns a **causal graph** from the data (PC-stable discovery, with a bootstrap to keep only stable links),
2. **tests its own guesses** by running controlled experiments on a digital twin (a simulator of the system),
3. repairs the graph where the experiments disagree with the passive data,
4. explains **why the failure rate rose**, separating real causes from loud but harmless decoys,
5. recommends the **smallest change** that brings the risk back down, with a 90% interval,
6. checks that prediction by replaying the twin with the fix applied.

An AI copilot (Claude) answers questions in plain language. It uses the engine's own tools, so every number in an answer comes from a simulation, not from the language model. It floats in the bottom-left corner of every page ("Ask the twin"), and a one-minute guided tour walks a first-time visitor through the whole diagnosis.

Built for the SpectoV hackathon challenge **SNH-AI-01, "CausalTwin: AI That Discovers Why a System Is Failing"**, by Harshit Kumar (individual entry). Built with AI assistance from Claude (Anthropic), as rule 07 allows.

- **Live app: [causaltwin-hrk0503.vercel.app](https://causaltwin-hrk0503.vercel.app)** (free, no sign-up)
- Demo video (4:27): [youtu.be/xQwnG62X9CQ](https://youtu.be/xQwnG62X9CQ)
- Code: [`Code/`](Code/) · Demo data: [`Data/demo/`](Data/demo/) · Docs: [`docs/`](docs/)

---

## Try it

- **Two built-in systems**, each with a planted root cause and planted decoys:
  - **CNC Line 4:** a spindle overheats. Vibration alarms are everywhere, but falling coolant flow is the real cause.
  - **Checkout API:** a latency SLO is breached. Log volume and GC pauses look guilty, but a deploy that cut the cache TTL is the real cause.
- **Your own data:** upload a CSV with numeric columns and a 0/1 failure column. It is analysed in your browser tab and never uploaded.
- **Reproducible:** `?scenario=<id>&seed=<n>` reproduces any run exactly.
- **History and activity log:** every run is saved as a summary in your browser (never the data).
  - Reopen any simulated run.
  - Compare two runs side by side.
  - Export the run list and the activity log as CSV, and any diagnosis as a PDF, CSV or JSON report.

## How accurate is it?

The landing page grades the engine in public over **20 consecutive seeds per system**. Nothing is hand-picked, and the numbers are computed by the real engine at build time.

| | CNC Line 4 | Checkout API |
|---|---|---|
| Root cause named correctly | 20 / 20 | 19 / 20 |
| Decoys refuted by experiment | 20 / 20 | 20 / 20 |
| Links found (recall) | 100% | 90% |
| Links that are real (precision) | 98% | 97% |
| Fix prediction within 5 points of replay | 20 / 20 | 19 / 20 |

The remaining Checkout API misses are explained on the landing page.

## Does acting on it help?

The landing page replays both choices on the simulator, at the same moment and with the same seed. Averaged over 20 runs, acting on the loudest correlated "suspect" changes the failure risk by **0.0 points**. Applying the twin's smallest fix lowers it by **28.4 points** on CNC Line 4 and by **19.2 points** on the Checkout API.

## How far does it scale?

The full analysis of an uploaded CSV (3,000 rows, one CPU thread, timed at build time) takes 193 ms for 8 variables and 1.4 s for 48. It runs in each visitor's browser, so more users do not add server load.

## Architecture

```
Browser tab
├─ Next.js pages (static, prerendered)
├─ Engine Web Worker  ── discovery → experiments → model → attribution → fixes
│    └─ copilot tools run here, on the analysis in memory
└─ Copilot loop ── asks Claude, runs the tools it requests in the worker, loops
      ├─ demo mode ──► /api/copilot (adds the project key, server-side)
      └─ own key   ──► api.anthropic.com directly (key kept in this tab only)
```

| Area | Where |
|---|---|
| Causal discovery (PC-stable, Fisher-z with autocorrelation-adjusted sample size, logistic test for the failure flag, bootstrap stability) | `Code/src/engine/discovery/` |
| Experiment agent (common random numbers, path repair, arrow refutation) | `Code/src/engine/causal/experiments.ts` |
| Fitted causal model, what-if, attribution, smallest fix | `Code/src/engine/causal/` |
| Built-in systems (structural causal models with ground truth) | `Code/src/engine/scenarios/` |
| Web Worker and typed protocol | `Code/src/workers/`, `Code/src/lib/engine/` |
| AI copilot (spec, loop, schema, rate limit, route) | `Code/src/lib/copilot/`, `Code/src/app/api/copilot/` |
| UI: landing sections, workspace, floating copilot, guided tour, GSAP scroll motion | `Code/src/components/` (`landing/`, `twin/`, `copilot/`, `tour/`, `motion/`) |

**Stack:** Next.js 16 (App Router, Cache Components), React 19, TypeScript (strict), Tailwind CSS 4, GSAP 3 (ScrollTrigger, SplitText), Phosphor icons, Zod, Vitest, Anthropic TypeScript SDK (model `claude-opus-5-5`).

## Privacy and security

- **Your data stays on your device.** The analysis runs in a Web Worker in your browser. Only the copilot sends anything out, and only small tool results such as "risk 26% → 9%", never the raw data.
- **The demo key is protected in layers:**
  - same-origin only;
  - a byte-counted body cap and a strict schema on every message;
  - **every reply the server sends is signed (HMAC)** over the reply and everything said before it, so a client cannot invent, edit or replay the conversation history, and turns must alternate;
  - per-visitor and daily limits (IPs kept only as hashes; IPv6 counted per /64), counted only for valid requests;
  - a daily dollar budget computed from each answer's real token usage (`COPILOT_DEMO_BUDGET_USD`, default $1.50 per server instance);
  - model, prompt, tools and output cap fixed on the server;
  - a spend cap on the Anthropic workspace that owns the key, as the final backstop. If it runs out, the app asks visitors for their own key.
- **History stays local:** run summaries and the activity log live in `localStorage`, are validated when read back (tampered entries are dropped), and their CSV exports are guarded against spreadsheet formula injection.
- **Your own key** is kept in `sessionStorage` and sent only to `api.anthropic.com`. It never reaches our server.
- **Headers:** a static Content-Security-Policy (no plugins, no framing, no foreign scripts, styles or fonts; fetches only to this site and Anthropic), plus HSTS, `nosniff`, COOP/CORP and a Permissions-Policy. The CSP has to allow inline scripts, which Next.js uses for static pages, so XSS protection comes from the next point instead.
- **Rendering:** nothing from data, uploads or the model is ever rendered as HTML. React escapes it all, and model replies are plain text with no links or images.
- **Links cannot plant questions:** `/twin?ask=…` pre-fills the chat only with one of our own starter questions (exact match), and nothing is ever sent automatically.
- **Checks:**
  - `npm audit` reports 0 vulnerabilities, and axe-core (WCAG 2.2 AA) reports 0 violations in 46 scans (every page, tab, dialog, chat, tour step and the History window, at desktop and phone widths).
  - Three independent, AI-assisted security reviews were run (the copilot route, the redesigned interface, the copilot again before launch). Their findings were fixed, and each fix is covered by a test (122 tests in all).

No system is "unhackable". These are layered controls, each tested (see `Code/src/lib/copilot/__tests__/`).

## Roadmap for teams

History is browser-only on purpose: a company's data never leaves the device. For team use, the next step is:

- workspaces with sign-in (SSO) and roles;
- shared run history and a server-side, append-only audit log;
- comments on a diagnosis, and hand-off of a fix to its owner.

## Run it locally

```bash
cd Code
npm install
npm run dev
```

Open http://localhost:3000. The copilot needs a key: either set `ANTHROPIC_API_KEY` in `Code/.env.local`, which is never committed, or paste your own key into the app.

Run the checks:

```bash
cd Code
npx vitest run
```

```bash
cd Code
npx eslint . && npx tsc --noEmit
```

```bash
cd Code
npm run build
```

## Deploy (Vercel)

1. Import the GitHub repo and set **Root Directory** to `Code`.
2. Add these environment variables:
   - `NEXT_PUBLIC_SITE_URL`: the public URL, used for canonical links, the sitemap and social cards;
   - `ANTHROPIC_API_KEY`: the demo key, from a workspace with a spend limit. Leave it out and the app asks visitors for their own key.
   - `COPILOT_HISTORY_SECRET` (optional): a long random string that signs the copilot's conversation history. Without it, a signing key is derived from the API key.
   - `COPILOT_DEMO_BUDGET_USD` (optional): the daily dollar budget for the free demo, per server instance. Default 1.5.
3. Deploy.

## Project records

- [`docs/BUILD_LOG.md`](docs/BUILD_LOG.md): what was built, every test loop, and what each loop found and fixed.
- [`docs/DECISIONS.md`](docs/DECISIONS.md): every design decision and why it was made.
- [`docs/research/`](docs/research/): the methods and landscape research behind the approach.
- Presentation (PDF and PPTX) and demo video: [Google Drive folder](https://drive.google.com/drive/folders/1zgWDmGGqJklto5SPvX21LCSn4dcWrSfP?usp=sharing).
