import shutil
import unittest

from blood_anything import native, selftest


class SelfTest(unittest.TestCase):
    def test_effect_screen_is_lexical(self):
        native.screen('pub fn port(x: str) -> str { "needs" } // std.sys.Stdio')
        for code in [
            "extern service S",
            "provide { std.sys.Host }",
            "std.os.print",
            "needs { IO }",
        ]:
            with self.assertRaisesRegex(ValueError, "effect"):
                native.screen(code)

    @unittest.skipUnless(
        shutil.which("blood") and shutil.which("clang"), "requires native tools"
    )
    def test_real_drill(self):
        report = selftest.run()
        missing = [item["name"] for item in report["checks"] if not item["passed"]]
        self.assertEqual(missing, [])
        self.assertGreaterEqual(report["total"], 15)
