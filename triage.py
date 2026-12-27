"""Local batch ranking for a single repository. No network access."""

import argparse
import csv
import json
import sys
from itertools import groupby
from pathlib import Path

from core.analysis import load
from core.radar import parsed
from core.ranking import Index, predict, fuse


def replay(records, limit):
    """Replay in creation order. Equal-time reports cannot retrieve one another."""
    if not isinstance(records, list):
        raise ValueError("Expected an array of issues from a single repository.")
    data = []
    seen = set()
    for row in records:
        if isinstance(row, dict) and "pull_request" in row:
            continue
        if isinstance(row, dict):
            row = dict(row)
            for name, size in (("title", 260), ("body", 1800)):
                if row.get(name) is None:
                    row[name] = ""
                if isinstance(row[name], str):
                    row[name] = row[name][:size]
        doc, stamp = parsed(row)
        if doc.key in seen:
            raise ValueError(f"Repeated issue number {doc.key}.")
        seen.add(doc.key)
        data.append((stamp, doc))
    data.sort(key=lambda pair: (pair[0], pair[1].key))
    model = load("radar")
    index = Index()
    for _, group in groupby(data, key=lambda pair: pair[0]):
        batch = [doc for _, doc in group]
        for q in batch:
            items, bm25, *_ = index.retrieve(q)
            order = [
                k for k, f in sorted(items, key=lambda pair: -predict(pair[1], model))
            ]
            first = bm25 if len(items) < 36 else fuse(order, bm25)
            if not first:
                yield (q.key, len(index.docs), 0, "", "", "", "")
            for key in first[:limit]:
                terms = " ".join(sorted(q.head & index.docs[key].head)[:8])
                yield (
                    q.key,
                    len(index.docs),
                    len(items),
                    key,
                    order.index(key) + 1,
                    bm25.index(key) + 1 if key in bm25 else "",
                    terms,
                )
        for doc in batch:
            index.add(doc)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="A GitHub issues JSON array")
    parser.add_argument("--limit", type=int, choices=range(1, 11), default=5)
    args = parser.parse_args()
    try:
        results = replay(json.loads(args.input.read_text("utf-8-sig")), args.limit)
        writer = csv.writer(sys.stdout, lineterminator="\n")
        writer.writerow(
            [
                "issue",
                "history",
                "pool",
                "candidate",
                "model_rank",
                "bm25_rank",
                "shared_title_terms",
            ]
        )
        writer.writerows(results)
    except (ValueError, OSError) as exc:
        parser.error(str(exc))
