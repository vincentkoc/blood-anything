import io
import shutil
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

from blood_anything import bridge, cases, cli, evidence, runtime, sources, workflow


class InputDomains(unittest.TestCase):
    def test_boundaries_without_close_recording(self):
        source = Path(__file__).resolve().parents[1] / "examples/pricing.py"
        cuts = sources.boundaries(source, "shipping")
        self.assertEqual(cuts, [(0, 5000)])
        fresh, near = cases.generate([[0, False]], 5, 7, boundaries=cuts)
        self.assertIn([5000, False], near)
        self.assertTrue(set(map(tuple, fresh)).isdisjoint(map(tuple, near)))

    def test_exhaust_finite_domains_and_constrain_wide_domains(self):
        fresh, near = cases.generate([[3, False]], 50, 7, limits=[3, 6])
        self.assertEqual(len(fresh + near), 7)
        fresh, near = cases.generate([[10000, ""]], 50, 7, limits=[10000, 20000])
        self.assertTrue(all(10000 <= n <= 20000 for n, _ in fresh + near))
        for bounds in [[True, 2], [-3, -4], [0, 2**32], [4, 5]]:
            with self.assertRaises(ValueError):
                cases.generate([[3]], 10, 7, limits=bounds)

    @unittest.skipUnless(
        shutil.which("blood") and shutil.which("clang"), "requires native tools"
    )
    def test_runtime_rejects_inputs_beyond_checked_contract(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / "adder.py"
            source.write_text("def add(a: int,b: int) -> int: return a+b")
            port = Path(tmp) / "port"
            bridge.create(source, "add", port, auto=True, limits=[0, 4])
            bridge.record_existing(port)
            report = workflow.check(port, "gate", 50, 42)
            self.assertEqual(report["distinct"], 25)
            for command in ("diff", "gate"):
                output = io.StringIO()
                with self.subTest(command=command), redirect_stdout(output):
                    self.assertEqual(cli.main([command, str(port)]), 0)
                self.assertIn(
                    "[integer inputs 0..4]", output.getvalue().splitlines()[0]
                )
            self.assertEqual(
                evidence.confidence(port)["domain"], "all inputs in recorded range"
            )
            self.assertEqual(runtime.call(port, [[4, 4]]), [8])
            with self.assertRaisesRegex(ValueError, "outside recorded"):
                runtime.call(port, [[5, 0]])
