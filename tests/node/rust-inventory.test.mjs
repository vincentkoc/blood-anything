import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { project } from "./fixture.mjs";
import { batch } from "../../cli/batch.mjs";
import { approved } from "../../cli/gate.mjs";
import { call } from "../../cli/deliver.mjs";
import { root } from "../../cli/system.mjs";

test("three independent Rust ports agree on stock, error precedence and quota", async (t) => {
  const { dir } = project(t);
  const manifest = join(root, "examples/rust/inventory/manifest.json");
  const run = await batch([manifest, dir]);
  assert.equal(run.status, "PASS", JSON.stringify(run.units));
  assert.equal(run.passed, 3);
  const port = join(dir, "reserve");
  const { report, calls, expected } = approved(port);
  assert.equal(report.native_test_count, 2);
  assert.equal(report.properties.length, 5);
  assert.equal(report.total, 108);
  assert.deepEqual(expected.slice(0, 8), [
    { err: "missing stock" },
    { err: "invalid quantity" },
    { err: "out of stock" },
    { err: "out of stock" },
    { ok: 0 },
    { err: "quota" },
    { ok: 9 },
    { ok: 0 },
  ]);
  assert.deepEqual(
    call(join(dir, "availability"), calls),
    expected.map((result) => Object.hasOwn(result, "ok")),
  );
  assert.deepEqual(
    call(join(dir, "reason"), calls),
    expected.map((result) => result.err ?? "reserved"),
  );
  const resume = await batch([manifest, dir], { resume: true });
  assert(resume.units.every((unit) => unit.action === "reused"));
});
