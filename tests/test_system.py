"""Integration checks use original sensor extracts and an isolated operations database."""

import csv
import io
import tempfile
import unittest
from pathlib import Path

from app import create_app
from core import CHANNELS, LABELS, RAW, SENSORS
from storage import stamp
from topology import GRAPH, PATHS, investigate

LAST = 1546300500
EVENT = 1539547500


class System(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.db = Path(cls.temp.name) / "test.sqlite"
        cls.api = create_app(cls.db).test_client()

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def get(self, path):
        response = self.api.get("/api/" + path)
        self.assertEqual(response.status_code, 200, response.data[:120])
        return response.json

    def read(self, t=LAST, feed=0, mode="ai"):
        return self.get(f"snapshot?t={t}&feed={feed}&mode={mode}")

    def export(self, t=EVENT, count=24):
        r = self.api.get(f"/api/clean.csv?t={t}&count={count}")
        return list(csv.DictReader(io.StringIO(r.data.decode())))

    def send(self, name, rows):
        return self.api.post("/api/ingest", json={"name": name, "rows": rows})

    def test_complete_network(self):
        g = self.get("graph")
        self.assertEqual(len(g["nodes"]), 785)
        pipes = [v for v in g["links"].values() if v["kind"] == "pipe"]
        self.assertEqual(len(pipes), 905)
        self.assertEqual(len(g["links"]), 909)
        self.assertEqual(len([n for n in g["nodes"].values() if n["sensor"]]), 33)
        for asset, edge in g["links"].items():
            for end in ["a", "b"]:
                node = g["nodes"][edge[end]]
                self.assertIn(asset, node["links"])
                self.assertIn("x", node)
                self.assertIn("y", node)
        self.assertEqual(
            {k for k, v in g["links"].items() if v["labelled"]}, set(LABELS)
        )

    def test_clean_archive(self):
        s = self.get("sources")[0]
        self.assertEqual(s["count"], 105120)
        self.assertEqual(s["last"] - s["first"], 300 * 105119)
        r = self.read(s["first"], mode="recorded")
        self.assertEqual(r["history"]["flow"], [161.7])
        self.assertEqual(r["signals"]["T1"], 3.5)
        self.assertEqual(r["pressure"]["n1"]["value"], 28.92)
        self.assertEqual(r["items"], [])
        self.assertEqual(self.read(LAST, mode="recorded")["loss"], 24.16)

    def test_recorded_link_identity(self):
        with (RAW / "2018_Leakages.csv").open() as file:
            reader = csv.DictReader(file, delimiter=";")
            wanted = {stamp(t): t for t in (EVENT, LAST, 1540524900, 1514764800)}
            for row in reader:
                if row["Timestamp"] in wanted:
                    t = wanted.pop(row["Timestamp"])
                    expected = {
                        k: float(row[k].replace(",", "."))
                        for k in LABELS
                        if float(row[k].replace(",", ".")) > 0
                    }
                    r = self.read(t, mode="recorded")
                    self.assertEqual(
                        {i["asset"]: i["rate"] for i in r["items"]}, expected
                    )
                    self.assertAlmostEqual(sum(expected.values()), r["loss"])
            self.assertFalse(wanted)

    def test_paths_contiguous(self):
        for start, end, path, length in PATHS:
            u = start
            for key in path:
                edge = GRAPH["links"][key]
                self.assertEqual(edge["kind"], "pipe")
                self.assertIn(u, [edge["a"], edge["b"]])
                u = edge["a"] if u == edge["b"] else edge["b"]
            self.assertEqual(u, end)
        z = dict.fromkeys(SENSORS, 0.0)
        z["n31"] = 5
        self.assertIsNone(investigate(z))

    def test_detector_and_route(self):
        r = self.read(EVENT)
        self.assertGreater(r["loss"], 15)
        self.assertIsNotNone(r["path"])
        self.assertEqual(
            r["path"]["a"], max(SENSORS, key=lambda n: r["pressure"][n]["z"])
        )
        self.assertIsNone(self.read()["path"])
        self.assertFalse(set(LABELS) & set(r["history"]["traces"]))
        self.assertEqual(r["volume"], round(sum(r["history"]["loss"]) / 12, 2))
        self.assertEqual(len(r["history"]["t"]), 288)

    def test_append_and_model_consistency(self):
        rows = self.export()
        self.assertEqual(set(rows[0]), set(CHANNELS + ["Timestamp"]))
        one = self.send("North", rows[:-1])
        self.assertEqual(one.status_code, 201)
        sid = one.json["id"]
        end = self.send("North", [rows[-1]])
        self.assertEqual(end.status_code, 201)
        new = self.read(EVENT, sid)
        original = self.read(EVENT)
        self.assertEqual(new["loss"], original["loss"])
        self.assertEqual(new["pressure"], original["pressure"])
        self.assertEqual(new["path"], original["path"])
        self.assertEqual(new["items"][0]["minutes"], 120)
        self.assertEqual(self.get(f"events?feed={sid}&mode=ai")[0]["finish"], EVENT)
        self.assertEqual(
            self.api.get(
                f"/api/snapshot?t={EVENT}&feed={sid}&mode=recorded"
            ).status_code,
            400,
        )
        self.assertEqual(self.send("North", rows).status_code, 400)

    def test_decimal_and_sort(self):
        rows = self.export(count=3)[::-1]
        text = io.StringIO()
        w = csv.DictWriter(text, fieldnames=rows[0].keys(), delimiter=";")
        w.writeheader()
        for row in rows + [rows[0]]:
            w.writerow({k: v.replace(".", ",") for k, v in row.items()})
        r = self.api.post(
            "/api/ingest",
            data={
                "name": "Input CS",
                "file": (io.BytesIO(text.getvalue().encode()), "s.csv"),
            },
        )
        self.assertEqual(r.status_code, 201)
        self.assertEqual((r.json["inserted"], r.json["duplicate_rows"]), (3, 1))
        self.assertEqual(
            self.read(EVENT, r.json["id"])["signals"], self.read(EVENT)["signals"]
        )

    def test_invalid_rows_are_atomic(self):
        a, b, c = self.export(count=3)
        for rows in (
            [a, c],
            [b, dict(b, T1="3.8"), dict(b, T1="1.1")],
            [a, dict(b, T1="")],
            [dict(a, T1=-1)],
            [dict(a, n1="NaN")],
            [dict(a, p227=True)],
            [dict(a, Timestamp="not a date")],
            [dict(a, p158=1)],
            [],
        ):
            self.assertEqual(self.send("Invalid", rows).status_code, 400)
        self.assertNotIn("Invalid", [s["name"] for s in self.get("sources")])

    def test_order_lifecycle(self):
        data = {
            "feed": 0,
            "asset": "p158",
            "mode": "recorded",
            "t": EVENT,
            "notes": "Check branch",
        }
        result = self.api.post("/api/orders", json=data)
        self.assertEqual(result.status_code, 201)
        self.assertEqual(self.api.post("/api/orders", json=data).status_code, 409)
        key = result.json["id"]
        for state in ["In progress", "Closed"]:
            response = self.api.patch(
                f"/api/orders/{key}", json={"status": state, "notes": "Checked"}
            )
            self.assertEqual(response.status_code, 200)
        fresh = create_app(self.db).test_client().get("/api/orders").json
        self.assertEqual(fresh[0]["status"], "Closed")

    def test_bad_requests(self):
        for url in [
            "/api/snapshot?t=abc",
            "/api/snapshot?t=12",
            "/api/snapshot?t=1546300500&mode=undefined",
            "/api/clean.csv?count=50001&t=1546300500",
        ]:
            self.assertEqual(self.api.get(url).status_code, 400)
        self.assertEqual(
            self.api.post(
                "/api/ingest", json={}, headers={"Origin": "https://foreign.example"}
            ).status_code,
            403,
        )
        self.assertEqual(
            self.api.post("/api/orders", json={"asset": "unknown"}).status_code, 400
        )
        self.assertEqual(self.api.get("/api/nope").status_code, 404)


if __name__ == "__main__":
    unittest.main()
