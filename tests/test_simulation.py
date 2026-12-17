import unittest
from simulation import train, simulate, SCENARIOS


class SimulationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model, cls.metrics = train()

    def test_localisation(self):
        for scenario, injections in SCENARIOS.items():
            rows = simulate(self.model, scenario)
            expected = set(injections) if scenario != "offline" else set()
            self.assertEqual({r["id"] for r in rows if r["alert"]}, expected)
            for r in rows:
                if r["alert"]:
                    self.assertEqual(r["score"], r["volume"] + r["severity"] + r["impact"])
                    self.assertLessEqual(r["score"], 100)
                    self.assertAlmostEqual(r["rate"], 60 * injections[r["id"]], delta=180)

    def test_gap(self):
        row = simulate(self.model, "offline")[1]
        self.assertFalse(row["available"])
        self.assertIsNone(row["readings"][-1][1])

    def test_invalid(self):
        with self.assertRaises(ValueError):
            simulate(self.model, "other")

    def test_held_out(self):
        self.assertEqual(self.metrics["events"], 1000)
        self.assertGreater(self.metrics["recall"], .8)
        self.assertLess(self.metrics["peakFalse"], .05 * self.metrics["peak"])
