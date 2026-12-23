import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { existsSync, writeFileSync } from "node:fs";
import { save, readJson } from "../../cli/system.mjs";
import { batch } from "../../cli/batch.mjs";
import { approved } from "../../cli/gate.mjs";
import { project } from "./fixture.mjs";

test("a bad implementation or runtime cannot swallow good work elsewhere in a batch", async (t) => {
  const { base, dir } = project(t);
  const file = join(base, "manifest.json");
  const unit = { source: "source.mts", function: "fee", count: 5, seed: 4 };
  writeFileSync(
    join(base, "bad.blood"),
    "pub fn port(x: i64) -> bool { x > 0 }\n",
  );
  writeFileSync(
    join(base, "throws.mts"),
    "throw Error('cannot load'); export const fee=(n:number):boolean=>n>=0;",
  );
  save(file, {
    schema: 1,
    units: [
      { ...unit, id: "broken", port: "bad.blood" },
      { ...unit, id: "throws", source: "throws.mts" },
      { ...unit, id: "good" },
    ],
  });
  const args = [file, dir];
  assert.equal((await batch(args, { "dry-run": true })).status, "PREVIEW");
  assert.equal(existsSync(dir), false);
  const report = await batch(args);
  assert.equal(report.status, "FAIL");
  assert.deepEqual(
    report.units.map((u) => u.status),
    ["FAIL", "ERROR", "PASS"],
  );
  assert.equal(report.passed, 1);
  assert.equal(report.units[0].failed_group, "recorded");
  assert.equal(
    approved(join(dir, "good")).report.gate_id,
    report.units[2].gate_id,
  );
  assert.equal(readJson(join(dir, "batch.json")).status, "FAIL");
  assert.equal(existsSync(join(dir, ".writer")), false);
  await assert.rejects(batch(args), /already exists/);
});
test("a malformed final unit stops the entire batch before allocating its root", async (t) => {
  const { base, dir } = project(t);
  const file = join(base, "manifest.json");
  save(file, {
    schema: 1,
    units: [
      { id: "a", source: "source.mts", function: "fee" },
      { id: "b", source: "missing.mts", function: "fee" },
    ],
  });
  await assert.rejects(batch([file, dir]));
  assert.equal(existsSync(dir), false);
});
