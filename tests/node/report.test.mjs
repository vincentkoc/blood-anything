import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fixture } from "./fixture.mjs";
import { gate } from "../../cli/gate.mjs";
import { freeze } from "../../cli/properties.mjs";
import { markdown, summarize, publicSummary } from "../../cli/report.mjs";

test("only allowlisted counters reach shared summaries, including on failure and drift", async (t) => {
  const { base, dir } = await fixture(t);
  const name = "Do not include this private marker";
  await freeze(dir, { [name]: "result == (a0 >= 0)" });
  const receipt = await gate(dir, { seed: 123456, count: 3 });
  const shared = summarize(dir);
  assert.equal(shared.status, "PASS");
  assert.equal(shared.properties, 1);
  assert.throws(() => publicSummary({ ...receipt, total: 1 }), /inconsistent/);
  assert.throws(
    () =>
      publicSummary({ ...receipt, groups: { ...receipt.groups, [name]: 0 } }),
    /inconsistent/,
  );
  const path = join(dir, "port.blood");
  writeFileSync(path, "pub fn port(x: i64) -> bool { x > 0 }");
  const stale = summarize(dir);
  assert.equal(stale.status, "ERROR");
  await gate(dir, { seed: 123456, count: 3 });
  const failed = summarize(dir);
  assert.equal(failed.status, "FAIL");
  assert.equal(failed.property_failure, true);
  for (const report of [shared, failed, stale, summarize(join(dir, name))]) {
    const all = JSON.stringify(report) + markdown(report);
    for (const secret of [
      name,
      base,
      "123456",
      receipt.gate_id,
      "fee",
      "port.blood",
      "actual",
      "args",
    ])
      assert.ok(!all.includes(secret), secret);
  }
});
