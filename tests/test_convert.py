import json
import shutil
import tempfile
import unittest
from pathlib import Path

from blood_anything import bridge, runtime, workflow

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"
NATIVE = shutil.which("blood") and shutil.which("clang")


class Convert(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.source = self.base / "oracle.py"
        self.dest = self.base / "candidate"
        self.source.write_text(
            "def price(x, free): return 0 if free or x>=5000 else 795"
        )

    def test_invalid_choices_do_not_start_work(self):
        for opts in [
            {"count": 0},
            {"inputs": EXAMPLES / "cases.json", "script": EXAMPLES / "exercise.py"},
            {"explicit": "not a contract"},
            {},
        ]:
            with self.subTest(opts=opts), self.assertRaises(ValueError):
                workflow.convert(self.source, "price", self.dest, **opts)
            self.assertFalse(self.dest.exists())

    def test_typed_arrow_inference(self):
        source = self.base / "model.mts"
        source.write_text(
            "export const yes = (s: string, n: number): boolean => s.length > n"
        )
        self.assertEqual(bridge.signature(source, "yes"), (["str", "i64"], "bool"))

    @unittest.skipUnless(NATIVE, "requires native tools")
    def test_automatic_conversion_with_cases_and_checks(self):
        result = workflow.convert(
            self.source,
            "price",
            self.dest,
            inputs=EXAMPLES / "cases.json",
            tests=EXAMPLES / "port_tests.blood",
            rules=EXAMPLES / "properties.json",
            seed=42,
        )
        self.assertEqual(result["translation"], "automatic")
        self.assertEqual(result["status"], "PASS")
        self.assertEqual(result["matched"], 103)
        self.assertEqual(len(result["properties"]), 2)
        self.assertTrue(result["native_tests"])
        self.assertEqual(runtime.call(self.dest, [[5000, False]]), [0])

    @unittest.skipUnless(NATIVE, "requires native tools")
    def test_infer_from_untyped_test_calls_without_modifying_source(self):
        runner = self.base / "exercise.py"
        runner.write_text("from oracle import price\nassert price(100,False)==795")
        before = self.source.read_bytes()
        result = workflow.convert(
            self.source, "price", self.dest, script=runner, seed=21
        )
        self.assertEqual(result["calls"], 1)
        self.assertEqual(result["matched"], 101)
        self.assertIn(
            "workload_sha256", json.loads((self.dest / "record.json").read_bytes())
        )
        self.assertEqual(self.source.read_bytes(), before)
        self.assertFalse((self.dest / ".blood/route.json").exists())

    def test_property_failure_does_not_approve_unchecked_candidate(self):
        bad = self.base / "rules.json"
        bad.write_text('{"free":"result == 0"}')
        result = workflow.convert(
            self.source, "price", self.dest, inputs=EXAMPLES / "cases.json", rules=bad
        )
        self.assertEqual(result["status"], "FAIL")
        self.assertEqual(result["first_violation"]["side"], "original")
        self.assertFalse((self.dest / ".blood/runner").exists())
