import json
import shutil
import tempfile
import unittest
from pathlib import Path

from blood_anything import properties, workflow

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"


class Properties(unittest.TestCase):
    def test_safe_typed_predicates(self):
        props = {"escaped": "'<' not in result and len(result) >= len(a0)"}
        self.assertIsNone(properties.evaluate(props, [["<"]], ["&lt;"], "original"))
        self.assertEqual(
            properties.evaluate(props, [["<"]], ["<"], "port")["side"], "port"
        )
        for expression in [
            "result.__class__",
            "print(result)",
            "result == True",
            "a0 > 3",
            "result[0]",
            "result",
            "result in [False, 1]",
        ]:
            with self.subTest(expression=expression), self.assertRaises(ValueError):
                properties.evaluate({"p": expression}, [[1]], [1], "port")

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.port = Path(temp.name) / "port"
        workflow.record(
            EXAMPLES / "pricing.py",
            "shipping",
            EXAMPLES / "cases.json",
            self.port,
            True,
        )

    def test_reject_false_rule_without_mutating_then_freeze_once(self):
        path = self.port / "bad.json"
        path.write_text('{"free": "result == 0"}')
        baseline = (self.port / "record.json").read_bytes()
        self.assertEqual(properties.freeze(self.port, path)["status"], "FAIL")
        self.assertEqual(baseline, (self.port / "record.json").read_bytes())
        properties.freeze(self.port, EXAMPLES / "properties.json")
        with self.assertRaisesRegex(ValueError, "already frozen"):
            properties.freeze(self.port, EXAMPLES / "properties.json")

    @unittest.skipUnless(
        shutil.which("blood") and shutil.which("clang"), "requires native tools"
    )
    def test_false_on_held_out_original_blocks_even_a_matching_port(self):
        rule = self.port / "bad.json"
        rule.write_text(json.dumps({"boundary": "(result == 0) == (a1 or a0 > 5000)"}))
        properties.freeze(self.port, rule)
        (self.port / "port_tests.blood").write_bytes(
            (EXAMPLES / "port_tests.blood").read_bytes()
        )
        report = workflow.check(self.port, "gate", 50, 42)
        self.assertEqual(report["status"], "FAIL")
        self.assertEqual(report["first_violation"]["args"], [5000, False])
        self.assertEqual(report["first_violation"]["side"], "original")
        self.assertEqual(report["matched"], 103)
        self.assertTrue(report["native_tests"])
        self.assertFalse((self.port / ".blood/runner").exists())
