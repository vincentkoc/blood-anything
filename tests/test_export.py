import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from blood_anything import bridge, runtime, workflow


@unittest.skipUnless(
    all(shutil.which(k) for k in ("blood", "clang", "node")),
    "requires native tools and Node",
)
class Export(unittest.TestCase):
    def test_node_batch_without_source_toolchain_or_baseline(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "model.py"
            source.write_text(
                "def choose(x: int, s: str, b: bool) -> str: return s if b or x > 2 else s"
            )
            dest = root / "work"
            bridge.create(source, "choose", dest, auto=True, limits=[0, 10])
            bridge.record_existing(dest)
            bundle = root / "bundle"
            with self.assertRaisesRegex(ValueError, "run gate"):
                runtime.export(dest, bundle)
            workflow.check(dest, "gate", 10, 42)
            report = runtime.export(dest, bundle)
            self.assertEqual(
                {p.name for p in bundle.iterdir()},
                {"runner", "index.mjs", "contract.json"},
            )
            with self.assertRaisesRegex(ValueError, "already exists"):
                runtime.export(dest, bundle)
            source.unlink()
            contract = json.loads((bundle / "contract.json").read_bytes())
            self.assertEqual(contract["binary_sha256"], report["binary_sha256"])
            script = """
import {port,batch} from "./index.mjs";
import assert from "node:assert/strict";
assert.equal(port(0,'猫',true),'猫');
assert.deepEqual(batch([[1, '🍏', false], [7, '', true]]), ['🍏','']);
for (const invalid of [true, -0, 11, 1.1, null]) {
  assert.throws(() => port(invalid,'',false),TypeError);
}
assert.throws(() => port(1),TypeError);
"""
            subprocess.run(
                ["node", "--input-type=module", "-e", script],
                cwd=bundle,
                check=True,
                timeout=30,
            )
            (bundle / "runner").write_bytes(b"broken")
            subprocess.run(
                [
                    "node",
                    "--input-type=module",
                    "-e",
                    "import {port} from './index.mjs'; import assert from 'node:assert/strict'; assert.throws(()=>port(1,'',true),/changed/);",
                ],
                cwd=bundle,
                check=True,
                timeout=30,
            )
