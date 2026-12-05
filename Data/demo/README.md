# Demo datasets: "real company data" for the CausalTwin video

Two CSV files from **fictional** companies, made by a seeded generator
(`Data/tools/make_demo_data.py`, Python standard library only). Each one has a planted
causal story, so we know the right answer and can show that CausalTwin finds it from
passive data alone: no simulator and no experiments, the same as a real customer upload.

| File | Company / asset | Rows | Sampling | Failure column |
|---|---|---|---|---|
| `brindlewood_compressor_c3.csv` (**primary**) | Brindlewood Frozen Foods, Freezer Warehouse 2, ammonia screw compressor C-3 | 3,000 | every 5 min (2 to 12 Nov 2026) | `Compressor trip` |
| `tallyline_checkout_api.csv` (secondary) | Tallyline Payments, checkout authorization API | 2,880 | every 2 min (20 to 23 Nov 2026) | `Auth failure` |

Brindlewood Frozen Foods and Tallyline Payments are invented names. Any resemblance to
a real company is unintended.

To regenerate the files (they come out byte-identical every time):

```bash
python3 Data/tools/make_demo_data.py            # default seed 7 (the files in this folder)
python3 Data/tools/make_demo_data.py --seed 8 --out /some/folder   # same story, different noise
```

---

## 1. Brindlewood Frozen Foods: compressor C-3 keeps tripping

**Situation.** Freezer Warehouse 2 keeps frozen food at about −25 °C. Its ammonia screw
compressor C-3 rejects heat through a condenser that is cooled by water from an
evaporative cooling tower. Since 9 November the compressor keeps tripping on its
**high-pressure (HP) cut-out**. Maintenance sees vibration and motor current rising with
the trips and suspects the bearings and the motor.

**What really happened.** On **9 Nov 2026 at 09:00** an "energy-saving" change lowered the
**cooling-tower fan speed** set-point from about 88% to about 62%. Less airflow means
warmer condenser water, which means higher condensing and discharge pressure. On warm
afternoons the pressure reaches the HP cut-out and the compressor trips. The weather did
**not** get hotter. The last days are slightly cooler.

### Columns

| Column | Unit | Role to tick in the upload dialog | Meaning |
|---|---|---|---|
| `timestamp` | date-time | (skipped automatically: text) | Start of the 5-minute interval |
| `Ambient wet-bulb temp (°C)` | °C | **External** | Outdoor wet-bulb temperature. Sets the coldest water the cooling tower can make. Daily cycle. |
| `Inbound pallets (per h)` | pallets/h | **External** | Warm product arriving at the dock (day shift, fewer at weekends). |
| `Dock door open time (min/h)` | min/h | **You control it** | Minutes per hour the dock doors are open. The dock is a separately cooled ante-room, so this does **not** load C-3. A tempting lever that does nothing. |
| `Cooling tower fan speed (%)` | % of max | **You control it** | Fan VFD speed. **Root cause:** dropped from ~88% to ~62%. |
| `Refrigeration load (kW)` | kW | (none: sensor) | Heat the plant must remove (mostly from inbound product). |
| `Condenser water temp (°C)` | °C | (none) | Water leaving the cooling tower. **Mediator 1.** |
| `Discharge pressure (bar)` | bar(g) | (none) | Compressor discharge / condensing pressure. **Mediator 2.** The only direct cause of trips. |
| `Compressor vibration (mm/s)` | mm/s RMS | (none) | **Decoy.** Rises *because of* high discharge pressure. Does not cause trips. |
| `Motor current (A)` | A | (none) | **Decoy.** Rises with discharge pressure and load. Does not cause trips. |
| `Oil level (%)` | % of sight glass | (none) | Independent noise. Nothing to do with anything. |
| `Compressor trip` | 0/1 | **Failure column** (picked automatically) | 1 = the compressor tripped on HP cut-out in this interval. |

### Planted ground truth

```
ambient wet-bulb ─────────────► condenser water temp ──► discharge pressure ──► TRIP
cooling-tower fan speed ──────►        ▲                    │      ▲
inbound pallets ──► refrigeration load ─┴─(small)───────────┼──────┘
     └──► dock door open time (no effect)                   ├──► compressor vibration  (decoy)
                                                            └──► motor current         (decoy)
oil level: independent
```

Trip rate (observed): about **6%** of intervals in the first quarter of the log and about
**26%** in the last quarter.

### What CausalTwin finds (checked by the test, default seed 7)

- Headline: *"Compressor trip risk is up because cooling tower fan speed is falling — not
  because of compressor vibration."* (Units in brackets are split off the column names.)
- Risk went from **6% to 25%** (model estimate). The fan speed's drift (**−30%**) explains
  essentially **all** of the rise (the slightly cooler weather pulled the other way).
- Vibration correlates **0.52** with trips and motor current **0.51**, yet the graph has no
  path from either to the failure. Each gets **zero** blame.
- Changing dock door open time *"would not reduce compressor trip risk"*.
- **Smallest fix: raise cooling tower fan speed by +25%** (from ~62% to ~77%), predicted
  risk about **10%** (90% range 9% to 10%).
- The learned graph matches the planted mechanisms link for link, with every link
  pointing the right way (the small wet-bulb → load link is too weak to detect).
- The analysis takes about **0.2 s** (3,000 rows, Node on a laptop, one thread).

---

## 2. Tallyline Payments: card authorizations failing (secondary)

**Situation.** Checkout authorization calls started failing more often on 22 Nov. CPU and
error-log volume rise with the failures, so the team suspects a CPU-starved service.

**What really happened.** The nightly config release at **22 Nov 2026 00:00** halved the
**database connection pool** (80 → 40). Requests wait longer for a connection, p95
latency rises, upstream calls time out, and authorizations fail. CPU and log volume are
effects of the latency, not causes. Traffic is the same as before.

| Column | Unit | Role to tick | Meaning |
|---|---|---|---|
| `timestamp` | date-time | (skipped) | Start of the 2-minute interval |
| `Checkout requests (per min)` | req/min | **External** | Incoming demand (daily cycle, peak in the evening) |
| `DB connection pool size` | connections | **You control it** | **Root cause:** 80 → 40 |
| `Client retry limit` | retries | **You control it** | Lever with no effect |
| `Cache hit rate (%)` | % | (none) | Independent noise |
| `DB connection wait (ms)` | ms | (none) | **Mediator 1** |
| `p95 latency (ms)` | ms | (none) | **Mediator 2**, the direct cause of failures |
| `API CPU (%)` | % | (none) | **Decoy** (effect of latency) |
| `Error log lines (per min)` | lines/min | (none) | **Decoy** (effect of latency) |
| `GC pause (ms)` | ms | (none) | Independent noise |
| `Auth failure` | 0/1 | **Failure column** | 1 = an authorization failure in this interval |

What CausalTwin finds (seed 7): *"Auth failure risk is up because DB connection pool size
is falling — not because of API CPU."* Risk 6% → 47%, about 90% of the rise traced to
the pool size (−50%), CPU correlates 0.66 with failures but has no causal path, the retry
limit does nothing, and the smallest fix is **pool size +100%** (back to ~80), giving about 10%.
The graph matches the planted mechanisms exactly.

Note: the app's built-in *Checkout API* scenario is a different story (cache TTL and latency
SLO). This file shows the same engine on an upload with no simulator.

---

## How to use it in the demo

1. Open the app at `/twin`.
2. Click **Upload CSV** (top right) and choose `Data/demo/brindlewood_compressor_c3.csv`
   (or drag it onto the drop zone).
3. The dialog reports 3,000 complete rows and 11 numeric columns, and says it skipped
   `timestamp` (text). `Compressor trip` is already chosen as the failure column.
4. Tick **You control it** for *Cooling tower fan speed (%)* and *Dock door open time (min/h)*.
   Tick **External** for *Ambient wet-bulb temp (°C)* and *Inbound pallets (per h)*.
   (With only the fan speed ticked, the diagnosis and fix are the same, but the
   load/pallets link may point the wrong way in the graph. Tick all four for the clean graph.)
5. Click **Find the cause**.

For the payments file, tick *DB connection pool size* and *Client retry limit* as
"You control it" and *Checkout requests (per min)* as "External".

## Proof

`Code/src/lib/__tests__/demo-dataset.test.ts` loads both files, parses them with the
upload's own `parseCsv` / `toDataset`, ticks the roles above, runs `analyze(dataset, null)`
exactly as the upload worker does, and asserts that:

- the planted root cause is the top root cause and is named in the headline,
- the decoys are loud (|correlation| > 0.2) but have no causal path and get no blame,
- the best fix moves the root-cause lever in the right direction and at least halves the risk,
- the lever with no effect is reported as having no effect,
- the analysis finishes in under 15 s (it takes about 0.2 s).

```bash
cd Code && npx vitest run src/lib/__tests__/demo-dataset.test.ts
# add DEMO_VERBOSE=1 and --silent=false to print the full diagnosis
# set DEMO_DATA_DIR=/some/folder to test files generated with other seeds
```

The same story with other seeds: seeds 1 to 11 all pass every check. With seed 12, one
decoy picks up a wrong-way link in the compressor file, so the default seed 7 is the one
to show.
