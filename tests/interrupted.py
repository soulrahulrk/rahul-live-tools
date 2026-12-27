"""Run from the repository root with python -m tests.interrupted.

Uses the configured Supabase project and the locally built app. Replace successful
write acknowledgements with 503 responses to test read-after-failure recovery.
"""

import io
import json
import os
import subprocess
import threading
from http.server import ThreadingHTTPServer

from dev import Local


class InterruptAcknowledgement(Local):
    interrupted = set()

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        self.action = json.loads(body).get("action")
        self.rfile = io.BytesIO(body)
        super().do_POST()

    def send(self, status, data, token=None):
        if status == 200 and self.action in ("restore", "create", "update", "delete"):
            self.interrupted.add(self.action)
            return super().send(503, {"error": "Simulated lost acknowledgement"})
        return super().send(status, data, token)


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), InterruptAcknowledgement) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        os.environ["BASE_URL"] = f"http://localhost:{server.server_port}"
        try:
            subprocess.run(["node", "tests/browser.mjs"], check=True)
            assert InterruptAcknowledgement.interrupted == {
                "restore",
                "create",
                "update",
                "delete",
            }
        finally:
            server.shutdown()
