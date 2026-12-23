import shutil
import tempfile
import unittest
from pathlib import Path

from blood_anything import bridge, draft, workflow

NATIVE = shutil.which("blood") and shutil.which("clang")


class Translation(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.source = self.root / "model.py"

    def run_port(self, code, limits=None):
        self.source.write_text(code, encoding="utf-8")
        dest = self.root / "port"
        bridge.create(self.source, "model", dest, auto=True, limits=limits)
        bridge.record_existing(dest)
        result = workflow.check(dest, "gate", 80, 123)
        self.assertEqual(result["status"], "PASS", result.get("first_mismatch"))
        return (dest / "port.blood").read_text()

    def test_explicit_rejections_have_locations(self):
        bodies = [
            "return name_from_another_module",
            "print(x)\n    return x",
            "return x // x",
            "return x / 2",
            "return x % 0",
            "return x if x else 1",
            "return model(x)",
            "if x > 0:\n        return x",
            "return repr(x)",
            "return x**3",
        ]
        for body in bodies:
            self.source.write_text("def model(x: int) -> int:\n    " + body)
            with (
                self.subTest(body=body),
                self.assertRaisesRegex(draft.Unsupported, "line"),
            ):
                draft.translate(self.source, "model", ["i64"], "i64")
        self.assertFalse((self.root / "port").exists())

    def test_static_lowering_does_not_import_source(self):
        self.source.write_text("raise Exception('no')\ndef model(x): return x-1")
        self.assertIn("a0 - 1", draft.translate(self.source, "model", ["i64"], "i64"))

    @unittest.skipUnless(NATIVE, "requires Blood")
    def test_guards_locals_chains_and_shared_helpers(self):
        self.run_port("""def price(n: int) -> int:
    return min(1000, max(0, n))

def model(x: int, member: bool) -> int:
    fee: int = price(x)
    if member or 4 <= x < 12:
        return 0
    if x < 0:
        return price(abs(x))
    else:
        return fee
""")

    @unittest.skipUnless(NATIVE, "requires Blood")
    def test_python_flooring_for_negative_dividends_and_divisors(self):
        self.run_port("""def model(x: int) -> int:
    return (x // -7) + (x % -7) + (x // 5) - (x % 5)
""")

    @unittest.skipUnless(NATIVE, "requires Blood")
    def test_strings_quotes_interpolation_and_membership(self):
        self.run_port(r"""def model(s: str) -> str:
    clean = s.replace("a", "Z")
    if s.startswith("a") or "猫" in s or s.endswith("!"):
        return clean + "\n$literal"
    return "$" + clean + '"'
""")

    @unittest.skipUnless(NATIVE, "requires Blood")
    def test_python_counts_code_points(self):
        self.run_port("def model(s: str) -> int: return len(s)")
