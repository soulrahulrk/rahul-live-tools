"""The same feature extraction and retrieval code runs in Colab and Vercel."""

import heapq
import math
import re
from collections import Counter, defaultdict
from dataclasses import dataclass

STOP = frozenset(
    """
a about after all also an and any are as at be because been before bug bugs but by can cannot
could did does doesn't don't expected firefox for from get has have how i if in into is it its like
me my no of on or other please reproduce report results should so some steps than that the then
there these they this to up use user using version vscode was what when where which while will
with would you your actual issue behavior windows linux macos
""".split()
)
FEATURES = (
    "bm25",
    "title_jaccard",
    "title_overlap",
    "title_dice",
    "body_dice",
    "query_title_in_candidate",
    "candidate_title_in_query",
    "title_trigrams",
    "bigrams",
    "shared_terms",
    "shared_title",
    "shared_signatures",
    "same_title",
    "title_length_ratio",
    "term_coverage",
    "title_bm25",
)
POOL = 36


def words(text):
    text = re.sub(r"https?://\S+|#\d+|<!--.*?-->", " ", text.casefold(), flags=re.S)
    return [
        t
        for t in re.findall(r"[^\W_]{2,48}", text)
        if t not in STOP and not t.isnumeric()
    ]


def grams(seq, width):
    return {seq[i : i + width] for i in range(len(seq) - width + 1)}


def dice(a, b):
    return 2 * len(a & b) / max(1, len(a) + len(b))


@dataclass
class Report:
    key: int
    title: str
    body: str = ""

    def __post_init__(self):
        self.title = self.title.strip()[:260]
        self.body = self.body.strip()[:1800]
        a, b = words(self.title), words(self.body)[:155]
        self.head = set(a)
        self.text = set(b)
        self.tokens = Counter(b + 3 * a)
        self.size = sum(self.tokens.values())
        self.bigrams = grams(tuple(a + b), 2)
        self.trigrams = grams(" ".join(a), 3)
        self.signatures = {
            t
            for t in self.tokens
            if len(t) > 4
            and (
                any(c.isdigit() for c in t)
                or t.endswith(("error", "exception", "failure"))
            )
        }


def vector(q, d, score, tscore):
    common = q.head & d.head
    inter = q.tokens.keys() & d.tokens.keys()
    return [
        score,
        len(common) / max(1, len(q.head | d.head)),
        len(common) / max(1, min(len(q.head), len(d.head))),
        dice(q.head, d.head),
        dice(q.text, d.text),
        dice(q.head, d.tokens.keys()),
        dice(d.head, q.tokens.keys()),
        dice(q.trigrams, d.trigrams),
        dice(q.bigrams, d.bigrams),
        len(inter),
        len(common),
        len(q.signatures & d.signatures),
        int(q.title.casefold() == d.title.casefold()),
        min(len(q.head), len(d.head)) / max(1, len(q.head), len(d.head)),
        len(inter) / max(1, len(q.tokens)),
        tscore,
    ]


class Index:
    def __init__(self):
        self.docs = {}
        self.postings = defaultdict(list)
        self.total = 0

    def add(self, d):
        if d.key in self.docs:
            raise ValueError("Issue numbers must be unique.")
        self.docs[d.key] = d
        self.total += d.size
        for term, freq in d.tokens.items():
            self.postings[term].append((d.key, freq, d.size, term in d.head))

    def retrieve(self, q):
        n = len(self.docs)
        avg = max(1, self.total / max(n, 1))
        scores = defaultdict(float)
        titles = defaultdict(float)
        idf = {}
        # Ignore exceptionally common tokens in large indexes. Break ties by issue ID.
        for term in q.tokens:
            hits = self.postings.get(term, ())
            if not hits or len(hits) > max(50, n * 0.25):
                continue
            weight = idf[term] = math.log((n + 1) / (len(hits) + 0.5))
            in_title = term in q.head
            boost = weight * (3 if in_title else 1)
            for k, tf, length, title in hits:
                if k == q.key:
                    continue
                scores[k] += boost * tf * 2.2 / (tf + 0.3 + 0.9 * length / avg)
                if in_title and title:
                    titles[k] += weight
        best = heapq.nlargest(POOL, scores, key=lambda k: (scores[k], k))
        title_order = heapq.nlargest(POOL, titles, key=lambda k: (titles[k], k))
        pool = list(dict.fromkeys(best + title_order[:10]))
        rows = [(k, vector(q, self.docs[k], scores[k], titles.get(k, 0))) for k in pool]
        return rows, best, title_order, idf


def fuse(learned, bm25):
    """Equal-weight reciprocal rank fusion. Preserve learned order on ties."""
    scores = defaultdict(float)
    for ranking in (learned, bm25):
        for position, key in enumerate(ranking, 1):
            scores[key] += 1 / (60 + position)
    return sorted(scores, key=scores.get, reverse=True)


def predict(features, model):
    """Evaluate a depth-limited gradient boosting ensemble exported as arrays."""
    margin = model["prior"]
    for tree in model["trees"]:
        i = 0
        while tree[i][0] != -1:
            col, cut, left, right = tree[i]
            i = left if features[col] <= cut else right
        margin += tree[i][1]
    return 1 / (1 + math.exp(-margin))
