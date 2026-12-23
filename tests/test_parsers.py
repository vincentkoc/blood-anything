import importlib.util
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from blood_anything import bridge, draft, parsers, sources, workflow

PARSERS = all(
    importlib.util.find_spec(m)
    for m in (
        "tree_sitter",
        "tree_sitter_typescript",
        "tree_sitter_javascript",
        "tree_sitter_go",
        "tree_sitter_ruby",
    )
)
NATIVE = shutil.which("blood") and shutil.which("clang")
EXAMPLES = Path(__file__).resolve().parents[1] / "examples"


class OptionalParsers(unittest.TestCase):
    def test_explain_missing_optional_extra(self):
        with (
            patch(
                "blood_anything.parsers.importlib.import_module",
                side_effect=ImportError,
            ),
            self.assertRaisesRegex(parsers.MissingParser, r"\[convert\]"),
        ):
            draft.parse(EXAMPLES / "pricing.mts", "shipping")


@unittest.skipUnless(PARSERS, "install blood-anything[convert] for source parsers")
class ForeignDrafts(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def translate(self, ext, code, types):
        source = self.root / ("example." + ext)
        source.write_text(code)
        dest = self.root / ext
        bridge.create(source, "measure", dest, explicit=types, auto=True)
        bridge.record_existing(dest)
        info = workflow.check(dest, "gate", 30, 42)
        self.assertEqual(info["status"], "PASS", info.get("first_mismatch"))
        return info

    def test_named_exports_only_and_no_recovery_from_errors(self):
        for i, (ext, code) in enumerate(
            [
                ("mjs", "function test(x) { return x; }"),
                ("mjs", "export const test = async (x) => x"),
                ("mjs", "export const test = (x) => x ?? 4"),
                ("mts", "export const test = (x: number = 2) => x"),
                ("mjs", "export function test(x){ console.log(x); return x }"),
                ("mts", "export function test(x:number) { return x; X }"),
                (
                    "go",
                    "package p\nfunc test(a int) int { if x:=a; x<1 {return 0};return 1 }",
                ),
                ("go", "package p\nfunc test(x int) int {return x+}"),
                ("rb", 'def test(x)\n "#{x}"\nend'),
                ("rb", "def test(x)\n x.times { puts x }\n x\nend"),
            ]
        ):
            path = self.root / f"bad{i}.{ext}"
            path.write_text(code)
            with self.subTest(code=code), self.assertRaises(draft.Unsupported):
                draft.translate(path, "test", ["i64"], "i64")

    def test_cut_points_across_languages(self):
        for ext in ["mjs", "mts", "rb", "go"]:
            name = "Shipping" if ext == "go" else "shipping"
            self.assertEqual(
                sources.boundaries(EXAMPLES / f"pricing.{ext}", name), [(0, 5000)]
            )

    @unittest.skipUnless(NATIVE and shutil.which("node"), "requires Blood and Node")
    def test_javascript_counts_surrogate_pairs_as_two(self):
        self.translate("mjs", "export const measure = s => s.length;", "str->i64")

    @unittest.skipUnless(NATIVE and shutil.which("node"), "requires Blood and Node")
    def test_typescript_early_returns_and_methods(self):
        self.translate(
            "mts",
            """export function measure(s: string): boolean {
            const ok = s.includes("a") || s.startsWith("猫");
            if (!ok) return false;
            return s.length > 0;
        }""",
            None,
        )

    @unittest.skipUnless(NATIVE and shutil.which("go"), "requires Blood and Go")
    def test_go_length_and_signed_division(self):
        self.translate(
            "go",
            """package demo
import "strings"
func measure(s string, x int) int {
    value := len(s)
    if strings.HasSuffix(s,"a") { return value }
    return x/3 + value
}""",
            None,
        )

    @unittest.skipUnless(NATIVE and shutil.which("ruby"), "requires Blood and Ruby")
    def test_ruby_floor_and_implicit_return(self):
        self.translate(
            "rb",
            """def measure(s, x)
  return x / -3 if s.start_with?("a")
  s.length + x % 5
end""",
            "str,i64->i64",
        )
