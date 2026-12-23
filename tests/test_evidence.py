import shutil
import tempfile
import unittest
from pathlib import Path

from blood_anything import bridge, evidence, planning, workflow


class Evidence(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        self.source = self.base / "flip.py"
        self.source.write_text("def flip(x: bool) -> bool: return not x")
        self.dest = self.base / "flip"
        bridge.create(self.source, "flip", self.dest, auto=True)

    @unittest.skipUnless(shutil.which("node"), "requires Node")
    def test_text_coverage_warnings_reach_the_resuming_agent(self):
        js = self.base / "echo.mjs"
        js.write_text("export const echo = s => s;")
        inputs = self.base / "cases.json"
        inputs.write_text('[["private"],[""]]')
        dest = self.base / "echo"
        workflow.record(js, "echo", inputs, dest)
        info = planning.brief(dest)
        self.assertNotIn("private", str(info))
        self.assertTrue(any("ASCII" in w for w in info["coverage_warnings"]))
        self.assertTrue(any("UTF-16" in w for w in info["coverage_warnings"]))
        inputs.write_text('[["🙂"],[""]]')
        richer = self.base / "unicode"
        workflow.record(js, "echo", inputs, richer)
        self.assertEqual(planning.brief(richer)["coverage_warnings"], [])

    def test_inventory_requires_gated_ports(self):
        self.assertEqual(evidence.status(self.base)["ports"][0]["status"], "BRIDGED")
        (self.dest / "cases.json").write_text("[[true],[true]]")
        bridge.record_existing(self.dest)
        self.assertEqual(evidence.status(self.dest)["status"], "FAIL")
        info = evidence.coverage(self.dest)
        self.assertEqual(info["distinct"], 1)
        self.assertIn("a0 never varies", info["warnings"])

    @unittest.skipUnless(
        shutil.which("blood") and shutil.which("clang"), "requires native tools"
    )
    def test_exhaustive_domain_and_bench(self):
        bridge.record_existing(self.dest)
        workflow.check(self.dest, "gate")
        self.assertEqual(
            evidence.confidence(self.dest)["domain"], "all boolean combinations"
        )
        self.assertEqual(evidence.status(self.base)["status"], "PASS")
        info = evidence.bench(self.dest, 2)
        self.assertEqual(info["batch_size"], 2)
        self.assertGreater(info["speedup"], 0)
        (self.dest / "port.blood").write_text("edited")
        self.assertEqual(evidence.status(self.base)["status"], "FAIL")
        with self.assertRaisesRegex(ValueError, "stale"):
            evidence.bench(self.dest, 1)
