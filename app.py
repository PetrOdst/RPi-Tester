"""Loopback-only RPi Tester dashboard."""
import argparse
import json
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from hardware import Hardware

WEB = Path(__file__).resolve().parent / "web"
ASSETS = {"/": ("index.html", "text/html"), "/style.css": ("style.css", "text/css"),
          "/app.js": ("app.js", "text/javascript"), "/hardware.js": ("hardware.js", "text/javascript"),
          "/stage.js": ("stage.js", "text/javascript"),
          "/assets/linear-stage-blueprint.png": ("assets/linear-stage-blueprint.png", "image/png"),
          "/assets/tapedrive-blueprint.png": ("assets/tapedrive-blueprint.png", "image/png"),
          "/assets/linear-stage-rotation-play-once.gif": ("assets/linear-stage-rotation-play-once.gif", "image/gif"),
          "/assets/linear-stage-blueprint%20LS.png": ("assets/linear-stage-blueprint LS.png", "image/png"),
          "/assets/linear-stage-blueprint%20direction.png": ("assets/linear-stage-blueprint direction.png", "image/png"),
          "/assets/tape-drive-blueprint.png": ("assets/tape-drive-blueprint.png", "image/png"),
          "/assets/rpi-tester-logo.png": ("assets/rpi-tester-logo.png", "image/png")}


def attribute(path):
    try:
        return path.read_text(errors="replace").strip()
    except OSError:
        return ""


def inventory(sysfs=Path("/sys/class/scsi_tape"), devices=Path("/dev")):
    drives = []
    for drive in sorted(sysfs.glob("st*")):
        if not re.fullmatch(r"st[0-9]+", drive.name):
            continue
        model = drive / "device"
        node = devices / f"n{drive.name}"
        drives.append({
            "name": drive.name,
            "vendor": attribute(model / "vendor"),
            "model": attribute(model / "model"),
            "revision": attribute(model / "rev"),
            "device": str(node),
            "available": node.exists(),
        })
    return drives


class Handler(BaseHTTPRequestHandler):
    timeout = 5
    def do_GET(self):
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
            return self.send_error(403)
        if self.path == "/api/hardware":
            return self.respond("application/json", json.dumps(self.server.hardware.snapshot()).encode())
        if self.path == "/api/state":
            body = json.dumps({"drives": inventory()}, ensure_ascii=False).encode()
            return self.respond("application/json", body)
        asset = ASSETS.get(self.path)
        if asset is None:
            return self.send_error(404)
        filename, mime = asset
        self.respond(mime, (WEB / filename).read_bytes())

    def do_POST(self):
        host = f"127.0.0.1:{self.server.server_port}"
        if (self.headers.get("Host") != host or self.headers.get("Origin") != f"http://{host}"
                or self.headers.get_content_type() != "application/json"):
            return self.send_error(403)
        if self.path not in ("/api/hardware", "/api/log"):
            return self.send_error(404)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 2048:
                raise ValueError("Neplatná délka požadavku.")
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict):
                raise ValueError("Neplatný požadavek.")
            result = (self.server.hardware.log_snapshot(body) if self.path == "/api/log"
                      else self.server.hardware.update(body))
            code = 200
        except ValueError as error:
            result, code = {"error": str(error)}, 400
        except OSError:
            result, code = {"error": "Zápis na disk se nepodařil."}, 500
        self.respond("application/json", json.dumps(result).encode(), code)

    def respond(self, mime, body, code=200):
        self.send_response(code)
        self.send_header("Content-Type", f"{mime}; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


def main():
    parser = argparse.ArgumentParser(description="RPi Tester")
    parser.add_argument("--port", type=int, default=8091)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        server.hardware = Hardware(Path.home() / ".local/state/rpi-tester/hardware.json")
        print(f"http://127.0.0.1:{server.server_port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
