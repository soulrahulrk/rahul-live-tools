import unittest

from core.analysis import load
from core.radar import compare
from core.ranking import FEATURES, Index, Report, predict, words
from triage import replay


def issue(key, title="Editor hangs on paste", day=1):
    return dict(
        number=key, title=title, body="", created_at=f"2025-04-{day:02d}T10:00:00Z"
    )


def payload(*items):
    return dict(repo="example/editor", issue=issue(7, day=5), candidates=list(items))


class Retrieval(unittest.TestCase):
    def test_cutoff_self_prs_and_equal_time(self):
        data = payload(
            issue(2),
            issue(7),
            issue(3, day=5),
            issue(9, day=6),
            dict(issue(6), pull_request={}),
        )
        result = compare(data)
        self.assertEqual((result["checked"], result["ignored"]), (1, 4))
        self.assertEqual(
            result["matches"][0]["url"], "https://github.com/example/editor/issues/2"
        )
        self.assertEqual(result["matches"][0]["model_rank"], 1)

    def test_timezones(self):
        row = dict(issue(3), created_at="2025-04-05T15:30:00+05:30")
        self.assertEqual(compare(payload(row))["checked"], 0)
        with self.assertRaises(ValueError):
            compare(payload(dict(row, created_at="2025-04-05")))

    def test_unranked_is_still_reviewable(self):
        row = compare(payload(issue(1, "Navigation bar disappears")))["matches"][0]
        self.assertIsNone(row["model_rank"])
        self.assertIsNone(row["rank_score"])
        self.assertEqual(row["shared"], [])

    def test_untrusted_fields(self):
        for repo in ["u/..", "owner/name/a", "https://example.org", "u/p?query"]:
            with self.assertRaises(ValueError):
                compare(dict(payload(issue(1)), repo=repo))
        for bad in [
            None,
            dict(issue(2), number=True),
            issue(-4),
            dict(issue(3), body=123),
        ]:
            with self.assertRaises(ValueError):
                compare(payload(bad))
        for cases in [[], [issue(2), issue(2)], [issue(i + 1) for i in range(501)]]:
            with self.assertRaises(ValueError):
                compare(payload(*cases))

    def test_no_url_or_comment_leakage_into_search(self):
        self.assertEqual(
            words("Issue #99 <!-- placeholder --> https://test.dev/secret Crash"),
            ["crash"],
        )

    def test_duplicate_signature_and_features(self):
        db = Index()
        db.add(Report(1, "Parser TypeError on import"))
        q = Report(2, "Import TypeError")
        rows, *_ = db.retrieve(q)
        model = load("radar")
        self.assertEqual(model["features"], list(FEATURES))
        self.assertEqual(len(rows[0][1]), len(FEATURES))
        self.assertEqual(rows[0][1][FEATURES.index("shared_signatures")], 1)
        self.assertTrue(0 <= predict(rows[0][1], model) <= 1)

    def test_batch_reorders_and_excludes_same_timestamp(self):
        rows = list(replay([issue(4, day=2), issue(1), issue(2)], 5))
        self.assertEqual([r[:2] for r in rows], [(1, 0), (2, 0), (4, 2), (4, 2)])
        self.assertEqual({r[3] for r in rows[2:]}, {1, 2})
        with self.assertRaises(ValueError):
            list(replay([issue(1), issue(1)], 5))

    def test_frozen_benchmark(self):
        data = load("radar_metrics")
        self.assertEqual(len(load("radar")["trees"]), 95)
        self.assertLess(data["export_max_delta"], 1e-6)
        self.assertEqual(
            data["Firefox"]["queries"],
            data["train_queries"]
            + sum(data["splits"][s]["queries"] for s in ("validation", "test")),
        )
        for case in data["splits"].values():
            self.assertLessEqual(case["reranker"]["hit_at_10"], case["retrieved"])
            self.assertLessEqual(case["retrieved"], case["queries"])
