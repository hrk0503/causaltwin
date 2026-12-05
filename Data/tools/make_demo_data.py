#!/usr/bin/env python3
"""
make_demo_data.py - deterministic generator for the CausalTwin demo datasets.

Writes realistic-looking plant / service logs for FICTIONAL companies, with a
planted causal story whose ground truth is known exactly, so the demo can show
CausalTwin finding the real cause on "company data" uploaded as a plain CSV.

Python 3 standard library only (no numpy), so it runs anywhere:

    python3 Data/tools/make_demo_data.py              # writes both datasets
    python3 Data/tools/make_demo_data.py --seed 8     # same story, other noise

Outputs (relative to the project folder):
    Data/demo/brindlewood_compressor_c3.csv   (primary: cold-storage plant)
    Data/demo/tallyline_checkout_api.csv      (secondary: payments API)

Every random number comes from one seeded random.Random, so the same seed always
produces byte-identical files.

------------------------------------------------------------------------------
DATASET 1 - Brindlewood Frozen Foods, Freezer Warehouse 2, ammonia compressor C-3
------------------------------------------------------------------------------
One row every 5 minutes for ~10.4 days (3,000 rows). The screw compressor trips
on its high-pressure (HP) cut-out more and more often.

Planted causal graph (arrows = real physical mechanisms):

    ambient wet-bulb ─────────────┐
                                  ▼
    cooling-tower fan speed ──► condenser water temp ──► discharge pressure ──► TRIP
                                  ▲                        │   ▲
    inbound pallets ──► refrigeration load ────────────────┼───┘
         │                                                 ├──► compressor vibration   (decoy)
         └──► dock door open time  (lever, no effect)      └──► motor current          (decoy)
                                                                (also driven by load)
    oil level: independent noise.

THE STORY: on day 8 an "energy-saving" change lowered the cooling-tower fan speed
from ~88% to ~62%. Less airflow -> warmer condenser water -> higher condensing /
discharge pressure -> the compressor hits its HP cut-out on warm afternoons.
Maintenance sees vibration and motor current rising with the trips and suspects
bearings and the motor: both are EFFECTS of the high discharge pressure, not
causes. The weather did not get hotter (it is slightly cooler in the last days).

What CausalTwin should say: root cause = cooling tower fan speed (falling);
vibration / motor current are not causes; fix = raise fan speed.

------------------------------------------------------------------------------
DATASET 2 - Tallyline Payments, checkout authorization API (2,880 rows)
------------------------------------------------------------------------------
One row every 2 minutes for 4 days. A config push shrank the database connection
pool -> requests wait longer for a connection -> p95 latency up -> upstream
timeouts -> authorization failures. CPU and error-log volume rise with the
failures (they are effects of the latency, not causes). Traffic is external.
"""

import argparse
import math
import os
import random
from datetime import datetime, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.normpath(os.path.join(HERE, "..", "demo"))


def ar1(rng, phi, sd):
    """Returns a stateful AR(1) noise source: x_t = phi*x_{t-1} + e_t.

    `sd` is the STATIONARY standard deviation, so changing phi (how sticky the
    noise is) does not change how big it is. phi ~0.6-0.9 gives the mild
    autocorrelation real sensors have without creating fake long trends.
    """
    state = {"x": rng.gauss(0, sd)}
    innovation = sd * math.sqrt(1 - phi * phi)

    def step():
        state["x"] = phi * state["x"] + rng.gauss(0, innovation)
        return state["x"]

    return step


def sigmoid(z):
    return 1.0 / (1.0 + math.exp(-z))


def clamp(x, lo, hi):
    return max(lo, min(hi, x))


# ---------------------------------------------------------------------------
# Dataset 1: cold-storage compressor
# ---------------------------------------------------------------------------
COLD_ROWS = 3000                      # 3,000 x 5 min = 10.4 days
COLD_START = datetime(2026, 11, 2, 0, 0)
COLD_STEP = timedelta(minutes=5)
# The energy-saving change: row 2,124 = 2026-11-09 09:00 (day 8, morning shift).
# CausalTwin compares the first 25% of rows with the last 25% (rows 2,250+),
# so the whole "now" window is after the change.
COLD_CHANGE_ROW = 2124
FAN_BEFORE, FAN_AFTER = 88.0, 62.0    # cooling-tower fan speed set-point, %


def make_cold_storage(seed):
    rng = random.Random(seed)
    weather = ar1(rng, 0.995, 0.5)     # slow day-to-day weather swings, °C
    wb_noise = ar1(rng, 0.7, 0.15)     # sensor-level wiggle
    trucks = ar1(rng, 0.8, 4.0)        # pallets/h scatter around the schedule
    door_noise = ar1(rng, 0.6, 1.2)
    fan_trim = ar1(rng, 0.85, 1.6)     # VFD trimming around the set-point
    load_noise = ar1(rng, 0.7, 30.0)
    cw_noise = ar1(rng, 0.75, 0.6)
    dp_noise = ar1(rng, 0.6, 0.5)
    vib_noise = ar1(rng, 0.5, 0.3)
    amp_noise = ar1(rng, 0.5, 6.0)
    oil_noise = ar1(rng, 0.9, 1.5)

    header = [
        "timestamp",
        "Ambient wet-bulb temp (°C)",
        "Inbound pallets (per h)",
        "Dock door open time (min/h)",
        "Cooling tower fan speed (%)",
        "Refrigeration load (kW)",
        "Condenser water temp (°C)",
        "Discharge pressure (bar)",
        "Compressor vibration (mm/s)",
        "Motor current (A)",
        "Oil level (%)",
        "Compressor trip",
    ]
    rows = []
    for k in range(COLD_ROWS):
        ts = COLD_START + k * COLD_STEP
        hour = ts.hour + ts.minute / 60.0
        day = k / 288.0
        weekend = ts.weekday() >= 5

        # Environment (nothing in the plant can change these) ----------------
        # Wet-bulb: daily cycle peaking ~15:00, plus slow weather, plus a mild
        # cool front over the last three days (so "it was a hot week" is false).
        front = -0.4 * clamp((day - 7.5) / 1.5, 0.0, 1.0)
        wet_bulb = 21.5 + 3.2 * math.sin(2 * math.pi * (hour - 9) / 24) + weather() + front + wb_noise()

        # Inbound pallets: trucks arrive on the day shift (06:00-18:00), fewer at weekends.
        shift = 1.0 if 6 <= hour < 18 else 0.25
        pallets = max(0.0, (34.0 if not weekend else 20.0) * shift + 6.0 + trucks())

        # Levers the operators control -----------------------------------------
        # Dock doors open when trucks unload. The dock is a separately cooled
        # ante-room, so door time does NOT load compressor C-3 (a tempting lever
        # that does nothing).
        doors = max(0.0, 3.0 + 0.32 * pallets + door_noise())
        # ROOT CAUSE: the fan set-point drops at COLD_CHANGE_ROW (ramped over 1 h).
        ramp = clamp((k - COLD_CHANGE_ROW) / 12.0, 0.0, 1.0)
        fan = clamp(FAN_BEFORE + (FAN_AFTER - FAN_BEFORE) * ramp + fan_trim(), 40.0, 100.0)

        # Plant physics -------------------------------------------------------------
        # Heat load on the freezer: warm product coming in + a little from ambient.
        load = 420.0 + 4.2 * pallets + 5.0 * (wet_bulb - 21.5) + load_noise()
        # Cooling-tower approach grows as fan airflow falls; condenser water also
        # warms with the heat it must reject.
        approach = 2.0 + 0.2 * (100.0 - fan) + 0.004 * (load - 520.0)
        cw_temp = wet_bulb + approach + cw_noise()
        # Ammonia condensing pressure (gauge) rises ~0.37 bar per °C of condenser
        # water, and a little with load (bigger condensing temperature difference).
        discharge = 11.4 + 0.37 * (cw_temp - 26.0) + 0.006 * (load - 520.0) + dp_noise()
        # DECOYS: effects of discharge pressure (and load), never causes of the trip.
        # (ISO 10816: ~2-4.5 mm/s is normal-to-acceptable for a screw compressor.)
        vibration = max(0.4, 2.6 + 0.5 * (discharge - 11.4) + vib_noise())
        current = 205.0 + 0.16 * (load - 520.0) + 11.0 * (discharge - 11.4) + amp_noise()
        # Independent noise: oil level wanders around its sight-glass mark.
        oil = 71.0 + oil_noise()

        # FAILURE: HP cut-out trips (1 = the compressor tripped in this 5-min slot).
        # Depends ONLY on discharge pressure.
        p_trip = sigmoid(-4.6 + 2.3 * (discharge - 12.0))
        trip = 1 if rng.random() < p_trip else 0

        rows.append([
            ts.strftime("%Y-%m-%d %H:%M"),
            f"{wet_bulb:.2f}",
            f"{pallets:.1f}",
            f"{doors:.1f}",
            f"{fan:.1f}",
            f"{load:.1f}",
            f"{cw_temp:.2f}",
            f"{discharge:.3f}",
            f"{vibration:.2f}",
            f"{current:.1f}",
            f"{oil:.1f}",
            str(trip),
        ])
    return header, rows


# ---------------------------------------------------------------------------
# Dataset 2: payments API
# ---------------------------------------------------------------------------
PAY_ROWS = 2880                       # 2,880 x 2 min = 4 days
PAY_START = datetime(2026, 11, 20, 0, 0)
PAY_STEP = timedelta(minutes=2)
# Nightly config release at 2026-11-22 00:00 (start of day 3). Whole days on
# each side of the change, so traffic (a daily cycle) is not confounded with it;
# the 25% windows are exactly day 1 (healthy) and day 4 (now).
PAY_CHANGE_ROW = 1440
POOL_BEFORE, POOL_AFTER = 80.0, 40.0  # DB connection pool size


def make_payments(seed):
    rng = random.Random(seed + 1000)
    traffic_noise = ar1(rng, 0.8, 60.0)
    pool_noise = ar1(rng, 0.5, 1.5)
    retry_noise = ar1(rng, 0.5, 0.15)
    cache_noise = ar1(rng, 0.6, 1.5)
    wait_noise = ar1(rng, 0.6, 2.5)
    lat_noise = ar1(rng, 0.6, 18.0)
    cpu_noise = ar1(rng, 0.6, 2.5)
    log_noise = ar1(rng, 0.5, 10.0)
    gc_noise = ar1(rng, 0.5, 3.0)

    header = [
        "timestamp",
        "Checkout requests (per min)",
        "DB connection pool size",
        "Client retry limit",
        "Cache hit rate (%)",
        "DB connection wait (ms)",
        "p95 latency (ms)",
        "API CPU (%)",
        "Error log lines (per min)",
        "GC pause (ms)",
        "Auth failure",
    ]
    rows = []
    for k in range(PAY_ROWS):
        ts = PAY_START + k * PAY_STEP
        hour = ts.hour + ts.minute / 60.0
        # External demand: daily cycle peaking ~20:00 (evening shopping).
        traffic = max(100.0, 900.0 + 350.0 * math.sin(2 * math.pi * (hour - 14) / 24) + traffic_noise())
        # Levers: pool size (ROOT CAUSE, halved by a config push), retry limit (no effect).
        pool = POOL_BEFORE if k < PAY_CHANGE_ROW else POOL_AFTER
        pool = pool + pool_noise()
        retries = 3.0 + retry_noise()
        # Independent: cache hit rate wanders, no effect on failures.
        cache = 92.0 + cache_noise()
        # Mechanism: waiting for a connection grows with traffic per pooled connection.
        wait = 2.0 + 1.6 * (traffic / pool) + wait_noise()
        latency = 140.0 + 5.0 * wait + lat_noise()
        # DECOYS: effects of latency (and traffic), not causes of failures.
        cpu = 22.0 + 0.14 * latency + cpu_noise()
        logs = 40.0 + 0.5 * latency + log_noise()
        gc = 18.0 + gc_noise()  # independent noise
        p_fail = sigmoid(-4.7 + 0.035 * (latency - 200.0))
        fail = 1 if rng.random() < p_fail else 0
        rows.append([
            ts.strftime("%Y-%m-%d %H:%M"),
            f"{traffic:.0f}",
            f"{pool:.1f}",
            f"{retries:.2f}",
            f"{cache:.2f}",
            f"{wait:.2f}",
            f"{latency:.1f}",
            f"{cpu:.1f}",
            f"{logs:.0f}",
            f"{gc:.1f}",
            str(fail),
        ])
    return header, rows


def write_csv(path, header, rows):
    # Headers contain no commas or quotes, so plain joining is valid CSV.
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(",".join(header) + "\n")
        for r in rows:
            f.write(",".join(r) + "\n")


def failure_rates(rows, n_window):
    trips = [int(r[-1]) for r in rows]
    first = sum(trips[:n_window]) / n_window
    last = sum(trips[-n_window:]) / n_window
    return first, last


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    ap.add_argument("--seed", type=int, default=7, help="random seed (default 7)")
    ap.add_argument("--out", default=OUT_DIR, help="output folder (default Data/demo)")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)

    for name, maker, n in (
        ("brindlewood_compressor_c3.csv", make_cold_storage, COLD_ROWS),
        ("tallyline_checkout_api.csv", make_payments, PAY_ROWS),
    ):
        header, rows = maker(args.seed)
        path = os.path.join(args.out, name)
        write_csv(path, header, rows)
        first, last = failure_rates(rows, n // 4)
        print(f"{path}: {len(rows)} rows, failure rate first 25% = {first:.1%}, last 25% = {last:.1%}")


if __name__ == "__main__":
    main()
