import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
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
  const starter = readFileSync(join(dir, "cases.json"));
  const trace = workload(script, src, "fee");
  writeFileSync(script, "from source import fee\nfee(4)");
  await assert.rejects(record(dir, trace), /workload changed/);
  assert.deepEqual(readFileSync(join(dir, "cases.json")), starter);
  await record(dir, script);
  assert.deepEqual(load(dir).rows, [[4]]);
  writeFileSync(script, "from source import fee\nfee(5)");
  assert.throws(() => load(dir), /workload changed/);
  rmSync(script);
  assert.throws(() => load(dir));
});

test("a trusted workload changing fixtures cannot accidentally publish a recording", async (t) => {
  const { base, src, dir } = project(
    t,
    "def fee(x: int) -> int: return x",
    "source.py",
  );
  const script = join(base, "exercise.py");
  writeFileSync(
    script,
    "from source import fee\nfrom pathlib import Path\nfee(3)\n(Path(__file__).parent / 'work/cases.json').write_text('[[9]]')",
  );
  await prepare([src, "fee", dir], { draft: true });
  await assert.rejects(record(dir, script), /changed during recording/);
  assert.equal(existsSync(join(dir, "record.json")), false);
  assert.equal(readFileSync(join(dir, "cases.json"), "utf8"), "[[9]]");
});
