import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from blood_anything import unit, workflow

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"


def build(directory, *args):
    (directory / "runner").write_bytes(b"compiled")
    return "test compiler"


class ReceiptTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.port = root / "shipping"
        self.source = root / "pricing.py"
        self.source.write_bytes((EXAMPLES / "pricing.py").read_bytes())
        workflow.record(
            self.source, "shipping", EXAMPLES / "cases.json", self.port, True
        )
        self.receipt = self.port / "gate.json"
        self.enterContext(patch("blood_anything.native.compile_port", build))
        self.replay = self.enterContext(patch("blood_anything.native.replay"))
        self.replay.side_effect = lambda _, rows, kind: [
            0 if member or n >= 5000 else 795 for n, member in rows
        ]

    def gate(self):
        return workflow.check(self.port, "gate", 12, 42)

    def test_evidence_pins_code_and_binary(self):
        report = self.gate()
        self.assertEqual(report, json.loads(self.receipt.read_bytes()))
        target, _ = unit.approved(self.port)
        self.assertEqual(report["matched_by_group"], report["groups"])
        self.assertEqual(report["total"], 27)
        for file in [
            self.port / "port.blood",
            self.port / "record.json",
            target.runtime / "runner",
        ]:
            old = file.read_bytes()
            file.write_bytes(old + b" ")
            with self.subTest(file=file), self.assertRaises(ValueError):
                unit.approved(self.port)
            file.write_bytes(old)

    def test_failed_and_interrupted_checks_invalidate_previous_approval(self):
        self.gate()
        self.replay.side_effect = lambda _, rows, kind: [42] * len(rows)
        self.assertEqual(self.gate()["status"], "FAIL")
        with self.assertRaisesRegex(ValueError, "did not pass"):
            unit.approved(self.port)
        self.replay.side_effect = ValueError("boom")
        with self.assertRaisesRegex(ValueError, "boom"):
            self.gate()
        self.assertEqual(json.loads(self.receipt.read_bytes())["status"], "ERROR")
        with self.assertRaisesRegex(ValueError, "did not pass"):
            unit.approved(self.port)

    def test_gate_detects_order_dependence_even_when_baseline_still_matches(self):
        self.source.write_text(
            "state = 0\ndef f(x, y):\n global state\n state += 1\n return state"
        )
        self.port = self.port.parent / "counter"
        workflow.record(self.source, "f", EXAMPLES / "cases.json", self.port)
        (self.port / "port.blood").write_text("placeholder")
        with self.assertRaisesRegex(ValueError, "unstable"):
            self.gate()
        self.replay.assert_not_called()

    def test_mid_check_drift_blocks_publication(self):
        def edit(*args):
            (self.port / "port.blood").write_text("changed")
            return []

        self.replay.side_effect = edit
        with self.assertRaisesRegex(ValueError, "changed during"):
            self.gate()
        self.assertFalse((self.port / ".blood/runner").exists())
