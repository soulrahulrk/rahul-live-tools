"""Train and export portable models without unpickling anything at inference."""

import hashlib, io, json, os, platform, zipfile, sys, math
from pathlib import Path
import numpy as np
import sklearn
from sklearn.linear_model import Ridge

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


def errors(target, pred):
    e = np.asarray(target) - pred
    return {"mae": float(np.mean(abs(e))), "rmse": float(np.sqrt(np.mean(e**2)))}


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


for task in [ipl]:
    task()
    print(task.__name__, report[task.__name__], flush=True)
save("metrics", report)
with zipfile.ZipFile("artifacts.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for name in ("ipl", "ipl_bands", "metrics"):
        z.write(out / (name + ".json"))
