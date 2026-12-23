import json
import tempfile
import unittest
from pathlib import Path

from blood_anything import bridge, workload


class Workload(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source = self.root / "model.py"
        self.source.write_text("def f(x: int) -> int: return x")
        self.test = self.root / "exercise.py"
        self.dest = self.root / "port"
        bridge.create(self.source, "f", self.dest, auto=True)

    def test_record_actual_calls_and_profile(self):
        self.test.write_text(
            "from model import f\nprint('test output')\nf(1); f(x=9); f(9)"
        )
        before = (self.dest / "port.blood").read_bytes()
        bridge.record_existing(self.dest, self.test)
        meta = json.loads((self.dest / "record.json").read_bytes())
        self.assertEqual(meta["expected"], [1, 9, 9])
        self.assertIn("workload_sha256", meta)
        self.assertEqual((self.dest / "port.blood").read_bytes(), before)
        report = workload.profile(self.root, self.test)
        self.assertEqual(report["functions"][0]["calls"], 3)
        self.assertGreaterEqual(report["functions"][0]["speedup_ceiling"], 1)

    def test_wrong_file_no_calls_and_failure_never_publish(self):
        for code in [
            "raise SystemExit(1)",
            "def f(x): return x\nf(1)",
            "from model import f\nf('wrong')",
            "from model import f\nf(3)\nassert False",
        ]:
            self.test.write_text(code)
            with self.subTest(code=code), self.assertRaises(ValueError):
                bridge.record_existing(self.dest, self.test)
            self.assertFalse((self.dest / "record.json").exists())

    def test_lossy_arguments_and_interrupted_capture_never_count_as_complete(self):
        self.source.write_text("def f(x: int) -> int: return 7")
        for i, code in enumerate(
            [
                "from model import f\nclass Amount(int): pass\nf(Amount(5))",
                "import sys\nfrom model import f\nf(1)\nsys.setprofile(None)\nf(2)",
            ]
        ):
            dest = self.root / f"incomplete-{i}"
            bridge.create(self.source, "f", dest)
            self.test.write_text(code)
            with self.subTest(code=code), self.assertRaises(ValueError):
                bridge.record_existing(dest, self.test)
            self.assertFalse((dest / "record.json").exists())

    def test_must_reproduce_results_outside_workload(self):
        self.source.write_text("n=1\ndef f(x: int) -> int: return x+n")
        dest = self.root / "second"
        bridge.create(self.source, "f", dest)
        self.test.write_text("import model\nmodel.n=2\nmodel.f(3)")
        with self.assertRaisesRegex(ValueError, "reproduce"):
            bridge.record_existing(dest, self.test)
