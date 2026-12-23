import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { compare, diagnose } from "../../cli/compare.mjs";
import { fixture } from "./fixture.mjs";

test("a comparison accounts for every result exactly once", () => {
  const args = [[-1], [0], [1]],
    expected = [false, true, true];
  const report = compare(
    args,
    expected,
    [false, false, true],
    { recorded: 1, fresh: 1, near: 1 },
    "bool",
  );
  assert.equal(report.status, "FAIL");
  assert.deepEqual(report.matched_by_group, { recorded: 1, fresh: 0, near: 1 });
  assert.deepEqual(report.first_mismatch, {
    index: 1,
    group: "fresh",
    args: [0],
    expected: true,
    actual: false,
  });
  for (const groups of [
    { recorded: 2 },
    { recorded: 4 },
    { recorded: -1, fresh: 4 },
  ])
    assert.throws(
      () => compare(args, expected, expected, groups, "bool"),
      /comparison groups/,
    );
  assert.throws(
    () => compare(args, expected, [false, 1, true], { recorded: 3 }, "bool"),
    /result type/,
  );
});

test("build and diff diagnose a broken port without approving it", async (t) => {
  const { dir } = await fixture(t);
  assert.equal((await diagnose(dir, "build")).status, "BUILT");
  writeFileSync(
    join(dir, "port.blood"),
    "pub fn port(a0: i64) -> bool { return a0 > 0; }\n",
  );
  const report = await diagnose(dir, "diff");
  assert.equal(report.status, "FAIL");
  assert.deepEqual(report.first_mismatch.args, [0]);
  assert.equal(existsSync(join(dir, "gate.json")), false);
});
