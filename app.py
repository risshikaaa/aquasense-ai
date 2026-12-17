"""Local Flask application. Run with python app.py."""

import csv
import io
import sqlite3
from datetime import UTC, datetime

import joblib
from flask import Flask, Response, jsonify, request
from werkzeug.exceptions import HTTPException

from analysis_service import episodes, snapshot
from core import CHANNELS, DATA
from storage import (
    FIELDS,
    connection,
    ingest,
    init,
    normalize,
    parse_csv,
    readings,
    sources,
    stamp,
)
from topology import GRAPH


def integer(value):
    if (
        type(value) not in (int, str)
        or not str(value).isascii()
        or not str(value).isdigit()
        or len(str(value)) > 12
    ):
        raise ValueError("Expected a nonnegative integer identifier or timestamp.")
    return int(value)


def payload(allowed):
    data = request.get_json()
    if not isinstance(data, dict) or set(data) - set(allowed):
        raise ValueError("Unexpected JSON fields.")
    return data


def csv_response(filename, fields, rows):
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(fields)
    writer.writerows(rows)
    return Response(
        buf.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}.csv"'},
    )


def create_app(database=DATA / "operations.sqlite"):
    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = 24 * 1024 * 1024
    model = joblib.load(DATA / "estimator.joblib")
    if model["channels"] != CHANNELS:
        raise ValueError("Rebuild the model to match the sensor schema.")
    init(database)

    @app.before_request
    def local():
        from urllib.parse import urlsplit

        if request.host.split(":")[0] not in ("localhost", "127.0.0.1"):
            return jsonify(error="Use the local address."), 403
        if (
            request.method != "GET"
            and request.origin
            and urlsplit(request.origin).netloc != request.host
        ):
            return jsonify(error="Cross-site writes disabled."), 403

    @app.errorhandler(ValueError)
    def invalid(err):
        return jsonify(error=str(err)), 400

    @app.errorhandler(HTTPException)
    def http(err):
        return jsonify(error=err.description), err.code

    @app.errorhandler(sqlite3.IntegrityError)
    def duplicate(err):
        return jsonify(
            error="A task for this line already exists. Open the existing task to update it."
        ), 409

    @app.errorhandler(Exception)
    def failed(err):
        app.logger.exception("Processing error")
        return jsonify(
            error="Unable to process the request. Check the local server terminal."
        ), 500

    from field import register

    register(app, database)

    from city import register_city

    register_city(app, database)
    from simulation import register_demo
    register_demo(app)

    @app.get("/benchmark")
    def index():
        return app.send_static_file("index.html")

    @app.get("/api/graph")
    def graph():
        return jsonify(GRAPH)

    @app.get("/api/sources")
    def feeds():
        with connection(database) as db:
            return jsonify(sources(db))

    @app.get("/api/snapshot")
    def view():
        sid = integer(request.args.get("feed", 0))
        with connection(database) as db:
            return jsonify(
                snapshot(
                    db,
                    model,
                    sid,
                    integer(request.args.get("t")),
                    request.args.get("mode", "ai"),
                )
            )

    @app.get("/api/events")
    def events():
        with connection(database) as db:
            return jsonify(
                episodes(
                    db,
                    integer(request.args.get("feed", 0)),
                    request.args.get("mode", "ai"),
                )
            )

    @app.get("/api/template.csv")
    def template():
        return csv_response("sensor_input", FIELDS, [])

    @app.get("/api/clean.csv")
    def export():
        sid = integer(request.args.get("feed", 0))
        t = integer(request.args.get("t"))
        count = integer(request.args.get("count", 288))
        if not 1 <= count <= 50000:
            raise ValueError("Export 1 to 50,000 rows per file.")
        with connection(database) as db:
            rows = readings(db, sid, t, count)
            return csv_response(
                f"clean_{sid}_{t}",
                FIELDS,
                ([stamp(r["t"])] + [r[k] for k in CHANNELS] for r in rows),
            )

    @app.post("/api/ingest")
    def add():
        if request.is_json:
            obj = payload(["name", "rows"])
            name = obj.get("name")
            rows = obj.get("rows")
        else:
            name = request.form.get("name")
            if "file" not in request.files:
                raise ValueError("Select a sensor CSV file.")
            rows = parse_csv(request.files["file"].read())
        clean = normalize(rows)
        with connection(database, True) as db:
            result = ingest(db, model, name, clean)
            return jsonify(result), 201

    @app.route("/api/orders", methods=["GET", "POST"])
    def orders():
        if request.method == "GET":
            with connection(database) as db:
                return jsonify(
                    [
                        dict(r)
                        for r in db.execute("SELECT * FROM tasks ORDER BY id DESC")
                    ]
                )
        data = payload(["feed", "mode", "t", "asset", "notes"])
        asset = data.get("asset")
        if (
            not isinstance(asset, str)
            or asset not in GRAPH["links"]
            and asset not in GRAPH["nodes"]
            and asset != "Network"
        ):
            raise ValueError("Select an existing asset.")
        sid = integer(data.get("feed"))
        t = integer(data.get("t"))
        notes = data.get("notes", "")
        if not isinstance(notes, str) or len(notes) > 1000:
            raise ValueError("Notes are limited to 1,000 characters.")
        with connection(database, True) as db:
            s = snapshot(db, model, sid, t, data.get("mode"))
            details = "Manual inspection"
            for it in s["items"]:
                if asset in it["pipes"] or asset == "Network":
                    label = (
                        "Recorded pipe"
                        if s["mode"] == "recorded" and asset != "Network"
                        else "Estimated network peak"
                    )
                    if s["mode"] == "recorded" and asset == "Network":
                        details = "Recorded aggregate " + str(s["loss"]) + " m³/h"
                    else:
                        details = f"{label} {it['rate']} m³/h · {it['level']} priority · {it['score']}/100"
                    break
            now = datetime.now(UTC).isoformat()
            cur = db.execute(
                """INSERT INTO tasks(feed,mode,t,asset,details,notes,status,updated,created)
                              VALUES(?,?,?,?,?,?,'Open',?,?)""",
                (sid, s["mode"], t, asset, details, notes, now, now),
            )
            return jsonify(id=cur.lastrowid), 201

    @app.patch("/api/orders/<int:key>")
    def modify(key):
        data = payload(["status", "notes"])
        if data.get("status") not in ("Open", "In progress", "Closed"):
            raise ValueError("Unknown inspection status.")
        if not isinstance(data.get("notes"), str) or len(data["notes"]) > 1000:
            raise ValueError("Add a notes string of up to 1,000 characters.")
        with connection(database, True) as db:
            count = db.execute(
                "UPDATE tasks SET status=?,notes=?,updated=? WHERE id=?",
                (
                    data["status"],
                    data["notes"],
                    datetime.now(UTC).isoformat(),
                    key,
                ),
            ).rowcount
            if not count:
                return jsonify(error="Work order not found."), 404
            return jsonify(id=key, status=data["status"])

    return app


if __name__ == "__main__":
    import argparse
    import threading
    import webbrowser

    parser = argparse.ArgumentParser()
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--port", type=int, default=5000)
    args = parser.parse_args()
    if (
        not (DATA / "archive.sqlite").exists()
        or not (DATA / "estimator.joblib").exists()
    ):
        from build import build

        build()
    app = create_app()
    if args.open:
        threading.Timer(
            1.5, lambda: webbrowser.open(f"http://127.0.0.1:{args.port}/")
        ).start()
    app.run("127.0.0.1", port=args.port, debug=False)
