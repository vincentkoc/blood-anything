import json
import shutil
import tempfile
import unittest
from pathlib import Path

from blood_anything import bridge, planning, workflow

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"


class Plan(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.source = self.root / "logic.py"

    def test_static_decisions_are_actionable(self):
        self.source.write_text("""raise Exception("do not run")
def fee(x: int) -> int: return max(0,x)
def other(x: int) -> int: return pow(x,3)
def mystery(x): return x
async def task(x): return x
def empty(): return 1
""")
        info = planning.plan(self.root)
        self.assertEqual(
            info["counts"],
            {"automatic": 1, "manual": 1, "needs_types": 1, "outside_contract": 2},
        )
        self.assertEqual(
            planning.plan(self.source, "mystery", "int->int")["counts"],
            {"automatic": 1},
        )
        with self.assertRaises(ValueError):
            planning.plan(self.root, "fee", "int->int")
        self.assertEqual(list(self.root.iterdir()), [self.source])

    def test_skipped_syntax_and_local_initializers(self):
        self.source.write_text("def invalid(")
        module = self.root / "logic.mts"
        module.write_text("""
export function decide(x: number): boolean {
    const stop: number = 2;
    return x <= stop;
}
export function modify(x: number): number {
    this.count = x;
    return x;
}
""")
        info = planning.plan(self.root)
        self.assertEqual(
            info["skipped"], [{"path": "logic.py", "line": 1, "reason": "SyntaxError"}]
        )
        entries = {row["name"]: row for row in info["entries"]}
        self.assertIn(entries["decide"]["decision"], ("automatic", "needs_parser"))
        self.assertEqual(entries["modify"]["decision"], "outside_contract")
        with self.assertRaisesRegex(ValueError, "SyntaxError"):
            planning.plan(self.source)

    def test_failed_gate_keeps_reproduction_flags(self):
        dest = self.root / "port"
        bridge.create(EXAMPLES / "pricing.py", "shipping", dest)
        bridge.record_existing(dest)
        (dest / "port.blood").write_text("pub fn port() needs { std.sys.Stdio } {}")
        with self.assertRaisesRegex(ValueError, "pure port"):
            workflow.check(dest, "gate", 123, 0)
        self.assertEqual(
            planning.brief(dest)["argv"][-4:], ["--seed", "0", "--count", "123"]
        )

    def test_brief_records_and_stubs(self):
        dest = self.root / "port"
        bridge.create(EXAMPLES / "pricing.py", "shipping", dest)
        self.assertEqual(planning.brief(dest)["stage"], "record")
        bridge.record_existing(dest)
        self.assertEqual(planning.brief(dest)["stage"], "implement")
        (dest / "port.blood").write_text("code")
        self.assertEqual(planning.brief(dest)["stage"], "gate")
        (dest / "gate.json").write_text('{"schema":1,"status":"RUNNING"}')
        self.assertIsNone(planning.brief(dest)["argv"])

    @unittest.skipUnless(
        shutil.which("blood") and shutil.which("clang"), "requires native tools"
    )
    def test_repair_resume_and_pass_never_expose_calls(self):
        dest = self.root / "a space"
        workflow.convert(
            EXAMPLES / "pricing.py",
            "shipping",
            dest,
            inputs=EXAMPLES / "cases.json",
            port=EXAMPLES / "wrong.blood",
            count=35,
            seed=11,
        )
        info = planning.brief(dest)
        self.assertEqual(info["stage"], "repair")
        self.assertNotIn("5000", json.dumps(info))
        self.assertEqual(
            info["argv"],
            ["blood-anything", "gate", str(dest), "--seed", "11", "--count", "35"],
        )
        (dest / "port.blood").write_bytes((EXAMPLES / "shipping.blood").read_bytes())
        self.assertEqual(planning.brief(dest)["stage"], "recheck")
        workflow.check(dest, "gate", 35, 11)
        self.assertEqual(planning.brief(dest)["stage"], "passed")
        (dest / ".blood/runner").unlink()
        self.assertEqual(planning.brief(dest)["stage"], "recheck")
