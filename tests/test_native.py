import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from blood_anything import native


class RunnerTests(unittest.TestCase):
    @patch("platform.system", return_value="Linux")
    def test_compiler_target_is_scoped_to_x86_64(self, system):
        env = {"LANG": "C"}
        with patch("platform.machine", return_value="x86_64"):
            self.assertEqual(native.compiler_env(env), {**env, "BLOOD_CPU": "generic"})
            selected = {**env, "BLOOD_CPU": "custom"}
            self.assertIs(native.compiler_env(selected), selected)
        with patch("platform.machine", return_value="aarch64"):
            self.assertIs(native.compiler_env(env), env)

    def test_shared_template_emits_scalars_and_leaves_user_markers_alone(self):
        text = native.harness("// @WRITE@", ["bool"], "i64")
        self.assertEqual(text.count("@WRITE@"), 1)
        self.assertIn("std.sys.Stdio.write_out(std.json.encode(result))?", text)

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

    @patch("blood_anything.native.run")
    def test_native_receipt_needs_a_real_pass(self, run):
        observation = {"engine": "native", "stop": "Complete", "ran": 1}
        chosen = {
            "engine": "native",
            "cached": False,
            "refusal": "",
            "observation": observation,
        }
        data = {
            "requested_engine": "native",
            "choices": [chosen],
            "ok": True,
            "exit_code": 0,
            "picked": 1,
            "executed": 1,
            "passed": 1,
            "cached": 0,
            "skipped": 0,
            "refused": 0,
            "omitted": 0,
            "failed": 0,
        }
        run.return_value = json.dumps(data)
        self.assertEqual(native.test_port(Path.cwd()), 1)
        for changes in (
            {"picked": 0, "executed": 0, "passed": 0},
            {"cached": 1, "executed": 0},
            {"skipped": 1},
            {"refused": 1},
            {"omitted": 1},
            {"failed": 1},
            {"picked": True, "executed": True, "passed": True},
            {"passed": 1.0},
            {"exit_code": False},
            {"cached": None},
            {"requested_engine": "vm"},
            {"choices": []},
            {"choices": [{**chosen, "cached": True}]},
            {"choices": [{**chosen, "observation": None}]},
            *(
                {"choices": [{**chosen, "observation": {**observation, **wrong}}]}
                for wrong in (
                    {"ran": True},
                    {"ran": 0},
                    {"stop": "Timeout"},
                    {"engine": "vm"},
                )
            ),
        ):
            run.return_value = json.dumps({**data, **changes})
            with self.assertRaisesRegex(ValueError, "every native test"):
                native.test_port(Path.cwd())
