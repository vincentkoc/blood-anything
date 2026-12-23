import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from blood_anything import library, unit, workflow

NATIVE = shutil.which("blood") and shutil.which("clang")


class Library(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source = self.root / "origin.py"
        self.work = self.root / "work"
        self.output = self.root / "badges"
        self.source.write_text(
            'def badge(n: int, s: str) -> str:\n    return "VIP " + s if n >= 4 else s'
        )

    def test_package_names_and_existing_targets(self):
        for name in ["std", "replay", "a.b", "1pkg", 'x"', "../outside", ""]:
            with (
                self.subTest(name=name),
                self.assertRaisesRegex(ValueError, "package name"),
            ):
                library.export(self.work, self.output, name)
        with self.assertRaisesRegex(ValueError, "already exists"):
            library.export(self.work, self.root)
        self.assertFalse(self.output.exists())

    @unittest.skipUnless(NATIVE, "needs Blood and Clang")
    def test_import_approved_code_without_inputs_or_runtime(self):
        inputs = self.root / "args.json"
        inputs.write_text('[[0,"private example"],[4,"a"]]')
        report = workflow.convert(
            self.source, "badge", self.work, inputs=inputs, limits=[0, 5], seed=0
        )
        emitted = library.export(self.work, self.output, "badges")
        self.assertEqual(emitted["consumer_matches"], report["total"])
        self.assertEqual(emitted["entry"], "badges.port")
        self.assertEqual(emitted["int_range"], [0, 5])
        self.assertEqual(
            {p.name for p in self.output.iterdir()},
            {"lib.blood", "package.blood", "contract.json"},
        )
        for path in self.output.iterdir():
            self.assertNotIn("private example", path.read_text())
            self.assertNotIn(str(self.source), path.read_text())
        self.assertEqual(
            unit.digest((self.output / "lib.blood").read_bytes()),
            emitted["files"]["lib.blood"],
        )
        self.source.unlink()
        shutil.rmtree(self.work)
        (self.output / "consumer_tests.blood").write_text(
            'namespace badges\n\ntest "standalone" {\n    assert port(4, "猫") == "VIP 猫"\n}\n'
        )
        subprocess.run(
            ["blood", "test"],
            cwd=self.output,
            capture_output=True,
            check=True,
            timeout=120,
        )

    @unittest.skipUnless(NATIVE, "needs Blood and Clang")
    def test_no_export_for_changed_probes_or_port(self):
        workflow.convert(self.source, "badge", self.work, seed=0)
        receipt = self.work / "gate.json"
        report = json.loads(receipt.read_bytes())
        with (
            patch("blood_anything.workflow.cases.generate", return_value=([], [])),
            self.assertRaisesRegex(ValueError, "reproduce"),
        ):
            library.export(self.work, self.output)
        self.assertFalse(self.output.exists())
        report["compiler"] = "another version"
        unit.save(receipt, report)
        with self.assertRaisesRegex(ValueError, "compiler changed"):
            library.export(self.work, self.output)
        (self.work / "port.blood").write_text("// changed")
        with self.assertRaisesRegex(ValueError, "stale"):
            library.export(self.work, self.output)
        self.assertFalse(self.output.exists())
