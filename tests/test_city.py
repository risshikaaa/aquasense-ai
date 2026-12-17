"""Verify city data boundaries, queue order and the work-order lifecycle."""

import csv
import io
import tempfile
import unittest
from pathlib import Path

from app import create_app
from city import LINES, projection


class Bengaluru(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.db = Path(self.tmp.name) / "orders.sqlite"
        self.c = create_app(self.db).test_client()
        self.report = {
            "line": "BLR-029",
            "landmark": "Test road",
            "condition": "Seepage",
            "observed": "2026-01-01T00:00",
        }

    def status(self):
        return self.c.get("/api/city").json

    def test_geography(self):
        data = self.status()
        self.assertEqual(len(LINES), 378)
        self.assertEqual(len(data["articles"]), 19)
        self.assertEqual(
            sum(a["date"].startswith("2026") for a in data["articles"]), 10
        )
        self.assertEqual(len(data["rows"]), 12)
        for a in data["articles"]:
            self.assertTrue(a["source"].startswith("https://"))
            if "line" in a:
                self.assertLessEqual(a["gap"], 1500)
                self.assertLess(projection(LINES[a["line"]]["coords"], a["site"])[0], 1)
        for k, line in LINES.items():
            self.assertGreater(line["length"], 0)
            self.assertTrue(k.startswith("BLR-"))
            for lat, lng in line["coords"]:
                self.assertTrue(12.8 < lat < 13.2 and 77.4 < lng < 77.8)

    def test_priority_breakdown(self):
        rows = self.status()["rows"]
        self.assertEqual((rows[0]["line"], rows[0]["score"]), ("BLR-148", 95))
        self.assertEqual(
            [r["score"] for r in rows], sorted([r["score"] for r in rows], reverse=True)
        )
        for r in rows:
            self.assertEqual(sum(r["parts"].values()), r["score"])
            self.assertNotEqual(r["level"], "Emergency")
            self.assertIsNone(r["rate"])

    def test_field_work(self):
        post = lambda d: self.c.post("/api/city/jobs", json=d)
        self.assertEqual(post(self.report).status_code, 201)
        self.assertEqual(post(self.report).status_code, 409)
        key = post(dict(self.report, line="BLR-201", rate=22)).json["id"]
        r = self.status()["rows"][0]
        self.assertEqual((r["level"], r["id"]), ("Emergency", key))
        self.assertEqual(self.c.get("/api/orders").json, [])
        path = "/api/city/jobs/" + str(key)
        self.assertEqual(self.c.patch(path, json={"status": "Closed"}).status_code, 400)
        self.assertEqual(
            self.c.patch(
                path, json={"status": "Closed", "notes": "Field verification"}
            ).status_code,
            200,
        )
        self.assertEqual(
            create_app(self.db).test_client().get("/api/city").json["rows"][0]["line"],
            "BLR-029",
        )

    def test_research_separate(self):
        origin = self.status()["rows"][0]["origin"]
        r = self.c.post("/api/city/jobs", json={"origin": origin, "crew": "A"})
        self.assertEqual(r.status_code, 201)
        self.assertEqual(len(self.status()["rows"]), 12)
        self.assertEqual(
            self.c.patch(
                "/api/city/jobs/" + str(r.json["id"]),
                json={"status": "Open", "rate": 22},
            ).status_code,
            400,
        )
        self.assertEqual(
            self.c.post("/api/city/jobs", json={"origin": origin}).status_code, 409
        )

    def test_no_invented_pipe(self):
        for invalid in [
            {"line": "p158"},
            {"site": [1, 2]},
            {"line": "BLR-999"},
            {"rate": -2},
            {"condition": "Unknown"},
            {"site": [True, "x"]},
            {"score": 99},
        ]:
            self.assertEqual(
                self.c.post(
                    "/api/city/jobs", json=dict(self.report, **invalid)
                ).status_code,
                400,
            )
        self.assertEqual(
            self.c.post("/api/city/jobs", json={"origin": 4}).status_code, 400
        )

    def test_views_export(self):
        for page in ["/", "/map", "/priorities", "/reports", "/benchmark"]:
            with self.c.get(page) as response:
                self.assertEqual(response.status_code, 200)
        raw = self.c.get("/api/city/export.csv?year=2026").data.decode("utf-8-sig")
        self.assertEqual(len(list(csv.reader(io.StringIO(raw)))), 9)
