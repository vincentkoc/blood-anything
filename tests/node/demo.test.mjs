import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { existsSync, readFileSync, renameSync } from "node:fs";
import { boundaryFailure, demo, renderDemo } from "../../cli/demo.mjs";
import { call } from "../../cli/deliver.mjs";
import { run, readJson } from "../../cli/system.mjs";
import { project } from "./fixture.mjs";

test("demo distinguishes a precise compiled mismatch from a tool failure", () => {
  const row = { group: "near", args: [5000, false], expected: 0, actual: 795 };
  const receipt = {
    status: "FAIL",
    total: 103,
    matched: 102,
    matched_by_group: { recorded: 3 },
    first_mismatch: row,
  };
  assert.deepEqual(boundaryFailure(receipt), row);
  for (const patch of [
    { status: "ERROR" },
    { matched: 101 },
    { status: "PASS" },
    { matched_by_group: { recorded: 2 } },
    { first_mismatch: null },
    ...[
      { group: "fresh" },
      { expected: 795 },
      { actual: 0 },
      { args: [5000, true] },
    ].map((value) => ({ first_mismatch: { ...row, ...value } })),
  ])
    assert.throws(
      () => boundaryFailure({ ...receipt, ...patch }),
      /shipping boundary/,
    );
});
test("preparation needs no compiler and explains how to finish", async (t) => {
  const { dir } = project(t);
  const report = await demo([dir], { language: "go", "prepare-only": true });
  assert.match(renderDemo(report), /Prepared files only/);
  assert.equal(existsSync(join(dir, "work")), false);
  assert.equal(existsSync(join(dir, "broken")), false);
  assert.equal(existsSync(join(dir, ".agents")), false);
  assert.ok(
    readFileSync(join(dir, "README.md"), "utf8").includes(
      "pricing.go Shipping",
    ),
  );
});
for (const language of ["javascript", "rust"])
  test("demo verifies independent callers for " + language, async (t) => {
    const { base } = project(t);
    const dir = join(base, "local trip");
    const report = await demo([dir], { language });
    assert.equal(report.status, "PASS");
    assert.equal(report.matched, 103);
    assert.equal(report.rejected, 103);
    assert.deepEqual(report.counterexample.args, [5000, false]);
    assert.equal(report.consumer_matches, 103);
    assert.match(renderDemo(report), /expected 0, got 795/);
    assert.throws(
      () => call(join(dir, "broken"), [[5000, false]]),
      /not passed/,
    );
    assert.deepEqual(call(join(dir, "work"), [[5000, false]]), [0]);
    for (const name of ["client", "fees"])
      assert.equal(
        readJson(join(dir, name, "contract.json")).gate_id,
        report.gate_id,
      );
    await assert.rejects(demo([dir]), /already exists/);
    renameSync(join(dir, report.source), join(dir, "archived"));
    renameSync(join(dir, "work"), join(dir, "offline"));
    assert.match(
      run(process.execPath, ["check.mjs"], { cwd: dir }).toString(),
      /boundary verified/,
    );
  });
