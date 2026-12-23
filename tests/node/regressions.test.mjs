import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { fixture } from "./fixture.mjs";
import { gate, planProbes } from "../../cli/gate.mjs";
import { load } from "../../cli/workspace.mjs";
import { freeze } from "../../cli/properties.mjs";

test("a different seed cannot hide a recorded counterexample after repairs or a new property", async (t) => {
  const { dir } = await fixture(t);
  const target = load(dir);
  const first = { seed: 4, count: 30 },
    second = { seed: 7, count: 2 };
  const a = await planProbes(target, first),
    b = await planProbes(target, second);
  const bad = a.calls.find(
    ([x]) => x > 100 && x < 2000000000 && !b.calls.some(([n]) => n === x),
  )[0];
  const path = join(dir, "port.blood");
  const before = readFileSync(join(dir, "record.json"));
  writeFileSync(
    path,
    "pub fn port(x: i64) -> bool { x >= 0 && x != " + bad + " }",
  );
  const failure = await gate(dir, first);
  assert.deepEqual(failure.first_mismatch.args, [bad]);
  assert.deepEqual(readFileSync(join(dir, "record.json")), before);
  await freeze(dir, { positive: "result == (a0 >= 0)" });
  const repeated = await gate(dir, second);
  assert.equal(repeated.status, "FAIL");
  assert.equal(repeated.first_mismatch.group, "regression");
  assert.equal(load(dir).baseline.regressions.length, 1);
  writeFileSync(path, target.code);
  const pass = await gate(dir, second);
  assert.equal(pass.status, "PASS");
  assert.equal(pass.matched_by_group.regression, 1);
});
