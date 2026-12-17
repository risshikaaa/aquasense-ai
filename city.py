"""Bengaluru case management. City inputs and archive inference never share IDs."""

import csv
import io
import itertools
import json
import math
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from flask import Response, jsonify, request

from storage import connection

STATIC = Path(__file__).resolve().parent / "static" / "city"
IST = timezone(timedelta(hours=5, minutes=30))
REFERENCE = date(2026, 12, 16)
LINES = json.loads((STATIC / "lines.json").read_text(encoding="utf8"))
ARTICLES = json.loads((STATIC / "reports.json").read_text(encoding="utf8"))
CONDITIONS = ["Seepage", "Steady leak", "Heavy leak", "Burst"]
STATUSES = ["Open", "Inspecting", "Closed"]


def score_plan(row):
    """Rank follow-up research on the snapshot date. This is never an emergency."""
    age = (REFERENCE - date.fromisoformat(row["date"])).days
    impact = {
        "Quality concern": 40,
        "Supply interruption": 36,
        "Burst": 34,
        "Damage": 30,
        "Leak": 20,
    }
    parts = {
        "Reported impact": impact[row["impact"]],
        "Report recency": 25
        if age <= 90
        else 18
        if age <= 180
        else 12
        if age <= 365
        else 5,
        "Follow-up needed": {
            "Unverified": 20,
            "Repair scheduled": 10,
            "Repair reported": 0,
        }[row["outcome"]],
        "Map proximity": 15 if row["gap"] <= 250 else 10 if row["gap"] <= 750 else 5,
    }
    score = sum(parts.values())
    return {
        "score": score,
        "parts": parts,
        "level": "High" if score >= 75 else "Medium" if score >= 50 else "Low",
    }


def score_field(row, now):
    minutes = max(
        0, (now - datetime.fromisoformat(row["observed"])).total_seconds() / 60
    )
    r = row["rate"] or 0
    band = max(CONDITIONS.index(row["condition"]), sum(r >= x for x in (6, 12, 20)))
    lower, upper = ((0, 6), (6, 12), (12, 20), (20, 35))[band]
    parts = {
        "Severity band": 1 + 25 * band,
        "Measured rate": round(16 * min(1, max(0, (r - lower) / (upper - lower)))),
        "Elapsed time": round(8 * min(minutes / 1440, 1)),
    }
    return {
        "score": sum(parts.values()),
        "parts": parts,
        "level": ["Low", "Medium", "High", "Emergency"][band],
    }


def projection(coords, p):
    # Nearest point on an archived polyline using a local equirectangular projection.
    lat, lon = p
    k = math.cos(math.radians(lat))
    best = (math.inf, None)
    for (a, b), (c, d) in itertools.pairwise(coords):
        dy, dx = c - a, (d - b) * k
        t = max(0, min(1, ((lat - a) * dy + (lon - b) * k * dx) / (dx**2 + dy**2 or 1)))
        u, v = a + t * dy, b + t * (d - b)
        dist = math.hypot((lat - u), (lon - v) * k) * 111195
        if dist < best[0]:
            best = (dist, [round(u, 6), round(v, 6)])
    return best


def queue(db):
    now = datetime.now(IST).replace(tzinfo=None)
    rows = [dict(r) for r in db.execute("SELECT * FROM city_jobs ORDER BY id DESC")]
    used = {r["origin"] for r in rows if r["origin"]}
    for r in rows:
        r["site"] = [r.pop("lat"), r.pop("lng")]
        if r["origin"]:
            report = ARTICLES[r["origin"] - 1]
            r.update(report, **score_plan(report))
        else:
            end = (
                now if r["status"] != "Closed" else datetime.fromisoformat(r["updated"])
            )
            r.update(score_field(r, end))
    for idx, a in enumerate(ARTICLES, 1):
        if idx not in used and a.get("line"):
            rows.append(
                dict(
                    **a,
                    **score_plan(a),
                    id=None,
                    origin=idx,
                    condition=a["impact"],
                    status="Suggested",
                    notes="",
                    crew="",
                    rate=None,
                )
            )
    for r in rows:
        line = LINES[r["line"]]
        r["location"] = (
            r.get("landmark")
            or r.get("near")
            or r.get("ward")
            or line["street"]
            or line["area"]
        )
        r["kind"] = "Planning" if r["origin"] else "Field"
    rows.sort(
        key=lambda r: (
            r["status"] == "Closed",
            bool(r["origin"]),
            -r["score"],
            -(r["rate"] or 0),
            r["line"],
        )
    )
    return rows


def check_text(obj, key, size):
    s = obj.get(key, "")
    if not isinstance(s, str) or len(s) > size:
        raise ValueError(f"Use text up to {size} characters for {key}.")
    return s.strip()


def field_data(obj):
    condition = obj.get("condition")
    if condition not in CONDITIONS:
        raise ValueError("Choose a leak condition.")
    r = obj.get("rate")
    if r is not None and (type(r) not in (int, float) or not 0 < r <= 100000):
        raise ValueError(
            "Leave rate blank or enter a positive rate up to 100,000 m³/h."
        )
    return condition, r


def register_city(app, database):
    with connection(database) as db:
        db.executescript("""CREATE TABLE IF NOT EXISTS city_jobs(
        id INTEGER PRIMARY KEY,origin INTEGER UNIQUE,line TEXT NOT NULL, lat REAL,lng REAL,
        landmark TEXT,condition TEXT,rate REAL,observed TEXT,notes TEXT,crew TEXT,status TEXT,updated TEXT);
        CREATE UNIQUE INDEX IF NOT EXISTS city_active ON city_jobs(line) WHERE status!='Closed' AND origin IS NULL;""")

    @app.get("/map")
    @app.get("/priorities")
    @app.get("/reports")
    def city():
        return app.send_static_file("city.html")

    @app.get("/api/city")
    def status():
        with connection(database) as db:
            return jsonify(
                rows=queue(db),
                articles=ARTICLES,
                reference=REFERENCE.isoformat(),
                now=datetime.now(IST).strftime("%Y-%m-%dT%H:%M"),
            )

    @app.get("/api/city/export.csv")
    def export_city():
        with connection(database) as db:
            rows = queue(db)
        year = request.args.get("year", "all")
        if year != "all":
            if year not in {str(x) for x in range(2018, 2027)}:
                raise ValueError("Choose 2018–2026 or all years.")
            rows = [r for r in rows if not r["origin"] or r["date"].startswith(year)]
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(
            [
                "Queue",
                "App line ID",
                "Location",
                "Map latitude",
                "Map longitude",
                "Priority /100",
                "Severity",
                "State",
                "Condition or area issue",
                "Measured m3/h",
                "Observation IST or publication",
                "Crew",
                "Source",
            ]
        )

        def safe(v):
            return (
                "'" + v
                if isinstance(v, str) and v.lstrip().startswith(("=", "+", "-", "@"))
                else v
            )

        for r in rows:
            w.writerow(
                [
                    safe(v)
                    for v in [
                        r["kind"],
                        r["line"],
                        r["location"],
                        *r["site"],
                        r["score"],
                        r["level"],
                        r["status"],
                        r["condition"],
                        r["rate"],
                        r.get("date") or r["observed"],
                        r["crew"],
                        r.get("source"),
                    ]
                ]
            )
        return Response(
            "\ufeff" + buf.getvalue(),
            mimetype="text/csv",
            headers={
                "Content-Disposition": "attachment; filename=bengaluru-inspections.csv"
            },
        )

    @app.post("/api/city/jobs")
    def create():
        o = request.get_json()
        if not isinstance(o, dict):
            raise ValueError("Expected an inspection.")  # noqa: TRY004 - form errors return HTTP 400
        origin = o.get("origin")
        now = datetime.now(IST).replace(tzinfo=None)
        observed = now.isoformat(timespec="minutes")
        if origin is not None:
            if set(o) - {"origin", "crew", "notes"}:
                raise ValueError(
                    "Log a separate field observation for new measurements."
                )
            if (
                type(origin) != int
                or not 1 <= origin <= len(ARTICLES)
                or "line" not in ARTICLES[origin - 1]
            ):
                raise ValueError("This report has no mapped candidate.")
            ref = ARTICLES[origin - 1]
            line = ref["line"]
            site = ref["site"]
            condition = ref["impact"]
            rate = None
            landmark = ""
        else:
            if set(o) - {
                "site",
                "line",
                "condition",
                "rate",
                "observed",
                "crew",
                "notes",
                "landmark",
            }:
                raise ValueError("Unexpected field report keys.")
            line = o.get("line")
            if not isinstance(line, str) or line not in LINES:
                raise ValueError("Pick a mapped Bengaluru line.")
            site = o.get("site", LINES[line]["mid"])
            if (
                not isinstance(site, list)
                or len(site) != 2
                or not all(type(x) in (int, float) and -180 <= x <= 180 for x in site)
            ):
                raise ValueError("Invalid map point.")
            distance, site = projection(LINES[line]["coords"], site)
            if distance > 15:
                raise ValueError("Pick a location on the selected line.")
            condition, rate = field_data(o)
            landmark = check_text(o, "landmark", 120)
            if not landmark:
                raise ValueError("Enter a street or landmark near the observation.")
            observed = check_text(o, "observed", 16)
            when = datetime.strptime(observed, "%Y-%m-%dT%H:%M")
            if when.year < 2018 or when > now + timedelta(minutes=1):
                raise ValueError(
                    "Use a past or current time in India from 2018 onwards."
                )
        notes = check_text(o, "notes", 800)
        crew = check_text(o, "crew", 64)
        with connection(database, True) as db:
            row = db.execute(
                """INSERT INTO city_jobs(origin,line,lat,lng,landmark,condition,rate,observed,notes,crew,status,updated)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    origin,
                    line,
                    *site,
                    landmark,
                    condition,
                    rate,
                    observed,
                    notes,
                    crew,
                    "Inspecting" if origin else "Open",
                    now.isoformat(),
                ),
            )
            return jsonify(id=row.lastrowid), 201

    @app.patch("/api/city/jobs/<int:key>")
    def update(key):
        o = request.get_json()
        if not isinstance(o, dict) or o.get("status") not in STATUSES:
            raise ValueError("Choose a work status.")
        if set(o) - {"status", "crew", "notes", "condition", "rate"}:
            raise ValueError("Only update the status, observations, crew and notes.")
        with connection(database, True) as db:
            item = db.execute("SELECT * FROM city_jobs WHERE id=?", (key,)).fetchone()
            if not item:
                return jsonify(error="Inspection not found."), 404
            if item["origin"] and ("condition" in o or "rate" in o):
                raise ValueError(
                    "Log a separate field observation for a verified issue."
                )
            condition, rate = (
                (item["condition"], None)
                if item["origin"]
                else field_data({**dict(item), **o})
            )
            notes = check_text({**dict(item), **o}, "notes", 800)
            crew = check_text({**dict(item), **o}, "crew", 64)
            if o["status"] == "Closed" and not notes:
                raise ValueError("Add your findings before closing.")
            db.execute(
                "UPDATE city_jobs SET status=?,crew=?,notes=?,condition=?,rate=?,updated=? WHERE id=?",
                (
                    o["status"],
                    crew,
                    notes,
                    condition,
                    rate,
                    datetime.now(IST).replace(tzinfo=None).isoformat(),
                    key,
                ),
            )
        return jsonify(id=key)
