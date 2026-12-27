import unittest
from core.analysis import ipl, jobs
from core.ranking import fuse


class Extensions(unittest.TestCase):
    def test_fusion_stable_and_unranked(self):
        self.assertEqual(fuse([2, 1, 3], [1, 2]), [2, 1, 3])
        self.assertEqual(fuse([], []), [])

    def test_first_innings_replays_same_model(self):
        data = dict(innings=1, over=10, ball=1, runs=80, wickets=2)
        result = ipl(data)
        scenario = result["scenarios"][2]
        replay = ipl(dict(data, over=11, runs=88, wickets=3))
        self.assertEqual(scenario["win_probability"], replay["win_probability"])
        self.assertEqual(scenario["projected"], replay["projected"])

    def test_exclude_terminal_states(self):
        chase = dict(innings=2, over=18, runs=95, wickets=9, first_innings_total=100)
        self.assertEqual(len(ipl(chase)["scenarios"]), 1)
        self.assertEqual(ipl(dict(chase, over=19))["scenarios"], [])

    def test_preserve_context(self):
        result = jobs(
            dict(description="Python is optional. C++ required.", skills="C,Python,C++")
        )
        self.assertIn("optional", result["excerpts"]["python"])
        self.assertNotIn("c", result["excerpts"])
