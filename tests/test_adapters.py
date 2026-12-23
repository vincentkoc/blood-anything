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
