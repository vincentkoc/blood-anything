import shutil
import tempfile
import unittest
from pathlib import Path

from blood_anything import sources

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"


class Adapters(unittest.TestCase):
    def test_discovery(self):
        names = {row["path"]: row["name"] for row in sources.analyze(EXAMPLES)}
        self.assertEqual(names["pricing.go"], "Shipping")
        self.assertEqual(names["pricing.rb"], "shipping")

    def exercise(self, suffix, name, body, bad, noisy):
        results = sources.observe(
            EXAMPLES / f"pricing.{suffix}", name, [[5000, False], [1, False]]
        )
        self.assertEqual(results, [0, 795])
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / ("src." + suffix)
            path.write_text(body)
            values = ['a\n"猫', "🍎", "\u2028", "", "a&b"]
            self.assertEqual(
                sources.observe(path, "echo", [[v] for v in values]), values
            )
            for code in [bad, noisy]:
                path.write_text(code)
                with self.subTest(code=code), self.assertRaises(ValueError):
                    sources.observe(path, "echo", [["v"]])

    @unittest.skipUnless(shutil.which("ruby"), "requires Ruby")
    def test_ruby(self):
        self.exercise(
            "rb",
            "shipping",
            "def echo(x); x; end",
            "def echo(x); []; end",
            "def echo(x); puts x; x; end",
        )

    @unittest.skipUnless(shutil.which("ruby"), "requires Ruby")
    def test_ruby_string_mutation_is_observable(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "mutate.rb"
            src.write_text("def f(x); x.replace('other'); 1; end")
            with self.assertRaisesRegex(ValueError, "input mutation"):
                sources.observe(src, "f", [["hello"]])

    def test_stderr_is_an_effect_and_empty_success_is_not_an_answer(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "f.py"
            src.write_text("import sys\ndef f(s): print(s,file=sys.stderr); return s")
            with self.assertRaisesRegex(ValueError, "stderr"):
                sources.observe(src, "f", [["hello"]])
            src.write_text("import sys\nsys.exit(0)")
            with self.assertRaisesRegex(ValueError, "invalid observation output"):
                sources.observe(src, "f", [["hello"]])

    @unittest.skipUnless(shutil.which("go"), "requires Go")
    def test_go(self):
        self.exercise(
            "go",
            "Shipping",
            "package p\nfunc echo(x string) string {return x}",
            "package p\nfunc echo(x string) int64 {return 1<<40}",
            'package p\nimport "fmt"\nfunc echo(x string) string {fmt.Print(x);return x}',
        )
        with self.assertRaises(ValueError):
            sources.observe(EXAMPLES / "pricing.go", "Shipping()", [[1, False]])
