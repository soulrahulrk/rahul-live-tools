"""Regression cases and boundary checks for the live workflows."""

import io
import json
import os
import unittest
from unittest.mock import patch

from core.analysis import sms, ipl, demand, jobs, leads
from core.store import Conflict, PAGE_SIZE, work


class AnalysisReview(unittest.TestCase):
    def test_sms_does_not_score_unfamiliar_text(self):
        for text in (
            "free",
            "नमस्ते आपका free",
            "free free free",
            "zz1 zz2 zz3 zz4 zz5 zz6 zz7 cash free",
        ):
            result = sms({"message": text})
            self.assertIsNone(result["score"])
            self.assertFalse(result["signals"])

    def test_date_csv(self):
        counts = "date,count\n" + "\n".join(f"2024-02-{i:02},4" for i in range(1, 29))
        result = demand({"counts": counts})
        self.assertEqual(result["date"], "2024-02-29")
        self.assertEqual(result["recent_error_range"], [4, 4])
        self.assertEqual(result["backtest"][0]["day"], "2024-02-15")
        self.assertEqual(result["backtest"][-1]["day"], "2024-02-28")
        self.assertIsNone(demand({"counts": "4 " * 27})["recent_error_range"])
        for bad in ("2024-02-29", "2024-02-27", "2024-02-30"):
            with self.assertRaises(ValueError):
                demand({"counts": counts.replace("2024-02-28", bad)})

    def test_no_future_counts_in_backtest(self):
        def last(value):
            return demand({"counts": "3 " * 27 + str(value)})["backtest"][-1]

        self.assertAlmostEqual(last(9000)["model"], last(1)["model"])

    def test_ipl_ranges(self):
        sample = ipl({"over": 10, "runs": 85, "wickets": 3})
        self.assertEqual(sample["historical_range"], [147, 205])
        self.assertEqual(sample["reference_states"], 216)
        self.assertTrue(ipl({"over": 5, "runs": 300, "wickets": 9})["outside_history"])
        for over in range(5, 20):
            result = ipl({"over": over, "runs": 8 * over, "wickets": 4})
            lower, upper = result["historical_range"]
            self.assertLessEqual(8 * over, lower)
            self.assertLessEqual(lower, result["projected"])
            self.assertLessEqual(result["projected"], upper)

    def test_aliases_and_language_boundaries(self):
        result = jobs(
            {
                "skills": "C, Java, JS, JavaScript, Node.js, ML, C#",
                "description": "C++ with JavaScript, NodeJS, machine-learning and C sharp",
            }
        )
        self.assertEqual(result["missing"], ["c", "java"])
        self.assertEqual(result["coverage"], 67)
        self.assertEqual(result["evidence"]["js"], "javascript")
        self.assertEqual(result["evidence"]["ml"], "machine-learning")

    def test_date_and_order_ids_are_not_phones(self):
        cleaned = leads({"csv": "Name,Date,Order ID\nA,2026-01-22,5234798080"})
        self.assertNotIn("phone", cleaned["mapping"])
        self.assertEqual(cleaned["records"], [])
        self.assertEqual(len(cleaned["rejected"]), 1)

    def test_tsv_trailing_cell_and_quotes(self):
        for raw in [
            '"Surname, given, initial";Mail;City\nA;a@example.org;',
            "Name\tMail\tCity\nA\ta@example.org\t",
        ]:
            self.assertEqual(
                leads({"csv": raw})["records"][0]["email"], "a@example.org"
            )
        with self.assertRaises(ValueError):
            leads({"csv": "Email,email\nx,y"})

    def test_cleanup_reports_dropped_fields(self):
        result = leads(
            {"csv": "Mail,Phone\na@example.org,2024-02-20\nA@example.org,\n,z"}
        )
        self.assertEqual(result["records"][0]["phone"], "")
        self.assertIn("Invalid phone", result["issues"][0]["detail"])
        self.assertEqual(result["issues"][1], dict(row=3, detail="Matches record 2"))


@patch.dict(
    os.environ, SUPABASE_URL="https://example.invalid", SUPABASE_PUBLISHABLE_KEY="test"
)
class QueueReview(unittest.TestCase):
    def setUp(self):
        self.token = "a" * 64
        self.row = dict(
            id="10000000-0000-0000-0000-000000000001",
            updated_at="2026-10-01T08:14:32.456+00:00",
        )

    @patch("core.store.urlopen")
    def test_lost_response_retries_only_reads(self, remote):
        remote.side_effect = [
            ConnectionResetError(),
            io.BytesIO(b"[]"),
            ConnectionResetError(),
        ]
        self.assertEqual(
            work(dict(app="jobs", action="list"), self.token), {"items": []}
        )
        with self.assertRaises(RuntimeError):
            work(dict(app="jobs", action="create", title="test"), self.token)
        self.assertEqual(remote.call_count, 3)

    @patch("core.store.urlopen")
    def test_page_cursor_and_tied_timestamps(self, remote):
        remote.side_effect = [
            io.BytesIO(json.dumps([self.row] * (PAGE_SIZE + 1)).encode()),
            io.BytesIO(b"[]"),
        ]
        data = dict(app="jobs", action="list")
        result = work(data, self.token)
        self.assertEqual(len(result["items"]), PAGE_SIZE)
        work(dict(data, cursor=result["next_cursor"]), self.token)
        url = remote.call_args.args[0].full_url
        self.assertIn("updated_at.desc,id.desc", url)
        self.assertIn("id.lt." + self.row["id"], url)
        self.assertIn("%2B00%3A00", url)

    @patch("core.store.urlopen")
    def test_restore_rejects_entire_bad_batch(self, remote):
        for records in (
            [],
            [{"title": "ok"}, {"title": "   "}],
            [{"title": "ok"}] * 26,
            [{"title": "test", "state": "Applied"}],
        ):
            with self.assertRaises(ValueError):
                work(dict(app="deskly", action="restore", records=records), self.token)
        remote.assert_not_called()

    @patch("core.store.urlopen")
    def test_restore_inserts_only_editable_fields(self, remote):
        remote.return_value = io.BytesIO(b'[{"revision":1}]')
        item = dict(self.row, app="jobs", revision=2, owner_key="ignore", title="Test")
        work(dict(app="deskly", action="restore", records=[item]), self.token)
        payload = json.loads(remote.call_args.args[0].data)
        self.assertEqual(
            payload,
            [
                dict(
                    title="Test",
                    app="deskly",
                    state="Open",
                    priority="Medium",
                    notes="",
                )
            ],
        )

    @patch("core.store.urlopen")
    def test_invalid_id_and_stale_edit(self, remote):
        data = dict(app="deskly", title="Item", action="update", revision=2)
        with self.assertRaises(ValueError):
            work(dict(data, id="-" * 36), self.token)
        remote.assert_not_called()
        remote.return_value = io.BytesIO(b"[]")
        with self.assertRaises(Conflict):
            work(dict(data, id=self.row["id"]), self.token)
        self.assertIn("revision=eq.2", remote.call_args.args[0].full_url)
