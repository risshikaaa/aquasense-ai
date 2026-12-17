"""Build the archive and fitted model from the 2018 benchmark and 2019 sensor files."""

import hashlib
import os
import sqlite3

import joblib
import numpy as np
import pandas as pd

from core import (
    ALERT,
    CHANNELS,
    DATA,
    FORMAT,
    RAW,
    ROOT,
    infer,
    runs,
    train,
    valid_values,
)


def clean(year=2018):
    for row in (DATA / "SHA256SUMS").read_text().splitlines():
        digest, path = row.split()
        if hashlib.sha256((ROOT / path).read_bytes()).hexdigest() != digest:
            raise ValueError(
                "Original file changed. Restore "
                + path
                + " or use Import for new readings."
            )
    times = pd.date_range(
        f"{year}-01-01", f"{year}-12-31 23:55", freq="5min", name="Timestamp"
    )

    def read(part):
        name = f"{year}_" + ("" if part == "Leakages" else "SCADA_") + part + ".csv"
        d = pd.read_csv(RAW / name, sep=";", decimal=",", index_col="Timestamp")
        d.index = pd.to_datetime(d.index, format=FORMAT, errors="raise")
        d = d.sort_index()  # repeating a value at another time is valid
        if d.index.has_duplicates or not d.index.equals(times):
            raise ValueError(name + " contains inconsistent timestamps")
        d = d.astype(float)
        if not np.isfinite(d.values).all() or (d.values < 0).any():
            raise ValueError(name + " contains invalid data")
        return d

    demand = read("Demands").sum(axis=1).round(2).rename("demand_lph")
    x = pd.concat(
        [read("Flows"), read("Levels"), demand, read("Pressures")],
        axis=1,
        verify_integrity=True,
    )
    labels = read("Leakages") if year == 2018 else None
    x = x[CHANNELS]
    valid_values(x.values)
    return x, labels


def build():
    print(
        "Checking file integrity, parsing timestamps and aligning 119 sensor channels...",
        flush=True,
    )
    x, labels = clean()
    print("Training from January through June...", flush=True)
    peak = labels.max(axis=1).to_numpy()
    model = train(x.values, peak, x.index < "2018-07-01")
    rate, _, _ = infer(model, x.values)
    print("Indexing measurements and separate pipe records...", flush=True)
    tmp = DATA / "archive.tmp"
    tmp.unlink(missing_ok=True)
    db = sqlite3.connect(tmp)
    db.executescript(
        """
      CREATE TABLE readings(t INTEGER PRIMARY KEY, """
        + ", ".join(c + " REAL NOT NULL" for c in CHANNELS)
        + """,
        rate REAL,duration INTEGER,litres REAL);
      CREATE TABLE recorded(t INTEGER PRIMARY KEY,total REAL);
      CREATE TABLE leaks(t INTEGER,pipe TEXT,rate REAL,minutes INTEGER,litres REAL,PRIMARY KEY(t,pipe)) WITHOUT ROWID;
      CREATE TABLE episodes(kind TEXT,asset TEXT,start INTEGER,finish INTEGER,peak REAL,litres REAL);
    """
    )
    seconds = (x.index.as_unit("s").asi8).astype(int)
    duration, litres = runs(rate, rate > ALERT)
    readings = x.copy()
    readings.index = seconds
    readings["rate"] = rate
    readings["duration"] = duration
    readings["litres"] = litres
    readings.to_sql("readings", db, if_exists="append", index_label="t", chunksize=2500)
    db.executemany(
        "INSERT INTO recorded VALUES (?,?)",
        zip(seconds.tolist(), labels.sum(axis=1).tolist()),
    )

    def episodes(kind, asset, values, minutes, volume):
        active = minutes > 0
        for a, b in zip(
            np.flatnonzero(active & ~np.r_[False, active[:-1]]),
            np.flatnonzero(active & ~np.r_[active[1:], False]),
        ):
            db.execute(
                "INSERT INTO episodes VALUES(?,?,?,?,?,?)",
                (
                    kind,
                    asset,
                    int(seconds[a]),
                    int(seconds[b]),
                    float(values[a : b + 1].max()),
                    float(volume[b]),
                ),
            )

    episodes("ai", "Network", rate, duration, litres)
    for pipe, series in labels.items():
        v = series.to_numpy()
        mins, vol = runs(v, v > 0)
        episodes("recorded", pipe, v, mins, vol)
        db.executemany(
            "INSERT INTO leaks VALUES (?,?,?,?,?)",
            (
                (int(seconds[i]), pipe, float(v[i]), int(mins[i]), float(vol[i]))
                for i in np.flatnonzero(v > 0)
            ),
        )
    print("Indexing the 2019 sensor series separately from pipe labels...", flush=True)
    x19, _ = clean(2019)
    seconds = (x19.index.as_unit("s").asi8).astype(int)
    rate, _, _ = infer(model, x19.values)
    duration, litres = runs(rate, rate > ALERT)
    x19.index = seconds
    x19["rate"], x19["duration"], x19["litres"] = rate, duration, litres
    x19.to_sql("readings", db, if_exists="append", index_label="t", chunksize=2500)
    episodes("ai", "Network", rate, duration, litres)
    db.execute("CREATE INDEX incidents ON leaks(pipe,t)")
    db.commit()
    if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
        raise RuntimeError("Database failed integrity check")
    db.close()
    joblib.dump(model, DATA / "estimator.tmp", compress=3)
    os.replace(tmp, DATA / "archive.sqlite")
    os.replace(DATA / "estimator.tmp", DATA / "estimator.joblib")
    print("Ready. Original CSVs preserved. Operational data and work orders unchanged.")


if __name__ == "__main__":
    build()
