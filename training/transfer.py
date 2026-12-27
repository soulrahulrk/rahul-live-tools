"""Locked external archive replay. Run from repository root or Colab /content."""

import csv, hashlib, json, os, re, sys
from collections import defaultdict
from itertools import groupby
from pathlib import Path
from urllib.request import urlopen

sys.path.insert(0, str(Path.cwd()))
try:
    from core.ranking import Index, Report, predict, fuse
except ModuleNotFoundError:
    from ranking import Index, Report, predict, fuse

base = "https://raw.githubusercontent.com/av9ash/gitbugs/eadf2d6794990a1aaa26d0ae15391f29f8969301/thunderbird/"
root = Path(os.getenv("DATA_DIR", "data"))
root.mkdir(exist_ok=True)
sources = {
    "Thunderbird_bugs.csv": "bc76f68f69d8d6a9923b4f66fae11a8c333c43e8c7f708dbb6b70a052ad5f0d4",
    "Thunderbird_bugs-combined.csv": "c3e51fd01fa5866d1b9402a19aae3d1d7a0f38cb2f6cd915415cf9e7dc46dd91",
}
for name, digest in sources.items():
    p = root / name
    raw = p.read_bytes() if p.exists() else urlopen(base + name, timeout=90).read()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError(name)
    if not p.exists():
        p.write_bytes(raw)
model_bytes = Path(os.getenv("MODEL", "models/radar.json")).read_bytes()
model = json.loads(model_bytes)
csv.field_size_limit(10000000)
with (root / "Thunderbird_bugs.csv").open(encoding="utf8") as f:
    docs = {int(r["Issue id"]): r for r in csv.DictReader(f) if r["Issue id"].isdigit()}
links = defaultdict(set)
with (root / "Thunderbird_bugs-combined.csv").open(encoding="utf8") as f:
    for a, b in list(csv.reader(f))[1:]:
        if (
            not a.isdigit()
            or int(a) not in docs
            or docs[int(a)]["Resolution"] != "DUPLICATE"
        ):
            continue
        links[int(a)].update(map(int, re.findall(r"\d+", b)))
index = Index()
methods = defaultdict(list)
counts = defaultdict(int)
manifest = []


def date(k):
    return docs[k]["Created"]


for stamp, keys in groupby(sorted(docs, key=date), key=date):
    batch = [Report(k, docs[k]["Summary"], docs[k]["Description"]) for k in keys]
    for q in batch:
        if q.key not in links:
            continue
        truth = links[q.key].intersection(index.docs.keys())
        if not truth:
            counts["no_earlier_link_in_archive"] += 1
            continue
        features, bm, _, _ = index.retrieve(q)
        learned = [
            k for k, v in sorted(features, key=lambda pair: -predict(pair[1], model))
        ]
        ranks = {}
        for name, items in (
            ("bm25", bm),
            ("learned", learned),
            ("fusion", fuse(learned, bm)),
        ):
            pos = next((i for i, k in enumerate(items, 1) if k in truth), 0)
            methods[name].append(pos)
            ranks[name] = pos
        counts[
            "retrieval_miss"
            if not ranks["learned"]
            else "below_top10"
            if ranks["learned"] > 10
            else "top10"
        ] += 1
        manifest.append([q.key, sorted(truth), ranks])
    for d in batch:
        index.add(d)
results = dict(
    sources=sources,
    model_sha256=hashlib.sha256(model_bytes).hexdigest(),
    reports=len(docs),
    eligible=len(manifest),
    learned_breakdown=dict(counts),
    methods={},
)
for name, rr in methods.items():
    results["methods"][name] = {
        **{f"hits_at_{k}": sum(0 < r <= k for r in rr) for k in (1, 5, 10)},
        "mrr10": round(sum(1 / r for r in rr if 0 < r <= 10) / len(rr), 5),
    }
print(json.dumps(results))
(root / "transfer.json").write_text(json.dumps(results, indent=2) + "\n")
(root / "transfer-errors.json").write_text(json.dumps(manifest))
