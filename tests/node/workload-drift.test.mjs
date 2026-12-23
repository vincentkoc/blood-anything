import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync, rmSync } from "node:fs";
import { project } from "./fixture.mjs";
import { prepare, load, record } from "../../cli/workspace.mjs";
import { workload } from "../../cli/observe.mjs";

test("workload drift is visible between capture and recording and again on reuse", async (t) => {
  const { base, src, dir } = project(
    t,
    "def fee(x: int) -> int: return x",
    "source.py",
  );
  const script = join(base, "exercise.py");
  writeFileSync(script, "from source import fee\nfee(3)");
  await prepare([src, "fee", dir], { draft: true });
  const trace = workload(script, src, "fee");
  writeFileSync(script, "from source import fee\nfee(4)");
  await assert.rejects(record(dir, trace), /workload changed/);
  await record(dir, script);
  assert.deepEqual(load(dir).rows, [[4]]);
  writeFileSync(script, "from source import fee\nfee(5)");
  assert.throws(() => load(dir), /workload changed/);
  rmSync(script);
  assert.throws(() => load(dir));
});
