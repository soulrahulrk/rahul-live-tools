"""Fetch the exact research archives used for the released benchmark."""

import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

root = "https://raw.githubusercontent.com/av9ash/gitbugs/eadf2d6794990a1aaa26d0ae15391f29f8969301/"
dest = Path("data")
dest.mkdir(exist_ok=True)
for name, digest in json.loads(Path("models/radar_metrics.json").read_text())[
    "sources"
].items():
    path = dest / name
    folder = "firefox" if name.startswith("Firefox") else "ms_vscode_bugs"
    if path.exists():
        raw = path.read_bytes()
    else:
        with urlopen(root + folder + "/" + name, timeout=90) as response:
            raw = response.read()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError("Unexpected digest for " + name)
    if not path.exists():
        path.write_bytes(raw)
    print(name, "verified")
