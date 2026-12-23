import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from blood_anything.workflow import check, record

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"


class Workflow(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.source = self.base / "pricing.py"
        self.source.write_bytes((EXAMPLES / "pricing.py").read_bytes())
        self.inputs = EXAMPLES / "cases.json"
        self.dest = self.base / "shipping"

    def capture(self, auto=False):
        return record(self.source, "shipping", self.inputs, self.dest, auto)

    def test_record_never_clobbers_work(self):
        self.capture()
        self.assertIn("TODO_PORT", (self.dest / "port.blood").read_text())
        with self.assertRaisesRegex(ValueError, "implement"):
            check(self.dest, "gate")
        with self.assertRaisesRegex(ValueError, "already exists"):
            self.capture(auto=True)

    def test_drift(self):
        self.capture(auto=True)
        old = self.source.read_bytes()
        self.source.write_bytes(old + b"\n")
        with self.assertRaisesRegex(ValueError, "source changed"):
            check(self.dest, "diff")
        self.source.write_bytes(old)
        (self.dest / "cases.json").write_text("[[1,true],[2,false],[3,true]]")
        with self.assertRaisesRegex(ValueError, "cases changed"):
            check(self.dest, "gate")

    def test_refuses_unsupported_draft_without_partial_output(self):
        self.source.write_text("def shipping(x, y): return round(x)")
        with self.assertRaisesRegex(ValueError, "cannot draft"):
            self.capture(auto=True)
        self.assertFalse(self.dest.exists())

    def test_empty_and_heterogeneous_outputs_block_recording(self):
        self.source.write_text("def shipping(x, y): return x if y else False")
        with self.assertRaisesRegex(ValueError, "single scalar"):
            self.capture()
        self.assertFalse(self.dest.exists())


@unittest.skipUnless(
    shutil.which("blood") and shutil.which("clang"), "requires Blood and Clang"
)
class NativeTests(unittest.TestCase):
    def cli(self, *argv, status=0):
        p = subprocess.run(
            [sys.executable, "-m", "blood_anything", *argv, "--json"],
            check=False,
            text=True,
            capture_output=True,
            timeout=150,
        )
        self.assertEqual(p.returncode, status, p.stdout + p.stderr)
        return json.loads(p.stdout)

    def test_blind_counterexample_and_repaired_draft(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / "port"
            self.cli(
                "record",
                EXAMPLES / "pricing.py",
                "shipping",
                EXAMPLES / "cases.json",
                dest,
                "--draft",
            )
            port = dest / "port.blood"
            draft = port.read_bytes()
            port.write_bytes((EXAMPLES / "wrong.blood").read_bytes())
            self.assertEqual(self.cli("diff", dest)["matched"], 3)
            fail = self.cli("gate", dest, "--seed", "42", status=1)
            self.assertEqual(
                fail["first_mismatch"],
                {"group": "near", "args": [5000, False], "expected": 0, "actual": 795},
            )
            port.write_bytes(draft)
            passed = self.cli("gate", dest, "--seed", "42")
            self.assertEqual((passed["matched"], passed["total"]), (103, 103))
            self.assertNotEqual(passed["port_sha256"], fail["port_sha256"])
            port.write_text("pub fn port( BROKEN")
            self.assertEqual(self.cli("build", dest, status=2)["status"], "ERROR")

    def test_unicode_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            source = base / "echo.py"
            source.write_text("def echo(s): return s")
            inputs = base / "str.json"
            inputs.write_text(json.dumps([['🍎\n"'], ["\u2028"], ["猫"], [""]]))
            dest = base / "port"
            record(source, "echo", inputs, dest, True)
            self.assertEqual(check(dest, "gate", 20, 41)["matched"], 44)

    @unittest.skipUnless(shutil.which("node"), "requires Node")
    def test_js_and_ts(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            for ext in ["mjs", "mts"]:
                with self.subTest(ext=ext):
                    source = base / ("pricing." + ext)
                    code = (EXAMPLES / "pricing.mjs").read_text()
                    if ext == "mts":
                        if (
                            int(
                                subprocess.check_output(
                                    [
                                        "node",
                                        "-p",
                                        'process.versions.node.split(".")[0]',
                                    ]
                                )
                            )
                            < 24
                        ):
                            self.skipTest("requires Node 24+ for TypeScript")
                        code = code.replace(
                            "subtotal, member", "subtotal: number, member: boolean"
                        )
                    source.write_text(code)
                    dest = base / ext
                    record(source, "shipping", EXAMPLES / "cases.json", dest)
                    (dest / "port.blood").write_bytes(
                        (EXAMPLES / "shipping.blood").read_bytes()
                    )
                    self.assertEqual(check(dest, "gate", 50, 42)["matched"], 103)
