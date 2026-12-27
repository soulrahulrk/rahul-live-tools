"""Train and export portable models without unpickling anything at inference."""

import csv, hashlib, io, json, os, platform, re, zipfile, sys, math
from pathlib import Path
import numpy as np
import sklearn
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import precision_recall_fscore_support, confusion_matrix
from sklearn.model_selection import train_test_split

sys.path.insert(0, str(Path.cwd()))
from core import analysis

data = Path(os.environ.get("DATA_DIR", "data"))
out = Path("models")
out.mkdir(exist_ok=True)
report = dict(
    python=platform.python_version(),
    sklearn=sklearn.__version__,
    numpy=np.__version__,
    input_sha256={},
)


def source(name):
    raw = (data / name).read_bytes()
    report["input_sha256"][name] = hashlib.sha256(raw).hexdigest()
    return zipfile.ZipFile(io.BytesIO(raw))


def save(name, obj):
    (out / (name + ".json")).write_text(
        json.dumps(obj, allow_nan=False), encoding="utf8"
    )


def metrics(y, p):
    prec, rec, f, _ = precision_recall_fscore_support(
        y, p, average="binary", zero_division=0
    )
    return dict(
        precision=float(prec),
        recall=float(rec),
        f1=float(f),
        matrix=confusion_matrix(y, p).tolist(),
    )


def sms():
    raw = source("sms.zip").read("SMSSpamCollection").decode("utf8").splitlines()
    unique = {}
    for line in raw:
        if "\t" not in line:
            continue
        label, msg = line.split("\t", 1)
        if label in ("spam", "ham"):
            unique.setdefault(" ".join(msg.lower().split()), int(label == "spam"))
    train, test = train_test_split(
        list(unique), test_size=0.2, stratify=list(unique.values()), random_state=42
    )
    y = [unique[t] for t in test]
    tf = TfidfVectorizer(token_pattern=r"[a-z0-9]+", min_df=3, sublinear_tf=True)
    X = tf.fit_transform(train)
    lr = LogisticRegression(
        C=6, class_weight="balanced", max_iter=500, random_state=42
    ).fit(X, [unique[t] for t in train])
    pred = lr.predict(tf.transform(test))
    rule = [
        int(bool(re.search(r"\b(free|win|prize|claim|urgent|winner)\b", t)))
        for t in test
    ]
    report["sms"] = dict(
        raw=len(raw),
        unique=len(unique),
        train=len(train),
        test=len(test),
        model=metrics(y, pred),
        keywords=metrics(y, rule),
        always_ham=metrics(y, [0] * len(y)),
    )
    save(
        "sms",
        dict(
            bias=float(lr.intercept_[0]),
            terms={
                t: [float(i), float(w)]
                for t, i, w in zip(tf.get_feature_names_out(), tf.idf_, lr.coef_[0])
            },
        ),
    )
    responses = [analysis.sms({"message": text}) for text in test]
    scored = [i for i, r in enumerate(responses) if r["score"] is not None]
    report["sms"]["served"] = dict(
        scored=len(scored),
        abstained=len(test) - len(scored),
        abstained_spam=sum(y[i] for i, r in enumerate(responses) if r["score"] is None),
        **metrics(
            [y[i] for i in scored],
            [int(responses[i]["label"] == "Likely spam") for i in scored],
        ),
    )


def errors(target, pred):
    e = np.asarray(target) - pred
    return {"mae": float(np.mean(abs(e))), "rmse": float(np.sqrt(np.mean(e**2)))}


def demand():
    rows = list(
        csv.DictReader(io.StringIO(source("bikes.zip").read("day.csv").decode()))
    )
    counts = np.array([float(r["cnt"]) for r in rows])

    # Each training row can be reproduced solely from prior counts.
    def features(v):
        return [v[-1], v[-2], v[-7], v[-14], np.mean(v[-7:]), np.mean(v[-14:])]

    X = np.array([features(counts[:i]) for i in range(14, len(counts))])
    y = counts[14:]
    split = int(len(counts) * 0.8) - 14
    model = Ridge(alpha=1000, positive=True).fit(X[:split], y[:split])
    # Remove dependence on the absolute scale of the rental system.
    weights = model.coef_ / sum(model.coef_)
    pred = X[split:] @ weights
    report["demand"] = dict(
        start=rows[0]["dteday"],
        test_start=rows[split + 14]["dteday"],
        end=rows[-1]["dteday"],
        train=split,
        test=len(y) - split,
        model=errors(y[split:], pred),
        seasonal=errors(y[split:], X[split:, 2]),
        last=errors(y[split:], X[split:, 0]),
    )
    save("demand", dict(weights=weights.tolist()))
    series = [int(x) for x in counts]
    served = [
        analysis.demand({"counts": " ".join(map(str, series[i - 74 : i]))})
        for i in range(split + 14, len(series))
    ]
    bounds = [r["recent_error_range"] for r in served]
    report["demand"]["served"] = dict(
        **errors(y[split:], np.array([r["forecast"] for r in served])),
        in_range=sum(int(a <= v <= b) for (a, b), v in zip(bounds, y[split:])),
        mean_width=mean_width(bounds),
    )


def mean_width(bounds):
    return sum(b - a for a, b in bounds) / len(bounds)


def ipl():
    archive = source("ipl_json.zip")
    states = []
    for f in archive.namelist():
        if not f.endswith(".json"):
            continue
        m = json.loads(archive.read(f))
        info = m["info"]
        if (
            not m.get("innings")
            or info.get("overs") != 20
            or info.get("outcome", {}).get("method")
        ):
            continue
        inn = m["innings"][0]
        if inn.get("penalty_runs") or inn.get("target"):
            continue
        runs = wickets = 0
        partial = []
        for over in inn["overs"]:
            for d in over["deliveries"]:
                runs += d["runs"]["total"]
                wickets += sum(
                    w["kind"] != "retired hurt" for w in d.get("wickets", [])
                )
            n = over["over"] + 1
            if 5 <= n <= 19 and wickets < 10:
                partial.append((n, runs, wickets))
        if len(inn["overs"]) < 20 and wickets < 10:
            continue
        for n, r, w in partial:
            states.append((info["dates"][0], f, n, r, w, runs))

    # Each complete innings belongs to one split. Predict remaining runs by over.
    def fit(cut, end=None):
        models = {}
        pred = []
        truth = []
        base = []
        tr = []
        te = []
        for n in range(5, 20):
            a = [s for s in states if s[2] == n and s[0] < cut]
            b = [
                s
                for s in states
                if s[2] == n and cut <= s[0] and (not end or s[0] < end)
            ]

            def x(s):
                return [s[3], s[4], s[4] ** 2]

            model = Ridge(alpha=20).fit([x(s) for s in a], [s[-1] - s[3] for s in a])
            models[n] = [model.intercept_, *model.coef_]
            for s in b:
                pred.append(s[3] + max(0, np.dot([1, *x(s)], models[n])))
                base.append(s[3] * 20 / n)
                truth.append(s[-1])
            tr.extend(a)
            te.extend(b)
        return models, dict(
            train_matches=len(set(s[1] for s in tr)),
            test_matches=len(set(s[1] for s in te)),
            test_states=len(te),
            model=errors(truth, pred),
            run_rate=errors(truth, base),
        )

    models, report["ipl"] = fit("2025-01-01")
    report["ipl"]["last_date"] = max(s[0] for s in states)
    save("ipl", models)
    # Estimate errors on prior seasons only. Refit before each calibration year.
    residuals = {n: [] for n in range(5, 20)}
    for year in (2022, 2023, 2024):
        prior, _ = fit(str(year) + "-01-01", str(year + 1) + "-01-01")
        for day, _, n, r, w, total in states:
            if day.startswith(str(year)):
                extra = max(0, np.dot([1, r, w, w * w], prior[n]))
                residuals[n].append(abs(total - round(r + extra)))
    bands = {}
    for n, values in residuals.items():
        training = [s for s in states if s[0] < "2025-01-01" and s[2] == n]
        bands[n] = dict(
            count=len(values),
            radius=sorted(values)[math.ceil(0.8 * len(values)) - 1],
            min_runs=min(s[3] for s in training),
            max_runs=max(s[3] for s in training),
            max_wickets=max(s[4] for s in training),
        )
    save("ipl_bands", bands)
    bounds = []
    hits = 0
    for day, _, n, r, w, total in states:
        if day < "2025-01-01":
            continue
        band = analysis.ipl(dict(over=n, runs=r, wickets=w))["historical_range"]
        if band:
            bounds.append(band)
            hits += int(band[0] <= total <= band[1])
    report["ipl"]["served"] = dict(
        ranges=len(bounds), in_range=hits, mean_width=mean_width(bounds)
    )


for task in [sms, demand, ipl]:
    task()
    print(task.__name__, report[task.__name__], flush=True)
save("metrics", report)
with zipfile.ZipFile("artifacts.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for name in ("sms", "demand", "ipl", "ipl_bands", "metrics"):
        z.write(out / (name + ".json"))
