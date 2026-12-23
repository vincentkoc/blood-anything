import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { exercise } from "../../cli/agent/exercises.mjs";
import { convert } from "../../cli/convert.mjs";
import { gate } from "../../cli/gate.mjs";

test("a tagged result can have the right variant and the wrong quantity", async (t) => {
  const { dir } = project(t);
  await exercise(["start", "inventory", dir]);
  const work = join(dir, "port"),
    check = () => exercise(["grade", "inventory", dir]);
  const report = await convert([join(dir, "reserve.rs"), "reserve", work], {
    cases: join(dir, "cases.json"),
    tests: join(dir, "tests.blood"),
    props: join(dir, "properties.json"),
    seed: 77,
  });
  assert.equal(report.status, "PASS");
  const verified = await check();
  assert.equal(verified.status, "PASS");
  assert.equal(verified.rebuild.native_tests, 2);
  assert.equal(verified.rebuild.properties, 5);
  assert.equal(verified.rebuild.matched, 136);
  assert.equal(verified.additional.matched, 10);
  const file = join(work, "port.blood");
  const original = readFileSync(file, "utf8");
  // The tag and all five predicates still agree. Only the success payload is wrong.
  const changed = original.replace(
    /pub fn port\((\w+): i64, (\w+): i64, (\w+): bool\) -> Result<i64, str> \{/,
    "$&\n    if $1 == 4099 && $2 == 4098 && $3 { return .Ok(0) }",
  );
  assert.notEqual(changed, original);
  writeFileSync(file, changed);
  assert.equal((await gate(work, { seed: 77, count: 50 })).status, "PASS");
  const failed = await check();
  assert.equal(failed.status, "FAIL");
  assert.equal(failed.rebuild.status, "PASS");
  assert.equal(failed.additional.matched, 9);
  assert.deepEqual(failed.first_mismatch.args, [4099, 4098, true]);
  assert.deepEqual(failed.first_mismatch.expected, { ok: 1 });
  assert.deepEqual(failed.first_mismatch.actual, { ok: 0 });
});
