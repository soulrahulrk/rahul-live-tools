"""Loopback development server for the built site and same-origin API."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from api.index import handler


class Local(handler, SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory="dist", **kwargs)

    def do_GET(self):
        if urlsplit(self.path).path == "/api/index":
            return handler.do_GET(self)
        return SimpleHTTPRequestHandler.do_GET(self)


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", 8765), Local).serve_forever()
