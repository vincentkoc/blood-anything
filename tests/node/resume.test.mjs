import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync, readFileSync, rmSync } from "node:fs";
import { save, readJson } from "../../cli/system.mjs";
import { status } from "../../cli/status.mjs";
import { batch } from "../../cli/batch.mjs";
import { project } from "./fixture.mjs";

test("resume preserves passing gates and repairs failed implementations at the same seed", async (t) => {
  const { base, dir, src } = project(t);
  const file = join(base, "m.json"),
    starter = join(base, "wrong.blood");
  const item = { source: "source.mts", function: "fee", count: 2 };
  writeFileSync(starter, "pub fn port(x: i64) -> bool { x > 0 }");
  save(file, {
    schema: 1,
    units: [
      { ...item, id: "a" },
      { ...item, id: "b", port: "wrong.blood" },
    ],
  });
  const run = () => batch([file, dir], { resume: true });
  const start = await batch([file, dir]);
  assert.equal(start.passed, 1);
  const recording = join(dir, "b", "record.json");
  const bytes = readFileSync(recording);
  writeFileSync(
    join(dir, "b", "port.blood"),
    "pub fn port(x: i64) -> bool { x >= 0 }",
  );
  const result = await run();
  assert.equal(result.status, "PASS");
  assert.equal(result.units[0].gate_id, start.units[0].gate_id);
  assert.equal(result.units[0].action, "reused");
  assert.equal(result.units[1].seed, start.units[1].seed);
  assert.equal(result.units[1].action, "rechecked");
  assert.deepEqual(readFileSync(recording), bytes);
  const path = join(dir, "batch.json"),
    prior = readFileSync(path);
  writeFileSync(src, readFileSync(src, "utf8") + "// drift");
  await assert.rejects(run(), /inputs changed/);
  assert.deepEqual(readFileSync(path), prior);
});
test("lost units and changed seed locks cannot be silently rebuilt", async (t) => {
  const { base, dir } = project(t);
  const file = join(base, "units.json");
  save(file, {
    schema: 1,
    units: [
      { id: "test", function: "fee", source: "source.mts", count: 2, seed: 0 },
    ],
  });
  await batch([file, dir]);
  rmSync(join(dir, "test"), { recursive: true });
  assert.equal(status(dir).counts.missing, 1);
  const resultsPath = join(dir, "batch.json");
  const interrupted = readJson(resultsPath);
  interrupted.units[0].status = "PENDING";
  save(resultsPath, interrupted);
  const result = await batch([file, dir], { resume: true });
  assert.equal(result.status, "FAIL");
  assert.match(result.units[0].error, /missing recorded/);
  const path = join(dir, "manifest.lock.json"),
    lock = readJson(path);
  lock.units[0].seed = 5;
  save(path, lock);
  await assert.rejects(batch([file, dir], { resume: true }), /lock changed/);
});
