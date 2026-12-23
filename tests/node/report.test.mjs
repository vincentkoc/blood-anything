import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { junit } from "../../cli/junit.mjs";
import { challenge } from "../../cli/challenge.mjs";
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
  assert.equal(shared.restricted_integers, false);
  assert(!junit(shared).includes("restricted"));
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

test("shared output keeps range restrictions visible and both endpoints private", async (t) => {
  const { dir } = await fixture(t, undefined, {
    "int-range": "-210331..984377",
  });
  const report = await gate(dir, { seed: 3, count: 2 });
  const ensureRestricted = (shared) => {
    assert.equal(shared.restricted_integers, true);
    assert.match(
      markdown(shared),
      /\*\*(?:PASS|FAIL) — restricted integer inputs\*\*/,
    );
    assert.match(
      junit(shared),
      /name="blood.integer_inputs" value="restricted"/,
    );
    for (const text of [
      JSON.stringify(shared),
      markdown(shared),
      junit(shared),
    ])
      assert.doesNotMatch(text, /210331|984377/);
  };
  ensureRestricted(summarize(dir));
  const shared = publicSummary(report);
  assert.equal(shared.coverage, "sampled");
  const path = join(dir, "port.blood");
  writeFileSync(
    path,
    "pub fn port(n:i64)->bool{if n==765432{false}else{n>=0}}",
  );
  assert.equal((await gate(dir, { seed: 3, count: 2 })).status, "PASS");
  assert.equal((await challenge(dir, [[765432]])).status, "FAIL");
  const failed = summarize(dir);
  assert.equal(failed.status, "FAIL");
  ensureRestricted(failed);
});
