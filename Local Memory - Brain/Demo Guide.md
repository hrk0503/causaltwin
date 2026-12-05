# Demo Guide: what is ready, and how Claude walks Harshit through the demo

Saved 5 Dec 2026 at Harshit's request: "save that in local memory and guide me at the time of demo when I will say to you".

**When Harshit says "demo" (or "guide me for the demo"), Claude:**
- reads this file, `Documents/Demo Script.md` and `Data/demo/README.md`;
- checks that the app is running (localhost, or the live link https://causaltwin-hrk0503.vercel.app);
- then guides him segment by segment: what to click, what to say, and what should appear on screen.
- Before he records, Claude re-checks every number against the live screen. Never quote a number that is not on screen or in the test output.

## What is ready

| Item | Where | What it is |
|---|---|---|
| Main demo dataset | `Data/demo/brindlewood_compressor_c3.csv` | Brindlewood Frozen Foods (fictional company). The freezer warehouse's ammonia compressor C-3 keeps tripping on high discharge pressure. 3,000 rows, one every 5 minutes, 2 to 12 Nov 2026. 11 numeric columns plus a timestamp (the parser skips it automatically). |
| Second dataset | `Data/demo/tallyline_checkout_api.csv` | Tallyline Payments (fictional). Card authorisations fail after a nightly config change halved the database connection pool. 2,880 rows. Shows the tool also works on software. |
| Dataset notes | `Data/demo/README.md` | Every column with its unit, the planted ground truth, what CausalTwin should find, and how to use it. |
| Generator | `Data/tools/make_demo_data.py` | Deterministic: seed 7 gives exactly these files. Seeds 1 to 11 all pass; seed 12 does not, so keep seed 7. |
| Proof | `Code/src/lib/__tests__/demo-dataset.test.ts` | 12 tests: the real engine, run the same way as an upload, gets the right answer. Run it with `cd Code && npx vitest run src/lib/__tests__/demo-dataset.test.ts`. |
| Video script | `Documents/Demo Script.md` | 3 min 45 s, timed segments with what to show and what to say, aligned with the judging weights. Has backup lines and Q&A facts. |

## Brindlewood story (the main demo)

- **What happened:** on 9 Nov at 09:00, an "energy-saving" change cut the cooling-tower fan speed from about 88% to about 62%.
- **The real chain:** lower fan speed → warmer condenser water → higher discharge pressure → compressor trips.
- **Loud decoys:**
  - compressor vibration (r 0.52 with trips);
  - motor current (r 0.51).
  - Both rise because of the high pressure but do not cause the trips. The engine gives them zero blame.
- **A lever that does nothing:** dock door open time. The engine says changing it "would not reduce" trip risk.
- **Outside inputs:** ambient wet-bulb temperature (it actually got slightly cooler) and inbound pallets.
- **Noise column:** oil level.

**What CausalTwin shows after upload (checked by the test, seed 7):**
- **Headline:** "Compressor trip risk is up because cooling tower fan speed is falling — not because of compressor vibration." (Since 5 Dec 13:30 the units are split out of the column names, so the sentence no longer says "(%)" or "(mm/s)". Re-checked with the test.)
- **Rise:** trip risk went from 6% to 25%, and about 100% of the rise traces to fan speed (down 30%).
- **Smallest fix:** raise fan speed by 25%, bringing risk to about 10% (90% range 9% to 10%).
- **Graph:** matches the planted chain link for link. The analysis takes about 0.2 s.

## Upload tip (important)

In the upload dialog:
- tick **"You control it"** on *Cooling tower fan speed* and *Dock door open time*;
- tick **"External"** on *Ambient wet-bulb temp* and *Inbound pallets*.

With only fan speed ticked, the diagnosis and fix are the same, but one load link points the wrong way in the graph.

## Demo flow (summary of the script)

1. **0:00–0:15, hook:** dashboards show what moved, not why.
2. **0:15–0:45, landing page:** the impact section (acting on the loudest decoy changes nothing, the twin's fix works), the public 20-seed accuracy table, the scale benchmark.
3. **0:45–1:05:** "Take the 1-minute tour".
4. **1:05–1:50, CNC Line 4:** verdict, graph, experiments refuting decoys, fix with interval, replay check, "Try it".
5. **1:50–2:15:** the floating "Ask the twin" copilot. Needs the demo key on Vercel, or your own key in the chat's key dialog.
6. **2:15–3:10:** Upload CSV → Brindlewood file → ticks as above → walk through the diagnosis.
7. **3:10–3:25:** Report → format dialog (PDF / CSV / Markdown / JSON). Optional, if time allows (about 10 s): **History** in the top bar → tick the CNC run and the Brindlewood run → **Compare**. The changed rows are highlighted. Say: "Every run is kept as a summary in your own browser, with an activity log you can export. The data itself is never stored." 
8. **3:25–3:45, close:** data never leaves the browser; it runs in each visitor's own browser, so it scales.

## Before recording, checklist
- Use the live Vercel link if it is ready (otherwise http://localhost:3100).
- Chrome window at a normal desktop size, zoom 100%, other tabs closed, notifications off.
- Copilot works: demo key set on Vercel, or a key pasted in the key dialog.
- The Brindlewood CSV is ready in Finder (Data/demo).
- For the History step: run CNC Line 4 once before recording, so History has two runs to compare after the upload. Or clear it first (History → Clear history, click twice) for a clean list.
- Do a dry run once, with Claude guiding.
