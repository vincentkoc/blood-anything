import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from blood_anything import native


class RunnerTests(unittest.TestCase):
    @patch("blood_anything.native.run")
    def test_protocol_is_per_call_and_never_writes_inputs(self, run):
        with tempfile.TemporaryDirectory() as tmp:
            run.return_value = '"hello"\n'
            self.assertEqual(native.replay(Path(tmp), [["猫", True]], "str"), ["hello"])
            self.assertEqual(
                json.loads(run.call_args.args[-1]), [{"a0": "猫", "a1": True}]
            )
            self.assertEqual(list(Path(tmp).iterdir()), [])

    @patch("blood_anything.native.run")
    def test_extra_output_and_wrong_exact_types_are_errors(self, run):
        for output in ["true\n", "1\n2\n", "noise", "1.0\n", ""]:
            run.return_value = output
            with self.subTest(output=output), self.assertRaises(ValueError):
                native.replay(Path.cwd(), [[1]], "i64")
