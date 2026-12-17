"""End-to-end checks for prioritisation, location, emergency onset and field response."""

import tempfile
import unittest
from pathlib import Path

from app import create_app
from topology import GRAPH, priority


class Response(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.db = Path(folder.name) / "response.sqlite"
        self.c = create_app(self.db).test_client()

    def test_opening_replay(self):
        r = self.c.get("/api/snapshot?t=1521152100&mode=recorded").json
        self.assertEqual(
            [i["asset"] for i in r["items"]], ["p673", "p461", "p257", "p427"]
        )
        self.assertEqual(
            [i["level"] for i in r["items"]], ["Emergency", "High", "Medium", "Low"]
        )
        self.assertEqual(r["items"][0]["rate"], 28.40)
        self.assertEqual(r["loss"], 55.71)
        events = self.c.get("/api/events?mode=recorded").json
        onset = next(e["alarm"] for e in events if e["asset"] == "p673")
        for t, expected in [(onset - 300, False), (onset, True)]:
            r = self.c.get(f"/api/snapshot?t={t}&mode=recorded").json
            self.assertEqual(
                any(i["level"] == "Emergency" for i in r["items"]), expected
            )

    def test_boundaries(self):
        for flow, level in [
            (0.5, "Low"),
            (6, "Medium"),
            (12, "High"),
            (19.99, "High"),
            (20, "Emergency"),
        ]:
            self.assertEqual(priority(flow, 0, ["p673"])["level"], level)
        self.assertEqual(priority(None, 0, ["p257"], "Burst")["level"], "Emergency")
        for x in [6, 12, 20]:
            self.assertGreater(
                priority(x, 0, [])["score"],
                priority(x - 0.01, 100000, ["p673", "p158", "p257"])["score"],
            )

    def test_candidates(self):
        r = self.c.get("/api/snapshot?t=1521152100&mode=ai").json
        self.assertTrue(r["candidates"])
        self.assertEqual(
            sorted(i["distance"] for i in r["candidates"]),
            [i["distance"] for i in r["candidates"]],
        )
        for i in r["candidates"]:
            self.assertTrue(GRAPH["links"][i["asset"]]["available"])
            self.assertNotIn("rate", i)
            if i["via"]:
                self.assertEqual(GRAPH["links"][i["via"]]["kind"], "valve")
        self.assertEqual(len(r["items"]), 1)

    def test_separate_years(self):
        src = self.c.get("/api/sources").json
        self.assertEqual([s["count"] for s in src], [105120] * 2)
        t = src[1]["first"]
        self.assertEqual(
            len(self.c.get(f"/api/snapshot?t={t}&mode=ai").json["history"]["t"]), 1
        )
        self.assertEqual(
            self.c.get(f"/api/snapshot?t={t}&mode=recorded").status_code, 400
        )
        r = self.c.get("/api/snapshot?t=1561644300&mode=ai").json
        self.assertGreater(r["loss"], 20)
        self.assertEqual(r["items"][0]["level"], "Emergency")

    def test_report_update_close_and_reopen(self):
        a = {"asset": "p158", "observation": "Seepage", "observed": "2026-01-01T00:30"}
        b = dict(a, asset="p427", observation="Heavy leak", rate=15)
        rid = self.c.post("/api/reports", json=a).json["id"]
        self.assertEqual(self.c.post("/api/reports", json=b).status_code, 201)
        self.assertEqual(self.c.get("/api/reports").json[0]["asset"], "p427")
        self.assertEqual(self.c.post("/api/reports", json=a).status_code, 409)
        self.assertEqual(
            self.c.patch(f"/api/reports/{rid}", json=dict(a, observation="Burst")).json[
                "level"
            ],
            "Emergency",
        )
        r = create_app(self.db).test_client().get("/api/reports").json[0]
        self.assertEqual((r["asset"], r["status"], r["rate"]), ("p158", "Open", None))
        for h in ["In progress", "Closed", "Open"]:
            self.assertEqual(
                self.c.patch(
                    f"/api/orders/{rid}", json={"notes": "Checked", "status": h}
                ).status_code,
                200,
            )
            self.assertEqual(self.c.get("/api/reports").json[0]["status"], h)
        self.assertIsNotNone(self.c.get("/api/updates").json["revision"])

    def test_invalid_reports(self):
        a = {"asset": "p158", "observation": "Seepage", "observed": "2026-01-01T00:30"}
        for obj in [
            dict(a, rate=0),
            dict(a, rate=True),
            dict(a, asset="n1"),
            dict(a, observation="Test"),
            dict(a, observed="2099-01-01T00:00"),
            dict(a, observed="2026-02-30T00:00"),
        ]:
            self.assertEqual(self.c.post("/api/reports", json=obj).status_code, 400)
        self.assertFalse(self.c.get("/api/orders").json)
