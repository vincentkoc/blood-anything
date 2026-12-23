import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from blood_anything import bind, call, runtime, workflow
from examples import pricing

EXAMPLES = Path(pricing.__file__).parent


@unittest.skipUnless(
    shutil.which("blood") and shutil.which("clang"), "requires Blood and Clang"
)
class Cutover(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / "port"
        workflow.record(
            Path(pricing.__file__), "shipping", EXAMPLES / "cases.json", self.root, True
        )
        self.bound = bind(pricing.shipping, self.root)

    def test_live_switch_recheck_and_rollback(self):
        self.assertEqual(self.bound(1, member=False), 795)
        with self.assertRaisesRegex(ValueError, "run gate"):
            runtime.switch(self.root, "native")
        workflow.check(self.root, "gate", 12, 42)
        self.assertEqual(call(self.root, [[5000, False], [99, False]]), [0, 795])
        with self.assertRaises(ValueError):
            call(self.root, [[True, 1]])
        runtime.switch(self.root, "shadow")
        with (
            patch("blood_anything.native.replay", return_value=[1200]),
            self.assertWarnsRegex(RuntimeWarning, "shadow mismatch"),
        ):
            self.assertEqual(self.bound(5000, False), 0)
        with (
            patch("blood_anything.native.replay", side_effect=ValueError("bad")),
            self.assertWarnsRegex(RuntimeWarning, "shadow error"),
        ):
            self.assertEqual(self.bound(1, False), 795)
        runtime.switch(self.root, "native")
        with patch("blood_anything.native.replay", wraps=runtime.native.replay) as run:
            self.assertEqual(self.bound(member=True, subtotal=0), 0)
            run.assert_called_once()
        with self.assertRaises(ValueError):
            self.bound(1, 0)
        with self.assertRaisesRegex(ValueError, "binding"):
            bind(self.other_function, self.root)(0, False)
        info = self.root / "gate.json"
        report = json.loads(info.read_bytes())
        report["gate_id"] = "other"
        info.write_text(json.dumps(report))
        with self.assertRaisesRegex(ValueError, "gate changed"):
            self.bound(1, False)
        info.unlink()
        runtime.switch(self.root, "original")
        self.assertEqual(self.bound(1, False), 795)

    @staticmethod
    def other_function(subtotal, member):
        return 0
