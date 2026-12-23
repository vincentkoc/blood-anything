import json
import shutil
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from blood_anything import app
from examples.app.health import Health

EXAMPLES = Path(__file__).resolve().parents[1] / "examples" / "app"


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/plain")
        self.end_headers()
        self.wfile.write(
            self.rfile.read(int(self.headers["Content-Length"])) + self.server.extra
        )

    def log_message(self, *args):
        pass


class AppTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.dest = self.root / "record"
        self.manifest = self.root / "cases.json"

    def test_binary_output_exit_and_stderr(self):
        cmd = [
            sys.executable,
            "-c",
            "import sys;sys.stdout.buffer.write(b'\\xff');sys.stderr.write('error');sys.exit(4)",
        ]
        self.manifest.write_text(
            json.dumps({"kind": "cli", "command": cmd, "cases": [{"stdin": "hello"}]})
        )
        app.record(self.manifest, self.dest)
        info = json.loads((self.dest / "app.json").read_bytes())
        self.assertEqual(
            info["expected"][0], {"stdout": "/w==", "stderr": "ZXJyb3I=", "exit": 4}
        )
        report = app.check(self.dest, binary=Path(sys.executable), gate=True)
        self.assertEqual(report["first_mismatch"]["field"], "exit")
        self.manifest.write_text("{}")
        with self.assertRaisesRegex(ValueError, "manifest changed"):
            app.check(self.dest, binary=Path(sys.executable))

    @unittest.skipUnless(
        shutil.which("blood") and shutil.which("clang"), "requires native tools"
    )
    def test_blood_cli_and_replay(self):
        app.record(EXAMPLES / "cli.json", self.dest)
        package = self.root / "package"
        shutil.copytree(EXAMPLES / "blood", package)
        (package / ".blood").mkdir()
        (package / "package.lock").write_text("Lock { deps: [] }")
        report = app.check(self.dest, package=package, gate=True)
        self.assertEqual((report["matched"], report["status"]), (5, "PASS"))
        self.assertEqual(
            set(report["sources"]), {"main.blood", "package.blood", "package.lock"}
        )
        replay = app.check(self.dest, binary=self.dest / ".blood/app")
        self.assertFalse(replay["original_rechecked"])
        self.assertEqual(replay["binary_sha256"], report["binary_sha256"])

    def server(self, extra, handler=Handler):
        server = HTTPServer(("127.0.0.1", 0), handler)
        server.extra = extra
        thread = threading.Thread(
            target=server.serve_forever, args=(0.02,), daemon=True
        )
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(thread.join)
        self.addCleanup(server.shutdown)
        return server

    @unittest.skipUnless(
        shutil.which("blood") and shutil.which("clang"), "requires native tools"
    )
    def test_native_http_package_and_saved_server(self):
        original = self.server(b"", Health)
        spec = json.loads((EXAMPLES / "http.json").read_bytes())
        spec["port"] = original.server_port
        self.manifest.write_text(json.dumps(spec))
        app.record(self.manifest, self.dest)
        report = app.check(self.dest, package=EXAMPLES / "http", gate=True)
        self.assertEqual(report["matched"], 2)
        original.shutdown()
        replay = app.check(self.dest, binary=self.dest / ".blood/app")
        self.assertEqual(replay["status"], "PASS")

    def test_loopback_body_change_even_with_same_status(self):
        original = self.server(b"")
        target = self.server(b"!")
        spec = {
            "kind": "http",
            "port": original.server_port,
            "cases": [{"method": "POST", "path": "/echo", "body": "cat"}],
        }
        self.manifest.write_text(json.dumps(spec))
        app.record(self.manifest, self.dest)
        report = app.check(self.dest, port=target.server_port, gate=True)
        self.assertEqual(
            report["first_mismatch"],
            {
                "case": 1,
                "field": "body",
                "byte_offset": 3,
                "expected_bytes": 3,
                "actual_bytes": 4,
            },
        )
        target.extra = b""
        self.assertEqual(
            app.check(self.dest, port=target.server_port)["status"], "PASS"
        )
        self.assertEqual(
            json.loads((self.dest / "app-gate.json").read_bytes())["status"], "FAIL"
        )
        with self.assertRaisesRegex(ValueError, "differ"):
            app.check(self.dest, port=original.server_port)
        original.extra = b"changed"
        with self.assertRaisesRegex(ValueError, "original app"):
            app.check(self.dest, port=target.server_port, gate=True)

        self.assertEqual(
            json.loads((self.dest / "app-gate.json").read_bytes())["status"], "ERROR"
        )

    def test_no_empty_contracts_or_ignored_keys(self):
        for spec in [
            {"kind": "cli", "command": ["echo"], "cases": []},
            {"kind": "http", "port": 80, "cases": [{"path": "//example.com"}]},
            {"kind": "cli", "command": ["echo"], "cases": [{"arg": ["oops"]}]},
        ]:
            with self.assertRaises(ValueError):
                app.validate(spec)
