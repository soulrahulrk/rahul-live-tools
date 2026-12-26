import unittest

from core.analysis import demand, ipl, jobs, leads, load, sms
from core.store import work


class Tools(unittest.TestCase):
    def test_sms(self):
        self.assertGreater(
            sms({"message": "Free prize! You win cash. Claim now by text!"})["score"],
            0.5,
        )
        self.assertLess(
            sms({"message": "I'll meet you at the library after class"})["score"], 0.5
        )
        self.assertIsNone(sms({"message": "🦉"})["score"])

    def test_demand(self):
        result = demand({"counts": "7 " * 28})
        self.assertEqual(result["forecast"], 7)
        self.assertEqual(result["backtest_days"], 14)
        self.assertEqual(result["mae"]["model"], 0)
        self.assertEqual(demand({"counts": "2 1 0 0 0 0 0 " * 5})["method"], "weekly")
        for raw in ("1 2 3", "1 " * 15 + "-3", "3,,4 " * 10):
            with self.assertRaises(ValueError):
                demand({"counts": raw})

    def test_over_state(self):
        for n in range(5, 20):
            result = ipl({"over": n, "runs": 126, "wickets": 4})
            self.assertGreaterEqual(result["projected"], 126)
            self.assertEqual(result["run_rate"], round(126 * 20 / n))
        for n in (4, 20, 5.1, "6", True):
            with self.assertRaises(ValueError):
                ipl({"over": n, "runs": 15, "wickets": 3})

    def test_skill_phrases(self):
        r = jobs(
            {
                "skills": "AI, Python,C++,C#,SQL,sql",
                "description": "Senior C++ / C# trainee at Mail. Python. 3+ years.",
            }
        )
        self.assertEqual(r["coverage"], 60)
        self.assertEqual(r["missing"], ["ai", "sql"])
        self.assertIn("Senior wording", r["signals"])
        self.assertIn("3+ years", r["experience"])

    def test_csv(self):
        r = leads(
            {
                "csv": 'First,Last,E-mail,Company\nM,Ali,a@example.org,"One,\nTwo"\nOther,X,A@example.org,B\nX,Y,,C\nx,y,z'
            }
        )
        self.assertEqual(r["records"][0]["name"], "M Ali")
        self.assertEqual(r["records"][0]["company"], "One,\nTwo")
        self.assertEqual(len(r["rejected"]), 3)
        self.assertEqual(r["rejected"][0]["reason"], "Duplicate contact")

    def test_csv_override(self):
        r = leads(
            {
                "csv": "person;tel\nA;(+91) 123 4567\nB;+91 555 222 6567",
                "mapping": {"name": "person"},
            }
        )
        self.assertEqual(r["records"][-1]["phone"], "+915552226567")
        self.assertEqual(r["records"][-1]["name"], "B")
        with self.assertRaises(ValueError):
            leads({"csv": "A,A\n1,2"})
        with self.assertRaises(ValueError):
            leads({"csv": "a,b\n" + "1,2\n" * 2001})

    def test_bad_request(self):
        for fn in [demand, sms, leads, jobs, ipl]:
            with self.assertRaises(ValueError):
                fn({})
        with self.assertRaises(ValueError):
            work(
                {
                    "app": "jobs",
                    "action": "create",
                    "title": "test",
                    "state": "Resolved",
                },
                "x",
            )
        with self.assertRaises(ValueError):
            work({"app": "deskly", "action": "delete", "id": "foo"}, "x")

    def test_saved_metrics(self):
        m = load("metrics")
        self.assertGreater(m["sms"]["model"]["f1"], m["sms"]["keywords"]["f1"])
        self.assertLess(m["ipl"]["model"]["mae"], m["ipl"]["run_rate"]["mae"])
        self.assertLess(m["demand"]["model"]["mae"], m["demand"]["last"]["mae"])


if __name__ == "__main__":
    unittest.main()
