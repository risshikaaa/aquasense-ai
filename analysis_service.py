"""Archive records and model outputs remain distinct, including their units and scope."""

import numpy as np

from core import ALERT, CHANNELS, LABELS, SENSORS, STEP, WINDOW, infer
from storage import readings
from topology import candidates, investigate, priority


def snapshot(db, model, sid, t, mode):
    if mode not in ("recorded", "ai") or (
        mode == "recorded" and (sid or t >= 1546300800)
    ):
        raise ValueError("Pipe records are available only for the original archive.")
    rows = readings(db, sid, t, 288)
    row = rows[-1]
    x = np.array([[r[c] for c in CHANNELS] for r in rows])
    # Use only the current and previous 11 rows for sensor evidence.
    rates, expected, z = infer(model, x[-WINDOW:])
    rate = float(rates[-1])
    scores = dict(zip(SENSORS, z[-1].tolist()))
    pressures = {
        c: {
            "value": row[c],
            "expected": round(expected[-1, j].item(), 3),
            "z": round(scores[c], 2),
        }
        for j, c in enumerate(SENSORS)
    }
    traces = {
        name: x[:, j].tolist()
        for j, name in enumerate(CHANNELS)
        if name != "demand_lph"
    }
    if mode == "recorded":
        items = []
        for record in db.execute("SELECT * FROM history.leaks WHERE t=?", (t,)):
            p = record["pipe"]
            items.append(
                dict(
                    asset=p,
                    pipes=[p],
                    rate=round(record["rate"], 2),
                    minutes=record["minutes"],
                    litres=round(record["litres"]),
                    **priority(record["rate"], record["minutes"], [p]),
                )
            )
        items.sort(key=lambda v: (-v["score"], -v["rate"], v["asset"]))
        loss = [
            round(r[0], 2)
            for r in db.execute(
                "SELECT total FROM history.recorded WHERE t BETWEEN ? AND ? ORDER BY t",
                (rows[0]["t"], t),
            )
        ]
        path = None
        traces.update({key: [0.0] * len(rows) for key in LABELS})
        for r in db.execute(
            "SELECT t,pipe,rate FROM history.leaks WHERE t BETWEEN ? AND ?",
            (rows[0]["t"], t),
        ):
            traces[r["pipe"]][(r["t"] - rows[0]["t"]) // STEP] = r["rate"]
    else:
        items = []
        path = investigate(scores) if rate > ALERT and len(rows) >= 3 else None
        if rate > ALERT:
            pipes = list(path["pipes"]) if path else []
            items = [
                dict(
                    asset="Network" if not path else path["a"] + " - " + path["b"],
                    pipes=pipes,
                    rate=round(rate, 3),
                    minutes=row["duration"],
                    litres=round(row["litres"]),
                    **priority(rate, row["duration"], pipes),
                )
            ]
        loss = [r["rate"] for r in rows]
    inspection, anchor = (
        candidates(scores, path, len(rows)) if items and mode == "ai" else ([], None)
    )
    if inspection and not path:
        items[0]["pipes"] = [item["asset"] for item in inspection]
        items[0].update(priority(rate, row["duration"], items[0]["pipes"]))
    history = {
        "traces": traces,
        "t": [r["t"] for r in rows],
        "pressure": x[:, 5:].mean(1).round(3).tolist(),
        "flow": (x[:, 0] + x[:, 1]).round(2).tolist(),
        "demand": (x[:, 4] / 1000).round(3).tolist(),
        "loss": loss,
    }
    return {
        "t": t,
        "feed": sid,
        "mode": mode,
        "signals": {k: row[k] for k in CHANNELS[:5]},
        "pressure": pressures,
        "items": items,
        "path": path,
        "candidates": inspection,
        "anchor": anchor,
        "history": history,
        "loss": round(loss[-1], 3),
        "volume": round(sum(loss) / 12, 2),
        "cutoff": ALERT,
        "context": min(WINDOW, len(rows)),
    }


def episodes(db, sid, mode):
    if mode not in ("recorded", "ai") or (sid and mode != "ai"):
        raise ValueError("Invalid source or layer.")
    if sid:
        rows = db.execute(
            """SELECT 'ai' kind,'Network' asset,t-60*duration+300 start,
            max(t) finish,max(rate) peak,max(litres) litres FROM samples
            WHERE feed=? AND duration>0 GROUP BY t-60*duration ORDER BY start DESC""",
            (sid,),
        )
    else:
        rows = db.execute(
            "SELECT * FROM history.episodes WHERE kind=? ORDER BY start DESC", (mode,)
        )
    result = [dict(r) for r in rows]
    for event in result:
        a, b = event["start"], event["finish"]
        if mode == "recorded":
            table, where, args = "history.leaks", "pipe=? AND ", [event["asset"]]
        elif sid:
            table, where, args = "samples", "feed=? AND ", [sid]
        else:
            table, where, args = "history.readings", "", []
        event["at"], event["alarm"] = db.execute(
            f"SELECT min(CASE WHEN rate>=? THEN t END),min(CASE WHEN rate>=20 THEN t END) FROM {table} WHERE {where}t BETWEEN ? AND ?",
            [event["peak"], *args, a, b],
        ).fetchone()
    return sorted(result, key=lambda e: (-e["peak"], -e["start"]))
