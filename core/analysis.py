import csv
import io
import json
import math
import re
from datetime import date, timedelta
from collections import Counter
from functools import lru_cache
from pathlib import Path
from statistics import mean

MODELS = Path(__file__).resolve().parents[1] / "models"


@lru_cache(maxsize=4)
def load(name):
    return json.loads((MODELS / (name + ".json")).read_text(encoding="utf8"))


def field(data, name, limit=2500, required=True):
    raw = data.get(name, "")
    if not isinstance(raw, str) or len(raw) > limit or "\x00" in raw:
        raise ValueError(f"Use text up to {limit} characters for {name}.")
    if required and not raw.strip():
        raise ValueError(f"Enter {name}.")
    return raw.strip()


def sms(data):
    msg = field(data, "message", 3000)
    model = load("sms")
    count = Counter(re.findall("[a-z0-9]+", msg.lower()))
    terms = model["terms"]
    values = {
        t: (1 + math.log(n)) * terms[t][0] for t, n in count.items() if t in terms
    }
    # Count non-Latin words when measuring coverage, even though the fitted
    # vectorizer only accepts ASCII. A stray English term is weak evidence.
    words = set(re.findall(r"[^\W_]+", msg.lower()))
    recognized = words.intersection(terms)
    coverage = round(100 * len(recognized) / max(1, len(words)))
    if len(recognized) < 2 or coverage < 30:
        return dict(
            label="Too little recognized text",
            score=None,
            signals=[],
            coverage=coverage,
        )
    norm = math.sqrt(sum(v * v for v in values.values()))
    effects = {t: v * terms[t][1] / norm for t, v in values.items()}
    z = sum(effects.values()) + model["bias"]
    return dict(
        score=round(1 / (1 + math.exp(-z)), 5),
        label="Likely spam" if z >= 0 else "Lower spam score",
        signals=[
            dict(term=t, weight=round(w, 3))
            for t, w in sorted(effects.items(), key=lambda pair: -abs(pair[1]))[:6]
        ],
        coverage=coverage,
    )


def parse_counts(raw):
    raw = raw.lstrip("\ufeff").strip()
    if re.match(r"^(?:date\s*[,;\t]|\d{4}-\d\d-\d\d[,;\t])", raw, re.I):
        cells = []
        previous = None
        delimiter = next(c for c in raw.splitlines()[0] if c in ",;\t")
        for i, row in enumerate(csv.reader(io.StringIO(raw), delimiter=delimiter), 1):
            if i == 1 and [s.strip().lower() for s in row] == ["date", "count"]:
                continue
            if len(row) != 2 or not re.fullmatch(r"\d{4}-\d\d-\d\d", row[0].strip()):
                raise ValueError(
                    f"Row {i} needs an ISO date and count (YYYY-MM-DD,12)."
                )
            try:
                current = date.fromisoformat(row[0].strip())
            except ValueError:
                raise ValueError(f"Check the date on row {i}.") from None
            if previous and (current - previous).days != 1:
                raise ValueError(
                    f"Row {i} must follow {previous} by one day. Check gaps, order and duplicates."
                )
            previous = current
            cells.append(row[1].strip())
        if previous == date.max:
            raise ValueError("Last date must have a valid next day.")
        return cells, str(previous + timedelta(days=1)) if previous else None
    if re.search(r"[,;]\s*[,;]|^[,;]|[,;]$", raw):
        raise ValueError("Fill missing daily counts. Use 0 for a day without demand.")
    return re.split(r"[\s,;]+", raw), None


def demand(data):
    cells, forecast_date = parse_counts(field(data, "counts", 50000))
    if not 14 <= len(cells) <= 1500 or any(
        not re.fullmatch(r"[0-9]{1,9}", s) for s in cells
    ):
        raise ValueError(
            "Provide 14–1,500 daily whole numbers, oldest first, or a date,count CSV."
        )
    series = list(map(int, cells))

    def candidates(v):
        features = [v[-1], v[-2], v[-7], v[-14], mean(v[-7:]), mean(v[-14:])]
        return dict(
            model=sum(w * x for w, x in zip(load("demand")["weights"], features)),
            yesterday=v[-1],
            weekly=v[-7],
        )

    errors = []
    backtest = []
    for i in range(max(14, len(series) - 60), len(series)):
        forecasts = candidates(series[i - 14 : i])
        errors.append({k: abs(value - series[i]) for k, value in forecasts.items()})
        backtest.append(
            dict(
                day=str(
                    date.fromisoformat(forecast_date) - timedelta(days=len(series) - i)
                )
                if forecast_date
                else i + 1,
                actual=series[i],
                **{k: round(v, 2) for k, v in forecasts.items()},
            )
        )
    options = candidates(series)
    mae = {k: mean(row[k] for row in errors) for k in options} if errors else {}
    # Only recommend a local winner after at least two full weekly cycles.
    chosen = min(mae, key=mae.get) if len(errors) >= 14 else "model"
    radius = (
        math.ceil(
            sorted(row[chosen] for row in errors)[math.ceil(0.8 * len(errors)) - 1]
        )
        if len(errors) >= 14
        else None
    )
    forecast = round(options[chosen])
    return dict(
        forecast=forecast,
        date=forecast_date,
        recent_error_range=[max(0, forecast - radius), forecast + radius]
        if radius is not None
        else None,
        backtest=backtest,
        method=chosen,
        estimates={k: round(v, 1) for k, v in options.items()},
        recent=series[-28:],
        backtest_days=len(errors),
        mae={k: round(v, 2) for k, v in mae.items()},
    )


def ipl(data):
    vals = []
    for k, lo, hi in (("over", 5, 19), ("runs", 0, 500), ("wickets", 0, 9)):
        v = data.get(k)
        if type(v) is not int or v < lo or v > hi:
            raise ValueError(f"Use a whole number between {lo} and {hi} for {k}.")
        vals.append(v)
    n, r, w = vals
    b, rv, wv, sq = load("ipl")[str(n)]
    future = max(0, b + rv * r + wv * w + sq * w * w)
    band = load("ipl_bands")[str(n)]
    projected = round(r + future)
    outside = not (
        band["min_runs"] <= r <= band["max_runs"] and w <= band["max_wickets"]
    )
    return dict(
        projected=projected,
        remaining=projected - r,
        historical_range=None
        if outside
        else [max(r, projected - band["radius"]), projected + band["radius"]],
        outside_history=outside,
        reference_states=band["count"],
        run_rate=round(20 * r / n),
        overs_left=20 - n,
        pace=round(r / n, 2),
        wickets_left=10 - w,
    )


SKILL_NAMES = (
    ("javascript", "js"),
    ("typescript", "ts"),
    ("node.js", "nodejs", "node js"),
    ("react", "react.js", "reactjs"),
    ("next.js", "nextjs"),
    ("postgresql", "postgres"),
    ("machine learning", "ml"),
    ("artificial intelligence", "ai"),
    ("natural language processing", "nlp"),
    ("scikit-learn", "sklearn"),
    ("power bi", "powerbi"),
    ("c#", "c sharp"),
    ("c++", "cpp"),
    ("amazon web services", "aws"),
    ("google cloud platform", "gcp"),
)
EQUIVALENTS = {name: group for group in SKILL_NAMES for name in group}


def jobs(data):
    text = " ".join(field(data, "description", 15000).lower().split())
    skills = list(
        dict.fromkeys(
            s.strip().lower()
            for s in re.split(r"[,\n;]", field(data, "skills", 1000))
            if s.strip()
        )
    )
    if not skills or len(skills) > 50 or max(map(len, skills)) > 60:
        raise ValueError("Enter up to 50 skills, separated by commas.")
    # Do not double-weight a skill if both its acronym and long name were entered.
    groups = {}
    for s in skills:
        groups.setdefault(EQUIVALENTS.get(s, (s,)), s)
    skills = list(groups.values())
    evidence = {}
    for group, skill in groups.items():
        for term in dict.fromkeys([skill, *group]):
            pattern = re.escape(term).replace(r"\ ", r"[\s-]+")
            if term == "c":
                pattern += r"(?![\s-]+(?:sharp\b|plus[\s-]+plus\b|[+#]))"
            match = re.search(r"(?<![\w+#])" + pattern + r"(?![\w+#])", text)
            if match:
                evidence[skill] = match.group()
                break
    matched = list(evidence)
    facts = []
    for label, pattern in [
        (
            "Entry-level wording",
            r"\b(?:entry[ -]level|intern(?:ship)?|trainee|freshers?|graduate)\b",
        ),
        (
            "Senior wording",
            r"\b(?:senior|principal|lead|director|manager|staff|architect)\b",
        ),
        ("Unpaid wording", r"\bunpaid\b"),
        ("Remote wording", r"\bremote\b"),
        ("Hybrid wording", r"\bhybrid\b"),
    ]:
        if re.search(pattern, text):
            facts.append(label)
    years = re.findall(r"\b\d{1,2}(?:\s*[-–]\s*\d{1,2})?\+?\s*(?:years?|yrs?)\b", text)
    return dict(
        matched=matched,
        evidence=evidence,
        missing=[s for s in skills if s not in matched],
        coverage=round(100 * len(matched) / len(skills)),
        signals=facts,
        experience=years[:4],
    )


ALIASES = {
    "name": "name|fullname|contactname|leadname|customer|customername|clientname",
    "first": "firstname|givenname|first",
    "last": "lastname|surname|familyname|last",
    "email": "email|emailaddress|mail|workemail|contactemail|businessmail|emailid",
    "phone": "phone|mobile|contactno|ph|cell|mobilenumber|phoneNumber|tel|telephone|phoneno|whatsapp",
    "company": "company|companyname|business|organization|organisation|org|employer",
    "city": "city|town|location",
}
EMAIL = re.compile(r"[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+")
PHONE = re.compile(r"\+?[\d ().-]{7,28}")
DATE = re.compile(r"(?:\d{4}[-.]\d{1,2}[-.]\d{1,2}|\d{1,2}[-.]\d{1,2}[-.]\d{2,4})")
NON_PHONE = re.compile(
    r"(?:id|identifier|date|timestamp|order|invoice|account|customer|sku|zip|postal|amount|price|code|birth|reference|created|updated|serial|employee|transaction)",
    re.I,
)


def normalize(value, kind):
    value = value.strip()
    if (
        kind == "email"
        and len(value) <= 254
        and ".." not in value
        and EMAIL.fullmatch(value)
    ):
        return value.casefold()
    if kind == "phone" and PHONE.fullmatch(value) and not DATE.fullmatch(value):
        digits = re.sub(r"\D", "", value)
        if 7 <= len(digits) <= 15:
            return ("+" if value.startswith("+") else "") + digits
    return ""


def csv_delimiter(raw):
    # A comma inside a quoted heading is part of the name, not a field break.
    widths = {}
    for delimiter in ",;\t":
        try:
            first = next(
                csv.reader(
                    io.StringIO(raw, newline=""), delimiter=delimiter, strict=True
                )
            )
            widths[delimiter] = len(first)
        except (csv.Error, StopIteration):
            continue
    return max(widths, key=widths.get) if widths else ","


def leads(data):
    field(data, "csv", 350000)
    # Keep trailing tabs. They denote empty cells at the end of TSV files.
    raw = data["csv"].lstrip("\ufeff\r\n")
    try:
        delimiter = csv_delimiter(raw)
        reader = csv.reader(
            io.StringIO(raw, newline=""), delimiter=delimiter, strict=True
        )
        header = [s.strip() for s in next(reader)]
        if (
            not 1 <= len(header) <= 60
            or any(not s or len(s) > 100 for s in header)
            or len(set(s.casefold() for s in header)) != len(header)
        ):
            raise ValueError("Use 1–60 unique, nonempty column headings.")
        rows = []
        for i, row in enumerate(reader, 2):
            if i > 2001:
                raise ValueError("Split the file into imports of 2,000 rows or fewer.")
            if any(s.strip() for s in row):
                rows.append((i, row))
        if not rows:
            raise ValueError("Include at least one lead below the headings.")
    except (csv.Error, StopIteration):
        raise ValueError("Check the CSV quoting and row lengths.") from None
    mapping = {}
    for i, h in enumerate(header):
        key = re.sub("[^a-z0-9]", "", h.lower())
        for kind, options in ALIASES.items():
            if key in options.lower().split("|") and kind not in mapping:
                mapping[kind] = i
    for kind in ["email", "phone"]:
        if kind in mapping:
            continue
        for i in range(len(header)):
            if kind == "phone" and NON_PHONE.search(header[i]):
                continue
            sample = [
                r[i] for _, r in rows[:50] if len(r) == len(header) and r[i].strip()
            ]
            if kind == "phone" and not any(
                len(re.sub(r"\D", "", v)) >= 10 or "+" in v or "(" in v for v in sample
            ):
                continue
            if (
                i not in mapping.values()
                and sample
                and sum(bool(normalize(v, kind)) for v in sample) / len(sample) >= 0.7
            ):
                mapping[kind] = i
                break
    manual = data.get("mapping", {})
    if not isinstance(manual, dict):
        raise ValueError("Invalid column mapping.")
    for k, h in manual.items():
        if k not in ALIASES or h not in ["", *header]:
            raise ValueError("Unknown column mapping.")
        if h:
            mapping[k] = header.index(h)
        else:
            mapping.pop(k, None)
    if len(set(mapping.values())) != len(mapping):
        raise ValueError("Choose a different column for each field.")
    records = []
    rejected = []
    seen = {}
    issues = []
    for i, row in rows:

        def read(k):
            return row[mapping[k]].strip() if k in mapping else ""

        if len(row) != len(header):
            rejected.append(dict(row=i, reason="Column count differs from header"))
            continue
        email = normalize(read("email"), "email")
        phone = normalize(read("phone"), "phone")
        keys = {s for s in (email, phone.lstrip("+")) if s}
        duplicates = sorted({seen[k] for k in keys if k in seen})
        if not keys or duplicates:
            rejected.append(
                dict(
                    row=i,
                    reason="Duplicate contact" if keys else "No valid email or phone",
                )
            )
            if duplicates:
                issues.append(
                    dict(
                        row=i,
                        detail="Matches record " + ", ".join(map(str, duplicates)),
                    )
                )
            continue
        seen.update({k: i for k in keys})
        for kind, value in (("email", email), ("phone", phone)):
            if read(kind) and not value:
                issues.append(
                    dict(
                        row=i,
                        detail="Invalid " + kind + " removed from accepted contact",
                    )
                )
        records.append(
            dict(
                name=read("name") or (read("first") + " " + read("last")).strip(),
                email=email,
                phone=phone,
                company=read("company"),
                city=read("city"),
            )
        )
    return dict(
        headers=header,
        mapping={k: header[i] for k, i in mapping.items()},
        records=records,
        rejected=rejected,
        issues=issues,
    )


WORKFLOWS = {"sms": sms, "demand": demand, "ipl": ipl, "jobs": jobs, "csv": leads}
