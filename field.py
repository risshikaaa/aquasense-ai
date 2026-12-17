"""Manual field reports are operational work orders independent of archive and AI evidence."""

import math
import re
from datetime import UTC, datetime, timedelta

from flask import jsonify, request

from storage import connection
from topology import GRAPH, priority


def register(app, database):
    @app.post("/api/reports")
    @app.patch("/api/reports/<int:task>")
    def report(task=None):
        entry = request.get_json()
        if not isinstance(entry, dict) or set(entry) - {
            "asset",
            "observed",
            "observation",
            "rate",
            "notes",
        }:
            raise ValueError("Use the report form to add a pipe.")
        asset = entry.get("asset")
        if (
            not isinstance(asset, str)
            or GRAPH["links"].get(asset, {}).get("kind") != "pipe"
        ):
            raise ValueError("Choose a pipe on the L-Town map.")
        condition = entry.get("observation")
        if condition not in ("Seepage", "Steady leak", "Heavy leak", "Burst"):
            raise ValueError("Select what you observed.")
        rate = entry.get("rate")
        if rate is not None and (
            type(rate) not in (float, int)
            or not 0 < rate <= 100000
            or not math.isfinite(rate)
        ):
            raise ValueError(
                "Enter a positive rate up to 100,000 m³/h or leave it blank."
            )
        notes = entry.get("notes", "")
        if not isinstance(notes, str) or len(notes) > 1000:
            raise ValueError("Keep notes under 1,001 characters.")
        observed = entry.get("observed")
        if not isinstance(observed, str) or not re.fullmatch(
            r"20\d\d-\d\d-\d\dT\d\d:\d\d", observed
        ):
            raise ValueError("Choose the local observation date and time.")
        when = datetime.strptime(observed, "%Y-%m-%dT%H:%M")
        age = datetime.now() - when
        if when.year < 2018 or age < timedelta(minutes=-2):
            raise ValueError(
                "Use a date from 2018 through now. Check your laptop clock."
            )
        t = int(when.replace(tzinfo=UTC).timestamp())
        created = datetime.now(UTC).isoformat()
        rating = priority(rate, max(0, age.total_seconds() / 60), [asset], condition)
        detail = (
            condition
            + " · "
            + rating["level"]
            + (" · " + str(rate) + " m³/h" if rate else "")
        )
        with connection(database, True) as db:
            if task is not None:
                existing = db.execute(
                    "SELECT * FROM tasks WHERE id=? AND mode='field'", (task,)
                ).fetchone()
                if (
                    not existing
                    or existing["asset"] != asset
                    or existing["t"] != t
                    or existing["status"] == "Closed"
                ):
                    raise ValueError(
                        "Choose the original pipe and time on an open field report."
                    )
                db.execute(
                    "UPDATE reports SET observation=?,rate=? WHERE task=?",
                    (condition, rate, task),
                )
                db.execute(
                    "UPDATE tasks SET details=?,notes=?,updated=? WHERE id=?",
                    (detail, notes, created, task),
                )
                return jsonify(id=task, asset=asset, **rating)
            key = db.execute(
                """INSERT INTO tasks(feed,mode,t,asset,details,notes,status,updated,created)
                VALUES(-1,'field',?,?,?,?,'Open',?,?)""",
                (t, asset, detail, notes, created, created),
            ).lastrowid
            db.execute("INSERT INTO reports VALUES(?,?,?)", (key, condition, rate))
        return jsonify(id=key, asset=asset, **rating), 201

    @app.get("/api/reports")
    def report_list():
        now = datetime.now()
        with connection(database) as db:
            entries = []
            for r in db.execute(
                "SELECT tasks.*,observation,rate FROM tasks JOIN reports ON tasks.id=reports.task ORDER BY t DESC"
            ):
                row = dict(r)
                end = (
                    now
                    if r["status"] != "Closed"
                    else datetime.fromisoformat(r["updated"])
                    .astimezone()
                    .replace(tzinfo=None)
                )
                duration = max(
                    0,
                    int(
                        (
                            end
                            - datetime.fromtimestamp(r["t"], UTC).replace(tzinfo=None)
                        ).total_seconds()
                        / 60
                    ),
                )
                row.update(
                    minutes=duration,
                    pipes=[r["asset"]],
                    **priority(r["rate"], duration, [r["asset"]], r["observation"]),
                )
                entries.append(row)
        return jsonify(
            sorted(
                entries,
                key=lambda x: (-x["score"], -(x["rate"] or 0), x["t"], x["asset"]),
            )
        )

    @app.get("/api/updates")
    def updates():
        # Detect changes made by a second browser tab or by an instrument client.
        with connection(database) as db:
            latest = [
                dict(r)
                for r in db.execute("""SELECT f.id,f.name,s.t,s.rate FROM feeds f JOIN samples s
              ON s.feed=f.id AND s.t=(SELECT max(t) FROM samples WHERE feed=f.id)""")
            ]
            tasks = db.execute("SELECT max(updated) FROM tasks").fetchone()[0]
        return jsonify(sensors=latest, revision=tasks)
