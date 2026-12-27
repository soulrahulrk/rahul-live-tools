"""Train a reranker and replay searches against strictly earlier reports."""

import csv
import io
import hashlib
import json
import os
import platform
import re
import sys
import zipfile
from collections import defaultdict
from itertools import groupby
from pathlib import Path
import numpy as np
import sklearn
from sklearn.ensemble import GradientBoostingClassifier

sys.path.insert(0, str(Path.cwd()))
try:
    from core.ranking import Index, Report, FEATURES, predict
except ImportError:
    from ranking import Index, Report, FEATURES, predict

csv.field_size_limit(10_000_000)
data = Path(os.getenv("DATA_DIR", "data"))
out = Path("models")
out.mkdir(exist_ok=True)
audit = {
    "python": platform.python_version(),
    "numpy": np.__version__,
    "sklearn": sklearn.__version__,
    "sources": {},
    "splits": {},
}


def replay(project):
    base = project + "_bugs"
    source = data / (base + ".csv.zip")
    links = data / (base + "-combined.csv")
    for f in (source, links):
        audit["sources"][f.name] = hashlib.sha256(f.read_bytes()).hexdigest()
    with zipfile.ZipFile(source) as archive, archive.open(base + ".csv") as stream:
        docs = {
            int(r["Issue id"]): r
            for r in csv.DictReader(io.TextIOWrapper(stream, encoding="utf8"))
            if r["Issue id"].strip().isdigit()
        }
    targets = defaultdict(set)
    firefox = project == "Firefox"
    with links.open(encoding="utf8") as stream:
        for a, ids in list(csv.reader(stream))[1:]:
            if not a.strip().isdigit():
                continue
            for b in re.findall(r"\d+", ids):
                q, d = (int(a), int(b)) if firefox else (int(b), int(a))
                if (
                    q not in docs
                    or d not in docs
                    or docs[q]["Created"] <= docs[d]["Created"]
                ):
                    continue
                if firefox and docs[q]["Resolution"] != "DUPLICATE":
                    continue
                targets[q].add(d)
    audit[project] = dict(reports=len(docs), queries=len(targets))
    print(project, audit[project], flush=True)
    index = Index()
    groups = defaultdict(list)
    date = lambda k: docs[k]["Created"]
    for stamp, keys in groupby(sorted(docs, key=date), key=date):
        batch = [Report(k, docs[k]["Summary"], docs[k]["Description"]) for k in keys]
        for q in batch:
            if q.key not in targets:
                continue
            part = (
                "transfer"
                if not firefox
                else "test"
                if stamp[:4] >= "2024"
                else "validation"
                if stamp[:4] == "2023"
                else "train"
            )
            rows, baseline, title, _ = index.retrieve(q)
            groups[part].append(
                (targets[q.key], rows, baseline, title, len(index.docs))
            )
        for q in batch:
            index.add(q)
    return groups


def export(estimator):
    prior = np.log(estimator.init_.class_prior_[1] / estimator.init_.class_prior_[0])
    trees = []
    for est in estimator.estimators_[:, 0]:
        t = est.tree_
        trees.append(
            [
                [-1, float(t.value[i, 0, 0]) * estimator.learning_rate]
                if t.children_left[i] == -1
                else [
                    int(t.feature[i]),
                    float(t.threshold[i]),
                    int(t.children_left[i]),
                    int(t.children_right[i]),
                ]
                for i in range(t.node_count)
            ]
        )
    return dict(features=FEATURES, prior=float(prior), trees=trees)


def measure(cases, model):
    methods = defaultdict(list)
    pool_hits = 0
    for truth, rows, baseline, titles, n in cases:
        ranked = [k for k, v in sorted(rows, key=lambda row: -predict(row[1], model))]
        pool_hits += bool(truth.intersection(ranked))
        for name, ids in (("title", titles), ("bm25", baseline), ("reranker", ranked)):
            rank = next((i for i, k in enumerate(ids, 1) if k in truth), 0)
            methods[name].append(rank)
    result = dict(
        queries=len(cases),
        median_index_size=int(np.median([r[-1] for r in cases])),
        retrieved=pool_hits,
    )
    for name, ranks in methods.items():
        result[name] = {
            f"hit_at_{k}": sum(0 < r <= k for r in ranks) for k in (1, 5, 10)
        }
        result[name]["mrr_at_10"] = round(
            sum(1 / r if 0 < r <= 10 else 0 for r in ranks) / len(ranks), 5
        )
    return result


groups = replay("Firefox")
groups.update(replay("vscode"))
examples = [
    (v, int(k in truth)) for truth, rows, *_ in groups["train"] for k, v in rows
]
X, y = map(np.asarray, zip(*examples))
audit["examples"] = len(y)
audit["positives"] = int(y.sum())
estimator = GradientBoostingClassifier(
    n_estimators=95,
    learning_rate=0.06,
    max_depth=3,
    min_samples_leaf=18,
    random_state=42,
).fit(X, y)
model = export(estimator)
probe = X[::17]
expected = estimator.predict_proba(probe)[:, 1]
actual = np.array([predict(row, model) for row in probe])
audit["export_max_delta"] = float(np.max(np.abs(expected - actual)))
assert audit["export_max_delta"] < 1e-6
for part in ("validation", "test", "transfer"):
    audit["splits"][part] = measure(groups[part], model)
    print(part, audit["splits"][part], flush=True)
audit["train_queries"] = len(groups["train"])
audit["importance"] = {
    k: round(float(v), 6) for k, v in zip(FEATURES, estimator.feature_importances_)
}
for name, obj in (("radar", model), ("radar_metrics", audit)):
    (out / (name + ".json")).write_text(
        json.dumps(obj, indent=2 if name.endswith("metrics") else None, allow_nan=False)
        + "\n"
    )
with zipfile.ZipFile("radar.zip", "w", zipfile.ZIP_DEFLATED) as bundle:
    for name in ("radar", "radar_metrics"):
        bundle.write(out / (name + ".json"))
