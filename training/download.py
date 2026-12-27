"""Fetch public training archives and check them against the release manifest."""

from pathlib import Path
from urllib.request import urlopen
import hashlib
import json

sources = {
    "sms.zip": "https://archive.ics.uci.edu/static/public/228/sms+spam+collection.zip",
    "bikes.zip": "https://archive.ics.uci.edu/static/public/275/bike+sharing+dataset.zip",
    "ipl_json.zip": "https://cricsheet.org/downloads/ipl_json.zip",
}
checks = json.loads(Path("models/metrics.json").read_text())["input_sha256"]
Path("data").mkdir(exist_ok=True)
for file, url in sources.items():
    path = Path("data", file)
    if not path.exists():
        with urlopen(url, timeout=90) as response:
            path.write_bytes(response.read())
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    print(file, digest, "matches" if digest == checks[file] else "differs from release")
