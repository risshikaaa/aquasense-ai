"""Data contract, pressure baseline and trained rate estimator. No target column at inference."""

from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
RAW = DATA / "raw"


def header(file):
    with (RAW / file).open(encoding="ascii") as f:
        return f.readline().strip().split(";")[1:]


SENSORS = header("2018_SCADA_Pressures.csv")
CHANNELS = ["p227", "p235", "PUMP_1", "T1", "demand_lph"] + SENSORS
LABELS = header("2018_Leakages.csv")
ALERT = 15.0
STEP = 300
WINDOW = 12
ARCHIVE = "L-Town 2018"
FORMAT = "%Y-%m-%d %H:%M:%S"


def valid_values(x):
    if not np.isfinite(x).all() or (x < 0).any():
        raise ValueError("All sensor readings must be finite and non-negative.")
    # Ranges apply to this network and its units only.
    limits = np.array([350, 350, 100, 4, 300000] + [120] * len(SENSORS))
    bad = np.argwhere(x > limits)
    if len(bad):
        i, k = bad[0]
        raise ValueError(
            f"Check units for {CHANNELS[k]} at input row {i + 1}. Maximum {limits[k]}."
        )


def inputs(x):
    a, b, pump, level, demand = x[:, :5].T
    demand = demand / 1000
    q = a + b - pump
    return np.column_stack([q, q * q, pump, pump * q, level, demand, demand * demand])


def features(x, reference):
    base, scale = reference
    expected = base.predict(inputs(x))
    residual = (expected - x[:, 5:]) / scale
    rolling = pd.DataFrame(residual).rolling(WINDOW, min_periods=1).mean().to_numpy()
    signals = []
    for r in (residual, rolling):
        signals.extend(
            [
                r.max(1),
                r.min(1),
                r.std(1),
                np.sqrt((r * r).mean(1)),
                np.partition(r, -3, axis=1)[:, -3],
            ]
        )
    a, b, pump, _level, demand = x[:, :5].T
    signals.extend([a + b - pump, b - a, demand / 1000])
    return np.column_stack(signals), expected, rolling


def train(x, peak, train_mask):
    quiet = train_mask & (peak <= 10)
    pressure = x[quiet, 5:]
    background = inputs(x[quiet])
    baseline = LinearRegression().fit(background, pressure)
    scale = np.maximum(
        0.02, (pressure - baseline.predict(background)).std(axis=0, ddof=1)
    )
    ref = (baseline, scale)
    design, _, _ = features(x[train_mask], ref)
    model = RandomForestRegressor(
        n_estimators=48,
        max_depth=13,
        min_samples_leaf=20,
        max_samples=0.65,
        max_features=0.65,
        random_state=25,
        n_jobs=2,
    )
    model.fit(design, peak[train_mask])
    model.n_jobs = 1
    return {"ref": ref, "forest": model, "channels": CHANNELS}


def infer(model, x):
    design, expected, deficits = features(x, model["ref"])
    return model["forest"].predict(design), expected, deficits


def runs(rates, active, minutes=0, litres=0):
    durations = np.zeros(len(rates), dtype=int)
    totals = np.zeros(len(rates))
    for i, rate in enumerate(rates):
        if active[i]:
            minutes += 5
            litres += rate * 1000 / 12
        else:
            minutes, litres = 0, 0.0
        durations[i], totals[i] = minutes, litres
    return durations, totals
