import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { root } from "../../cli/system.mjs";
import { convert } from "../../cli/convert.mjs";
import { approved } from "../../cli/gate.mjs";
import { drift } from "../../cli/drift.mjs";
import { fuzz } from "../../cli/challenge.mjs";

test("fresh Rust calls preserve both error reasons and historical replay catches a changed reason", async (t) => {
  const { dir, base } = project(t);
  const example = (name) => join(root, "examples/rust/returns", name);
  const src = example("postage.rs");
  const pass = await convert([src, "postage", dir], {
    cases: example("cases.json"),
    props: example("rules.json"),
    tests: example("tests.blood"),
    count: 50,
    seed: 66,
  });
  const check = await fuzz([dir], { count: 50, seed: 66 });
  assert.equal(check.status, "PASS");
  assert.equal(check.added, 100);
  assert.equal(check.matched, 207);
  const revision = join(base, "quote.rs");
  const original = readFileSync(src, "utf8");
  writeFileSync(revision, original.replace("too heavy", "oversize"));
  const report = await drift([dir], { source: revision });
  assert.equal(report.status, "FAIL");
  assert.equal(report.total, 107);
  assert.deepEqual(report.first_mismatch.expected, { err: "too heavy" });
  assert.deepEqual(report.first_mismatch.actual, { err: "oversize" });
  assert.equal(approved(dir).report.gate_id, pass.gate_id);
  writeFileSync(revision, original.replace("grams: i32", "grams: i64"));
  await assert.rejects(drift([dir], { source: revision }), /Rust declaration/);
});
