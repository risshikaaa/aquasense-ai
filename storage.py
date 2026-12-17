"""Transactional time-series ingestion. The original archive is always read-only."""

import csv
import io
import re
import sqlite3
from contextlib import contextmanager
from datetime import UTC, datetime

import numpy as np
import pandas as pd

from core import ALERT, CHANNELS, DATA, FORMAT, STEP, WINDOW, infer, runs, valid_values

FIELDS = ["Timestamp"] + CHANNELS


def stamp(t):
    return datetime.fromtimestamp(int(t), UTC).strftime(FORMAT)


@contextmanager
def connection(filename, write=False):
    db = sqlite3.connect(filename, timeout=12, uri=True)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA foreign_keys=ON")
        db.execute(
            "ATTACH DATABASE ? AS history",
            ((DATA / "archive.sqlite").as_uri() + "?mode=ro",),
        )
        if write:
            db.execute("BEGIN IMMEDIATE")
        yield db
        db.commit()
    finally:
        db.close()


def init(filename):
    with connection(filename) as db:
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS feeds(
                id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE NOT NULL);
            CREATE TABLE IF NOT EXISTS samples(
                feed INTEGER REFERENCES feeds(id), t INTEGER, """
            + ",".join(c + " REAL NOT NULL" for c in CHANNELS)
            + """,
                rate REAL,duration INTEGER,litres REAL, PRIMARY KEY(feed,t)) WITHOUT ROWID;
            CREATE TABLE IF NOT EXISTS tasks(
                id INTEGER PRIMARY KEY,feed INTEGER,mode TEXT,t INTEGER,asset TEXT,
                details TEXT,notes TEXT,status TEXT,updated TEXT,created TEXT);
            CREATE TABLE IF NOT EXISTS reports(
                task INTEGER PRIMARY KEY REFERENCES tasks(id), observation TEXT NOT NULL, rate REAL);
            CREATE UNIQUE INDEX IF NOT EXISTS unique_active ON tasks(feed,asset)
                WHERE status != 'Closed';
        """
        )


def parse_csv(raw):
    try:
        content = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ValueError("Save the CSV as UTF-8.")
    delim = ";" if ";" in content.partition("\n")[0] else ","
    reader = csv.reader(io.StringIO(content), delimiter=delim, strict=True)
    try:
        fields = [v.strip() for v in next(reader, [])]
        if len(fields) != len(FIELDS) or set(fields) != set(FIELDS):
            raise ValueError(
                "Columns do not match. Download the input template for the required headers."
            )
        rows = []
        for i, row in enumerate(reader, 2):
            if not row:
                continue
            if len(row) != len(fields):
                raise ValueError(f"Wrong column count at line {i}.")
            rows.append(dict(zip(fields, row)))
            if len(rows) > 50000:
                raise ValueError("Split files into batches of at most 50,000 rows.")
        return rows
    except csv.Error:
        raise ValueError("Invalid CSV quoting.")


def normalize(rows):
    if not isinstance(rows, list) or not 1 <= len(rows) <= 50000:
        raise ValueError("Send between 1 and 50,000 sensor rows.")
    for i, row in enumerate(rows, 1):
        if not isinstance(row, dict) or set(row) != set(FIELDS):
            raise ValueError(f"Row {i} must contain exactly the template fields.")
        if not isinstance(row["Timestamp"], str) or not re.fullmatch(
            r"20\d\d-\d\d-\d\d \d\d:\d\d:00", row["Timestamp"].strip()
        ):
            raise ValueError(f"Row {i} needs a timestamp like 2026-01-31 18:05:00.")
        if any(type(v) not in (int, float, str) for v in row.values()):
            raise ValueError(f"Row {i} contains a missing or nonnumeric value.")
    try:
        raw = pd.DataFrame(rows, columns=FIELDS, dtype=object)
        times = pd.to_datetime(
            raw.pop("Timestamp").str.strip(), format=FORMAT, errors="raise"
        )
        raw.index = pd.DatetimeIndex(times)
        for col in CHANNELS:
            raw[col] = pd.to_numeric(
                raw[col].astype(str).str.strip().str.replace(",", ".", regex=False),
                errors="raise",
            )
        raw = raw.astype(float)
    except (TypeError, ValueError, OverflowError):
        raise ValueError(
            "Check dates and numeric values. Empty cells are not accepted."
        )
    valid_values(raw.values)
    cleaned = raw.reset_index().drop_duplicates().set_index("Timestamp").sort_index()
    if cleaned.index.has_duplicates:
        raise ValueError("Two readings disagree for the same timestamp.")
    ts = cleaned.index.as_unit("s").asi8
    if (ts % STEP).any() or (np.diff(ts) != STEP).any():
        raise ValueError(
            "Use consecutive five-minute timestamps, on a five-minute boundary. Start a new feed after a gap."
        )
    return ts, cleaned.to_numpy(), len(rows) - len(cleaned)


def ingest(db, model, name, normalized):
    if (
        not isinstance(name, str)
        or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 _.-]{0,51}", name.strip())
        or name.strip().lower() in ("l-town 2018", "l-town 2019")
    ):
        raise ValueError(
            "Use a unique feed name with 1–52 letters, digits, spaces, dots, underscores or hyphens."
        )
    name = name.strip()
    ts, values, removed = normalized
    db.execute("INSERT OR IGNORE INTO feeds(name) VALUES(?)", (name,))
    sid = db.execute("SELECT id FROM feeds WHERE name=?", (name,)).fetchone()[0]
    prior = db.execute(
        "SELECT * FROM samples WHERE feed=? ORDER BY t DESC LIMIT ?", (sid, WINDOW - 1)
    ).fetchall()[::-1]
    if prior and int(ts[0]) != prior[-1]["t"] + STEP:
        raise ValueError(
            "Next reading must be "
            + stamp(prior[-1]["t"] + STEP)
            + ". Use a new feed for a different period."
        )
    if prior:
        previous = np.array([[r[c] for c in CHANNELS] for r in prior])
        values = np.vstack([previous, values])
    rates = infer(model, values)[0][len(prior) :]
    duration, litres = runs(
        rates,
        rates > ALERT,
        prior[-1]["duration"] if prior else 0,
        prior[-1]["litres"] if prior else 0.0,
    )
    db.executemany(
        "INSERT INTO samples VALUES ("
        + ",".join("?" for _ in range(len(CHANNELS) + 5))
        + ")",
        (
            (sid, int(t), *row.tolist(), float(r), int(d), float(v))
            for t, row, r, d, v in zip(
                ts, values[len(prior) :], rates, duration, litres
            )
        ),
    )
    return {
        "id": sid,
        "inserted": len(ts),
        "duplicate_rows": removed,
        "last": int(ts[-1]),
        "peak_time": int(ts[np.argmax(rates)]),
        "peak": round(float(rates.max()), 3),
        "emergency": bool(rates.max() >= 20),
        "estimate": round(float(rates[-1]), 3),
        "alert": bool(rates[-1] > ALERT),
        "duration": int(duration[-1]),
    }


def sources(db):
    return [
        dict(r)
        for r in db.execute("""
        SELECT 0 id,'L-Town 2018' name,min(t) first,max(t) last,count(*) count FROM history.readings WHERE t<1546300800
        UNION ALL SELECT 0,'L-Town 2019',min(t),max(t),count(*) FROM history.readings WHERE t>=1546300800
        UNION ALL SELECT f.id,f.name,min(t),max(t),count(*) FROM feeds f JOIN samples s ON f.id=s.feed GROUP BY f.id
        ORDER BY id, first""")
    ]


def readings(db, sid, t, count):
    relation = "samples" if sid else "history.readings"
    clause = "feed=? AND " if sid else ""
    if not sid and t >= 1546300800:
        clause = "t>=1546300800 AND "
    args = ([sid] if sid else []) + [t, count]
    rows = db.execute(
        f"SELECT * FROM {relation} WHERE {clause} t<=? ORDER BY t DESC LIMIT ?", args
    ).fetchall()[::-1]
    if not rows or rows[-1]["t"] != t:
        raise ValueError("Time not found in this data source.")
    return rows
