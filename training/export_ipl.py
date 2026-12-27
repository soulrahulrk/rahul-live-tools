"""Run with the trusted IPL training environment. Verify parity before publishing."""

import json, hashlib, sys
from pathlib import Path
import joblib
import pandas as pd
import numpy as np

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]).resolve()
sys.path[:0] = [str(root), str(source)]
from core.innings import estimate

models = {"version": "3e8ef3c"}
frame = pd.read_csv(source / "models/state_holdout.csv")
assert len(frame) == 7452
for key, digest in [
    ("score", "742f677f9b04c25301062f53235bbf548301d01b050e627cc2eb8f2c9a01b573"),
    ("win", "864d3142df673613ad3a021caafc8bf468131617d88f463b51bfb6ae2e13e75a"),
]:
    path = source / "models" / (key + "_model.pkl")
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError("Unexpected model hash")
    adapter = joblib.load(path)
    if key == "score":
        score = adapter.predict(frame)
    else:
        win = adapter.predict_proba(frame)[:, 1]
    model = adapter.model
    trees = []
    for (tree,) in model._predictors:
        trees.append(
            [
                [-1, float(n["value"])]
                if n["is_leaf"]
                else [
                    int(n["feature_idx"]),
                    float(n["num_threshold"]),
                    int(n["left"]),
                    int(n["right"]),
                ]
                for n in tree.nodes
            ]
        )
    models[key] = dict(
        base=float(model._baseline_prediction.item()), trees=trees, sha256=digest
    )

encoded = json.dumps(models, separators=(",", ":"), allow_nan=False)
models = json.loads(encoded)
for i, row in enumerate(frame.itertuples()):
    over, ball = divmod(120 - row.balls_left, 6)
    result = estimate(
        dict(
            innings=row.innings,
            runs=row.runs,
            wickets=row.wickets,
            over=over,
            ball=ball,
            first_innings_total=row.target - 1,
        ),
        models,
    )
    np.testing.assert_allclose(
        [result["expected_total"], result["win_probability"]],
        [score[i], win[i]],
        rtol=0,
        atol=1e-10,
    )
    if i in [7283, 7435]:
        print(result)
print("Verified both models on", len(frame), "states")
(root / "models/ipl_state.json").write_text(encoded + "\n", encoding="utf8")
