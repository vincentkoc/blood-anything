import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from blood_anything import bridge
from tests.test_parsers import PARSERS

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"


class BridgeTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.dest = self.root / "port"

    def test_static_bridge_and_record_preserves_edits(self):
        source = self.root / "source.py"
        marker = self.root / "imported"
        source.write_text(
            "open('imported','w').close()\ndef foo(x: str) -> str: return x"
        )
        bridge.create(source, "foo", self.dest)
        self.assertFalse(marker.exists())
        (self.dest / "port.blood").write_text("my port")
        (self.dest / "cases.json").write_text('[["abc"]]')
        bridge.record_existing(self.dest)
        self.assertTrue(marker.exists())
        self.assertEqual((self.dest / "port.blood").read_text(), "my port")
        with self.assertRaisesRegex(ValueError, "already recorded"):
            bridge.record_existing(self.dest)

    def test_wrong_result_and_unsupported_contract_fail(self):
        source = EXAMPLES / "pricing.py"
        for types in ["bad", "str->list", "->bool", "i64->"]:
            with self.assertRaises(ValueError):
                bridge.create(source, "shipping", self.dest, types)
        bridge.create(source, "shipping", self.dest, "int,bool->str")
        with self.assertRaisesRegex(ValueError, "result"):
            bridge.record_existing(self.dest)
        self.assertFalse((self.dest / "record.json").exists())

    def test_inference_and_bounded_samples(self):
        for extension, name in [
            ("py", "shipping"),
            ("go", "Shipping"),
            ("mts", "shipping"),
        ]:
            self.assertEqual(
                bridge.signature(EXAMPLES / f"pricing.{extension}", name),
                (["i64", "bool"], "i64"),
            )
        samples = bridge.samples(["bool"] * 50)
        self.assertLess(len(samples), 30)
        self.assertEqual({row[0] for row in samples}, {True, False})

    def cli(self, *argv):
        proc = subprocess.run(
            [sys.executable, "-m", "blood_anything", *argv, "--json"],
            check=False,
            capture_output=True,
            text=True,
            timeout=180,
        )
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        return json.loads(proc.stdout)

    @unittest.skipUnless(
        shutil.which("blood") and shutil.which("clang"), "requires native tools"
    )
    def test_go_through_installed_protocol(self):
        for ext, tool in [
            ("py", "python3"),
            ("mts", "node"),
            ("mjs", "node"),
            ("go", "go"),
            ("rb", "ruby"),
        ]:
            with self.subTest(ext=ext):
                if not shutil.which(tool):
                    self.skipTest(f"requires {tool}")
                dest = self.root / ext
                name = "Shipping" if ext == "go" else "shipping"
                flags = (
                    []
                    if ext == "py" or PARSERS
                    else ["--port", EXAMPLES / "shipping.blood"]
                )
                if not PARSERS and ext in ("mjs", "rb"):
                    flags.extend(["--types", "i64,bool->i64"])
                report = self.cli(
                    "go" if ext == "py" else "convert",
                    EXAMPLES / f"pricing.{ext}",
                    name,
                    dest,
                    "--cases",
                    EXAMPLES / "cases.json",
                    "--seed",
                    "42",
                    *flags,
                )
                self.assertEqual(report["matched"], 103)
                self.assertEqual(
                    self.cli("call", dest, EXAMPLES / "cases.json")["results"],
                    [795, 0, 0],
                )
