import csv
import io
import json
import math
import re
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
    if not values:
        return dict(label="Insufficient vocabulary", score=None, signals=[], coverage=0)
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
        coverage=round(100 * len(effects) / len(count)),
    )


def demand(data):
    raw = field(data, "counts", 30000)
    if re.search(r"[,;]\s*[,;]|^[,;]|[,;]$", raw):
        raise ValueError("Fill missing daily counts. Use 0 for a day without demand.")
    cells = re.split(r"[\s,;]+", raw)
    if not 14 <= len(cells) <= 1500 or any(
        not re.fullmatch(r"[0-9]{1,9}", s) for s in cells
    ):
        raise ValueError(
            "Provide 14–1,500 daily whole numbers, oldest first, without dates."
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
    for i in range(max(14, len(series) - 60), len(series)):
        errors.append(
            {
                k: abs(value - series[i])
                for k, value in candidates(series[i - 14 : i]).items()
            }
        )
    options = candidates(series)
    mae = (
        {k: round(mean(row[k] for row in errors), 2) for k in options} if errors else {}
    )
    # Only recommend a local winner after at least two full weekly cycles.
    chosen = min(mae, key=mae.get) if len(errors) >= 14 else "model"
    return dict(
        forecast=round(options[chosen]),
        method=chosen,
        estimates={k: round(v, 1) for k, v in options.items()},
        recent=series[-28:],
        backtest_days=len(errors),
        mae=mae,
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
    return dict(
        projected=round(r + future),
        remaining=round(future),
        run_rate=round(20 * r / n),
        overs_left=20 - n,
        pace=round(r / n, 2),
        wickets_left=10 - w,
    )


def jobs(data):
    text = field(data, "description", 15000).lower()
    skills = list(
        dict.fromkeys(
            s.strip().lower()
            for s in re.split(r"[,\n;]", field(data, "skills", 1000))
            if s.strip()
        )
    )
    if not skills or len(skills) > 50 or max(map(len, skills)) > 60:
        raise ValueError("Enter up to 50 skills, separated by commas.")
    matched = [
        s for s in skills if re.search(r"(?<!\w)" + re.escape(s) + r"(?!\w)", text)
    ]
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


def normalize(value, kind):
    value = value.strip()
    if kind == "email" and EMAIL.fullmatch(value):
        return value.casefold()
    if kind == "phone" and PHONE.fullmatch(value):
        digits = re.sub(r"\D", "", value)
        if 7 <= len(digits) <= 15:
            return ("+" if value.startswith("+") else "") + digits
    return ""


def leads(data):
    raw = field(data, "csv", 350000).lstrip("\ufeff")
    try:
        delimiter = max(",;\t", key=raw.partition("\n")[0].count)
        reader = csv.reader(
            io.StringIO(raw, newline=""), delimiter=delimiter, strict=True
        )
        header = [s.strip() for s in next(reader)]
        if (
            not 1 <= len(header) <= 60
            or any(not s or len(s) > 100 for s in header)
            or len(set(header)) != len(header)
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
            sample = [r[i] for _, r in rows[:50] if len(r) > i and r[i].strip()]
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
    seen = set()
    for i, row in rows:

        def read(k):
            return row[mapping[k]].strip() if k in mapping else ""

        if len(row) != len(header):
            rejected.append(dict(row=i, reason="Column count differs from header"))
            continue
        email = normalize(read("email"), "email")
        phone = normalize(read("phone"), "phone")
        keys = {s for s in (email, phone.lstrip("+")) if s}
        if not keys or seen.intersection(keys):
            rejected.append(
                dict(
                    row=i,
                    reason="Duplicate contact" if keys else "No valid email or phone",
                )
            )
            continue
        seen.update(keys)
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
    )


WORKFLOWS = {"sms": sms, "demand": demand, "ipl": ipl, "jobs": jobs, "csv": leads}
