from core.innings import estimate
import csv
import io
import json
import re
from functools import lru_cache
from pathlib import Path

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


def ipl(data):
    if "innings" in data:
        models = load("ipl_state")
        result = estimate(data, models)
        result["scenarios"] = []
        if result["balls_left"] > 6:
            for added, lost in [(4, 0), (8, 0), (8, 1), (12, 0)]:
                future = dict(
                    data,
                    over=data["over"] + 1,
                    runs=data["runs"] + added,
                    wickets=data["wickets"] + lost,
                )
                if (
                    future["runs"] > 500
                    or future["wickets"] >= 10
                    or (result["needed"] and added >= result["needed"])
                ):
                    continue
                outcome = estimate(future, models)
                result["scenarios"].append(
                    dict(
                        runs=added,
                        wickets=lost,
                        win_probability=outcome["win_probability"],
                        projected=outcome["projected"]
                        if data["innings"] == 1
                        else None,
                    )
                )
        return result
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
    excerpts = {}
    for group, skill in groups.items():
        for term in dict.fromkeys([skill, *group]):
            pattern = re.escape(term).replace(r"\ ", r"[\s-]+")
            if term == "c":
                pattern += r"(?![\s-]+(?:sharp\b|plus[\s-]+plus\b|[+#]))"
            match = re.search(r"(?<![\w+#])" + pattern + r"(?![\w+#])", text)
            if match:
                evidence[skill] = match.group()
                excerpts[skill] = text[max(0, match.start() - 55) : match.end() + 75]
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
        excerpts=excerpts,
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

        def read(k, row=row):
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


WORKFLOWS = {"ipl": ipl, "jobs": jobs, "csv": leads}
