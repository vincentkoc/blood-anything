import shutil
import tempfile
import unittest
from pathlib import Path

from blood_anything import cases, sources, workflow
from tests.test_parsers import PARSERS


class TextProbes(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)

    def test_length_and_literal_candidates_are_valid_and_bounded(self):
        source = self.base / "probe.py"
        source.write_text(r"""
def test(s):
    return len(s) > 4 or 10**6 < len(s) or len(s) == 10000000 or s.startswith("cat") or "dog" in s or s == "fox" or "\0" in s
""")
        hints = sources.boundaries(source, "test")
        _, nearby = cases.generate([["example"]], 40, 8, boundaries=hints)
        texts = {s for (s,) in nearby}
        self.assertTrue(
            {"cat", "dog", "fox", "aaaa", "éééé", "🙂🙂", "🙂🙂🙂🙂"} <= texts
        )
        self.assertTrue(all(len(s) < 1024 and "\0" not in s for s in texts))
        self.assertEqual(cases.types_of(nearby), ["str"])

    @unittest.skipUnless(
        PARSERS and all(shutil.which(k) for k in ("node", "blood", "clang")),
        "requires parsers, Node, Blood and Clang",
    )
    def test_detect_byte_count_instead_of_utf16(self):
        source = self.base / "labels.mts"
        source.write_text("""
export function displayLabel(s: string, featured: boolean): string {
  if (s.length > 4) return "long";
  if (featured) return "* " + s;
  return s;
}
""")
        wrong = self.base / "wrong.blood"
        wrong.write_text("""pub fn port(s: str, featured: bool) -> str {
    if s.len().to_i64() > 4 { return "long" }
    if featured { return std.text.join(["* ", s.clone()], "") }
    return s.clone()
}
""")
        inputs = self.base / "cases.json"
        inputs.write_text('[["x",true],["wire",false],["",true],["large",true]]')
        for port, status in [(wrong, "FAIL"), (None, "PASS")]:
            report = workflow.convert(
                source,
                "displayLabel",
                self.base / status,
                inputs=inputs,
                port=port,
                seed=73,
                count=80,
            )
            self.assertEqual(report["status"], status)
            if status == "FAIL":
                example = report["first_mismatch"]
                self.assertLess(
                    report["matched_by_group"]["near"], report["groups"]["near"]
                )
                self.assertEqual(example["actual"], "long")
                self.assertLessEqual(len(example["args"][0].encode("utf-16-le")), 8)
