"""Bounded, read-only issue comparison. No client URL is fetched by this service."""

import re
from datetime import datetime, timezone

from core.analysis import field, load
from core.ranking import FEATURES, Index, Report, predict, words, fuse


def parsed(row):
    if not isinstance(row, dict):
        raise ValueError("Every issue must be an object.")
    key = row.get("number")
    if type(key) is not int or not 0 < key <= 2**31 - 1:
        raise ValueError("Each issue needs a positive integer number.")
    try:
        stamp = datetime.fromisoformat(field(row, "created_at", 40))
        if stamp.tzinfo is None:
            raise ValueError
        stamp = stamp.astimezone(timezone.utc)
    except (ValueError, OverflowError):
        raise ValueError("Use ISO creation times with a time zone.") from None
    doc = Report(key, field(row, "title", 260), field(row, "body", 1800, False))
    return doc, stamp


def compare(data):
    repo = field(data, "repo", 142)
    if not re.fullmatch(
        r"[a-zA-Z0-9][a-zA-Z0-9-]{0,38}/[a-zA-Z0-9_.-]{1,100}", repo
    ) or repo.split("/")[1] in (".", ".."):
        raise ValueError("Use owner/repository.")
    query, cutoff = parsed(data.get("issue"))
    if not query.tokens:
        raise ValueError(
            "Add more detail about the symptom in the issue title or body."
        )
    rows = data.get("candidates")
    if not isinstance(rows, list) or not 1 <= len(rows) <= 500:
        raise ValueError("Provide between 1 and 500 candidate issues.")
    index = Index()
    meta = {}
    for row in rows:
        if isinstance(row, dict) and "pull_request" in row:
            continue
        doc, when = parsed(row)
        if when >= cutoff or doc.key == query.key:
            continue
        index.add(doc)
        meta[doc.key] = (
            when.date().isoformat(),
            "closed"
            if row.get("state") == "closed"
            else "open"
            if row.get("state") == "open"
            else "unknown",
        )
    candidates, bm25, _, idf = index.retrieve(query)
    model = load("radar")
    if model["features"] != list(FEATURES):
        raise RuntimeError("Feature version mismatch")
    ranked = sorted(
        ((predict(v, model), k) for k, v in candidates), key=lambda row: -row[0]
    )
    combined = {key: i for i, key in enumerate(fuse([k for _, k in ranked], bm25), 1)}
    matches = []
    ranks = {k: (i, score) for i, (score, k) in enumerate(ranked, 1)}
    for position, (key, doc) in enumerate(index.docs.items(), 1):
        rank, score = ranks.get(key, (None, None))
        common = doc.tokens.keys() & query.tokens.keys()
        terms = sorted(
            common,
            key=lambda t: (-(t in query.head and t in doc.head), -idf.get(t, 0), t),
        )
        signals = sorted(doc.signatures & query.signatures)
        lines = [
            line.strip()[:300]
            for line in doc.body.splitlines()
            if len(line.strip()) >= 8
        ]

        def overlap(line, common=common):
            return sum(idf.get(t, 0.1) for t in common.intersection(words(line)))

        evidence = max(lines, key=overlap, default="")
        date, state = meta[key]
        matches.append(
            dict(
                number=key,
                title=doc.title,
                date=date,
                state=state,
                url=f"https://github.com/{repo}/issues/{key}",
                shared=terms[:8],
                signatures=signals[:4],
                snippet=evidence if overlap(evidence) > 0 else "",
                missing=sorted(query.head - doc.tokens.keys())[:6],
                bm25_rank=bm25.index(key) + 1 if key in bm25 else None,
                model_rank=rank,
                fusion_rank=combined.get(key),
                source_order=position,
                rank_score=round(score, 6) if score is not None else None,
            )
        )
    return dict(
        repo=repo,
        number=query.key,
        checked=len(index.docs),
        ignored=len(rows) - len(index.docs),
        pool=len(candidates),
        matches=matches,
        model="gbdt-v1",
    )
