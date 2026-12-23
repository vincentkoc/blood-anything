import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./fixture.mjs";
import { render } from "../../cli/main.mjs";
import { gate } from "../../cli/gate.mjs";
import { rangeNotice, minimum, maximum } from "../../cli/contract.mjs";
import { diagnose } from "../../cli/compare.mjs";
import { challenge, fuzz } from "../../cli/challenge.mjs";
import { drift } from "../../cli/drift.mjs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

test("a complete three-value sample never looks like an unrestricted approval", async (t) => {
  const { dir } = await fixture(t, undefined, { "int-range": "-1..1" });
  const receipt = await gate(dir, { seed: 7 });
  assert.equal(receipt.distinct, 3);
  assert.equal(receipt.domain_size, 3);
  assert.equal(receipt.groups.fresh + receipt.groups.near, 0);
  const complete = await fuzz([dir]);
  assert.equal(complete.status, "EXHAUSTED");
  const reports = [
    receipt,
    { ...receipt, translation: "automatic" },
    complete,
    await diagnose(dir, "diff"),
    await challenge(dir, [[1]]),
    await drift([dir]),
  ];
  writeFileSync(
    join(dir, "port.blood"),
    "pub fn port(n:i64) -> bool { n > 0 }",
  );
  const fail = await gate(dir, { seed: 7 });
  assert.equal(fail.status, "FAIL");
  for (const report of [...reports, fail]) {
    assert.deepEqual(report.int_range, [-1, 1]);
    assert.match(render(report).split("\n")[0], /\[integer inputs -1\.\.1\]/);
  }
});

test("a declared full wire range does not count as a narrower domain", () => {
  for (const range of [null, undefined, [minimum, maximum]])
    assert.equal(rangeNotice(range), "");
  assert.equal(rangeNotice([0, 0]), " [integer inputs 0..0]");
  assert.throws(() => rangeNotice([1, 0]), /inclusive/);
});
